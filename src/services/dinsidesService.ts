import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";

/**
 * Dinsides se llama solo desde ms-integrations: su API rechaza llamadas del navegador (403 ORIGEN_NO_PERMITIDO) y
 * los tokens de la tienda nunca salen del servidor. Aquí solo se habla con Powip.
 */
const API_INTEGRATIONS = (
  process.env.NEXT_PUBLIC_API_INTEGRATIONS || "http://localhost:3004"
).replace(/\/$/, "");

const BASE = `${API_INTEGRATIONS}/dinsides`;

// ─── TIPOS ──────────────────────────────────────────────

export type DinsidesConnectionStatus = "activa" | "desconectada" | "reconectar";

export interface DinsidesBrand {
  alias: string;
  nombre: string | null;
  puede_escribir: boolean;
}

export interface DinsidesConnection {
  connected: boolean;
  status: DinsidesConnectionStatus | string;
  statusReason: string | null;
  /** `test` (envíos de prueba TEST-…) o `live`. */
  mode: string | null;
  clientName: string | null;
  brands: DinsidesBrand[];
  selectedBrand: string | null;
  connectedAt: string | null;
  lastUsedAt: string | null;
}

export interface DinsidesOption {
  value: string;
  label: string;
}

export interface DinsidesPickupAddress {
  alias: string;
  name: string;
  detail: string | null;
  isDefault: boolean;
  hasCoverage: boolean;
}

export interface DinsidesAccountBrand {
  alias: string;
  name: string;
  canWrite: boolean;
  pickupAddresses: DinsidesPickupAddress[];
  shifts: DinsidesOption[];
}

export interface DinsidesAccount {
  mode: string | null;
  clientName: string | null;
  brands: DinsidesAccountBrand[];
  /** Solo los servicios que Powip registra (entrega, cambio, recojo, agencia, entrega con cargo). */
  services: DinsidesOption[];
  sizes: DinsidesOption[];
  paymentMethods: DinsidesOption[];
  /** `agencia` (Shalom) aparece solo si la cuenta de Dinsides puede usarlo. */
  hasAgency: boolean;
}

export interface DinsidesDistrict {
  name: string;
  hasCoverage: boolean;
}

export interface DinsidesAgency {
  number: number;
  name: string;
  department: string | null;
  province: string | null;
  address: string | null;
  schedule: string | null;
}

export type DinsidesService = "entrega" | "cambio" | "recojo" | "agencia" | "entrega_con_cargo";
export type DinsidesSize = "a4" | "estandar";
export type DinsidesPaymentMethod =
  | "pos"
  | "yape_plin"
  | "efectivo"
  | "transferencia"
  | "no_cobrar";
export type DinsidesDocumentType = "dni" | "ce" | "ruc";

export interface DinsidesQuoteInput {
  marca?: string;
  servicio: DinsidesService;
  tamano: DinsidesSize;
  direccion?: { distrito: string; linea?: string };
  metodoCobro?: DinsidesPaymentMethod;
  fechaEnvio?: string;
}

export interface DinsidesShipmentInput {
  orderId?: string;
  marca?: string;
  referenciaExterna?: string;
  nombre: string;
  telefono: string;
  documento?: string;
  servicio: DinsidesService;
  tamano: DinsidesSize;
  direccion?: { distrito: string; linea?: string };
  agencia?: {
    agenciaDestino: number;
    tipoDocumento: DinsidesDocumentType;
    nombres: string;
    apellidoPaterno?: string;
    apellidoMaterno?: string;
    /** Clave con la que el comprador recoge en Shalom. Powip no la guarda. */
    claveRecojo: string;
    contenido?: "docs" | "ropa" | "art" | "electro";
    pagaFlete?: "comprador" | "tienda";
    direccionFinal?: string;
  };
  contenido: string;
  metodoCobro: DinsidesPaymentMethod;
  montoCobro: number;
  /** Quién paga el envío de la venta y cuánto (ya sumado en `montoCobro`). */
  pagaEnvio?: "comprador" | "tienda";
  cobroEnvio?: number;
  /** Por qué se cobra algo distinto de lo que falta pagar. Solo queda en Powip. */
  motivoCobro?: string;
  fechaEnvio: string;
  observaciones?: string;
  recojoDireccion?: string;
  recojoTurno?: "manana" | "tarde";
  /** Registrar aunque Dinsides vea otro envío igual (`ENVIO_DUPLICADO`). Solo si la persona lo confirmó. */
  permitirDuplicado?: boolean;
}

