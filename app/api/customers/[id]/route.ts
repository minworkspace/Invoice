import { Prisma, UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sanitizeNullablePhoneDisplay } from "@/lib/document-text";
import { formString, nullableString } from "@/lib/forms";
import { prisma } from "@/lib/prisma";

const CUSTOMER_HAS_DOCUMENTS_MESSAGE =
  "This customer cannot be deleted because there are existing documents associated with this customer.";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
  if (user.role === UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: "Super Admin cannot manage company customers." }, { status: 403 });
  }
  const { id } = await params;

  try {
    const formData = await request.formData();
    const name = formString(formData, "name");

    if (!name) {
      return NextResponse.json({ error: "Customer name is required." }, { status: 400 });
    }

    const customer = await prisma.$transaction(async (tx) => {
      const update = await tx.customer.updateMany({
        where: { id, companyId: user.companyId },
        data: {
          name,
          email: nullableString(formData, "email"),
          phone: sanitizeNullablePhoneDisplay(formData.get("phone")),
          whatsapp: sanitizeNullablePhoneDisplay(formData.get("whatsapp")),
          address: nullableString(formData, "address")
        }
      });

      if (update.count !== 1) return null;

      await Promise.all([
        tx.invoice.updateMany({
          where: { companyId: user.companyId, customerId: id, pdfUrl: { not: null } },
          data: { pdfNeedsRegeneration: true }
        }),
        tx.quotation.updateMany({
          where: { companyId: user.companyId, customerId: id, pdfUrl: { not: null } },
          data: { pdfNeedsRegeneration: true }
        }),
        tx.receipt.updateMany({
          where: { companyId: user.companyId, customerId: id, pdfUrl: { not: null } },
          data: { pdfNeedsRegeneration: true }
        })
      ]);

      return tx.customer.findFirst({
        where: { id, companyId: user.companyId },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          whatsapp: true,
          address: true
        }
      });
    });

    if (!customer) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    return NextResponse.json({
      customer: {
        ...customer,
        email: customer.email || "",
        phone: customer.phone || "",
        whatsapp: customer.whatsapp || "",
        address: customer.address || ""
      },
      message: "Customer updated successfully."
    });
  } catch (error) {
    console.error("Customer update failed", {
      customerId: id,
      companyId: user.companyId,
      error: error instanceof Error ? { name: error.name, message: error.message } : { type: typeof error }
    });
    return NextResponse.json({ error: "The customer could not be updated. Please try again." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
  if (user.role === UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: "Super Admin cannot manage company customers." }, { status: 403 });
  }
  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id, companyId: user.companyId },
        select: {
          id: true,
          _count: {
            select: {
              quotations: true,
              invoices: true,
              receipts: true,
              payments: true
            }
          }
        }
      });

      if (!customer) return "not-found" as const;

      const relatedRecords =
        customer._count.quotations +
        customer._count.invoices +
        customer._count.receipts +
        customer._count.payments;

      if (relatedRecords > 0) {
        return {
          status: "blocked" as const,
          counts: customer._count
        };
      }

      const deleted = await tx.customer.deleteMany({
        where: { id, companyId: user.companyId }
      });

      return deleted.count === 1 ? ("deleted" as const) : ("not-found" as const);
    });

    if (result === "not-found") {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    if (typeof result === "object" && result.status === "blocked") {
      const { quotations, invoices, receipts, payments } = result.counts;
      const related = [
        quotations ? `${quotations} quotation${quotations === 1 ? "" : "s"}` : null,
        invoices ? `${invoices} invoice${invoices === 1 ? "" : "s"}` : null,
        receipts ? `${receipts} receipt${receipts === 1 ? "" : "s"}` : null,
        payments ? `${payments} payment${payments === 1 ? "" : "s"}` : null
      ].filter(Boolean);

      return NextResponse.json(
        { error: `This customer cannot be deleted because they still have ${related.join(", ")}.` },
        { status: 409 }
      );
    }

    return NextResponse.json({ message: "Customer deleted successfully." });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return NextResponse.json({ error: CUSTOMER_HAS_DOCUMENTS_MESSAGE }, { status: 409 });
    }

    console.error("Customer deletion failed", {
      customerId: id,
      companyId: user.companyId,
      error: error instanceof Error ? { name: error.name, message: error.message } : { type: typeof error }
    });
    return NextResponse.json({ error: "The customer could not be deleted. Please try again." }, { status: 500 });
  }
}
