import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type { LabelOrder, LabelTemplateInput, LabelTemplatesResponse } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";

// FEAT-40 F2 — lecturas de etiquetas: plantillas de ms-courier y datos de los pedidos de ms-ventas
// (contratos.md §6.1 y §6.4). La empresa sale de la sesión; las bases se calculan al llamar.

/** ms-ventas acepta hasta 200 ids, pero con 200 la URL no entra en los 4096 bytes de Netty detrás del gateway (contratos §6.4). */
const PAYLOAD_BATCH_SIZE = 80;

const courierBase = () => (process.env.NEXT_PUBLIC_API_COURIER || GATEWAY.courier).replace(/\/$/, "");
const ventasBase = () => (process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas).replace(/\/$/, "");

/** Algunos de los pedidos solicitados no existen o son de otra empresa (404 de `/labels/payload`). */
export class LabelPayloadError extends Error {
  readonly missingOrderIds: string[];

  constructor(message: string, missingOrderIds: string[]) {
    super(message);
    this.name = "LabelPayloadError";
    this.missingOrderIds = missingOrderIds;
  }
}

function templatesUrl(): string {
  const companyId = tokenStore.companyId();
  if (!companyId) throw new Error("No hay una empresa en la sesión");
  return `${courierBase()}/label-templates/company/${encodeURIComponent(companyId)}`;
}

export async function fetchLabelTemplates(): Promise<LabelTemplatesResponse> {
  const { data } = await axiosAuth.get<LabelTemplatesResponse>(templatesUrl());
  return data;
}

export async function fetchLabelDefaults(): Promise<{ picking: LabelTemplateInput; despacho: LabelTemplateInput }> {
  const { data } = await axiosAuth.get<{ picking: LabelTemplateInput; despacho: LabelTemplateInput }>(`${templatesUrl()}/defaults`);
  return data;
}

/** 404 de ms-ventas con la lista de pedidos que faltan; cualquier otro error devuelve null y se propaga tal cual. */
function missingFrom404(error: unknown): { message: string; missingOrderIds: string[] } | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return null;
  const body = error.response.data as { message?: unknown; missingOrderIds?: unknown } | null | undefined;
  if (!body || !Array.isArray(body.missingOrderIds)) return null;
  const missingOrderIds = body.missingOrderIds.filter((id): id is string => typeof id === "string");
  const message = typeof body.message === "string" && body.message ? body.message : "No se encontraron algunos pedidos";
  return { message, missingOrderIds };
}

/**
 * Datos de los pedidos para imprimir. Pide de a 80 ids, uno tras otro, sin repetidos, y devuelve los pedidos en el
 * orden pedido. Si alguna tanda da 404 con pedidos que faltan, sigue con las demás y lanza UN `LabelPayloadError` al
 * final con todos los que faltan (en el orden pedido); cualquier otro error corta de inmediato y se propaga tal cual.
 * Un 404 cuya lista de faltantes llega vacía (o queda vacía al filtrar) cuenta TODA esa tanda como faltante: si no,
 * esos pedidos se perderían sin aviso.
 */
export async function fetchLabelPayload(orderIds: string[]): Promise<LabelOrder[]> {
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return [];
  const position = new Map(ids.map((id, index) => [id, index]));
  const rank = (id: string) => position.get(id) ?? Number.MAX_SAFE_INTEGER;

  const orders: LabelOrder[] = [];
  const missing = new Set<string>();
  let message: string | null = null;
  for (let from = 0; from < ids.length; from += PAYLOAD_BATCH_SIZE) {
    const batch = ids.slice(from, from + PAYLOAD_BATCH_SIZE);
    try {
      const { data } = await axiosAuth.get<{ orders: LabelOrder[] }>(
        `${ventasBase()}/labels/payload?orderIds=${batch.map(encodeURIComponent).join(",")}`,
      );
      orders.push(...(data?.orders ?? []));
    } catch (error) {
      const notFound = missingFrom404(error);
      if (!notFound) throw error;
      message ??= notFound.message;
      (notFound.missingOrderIds.length > 0 ? notFound.missingOrderIds : batch).forEach((id) => missing.add(id));
    }
  }
  if (missing.size > 0) throw new LabelPayloadError(message ?? "No se encontraron algunos pedidos", [...missing].sort((a, b) => rank(a) - rank(b)));
  return orders.sort((a, b) => rank(a.id) - rank(b.id));
}