export interface DinsidesShipmentData {
  codigo?: string;
  marca?: string;
  referencia_externa?: string | null;
  estado?: string;
  fecha_envio?: string | null;
  turno?: string | null;
  servicio?: string | null;
  destinatario?: { nombre?: string; telefono?: string } | null;
  direccion?: { linea?: string | null; distrito?: string | null } | null;
  precio?: { monto?: number | string | null; moneda?: string } | null;
  agencia?: {
    paga_flete?: string | null;
    agencia_destino?: {
      numero?: number;
      nombre?: string;
      departamento?: string;
      provincia?: string;
    } | null;
    guia?: {
      estado?: string;
      numero?: string | null;
      serie?: string | null;
      tiene_ticket?: boolean;
    } | null;
  } | null;
  linea_de_tiempo?: unknown;
  /** Avisos sobre un envío aceptado: cambió la fecha, flete por confirmar… */
  avisos?: unknown;
  /** Modo de prueba: Dinsides no da el detalle y Powip muestra su copia. */
  copiaLocal?: boolean;
  valido?: boolean;
  [key: string]: unknown;
}

export interface DinsidesCreateResult {
  dryRun: boolean;
  replayed: boolean;
  shipment: DinsidesShipmentData;
  salesSync?: "ok" | "pendiente" | "otro_numero" | "sin_cambios";
}

export interface DinsidesShipmentRow {
  trackingCode: string;
  brand: string | null;
  externalReference: string | null;
  orderId: string | null;
  status: string;
  statusAt: string | null;
  serviceType: string | null;
  size: string | null;
  shippingDate: string | null;
  shift: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientDistrict: string | null;
  paymentMethod: string | null;
  collectAmount: number | string | null;
  shippingCost: number | string | null;
  /** `registro`: precio que Dinsides dio al registrar. `cotizado`: cotizado al «Traer de Dinsides» (su detalle no trae precio). */
  shippingCostSource?: "registro" | "cotizado" | null;
  agencyNumber: number | null;
  cancelReason: string | null;
  /** La venta se anuló en Powip y el envío sigue vigente: la tienda decide si lo anula. */
  saleVoided?: boolean;
  mode: string | null;
  source: string | null;
  createdAt: string | null;
}

export interface DinsidesShipmentList {
  items: DinsidesShipmentRow[];
  total: number;
  page: number;
  perPage: number;
}

export interface DinsidesTimelineStep {
  status: string;
  label: string;
  at: string | null;
}

/** Qué pasa si se anula ahora (lo decide Dinsides según el estado del envío). */
export interface DinsidesCancellation {
  trackingCode: string;
  cancellable: boolean;
  /** `true` si Dinsides cobra por anular. */
  charged: boolean;
  requiresNote: boolean;
  minNoteLength: number;
  /** Por qué no se puede anular, si no se puede. */
  reason: string | null;
}

// ─── NOMBRES ────────────────────────────────────────────

export const DINSIDES_STATUS_LABELS: Record<string, string> = {
  registrado: "Registrado",
  en_preparacion: "En preparación",
  en_ruta: "En ruta",
  entregado: "Entregado",
  recogido: "Recogido en agencia",
  rechazado: "Rechazado",
  anulado: "Anulado",
};

export const DINSIDES_SERVICE_LABELS: Record<string, string> = {
  entrega: "Entrega",
  cambio: "Cambio",
  recojo: "Recojo",
  agencia: "Agencia (Shalom)",
  entrega_con_cargo: "Entrega con cargo",
};

export const DINSIDES_PAYMENT_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  yape_plin: "Yape o Plin",
  pos: "Tarjeta (POS)",
  transferencia: "Transferencia",
  no_cobrar: "No cobrar",
};

/** Se puede anular mientras Dinsides no lo recoge. */
export const DINSIDES_CANCELLABLE = new Set(["registrado", "en_preparacion"]);

// ─── NORMALIZADORES ─────────────────────────────────────

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string | null =>
  value === null || value === undefined || value === "" ? null : String(value);
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const options = (value: unknown, labels: Record<string, string> = {}): DinsidesOption[] =>
  list(value)
    .map((entry) => {
      const code = text(entry.codigo);
      return code ? { value: code, label: text(entry.nombre) ?? labels[code] ?? code } : null;
    })
    .filter((option): option is DinsidesOption => option !== null);

