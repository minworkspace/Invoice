import fs from "fs/promises";
import path from "path";

const root = process.cwd();
const nextDir = path.join(root, ".next");
const standaloneDir = path.join(nextDir, "standalone");
const standaloneNextDir = path.join(standaloneDir, ".next");
const sourcePublicDir = path.join(root, "public");
const standalonePublicDir = path.join(standaloneDir, "public");
const sourcePrismaDir = path.join(root, "prisma");
const standalonePrismaDir = path.join(standaloneDir, "prisma");
const sourceNodeModulesDir = path.join(root, "node_modules");
const standaloneNodeModulesDir = path.join(standaloneDir, "node_modules");

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(targetPath) {
  await fs.mkdir(targetPath, { recursive: true });
}

async function removeIfExists(targetPath) {
  if (await pathExists(targetPath)) {
    await fs.rm(targetPath, { recursive: true, force: true });
  }
}

async function copyFileIfExists(sourcePath, destinationPath) {
  if (!(await pathExists(sourcePath))) return;
  await ensureDir(path.dirname(destinationPath));
  await fs.copyFile(sourcePath, destinationPath);
}

async function copyDirectory(sourcePath, destinationPath) {
  if (!(await pathExists(sourcePath))) return;
  await ensureDir(path.dirname(destinationPath));
  await fs.cp(sourcePath, destinationPath, { recursive: true, force: true });
}

async function listRelativeFiles(rootDir, currentDir = rootDir) {
  if (!(await pathExists(currentDir))) return [];

  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listRelativeFiles(rootDir, absolutePath)));
    } else if (entry.isFile()) {
      files.push(path.relative(rootDir, absolutePath));
    }
  }

  return files.sort();
}

async function copyAndVerifyStaticAssets() {
  const sourceStaticDir = path.join(nextDir, "static");
  const standaloneStaticDir = path.join(standaloneNextDir, "static");
  const sourceFiles = await listRelativeFiles(sourceStaticDir);

  if (sourceFiles.length === 0) {
    throw new Error("Next.js static build assets were not found in .next/static.");
  }

  await removeIfExists(standaloneStaticDir);
  await copyDirectory(sourceStaticDir, standaloneStaticDir);

  const copiedFiles = await listRelativeFiles(standaloneStaticDir);
  const copiedFileSet = new Set(copiedFiles);
  const missingFiles = sourceFiles.filter((filename) => !copiedFileSet.has(filename));

  if (sourceFiles.length !== copiedFiles.length || missingFiles.length > 0) {
    throw new Error(
      `Standalone static asset verification failed. Expected ${sourceFiles.length} files, copied ${copiedFiles.length}.` +
        (missingFiles.length > 0 ? ` Missing: ${missingFiles.slice(0, 5).join(", ")}` : "")
    );
  }

  console.log(`Verified ${copiedFiles.length} Next.js static assets in the standalone deploy output.`);
}

async function ensurePublicRuntimeFolders() {
  const generatedDir = path.join(standalonePublicDir, "generated-pdfs");
  const uploadsDir = path.join(standalonePublicDir, "uploads");

  await ensureDir(generatedDir);
  await copyFileIfExists(path.join(sourcePublicDir, "generated-pdfs", ".gitkeep"), path.join(generatedDir, ".gitkeep"));

  await ensureDir(uploadsDir);
  await copyFileIfExists(path.join(sourcePublicDir, "uploads", ".gitkeep"), path.join(uploadsDir, ".gitkeep"));

  const uploadSubfolders = ["company-logos", "company-chops"];
  for (const folder of uploadSubfolders) {
    const destinationDir = path.join(uploadsDir, folder);
    await ensureDir(destinationDir);
    await copyFileIfExists(
      path.join(sourcePublicDir, "uploads", folder, ".gitkeep"),
      path.join(destinationDir, ".gitkeep")
    );
  }
}

async function copyPrismaArtifacts() {
  await removeIfExists(standalonePrismaDir);
  await ensureDir(standalonePrismaDir);

  await copyFileIfExists(path.join(sourcePrismaDir, "schema.prisma"), path.join(standalonePrismaDir, "schema.prisma"));
  await copyDirectory(path.join(sourcePrismaDir, "migrations"), path.join(standalonePrismaDir, "migrations"));
}

async function copyPrismaCliPackages() {
  await copyDirectory(path.join(sourceNodeModulesDir, "prisma"), path.join(standaloneNodeModulesDir, "prisma"));
  await copyDirectory(path.join(sourceNodeModulesDir, "@prisma"), path.join(standaloneNodeModulesDir, "@prisma"));
}

async function copyPdfKitFontData() {
  const sourceDir = path.join(sourceNodeModulesDir, "pdfkit", "js", "data");
  const targetDirs = [
    path.join(standaloneNodeModulesDir, "pdfkit", "js", "data"),
    path.join(standaloneNextDir, "server", "vendor-chunks", "data"),
    path.join(standaloneNextDir, "server", "chunks", "data")
  ];

  for (const targetDir of targetDirs) {
    await copyDirectory(sourceDir, targetDir);
  }
}

