import { toWhatsAppDigits } from "@/lib/phone";
import type { Quotation, QuotationLine } from "@/types/quotations";

export const money = (value: number | string | null | undefined) =>
  `S/${Number(value || 0).toFixed(2)}`;

type StatusInput = Pick<Quotation, "status" | "expiresAt"> & {
  customerConfirmed?: boolean;
  paymentType?: Quotation["paymentType"];
  layaway?: Quotation["layaway"];
};

/** Apartado por abonos con el cliente ya comprometido (primer abono o confirmación) y saldo por pagar. */
export const isOpenLayaway = (quotation: StatusInput) =>
  quotation.paymentType === "ABONOS" &&
  Boolean(quotation.customerConfirmed) &&
  !quotation.layaway?.fullyPaid;

/** Confirmada por el cliente = ya no vence (pasa a «Por convertir»); un apartado vence por su plazo. */
export function quotationStatus(quotation: StatusInput) {
  if (quotation.status === "PREVENTA" && quotation.layaway?.overdue) return "VENCIDA";
  return quotation.status === "PREVENTA" &&
    !quotation.customerConfirmed &&
    new Date(quotation.expiresAt).getTime() <= Date.now()
    ? "VENCIDA"
    : quotation.status;
}

/** Pestaña de la lista a la que pertenece la cotización. */
export function quotationTab(quotation: StatusInput) {
  const status = quotationStatus(quotation);
  if (status === "CONVERTIDA") return "CONVERTIDAS" as const;
  if (status === "VENCIDA") return "VENCIDAS" as const;
  if (isOpenLayaway(quotation)) return "APARTADOS" as const;
  return quotation.customerConfirmed ? ("POR_CONVERTIR" as const) : ("PENDIENTES" as const);
}

/** Fecha corta del plazo de un apartado. */
export const layawayDueLabel = (dueAt?: string | null) =>
  dueAt
    ? new Date(dueAt).toLocaleDateString("es-PE", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

export function lineHasStockIssue(line: QuotationLine) {
  if (line.isManual) return false;
  const available = line.stockAvailable;
  return Boolean(line.stockInsufficient || (available != null && available < line.quantity));
}

export const quotationHasStockIssue = (quotation: Pick<Quotation, "lines">) =>
  quotation.lines.some(lineHasStockIssue);

export const quotationHasUnlinkedLines = (quotation: Pick<Quotation, "lines">) =>
  quotation.lines.some((line) =>
    line.kind === "COMBO"
      ? !line.components?.length || line.components.some((c) => !c.productVariantId?.trim())
      : line.isManual || !line.productVariantId?.trim(),
  );

export function quotationHttpUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function formatExpiry(quotation: StatusInput) {
  if (quotation.status === "CONVERTIDA") return "—";
  if (isOpenLayaway(quotation)) {
    if (quotationStatus(quotation) === "VENCIDA") return "Plazo vencido";
    return quotation.layaway?.dueAt
      ? `Apartado hasta ${layawayDueLabel(quotation.layaway.dueAt)}`
      : "Apartado";
  }
  if (quotation.customerConfirmed) return "Confirmada · no vence";
  const minutes = Math.ceil((new Date(quotation.expiresAt).getTime() - Date.now()) / 60000);
  if (minutes <= 0 || quotation.status === "VENCIDA") return "Venció";
  return minutes < 60 ? `Vence en ${minutes} min` : `Vence en ${Math.ceil(minutes / 60)} h`;
}

/** Flete / envío de la cotización (0 si no tiene o el backend no lo manda). */
export function quotationShipping(quotation: { shippingTotal?: number | null }): number {
  const value = Number(quotation.shippingTotal);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Total a pagar: productos (con descuentos) + flete. */
export function quotationGrandTotal(quotation: { total: number; shippingTotal?: number | null; grandTotal?: number | null }): number {
  const grand = Number(quotation.grandTotal);
  if (quotation.grandTotal != null && Number.isFinite(grand)) return grand;
  return Math.round((Number(quotation.total || 0) + quotationShipping(quotation)) * 100) / 100;
}

export function quotationWhatsAppMessage(
  quotation: Pick<Quotation, "customerName" | "publicUrl" | "number"> & {
    total?: number;
    shippingTotal?: number;
    grandTotal?: number;
    expiresAt?: string;
  },
) {
  const first = quotation.customerName.trim().split(/\s+/)[0] || quotation.customerName;
  const shipping = quotationShipping(quotation);
  const rows = [
    `Hola ${first}, te comparto tu cotización ${quotation.number}.`,
    quotation.total != null
      ? `Total: ${money(quotationGrandTotal({ ...quotation, total: quotation.total }))}${shipping > 0 ? ` (incluye flete ${money(shipping)})` : ""}`
      : "",
    quotation.expiresAt
      ? `Válida hasta: ${new Date(quotation.expiresAt).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" })}`
      : "",
    `Revísala y confírmala aquí: ${quotation.publicUrl}`,
    `PDF: ${quotation.publicUrl.replace(/\/$/, "")}/pdf`,
  ];
  return rows.filter(Boolean).join("\n");
}

export function quotationWhatsAppUrl(
  quotation: Pick<Quotation, "customerPhone" | "customerName" | "publicUrl" | "number">,
  message?: string,
) {
  const phone = toWhatsAppDigits(quotation.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message ?? `Hola ${quotation.customerName}, aquí puedes revisar y confirmar tu cotización ${quotation.number}: ${quotation.publicUrl}`)}`;
}

export function errorMessage(error: unknown, fallback: string) {
  const apiMessage = (error as { response?: { data?: { message?: string | string[] } } })?.response
    ?.data?.message;
  if (Array.isArray(apiMessage)) return apiMessage.join(". ");
  if (apiMessage) return apiMessage;
  return error instanceof Error ? error.message : fallback;
}

export const statusLabels = { PREVENTA: "Preventa", VENCIDA: "Vencida", CONVERTIDA: "Convertida" };

export const QUOTATION_CLOSING_CHANNEL = "COTIZACION_POWIP_LINK";
export const QUOTATION_CLOSING_CHANNEL_LABEL = "Cotización · POWIP Link";

export const historyActor = (entry: { by: string; author?: string }) =>
  entry.by === "CLIENTE"
    ? "Cliente"
    : entry.by === "SISTEMA"
      ? "Sistema"
      : entry.author || "Vendedor";

export const statusClasses = {
  PREVENTA: "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
  VENCIDA: "border-red-200 bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
  CONVERTIDA:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
};
