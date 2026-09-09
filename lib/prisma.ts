import { PrismaClient } from "@prisma/client";
import {
  logPrismaDiagnostic,
  runtimeDiagnosticErrorCode,
  runtimeDiagnosticsEnabled
} from "@/lib/runtime-diagnostics";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaDiagnosticClients?: WeakSet<PrismaClient>;
};

const prismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"]
  });

if (runtimeDiagnosticsEnabled()) {
  logPrismaDiagnostic("init", undefined, "client");
  globalForPrisma.prismaDiagnosticClients ??= new WeakSet<PrismaClient>();

  if (!globalForPrisma.prismaDiagnosticClients.has(prismaClient)) {
    prismaClient.$use(async (params, next) => {
      const startedAt = Date.now();
      logPrismaDiagnostic("start", params.model, params.action);

      try {
        const result = await next(params);
        logPrismaDiagnostic("complete", params.model, params.action, Date.now() - startedAt);
        return result;
      } catch (error) {
        logPrismaDiagnostic(
          "error",
          params.model,
          params.action,
          Date.now() - startedAt,
          runtimeDiagnosticErrorCode(error)
        );
        throw error;
      }
    });

    globalForPrisma.prismaDiagnosticClients.add(prismaClient);
  }
}

export const prisma = prismaClient;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
