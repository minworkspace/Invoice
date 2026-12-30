import { createHash } from "node:crypto";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { isWithinPath, normalizeStorageKey } from "./storage/local-path";

export type PdfIdentity = {
  companyId: string;
  documentType: "INVOICE" | "QUOTATION" | "RECEIPT";
  documentId: string;
  version: number;
};

export type PdfReference = PdfIdentity & { pdfKey: string; issuedAt: string | null; legacy: boolean };
type MissingOriginal = Omit<PdfReference, "legacy">;

export function pdfIdentity({ companyId, documentType, documentId, version }: PdfIdentity) {
  return JSON.stringify([companyId, documentType, documentId, version]);
}

export function isPdfReference(value: unknown): value is PdfReference {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<PdfReference>;
  return typeof row.companyId === "string" && row.companyId.length > 0 &&
    typeof row.documentId === "string" && row.documentId.length > 0 &&
    ["INVOICE", "QUOTATION", "RECEIPT"].includes(row.documentType ?? "") &&
    typeof row.version === "number" && Number.isSafeInteger(row.version) && row.version > 0 &&
    typeof row.pdfKey === "string" && Boolean(normalizeStorageKey(row.pdfKey)) &&
    (row.issuedAt === null || (typeof row.issuedAt === "string" && Number.isFinite(Date.parse(row.issuedAt)) &&
      new Date(row.issuedAt).toISOString() === row.issuedAt)) &&
    typeof row.legacy === "boolean" && (!row.legacy || row.version === 1);
}

export async function loadMissingOriginalApproval() {
  const filename = process.env.INVOICE_PDF_MISSING_APPROVAL?.trim();
  const expectedHash = process.env.INVOICE_PDF_MISSING_APPROVAL_SHA256?.trim();
  const entries = new Map<string, MissingOriginal>();
  if (!filename && !expectedHash) return { entries, sha256: null };

  const invalid = () => new Error("Invalid private missing-original approval. Check its path, permissions, SHA-256, and exact references.");
  if (!filename || !path.isAbsolute(filename) || !expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash)) throw invalid();

  try {
    const canonical = await realpath(filename);
    const workspace = await realpath(process.cwd());
    const storage = process.env.STORAGE_ROOT?.trim();
    const privateFile = await stat(canonical);
    if (isWithinPath(workspace, canonical) ||
      (storage && isWithinPath(await realpath(storage), canonical)) ||
      !privateFile.isFile() || (privateFile.mode & 0o077) !== 0) throw invalid();

    const bytes = await readFile(canonical);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== expectedHash) throw invalid();

    const approval = JSON.parse(bytes.toString("utf8")) as { format?: number; entries?: unknown[] };
    if (approval.format !== 1 || !Array.isArray(approval.entries) || approval.entries.length === 0) throw invalid();
    const paths = new Set<string>();
    for (const entry of approval.entries) {
      if (!entry || typeof entry !== "object") throw invalid();
      const reference = { ...entry, legacy: true };
      if (!isPdfReference(reference)) throw invalid();
      const identity = pdfIdentity(reference);
      const key = normalizeStorageKey(reference.pdfKey)!;
      if (!/^(uploads\/|generated-pdfs\/).+\.pdf$/i.test(key) || entries.has(identity) || paths.has(key)) throw invalid();
      entries.set(identity, reference);
      paths.add(key);
    }
    return { entries, sha256 };
  } catch {
    throw invalid();
  }
}

export function isApprovedMissingOriginal(
  approval: Awaited<ReturnType<typeof loadMissingOriginalApproval>>,
  reference: PdfReference
) {
  const approved = approval.entries.get(pdfIdentity(reference));
  return reference.legacy && reference.version === 1 && approved !== undefined &&
    approved.pdfKey === reference.pdfKey && approved.issuedAt === reference.issuedAt;
}

// Only an absent path is eligible, never a broken symlink or invalid directory.
export async function isAbsentPdfPath(root: string, filename: string) {
  if (!isWithinPath(root, filename)) return false;
  let current = root;
  for (const segment of path.relative(root, filename).split(path.sep)) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink()) return false;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT";
    }
  }
  return false;
}
