export type MutationResult = {
  success: boolean;
  error?: string;
  message?: string;
  redirectTo?: string;
};

export function mutationSuccess(redirectTo?: string, message?: string): MutationResult {
  return { success: true, redirectTo, message };
}

export function mutationError(error: string, redirectTo?: string): MutationResult {
  return { success: false, error, redirectTo };
}
