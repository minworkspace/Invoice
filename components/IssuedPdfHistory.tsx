import type { DocumentType } from "@prisma/client";
import { documentPdfHref } from "@/lib/document-pdf-links";
import { prisma } from "@/lib/prisma";

const issuedDate = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short" });

export async function IssuedPdfHistory({
  companyId,
  documentType,
  documentId
}: {
  companyId: string;
  documentType: DocumentType;
  documentId: string;
}) {
  const versions = await prisma.issuedDocumentPdf.findMany({
    where: { companyId, documentType, documentId },
    orderBy: { version: "desc" },
    select: { version: true, documentNumber: true, legacy: true, issuedAt: true }
  });
  if (versions.length === 0) return null;

  return (
    <section id="issued-pdfs" className="panel mt-6 scroll-mt-44 lg:scroll-mt-20" aria-labelledby="issued-pdfs-heading">
      <h3 id="issued-pdfs-heading" className="text-lg font-bold">Issued PDF versions</h3>
      <p className="mt-1 text-sm text-muted">Each version shows the PDF exactly as it was issued.</p>
      <ul className="mt-4 space-y-3">
        {versions.map((issued) => (
          <li key={issued.version} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-4 py-3">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-semibold">
                Version {issued.version}{issued.documentNumber ? ` · ${issued.documentNumber}` : ""}
              </p>
              <p className="text-xs text-muted">
                {issued.legacy ? "Archived existing PDF · " : ""}
                {issued.issuedAt ? issuedDate.format(issued.issuedAt) : "Issue date unavailable"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-secondary" href={documentPdfHref(documentType, documentId, issued.version, true)}
                target="_blank" rel="noopener" aria-label={`Open version ${issued.version}`}>
                Open PDF
              </a>
              <a className="btn btn-secondary" href={documentPdfHref(documentType, documentId, issued.version)}
                download aria-label={`Download version ${issued.version}`}>
                Download
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
