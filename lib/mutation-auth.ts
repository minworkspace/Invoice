import "server-only";

import { UserRole } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { mutationError, type MutationResult } from "@/lib/mutation-result";

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

type MutationAuthorization =
  | { user: CurrentUser; result?: never }
  | { user?: never; result: MutationResult };

export async function authorizeCompanyMutation(): Promise<MutationAuthorization> {
  const user = await getCurrentUser();

  if (!user) {
    return {
      result: mutationError("Your session has expired. Please log in again.", "/login")
    };
  }

  if (user.role === UserRole.SUPER_ADMIN) {
    return {
      result: mutationError(
        "Super Admin cannot issue documents directly.",
        "/admin/companies?notice=super-admin-documents"
      )
    };
  }

  return { user };
}

export async function authorizeSuperAdminMutation(): Promise<MutationAuthorization> {
  const user = await getCurrentUser();

  if (!user) {
    return {
      result: mutationError("Your session has expired. Please log in again.", "/login")
    };
  }

  if (user.role !== UserRole.SUPER_ADMIN) {
    return {
      result: mutationError("Super Admin access is required.", "/dashboard")
    };
  }

  return { user };
}
