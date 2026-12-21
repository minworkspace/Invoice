import Link from "next/link";
import { DocumentStatus } from "@prisma/client";
import { AdminPager } from "@/components/AdminPager";
import { PageHeader } from "@/components/PageHeader";
import { StatusPill } from "@/components/StatusPill";
import { money, shortDate } from "@/lib/format";
import { dateRange } from "@/lib/document-dates";
import { requireCompanyUser } from "@/lib/auth";
import { pageCount, pageNumber, pagination } from "@/lib/admin-utils";
import { invoiceDisplayStatus, invoiceGrandTotal, invoiceRecordedPaid } from "@/lib/invoice-amounts";
import { prisma } from "@/lib/prisma";

export default async function InvoicesPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; customerId?: string; status?: string; from?: string; to?: string; page?: string }>;
}) {
  const user = await requireCompanyUser();
  const params = await searchParams;
  const q = params?.q?.trim();
  const page = pageNumber(params.page);
  const range = dateRange(params.from, params.to);
  const status = Object.values(DocumentStatus).includes(params?.status as DocumentStatus)
    ? (params.status as DocumentStatus)
    : undefined;
  const where = {
    companyId: user.companyId,
    ...(params?.customerId ? { customerId: params.customerId } : {}),
    ...(status ? { status } : {}),
    ...(range ? { issueDate: range } : {}),
    ...(q
      ? {
          OR: [
            { invoiceNumber: { contains: q } },
            { customer: { name: { contains: q } } }
          ]
        }
      : {})
  };

  const [customers, total, invoices] = await Promise.all([
    prisma.customer.findMany({
      where: { companyId: user.companyId },
      orderBy: { name: "asc" },
      select: { id: true, name: true }
    }),
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      ...pagination(page),
      select: {
        id: true,
        invoiceNumber: true,
        issueDate: true,
        total: true,
        refundableDeposit: true,
        paidAmount: true,
        status: true,
        customer: { select: { name: true } },
        receipt: { select: { receiptNumber: true, amount: true, status: true } }
      },
      orderBy: { issueDate: "desc" }
    })
  ]);
  const pages = pageCount(total);

  return (
    <>
      <PageHeader
        title="Invoices"
        eyebrow="Documents"
        actions={
          <Link className="btn btn-primary" href="/invoices/new">
            New invoice
          </Link>
        }
      />

      <form className="panel mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_160px_150px_150px_auto]">
        <input className="field min-w-0" name="q" aria-label="Search customer or number" placeholder="Search customer or number" defaultValue={q || ""} />
        <select className="field min-w-0" name="customerId" aria-label="Customer" defaultValue={params?.customerId || ""}>
          <option value="">All customers</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
        <select className="field min-w-0" name="status" aria-label="Status" defaultValue={status || ""}>
          <option value="">All statuses</option>
          {Object.values(DocumentStatus).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <input className="field min-w-0" name="from" type="date" aria-label="Issue date from" defaultValue={params?.from || ""} />
        <input className="field min-w-0" name="to" type="date" aria-label="Issue date to" defaultValue={params?.to || ""} />
        <button className="btn btn-secondary" type="submit">
          Filter
        </button>
      </form>

      {invoices.length > 0 ? (
        <ul className="space-y-3 xl:hidden" aria-label="Invoices">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p className="font-semibold">{invoice.invoiceNumber}</p>
                  <p className="text-sm text-muted">{invoice.customer.name}</p>
                </div>
                <StatusPill status={invoiceDisplayStatus(invoice)} />
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm [overflow-wrap:anywhere]">
                <div><dt className="text-muted">Date</dt><dd>{shortDate(invoice.issueDate)}</dd></div>
                <div><dt className="text-muted">Total</dt><dd>{money(invoiceGrandTotal(invoice))}</dd></div>
                <div><dt className="text-muted">Paid</dt><dd>{money(invoiceRecordedPaid(invoice))}</dd></div>
                <div><dt className="text-muted">Receipt</dt><dd>{invoice.receipt?.receiptNumber || "-"}</dd></div>
              </dl>
              <Link className="btn btn-secondary h-11 w-full" href={`/invoices/${invoice.id}`} prefetch={false} aria-label={`View invoice ${invoice.invoiceNumber}`}>
                View invoice
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="panel text-sm text-muted xl:hidden">No invoices found.</p>}

      <div className="hidden overflow-x-auto rounded-lg border border-line bg-white xl:block">
        <table className="w-full min-w-[980px] border-collapse">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Paid</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Receipt</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.id}>
                <td className="table-cell font-semibold">{invoice.invoiceNumber}</td>
                <td className="table-cell">{invoice.customer.name}</td>
                <td className="table-cell">{shortDate(invoice.issueDate)}</td>
                <td className="table-cell">{money(invoiceGrandTotal(invoice))}</td>
                <td className="table-cell">{money(invoiceRecordedPaid(invoice))}</td>
                <td className="table-cell">
                  <StatusPill status={invoiceDisplayStatus(invoice)} />
                </td>
                <td className="table-cell text-muted">{invoice.receipt?.receiptNumber || "-"}</td>
                <td className="table-cell text-right">
                  <Link className="btn btn-secondary" href={`/invoices/${invoice.id}`} prefetch={false}>
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!invoices.length ? <p className="p-5 text-sm text-muted">No invoices found.</p> : null}
      </div>

      <AdminPager
        basePath="/invoices"
        page={page}
        pages={pages}
        params={{ q, customerId: params.customerId, status, from: params.from, to: params.to }}
      />
    </>
  );
}
