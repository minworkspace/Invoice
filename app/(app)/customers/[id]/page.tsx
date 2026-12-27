import { ScrollableTable } from "@/components/ScrollableTable";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerEditor } from "@/components/CustomerEditor";
import { CustomerPaymentAction } from "@/components/CustomerPaymentAction";
import { DeleteCustomerButton } from "@/components/DeleteCustomerButton";
import { PageHeader } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import { requireUser } from "@/lib/auth";
import { money, shortDate } from "@/lib/format";
import { invoiceDisplayStatus, invoiceGrandTotal } from "@/lib/invoice-amounts";
import { prisma } from "@/lib/prisma";

export default async function CustomerDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { created } = await searchParams;

  const customer = await prisma.customer.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      invoices: { orderBy: { issueDate: "desc" }, take: 20, include: { receipt: { select: { amount: true, status: true } } } },
      quotations: { orderBy: { issueDate: "desc" }, take: 20 },
      receipts: { orderBy: { receiptDate: "desc" }, take: 20 },
      payments: {
        where: { OR: [{ receiptId: null }, { receipt: { status: "PAID" } }] },
        orderBy: { paidAt: "desc" },
        take: 50,
        include: {
          invoice: { select: { id: true, invoiceNumber: true, customerId: true } },
          receipt: { select: { id: true, receiptNumber: true, customerId: true } }
        }
      }
    }
  });

  if (!customer) notFound();

  const documents = [
    ...customer.quotations.map((document) => ({
      type: "Quotation",
      number: document.quotationNumber,
      href: `/quotations/${document.id}`,
      date: document.issueDate,
      amount: document.total,
      status: document.status
    })),
    ...customer.invoices.map((document) => ({
      type: "Invoice",
      number: document.invoiceNumber,
      href: `/invoices/${document.id}`,
      date: document.issueDate,
      amount: invoiceGrandTotal(document),
      status: invoiceDisplayStatus(document)
    })),
    ...customer.receipts.map((document) => ({
      type: "Receipt",
      number: document.receiptNumber,
      href: `/receipts/${document.id}`,
      date: document.receiptDate,
      amount: document.amount,
      status: document.status
    }))
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  return (
    <>
      <PageHeader
        title={customer.name}
        eyebrow="Customer history"
        actions={<DeleteCustomerButton customerId={customer.id} customerName={customer.name} />}
      />

      {created === "1" ? (
        <p className="mb-5 rounded-md border border-[#4E9A68]/30 bg-[#EDF8F0] px-4 py-3 text-sm text-[#267344]" role="status">
          Customer created successfully.
        </p>
      ) : null}

      <CustomerEditor
        customerId={customer.id}
        initial={{
          name: customer.name,
          email: customer.email || "",
          phone: customer.phone || "",
          whatsapp: customer.whatsapp || "",
          address: customer.address || ""
        }}
      />

      <ScrollableTable label="Customer documents" className="rounded-lg border border-line bg-white">
        <table className="w-full min-w-[760px] border-collapse">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Number</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {documents.map((document) => (
              <tr key={`${document.type}-${document.number}`}>
                <td className="table-cell">{document.type}</td>
                <td className="table-cell font-semibold">{document.number}</td>
                <td className="table-cell">{shortDate(document.date)}</td>
                <td className="table-cell">{money(document.amount)}</td>
                <td className="table-cell">
                  <StatusPill status={document.status} />
                </td>
                <td className="table-cell text-right">
                  <Link className="btn btn-secondary" href={document.href} prefetch={false}>
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!documents.length ? <p className="p-5 text-sm text-muted">No documents for this customer yet.</p> : null}
      </ScrollableTable>

      <section className="mt-6 overflow-hidden rounded-lg border border-line bg-white">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold">Payments</h2>
          <p className="mt-1 text-sm text-muted">
            Payments remain protected while linked to financial documents. Detached records can be removed here.
          </p>
        </div>
        <ScrollableTable label="Customer payments">
          <table className="w-full min-w-[760px] border-collapse">
            <thead className="table-head">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {customer.payments.map((payment) => {
                const source = payment.receipt || payment.invoice;
                const sourceCustomerId = payment.receipt?.customerId || payment.invoice?.customerId;
                const hasWrongCustomer = Boolean(sourceCustomerId && sourceCustomerId !== customer.id);

                return (
                  <tr key={payment.id}>
                    <td className="table-cell">{shortDate(payment.paidAt)}</td>
                    <td className="table-cell font-semibold">{money(payment.amount)}</td>
                    <td className="table-cell">{payment.method || "-"}</td>
                    <td className="table-cell">
                      {payment.receipt ? (
                        <Link
                          className="font-semibold text-accent"
                          href={`/receipts/${payment.receipt.id}`}
                          prefetch={false}
                        >
                          {payment.receipt.receiptNumber}
                        </Link>
                      ) : payment.invoice ? (
                        <Link
                          className="font-semibold text-accent"
                          href={`/invoices/${payment.invoice.id}`}
                          prefetch={false}
                        >
                          {payment.invoice.invoiceNumber}
                        </Link>
                      ) : (
                        <span className="font-semibold text-[#9D3838]">No linked document</span>
                      )}
                      {hasWrongCustomer ? (
                        <p className="mt-1 text-xs text-[#8A6116]">Linked document belongs to another customer.</p>
                      ) : null}
                    </td>
                    <td className="table-cell text-right">
                      {!source ? (
                        <CustomerPaymentAction customerId={customer.id} paymentId={payment.id} mode="delete" />
                      ) : hasWrongCustomer ? (
                        <CustomerPaymentAction customerId={customer.id} paymentId={payment.id} mode="repair" />
                      ) : (
                        <span className="text-sm text-muted">Protected</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollableTable>
        {!customer.payments.length ? <p className="p-5 text-sm text-muted">No payments for this customer.</p> : null}
      </section>
    </>
  );
}
