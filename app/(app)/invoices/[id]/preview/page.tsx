import Link from "next/link";
import { notFound } from "next/navigation";
import { FinalPdfPreviewFrame } from "@/components/FinalPdfPreviewFrame";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { documentPdfHref } from "@/lib/document-pdf-links";
import { IssuedPdfHistory } from "@/components/IssuedPdfHistory";
import { getDocumentPdfState } from "@/lib/document-pdf-state";

export default async function InvoicePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const invoice = await prisma.invoice.findFirst({
    where: { id, companyId: user.companyId },
    select: {
      id: true,
      companyId: true,
      updatedAt: true,
      invoiceNumber: true,
      pdfNeedsRegeneration: true,
      pdfVersion: true
    }
  });

  if (!invoice) notFound();
  const pdf = await getDocumentPdfState("INVOICE", invoice);

  return (
    <>
      <PageHeader
        title={`Preview ${invoice.invoiceNumber}`}
        eyebrow="Invoice"
        actions={
          <>
            <Link className="btn btn-secondary" href={`/invoices/${invoice.id}`}>
              Back to invoice
            </Link>
            {pdf.preview.latestAvailable && !invoice.pdfNeedsRegeneration ? (
              <a className="btn btn-primary" href={documentPdfHref("INVOICE", invoice.id, invoice.pdfVersion)} download>
                Download PDF
              </a>
            ) : null}
          </>
        }
      />

      <section className="overflow-hidden rounded-lg border border-line bg-white shadow-soft">
        <FinalPdfPreviewFrame
          documentId={invoice.id}
          documentType="INVOICE"
          pdfNeedsRegeneration={invoice.pdfNeedsRegeneration}
          pdfVersion={invoice.pdfVersion}
          pdfState={pdf.preview}
        />
      </section>
      {invoice.pdfVersion > 0 ? (
        <IssuedPdfHistory versions={pdf.versions} documentType="INVOICE" documentId={invoice.id} />
      ) : null}
    </>
  );
}
