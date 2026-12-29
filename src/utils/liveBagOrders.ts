/**
 * POWIP Live, punto 18: un pedido con la bolsa abierta (el cliente sigue acumulando) sale como «Acumulando»
 * en Ventas y no pasa a Operaciones hasta que se cierra la bolsa (el servidor también lo impide).
 */
export interface OrderLiveBag {
  status: "OPEN" | "CLOSING" | "CLOSED" | "CANCELLED" | string;
  expiresAt: string;
}

export const isAccumulating = (liveBag?: OrderLiveBag | null): liveBag is OrderLiveBag =>
  liveBag?.status === "OPEN" || liveBag?.status === "CLOSING";

/** Estados a los que puede ir un pedido que sigue acumulando (los mismos que acepta ms-ventas). */
const ACCUMULATING_ALLOWED = new Set(["PENDIENTE", "PAGADO", "ANULADO"]);
export const accumulatingAllows = (liveBag: OrderLiveBag | null | undefined, status: string, current: string) =>
  !isAccumulating(liveBag) || status === current || ACCUMULATING_ALLOWED.has(status);

const LIMA_OFFSET_MS = 5 * 3600000;
/** «Se envía el 3 ene» (o «Pidió su envío»), en hora de Lima. */
export function accumulatingText(liveBag: OrderLiveBag): string {
  if (liveBag.status === "CLOSING") return "Pidió su envío";
  const date = new Date(new Date(liveBag.expiresAt).getTime() - LIMA_OFFSET_MS)
    .toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(/\./g, "");
  return `Se envía el ${date}`;
}
