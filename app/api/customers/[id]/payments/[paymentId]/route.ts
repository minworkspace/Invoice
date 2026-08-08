import { UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function authorizePayment(customerId: string, paymentId: string, companyId: string) {
  return prisma.payment.findFirst({
    where: { id: paymentId, customerId, companyId },
    select: {
      id: true,
      invoiceId: true,
      receiptId: true,
      invoice: { select: { customerId: true } },
      receipt: { select: { customerId: true } }
    }
  });
}

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string; paymentId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
  if (user.role === UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: "Super Admin cannot manage company payments." }, { status: 403 });
  }

  const { id: customerId, paymentId } = await params;
  const payment = await authorizePayment(customerId, paymentId, user.companyId);
  if (!payment) return NextResponse.json({ error: "Payment not found." }, { status: 404 });

  const documentCustomerId = payment.receipt?.customerId || payment.invoice?.customerId;
  if (!documentCustomerId) {
    return NextResponse.json({ error: "This payment has no document customer to restore." }, { status: 409 });
  }
  if (documentCustomerId === customerId) {
    return NextResponse.json({ message: "Payment is already assigned to the correct customer." });
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: { customerId: documentCustomerId }
  });

  return NextResponse.json({ message: "Payment moved to the customer on its linked document." });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; paymentId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
  if (user.role === UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: "Super Admin cannot manage company payments." }, { status: 403 });
  }

  const { id: customerId, paymentId } = await params;

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, customerId, companyId: user.companyId },
      select: { id: true, invoiceId: true, receiptId: true }
    });

    if (!payment) return "not-found" as const;
    if (payment.invoiceId || payment.receiptId) return "linked" as const;

    await tx.payment.delete({ where: { id: payment.id } });
    return "deleted" as const;
  });

  if (result === "not-found") return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  if (result === "linked") {
    return NextResponse.json(
      { error: "A payment linked to an invoice or receipt cannot be deleted here." },
      { status: 409 }
    );
  }

  return NextResponse.json({ message: "Orphan payment deleted successfully." });
}
