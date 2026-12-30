import { createHash } from "node:crypto";
import { open, readFile, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { DocumentType, PrismaClient } from "@prisma/client";
import {
  isAbsentPdfPath, isApprovedMissingOriginal, isPdfReference, loadMissingOriginalApproval, pdfIdentity,
  type PdfIdentity, type PdfReference
} from "../lib/legacy-pdf-approval";
import { isWithinPath, normalizeStorageKey, resolveLocalStoragePath } from "../lib/storage/local-path";

type Layout = "legacy" | "versioned";
type Approval = Awaited<ReturnType<typeof loadMissingOriginalApproval>>;
type PdfEntry = PdfReference & (
  { status: "ok"; bytes: number; sha256: string } |
  { status: "approved-missing" | "missing" | "unreadable" | "invalid-pdf" }
);
type Manifest = {
  format: 2;
  layout: Layout;
  approvalSha256: string | null;
  entries: PdfEntry[];
  unmapped: PdfIdentity[];
};

const prisma = new PrismaClient();

async function detectLayout(): Promise<Layout> {
  const [schema, failed] = await Promise.all([
    prisma.$queryRaw<Array<{ archives: number; versionColumns: number }>>`
      SELECT
        EXISTS (SELECT 1 FROM information_schema.tables
          WHERE table_schema = DATABASE() AND table_name = 'IssuedDocumentPdf') AS archives,
        (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
          AND table_name IN ('Invoice', 'Quotation', 'Receipt') AND column_name = 'pdfVersion') AS versionColumns`,
    prisma.$queryRaw<Array<{ failed: number }>>`
      SELECT EXISTS (SELECT 1 FROM _prisma_migrations
        WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS failed`
  ]);
  if (Number(failed[0].failed)) throw new Error("An unresolved migration is present. Inspect migration status before checking PDFs.");
  const { archives, versionColumns } = schema[0];
  if (Number(archives) === 1 && Number(versionColumns) === 3) return "versioned";
  if (Number(archives) === 0 && Number(versionColumns) === 0) return "legacy";
  throw new Error("The PDF archive migration is only partially present.");
}

async function collectReferences(layout: Layout) {
  const versioned = layout === "versioned";
  const select = { companyId: true, id: true, pdfUrl: true, pdfGeneratedAt: true, pdfVersion: versioned } as const;
  const where = versioned
    ? { OR: [{ pdfUrl: { not: null } }, { pdfVersion: { gt: 0 } }] }
    : { pdfUrl: { not: null } };
  const [invoices, quotations, receipts, archives] = await Promise.all([
    prisma.invoice.findMany({ where, select }),
    prisma.quotation.findMany({ where, select }),
    prisma.receipt.findMany({ where, select }),
    versioned ? prisma.issuedDocumentPdf.findMany({
      select: { companyId: true, documentType: true, documentId: true, version: true, pdfKey: true, issuedAt: true, legacy: true }
    }) : []
  ]);
  const references: PdfReference[] = archives.map((archive) => ({ ...archive, issuedAt: archive.issuedAt?.toISOString() ?? null }));
  const latest = new Map<string, PdfReference>();
  for (const reference of references) {
    const key = pdfIdentity({ ...reference, version: 1 });
    const prior = latest.get(key);
    if (!prior || reference.version > prior.version) latest.set(key, reference);
  }

  const unmapped: PdfIdentity[] = [];
  for (const [documentType, documents] of [
    [DocumentType.INVOICE, invoices],
    [DocumentType.QUOTATION, quotations],
    [DocumentType.RECEIPT, receipts]
  ] as const) {
    for (const document of documents) {
      const original = { companyId: document.companyId, documentType, documentId: document.id, version: 1 };
      const issuedAt = document.pdfGeneratedAt?.toISOString() ?? null;
      if (versioned) {
        const key = pdfIdentity(original);
        const archive = latest.get(key);
        if (!archive || archive.version !== document.pdfVersion || archive.pdfKey !== document.pdfUrl ||
          archive.issuedAt !== issuedAt) unmapped.push(original);
        latest.delete(key);
      } else if (document.pdfUrl) {
        references.push({ ...original, pdfKey: document.pdfUrl, issuedAt, legacy: true });
      } else {
        unmapped.push(original);
      }
    }
  }
  unmapped.push(...latest.values());
  return { references, unmapped };
}

async function inspectPdf(
  canonicalRoot: string, reference: PdfReference, approval: Approval
): Promise<PdfEntry> {
  const filename = resolveLocalStoragePath(canonicalRoot, reference.pdfKey);
  if (!isPdfReference(reference) || !filename) return { ...reference, status: "unreadable" };
  try {
    const canonicalPath = await realpath(filename);
    if (!isWithinPath(canonicalRoot, canonicalPath) || !(await stat(canonicalPath)).isFile()) {
      return { ...reference, status: "unreadable" };
    }
    const file = await open(canonicalPath, "r");
    try {
      const info = await file.stat();
      if (!info.isFile()) return { ...reference, status: "unreadable" };
      const header = Buffer.alloc(Math.min(8, info.size));
      const tail = Buffer.alloc(Math.min(1024, info.size));
      await file.read(header, 0, header.length, 0);
      await file.read(tail, 0, tail.length, info.size - tail.length);
      if (!header.toString().startsWith("%PDF-") || !tail.toString().trimEnd().endsWith("%%EOF")) {
        return { ...reference, status: "invalid-pdf" };
      }
      const sha256 = createHash("sha256");
      for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) sha256.update(chunk);
      return { ...reference, status: "ok", bytes: info.size, sha256: sha256.digest("hex") };
    } finally {
      await file.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT" || !(await isAbsentPdfPath(canonicalRoot, filename))) {
      return { ...reference, status: "unreadable" };
    }
    return { ...reference, status: isApprovedMissingOriginal(approval, reference) ? "approved-missing" : "missing" };
  }
}

