import { lstat } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicCompanyImagePath } from "@/lib/storage/public-assets";

async function maintenanceActive() {
  if (process.env.NODE_ENV !== "production") return false;
  const root = process.env.STORAGE_ROOT?.trim();
  if (!root || !path.isAbsolute(root) || path.resolve(root) !== root || root === path.parse(root).root) return true;

  const control = path.join(path.dirname(root), ".invoice-control");
  try {
    const directory = await lstat(control);
    if (!directory.isDirectory() || directory.uid !== process.getuid?.() || (directory.mode & 0o077) !== 0) return true;
    try {
      await lstat(path.join(control, "maintenance"));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return true;
      const current = await lstat(control);
      return current.dev !== directory.dev || current.ino !== directory.ino || current.mode !== directory.mode || current.uid !== directory.uid;
    }
  } catch {
    return true;
  }
}

export async function middleware(request: NextRequest) {
  if (await maintenanceActive()) {
    return new NextResponse("Invoice is temporarily unavailable for maintenance.", {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Retry-After": "60"
      }
    });
  }
  const pathname = request.nextUrl.pathname;
  if (
    /^\/(?:generated-pdfs|private-pdfs)(?:\/|$)/.test(pathname) ||
    (pathname.startsWith("/uploads/") && !isPublicCompanyImagePath(pathname))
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
  runtime: "nodejs",
  matcher: ["/:path*"]
};
