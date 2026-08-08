"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type DeleteCustomerButtonProps = {
  customerId: string;
  customerName: string;
  buttonClassName?: string;
};

export function DeleteCustomerButton({
  customerId,
  customerName,
  buttonClassName = "btn btn-danger"
}: DeleteCustomerButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
  }

  async function deleteCustomer() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/customers/${customerId}`, { method: "DELETE" });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        throw new Error(payload?.error || "The customer could not be deleted. Please try again.");
      }

      router.push("/customers?notice=customer-deleted");
      router.refresh();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "The customer could not be deleted. Please try again."
      );
      setPending(false);
    }
  }

  return (
    <>
      <button className={buttonClassName} onClick={() => setOpen(true)} type="button">
        Delete
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/45 px-4">
          <div
            aria-labelledby={`delete-customer-${customerId}`}
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-line bg-paper p-6 text-left shadow-[0_20px_60px_rgba(17,17,17,0.18)]"
            role="dialog"
          >
            <p className="text-lg font-semibold text-ink" id={`delete-customer-${customerId}`}>
              Delete Customer?
            </p>
            <p className="mt-2 text-sm leading-6 text-muted">This action cannot be undone.</p>
            <p className="mt-2 text-sm leading-6 text-muted">
              Customer: <span className="font-semibold text-ink">{customerName}</span>
            </p>

            {error ? (
              <p aria-live="assertive" className="mt-4 rounded-md border border-[#B64545]/30 bg-[#FDECEC] px-3 py-2 text-sm text-[#9D3838]">
                {error}
              </p>
            ) : null}

            <div className="mt-5 flex justify-end gap-3">
              <button className="btn btn-secondary" disabled={pending} onClick={close} type="button">
                Cancel
              </button>
              <button className="btn btn-danger" disabled={pending} onClick={deleteCustomer} type="button">
                {pending ? "Deleting..." : "Delete customer"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
