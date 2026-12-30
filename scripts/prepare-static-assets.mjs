import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveStorageRoot } from "./storage-root.mjs";

const RETAINED_BUILD_COUNT = 3;

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function snapshotCurrentBuild(staticDir, snapshotDir) {
  const completeMarker = path.join(snapshotDir, ".complete");
  if (await pathExists(completeMarker)) return;

  const temporaryDir = `${snapshotDir}.tmp-${randomUUID()}`;
  await fs.rm(temporaryDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(snapshotDir), { recursive: true });

  try {
    await fs.cp(staticDir, path.join(temporaryDir, "static"), { recursive: true, force: true });
    await fs.writeFile(path.join(temporaryDir, ".complete"), "ok\n");
    await fs.rm(snapshotDir, { recursive: true, force: true });
    await fs.rename(temporaryDir, snapshotDir);
  } catch (error) {
    await fs.rm(temporaryDir, { recursive: true, force: true });
    throw error;
  }
}

async function retainedSnapshots(archiveRoot, currentBuildId) {
  const entries = await fs.readdir(archiveRoot, { withFileTypes: true });
  const snapshots = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.includes(".tmp-")) continue;

    const snapshotDir = path.join(archiveRoot, entry.name);
    if (!(await pathExists(path.join(snapshotDir, ".complete")))) continue;

    const markerPath = path.join(snapshotDir, ".last-used");
    const stat = await fs.stat((await pathExists(markerPath)) ? markerPath : snapshotDir);
    snapshots.push({ buildId: entry.name, snapshotDir, updatedAt: stat.mtimeMs });
  }

  snapshots.sort((left, right) => {
    if (left.buildId === currentBuildId) return -1;
    if (right.buildId === currentBuildId) return 1;
    return right.updatedAt - left.updatedAt;
  });

  return snapshots;
}

async function main() {
  const runtimeRoot = path.resolve(process.cwd(), process.argv[2] || ".");
  const nextDir = path.join(runtimeRoot, ".next");
  const staticDir = path.join(nextDir, "static");
  const buildIdPath = path.join(nextDir, "BUILD_ID");

  if (!(await pathExists(staticDir)) || !(await pathExists(buildIdPath))) {
    throw new Error(`Next.js runtime assets were not found under ${nextDir}.`);
  }

  const buildId = (await fs.readFile(buildIdPath, "utf8")).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(buildId)) {
    throw new Error("Next.js BUILD_ID contains unsupported characters.");
  }

  const staticEntries = await fs.readdir(staticDir);
  if (staticEntries.length === 0) {
    throw new Error("Next.js static asset directory is empty.");
  }

  const storageRoot = resolveStorageRoot();
  const archiveRoot = path.join(storageRoot, ".next-static-builds");
  const snapshotDir = path.join(archiveRoot, buildId);
  const restoreOnly = process.argv.includes("--restore-only");

  if (restoreOnly) {
    if (!(await pathExists(archiveRoot))) return;
  } else {
    await fs.mkdir(archiveRoot, { recursive: true });
    await snapshotCurrentBuild(staticDir, snapshotDir);
    await fs.writeFile(path.join(snapshotDir, ".last-used"), `${new Date().toISOString()}\n`);
  }

  const snapshots = await retainedSnapshots(archiveRoot, buildId);
  const retained = snapshots.slice(0, RETAINED_BUILD_COUNT);

  for (const snapshot of retained) {
    await fs.cp(path.join(snapshot.snapshotDir, "static"), staticDir, {
      recursive: true,
      force: false,
      errorOnExist: false
    });
  }

  if (!restoreOnly) {
    for (const snapshot of snapshots.slice(RETAINED_BUILD_COUNT)) {
      await fs.rm(snapshot.snapshotDir, { recursive: true, force: true });
    }
  }

  console.log(
    `Next.js static assets ready for build ${buildId}; retaining ${retained.length} build bundle${retained.length === 1 ? "" : "s"}.`
  );
}

main().catch((error) => {
  console.error("Next.js static asset preparation failed.", error);
  process.exit(1);
});