export function normalizeDinsidesAccount(raw: unknown): DinsidesAccount {
  const data = isRecord(raw) ? raw : {};
  const services = options(data.servicios, DINSIDES_SERVICE_LABELS);
  return {
    mode: text(data.modo),
    clientName: text(isRecord(data.cliente) ? data.cliente.nombre : null),
    brands: list(data.marcas)
      .map((brand) => {
        const alias = text(brand.alias);
        if (!alias) return null;
        return {
          alias,
          name: text(brand.nombre) ?? alias,
          canWrite: brand.puede_escribir === true,
          pickupAddresses: list(brand.direcciones_recojo)
            .map((address) => {
              const addressAlias = text(address.alias);
              if (!addressAlias) return null;
              return {
                alias: addressAlias,
                name: text(address.nombre) ?? addressAlias,
                detail:
                  [text(address.linea), text(address.distrito)].filter(Boolean).join(", ") || null,
                isDefault: address.predeterminada === true,
                hasCoverage: address.tiene_cobertura !== false,
              };
            })
            .filter((address): address is DinsidesPickupAddress => address !== null),
          shifts: options(brand.turnos),
        };
      })
      .filter((brand): brand is DinsidesAccountBrand => brand !== null),
    services,
    sizes: options(data.tamanos),
    paymentMethods: options(data.metodos_pago, DINSIDES_PAYMENT_LABELS),
    hasAgency: services.some((service) => service.value === "agencia"),
  };
}

export function normalizeDinsidesTimeline(raw: unknown): DinsidesTimelineStep[] {
  return list(raw).map((step) => {
    const status = (text(step.estado) ?? "").toLowerCase();
    return {
      status,
      label: DINSIDES_STATUS_LABELS[status] ?? text(step.estado) ?? "Movimiento",
      at: text(step.fecha),
    };
  });
}

export function dinsidesPrice(
  data: { precio?: { monto?: unknown } | null } | null | undefined,
): number | null {
  const value = Number(data?.precio?.monto);
  return data?.precio?.monto === null ||
    data?.precio?.monto === undefined ||
    !Number.isFinite(value)
    ? null
    : value;
}

// ─── ERRORES ────────────────────────────────────────────

export interface DinsidesUiError {
  code: string | null;
  message: string;
  /** Errores por campo, con el nombre de Dinsides (p. ej. `destinatario.telefono`). */
  fields: Record<string, string[]>;
  retryAfterSeconds: number | null;
  existingTrackingCode: string | null;
}

/** Nombres internos que Dinsides a veces pone dentro del mensaje → palabras simples. */
const FIELD_WORDS: [RegExp, string][] = [
  [/\brecojo\.(direccion|turno)\b/gi, "la dirección o el turno de recojo"],
  [/\bdireccion\.linea\b/gi, "la dirección"],
  [/\bdireccion\.distrito\b/gi, "el distrito"],
  [/\bdestinatario\.nombre\b/gi, "el nombre"],
  [/\bdestinatario\.telefono\b/gi, "el celular"],
  [/\bdestinatario\.documento\b/gi, "el documento"],
  [/\bcobro\.(monto|metodo)\b/gi, "el cobro"],
  [/\bfecha_envio\b/gi, "la fecha de envío"],
  [/\breferencia_externa\b/gi, "el número de pedido"],
  [/\bagencia\.shalom\.clave_recojo\b/gi, "la clave de recojo"],
  [/\bagencia\.(shalom\.)?agencia_destino\b/gi, "la agencia de destino"],
];

export const plainDinsidesMessage = (message: string): string =>
  FIELD_WORDS.reduce((text, [pattern, words]) => text.replace(pattern, words), message);

/** Convierte cualquier fallo en un mensaje simple. Los códigos `reconnect_required` piden volver a conectar. */
export function toDinsidesUiError(error: unknown, fallback: string): DinsidesUiError {
  const empty: DinsidesUiError = {
    code: null,
    message: fallback,
    fields: {},
    retryAfterSeconds: null,
    existingTrackingCode: null,
  };
  if (!axios.isAxiosError(error)) return empty;
  if (!error.response)
    return {
      ...empty,
      message: "No pudimos conectar con Powip. Revisa tu internet y vuelve a intentar.",
    };
  const body: Json = isRecord(error.response.data) ? error.response.data : {};
  const rawMessage = body.message;
  const message = Array.isArray(rawMessage)
    ? rawMessage.map(String).join(" ")
    : typeof rawMessage === "string" && rawMessage.trim()
      ? rawMessage
      : fallback;
  const fields: Record<string, string[]> = {};
  for (const field of list(body.fields)) {
    const name = text(field.campo);
    const fieldMessage = text(field.mensaje);
    if (name && fieldMessage)
      fields[name] = [...(fields[name] ?? []), plainDinsidesMessage(fieldMessage)];
  }
  const retry = Number(
    body.retryAfterSeconds ?? (error.response.headers as Json | undefined)?.["retry-after"],
  );
  return {
    code: text(body.code),
    message: plainDinsidesMessage(message),
    fields,
    retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null,
    existingTrackingCode: text(body.existingTrackingCode),
  };
}

