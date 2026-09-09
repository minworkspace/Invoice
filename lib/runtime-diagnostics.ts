import "server-only";

type DiagnosticValue = string | number | boolean | null | undefined;

type RuntimeDiagnosticBridge = (event: string, details?: Record<string, DiagnosticValue>) => void;

type RuntimeDiagnosticGlobal = typeof globalThis & {
  __invoiceAppRuntimeDiagnostic?: RuntimeDiagnosticBridge;
};

function bridge() {
  return (globalThis as RuntimeDiagnosticGlobal).__invoiceAppRuntimeDiagnostic;
}

export function runtimeDiagnosticsEnabled() {
  return typeof bridge() === "function";
}

export function runtimeDiagnosticErrorCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  const code = error.code;
  return typeof code === "string" || typeof code === "number" ? String(code) : undefined;
}

export function logAuthDiagnostic(
  result: "success" | "failure",
  reason: "authenticated" | "database-error" | "inactive-company" | "inactive-user" | "invalid-session" | "missing-user",
  durationMs: number,
  errorCode?: string
) {
  bridge()?.("auth-resolved", { result, reason, durationMs, errorCode });
}

export function logSessionDiagnostic(
  result: "success" | "failure",
  reason: "cleared" | "created" | "invalid" | "missing" | "present"
) {
  bridge()?.("session-cookie", { result, reason });
}

export function logPrismaDiagnostic(
  phase: "init" | "start" | "complete" | "error",
  model: string | undefined,
  action: string,
  durationMs?: number,
  errorCode?: string
) {
  bridge()?.("prisma-operation", {
    phase,
    model: model || "raw",
    action,
    durationMs,
    errorCode
  });
}
