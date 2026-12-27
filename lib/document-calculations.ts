const scale = BigInt(100);
const half = BigInt(50);
export const zeroMinor = BigInt(0);
export const maxMinor = BigInt("999999999999");

export function toMinor(value: unknown): bigint | null {
  const text = String(value ?? "").trim().replace(/,/g, "");
  if (!text) return zeroMinor;

  const match = /^([+-]?)(\d{0,10})(?:\.(\d*))?$/.exec(text);
  if (!match || (!match[2] && !match[3])) return null;
  const fraction = (match[3] || "").padEnd(3, "0");
  const amount = BigInt(match[2] || "0") * scale + BigInt(fraction.slice(0, 2)) +
    (Number(fraction[2]) >= 5 ? BigInt(1) : zeroMinor);
  if (amount > maxMinor) return null;
  return match[1] === "-" ? -amount : amount;
}

export function fromMinor(amount: bigint) {
  const absolute = amount < zeroMinor ? -amount : amount;
  return `${amount < zeroMinor ? "-" : ""}${absolute / scale}.${String(absolute % scale).padStart(2, "0")}`;
}

export function minorNumber(amount: bigint) {
  return Number(amount) / Number(scale);
}

export function documentAmounts(total: unknown, deposit: unknown, payment: unknown) {
  const grand = (toMinor(total) ?? zeroMinor) + (toMinor(deposit) ?? zeroMinor);
  const recorded = toMinor(payment) ?? zeroMinor;
  const paid = recorded > zeroMinor ? recorded : zeroMinor;
  const balance = grand - paid;
  return {
    total: minorNumber(grand),
    paid: minorNumber(paid),
    balance: minorNumber(balance > zeroMinor ? balance : zeroMinor)
  };
}

export function lineItemAmounts(rawQuantity: string, rawUnitPrice: string) {
  const showQuantity = Boolean(rawQuantity.trim());
  const quantity = toMinor(showQuantity ? rawQuantity : "1");
  const unitPrice = toMinor(rawUnitPrice);
  if (quantity === null || unitPrice === null) return null;

  const product = quantity * unitPrice;
  const lineTotal = product < zeroMinor ? (product - half) / scale : (product + half) / scale;
  if (lineTotal > maxMinor || lineTotal < -maxMinor) return null;

  return { quantity, unitPrice, lineTotal, showQuantity };
}