function duplicates(entries: PdfReference[]) {
  return entries.length !== new Set(entries.map(pdfIdentity)).size ||
    entries.length !== new Set(entries.map((entry) => normalizeStorageKey(entry.pdfKey))).size;
}

async function capture(storageRoot: string, approval: Approval): Promise<Manifest> {
  const [layout, canonicalRoot] = await Promise.all([detectLayout(), realpath(storageRoot)]);
  const { references, unmapped } = await collectReferences(layout);
  const entries: PdfEntry[] = [];
  for (const reference of references.sort((a, b) => pdfIdentity(a).localeCompare(pdfIdentity(b)))) {
    entries.push(await inspectPdf(canonicalRoot, reference, approval));
  }
  return { format: 2, layout, approvalSha256: approval.sha256, entries, unmapped };
}

function report(manifest: Manifest, approval: Approval) {
  const { entries, unmapped, layout } = manifest;
  const count = (status: PdfEntry["status"]) => entries.filter((entry) => entry.status === status).length;
  const approvedMissing = count("approved-missing");
  const unusedApprovals = approval.entries.size - approvedMissing;
  const duplicateReferences = duplicates(entries);
  console.log(JSON.stringify({
    layout, versions: entries.length, readable: count("ok"), approvedMissing, unusedApprovals,
    missing: count("missing"), unreadable: count("unreadable"), invalidPdf: count("invalid-pdf"),
    unmapped: unmapped.length, duplicateReferences
  }));
  return count("ok") + approvedMissing === entries.length && unmapped.length === 0 &&
    unusedApprovals === 0 && !duplicateReferences;
}

