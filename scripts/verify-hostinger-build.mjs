import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (process.versions.node.split(".")[0] !== "22") {
  console.error("The Invoice build check requires Node 22.");
  process.exit(1);
}

const storage = mkdtempSync(join(tmpdir(), "invoice-hostinger-build-"));
try {
  const result = spawnSync("yarn", ["run", "build:artifact"], {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: "mysql://fixture:fixture@127.0.0.1:1/invoice_build_check",
      AUTH_SECRET: "invoice-build-check-only",
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3000",
      STORAGE_ROOT: storage,
      INVOICE_PDF_MISSING_APPROVAL: "",
      INVOICE_PDF_MISSING_APPROVAL_SHA256: "",
      NEXT_TELEMETRY_DISABLED: "1"
    }
  });
  if (result.error || result.status !== 0) {
    console.error("Invoice build check failed before it produced the standalone output.");
    process.exitCode = 1;
  } else if (!existsSync(".next/standalone/server.js") || !existsSync(".next/standalone/.next/BUILD_ID")) {
    console.error("Invoice build check did not find the standalone output.");
    process.exitCode = 1;
  } else {
    console.log(`INVOICE_HOSTINGER_NODE22_BUILD_VERIFIED ${process.version}`);
    console.log("Stopping before publish as intended.");
    process.exitCode = 78;
  }
} finally {
  rmSync(".next", { recursive: true, force: true });
  rmSync(storage, { recursive: true, force: true });
}
