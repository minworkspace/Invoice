"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

type DeleteCustomerButtonProps = {
  customerId: string;
  customerName: string;
  buttonClassName?: string;
};

export function DeleteCustomerButton({
  customerId,
  customerName,
  buttonClassName = "btn btn-danger h-11"
}: DeleteCustomerButtonProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal();
      cancel.current?.focus();
    }
  }, [open]);

  function close() {
    setOpen(false);
    setError(null);
    if (trigger.current?.getClientRects().length) trigger.current.focus();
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

      window.location.assign("/customers?notice=customer-deleted");
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "The customer could not be deleted. Please try again."
      );
      setPending(false);
    }
  }

  return (
    <>
      <button aria-label={`Delete ${customerName}`} className={buttonClassName} onClick={() => setOpen(true)} ref={trigger} type="button">
        Delete
      </button>

      {open ? createPortal(
        <dialog
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-line bg-paper p-6 text-left text-ink shadow-soft backdrop:bg-[#111111]/45"
          onCancel={(event) => { if (pending) event.preventDefault(); }}
          onClose={close}
          ref={dialog}
        >
          <p className="text-lg font-semibold" id={`${id}-title`}>Delete Customer?</p>
          <div id={`${id}-description`} className="text-sm leading-6 text-muted">
            <p className="mt-2">This action cannot be undone.</p>
            <p className="mt-2 [overflow-wrap:anywhere]">Customer: <span className="font-semibold text-ink">{customerName}</span></p>
          </div>

          {error ? (
            <p aria-live="assertive" className="mt-4 rounded-md border border-[#B64545]/30 bg-[#FDECEC] px-3 py-2 text-sm text-[#9D3838]">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button className="btn btn-secondary h-11" disabled={pending} onClick={() => dialog.current?.close()} ref={cancel} type="button">
              Cancel
            </button>
            <button className="btn btn-danger h-11" disabled={pending} onClick={deleteCustomer} type="button">
              {pending ? "Deleting..." : "Delete customer"}
            </button>
          </div>
        </dialog>,
        document.body
      ) : null}
    </>
  );
}
