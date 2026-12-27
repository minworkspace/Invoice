import "server-only";

import { randomUUID } from "node:crypto";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deleteFile, saveFile } from "@/lib/storage";

type DocumentRevision = {
  id: string;
  companyId: string;
  updatedAt: Date;
  pdfUrl: string | null;
  pdfVersion: number;
  pdfGeneratedAt: Date | null;
};

export class DocumentIssueConflict extends Error {
  constructor() {
    super("This document changed while the PDF was being issued. Reload it and try again.");
  }
}

export async function issueDocumentPdf(
  documentType: DocumentType,
  document: DocumentRevision,
  documentNumber: string,
  data: Buffer
) {
  const legacy = document.pdfVersion === 0 && Boolean(document.pdfUrl);
  const version = (legacy ? 1 : document.pdfVersion) + 1;
  const target = { companyId: document.companyId, documentId: document.id, documentType };
  const key = `private-pdfs/company-${document.companyId}/issued/${documentType.toLowerCase()}/${document.id}/v${version}-${randomUUID()}.pdf`;
  const stored = await saveFile({ key, data, contentType: "application/pdf", visibility: "private", createOnly: true });
  const issuedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      const where = {
        id: document.id,
        companyId: document.companyId,
        updatedAt: document.updatedAt,
        pdfVersion: document.pdfVersion,
        pdfUrl: document.pdfUrl
      };
      const data = { pdfUrl: stored.key, pdfGeneratedAt: issuedAt, pdfVersion: version, pdfNeedsRegeneration: false };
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

  return { version };
}
