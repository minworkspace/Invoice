import type { PdfPreviewState } from "@/lib/document-pdf-links";

export function OriginalPdfNotice({ state, canIssue = true }: { state: PdfPreviewState; canIssue?: boolean }) {
  if (!state.originalUnavailable) return null;
  return (
    <div className="mb-4 rounded-md border border-[#CFAE43]/30 bg-[#FFF8DF] px-3 py-2 text-sm text-[#765B00]">
      <p className="font-semibold">Original PDF unavailable</p>
      {state.canReplaceOriginal && canIssue ? (
        <p>Issue a replacement from the current saved details. Its issue date will be recorded separately from the document date.</p>
      ) : !state.canReplaceOriginal ? <p>Ask your administrator to verify the original PDF.</p> : null}
    </div>
  );
}

export function IssueDocumentPdf({ documentType, id, version, state }: {
  documentType: "INVOICE" | "QUOTATION" | "RECEIPT";
  id: string;
  version: number;
  state: PdfPreviewState;
}) {
  if (state.originalUnavailable && !state.canReplaceOriginal) return null;
  return (
    <form action="/api/documents/generate-pdf" method="post">
      <input type="hidden" name="documentType" value={documentType} />
      <input type="hidden" name="documentId" value={id} />
      {state.canReplaceOriginal ? <>
        <input type="hidden" name="issueReplacement" value="1" />
        <input type="hidden" name="expectedVersion" value={version} />
        <input type="hidden" name="expectedUpdatedAt" value={state.expectedUpdatedAt} />
      </> : null}
      <button className="btn btn-secondary" type="submit">
        {state.canReplaceOriginal ? "Issue replacement PDF" : version > 0 ? "Issue new PDF version" : "Issue PDF"}
      </button>
    </form>
  );
}
