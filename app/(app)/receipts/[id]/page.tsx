import Link from "next/link";
import { DocumentType } from "@prisma/client";
import { notFound } from "next/navigation";
import { DeleteDocumentButton } from "@/components/DeleteDocumentButton";
import { PageHeader } from "@/components/PageHeader";
import { SuccessModal } from "@/components/SuccessModal";
import { StatusPill } from "@/components/StatusPill";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { money, shortDate } from "@/lib/format";
import { requireCompanyUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { documentPdfHref } from "@/lib/document-pdf-links";
import { IssuedPdfHistory } from "@/components/IssuedPdfHistory";
import { IssueDocumentPdf, OriginalPdfNotice } from "@/components/DocumentPdfAction";
import { getDocumentPdfState } from "@/lib/document-pdf-state";

export default async function ReceiptDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pdf?: string; created?: string; error?: string }>;
}) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const query = await searchParams;
  const receipt = await prisma.receipt.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      company: {
        select: {
          settings: {
            select: {
              defaultImportantNotes: true,
              paymentInfo: true
            }
          }
        }
      },
      customer: true,
      invoice: true,
      payments: { orderBy: { paidAt: "desc" } }
    }
  });

  if (!receipt) notFound();
  const pdf = await getDocumentPdfState(DocumentType.RECEIPT, receipt);
  const hasPayment = receipt.status === "PAID" && receipt.amount.gt(0);

  return (
    <>
      <PageHeader
        title={receipt.receiptNumber}
        eyebrow="Receipt"
        actions={
          <>
            {hasPayment ? <Link className="btn btn-secondary" href={`/receipts/${receipt.id}/preview`}>
              Preview
            </Link> : null}
            <Link className="btn btn-secondary" href={`/receipts/${receipt.id}/edit`}>
              Edit
            </Link>
            {hasPayment ? <IssueDocumentPdf documentType={DocumentType.RECEIPT} id={receipt.id} version={receipt.pdfVersion} state={pdf.preview} /> : null}
            {hasPayment && pdf.preview.latestAvailable && !receipt.pdfNeedsRegeneration ? (
              <a className={`btn ${query.pdf === "generated" ? "btn-primary" : "btn-secondary"}`} href={documentPdfHref(DocumentType.RECEIPT, receipt.id, receipt.pdfVersion)} download>
                Download PDF
              </a>
            ) : null}
            {hasPayment ? <WhatsAppButton
              documentType="RECEIPT"
              documentId={receipt.id}
              documentNumber={receipt.receiptNumber}
              amount={money(receipt.amount)}
              defaultPhone={receipt.customer.whatsapp}
            /> : null}
            <Link className="btn btn-primary" href={`/invoices/${receipt.invoice.id}`}>
              View invoice
            </Link>
            {receipt.pdfVersion > 0 ? (
              <a className="btn btn-secondary" href="#issued-pdfs">Issued versions</a>
            ) : null}
            {!receipt.pdfUrl ? <DeleteDocumentButton
              action={`/api/receipts/${receipt.id}/delete`}
              buttonClassName="btn btn-secondary"
              description="This receipt will be permanently deleted. If it is the latest draft receipt, its number will be reused for the next new receipt."
              returnTo="/receipts"
              title="Delete receipt?"
            /> : null}
          </>
        }
      />

      <SuccessModal
        message="Receipt created successfully from invoice. You are now viewing the new receipt."
        open={query.created === "from-invoice"}
        primaryLabel="Bring me there"
        title="Receipt created"
      />

      <OriginalPdfNotice state={pdf.preview} canIssue={hasPayment} />

      {query.pdf === "generated" ? (
        <div className="mb-4 rounded-md border border-[#4C9A68]/25 bg-[#E9F7EE] px-3 py-2 text-sm text-[#2F7047]">
          {pdf.preview.latestReplacement ? "Replacement PDF" : "PDF"} version {receipt.pdfVersion} issued and saved in version history.
        </div>
      ) : null}

      {query.error === "pdf-generation" ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          PDF generation failed. Please check company settings and uploaded logo/chop files, then try again.
        </div>
      ) : null}
      {query.error === "pdf-conflict" || query.error === "issued-document" ? (
        <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {query.error === "pdf-conflict"
            ? "This document changed while the PDF was being issued. Reload and try again."
            : "This record has an issued PDF or a linked issued receipt and cannot be deleted."}
        </p>
      ) : null}

      {receipt.pdfNeedsRegeneration ? (
        <div className="mb-4 rounded-md border border-[#CFAE43]/30 bg-[#FFF8DF] px-3 py-2 text-sm text-[#765B00]">
          The document has changed since its last issued PDF. Check version history for available downloads.
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="panel min-w-0 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Received from</p>
              <h3 className="mt-1 text-xl font-bold">{receipt.customer.name}</h3>
              <p className="mt-1 whitespace-pre-line text-sm text-muted">{receipt.customer.address || "-"}</p>
            </div>
            <StatusPill status={receipt.status} />
          </div>

          <div className="mt-8 rounded-md border border-line bg-paper p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{hasPayment ? "Amount received" : "Receipt amount (not posted)"}</p>
            <p className="mt-2 text-4xl font-bold">{money(receipt.amount)}</p>
            <p className="mt-2 text-sm text-muted">For invoice {receipt.invoice.invoiceNumber}</p>
          </div>

          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Notes</p>
            <p className="mt-2 whitespace-pre-line text-sm">{receipt.notes || "-"}</p>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <TextPanel
              title="Important notes"
              value={receipt.importantNotes ?? receipt.company.settings?.defaultImportantNotes}
            />
            <TextPanel title="Payment info" value={receipt.paymentInfo ?? receipt.company.settings?.paymentInfo} />
          </div>
        </div>

        <aside className="panel min-w-0 space-y-4 [overflow-wrap:anywhere] h-fit">
          <DetailRow label="Receipt date" value={shortDate(receipt.receiptDate)} />
          <DetailRow label="Invoice" value={receipt.invoice.invoiceNumber} />
          <DetailRow label="Payment method" value={receipt.paymentMethod || "-"} />
          <DetailRow label="Amount" value={money(receipt.amount)} strong />
          <DetailRow label="Last issued" value={shortDate(receipt.pdfGeneratedAt)} />
        </aside>
      </section>
      {receipt.pdfVersion > 0 ? (
        <IssuedPdfHistory versions={pdf.versions} documentType={DocumentType.RECEIPT} documentId={receipt.id} />
      ) : null}
    </>
  );
}

function TextPanel({ title, value }: { title: string; value?: string | null }) {
  return (
    <div className="rounded-md border border-line bg-paper p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
      <p className="mt-2 whitespace-pre-line text-sm">{value || "-"}</p>
    </div>
  );
}

function DetailRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line pb-3 last:border-b-0 last:pb-0">
      <span className="text-sm text-muted">{label}</span>
      <span className={`text-right text-sm ${strong ? "font-bold text-ink" : "text-ink"}`}>{value}</span>
    </div>
  );
}
