import { DocumentStatus } from "@prisma/client";
import { sanitizeDocumentText, sanitizeNullableDocumentText } from "@/lib/document-text";
import { fromMinor, lineItemAmounts, maxMinor, toMinor, zeroMinor } from "@/lib/document-calculations";
import { parseDateInput } from "@/lib/document-dates";

export class FormInputError extends Error {}

export type ParsedLineItem = {
  description: string;
  quantity: string;
  showQuantity: boolean;
  unitPrice: string;
  lineTotal: string;
  sortOrder: number;
};

export function formString(formData: FormData, key: string, fallback = "") {
  const value = formData.get(key);
  return sanitizeDocumentText(typeof value === "string" ? value : fallback);
}

export function nullableString(formData: FormData, key: string) {
  return sanitizeNullableDocumentText(formData.get(key));
}

export function formDate(formData: FormData, key: string, fallback = new Date()) {
  return nullableDate(formData, key) ?? fallback;
}

export function nullableDate(formData: FormData, key: string) {
  const value = formString(formData, key);
  if (!value) return null;
  const date = parseDateInput(value);
  if (!date) throw new FormInputError("Enter a valid document date.");
  return date;
}

export function formMoney(formData: FormData, key: string, fallback = "0.00") {
  const amount = toMinor(formString(formData, key, fallback));
  if (amount === null || amount < zeroMinor) {
    throw new FormInputError("Enter a valid non-negative amount.");
  }
  return fromMinor(amount);
}

export function formStatus(formData: FormData) {
  const value = formString(formData, "status", "DRAFT");
  return Object.values(DocumentStatus).includes(value as DocumentStatus)
    ? (value as DocumentStatus)
    : DocumentStatus.DRAFT;
}

export function formInvoiceAmounts(formData: FormData, total: string) {
  const paidAmount = formMoney(formData, "paidAmount");
  const refundableDeposit = formMoney(formData, "refundableDeposit");
  if ((toMinor(total) ?? zeroMinor) + (toMinor(refundableDeposit) ?? zeroMinor) > maxMinor) {
    throw new FormInputError("The invoice total including the refundable deposit is too large.");
  }
  return { paidAmount, refundableDeposit };
}

export function parseLineItems(formData: FormData) {
  const descriptions = formData.getAll("description").map(String);
  const quantities = formData.getAll("quantity").map(String);
  const prices = formData.getAll("unitPrice").map(String);

  let subtotal = zeroMinor;
  const items: ParsedLineItem[] = descriptions.flatMap((description, index) => {
    const cleanDescription = sanitizeDocumentText(description);
    if (!cleanDescription) return [];
    const amounts = lineItemAmounts(quantities[index] || "", prices[index] || "");
    if (!amounts) throw new FormInputError(`Check the quantity and unit price on line ${index + 1}.`);
    subtotal += amounts.lineTotal;

    return [{
      description: cleanDescription,
      quantity: fromMinor(amounts.quantity),
      showQuantity: amounts.showQuantity,
      unitPrice: fromMinor(amounts.unitPrice),
      lineTotal: fromMinor(amounts.lineTotal),
      sortOrder: index
    }];
  });

  if (!items.length) {
    throw new FormInputError("Add at least one line item.");
  }
  if (subtotal > maxMinor || subtotal < -maxMinor) throw new FormInputError("The document total is too large.");

  return {
    items,
    subtotal: fromMinor(subtotal),
    total: fromMinor(subtotal)
  };
}
