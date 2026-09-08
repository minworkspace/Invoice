import { UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sanitizeNullablePhoneDisplay } from "@/lib/document-text";
import { formString, nullableString } from "@/lib/forms";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });
  }
  if (user.role === UserRole.SUPER_ADMIN) {
    return NextResponse.json({ error: "Super Admin cannot manage company customers." }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const name = formString(formData, "name").trim();

    if (!name) {
      return NextResponse.json({ error: "Customer name is required." }, { status: 400 });
    }

    const customer = await prisma.customer.create({
      data: {
        companyId: user.companyId,
        name,
        email: nullableString(formData, "email"),
        phone: sanitizeNullablePhoneDisplay(formData.get("phone")),
        whatsapp: sanitizeNullablePhoneDisplay(formData.get("whatsapp")),
        address: nullableString(formData, "address")
      },
      select: { id: true }
    });

    return NextResponse.json({ customer, message: "Customer created successfully." }, { status: 201 });
  } catch (error) {
    console.error("Customer creation failed", {
      companyId: user.companyId,
      error: error instanceof Error ? { name: error.name, message: error.message } : { type: typeof error }
    });
    return NextResponse.json({ error: "The customer could not be created. Please try again." }, { status: 500 });
  }
}
