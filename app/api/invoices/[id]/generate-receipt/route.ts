import { DocumentType, Prisma } from "@prisma/client";
import { normalizeDocumentTemplateKey } from "@/components/document-templates/template-registry";
import { requireCompanyUser } from "@/lib/auth";
import { ensureCompanySettingsTx } from "@/lib/company-settings";
import { reserveDocumentNumberTx } from "@/lib/numbering";
import { prisma } from "@/lib/prisma";
import { localRedirect } from "@/lib/redirect-response";
import { canGenerateInvoiceReceipt, invoiceSettlementStatus } from "@/lib/invoice-amounts";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCompanyUser();
  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id, companyId: user.companyId },
        include: { receipt: true }
      });

      if (!invoice) return { path: "/invoices" };
      if (invoice.receipt) return { path: `/receipts/${invoice.receipt.id}` };
      if (!canGenerateInvoiceReceipt(invoice)) {
        return { path: `/invoices/${id}?error=payment-required` };
      }

      const receiptNumber = await reserveDocumentNumberTx(tx, user.companyId, DocumentType.RECEIPT);
      const amount = invoice.paidAmount;
      const paidAt = new Date();
      const settings = await ensureCompanySettingsTx(tx, user.companyId);

      const newReceipt = await tx.receipt.create({
        data: {
          companyId: user.companyId,
          customerId: invoice.customerId,
          invoiceId: invoice.id,
          receiptNumber,
          status: "PAID",
          receiptDate: paidAt,
          amount,
          paymentMethod: "Manual",
          importantNotes: invoice.importantNotes ?? settings.defaultImportantNotes,
          paymentInfo: invoice.paymentInfo ?? settings.paymentInfo,
          notes: `Receipt generated from invoice ${invoice.invoiceNumber}.`,
          templateKey: normalizeDocumentTemplateKey(settings.defaultReceiptTemplate),
          payments: {
            create: {
              companyId: user.companyId,
              customerId: invoice.customerId,
              invoiceId: invoice.id,
              amount,
              paidAt,
              method: "Manual"
            }
          }
        }
      });

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: amount,
          status: invoiceSettlementStatus(invoice.status, invoice)
        }
      });

      return { path: `/receipts/${newReceipt.id}?created=from-invoice` };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return localRedirect(result.path);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      const receipt = await prisma.receipt.findFirst({ where: { invoiceId: id, companyId: user.companyId } });
      return localRedirect(receipt ? `/receipts/${receipt.id}` : `/invoices/${id}?error=receipt-retry`);
    }
    throw error;
  }
}
