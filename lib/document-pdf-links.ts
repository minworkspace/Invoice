export function documentPdfHref(documentType: string, id: string, version: number, inline = false) {
  const query = new URLSearchParams({ version: String(version) });
  if (inline) query.set("inline", "1");
  return `/api/documents/${documentType.toLowerCase()}/${encodeURIComponent(id)}/pdf?${query}`;
}
