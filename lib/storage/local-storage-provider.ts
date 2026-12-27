import "server-only";

import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { Readable } from "stream";
import { resolveStorageRoot } from "./storage-root";
import { normalizeStorageKey, resolveLocalStoragePath, resolvePrivatePdfRoot } from "./local-path";
import type { SaveFileInput, StorageProvider, StorageUsage } from "./types";

const STORAGE_ROOT = resolveStorageRoot();
const PRIVATE_PDF_ROOT = resolvePrivatePdfRoot(STORAGE_ROOT);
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
    return resolveLocalStoragePath(STORAGE_ROOT, keyOrUrl);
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
    const key = normalizeStorageKey(input.key) || input.key;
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
          key: normalizeStorageKey(keyOrUrl),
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
        key: normalizeStorageKey(prefix),
        folderName: path.basename(absolutePath)
      });
    }
  }

  getFileUrl(keyOrUrl?: string | null) {
    const key = normalizeStorageKey(keyOrUrl);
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
