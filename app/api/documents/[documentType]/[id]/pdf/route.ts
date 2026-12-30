import fs from "fs";
import { Readable } from "stream";
import { DocumentType, UserRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isApprovedUnavailablePdf } from "@/lib/document-pdf-state";
import { getLocalFilePath } from "@/lib/storage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function filenameFor(documentType: DocumentType, number: string | null, version: number) {
  const filename = number?.replace(/[^a-z0-9-]/gi, "") || "document";
  return `${documentType.toLowerCase()}-${filename}-v${version}.pdf`;
}

export async function GET(request: Request, { params }: { params: Promise<{ documentType: string; id: string }> }) {
  const user = await requireUser();
  const { documentType: rawType, id } = await params;
  const documentType = rawType.toUpperCase() as DocumentType;

  if (!Object.values(DocumentType).includes(documentType)) notFound();
  const companyScope = user.role === UserRole.SUPER_ADMIN ? {} : { companyId: user.companyId };
  const query = new URL(request.url).searchParams;
  const versionParam = query.get("version");
  let version: number;
  if (versionParam !== null) {
    if (!/^[1-9]\d{0,9}$/.test(versionParam)) notFound();
    version = Number(versionParam);
    if (version > 2147483647) notFound();
  } else {
    const where = { id, ...companyScope };
    const select = { pdfVersion: true };
    const document = documentType === DocumentType.INVOICE
      ? await prisma.invoice.findFirst({ where, select })
      : documentType === DocumentType.QUOTATION
        ? await prisma.quotation.findFirst({ where, select })
        : await prisma.receipt.findFirst({ where: { ...where, status: "PAID", amount: { gt: 0 } }, select });
    if (!document?.pdfVersion) notFound();
    version = document.pdfVersion;
  }

  const issued = await prisma.issuedDocumentPdf.findFirst({
    where: { ...companyScope, documentType, documentId: id, version },
    select: { companyId: true, documentType: true, documentId: true, version: true,
      pdfKey: true, documentNumber: true, issuedAt: true, legacy: true }
  });
  if (!issued || await isApprovedUnavailablePdf(issued)) notFound();

  const filePath = getLocalFilePath(issued.pdfKey);
  if (!filePath || !fs.existsSync(filePath)) notFound();

  const stream = fs.createReadStream(filePath);
  const disposition = query.get("inline") === "1" ? "inline" : "attachment";

  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${filenameFor(documentType, issued.documentNumber, version)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
