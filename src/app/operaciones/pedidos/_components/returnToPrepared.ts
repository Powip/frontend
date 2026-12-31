import type { Sale } from "./types";

// Despachados: el servidor decide si se pueden devolver (Shalom registrado/origen).

/**
 * «Devolver a Preparado» (Necesita atención › Trabados): saca pedidos de su guía para que vuelvan a PREPARADO y se
 * asignen a una guía nueva por el flujo normal. No hay un camino propio: usa el mismo «Quitar de la guía» de
 * ms-courier (`PATCH /shipping-guides/:id/orders/remove`), que llama a `release-from-guide` de ms-ventas, quita el
 * pedido de la guía y cancela la guía si se queda vacía.
 *
 * Las reglas de abajo son un espejo de `guideReleaseBlockReason` (ms-ventas) dichas en lenguaje simple, para avisar
 * ANTES de intentar. El servidor sigue siendo quien decide: Dinsides, MERCourier o IMEI solo los conoce él, y su
 * motivo se muestra tal cual.
 *
 * Despachado con el stock ya salido (`stockState = dispatched`): no se decide aquí. Se pregunta a ms-ventas
 * (`GET order-header/:id/return-to-prepared-preview`): solo se puede si Shalom todavía no movió el paquete
 * (registrado u origen) y no hay envío de Dinsides vivo. Al confirmarse, el stock vuelve a reservado en el almacén y
 * la orden de Shalom sigue viva: hay que anularla a mano en Shalom Pro (el aviso trae la OSE y el flete).
 */

export type ReturnToPreparedSale = Pick<
  Sale,
  "id" | "orderNumber" | "status" | "stockState" | "shalomStatus" | "externalTrackingNumber" | "guideNumber"
> & { shalomSerie?: string | null };

/** Estados desde los que ms-ventas deja volver a PREPARADO (`GUIDE_RELEASE_SOURCE_STATUSES`). */
const RELEASABLE_STATUSES = ["ASIGNADO_A_GUIA", "EN_ENVIO"];

/** Estado de Shalom en el que el paquete ya llegó a la agencia de destino. */
const SHALOM_AT_DESTINATION = ["EN_DESTINO"];

/** Misma regla que ms-ventas: `FALLIDO` es un registro que Shalom rechazó y no cuenta. */
export function isRegisteredInShalomSale(sale: Pick<ReturnToPreparedSale, "shalomStatus" | "shalomSerie">): boolean {
  const status = sale.shalomStatus?.trim();
  return Boolean((status && status !== "FALLIDO") || sale.shalomSerie?.trim());
}

/** ¿El paquete ya está en la agencia de destino de Shalom? Se avisa aparte: el cliente aún puede recogerlo. */
export function isAtShalomDestination(sale: Pick<ReturnToPreparedSale, "shalomStatus">): boolean {
  return SHALOM_AT_DESTINATION.includes((sale.shalomStatus ?? "").trim().toUpperCase());
}

/** Despachado con el stock ya salido del almacén: solo ms-ventas sabe si se puede (estado real en Shalom y Dinsides). */
export function needsServerCheck(sale: ReturnToPreparedSale): boolean {
  return sale.status === "DESPACHADO" && sale.stockState === "dispatched" && !isAtShalomDestination(sale);
}

/** Motivo en lenguaje simple por el que el pedido NO puede volver a Preparado, o `null` si se puede intentar. */
export function returnToPreparedBlockReason(sale: ReturnToPreparedSale): string | null {
  if (sale.status === "ENTREGADO") return "Ya fue entregado al cliente. Si lo devolvió, regístralo como devolución.";
  if (needsServerCheck(sale)) return null;
  if (sale.status === "DESPACHADO" && isAtShalomDestination(sale))
    return "El paquete ya está en la agencia de destino de Shalom: el cliente todavía puede recogerlo. Espera a que lo recoja o a que Shalom lo devuelva.";
  if (sale.status === "DESPACHADO")
    return "Ya salió del almacén (Despachado) y su stock ya se descontó. Registra su entrega o su devolución; no se devuelve a Preparado para no descuadrar el stock.";
  if (sale.status === "ANULADO") return "El pedido está anulado.";
  if (!RELEASABLE_STATUSES.includes(sale.status))
    return "No está en una guía (solo se devuelven pedidos Asignados a guía o En camino).";
  // FEAT-46 T4: en camino con el stock ya salido (`dispatched`) sí vuelve: el servidor lo deja otra vez reservado.
  if (sale.stockState === "delivered")
    return "Su stock ya salió del almacén. Registra su entrega o su devolución.";
  if (isAtShalomDestination(sale))
    return "El paquete ya está en la agencia de destino de Shalom: el cliente todavía puede recogerlo. Si lo mueves, quedaría un envío en Shalom y otro nuevo. Espera a que lo recoja o a que Shalom lo devuelva.";
  if (isRegisteredInShalomSale(sale)) {
    const guide = sale.externalTrackingNumber?.trim();
    return `Ya está registrado en Shalom${guide ? ` (guía ${guide})` : ""}: el envío existe en Shalom y se cobraría dos veces. Anúlalo primero en Shalom.`;
  }
  return null;
}

export interface ReturnToPreparedSplit {
  eligible: ReturnToPreparedSale[];
  blocked: { sale: ReturnToPreparedSale; reason: string }[];
  /** Despachados con el stock salido: se pregunta a ms-ventas antes de ofrecerlos. */
  toCheck: ReturnToPreparedSale[];
}

