import { createHash } from "node:crypto";
import { open, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { DocumentType, PrismaClient } from "@prisma/client";
import { isWithinPath, resolveLocalStoragePath } from "../lib/storage/local-path";

type Layout = "legacy" | "versioned";
type PdfIdentity = { companyId: string; documentType: DocumentType; documentId: string; version: number };
type PdfReference = PdfIdentity & { pdfKey: string };
type PdfEntry = PdfIdentity & (
  { status: "ok"; bytes: number; sha256: string } |
  { status: "missing" | "unreadable" | "invalid-pdf" }
);
type Manifest = {
  format: 1;
  layout: Layout;
  entries: PdfEntry[];
  unmapped: PdfIdentity[];
};

const prisma = new PrismaClient();

function identityKey({ companyId, documentType, documentId, version }: PdfIdentity) {
  return JSON.stringify([companyId, documentType, documentId, version]);
}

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
  const select = { companyId: true, id: true, pdfUrl: true, pdfVersion: versioned } as const;
  const where = versioned
    ? { OR: [{ pdfUrl: { not: null } }, { pdfVersion: { gt: 0 } }] }
    : { pdfUrl: { not: null } };
  const [invoices, quotations, receipts, archives] = await Promise.all([
    prisma.invoice.findMany({ where, select }),
    prisma.quotation.findMany({ where, select }),
    prisma.receipt.findMany({ where, select }),
    versioned ? prisma.issuedDocumentPdf.findMany({
      select: { companyId: true, documentType: true, documentId: true, version: true, pdfKey: true }
    }) : []
  ]);
  const references = new Map(archives.map((archive) => [identityKey(archive), archive]));
  const unmapped: PdfIdentity[] = [];
  for (const [documentType, documents] of [
    [DocumentType.INVOICE, invoices],
    [DocumentType.QUOTATION, quotations],
    [DocumentType.RECEIPT, receipts]
  ] as const) {
    for (const document of documents) {
      if (!document.pdfUrl && !document.pdfVersion) continue;
      const identity = { companyId: document.companyId, documentType, documentId: document.id, version: versioned ? document.pdfVersion : 1 };
      const key = identityKey(identity);
      if (versioned) {
        if (!identity.version || !document.pdfUrl || references.get(key)?.pdfKey !== document.pdfUrl) unmapped.push(identity);
      } else if (document.pdfUrl) {
        references.set(key, { ...identity, pdfKey: document.pdfUrl });
      }
    }
  }
  return { references, unmapped };
}

async function inspectPdf(storageRoot: string, canonicalRoot: string, { pdfKey, ...identity }: PdfReference): Promise<PdfEntry> {
  const filename = resolveLocalStoragePath(storageRoot, pdfKey);
  if (!filename) return { ...identity, status: "unreadable" };
  try {
    const canonicalPath = await realpath(filename);
    if (!isWithinPath(canonicalRoot, canonicalPath)) return { ...identity, status: "unreadable" };
    const file = await open(canonicalPath, "r");
    try {
      const stat = await file.stat();
      if (!stat.isFile()) return { ...identity, status: "unreadable" };
      const header = Buffer.alloc(Math.min(8, stat.size));
      const tail = Buffer.alloc(Math.min(1024, stat.size));
      await file.read(header, 0, header.length, 0);
      await file.read(tail, 0, tail.length, stat.size - tail.length);
      if (!header.toString().startsWith("%PDF-") || !tail.toString().trimEnd().endsWith("%%EOF")) {
        return { ...identity, status: "invalid-pdf" };
      }
      const hash = createHash("sha256");
      for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
      return { ...identity, status: "ok", bytes: stat.size, sha256: hash.digest("hex") };
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return { ...identity, status: code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unreadable" };
  }
}

async function capture(storageRoot: string): Promise<Manifest> {
  const [layout, canonicalRoot] = await Promise.all([detectLayout(), realpath(storageRoot)]);
  const { references, unmapped } = await collectReferences(layout);
  const entries: PdfEntry[] = [];
  for (const [, reference] of [...references.entries()].sort(([first], [second]) => first.localeCompare(second))) {
    entries.push(await inspectPdf(storageRoot, canonicalRoot, reference));
  }
  return { format: 1, layout, entries, unmapped };
}

function report(manifest: Manifest) {
  const { entries, unmapped, layout } = manifest;
  const failed = entries.filter((entry) => entry.status !== "ok");
  console.log(JSON.stringify({
    layout, versions: entries.length,
    readable: entries.length - failed.length,
    missing: failed.filter((entry) => entry.status === "missing").length,
    unreadable: failed.filter((entry) => entry.status === "unreadable").length,
    invalidPdf: failed.filter((entry) => entry.status === "invalid-pdf").length,
    unmapped: unmapped.length
  }));
  return failed.length === 0 && unmapped.length === 0;
}

async function main() {
  const [mode, manifestPath, flag, ...extra] = process.argv.slice(2);
  const requireArchive = mode === "verify" && flag === "--require-archive";
  if ((mode !== "capture" && mode !== "verify") || !manifestPath || !path.isAbsolute(manifestPath) ||
      isWithinPath(process.cwd(), manifestPath) || (flag && !requireArchive) || extra.length) {
    throw new Error("Usage: yarn pdf:preflight capture|verify /absolute/private/manifest.json [--require-archive on verify]");
  }
  const storageRoot = process.env.STORAGE_ROOT?.trim();
  if (!process.env.DATABASE_URL || !storageRoot || !path.isAbsolute(storageRoot) || isWithinPath(process.cwd(), storageRoot)) {
    throw new Error("Set DATABASE_URL and an absolute STORAGE_ROOT outside the application directory.");
  }
  const manifest = await capture(storageRoot);
  const healthy = report(manifest);
  if (mode === "capture") {
    await writeFile(manifestPath, JSON.stringify(manifest) + "\n", { mode: 0o600, flag: "wx" });
    if (!healthy) process.exitCode = 1;
    return;
  }

  const baseline = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
  if (baseline.format !== 1 || (baseline.layout !== "legacy" && baseline.layout !== "versioned") ||
      !Array.isArray(baseline.entries) || !Array.isArray(baseline.unmapped) ||
      baseline.unmapped.length > 0 || baseline.entries.some((entry) => entry.status !== "ok")) {
    throw new Error("The baseline is incomplete. Resolve archive gaps and capture a healthy baseline.");
  }
  if ((requireArchive || baseline.layout === "versioned") && manifest.layout !== "versioned") {
    throw new Error("The versioned archive is required for this verification.");
  }
  const actual = new Map(manifest.entries.map((entry) => [identityKey(entry), entry]));
  let differences = 0;
  for (const expected of baseline.entries) {
    const key = identityKey(expected);
    const entry = actual.get(key);
    if (entry?.status !== "ok" || expected.status !== "ok" ||
        entry.bytes !== expected.bytes || entry.sha256 !== expected.sha256) differences++;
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