// ─── LLAMADAS ───────────────────────────────────────────

export async function getDinsidesConnection(): Promise<DinsidesConnection> {
  return (await axiosAuth.get<DinsidesConnection>(`${BASE}/connection`)).data;
}

export async function refreshDinsidesConnection(): Promise<DinsidesConnection> {
  return (await axiosAuth.post<DinsidesConnection>(`${BASE}/connection/refresh`)).data;
}

/** Dirección de Dinsides donde la tienda inicia sesión y da el permiso (OAuth con PKCE armado en el servidor). */
export async function startDinsidesConnect(): Promise<{ authorizeUrl: string; expiresAt: string }> {
  return (
    await axiosAuth.post<{ authorizeUrl: string; expiresAt: string }>(`${BASE}/connect/start`)
  ).data;
}

export async function disconnectDinsides(): Promise<DinsidesConnection> {
  return (await axiosAuth.post<DinsidesConnection>(`${BASE}/disconnect`)).data;
}

export async function selectDinsidesBrand(marca: string): Promise<DinsidesConnection> {
  return (await axiosAuth.post<DinsidesConnection>(`${BASE}/brand`, { marca })).data;
}

export async function getDinsidesAccount(): Promise<DinsidesAccount> {
  return normalizeDinsidesAccount((await axiosAuth.get<unknown>(`${BASE}/account`)).data);
}

