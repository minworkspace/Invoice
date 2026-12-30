import Link from "next/link";
import { notFound } from "next/navigation";
import { FinalPdfPreviewFrame } from "@/components/FinalPdfPreviewFrame";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { documentPdfHref } from "@/lib/document-pdf-links";
import { IssuedPdfHistory } from "@/components/IssuedPdfHistory";
import { getDocumentPdfState } from "@/lib/document-pdf-state";

export default async function QuotationPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const quotation = await prisma.quotation.findFirst({
    where: { id, companyId: user.companyId },
    select: {
      id: true,
      companyId: true,
      updatedAt: true,
      quotationNumber: true,
      pdfNeedsRegeneration: true,
      pdfVersion: true
    }
  });

  if (!quotation) notFound();
  const pdf = await getDocumentPdfState("QUOTATION", quotation);

  return (
    <>
      <PageHeader
        title={`Preview ${quotation.quotationNumber}`}
        eyebrow="Quotation"
        actions={
          <>
            <Link className="btn btn-secondary" href={`/quotations/${quotation.id}`}>
              Back to quotation
            </Link>
            {pdf.preview.latestAvailable && !quotation.pdfNeedsRegeneration ? (
              <a className="btn btn-primary" href={documentPdfHref("QUOTATION", quotation.id, quotation.pdfVersion)} download>
                Download PDF
              </a>
            ) : null}
          </>
        }
      />

      <section className="overflow-hidden rounded-lg border border-line bg-white shadow-soft">
        <FinalPdfPreviewFrame
          documentId={quotation.id}
          documentType="QUOTATION"
          pdfNeedsRegeneration={quotation.pdfNeedsRegeneration}
          pdfVersion={quotation.pdfVersion}
          pdfState={pdf.preview}
        />
      </section>
      {quotation.pdfVersion > 0 ? (
        <IssuedPdfHistory versions={pdf.versions} documentType="QUOTATION" documentId={quotation.id} />
      ) : null}
    </>
  );
}
