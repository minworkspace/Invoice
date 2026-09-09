import "server-only";

import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDatabaseSetupError, isRecoverableDatabaseError } from "@/lib/database";
import { prisma } from "@/lib/prisma";
import {
  logAuthDiagnostic,
  logSessionDiagnostic,
  runtimeDiagnosticErrorCode
} from "@/lib/runtime-diagnostics";

const COOKIE_NAME = "invoice_session";

type SessionPayload = {
  userId: string;
  companyId: string;
};

function authSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET is required. Add it to your .env file.");
  }
  return secret;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSession(userId: string, companyId: string) {
  const token = jwt.sign({ userId, companyId }, authSecret(), { expiresIn: "30d" });
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  });
  logSessionDiagnostic("success", "created");
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
  logSessionDiagnostic("success", "cleared");
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) {
    logSessionDiagnostic("failure", "missing");
    return null;
  }

  try {
    const payload = jwt.verify(token, authSecret()) as SessionPayload;
    if (!payload.userId || !payload.companyId) {
      logSessionDiagnostic("failure", "invalid");
      return null;
    }
    logSessionDiagnostic("success", "present");
    return payload;
  } catch {
    logSessionDiagnostic("failure", "invalid");
    return null;
  }
}

export async function getCurrentUser() {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    logAuthDiagnostic("failure", "invalid-session", Date.now() - startedAt);
    return null;
  }
  if (getDatabaseSetupError()) {
    logAuthDiagnostic("failure", "database-error", Date.now() - startedAt, "DATABASE_URL_INVALID");
    return null;
  }

  try {
    const user = await prisma.user.findFirst({
      where: {
        id: session.userId,
        companyId: session.companyId
      },
      include: {
        company: {
          include: {
            settings: true
          }
        }
      }
    });

    if (!user) {
      logAuthDiagnostic("failure", "missing-user", Date.now() - startedAt);
      return null;
    }
    if (!user.isActive) {
      logAuthDiagnostic("failure", "inactive-user", Date.now() - startedAt);
      return null;
    }
    if (user.role !== UserRole.SUPER_ADMIN && !user.company.isActive) {
      logAuthDiagnostic("failure", "inactive-company", Date.now() - startedAt);
      return null;
    }

    logAuthDiagnostic("success", "authenticated", Date.now() - startedAt);
    return user;
  } catch (error) {
    logAuthDiagnostic(
      "failure",
      "database-error",
      Date.now() - startedAt,
      runtimeDiagnosticErrorCode(error)
    );

    if (isRecoverableDatabaseError(error)) {
      return null;
    }

    throw error;
  }
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireUser();
  if (user.role !== UserRole.SUPER_ADMIN) redirect("/dashboard");
  return user;
}

export async function requireCompanyUser() {
  const user = await requireUser();
  if (user.role === UserRole.SUPER_ADMIN) {
    redirect("/admin/companies?notice=super-admin-documents");
  }
  return user;
}

export async function requireGuest() {
  const user = await getCurrentUser();
  if (user) redirect(user.role === UserRole.SUPER_ADMIN ? "/admin" : "/dashboard");
}
