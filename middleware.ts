import { NextResponse, type NextRequest } from "next/server";
import { isPublicCompanyImage } from "@/lib/storage/public-assets";

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (
    /^\/(?:generated-pdfs|private-pdfs)(?:\/|$)/.test(pathname) ||
    (pathname.startsWith("/uploads/") && !isPublicCompanyImage(pathname.slice(1)))
  ) {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const response = NextResponse.next();
  const accept = request.headers.get("accept") || "";

  if (accept.includes("text/html") || request.headers.has("rsc")) {
    response.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
