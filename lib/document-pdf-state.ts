import "server-only";

import { stat } from "node:fs/promises";
import type { DocumentType } from "@prisma/client";
import { isAbsentPdfPath, isApprovedMissingOriginal, loadMissingOriginalApproval } from "@/lib/legacy-pdf-approval";
import { isReplacementPdf, type PdfPreviewState } from "@/lib/document-pdf-links";
import { prisma } from "@/lib/prisma";
import { getLocalFilePath } from "@/lib/storage";
import { resolveStorageRoot } from "@/lib/storage/storage-root";

type ArchiveTarget = { companyId: string; documentType: DocumentType; documentId: string };
type ArchivedPdf = ArchiveTarget & { version: number; pdfKey: string; issuedAt: Date | null; legacy: boolean };

export async function isApprovedUnavailablePdf(issued: ArchivedPdf) {
  if (!issued.legacy || issued.version !== 1) return false;
  return isApprovedMissingOriginal(await loadMissingOriginalApproval(), {
    ...issued, issuedAt: issued.issuedAt?.toISOString() ?? null
  });
}

async function pdfIsAvailable(key: string) {
  const filename = getLocalFilePath(key);
  if (!filename) return false;
  return stat(filename).then((info) => info.isFile(), () => false);
}

async function inspectOriginal(original: ArchivedPdf | null | undefined) {
  if (!original?.legacy) return { unavailable: false, canReplace: false };
  if (await isApprovedUnavailablePdf(original)) {
    const filename = getLocalFilePath(original.pdfKey);
    return { unavailable: true, canReplace: Boolean(filename && await isAbsentPdfPath(resolveStorageRoot(), filename)) };
  }
  return { unavailable: !(await pdfIsAvailable(original.pdfKey)), canReplace: false };
}

export async function inspectLegacyOriginal(target: ArchiveTarget) {
  const original = await prisma.issuedDocumentPdf.findUnique({
    where: { companyId_documentType_documentId_version: { ...target, version: 1 } }
  });
  return inspectOriginal(original);
}

export async function getDocumentPdfState(
  documentType: DocumentType,
  document: { companyId: string; id: string; pdfVersion: number; updatedAt: Date }
) {
  const archived = document.pdfVersion > 0 ? await prisma.issuedDocumentPdf.findMany({
    where: { companyId: document.companyId, documentType, documentId: document.id },
    orderBy: { version: "desc" }
  }) : [];
  const original = await inspectOriginal(archived.find((version) => version.version === 1));
  const versions = await Promise.all(archived.map(async (version) => ({
    version: version.version,
    documentNumber: version.documentNumber,
    legacy: version.legacy,
    issuedAt: version.issuedAt,
    replacement: isReplacementPdf(version.pdfKey),
    available: !(version.version === 1 && original.unavailable) && await pdfIsAvailable(version.pdfKey)
  })));
  const latest = versions.find((version) => version.version === document.pdfVersion);
  const preview: PdfPreviewState = {
    originalUnavailable: original.unavailable,
    canReplaceOriginal: original.canReplace,
    latestAvailable: latest?.available ?? false,
    latestReplacement: latest?.replacement ?? false,
    latestIssuedAt: latest?.issuedAt?.toISOString() ?? null,
    expectedUpdatedAt: document.updatedAt.toISOString()
  };
  return { versions, preview };
}

export type IssuedPdfVersion = Awaited<ReturnType<typeof getDocumentPdfState>>["versions"][number];
