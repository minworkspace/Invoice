export function documentPdfHref(documentType: string, id: string, version: number, inline = false) {
  const query = new URLSearchParams({ version: String(version) });
  if (inline) query.set("inline", "1");
  return `/api/documents/${documentType.toLowerCase()}/${encodeURIComponent(id)}/pdf?${query}`;
}

export type PdfPreviewState = {
  originalUnavailable: boolean;
  canReplaceOriginal: boolean;
  latestAvailable: boolean;
  latestReplacement: boolean;
  latestIssuedAt: string | null;
  expectedUpdatedAt: string;
};

export function isReplacementPdf(key: string) {
  return key.startsWith("private-pdfs/") && /\/v(?:[2-9]|[1-9]\d+)-replacement-[a-f\d-]{36}\.pdf$/i.test(key);
}

export function pdfIssuanceDate(isoDate: string) {
  return `${isoDate.slice(0, 16).replace("T", " ")} UTC`;
}