export function splitReturnToPrepared(sales: ReturnToPreparedSale[]): ReturnToPreparedSplit {
  const eligible: ReturnToPreparedSale[] = [];
  const blocked: { sale: ReturnToPreparedSale; reason: string }[] = [];
  const toCheck: ReturnToPreparedSale[] = [];
  for (const sale of sales) {
    if (needsServerCheck(sale)) {
      toCheck.push(sale);
      continue;
    }
    const reason = returnToPreparedBlockReason(sale);
    if (reason) blocked.push({ sale, reason });
    else eligible.push(sale);
  }
  return { eligible, blocked, toCheck };
}

/** Respuesta de ms-ventas para un pedido: si se puede y, si sigue vivo en Shalom, el aviso con la OSE y el flete. */
export interface ReturnToPreparedPreview {
  allowed: boolean;
  reason: string | null;
  /** Texto del aviso fuerte («La orden sigue viva en Shalom (OSE …, flete S/ …). Anúlala a mano…»). */
  warning: string | null;
}

const DISPATCHED_OLD_SERVER =
  "Ya salió del almacén (Despachado) y su stock ya se descontó. Registra su entrega o su devolución; no se devuelve a Preparado para no descuadrar el stock.";

/** Pregunta a ms-ventas, uno por uno, si cada Despachado puede volver a Preparado (sin cambiar nada). */
export async function previewReturnToPrepared(
  sales: ReturnToPreparedSale[],
  http: Pick<ReturnToPreparedHttp, "get">,
  ventasApi: string,
): Promise<Record<string, ReturnToPreparedPreview>> {
  const base = ventasApi.replace(/\/+$/, "");
  const out: Record<string, ReturnToPreparedPreview> = {};
  for (const sale of sales) {
    try {
      const body = (await http.get(`${base}/order-header/${sale.id}/return-to-prepared-preview`)).data as
        | (Partial<ReturnToPreparedPreview> & { data?: Partial<ReturnToPreparedPreview> })
        | null;
      const data = body?.data && typeof body.data === "object" && "allowed" in body.data ? body.data : body;
      const allowed = data?.allowed === true;
      out[sale.id] = {
        allowed,
        reason: allowed ? null : (typeof data?.reason === "string" && data.reason) || "No se puede devolver a Preparado.",
        warning: allowed && typeof data?.warning === "string" && data.warning ? data.warning : null,
      };
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      const reason = serverReason(error, "No se pudo revisar si este pedido puede volver a Preparado.");
      // «Cannot GET …» (404 de la ruta) = ms-ventas todavía sin esta función: se mantiene la regla de antes.
      out[sale.id] = { allowed: false, reason: status === 404 && /^Cannot GET/i.test(reason) ? DISPATCHED_OLD_SERVER : reason, warning: null };
    }
  }
  return out;
}

export interface ReturnToPreparedResult {
  id: string;
  orderNumber: string;
  ok: boolean;
  /** Motivo en lenguaje simple cuando no se pudo; vacío si salió bien. */
  reason: string;
}

/** Cliente HTTP mínimo (axios con sesión en la app; un doble en los tests). */
export interface ReturnToPreparedHttp {
  get: (url: string) => Promise<{ data: unknown }>;
  patch: (url: string, body: unknown) => Promise<unknown>;
}

const PREFIX = /^No se pudo quitar de la guía:[^.]*\.\s*/;

/** Texto del error del servidor sin el prefijo técnico de ms-courier («No se pudo quitar de la guía: ORD-1.»). */
export function serverReason(error: unknown, fallback: string): string {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } })?.response;
  const raw = response?.data?.message;
  const text = Array.isArray(raw) ? raw.join(" ") : typeof raw === "string" ? raw : "";
  const clean = text.replace(PREFIX, "").trim();
  if (clean) return clean;
  if (!response) return "No hubo respuesta del servidor. Revisa tu conexión y vuelve a intentar.";
  return fallback;
}

function guideIdOf(data: unknown): string | null {
  const body = data as { id?: unknown; data?: { id?: unknown } } | null;
  const id = body?.data?.id ?? body?.id;
  return typeof id === "string" && id ? id : null;
}

/**
 * Libera los pedidos UNO POR UNO y en orden: así cada resultado es de un solo pedido y dos pedidos de la misma guía
 * no se pisan al guardar la guía en ms-courier. Un fallo no corta el resto.
 */
export async function releaseSalesToPrepared(
  sales: ReturnToPreparedSale[],
  http: ReturnToPreparedHttp,
  courierApi: string,
): Promise<ReturnToPreparedResult[]> {
  const base = courierApi.replace(/\/+$/, "");
  const results: ReturnToPreparedResult[] = [];
  for (const sale of sales) {
    const result: ReturnToPreparedResult = { id: sale.id, orderNumber: sale.orderNumber, ok: false, reason: "" };
    let guideId: string | null = null;
    try {
      guideId = guideIdOf((await http.get(`${base}/shipping-guides/order/${sale.id}`)).data);
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      result.reason =
        status === 404
          ? "No encontramos la guía de este pedido en Envíos."
          : serverReason(error, "No se pudo leer la guía del pedido.");
      results.push(result);
      continue;
    }
    if (!guideId) {
      result.reason = "No encontramos la guía de este pedido en Envíos.";
      results.push(result);
      continue;
    }
    try {
      await http.patch(`${base}/shipping-guides/${guideId}/orders/remove`, { orderIds: [sale.id] });
      result.ok = true;
    } catch (error) {
      result.reason = serverReason(error, "No se pudo quitar de la guía.");
    }
    results.push(result);
  }
  return results;
}
