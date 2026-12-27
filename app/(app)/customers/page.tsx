import Link from "next/link";
import { AdminPager } from "@/components/AdminPager";
import { DeleteCustomerButton } from "@/components/DeleteCustomerButton";
import { PageHeader } from "@/components/PageHeader";
import { pageCount, pageNumber, pagination } from "@/lib/admin-utils";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function CustomerActions({ id, name }: { id: string; name: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link className="btn btn-secondary h-11 px-3" href={`/customers/${id}`} prefetch={false} aria-label={`View ${name}`}>
        View
      </Link>
      <DeleteCustomerButton customerId={id} customerName={name} buttonClassName="btn btn-danger h-11 px-3" />
    </div>
  );
}

function documentCounts(count: { quotations: number; invoices: number; receipts: number; payments: number }) {
  return `${count.quotations} quotations, ${count.invoices} invoices, ${count.receipts} receipts, ${count.payments} payments`;
}

export default async function CustomersPage({
  searchParams
}: {
  searchParams: Promise<{ notice?: string; q?: string; page?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const q = params?.q?.trim();
  const page = pageNumber(params.page);
  const where = {
    companyId: user.companyId,
    ...(q
      ? {
          OR: [
            { name: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
            { whatsapp: { contains: q } }
          ]
        }
      : {})
  };

  const [total, customers] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      ...pagination(page),
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        whatsapp: true,
        address: true,
        _count: {
          select: {
            invoices: true,
            quotations: true,
            receipts: true,
            payments: true
          }
        }
      }
    })
  ]);
  const pages = pageCount(total);

  return (
    <>
      <PageHeader
        title="Customers"
        eyebrow="Contacts"
        actions={
          <a href="/customers/new" className="btn btn-primary">
            New customer
          </a>
        }
      />

      {params.notice === "customer-deleted" ? (
        <p className="mb-5 rounded-md border border-[#4E9A68]/30 bg-[#EDF8F0] px-4 py-3 text-sm text-[#267344]" role="status">
          Customer deleted successfully.
        </p>
      ) : null}

      <form className="panel mb-5 grid gap-3 md:grid-cols-[1fr_auto]">
        <input className="field min-w-0" name="q" aria-label="Search customers" placeholder="Name, email or phone" defaultValue={q || ""} />
        <button className="btn btn-secondary" type="submit">
          Filter
        </button>
      </form>

      {customers.length ? (
        <div className="customer-list">
          <ul aria-label="Customers" className="customer-list-cards space-y-3">
            {customers.map((customer) => (
              <li key={customer.id} className="rounded-lg border border-line bg-white p-4 [overflow-wrap:anywhere]">
                <p className="font-semibold">{customer.name}</p>
                {customer.address ? <p className="mt-1 text-sm text-muted">{customer.address}</p> : null}
                <dl className="my-3 grid gap-2 text-sm">
                  <div>
                    <dt className="text-muted">Contact</dt>
                    <dd>{[customer.email, customer.whatsapp || customer.phone].filter(Boolean).join(" · ") || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Documents</dt>
                    <dd>{documentCounts(customer._count)}</dd>
                  </div>
                </dl>
                <CustomerActions id={customer.id} name={customer.name} />
              </li>
            ))}
          </ul>
          <div className="customer-list-table rounded-lg border border-line bg-white">
            <table className="w-full table-fixed border-collapse [overflow-wrap:anywhere]">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Documents</th>
                  <th className="w-44 px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td className="table-cell">
                      <p className="font-semibold">{customer.name}</p>
                      <p className="text-muted">{customer.address || "-"}</p>
                    </td>
                    <td className="table-cell">
                      <p>{customer.email || "-"}</p>
                      <p className="text-muted">{customer.whatsapp || customer.phone || "-"}</p>
                    </td>
                    <td className="table-cell text-muted">
                      {documentCounts(customer._count)}
                    </td>
                    <td className="table-cell">
                      <CustomerActions id={customer.id} name={customer.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : <p className="panel text-sm text-muted">No customers found.</p>}

      <AdminPager basePath="/customers" page={page} pages={pages} params={{ q }} />
    </>
  );
}
