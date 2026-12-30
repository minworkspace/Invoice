import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveStorageRoot } from "./storage-root.mjs";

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
  if (process.argv.includes("--check-only")) {
    process.env.NODE_ENV = "production";
    const storageRoot = resolveStorageRoot();
    const storagePath = await fs.realpath(storageRoot);
    const releasePath = await fs.realpath(process.cwd());
    const relative = path.relative(releasePath, storagePath);
    if (relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))) {
      throw new Error("Persistent storage must resolve outside the deployed application.");
    }
    if (!(await fs.stat(storagePath)).isDirectory()) throw new Error("Persistent storage must be a directory.");
    await fs.access(storagePath, constants.R_OK | constants.W_OK | constants.X_OK);
    return;
  }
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
