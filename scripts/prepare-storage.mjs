import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function resolveStorageRoot() {
  const configuredRoot = process.env.STORAGE_ROOT?.trim();
  if (configuredRoot) {
    if (process.env.NODE_ENV === "production" && !path.isAbsolute(configuredRoot)) {
      throw new Error("STORAGE_ROOT must be an absolute path in production.");
    }
    const resolvedRoot = path.resolve(configuredRoot);
    if (process.env.NODE_ENV === "production" && isInside(process.cwd(), resolvedRoot)) {
      throw new Error("STORAGE_ROOT must be outside the deployed application directory.");
    }
    return resolvedRoot;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "STORAGE_ROOT is required in production and must point to a persistent directory outside the deployed app."
    );
  }

  return path.join(process.cwd(), "public");
}

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function copyLegacyFolder(source, destination) {
  if (!(await exists(source)) || path.resolve(source) === path.resolve(destination)) return;
  await fs.mkdir(destination, { recursive: true });
  await fs.cp(source, destination, { recursive: true, force: false, errorOnExist: false });
}

async function assertWritable(storageRoot) {
  const probePath = path.join(storageRoot, `.write-test-${randomUUID()}`);

  try {
    await fs.writeFile(probePath, "ok", { flag: "wx" });
  } finally {
    await fs.rm(probePath, { force: true });
  }
}

async function main() {
  const storageRoot = resolveStorageRoot();
  const legacyPublicRoot = path.join(process.cwd(), "public");

  await fs.mkdir(path.join(storageRoot, "uploads"), { recursive: true });
  await fs.mkdir(path.join(storageRoot, "generated-pdfs"), { recursive: true });
  await assertWritable(storageRoot);

  await copyLegacyFolder(path.join(legacyPublicRoot, "uploads"), path.join(storageRoot, "uploads"));
  await copyLegacyFolder(
    path.join(legacyPublicRoot, "generated-pdfs"),
    path.join(storageRoot, "generated-pdfs")
  );

  console.log(`Persistent storage ready at ${storageRoot}`);
}

main().catch((error) => {
  console.error("Persistent storage preparation failed.", error);
  process.exit(1);
});
