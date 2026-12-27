import "server-only";

import { DocumentType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { releaseDocumentNumberIfLatestDraftTx } from "@/lib/numbering";
type DeleteResult = "deleted" | "not-found" | "issued";

type Tx = Prisma.TransactionClient;

async function deleteQuotationTx(tx: Tx, companyId: string, id: string): Promise<DeleteResult> {
  const quotation = await tx.quotation.findFirst({
    where: { id, companyId },
    select: {
      id: true,
      quotationNumber: true,
      status: true,
      pdfUrl: true
    }
  });

  if (!quotation) return "not-found";
  if (quotation.pdfUrl) return "issued";

  await tx.quotation.delete({
    where: { id: quotation.id }
  });

  await releaseDocumentNumberIfLatestDraftTx(
    tx,
    companyId,
    DocumentType.QUOTATION,
    quotation.quotationNumber,
    quotation.status
  );

  return "deleted";
}

async function deleteReceiptTx(tx: Tx, companyId: string, id: string): Promise<DeleteResult> {
  const receipt = await tx.receipt.findFirst({
    where: { id, companyId },
    select: {
      id: true,
      invoiceId: true,
      receiptNumber: true,
      status: true,
      pdfUrl: true,
      invoice: {
        select: {
          status: true,
          pdfUrl: true
        }
      }
    }
  });

  if (!receipt) return "not-found";
  if (receipt.pdfUrl) return "issued";

  await tx.payment.deleteMany({
    where: {
      companyId,
      OR: [{ receiptId: receipt.id }, { invoiceId: receipt.invoiceId }]
    }
  });

  await tx.receipt.delete({
    where: { id: receipt.id }
  });

  await tx.invoice.update({
    where: { id: receipt.invoiceId },
    data: {
      paidAmount: 0,
      status: receipt.invoice.status === "PAID" ? "CONFIRMED" : receipt.invoice.status,
      pdfNeedsRegeneration: Boolean(receipt.invoice.pdfUrl)
    }
  });

  await releaseDocumentNumberIfLatestDraftTx(
    tx,
    companyId,
    DocumentType.RECEIPT,
    receipt.receiptNumber,
    receipt.status
  );

  return "deleted";
}

async function deleteInvoiceTx(tx: Tx, companyId: string, id: string): Promise<DeleteResult> {
  const invoice = await tx.invoice.findFirst({
    where: { id, companyId },
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      pdfUrl: true,
      receipt: {
        select: {
          id: true,
          receiptNumber: true,
          status: true,
          pdfUrl: true
        }
      }
    }
  });

  if (!invoice) return "not-found";
  if (invoice.pdfUrl || invoice.receipt?.pdfUrl) return "issued";

  if (invoice.receipt) {
    await tx.payment.deleteMany({
      where: {
        companyId,
        OR: [{ invoiceId: invoice.id }, { receiptId: invoice.receipt.id }]
      }
    });

    await tx.receipt.delete({
      where: { id: invoice.receipt.id }
    });

    await releaseDocumentNumberIfLatestDraftTx(
      tx,
      companyId,
      DocumentType.RECEIPT,
      invoice.receipt.receiptNumber,
      invoice.receipt.status
    );
  } else {
    await tx.payment.deleteMany({
      where: { companyId, invoiceId: invoice.id }
    });
  }

  await tx.invoice.delete({
    where: { id: invoice.id }
  });

  await releaseDocumentNumberIfLatestDraftTx(
    tx,
    companyId,
    DocumentType.INVOICE,
    invoice.invoiceNumber,
    invoice.status
  );

  return "deleted";
}

export async function deleteQuotationDocument(companyId: string, id: string): Promise<DeleteResult> {
  return prisma.$transaction((tx) => deleteQuotationTx(tx, companyId, id), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable
  });
}

export async function deleteInvoiceDocument(companyId: string, id: string): Promise<DeleteResult> {
  return prisma.$transaction((tx) => deleteInvoiceTx(tx, companyId, id), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable
  });
}

export async function deleteReceiptDocument(companyId: string, id: string): Promise<DeleteResult> {
  return prisma.$transaction((tx) => deleteReceiptTx(tx, companyId, id), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable
  });
}