async function removeEnvFiles() {
  const envFiles = [".env", ".env.local", ".env.development", ".env.production", ".env.example"];

  for (const filename of envFiles) {
    await removeIfExists(path.join(standaloneDir, filename));
  }
}

async function rewriteStandalonePackageJson() {
  const packagePath = path.join(standaloneDir, "package.json");

  if (!(await pathExists(packagePath))) return;

  const packageJson = JSON.parse(await fs.readFile(packagePath, "utf8"));
  packageJson.scripts = {
    ...(packageJson.scripts || {}),
    start: "node scripts/prepare-storage.mjs && node scripts/prepare-static-assets.mjs . && node server.js",
    prisma: "prisma",
    "prisma:generate": "prisma generate",
    "migrate:deploy": "prisma migrate deploy"
  };

  await fs.writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

async function patchStandaloneServerRuntimeCheck() {
  const serverPath = path.join(standaloneDir, "server.js");

  if (!(await pathExists(serverPath))) return;

  const marker = "Invoice App standalone runtime check";
  const source = await fs.readFile(serverPath, "utf8");
  if (source.includes(marker)) return;

  const runtimeCheck = `// ${marker}
process.env.NODE_ENV = "production";

// Hostinger may launch server.js directly instead of running the package start
// script. Prepare and merge retained browser assets before Next.js starts so an
// open page from the previous deployment can finish its navigation safely.
const invoiceAppPath = require("node:path");
const invoiceAppChildProcess = require("node:child_process");
const invoiceAppStaticPreparation = invoiceAppChildProcess.spawnSync(
  process.execPath,
  [invoiceAppPath.join(__dirname, "scripts", "prepare-static-assets.mjs"), __dirname],
  { env: process.env, stdio: "inherit" }
);

if (invoiceAppStaticPreparation.error || invoiceAppStaticPreparation.status !== 0) {
  console.error(
    "Invoice App could not prepare retained Next.js browser assets.",
    invoiceAppStaticPreparation.error || { exitCode: invoiceAppStaticPreparation.status }
  );
  process.exit(1);
}

// Next.js follows Server Action redirects with an internal request to localhost.
// Hostinger binds the app on IPv4, while Node may otherwise resolve localhost to
// IPv6 first and briefly return a failed action response after a successful save.
const invoiceAppDns = require("node:dns");
if (typeof invoiceAppDns.setDefaultResultOrder === "function") {
  invoiceAppDns.setDefaultResultOrder("ipv4first");
}

const invoiceAppMinimumNode = { major: 20, minor: 11, patch: 0 };
const invoiceAppNodeParts = process.versions.node.split(".").map((part) => Number.parseInt(part, 10));
const invoiceAppNodeMajor = invoiceAppNodeParts[0] || 0;
const invoiceAppNodeMinor = invoiceAppNodeParts[1] || 0;
const invoiceAppNodePatch = invoiceAppNodeParts[2] || 0;
const invoiceAppNodeSupported =
  invoiceAppNodeMajor > invoiceAppMinimumNode.major ||
  (invoiceAppNodeMajor === invoiceAppMinimumNode.major &&
    (invoiceAppNodeMinor > invoiceAppMinimumNode.minor ||
      (invoiceAppNodeMinor === invoiceAppMinimumNode.minor && invoiceAppNodePatch >= invoiceAppMinimumNode.patch)));

if (!invoiceAppNodeSupported) {
  console.error(
    "Invoice App requires Node.js >= 20.11.0. Current runtime is " +
      process.versions.node +
      ". In Hostinger, set the Node.js app/runtime version to Node 20 LTS or newer, then rebuild/restart the app."
  );
  process.exit(1);
}

`;

  await fs.writeFile(serverPath, `${runtimeCheck}${source}`);
}

async function main() {
  if (!(await pathExists(standaloneDir))) {
    throw new Error("Standalone build output not found. Run next build first.");
  }

  await copyAndVerifyStaticAssets();
  await copyPrismaArtifacts();
  await copyPrismaCliPackages();
  await copyPdfKitFontData();
  await ensurePublicRuntimeFolders();
  await copyFileIfExists(
    path.join(root, "scripts", "prepare-storage.mjs"),
    path.join(standaloneDir, "scripts", "prepare-storage.mjs")
  );
  await copyFileIfExists(
    path.join(root, "scripts", "prepare-static-assets.mjs"),
    path.join(standaloneDir, "scripts", "prepare-static-assets.mjs")
  );
  await copyFileIfExists(
    path.join(root, "scripts", "storage-root.mjs"),
    path.join(standaloneDir, "scripts", "storage-root.mjs")
  );
  await removeEnvFiles();
  await rewriteStandalonePackageJson();
  await patchStandaloneServerRuntimeCheck();
  await ensureDir(path.join(standaloneDir, "tmp"));
}

main().catch((error) => {
  console.error("Failed to prepare standalone deploy output.", error);
  process.exit(1);
});
