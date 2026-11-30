/** Normalizes "1,5" / "1.5" typed by the user: digits and a single decimal point. */
export function toDecimalText(value: string): string {
  const cleaned = value.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole, ...decimals] = cleaned.split(".");

  return decimals.length > 0 ? `${whole}.${decimals.join("")}` : whole;
}
