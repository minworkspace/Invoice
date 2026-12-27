import "server-only";

import { DocumentStatus, Prisma } from "@prisma/client";
import { pagination } from "@/lib/admin-utils";
import { prisma } from "@/lib/prisma";

export const invoiceFilterStatuses = [...Object.values(DocumentStatus), "PARTIALLY_PAID"] as const;
export type InvoiceFilterStatus = (typeof invoiceFilterStatuses)[number];

type InvoiceListItem = {
  id: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: Date;
  grandTotal: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  receiptNumber: string | null;
  displayStatus: InvoiceFilterStatus;
};

export async function listInvoices({
  companyId, customerId, status, range, search, page
}: {
  companyId: string;
  customerId?: string;
  status?: InvoiceFilterStatus;
  range?: { gte?: Date; lt?: Date };
  search?: string;
  page: number;
}) {
  const conditions = [Prisma.sql`invoice.companyId = ${companyId}`];
  if (customerId) conditions.push(Prisma.sql`invoice.customerId = ${customerId}`);
  if (range?.gte) conditions.push(Prisma.sql`invoice.issueDate >= ${range.gte}`);
  if (range?.lt) conditions.push(Prisma.sql`invoice.issueDate < ${range.lt}`);
  if (search) {
    const pattern = `%${search.replace(/[=%_]/g, (character) => `=${character}`)}%`;
    conditions.push(Prisma.sql`(invoice.invoiceNumber LIKE ${pattern} ESCAPE '=' OR customer.name LIKE ${pattern} ESCAPE '=')`);
  }

  const paid = Prisma.sql`GREATEST(0, CASE
    WHEN receipt.id IS NULL THEN invoice.paidAmount
    WHEN receipt.status = 'PAID' THEN receipt.amount
    ELSE 0 END)`;
  const grandTotal = Prisma.sql`(invoice.total + invoice.refundableDeposit)`;
  const rows = Prisma.sql`(
    SELECT invoice.id, invoice.invoiceNumber, invoice.issueDate, customer.name AS customerName,
      ${grandTotal} AS grandTotal, ${paid} AS paidAmount, receipt.receiptNumber,
      CASE
        WHEN invoice.status IN ('DRAFT', 'CANCELLED') THEN invoice.status
        WHEN ${paid} > 0 AND ${paid} >= ${grandTotal} THEN 'PAID'
        WHEN ${paid} > 0 THEN 'PARTIALLY_PAID'
        WHEN invoice.status = 'PAID' THEN 'CONFIRMED'
        ELSE invoice.status
      END AS displayStatus
    FROM Invoice AS invoice
    INNER JOIN Customer AS customer ON customer.id = invoice.customerId AND customer.companyId = invoice.companyId
    LEFT JOIN Receipt AS receipt ON receipt.invoiceId = invoice.id AND receipt.companyId = invoice.companyId
    WHERE ${Prisma.join(conditions, " AND ")}
  ) AS filtered`;
  const settlementFilter = status ? Prisma.sql`WHERE filtered.displayStatus = ${status}` : Prisma.empty;
  const { take, skip } = pagination(page);

  const [[count], invoices] = await prisma.$transaction([
    prisma.$queryRaw<Array<{ total: bigint }>>`SELECT COUNT(*) AS total FROM ${rows} ${settlementFilter}`,
    prisma.$queryRaw<InvoiceListItem[]>`
      SELECT * FROM ${rows} ${settlementFilter}
      ORDER BY issueDate DESC, id DESC LIMIT ${take} OFFSET ${skip}`,
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return { total: Number(count.total), invoices };
}
