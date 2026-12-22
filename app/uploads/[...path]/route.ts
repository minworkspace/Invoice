import { serveLocalStoredFile } from "@/lib/storage/serve-local-file";
import { isPublicCompanyImage } from "@/lib/storage/public-assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const key = `uploads/${path.join("/")}`;
  if (!isPublicCompanyImage(key)) return new Response(null, { status: 404 });

  return serveLocalStoredFile(key);
}
