"use client";

import { FormEvent, useState } from "react";

type CreateCustomerResponse = {
  customer?: { id?: string };
  error?: string;
};

export function CreateCustomerForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError("");

    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        body: new FormData(event.currentTarget),
        headers: { Accept: "application/json" }
      });
      const payload = (await response.json().catch(() => ({}))) as CreateCustomerResponse;

      if (!response.ok) {
        const message =
          response.status === 429
            ? "Too many requests. Please wait a moment and try again."
            : payload.error || "The customer could not be created. Please try again.";
        throw new Error(message);
      }

      const customerId = payload.customer?.id;
      if (!customerId) {
        throw new Error("Customer was created, but the response was incomplete. Please return to the customer list.");
      }

      window.location.assign(`/customers/${encodeURIComponent(customerId)}?created=1`);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The customer could not be created. Please try again."
      );
      setPending(false);
    }
  }

  return (
    <form className="panel grid gap-4 lg:grid-cols-2" onSubmit={handleSubmit} aria-busy={pending}>
      <label>
        <span className="label">Name</span>
        <input className="field" name="name" required disabled={pending} />
      </label>
      <label>
        <span className="label">Email</span>
        <input className="field" name="email" type="email" disabled={pending} />
      </label>
      <label>
        <span className="label">Phone</span>
        <input className="field" name="phone" disabled={pending} />
      </label>
      <label>
        <span className="label">WhatsApp</span>
        <input className="field" name="whatsapp" disabled={pending} />
      </label>
      <label className="lg:col-span-2">
        <span className="label">Address</span>
        <textarea className="field min-h-28" name="address" disabled={pending} />
      </label>
      <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-3">
        <div aria-live="assertive" className="min-h-5 text-sm" role="status">
          {error ? <p className="text-[#9D3838]">{error}</p> : null}
        </div>
        <div className="flex gap-2">
          <a className="btn btn-secondary" href="/customers" aria-disabled={pending}>
            Cancel
          </a>
          <button className="btn btn-primary" type="submit" disabled={pending}>
            {pending ? "Creating..." : "Create customer"}
          </button>
        </div>
      </div>
    </form>
  );
}