async function readBaseline(filename: string, root: string, approval: Approval): Promise<Manifest> {
  const canonical = await realpath(filename);
  const info = await stat(canonical);
  if (isWithinPath(await realpath(process.cwd()), canonical) || isWithinPath(root, canonical) ||
    !info.isFile() || (info.mode & 0o077) !== 0) {
    throw new Error("Keep the baseline outside the application and PDF storage. Restrict it to its owner.");
  }
  const bytes = await readFile(canonical);
  const pinnedHash = process.env.INVOICE_PDF_BASELINE_SHA256?.trim();
  if ((pinnedHash || approval.sha256) && pinnedHash !== createHash("sha256").update(bytes).digest("hex")) {
    throw new Error("The private baseline must match its reviewed SHA-256.");
  }

  const invalid = () => new Error("The private baseline is incomplete or does not match the approved exceptions. Capture a healthy format 2 baseline.");
  let baseline: Manifest;
  try {
    baseline = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!baseline || baseline.format !== 2 || !["legacy", "versioned"].includes(baseline.layout) ||
    baseline.approvalSha256 !== approval.sha256 || !Array.isArray(baseline.entries) ||
    !Array.isArray(baseline.unmapped) || baseline.unmapped.length ||
    baseline.entries.some((entry) => !isPdfReference(entry) ||
      (entry.status === "ok"
        ? !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || !/^[a-f0-9]{64}$/.test(entry.sha256)
        : entry.status !== "approved-missing" || !isApprovedMissingOriginal(approval, entry))) ||
    duplicates(baseline.entries) ||
    baseline.entries.filter((entry) => entry.status === "approved-missing").length !== approval.entries.size) throw invalid();
  return baseline;
}

async function main() {
  const [mode, manifestPath, flag, ...extra] = process.argv.slice(2);
  const requireArchive = mode === "verify" && flag === "--require-archive";
  if ((mode !== "capture" && mode !== "verify") || !manifestPath || !path.isAbsolute(manifestPath) ||
      isWithinPath(process.cwd(), manifestPath) || (flag && !requireArchive) || extra.length) {
    throw new Error("Usage: yarn pdf:preflight capture|verify /absolute/private/manifest.json [--require-archive on verify]");
  }
  const storageRoot = process.env.STORAGE_ROOT?.trim();
  if (!process.env.DATABASE_URL || !storageRoot || !path.isAbsolute(storageRoot)) {
    throw new Error("Set DATABASE_URL and an absolute STORAGE_ROOT outside the application directory.");
  }
  const cwd = await realpath(process.cwd());
  const root = await realpath(storageRoot);
  const parent = await realpath(path.dirname(manifestPath));
  if (isWithinPath(cwd, root) || isWithinPath(cwd, parent) || isWithinPath(root, parent)) {
    throw new Error("Keep the baseline outside the application and PDF storage directories.");
  }
  const approval = await loadMissingOriginalApproval();
  const manifest = await capture(root, approval);
  const healthy = report(manifest, approval);
  if (mode === "capture") {
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    if (!healthy) process.exitCode = 1;
    return;
  }

  const baseline = await readBaseline(manifestPath, root, approval);
  if ((requireArchive || baseline.layout === "versioned") && manifest.layout !== "versioned") {
    throw new Error("The versioned archive is required for this verification.");
  }

  const actual = new Map(manifest.entries.map((entry) => [pdfIdentity(entry), entry]));
  let differences = 0;
  for (const expected of baseline.entries) {
    const key = pdfIdentity(expected);
    const entry = actual.get(key);
    if (!entry || entry.status !== expected.status || entry.pdfKey !== expected.pdfKey ||
      entry.issuedAt !== expected.issuedAt || entry.legacy !== expected.legacy ||
      (expected.status === "ok" && (entry.status !== "ok" || entry.bytes !== expected.bytes || entry.sha256 !== expected.sha256))) differences++;
    actual.delete(key);
  }
  differences += actual.size;
  console.log(JSON.stringify({ differences }));
  if (!healthy || differences) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const clientError = error instanceof Error && (
    error.name.startsWith("PrismaClient") || typeof (error as NodeJS.ErrnoException).code === "string"
  );
  console.error(error instanceof Error && !clientError ? error.message : "PDF preflight failed. Check the database and file permissions.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
