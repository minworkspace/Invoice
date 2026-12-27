import { requireCompanyUser } from "@/lib/auth";
import { deleteQuotationDocument } from "@/lib/document-delete";
import { localRedirect, safeReturnPath } from "@/lib/redirect-response";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCompanyUser();
  const { id } = await params;
  const returnTo = safeReturnPath(new URL(request.url).searchParams.get("returnTo"), "/quotations");

  const result = await deleteQuotationDocument(user.companyId, id);
  if (result === "issued") return localRedirect(`/quotations/${id}?error=issued-document`);

  return localRedirect(returnTo);
}
