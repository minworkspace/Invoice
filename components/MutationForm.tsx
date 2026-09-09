"use client";

import {
  createContext,
  useContext,
  useState,
  type ButtonHTMLAttributes,
  type FormEvent,
  type FormHTMLAttributes,
  type ReactNode
} from "react";
import type { MutationResult } from "@/lib/mutation-result";

export type MutationAction = (formData: FormData) => Promise<MutationResult>;

type MutationState = {
  pending: boolean;
};

const MutationContext = createContext<MutationState>({ pending: false });

type MutationFormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & {
  action: MutationAction;
  errorClassName?: string;
};

export function MutationForm({
  action,
  children,
  className,
  errorClassName = "rounded-md border border-[#B64545]/30 bg-[#FDECEC] px-3 py-2 text-sm text-[#9D3838]",
  ...props
}: MutationFormProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError("");

    try {
      const result = await action(new FormData(event.currentTarget));

      if (result.redirectTo) {
        if (!result.redirectTo.startsWith("/")) {
          throw new Error("The server returned an invalid navigation destination.");
        }
        window.location.assign(result.redirectTo);
        return;
      }

      if (!result.success) {
        throw new Error(result.error || "The request could not be completed. Please try again.");
      }

      window.location.reload();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The request could not be completed. Please try again."
      );
      setPending(false);
    }
  }

  return (
    <MutationContext.Provider value={{ pending }}>
      <form {...props} aria-busy={pending} className={className} onSubmit={handleSubmit}>
        {error ? (
          <p aria-live="assertive" className={errorClassName} role="alert">
            {error}
          </p>
        ) : null}
        {children}
      </form>
    </MutationContext.Provider>
  );
}

type MutationSubmitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  pendingLabel: string;
};

export function MutationSubmitButton({
  children,
  disabled,
  pendingLabel,
  ...props
}: MutationSubmitButtonProps) {
  const { pending } = useContext(MutationContext);

  return (
    <button {...props} disabled={disabled || pending} type="submit">
      {pending ? pendingLabel : children}
    </button>
  );
}