export async function getDinsidesDistricts(): Promise<DinsidesDistrict[]> {
  return list((await axiosAuth.get<unknown>(`${BASE}/catalog/districts`)).data)
    .map((row) => {
      const name = text(row.distrito);
      return name ? { name, hasCoverage: row.tiene_cobertura !== false } : null;
    })
    .filter((row): row is DinsidesDistrict => row !== null)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function getDinsidesAgencies(departamento?: string): Promise<DinsidesAgency[]> {
  const params = departamento ? { departamento } : undefined;
  return list((await axiosAuth.get<unknown>(`${BASE}/catalog/agencies`, { params })).data)
    .map((row) => {
      const number = Number(row.numero);
      const name = text(row.nombre);
      if (!Number.isInteger(number) || !name) return null;
      return {
        number,
        name,
        department: text(row.departamento),
        province: text(row.provincia),
        address: text(row.direccion),
        schedule: text(row.horario),
      };
    })
    .filter((row): row is DinsidesAgency => row !== null);
}

export async function quoteDinsides(input: DinsidesQuoteInput): Promise<number | null> {
  return dinsidesPrice((await axiosAuth.post<DinsidesShipmentData>(`${BASE}/quote`, input)).data);
}

/** Revisa el envío en Dinsides sin crearlo (`/envios/validar`). */
export async function validateDinsidesShipment(
  input: DinsidesShipmentInput,
): Promise<DinsidesCreateResult> {
  return (
    await axiosAuth.post<DinsidesCreateResult>(`${BASE}/shipments`, { ...input, dryRun: true })
  ).data;
}

/** Registra el envío. La misma `idempotencyKey` nunca crea dos envíos. */
export async function createDinsidesShipment(
  input: DinsidesShipmentInput,
  idempotencyKey: string,
): Promise<DinsidesCreateResult> {
  return (
    await axiosAuth.post<DinsidesCreateResult>(`${BASE}/shipments`, input, {
      headers: { "Idempotency-Key": idempotencyKey },
    })
  ).data;
}

export async function listDinsidesShipments(params: {
  search?: string;
  status?: string;
  page?: number;
  perPage?: number;
  orderIds?: string[];
}): Promise<DinsidesShipmentList> {
  const { orderIds, ...rest } = params;
  const query = orderIds?.length ? { ...rest, orderIds: orderIds.join(",") } : rest;
  return (await axiosAuth.get<DinsidesShipmentList>(`${BASE}/shipments`, { params: query })).data;
}

export type DinsidesPullOutcome =
  | "enlazado"
  | "actualizado"
  | "sin_envio"
  | "ambiguo"
  | "ya_enlazado"
  | "otro_numero"
  | "venta_no_disponible";

export interface DinsidesPullItem {
  orderId: string;
  outcome: DinsidesPullOutcome;
  trackingCode?: string;
  status?: string;
  shippingCost?: number | null;
  costSource?: "registro" | "cotizado" | null;
}

/** «Traer de Dinsides»: enlaza a cada venta su envío de Dinsides (también los del portal) y trae estado y costo. */
/**
 * «Traer de Dinsides». `contextOrderIds`: otras ventas de la guía con el mismo celular que no se traen; Dinsides las usa
 * para no enlazar un envío del portal a la venta equivocada. Solo se manda si hay alguna.
 */
export async function pullDinsidesShipments(
  orderIds: string[],
  contextOrderIds: string[] = [],
): Promise<DinsidesPullItem[]> {
  const body = contextOrderIds.length > 0 ? { orderIds, contextOrderIds } : { orderIds };
  return (await axiosAuth.post<{ results: DinsidesPullItem[] }>(`${BASE}/shipments/pull`, body)).data
    .results;
}

export async function getDinsidesShipment(trackingCode: string): Promise<DinsidesShipmentData> {
  return (
    await axiosAuth.get<DinsidesShipmentData>(
      `${BASE}/shipments/${encodeURIComponent(trackingCode)}`,
    )
  ).data;
}

export type DinsidesLabelKind = "label" | "agency-label" | "agency-ticket";

export type DinsidesLabelFormat = "a4_6" | "a4_9" | "ticket";

/** Máximo de etiquetas por PDF en Dinsides. */
export const DINSIDES_LABELS_MAX = 50;

/** Texto de un Blob. `Blob.text()` no existe en navegadores viejos: se usa FileReader en ese caso. */
function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/** Pide un PDF. Con `responseType: blob` el error también llega como Blob: se lee como JSON para mostrar el mensaje. */
async function fetchPdf(request: () => Promise<{ data: Blob }>): Promise<Blob> {
  try {
    return (await request()).data;
  } catch (error) {
    const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
    if (axios.isAxiosError(error) && error.response && data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await readBlobText(data));
      } catch {
        error.response.data = {};
      }
    }
    throw error;
  }
}

/** Etiqueta en PDF. Pasa por Powip: el token de la tienda nunca llega al navegador. */
export function getDinsidesLabel(
  trackingCode: string,
  kind: DinsidesLabelKind = "label",
  formato?: DinsidesLabelFormat,
): Promise<Blob> {
  return fetchPdf(() =>
    axiosAuth.get<Blob>(`${BASE}/shipments/${encodeURIComponent(trackingCode)}/${kind}`, {
      params: kind === "label" && formato ? { formato } : undefined,
      responseType: "blob",
    }),
  );
}

/** Etiquetas de hasta 50 envíos en un PDF, acomodadas en la hoja. Todo o nada: si una no se puede, no sale ninguna. */
export function getDinsidesLabels(
  codigos: string[],
  formato?: DinsidesLabelFormat,
): Promise<Blob> {
  return fetchPdf(() =>
    axiosAuth.post<Blob>(
      `${BASE}/labels`,
      { codigos, ...(formato ? { formato } : {}) },
      { responseType: "blob" },
    ),
  );
}

/** Antes de anular: si se puede y si tiene costo. No anula nada. */
export async function getDinsidesCancellation(trackingCode: string): Promise<DinsidesCancellation> {
  return (
    await axiosAuth.get<DinsidesCancellation>(
      `${BASE}/shipments/${encodeURIComponent(trackingCode)}/cancellation`,
    )
  ).data;
}

/** Anula el envío. La nota se manda solo si anular tiene costo: mandarla es aceptar el cobro. */
export async function cancelDinsidesShipment(
  trackingCode: string,
  nota?: string,
): Promise<DinsidesShipmentData> {
  return (
    await axiosAuth.post<DinsidesShipmentData>(
      `${BASE}/shipments/${encodeURIComponent(trackingCode)}/cancel`,
      nota?.trim() ? { nota: nota.trim() } : {},
    )
  ).data;
}
