import "server-only";

import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { Readable } from "stream";
import { resolveStorageRoot } from "./storage-root";
import type { SaveFileInput, StorageProvider, StorageUsage } from "./types";

const STORAGE_ROOT = resolveStorageRoot();
const PUBLIC_ROOT = path.resolve(process.cwd(), "public");
const relativeToPublic = path.relative(PUBLIC_ROOT, STORAGE_ROOT);
const PRIVATE_PDF_ROOT = relativeToPublic.startsWith("..") || path.isAbsolute(relativeToPublic)
  ? STORAGE_ROOT
  : path.resolve(process.cwd(), ".invoice-storage");
const PUBLIC_URL_PREFIX = "/";
const USAGE_CACHE_TTL_MS = 60_000;
const usageCache = new Map<string, { expiresAt: number; usage: StorageUsage }>();

function logStorageWarning(message: string, details: Record<string, unknown>) {
  console.warn(
    message,
    Object.fromEntries(
      Object.entries(details).filter(([, value]) => value !== undefined && value !== null && value !== "")
    )
  );
}

function normalizeKey(keyOrUrl?: string | null) {
  if (!keyOrUrl) return null;
  const withoutQuery = keyOrUrl.split("?")[0] || "";
  return withoutQuery
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/+/, "")
    .replace(/\.\.+/g, "")
    .replace(/\\/g, "/");
}

async function writeReadable(readable: Readable, absolutePath: string, flags: string) {
  await new Promise<void>((resolve, reject) => {
    const output = fsSync.createWriteStream(absolutePath, { flags });
    readable.on("error", reject);
    output.on("error", reject);
    output.on("finish", resolve);
    readable.pipe(output);
  });
}

async function folderSize(folder: string): Promise<StorageUsage> {
  try {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    let bytes = 0;
    let files = 0;

    for (const entry of entries) {
      const entryPath = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        const child = await folderSize(entryPath);
        bytes += child.bytes;
        files += child.files;
      } else {
        const stat = await fs.stat(entryPath);
        bytes += stat.size;
        files += 1;
      }
    }

    return { bytes, files };
  } catch {
    return { bytes: 0, files: 0 };
  }
}

export class LocalStorageProvider implements StorageProvider {
  private absolutePathFor(keyOrUrl?: string | null) {
    const key = normalizeKey(keyOrUrl);
    if (!key) return null;

    const root = key === "private-pdfs" || key.startsWith("private-pdfs/") ? PRIVATE_PDF_ROOT : STORAGE_ROOT;
    const absolutePath = path.join(root, key);
    const relative = path.relative(root, absolutePath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) return null;

    return absolutePath;
  }

  private async removeEmptyAncestors(startDir: string) {
    const stopDirs = new Set([
      STORAGE_ROOT,
      PRIVATE_PDF_ROOT,
      path.join(STORAGE_ROOT, "uploads"),
      path.join(STORAGE_ROOT, "generated-pdfs"),
      path.join(PRIVATE_PDF_ROOT, "private-pdfs")
    ]);
    let current = startDir;

    while (!stopDirs.has(current)) {
      try {
        await fs.rmdir(current);
      } catch {
        return;
      }

      current = path.dirname(current);
    }
  }

  async saveFile(input: SaveFileInput) {
    if (!input?.key || typeof input.key !== "string") {
      throw new TypeError("Storage save failed: key must be a non-empty string.");
    }

    if (!input.data) {
      throw new TypeError("Storage save failed: file data is empty.");
    }

    const absolutePath = this.absolutePathFor(input.key);
    if (!absolutePath) throw new Error("Invalid storage key.");

    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    const flags = input.createOnly ? "wx" : "w";

    if (input.data instanceof Readable) {
      await writeReadable(input.data, absolutePath, flags);
    } else {
      await fs.writeFile(absolutePath, input.data, { flag: flags });
    }

    const stat = await fs.stat(absolutePath);
    const key = normalizeKey(input.key) || input.key;
    usageCache.clear();

    return {
      key,
      url: input.visibility === "private" ? key : `/${key}`,
      size: stat.size
    };
  }

  async deleteFile(keyOrUrl?: string | null) {
    const absolutePath = this.absolutePathFor(keyOrUrl);
    if (!absolutePath) return;

    usageCache.clear();

    try {
      await fs.unlink(absolutePath);
      await this.removeEmptyAncestors(path.dirname(absolutePath));
    } catch {
      try {
        await fs.access(absolutePath);
        logStorageWarning("Storage file deletion failed.", {
          key: normalizeKey(keyOrUrl),
          fileName: path.basename(absolutePath)
        });
      } catch {
        // Missing files should not break document, company, or settings updates.
      }
    }
  }

  async deletePrefix(prefix?: string | null) {
    const absolutePath = this.absolutePathFor(prefix);
    if (!absolutePath) return;

    try {
      await fs.rm(absolutePath, { recursive: true, force: true });
      usageCache.clear();
      await this.removeEmptyAncestors(path.dirname(absolutePath));
    } catch {
      logStorageWarning("Storage folder deletion failed.", {
        key: normalizeKey(prefix),
        folderName: path.basename(absolutePath)
      });
    }
  }

  getFileUrl(keyOrUrl?: string | null) {
    const key = normalizeKey(keyOrUrl);
    return key && !key.startsWith("private-pdfs/") ? `${PUBLIC_URL_PREFIX}${key}` : null;
  }

  async getStorageUsage(prefix = "uploads") {
    const cached = usageCache.get(prefix);
    if (cached && cached.expiresAt > Date.now()) return cached.usage;

    const absolutePath = this.absolutePathFor(prefix);
    const usage = absolutePath ? await folderSize(absolutePath) : { bytes: 0, files: 0 };
    usageCache.set(prefix, { usage, expiresAt: Date.now() + USAGE_CACHE_TTL_MS });
    return usage;
  }

  getLocalPath(keyOrUrl?: string | null) {
    return this.absolutePathFor(keyOrUrl);
  }
}
