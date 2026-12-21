"use server";

import { revalidatePath } from "next/cache";
import { hashPassword } from "@/lib/auth";
import { defaultCompanySettingsData } from "@/lib/company-settings";
import { formString } from "@/lib/forms";
import { authorizeSuperAdminMutation } from "@/lib/mutation-auth";
import { mutationError, mutationSuccess } from "@/lib/mutation-result";
import { prisma } from "@/lib/prisma";
import { deleteFile, deleteFolder } from "@/lib/storage";

function isUniqueConstraintError(error: unknown) {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
  );
}

export async function createCompanyWithAdminAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;

  const companyName = formString(formData, "companyName");
  const companyEmail = formString(formData, "companyEmail");
  const adminName = formString(formData, "adminName");
  const adminEmail = formString(formData, "adminEmail").toLowerCase();
  const adminPassword = formString(formData, "adminPassword");

  if (!companyName || !adminName || !adminEmail || adminPassword.length < 8) {
    return mutationError(
      "Add a company name, admin name, admin email, and a password with at least 8 characters.",
      "/admin/companies?error=invalid-company-admin"
    );
  }

  try {
    const passwordHash = await hashPassword(adminPassword);
    const company = await prisma.$transaction(async (tx) => {
      const createdCompany = await tx.company.create({
        data: {
          name: companyName,
          email: companyEmail || null,
          settings: {
            create: defaultCompanySettingsData()
          }
        }
      });

      await tx.user.create({
        data: {
          companyId: createdCompany.id,
          name: adminName,
          email: adminEmail,
          passwordHash,
          role: "COMPANY_ADMIN"
        }
      });

      return createdCompany;
    });

    revalidatePath("/admin");
    revalidatePath("/admin/companies");
    revalidatePath("/admin/users");
    return mutationSuccess(`/admin/companies/${company.id}?created=1`);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return mutationError(
        "That company admin email is already used by another account.",
        "/admin/companies?error=admin-email-exists"
      );
    }

    throw error;
  }
}

export async function setCompanyActiveAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;
  const admin = authorization.user;
  const companyId = formString(formData, "companyId");
  const isActive = formString(formData, "isActive") === "true";

  if (!companyId || (companyId === admin.companyId && !isActive)) {
    return mutationError("The System Administration company cannot be disabled.");
  }

  await prisma.company.update({
    where: { id: companyId },
    data: { isActive }
  });

  revalidatePath("/admin");
  revalidatePath("/admin/companies");
  revalidatePath(`/admin/companies/${companyId}`);
  revalidatePath("/admin/users");
  return mutationSuccess();
}

export async function setUserActiveAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;
  const admin = authorization.user;
  const userId = formString(formData, "userId");
  const isActive = formString(formData, "isActive") === "true";

  if (!userId || (userId === admin.id && !isActive)) {
    return mutationError("You cannot disable the current Super Admin account.");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { isActive }
  });

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/companies");
  return mutationSuccess();
}

export async function resetUserPasswordAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;
  const userId = formString(formData, "userId");
  const password = formString(formData, "password");
  const confirmPassword = formString(formData, "confirmPassword");

  if (!userId || password.length < 8 || password !== confirmPassword) {
    return mutationError("Passwords must match and contain at least 8 characters.");
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await hashPassword(password)
    }
  });

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/companies");
  return mutationSuccess();
}

export async function deleteUserAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;
  const admin = authorization.user;
  const userId = formString(formData, "userId");

  if (!userId || userId === admin.id) {
    return mutationError("You cannot delete the current Super Admin account.");
  }

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true }
    });

    if (!user) return;

    await tx.whatsAppSendLog.deleteMany({
      where: { sentByUserId: userId }
    });
    await tx.user.delete({
      where: { id: userId }
    });
  });

  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/companies");
  return mutationSuccess();
}

export async function deleteCompanyAction(formData: FormData) {
  const authorization = await authorizeSuperAdminMutation();
  if (authorization.result) return authorization.result;
  const admin = authorization.user;
  const companyId = formString(formData, "companyId");
  const confirmation = formString(formData, "confirmation");

  if (!companyId || companyId === admin.companyId) {
    return mutationError(
      "The System Administration company cannot be deleted.",
      "/admin/companies?error=delete-system-company"
    );
  }

  let filesToDelete: Array<string | null | undefined> = [];
  let blockedSuperAdminCompany = false;
  let invalidConfirmation = false;
  let hasIssuedDocuments = false;

  await prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        settings: { select: { logoUrl: true, chopUrl: true } },
        _count: { select: { issuedPdfs: true } },
        name: true,
        users: { where: { role: "SUPER_ADMIN" }, select: { id: true }, take: 1 }
      }
    });

    if (!company) return;
    if (confirmation !== company.name) {
      invalidConfirmation = true;
      return;
    }
    if (company.users.length > 0) {
      blockedSuperAdminCompany = true;
      return;
    }
    if (company._count.issuedPdfs > 0) {
      hasIssuedDocuments = true;
      return;
    }

    const [invoicePdfs, quotationPdfs, receiptPdfs] = await Promise.all([
      tx.invoice.findMany({ where: { companyId }, select: { pdfUrl: true } }),
      tx.quotation.findMany({ where: { companyId }, select: { pdfUrl: true } }),
      tx.receipt.findMany({ where: { companyId }, select: { pdfUrl: true } })
    ]);
    if ([...invoicePdfs, ...quotationPdfs, ...receiptPdfs].some((document) => document.pdfUrl)) {
      hasIssuedDocuments = true;
      return;
    }

    filesToDelete = [company.settings?.logoUrl, company.settings?.chopUrl];

    await tx.whatsAppSendLog.deleteMany({ where: { companyId } });
    await tx.payment.deleteMany({ where: { companyId } });
    await tx.receipt.deleteMany({ where: { companyId } });
    await tx.invoiceItem.deleteMany({ where: { companyId } });
    await tx.invoice.deleteMany({ where: { companyId } });
    await tx.quotationItem.deleteMany({ where: { companyId } });
    await tx.quotation.deleteMany({ where: { companyId } });
    await tx.customer.deleteMany({ where: { companyId } });
    await tx.documentNumberSequence.deleteMany({ where: { companyId } });
    await tx.companySettings.deleteMany({ where: { companyId } });
    await tx.user.deleteMany({ where: { companyId } });
    await tx.company.delete({ where: { id: companyId } });
  });

  if (blockedSuperAdminCompany) {
    return mutationError(
      "A company that owns a Super Admin account cannot be deleted.",
      "/admin/companies?error=delete-system-company"
    );
  }
  if (invalidConfirmation) {
    return mutationError(
      "Company delete was cancelled because the confirmation text did not match.",
      "/admin/companies?error=delete-company-confirmation"
    );
  }
  if (hasIssuedDocuments) {
    return mutationError(
      "A company with issued PDFs cannot be deleted. Disable the company to retain its records.",
      "/admin/companies?error=issued-documents"
    );
  }

  await Promise.all(filesToDelete.map((file) => deleteFile(file)));
  await deleteFolder(`uploads/company-${companyId}`);
  await deleteFolder(`private-pdfs/company-${companyId}`);

  revalidatePath("/admin");
  revalidatePath("/admin/companies");
  revalidatePath("/admin/users");
  revalidatePath("/admin/documents");
  return mutationSuccess("/admin/companies?notice=company-deleted");
}
