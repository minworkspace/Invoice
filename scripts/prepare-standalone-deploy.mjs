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
    start: "node server.js",
    prisma: "prisma",
    "prisma:generate": "prisma generate",
    "migrate:deploy": "prisma migrate deploy"
  };

  await fs.writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

async function preserveStandalonePrivateOrigin() {
  const startServerPath = path.join(
    standaloneNodeModulesDir,
    "next",
    "dist",
    "server",
    "lib",
    "start-server.js"
  );

  if (!(await pathExists(startServerPath))) {
    throw new Error("Next.js standalone start-server runtime was not found.");
  }

  const marker = "Invoice App preserves configured private origin";
  const source = await fs.readFile(startServerPath, "utf8");
  if (source.includes(marker)) return;

  const assignment = "process.env.__NEXT_PRIVATE_ORIGIN = appUrl;";
  const assignmentCount = source.split(assignment).length - 1;
  if (assignmentCount !== 1) {
    throw new Error(
      `Expected one Next.js private-origin assignment, found ${assignmentCount}. Refusing to prepare an unsafe standalone launcher.`
    );
  }

  const replacement = [
    `// ${marker}`,
    "process.env.__NEXT_PRIVATE_ORIGIN = process.env.__NEXT_PRIVATE_ORIGIN || appUrl;"
  ].join("\n");

  await fs.writeFile(startServerPath, source.replace(assignment, replacement));
}

