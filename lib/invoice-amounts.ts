import { DocumentStatus } from "@prisma/client";
import { documentAmounts } from "@/lib/document-calculations";

type InvoiceAmountInput = {
  total: unknown;
  refundableDeposit?: unknown;
  paidAmount?: unknown;
  status?: DocumentStatus | string | null;
  receipt?: {
    amount?: unknown;
    status?: DocumentStatus | string | null;
  } | null;
};

function invoiceAmounts(invoice: InvoiceAmountInput) {
  const payment = invoice.receipt
    ? invoice.receipt.status === DocumentStatus.PAID ? invoice.receipt.amount : null
    : invoice.paidAmount;
  return documentAmounts(invoice.total, invoice.refundableDeposit, payment);
}

export function invoiceGrandTotal(invoice: InvoiceAmountInput) {
  return invoiceAmounts(invoice).total;
}

export function invoiceRecordedPaid(invoice: InvoiceAmountInput) {
  return invoiceAmounts(invoice).paid;
}

export function invoiceOutstandingBalance(invoice: InvoiceAmountInput) {
  return invoiceAmounts(invoice).balance;
}

export function invoiceSettlementStatus(status: DocumentStatus, invoice: InvoiceAmountInput) {
  if (status === DocumentStatus.DRAFT || status === DocumentStatus.CANCELLED) return status;
  const { paid, balance } = invoiceAmounts(invoice);
  if (paid > 0 && balance === 0) return DocumentStatus.PAID;
  return status === DocumentStatus.PAID ? DocumentStatus.CONFIRMED : status;
}

export function invoiceDisplayStatus(invoice: InvoiceAmountInput & { status: DocumentStatus }) {
  const status = invoiceSettlementStatus(invoice.status, invoice);
  if (status !== DocumentStatus.DRAFT && status !== DocumentStatus.CANCELLED &&
      status !== DocumentStatus.PAID && invoiceRecordedPaid(invoice) > 0) {
    return "PARTIALLY_PAID";
  }
  return status;
}

export function canGenerateInvoiceReceipt(invoice: InvoiceAmountInput & { status: DocumentStatus }) {
  return invoice.status !== DocumentStatus.DRAFT && invoice.status !== DocumentStatus.CANCELLED &&
    invoiceRecordedPaid(invoice) > 0;
}
