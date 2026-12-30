import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { ReceiptForm } from "@/components/ReceiptForm";
import { normalizeDocumentTemplateKey } from "@/components/document-templates/template-registry";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";
import { dateInput, decimalInput } from "@/lib/format";
import { FormInputError, formDate, formMoney, formStatus, formString, nullableString } from "@/lib/forms";
import { invoiceSettlementStatus } from "@/lib/invoice-amounts";
import { versionedLogoUrl } from "@/lib/logo-shared";
import { prisma } from "@/lib/prisma";
import { getDocumentPdfState } from "@/lib/document-pdf-state";
import { ensureCompanySettings } from "@/lib/company-settings";
import { authorizeCompanyMutation } from "@/lib/mutation-auth";
import { mutationError, mutationSuccess } from "@/lib/mutation-result";

async function updateReceiptAction(formData: FormData) {
  "use server";
  const authorization = await authorizeCompanyMutation();
  if (authorization.result) return authorization.result;
  const user = authorization.user;
  const id = formString(formData, "id");

  try {
    const status = formStatus(formData);
    const receiptDate = formDate(formData, "receiptDate");
    const amount = formMoney(formData, "amount");
    const paymentMethod = nullableString(formData, "paymentMethod");
    if (status === "PAID" && Number(amount) <= 0) {
      return mutationError("Enter the amount actually received before marking the receipt paid.");
    }

    return await prisma.$transaction(async (tx) => {
      const existing = await tx.receipt.findFirst({
        where: { id, companyId: user.companyId },
        select: {
          invoiceId: true,
          customerId: true,
          pdfUrl: true,
          invoice: { select: { status: true, pdfUrl: true, total: true, refundableDeposit: true } }
        }
      });
      if (!existing) return mutationError("Receipt not found.");
      if (status === "PAID" && (existing.invoice.status === "DRAFT" || existing.invoice.status === "CANCELLED")) {
        return mutationError("The invoice must be Sent or Confirmed before marking this receipt paid.");
      }
      await tx.receipt.update({
        where: { id },
        data: {
          receiptNumber: formString(formData, "receiptNumber"),
          status,
          receiptDate,
          amount,
          paymentMethod,
          importantNotes: formString(formData, "importantNotes"),
          paymentInfo: formString(formData, "paymentInfo"),
          notes: nullableString(formData, "notes"),
          templateKey: normalizeDocumentTemplateKey(formData.get("templateKey")),
          pdfNeedsRegeneration: Boolean(existing.pdfUrl)
        }
      });

      if (status === "PAID") {
        const paymentData = { amount, paidAt: receiptDate, method: paymentMethod };
        const { count } = await tx.payment.updateMany({
          where: { companyId: user.companyId, receiptId: id },
          data: paymentData
        });
        if (count === 0) {
          await tx.payment.create({
            data: {
              ...paymentData,
              companyId: user.companyId,
              customerId: existing.customerId,
              invoiceId: existing.invoiceId,
              receiptId: id
            }
          });
        }
      }

      const paidAmount = status === "PAID" ? amount : "0.00";
      await tx.invoice.update({
        where: { id: existing.invoiceId },
        data: {
          paidAmount,
          status: invoiceSettlementStatus(existing.invoice.status, { ...existing.invoice, paidAmount }),
          pdfNeedsRegeneration: Boolean(existing.invoice.pdfUrl)
        }
      });
      return mutationSuccess(`/receipts/${id}/edit?saved=1&preview=final`);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof FormInputError) return mutationError(error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return mutationError("This receipt changed while you were editing. Reload it and try again.");
    }
    throw error;
  }
}

export default async function EditReceiptPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; preview?: string }>;
}) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const query = await searchParams;
  const [receipt, settings] = await Promise.all([
    prisma.receipt.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        company: true,
        customer: true,
        invoice: {
          include: {
            items: { orderBy: { sortOrder: "asc" } }
          }
        }
      }
    }),
    ensureCompanySettings(user.companyId)
  ]);

  if (!receipt) notFound();
  const pdf = await getDocumentPdfState("RECEIPT", receipt);

  return (
    <>
      <PageHeader title={`Edit ${receipt.receiptNumber}`} eyebrow="Receipt" />
      {query.saved ? (
        <div className="mb-4 rounded-md border border-[#BBD7C1] bg-[#F0FAF2] px-3 py-2 text-sm text-[#2D6338]">
          Receipt saved. Review the final PDF preview before sending.
        </div>
      ) : null}
      <ReceiptForm
        action={async (formData) => {
          "use server";
          formData.set("id", receipt.id);
          return updateReceiptAction(formData);
        }}
        initialPreviewMode={query.preview === "final" ? "final" : "live"}
        documentId={receipt.id}
        pdfNeedsRegeneration={receipt.pdfNeedsRegeneration}
        pdfVersion={receipt.pdfVersion}
        pdfState={pdf.preview}
        company={{
          name: receipt.company.name,
          email: receipt.company.email,
          phone: receipt.company.phone,
          address: receipt.company.address,
          logoUrl: versionedLogoUrl(settings?.logoUrl, settings?.updatedAt),
          chopUrl: versionedLogoUrl(settings?.chopUrl, settings?.updatedAt),
          ssmNumber: settings?.ssmNumber,
          paymentInfo: receipt.paymentInfo ?? settings?.paymentInfo,
          importantNotes: receipt.importantNotes ?? settings?.defaultImportantNotes
        }}
        customer={{
          name: receipt.customer.name,
          phone: receipt.customer.phone,
          address: receipt.customer.address
        }}
        invoice={{
          invoiceNumber: receipt.invoice.invoiceNumber,
          total: decimalInput(receipt.invoice.total),
          refundableDeposit: decimalInput(receipt.invoice.refundableDeposit),
          items: receipt.invoice.items.map((item) => ({
            description: item.description,
            lineTotal: decimalInput(item.lineTotal)
          }))
        }}
        initial={{
          receiptNumber: receipt.receiptNumber,
          receiptDate: dateInput(receipt.receiptDate),
          status: receipt.status,
          amount: decimalInput(receipt.amount),
          paymentMethod: receipt.paymentMethod,
          importantNotes: receipt.importantNotes ?? settings?.defaultImportantNotes,
          paymentInfo: receipt.paymentInfo ?? settings?.paymentInfo,
          notes: receipt.notes,
          templateKey: receipt.templateKey
        }}
      />
    </>
  );
}
