import Link from "next/link";
import { notFound } from "next/navigation";
import { FinalPdfPreviewFrame } from "@/components/FinalPdfPreviewFrame";
import { PageHeader } from "@/components/PageHeader";
import { requireCompanyUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { documentPdfHref } from "@/lib/document-pdf-links";
import { IssuedPdfHistory } from "@/components/IssuedPdfHistory";
import { getDocumentPdfState } from "@/lib/document-pdf-state";

export default async function ReceiptPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const receipt = await prisma.receipt.findFirst({
    where: { id, companyId: user.companyId },
    select: {
      id: true,
      companyId: true,
      updatedAt: true,
      status: true,
      amount: true,
      receiptNumber: true,
      pdfNeedsRegeneration: true,
      pdfVersion: true
    }
  });

  if (!receipt) notFound();
  const pdf = await getDocumentPdfState("RECEIPT", receipt);
  const hasPayment = receipt.status === "PAID" && receipt.amount.gt(0);

  return (
    <>
      <PageHeader
        title={`Preview ${receipt.receiptNumber}`}
        eyebrow="Receipt"
        actions={
          <>
            <Link className="btn btn-secondary" href={`/receipts/${receipt.id}`}>
              Back to receipt
            </Link>
            {hasPayment && pdf.preview.latestAvailable && !receipt.pdfNeedsRegeneration ? (
              <a className="btn btn-primary" href={documentPdfHref("RECEIPT", receipt.id, receipt.pdfVersion)} download>
                Download PDF
              </a>
            ) : null}
          </>
        }
      />

      <section className="overflow-hidden rounded-lg border border-line bg-white shadow-soft">
        {hasPayment ? <FinalPdfPreviewFrame
          documentId={receipt.id}
          documentType="RECEIPT"
          pdfNeedsRegeneration={receipt.pdfNeedsRegeneration}
          pdfVersion={receipt.pdfVersion}
          pdfState={pdf.preview}
        /> : <p className="p-5 text-sm text-muted">A receipt PDF is available once the payment is posted.</p>}
      </section>
      {receipt.pdfVersion > 0 ? (
        <IssuedPdfHistory versions={pdf.versions} documentType="RECEIPT" documentId={receipt.id} />
      ) : null}
    </>
  );
}
