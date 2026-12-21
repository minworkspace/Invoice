import path from "node:path";

export function isWithinPath(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export function normalizeStorageKey(keyOrUrl?: string | null) {
  if (!keyOrUrl) return null;
  return (keyOrUrl.split("?")[0] || "")
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/+/, "")
    .replace(/\.\.+/g, "")
    .replace(/\\/g, "/");
}

export function resolvePrivatePdfRoot(storageRoot: string) {
  return isWithinPath(path.resolve("public"), storageRoot) ? path.resolve(".invoice-storage") : storageRoot;
}

export function resolveLocalStoragePath(storageRoot: string, keyOrUrl?: string | null) {
  const key = normalizeStorageKey(keyOrUrl);
  if (!key) return null;
  const root = key === "private-pdfs" || key.startsWith("private-pdfs/") ? resolvePrivatePdfRoot(storageRoot) : storageRoot;
  const absolutePath = path.join(root, key);
  return isWithinPath(root, absolutePath) ? absolutePath : null;
}
