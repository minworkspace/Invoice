import type { DocumentType } from "@prisma/client";
import { documentPdfHref, pdfIssuanceDate } from "@/lib/document-pdf-links";
import type { IssuedPdfVersion } from "@/lib/document-pdf-state";

const issuedDate = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short" });

export function IssuedPdfHistory({
  versions,
  documentType,
  documentId
}: {
  versions: IssuedPdfVersion[];
  documentType: DocumentType;
  documentId: string;
}) {
  if (versions.length === 0) return null;

  return (
    <section id="issued-pdfs" className="panel mt-6 scroll-mt-44 lg:scroll-mt-20" aria-labelledby="issued-pdfs-heading">
      <h3 id="issued-pdfs-heading" className="text-lg font-bold">Issued PDF versions</h3>
      <p className="mt-1 text-sm text-muted">Available downloads use the saved file for that version.</p>
      <ul className="mt-4 space-y-3">
        {versions.map((issued) => (
          <li key={issued.version} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-4 py-3">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-semibold">
                Version {issued.version}{issued.documentNumber ? ` · ${issued.documentNumber}` : ""}
              </p>
              <p className="text-xs text-muted">
                {issued.replacement
                  ? `Replacement PDF from saved details · ${issued.issuedAt ? `Issued ${pdfIssuanceDate(issued.issuedAt.toISOString())}` : "Issue date unavailable"}`
                  : <>{issued.legacy ? "Archived PDF · " : ""}{issued.issuedAt ? issuedDate.format(issued.issuedAt) : "Issue date unavailable"}</>}
              </p>
            </div>
            {issued.available ? <div className="flex flex-wrap gap-2">
              <a className="btn btn-secondary" href={documentPdfHref(documentType, documentId, issued.version, true)}
                target="_blank" rel="noopener" aria-label={`Open version ${issued.version}`}>
                Open PDF
              </a>
              <a className="btn btn-secondary" href={documentPdfHref(documentType, documentId, issued.version)}
                download aria-label={`Download version ${issued.version}`}>
                Download
              </a>
            </div> : <span className="text-sm text-muted">{issued.legacy ? "Original PDF unavailable" : "PDF file unavailable"}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
