import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type {
  LabelOrder,
  LabelPaperSize,
  LabelTemplate,
  LabelTemplateInput,
  LabelTemplatesResponse,
  LabelTipo,
} from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { deleteStoreLogo, uploadStoreLogo } from "./storeLogoService";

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

/** `/label-templates/company/:companyId` (contratos §6.1); sin empresa no se llama a la API. */
function templatesUrlFor(companyId: string | null | undefined): string {
  if (!companyId) throw new Error("No hay una empresa en la sesión");
  return `${courierBase()}/label-templates/company/${encodeURIComponent(companyId)}`;
}

/** `/label-paper-sizes/company/:companyId` (contratos §6.1, «…sizes»). */
function sizesUrlFor(companyId: string | null | undefined): string {
  if (!companyId) throw new Error("No hay una empresa en la sesión");
  return `${courierBase()}/label-paper-sizes/company/${encodeURIComponent(companyId)}`;
}

const templatesUrl = () => templatesUrlFor(tokenStore.companyId());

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

// FEAT-40 F3 — escrituras del editor (contratos.md §6.1–§6.4). Reciben la empresa de la sesión que arma el editor
// (`createLabelEditorApi`), nunca un valor del usuario. Escribir exige ADMINISTRADOR o dueño: el 403 del backend («Solo
// un administrador puede editar las etiquetas») y los demás rechazos se propagan SIN tocar, con su estado HTTP, para que
// quien guarda los muestre o los interprete (p. ej. 413/422 de una imagen).

export type LabelPaperSizeInput = Omit<LabelPaperSize, "id">;

const hasStatus = (error: unknown, status: number) => axios.isAxiosError(error) && error.response?.status === status;

/** Guarda la plantilla General del tipo (`courierId` null) o la variante de un courier (solo despacho). */
export async function saveLabelTemplate(
  companyId: string,
  tipo: LabelTipo,
  courierId: string | null,
  input: LabelTemplateInput,
): Promise<LabelTemplate> {
  const base = templatesUrlFor(companyId);
  const url = courierId === null ? `${base}/${tipo}/general` : `${base}/despacho/${encodeURIComponent(courierId)}`;
  const { data } = await axiosAuth.put<LabelTemplate>(url, input);
  return data;
}

/** Quita la variante de un courier. Un 404 es que ya no existía (la meta ya se cumplió): resuelve igual. */
export async function deleteLabelVariant(companyId: string, courierId: string): Promise<void> {
  const url = `${templatesUrlFor(companyId)}/despacho/${encodeURIComponent(courierId)}`;
  try {
    await axiosAuth.delete(url);
  } catch (error) {
    if (!hasStatus(error, 404)) throw error;
  }
}

export async function createLabelPaperSize(companyId: string, input: LabelPaperSizeInput): Promise<LabelPaperSize> {
  const { data } = await axiosAuth.post<LabelPaperSize>(sizesUrlFor(companyId), input);
  return data;
}

/** Un 404 aquí sigue siendo error (la medida que se quería editar ya no está): se ve el mensaje del servidor. */
export async function updateLabelPaperSize(companyId: string, id: string, input: LabelPaperSizeInput): Promise<LabelPaperSize> {
  const { data } = await axiosAuth.put<LabelPaperSize>(`${sizesUrlFor(companyId)}/${encodeURIComponent(id)}`, input);
  return data;
}

/**
 * Borra una medida; `reassigned` = plantillas que pasaron a `10x15` en la misma transacción. Un 404 («Medida no
 * encontrada») es que ya no existe: resuelve con 0 reasignadas, como si la hubiera borrado esta llamada.
 */
export async function deleteLabelPaperSize(companyId: string, id: string): Promise<{ reassigned: number }> {
  const url = `${sizesUrlFor(companyId)}/${encodeURIComponent(id)}`;
  try {
    const { data } = await axiosAuth.delete<{ reassigned: number }>(url);
    return data;
  } catch (error) {
    if (hasStatus(error, 404)) return { reassigned: 0 };
    throw error;
  }
}

/**
 * Sube la imagen de un campo propio (multipart `file`, PNG o JPG, hasta 1 000 000 bytes: más grande da 413 de multer en
 * inglés). Lleva nombre `imagen.png` / `imagen.jpg` según el tipo.
 */
export async function uploadLabelAsset(companyId: string, file: Blob): Promise<{ url: string }> {
  const url = `${templatesUrlFor(companyId)}/assets`;
  const form = new FormData();
  form.append("file", file, file.type === "image/png" ? "imagen.png" : "imagen.jpg");
  const { data } = await axiosAuth.post<{ url?: string | null }>(url, form);
  if (typeof data?.url !== "string" || !data.url) throw new Error("El servidor no devolvió la URL de la imagen");
  return { url: data.url };
}

/** Ids (hasta 5) de los pedidos más recientes no anulados de la empresa de la sesión, para la vista previa del editor. */
export async function fetchLabelSampleOrderIds(): Promise<string[]> {
  const { data } = await axiosAuth.get<{ orderIds?: unknown }>(`${ventasBase()}/labels/sample-orders`);
  return Array.isArray(data?.orderIds) ? data.orderIds.filter((id): id is string => typeof id === "string") : [];
}

/** Todo lo que el editor escribe, con la empresa de la sesión ya atada. Las tiendas van a ms-company, el resto a ms-courier. */
export interface LabelEditorApi {
  createPaperSize(input: LabelPaperSizeInput): Promise<LabelPaperSize>;
  updatePaperSize(id: string, input: LabelPaperSizeInput): Promise<LabelPaperSize>;
  deletePaperSize(id: string): Promise<{ reassigned: number }>;
  uploadAsset(file: Blob): Promise<{ url: string }>;
  uploadStoreLogo(storeId: string, file: Blob): Promise<{ logo_url: string }>;
  deleteStoreLogo(storeId: string): Promise<void>;
  saveTemplate(tipo: LabelTipo, courierId: string | null, input: LabelTemplateInput): Promise<LabelTemplate>;
  deleteVariant(courierId: string): Promise<void>;
}

export function createLabelEditorApi(companyId: string): LabelEditorApi {
  if (!companyId) throw new Error("No hay una empresa en la sesión");
  return {
    createPaperSize: (input) => createLabelPaperSize(companyId, input),
    updatePaperSize: (id, input) => updateLabelPaperSize(companyId, id, input),
    deletePaperSize: (id) => deleteLabelPaperSize(companyId, id),
    uploadAsset: (file) => uploadLabelAsset(companyId, file),
    uploadStoreLogo,
    deleteStoreLogo,
    saveTemplate: (tipo, courierId, input) => saveLabelTemplate(companyId, tipo, courierId, input),
    deleteVariant: (courierId) => deleteLabelVariant(companyId, courierId),
  };
}