async function patchStandaloneServerRuntimeCheck() {
  const serverPath = path.join(standaloneDir, "server.js");

  if (!(await pathExists(serverPath))) return;

  const marker = "Invoice App standalone runtime check";
  const source = await fs.readFile(serverPath, "utf8");
  if (source.includes(marker)) return;

  const runtimeCheck = String.raw`// ${marker}
process.env.NODE_ENV = "production";

// Keep the public listener on HOSTNAME while directing Next.js Server Action
// redirect fetches to a connectable loopback address on the same port.
const invoiceAppInternalPort = Number.parseInt(process.env.PORT || "", 10) || 3000;
process.env.__NEXT_PRIVATE_ORIGIN = "http://127.0.0.1:" + invoiceAppInternalPort;

// Environment-gated request diagnostics for correlating browser failures with
// Hostinger worker identity. Only method/path/status and allowlisted operation
// metadata are logged; query strings, headers, cookies, and payloads are omitted.
if (process.env.RUNTIME_DIAGNOSTICS === "true") {
  const invoiceAppHttp = require("node:http");
  const invoiceAppCrypto = require("node:crypto");
  const { AsyncLocalStorage: InvoiceAppAsyncLocalStorage } = require("node:async_hooks");
  const invoiceAppRequestContext = new InvoiceAppAsyncLocalStorage();
  const invoiceAppOriginalServerEmit = invoiceAppHttp.Server.prototype.emit;
  const invoiceAppAllowedDetailKeys = new Set([
    "phase",
    "result",
    "reason",
    "model",
    "action",
    "durationMs",
    "errorCode"
  ]);

  function invoiceAppSafeDiagnosticValue(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "boolean" || value === null) return value;
    if (typeof value !== "string") return undefined;
    return /^[a-z0-9_.:-]{1,80}$/i.test(value) ? value : "[redacted]";
  }

  function invoiceAppRuntimeDiagnostic(event, details = {}, contextOverride) {
    const context = contextOverride || invoiceAppRequestContext.getStore();
    const safeDetails = {};

    for (const [key, value] of Object.entries(details)) {
      if (!invoiceAppAllowedDetailKeys.has(key)) continue;
      const safeValue = invoiceAppSafeDiagnosticValue(value);
      if (safeValue !== undefined) safeDetails[key] = safeValue;
    }

    console.info(
      "[runtime-diagnostic] " +
        JSON.stringify({
          timestamp: new Date().toISOString(),
          pid: process.pid,
          uptimeMs: Math.round(process.uptime() * 1000),
          event: invoiceAppSafeDiagnosticValue(event) || "unknown",
          ...(context || {}),
          ...safeDetails
        })
    );
  }

  globalThis.__invoiceAppRuntimeDiagnostic = invoiceAppRuntimeDiagnostic;

  invoiceAppRuntimeDiagnostic("process-start", {
    phase: "readying"
  });

  process.once("exit", (code) => {
    invoiceAppRuntimeDiagnostic("process-exit", {
      phase: "stopped",
      errorCode: String(code)
    });
  });

  invoiceAppHttp.Server.prototype.emit = function invoiceAppDiagnosticServerEmit(event, ...args) {
    if (event !== "request") {
      return invoiceAppOriginalServerEmit.call(this, event, ...args);
    }

    const request = args[0];
    const response = args[1];
    const method = typeof request?.method === "string" ? request.method.toUpperCase() : "UNKNOWN";
    let pathname = "/";

    try {
      pathname = new URL(request?.url || "/", "http://runtime.invalid").pathname;
    } catch {
      pathname = "/[invalid-path]";
    }

    pathname = pathname.replace(
      /^\/(api\/)?(customers|invoices|quotations|receipts)\/[^/]+/,
      "/$1$2/[id]"
    );
    pathname = pathname
      .replace(/^\/admin\/companies\/[^/]+/, "/admin/companies/[id]")
      .replace(/^\/api\/documents\/[^/]+\/[^/]+/, "/api/documents/[type]/[id]")
      .replace(/\/payments\/[^/]+/, "/payments/[id]");

    if (pathname.startsWith("/_next/") || pathname.startsWith("/uploads/") || pathname.startsWith("/generated-pdfs/")) {
      return invoiceAppOriginalServerEmit.call(this, event, ...args);
    }

    const requestId = invoiceAppCrypto.randomBytes(6).toString("hex");
    const startedAt = Date.now();
    const kind = request?.headers?.["next-action"]
      ? "server-action"
      : request?.headers?.rsc
        ? "rsc"
        : request?.headers?.["sec-fetch-dest"] === "document"
          ? "document"
          : "fetch";
    const context = {
      requestId,
      method: /^[A-Z]{1,12}$/.test(method) ? method : "UNKNOWN",
      pathname: pathname.replace(/[\r\n]/g, "").slice(0, 300),
      kind
    };
    let completed = false;

    if (!response.headersSent) {
      response.setHeader("X-Invoice-Request-Id", requestId);
    }

    invoiceAppRuntimeDiagnostic("request-start", {}, context);

    response.once("finish", () => {
      completed = true;
      invoiceAppRuntimeDiagnostic(
        "response-finish",
        { durationMs: Date.now() - startedAt },
        { ...context, status: response.statusCode }
      );
    });

    response.once("close", () => {
      if (completed) return;
      invoiceAppRuntimeDiagnostic(
        "response-close",
        { durationMs: Date.now() - startedAt },
        { ...context, status: response.statusCode }
      );
    });

    return invoiceAppRequestContext.run(context, () => invoiceAppOriginalServerEmit.call(this, event, ...args));
  };
}

// Hostinger may launch server.js directly instead of running the package start
// script. Prepare and merge retained browser assets before Next.js starts so an
// open page from the previous deployment can finish its navigation safely.
const invoiceAppPath = require("node:path");
const invoiceAppChildProcess = require("node:child_process");
const invoiceAppStorageCheck = invoiceAppChildProcess.spawnSync(
  process.execPath,
  [invoiceAppPath.join(__dirname, "scripts", "prepare-storage.mjs"), "--check-only"],
  { cwd: __dirname, env: process.env, stdio: "inherit" }
);
if (invoiceAppStorageCheck.error || invoiceAppStorageCheck.status !== 0) process.exit(1);

const invoiceAppStaticPreparation = invoiceAppChildProcess.spawnSync(
  process.execPath,
  [invoiceAppPath.join(__dirname, "scripts", "prepare-static-assets.mjs"), __dirname, "--restore-only"],
  { cwd: __dirname, env: process.env, stdio: "inherit" }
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

// Next.js logs redirect-follow failures before application code can inspect the
// underlying Undici error. Preserve that log and add one narrowly scoped,
// allowlisted diagnostic record without request or environment data.
const invoiceAppOriginalConsoleError = console.error.bind(console);
const invoiceAppDiagnosticFields = [
  "name",
  "message",
  "code",
  "errno",
  "syscall",
  "address",
  "port"
];

function invoiceAppSanitizeDiagnosticText(value) {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return undefined;
  }

  return String(value)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s\/@:]+:[^\s\/@]+@/gi, "$1[redacted]@")
    .replace(/\?[^\s#\"'<>]*/g, "?[redacted]")
    .replace(/#[^\s\"'<>]*/g, "#[redacted]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 500);
}

function invoiceAppSanitizeHostname(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  const hostname = value.trim();
  if (hostname.length > 255 || !/^[a-z0-9.:[\]_-]+$/i.test(hostname)) {
    return "[invalid-hostname]";
  }

  return hostname;
}

function invoiceAppSanitizeOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const origin = new URL(value);
    return {
      protocol: origin.protocol.replace(/:$/, ""),
      hostname: invoiceAppSanitizeHostname(origin.hostname),
      port: origin.port || null
    };
  } catch {
    return { invalid: true };
  }
}

function invoiceAppSafeErrorDetails(error) {
  if (!error || typeof error !== "object") return null;

  const details = {};
  for (const field of invoiceAppDiagnosticFields) {
    const value = invoiceAppSanitizeDiagnosticText(error[field]);
    if (value !== undefined) details[field] = value;
  }
  return details;
}

console.error = (...args) => {
  invoiceAppOriginalConsoleError(...args);

  if (args[0] !== "failed to get redirect response") return;

  try {
    const error = args[1];
    const cause = error && typeof error === "object" ? error.cause : null;
    const diagnostic = {
      runtime: {
        nodeVersion: process.versions.node,
        port: invoiceAppSanitizeDiagnosticText(process.env.PORT) || null,
        hostname: invoiceAppSanitizeHostname(process.env.HOSTNAME),
        privateOrigin: invoiceAppSanitizeOrigin(process.env.__NEXT_PRIVATE_ORIGIN)
      },
      error: invoiceAppSafeErrorDetails(error),
      cause: invoiceAppSafeErrorDetails(cause)
    };

    if (cause && typeof cause === "object" && Array.isArray(cause.errors)) {
      diagnostic.causeErrors = cause.errors.slice(0, 4).map(invoiceAppSafeErrorDetails);
    }

    invoiceAppOriginalConsoleError(
      "[redirect-fetch-diagnostic] " + JSON.stringify(diagnostic)
    );
  } catch {
    invoiceAppOriginalConsoleError(
      "[redirect-fetch-diagnostic] Diagnostic serialization failed without exposing request data."
    );
  }
};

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
  await preserveStandalonePrivateOrigin();
  await patchStandaloneServerRuntimeCheck();
  await ensureDir(path.join(standaloneDir, "tmp"));
}

main().catch((error) => {
  console.error("Failed to prepare standalone deploy output.", error);
  process.exit(1);
});
