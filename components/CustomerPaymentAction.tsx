"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type CustomerPaymentActionProps = {
  customerId: string;
  paymentId: string;
  mode: "delete" | "repair";
};

export function CustomerPaymentAction({ customerId, paymentId, mode }: CustomerPaymentActionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDelete = mode === "delete";

  async function submit() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/customers/${customerId}/payments/${paymentId}`, {
        method: isDelete ? "DELETE" : "PATCH"
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) throw new Error(payload?.error || "The payment could not be updated.");

      setOpen(false);
      router.refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The payment could not be updated.");
      setPending(false);
    }
  }

  return (
    <>
      <button className={`btn ${isDelete ? "btn-danger" : "btn-secondary"}`} onClick={() => setOpen(true)} type="button">
        {isDelete ? "Delete orphan" : "Fix customer link"}
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/45 px-4">
          <div
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-line bg-paper p-6 text-left shadow-[0_20px_60px_rgba(17,17,17,0.18)]"
            role="dialog"
          >
            <p className="text-lg font-semibold text-ink">
              {isDelete ? "Delete orphan payment?" : "Fix payment customer?"}
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">
              {isDelete
                ? "This detached payment has no invoice or receipt. Deleting it cannot be undone."
                : "This payment will be moved to the customer currently assigned to its invoice or receipt."}
            </p>

            {error ? (
              <p className="mt-4 rounded-md border border-[#B64545]/30 bg-[#FDECEC] px-3 py-2 text-sm text-[#9D3838]">
                {error}
              </p>
            ) : null}

            <div className="mt-5 flex justify-end gap-3">
              <button className="btn btn-secondary" disabled={pending} onClick={() => setOpen(false)} type="button">
                Cancel
              </button>
              <button className={isDelete ? "btn btn-danger" : "btn btn-primary"} disabled={pending} onClick={submit} type="button">
                {pending ? "Working..." : isDelete ? "Delete payment" : "Fix link"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
