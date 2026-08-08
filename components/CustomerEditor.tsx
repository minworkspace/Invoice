"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type CustomerFields = {
  name: string;
  email: string;
  phone: string;
  whatsapp: string;
  address: string;
};

type CustomerEditorProps = {
  customerId: string;
  initial: CustomerFields;
};

type Feedback = {
  kind: "success" | "error";
  message: string;
} | null;

export function CustomerEditor({ customerId, initial }: CustomerEditorProps) {
  const router = useRouter();
  const [fields, setFields] = useState(initial);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  function updateField(field: keyof CustomerFields, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setFeedback(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setFeedback(null);

    try {
      const response = await fetch(`/api/customers/${customerId}`, {
        method: "PATCH",
        body: new FormData(event.currentTarget)
      });
      const payload = (await response.json().catch(() => null)) as
        | { customer?: Partial<CustomerFields>; error?: string; message?: string }
        | null;

      if (!response.ok) {
        throw new Error(payload?.error || "The customer could not be updated. Please try again.");
      }

      if (payload?.customer) {
        setFields((current) => ({ ...current, ...payload.customer }));
      }
      setFeedback({ kind: "success", message: payload?.message || "Customer updated successfully." });
      router.refresh();
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "The customer could not be updated. Please try again."
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="panel mb-6 grid gap-4 lg:grid-cols-2" onSubmit={handleSubmit}>
      <label>
        <span className="label">Name</span>
        <input
          className="field"
          disabled={pending}
          name="name"
          onChange={(event) => updateField("name", event.target.value)}
          required
          value={fields.name}
        />
      </label>
      <label>
        <span className="label">Email</span>
        <input
          className="field"
          disabled={pending}
          name="email"
          onChange={(event) => updateField("email", event.target.value)}
          type="email"
          value={fields.email}
        />
      </label>
      <label>
        <span className="label">Phone</span>
        <input
          className="field"
          disabled={pending}
          name="phone"
          onChange={(event) => updateField("phone", event.target.value)}
          value={fields.phone}
        />
      </label>
      <label>
        <span className="label">WhatsApp</span>
        <input
          className="field"
          disabled={pending}
          name="whatsapp"
          onChange={(event) => updateField("whatsapp", event.target.value)}
          value={fields.whatsapp}
        />
      </label>
      <label className="lg:col-span-2">
        <span className="label">Address</span>
        <textarea
          className="field min-h-24"
          disabled={pending}
          name="address"
          onChange={(event) => updateField("address", event.target.value)}
          value={fields.address}
        />
      </label>

      <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite" className="min-h-5 text-sm" role="status">
          {feedback ? (
            <p className={feedback.kind === "success" ? "text-[#267344]" : "text-[#9D3838]"}>{feedback.message}</p>
          ) : null}
        </div>
        <button className="btn btn-primary" disabled={pending} type="submit">
          {pending ? "Saving..." : "Save changes"}
        </button>
      </div>
    </form>
  );
}
