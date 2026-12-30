import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { DocumentForm } from "@/components/DocumentForm";
import { normalizeDocumentTemplateKey } from "@/components/document-templates/template-registry";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";
import { dateInput, decimalInput } from "@/lib/format";
import { versionedLogoUrl } from "@/lib/logo-shared";
import {
  formDate,
  FormInputError,
  formInvoiceAmounts,
  formStatus,
  formString,
  nullableDate,
  nullableString,
  parseLineItems
} from "@/lib/forms";
import { prisma } from "@/lib/prisma";
import { getDocumentPdfState } from "@/lib/document-pdf-state";
import { ensureCompanySettings } from "@/lib/company-settings";
import { authorizeCompanyMutation } from "@/lib/mutation-auth";
import { mutationError, mutationSuccess } from "@/lib/mutation-result";
import { invoiceRecordedPaid, invoiceSettlementStatus } from "@/lib/invoice-amounts";

async function updateInvoiceAction(formData: FormData) {
  "use server";
  const authorization = await authorizeCompanyMutation();
  if (authorization.result) return authorization.result;
  const user = authorization.user;
  const id = formString(formData, "id");
  try {
    const { items, subtotal, total } = parseLineItems(formData);
    const amounts = formInvoiceAmounts(formData, total);
    const status = formStatus(formData);
    const issueDate = formDate(formData, "issueDate");
    const dueDate = nullableDate(formData, "dueDate");
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.invoice.findFirst({
        where: { id, companyId: user.companyId },
        select: { pdfUrl: true, receipt: { select: { id: true, pdfUrl: true, status: true, amount: true } } }
      });
      if (!existing) return mutationError("Invoice not found.");
      const customerId = formString(formData, "customerId");
      const customer = await tx.customer.findFirst({ where: { id: customerId, companyId: user.companyId } });
      if (!customer) throw new Error("Customer not found.");

      const linkedReceipt = existing.receipt;
      const paidAmount = linkedReceipt ? invoiceRecordedPaid({ total, receipt: linkedReceipt }).toFixed(2) : amounts.paidAmount;
      if ((status === "DRAFT" || status === "CANCELLED") && Number(paidAmount) > 0) {
        return mutationError(linkedReceipt
          ? "Cancel the linked receipt before changing this invoice to Draft or Cancelled."
          : "Clear the recorded payment before changing this invoice to Draft or Cancelled.");
      }

      await tx.invoiceItem.deleteMany({ where: { invoiceId: id, companyId: user.companyId } });
      await tx.invoice.update({
        where: { id },
        data: {
          customerId,
          invoiceNumber: formString(formData, "documentNumber"),
          status: invoiceSettlementStatus(status, { total, ...amounts, paidAmount }),
          issueDate,
          dueDate,
          subtotal,
          total,
          paidAmount,
          refundableDeposit: amounts.refundableDeposit,
          importantNotes: nullableString(formData, "importantNotes"),
          paymentInfo: nullableString(formData, "paymentInfo"),
          remarks: nullableString(formData, "remarks"),
          templateKey: normalizeDocumentTemplateKey(formData.get("templateKey")),
          pdfNeedsRegeneration: Boolean(existing.pdfUrl),
          items: {
            create: items.map((item) => ({
              companyId: user.companyId,
              ...item
            }))
          }
        }
      });

      if (linkedReceipt) {
        await tx.receipt.update({
          where: { id: linkedReceipt.id },
          data: {
            customerId,
            pdfNeedsRegeneration: Boolean(linkedReceipt.pdfUrl)
          }
        });
      }

      await tx.payment.updateMany({
        where: {
          companyId: user.companyId,
          OR: [
            { invoiceId: id },
            ...(linkedReceipt ? [{ receiptId: linkedReceipt.id }] : [])
          ]
        },
        data: { customerId }
      });
      return mutationSuccess(`/invoices/${id}/edit?saved=1&preview=final`);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof FormInputError) return mutationError(error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return mutationError("This invoice changed while you were editing. Reload it and try again.");
    }
    throw error;
  }
}

export default async function EditInvoicePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string; preview?: string }>;
}) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const query = await searchParams;
  const [invoice, customers, settings] = await Promise.all([
    prisma.invoice.findFirst({
      where: { id, companyId: user.companyId },
      include: { items: { orderBy: { sortOrder: "asc" } }, receipt: { select: { status: true, amount: true } } }
    }),
    prisma.customer.findMany({ where: { companyId: user.companyId }, orderBy: { name: "asc" } }),
    ensureCompanySettings(user.companyId)
  ]);

  if (!invoice) notFound();
  const pdf = await getDocumentPdfState("INVOICE", invoice);

  return (
    <>
      <PageHeader title={`Edit ${invoice.invoiceNumber}`} eyebrow="Invoice" />
      {query.created || query.saved ? (
        <div className="mb-4 rounded-md border border-[#BBD7C1] bg-[#F0FAF2] px-3 py-2 text-sm text-[#2D6338]">
          {query.created ? "Invoice created. Generate a final PDF preview when you are ready." : "Invoice saved. Review the final PDF preview before sending."}
        </div>
      ) : null}
      <DocumentForm
        action={async (formData) => {
          "use server";
          formData.set("id", invoice.id);
          return updateInvoiceAction(formData);
        }}
        company={{
          name: user.company.name,
          email: user.company.email,
          phone: user.company.phone,
          address: user.company.address,
          logoUrl: versionedLogoUrl(settings?.logoUrl, settings?.updatedAt),
          ssmNumber: settings?.ssmNumber
        }}
        documentId={invoice.id}
        customers={customers.map((customer) => ({
          id: customer.id,
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          whatsapp: customer.whatsapp,
          address: customer.address
        }))}
        kind="invoice"
        paymentManagedByReceipt={Boolean(invoice.receipt)}
        initialPreviewMode={query.preview === "final" ? "final" : "live"}
        pdfNeedsRegeneration={invoice.pdfNeedsRegeneration}
        pdfVersion={invoice.pdfVersion}
        pdfState={pdf.preview}
        submitLabel="Save invoice"
        initial={{
          documentNumber: invoice.invoiceNumber,
          customerId: invoice.customerId,
          status: invoiceSettlementStatus(invoice.status, invoice),
          issueDate: dateInput(invoice.issueDate),
          dueDate: dateInput(invoice.dueDate),
          paidAmount: decimalInput(invoiceRecordedPaid(invoice)),
          refundableDeposit: decimalInput(invoice.refundableDeposit),
          importantNotes: invoice.importantNotes || "",
          paymentInfo: invoice.paymentInfo || "",
          remarks: invoice.remarks || "",
          templateKey: invoice.templateKey,
          items: invoice.items.map((item) => ({
            description: item.description,
            quantity: item.showQuantity ? decimalInput(item.quantity) : "",
            unitPrice: decimalInput(item.unitPrice)
          }))
        }}
      />
    </>
  );
}
