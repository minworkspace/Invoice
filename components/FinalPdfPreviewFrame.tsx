"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { documentPdfHref, pdfIssuanceDate, type PdfPreviewState } from "@/lib/document-pdf-links";

type FinalPdfPreviewFrameProps = {
  documentId?: string;
  documentType: "INVOICE" | "QUOTATION" | "RECEIPT";
  pdfVersion?: number;
  pdfState?: PdfPreviewState;
  pdfNeedsRegeneration?: boolean;
  hasUnsavedChanges?: boolean;
};

function withViewerHints(url: string) {
  if (url.includes("#")) return url;
  return `${url}#toolbar=0&navpanes=0&scrollbar=1&view=FitH`;
}

export function FinalPdfPreviewFrame({
  documentId,
  documentType,
  pdfVersion = 0,
  pdfState,
  pdfNeedsRegeneration = false,
  hasUnsavedChanges = false
}: FinalPdfPreviewFrameProps) {
  const router = useRouter();
  const [issued, setIssued] = useState<{ version: number; replacement?: boolean; issuedAt?: string } | null>(null);
  const showedVersion = issued && issued.version >= pdfVersion ? issued : null;
  const issuedVersion = showedVersion?.version ?? (pdfNeedsRegeneration || pdfState?.latestAvailable === false ? 0 : pdfVersion);
  const isOutdated = pdfNeedsRegeneration && issuedVersion === 0;
  const replacement = showedVersion?.replacement ?? pdfState?.latestReplacement;
  const issuedAt = showedVersion?.issuedAt ?? pdfState?.latestIssuedAt;
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  async function issuePdf() {
    if (!documentId || hasUnsavedChanges || (pdfState?.originalUnavailable && !pdfState.canReplaceOriginal)) return;

    setIsGenerating(true);
    setError("");

    try {
      const formData = new FormData();
      formData.set("documentType", documentType);
      formData.set("documentId", documentId);
      if (pdfState?.canReplaceOriginal) {
        formData.set("issueReplacement", "1");
        formData.set("expectedVersion", String(pdfVersion));
        formData.set("expectedUpdatedAt", pdfState.expectedUpdatedAt);
      }

      const response = await fetch("/api/documents/generate-pdf?return=json", {
        method: "POST",
        body: formData
      });
      const data = (await response.json().catch(() => null)) as {
        version?: number; replacement?: boolean; issuedAt?: string; error?: string;
      } | null;

      if (!response.ok || !data?.version) {
        throw new Error(data?.error || "Could not issue the PDF.");
      }

      setIssued({ version: data.version, replacement: data.replacement, issuedAt: data.issuedAt });
      router.refresh();
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Could not issue the PDF.");
    } finally {
      setIsGenerating(false);
    }
  }

  if (!documentId || hasUnsavedChanges) {
    return (
      <div className="flex h-full min-h-[520px] items-center justify-center bg-paper p-6 text-center">
        <div className="max-w-sm rounded-lg border border-line bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-ink">Save changes before issuing a PDF.</p>
        </div>
      </div>
    );
  }

  if (!issuedVersion && pdfState?.originalUnavailable) {
    return (
      <div className="flex h-full min-h-[520px] items-center justify-center bg-paper p-6 text-center">
        <div className="max-w-sm rounded-lg border border-line bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-ink">Original PDF unavailable</p>
          <p className="mt-2 text-sm text-muted">{pdfState.canReplaceOriginal
            ? "Issue a replacement from the current saved details. Its issue date will be recorded separately from the document date."
            : "Ask your administrator to verify the original PDF."}</p>
          {pdfState.canReplaceOriginal ? <button className="btn btn-primary mt-4" type="button" onClick={issuePdf} disabled={isGenerating}>
            {isGenerating ? "Issuing..." : "Issue replacement PDF"}
          </button> : null}
          {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
        </div>
      </div>
    );
  }

  if (!issuedVersion) {
    return (
      <div className="flex h-full min-h-[520px] items-center justify-center bg-paper p-6 text-center">
        <div className="max-w-sm rounded-lg border border-line bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-ink">{isOutdated
            ? "This document has changes. Issue a new version when it’s ready."
            : pdfVersion > 0 ? "The last issued PDF file is unavailable." : "No PDF has been issued yet."}</p>
          <button className="btn btn-primary mt-4" type="button" onClick={issuePdf} disabled={isGenerating}>
            {isGenerating ? "Issuing..." : pdfVersion > 0 ? "Issue new PDF version" : "Issue PDF"}
          </button>
          {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
        </div>
      </div>
    );
  }

  const frameUrl = withViewerHints(documentPdfHref(documentType, documentId, issuedVersion, true));
  return (
    <div className="h-full min-h-[520px] bg-paper p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2">
        <div>
          <p className="text-sm font-semibold text-ink">{replacement ? "Replacement PDF" : "Issued PDF"} · Version {issuedVersion}</p>
          <p className="text-xs text-muted">{replacement && issuedAt
            ? `Issued ${pdfIssuanceDate(issuedAt)} from saved details.` : "Download saves this exact version."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-secondary" href={frameUrl} target="_blank" rel="noopener">
            Open PDF
          </a>
          <a className="btn btn-secondary" href={documentPdfHref(documentType, documentId, issuedVersion)} download>
            Download PDF
          </a>
        </div>
      </div>
      <iframe className="h-full min-h-[760px] w-full rounded-md border border-line bg-white" src={frameUrl} title="Final PDF preview" />
    </div>
  );
}
