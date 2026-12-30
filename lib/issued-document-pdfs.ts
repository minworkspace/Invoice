import "server-only";

import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { DocumentType } from "@prisma/client";
import { inspectLegacyOriginal } from "@/lib/document-pdf-state";
import { prisma } from "@/lib/prisma";
import { deleteFile, getLocalFilePath, saveFile } from "@/lib/storage";

type DocumentRevision = {
  id: string;
  companyId: string;
  updatedAt: Date;
  pdfUrl: string | null;
  pdfVersion: number;
  pdfGeneratedAt: Date | null;
};

export class DocumentIssueConflict extends Error {
  constructor(message = "This document changed while the PDF was being issued. Reload it and try again.") {
    super(message);
  }
}

export type ReplacementConfirmation = { expectedVersion: string; expectedUpdatedAt: string };

export async function preparePdfIssuance(
  documentType: DocumentType,
  document: DocumentRevision,
  confirmation?: ReplacementConfirmation
) {
  if (document.pdfVersion === 0 && document.pdfUrl) {
    const filename = getLocalFilePath(document.pdfUrl);
    if (!filename || !(await stat(filename).then((file) => file.isFile(), () => false))) {
      throw new DocumentIssueConflict("Original PDF unavailable. Ask your administrator to verify the archive.");
    }
  }
  const original = document.pdfVersion > 0
    ? await inspectLegacyOriginal({ companyId: document.companyId, documentId: document.id, documentType })
    : { unavailable: false, canReplace: false };
  if (original.unavailable) {
    if (!original.canReplace) throw new DocumentIssueConflict("Original PDF unavailable. Ask your administrator to verify the archive.");
    if (!confirmation) throw new DocumentIssueConflict("Original PDF unavailable. Review the document and explicitly issue a replacement PDF.");
    if (confirmation.expectedVersion !== String(document.pdfVersion) ||
      confirmation.expectedUpdatedAt !== document.updatedAt.toISOString()) throw new DocumentIssueConflict();
  } else if (confirmation) {
    throw new DocumentIssueConflict();
  }
  return { replacement: original.canReplace, issuedAt: new Date() };
}

export async function issueDocumentPdf(
  documentType: DocumentType,
  document: DocumentRevision,
  documentNumber: string,
  data: Buffer,
  { issuedAt, replacement }: Awaited<ReturnType<typeof preparePdfIssuance>>
) {
  const legacy = document.pdfVersion === 0 && Boolean(document.pdfUrl);
  const version = (legacy ? 1 : document.pdfVersion) + 1;
  const target = { companyId: document.companyId, documentId: document.id, documentType };
  const suffix = replacement ? "replacement-" : "";
  const key = `private-pdfs/company-${document.companyId}/issued/${documentType.toLowerCase()}/${document.id}/v${version}-${suffix}${randomUUID()}.pdf`;
  const stored = await saveFile({ key, data, contentType: "application/pdf", visibility: "private", createOnly: true });

  try {
    await prisma.$transaction(async (tx) => {
      const where = {
        id: document.id,
        companyId: document.companyId,
        updatedAt: document.updatedAt,
        pdfVersion: document.pdfVersion,
        pdfUrl: document.pdfUrl
      };
      const data = {
        pdfUrl: stored.key, pdfGeneratedAt: issuedAt, pdfVersion: version, pdfNeedsRegeneration: false,
        ...(replacement ? { updatedAt: document.updatedAt } : {})
      };
      const { count } = documentType === DocumentType.INVOICE
        ? await tx.invoice.updateMany({ where, data })
        : documentType === DocumentType.QUOTATION
          ? await tx.quotation.updateMany({ where, data })
          : await tx.receipt.updateMany({ where, data });
      if (count !== 1) throw new DocumentIssueConflict();

      if (legacy && document.pdfUrl) {
        await tx.issuedDocumentPdf.create({
          data: { ...target, version: 1, pdfKey: document.pdfUrl, issuedAt: document.pdfGeneratedAt, legacy: true }
        });
      }
      await tx.issuedDocumentPdf.create({
        data: { ...target, version, documentNumber, pdfKey: stored.key, issuedAt }
      });
    });
  } catch (error) {
    if (error instanceof DocumentIssueConflict) await deleteFile(stored.key);
    throw error;
  }

  return { version, replacement, issuedAt: issuedAt.toISOString() };
}
