import "server-only";

import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getLocalFilePath } from "./index";

const CONTENT_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".webp": "image/webp"
};

export async function serveLocalStoredFile(key: string) {
  const filePath = getLocalFilePath(key);
  if (!filePath) return new Response("Not found", { status: 404 });

  try {
    const stat = await fsPromises.stat(filePath);
    if (!stat.isFile()) return new Response("Not found", { status: 404 });

    const extension = path.extname(filePath).toLowerCase();
    const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream<Uint8Array>;

    return new Response(stream, {
      headers: {
        "Cache-Control": "public, max-age=3600",
        "Content-Length": String(stat.size),
        "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.warn("Stored file could not be served.", {
        key,
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error)
      });
    }

    return new Response("Not found", { status: 404 });
  }
}
