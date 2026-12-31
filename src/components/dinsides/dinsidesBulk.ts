// Registro masivo de Dinsides: la dirección es obligatoria (mínimo 10 letras o números); si la venta no la tiene, se completa con el distrito.
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import {
  type DinsidesDistrict,
  type DinsidesService,
  type DinsidesShipmentInput,
  type DinsidesSize,
  type DinsidesUiError,
  toDinsidesUiError,
} from "@/services/dinsidesService";
import { chargeInput, chargeProblem, type DinsidesCharge, editCharge, initialCharge, PAYER_MESSAGE } from "./dinsidesCharge";
import { buildDinsidesDraft, dinsidesPhone, isGenericLima, matchDinsidesDistrict } from "./dinsidesGuide";
import {
  agencyChargeMessage,
  agencyDocumentMessage,
  isAgencyDistrict,
  isSunday,
  SUNDAY_MESSAGE,
} from "./dinsidesRules";

/**
 * Registro masivo en Dinsides: lógica sin pantalla. Cada pedido de la guía es una fila editable; se revisa (sin crear)
 * y se registra por tandas chicas para no saturar la API de Dinsides.
 */

/** Datos que valen para todos los pedidos de la guía. */
export interface BulkShared {
  servicio: DinsidesService;
  tamano: DinsidesSize;
  fechaEnvio: string;
  recojoDireccion: string;
  recojoTurno: "" | "manana" | "tarde";
}

/** Datos de un pedido, editables en la tabla. */
export interface BulkRow extends DinsidesCharge {
  orderId: string;
  orderNumber: string;
  /** Distrito tal como está en la venta (para explicar por qué no calzó con Dinsides). */
  ventaDistrito: string;
  nombre: string;
  telefono: string;
  distrito: string;
  linea: string;
  /** Dirección tal como está en la venta (sin espacios de más). */
  ventaLinea: string;
  /** Provincia de la venta: decide «Lima» o «Callao» en la dirección automática. */
  ventaProvincia: string;
  /** `true` si la dirección la armó Powip con el distrito porque la venta no tenía una. */
  autoAddress: boolean;
  /** DNI de la venta. Solo se manda si el destino es una agencia, que es donde Dinsides lo exige. */
  documento?: string;
  /** Qué lleva el paquete: sale de los productos de la venta y se puede corregir. */
  contenido: string;
  /** FEAT-44: este pedido es un cambio o un recojo; manda sobre el servicio de arriba. */
  servicio?: "cambio" | "recojo";
  observaciones?: string;
  /** La persona confirmó que no es el mismo envío que Dinsides ve repetido. */
  permitirDuplicado?: boolean;
}

/** Datos de arriba, iguales para todos los pedidos. */
export type BulkSharedField = "fecha" | "servicio" | "tamano" | "recojo" | "turno";
export type BulkField =
  | "nombre"
  | "telefono"
  | "documento"
  | "distrito"
  | "linea"
  | "paga"
  | "monto"
  | "contenido"
  | BulkSharedField;

const SHARED_FIELDS: readonly string[] = [
  "fecha",
  "servicio",
  "tamano",
  "recojo",
  "turno",
] satisfies BulkSharedField[];

export type BulkRowState = "listo" | "error" | "fallo" | "registrado";

/** Resultado de revisar o registrar un pedido. Sin resultado = «sin revisar». */
export interface BulkResult {
  state: BulkRowState;
  /** Qué pasó, en español simple. */
  message?: string;
  /** Campo de la tabla al que corresponde el error (para marcarlo en rojo). */
  fields?: Partial<Record<BulkField, string>>;
  trackingCode?: string;
  price?: number | null;
  /** `true` si ya existía un envío de ese pedido (no se creó otro). */
  already?: boolean;
  /** El error no es de este pedido: les pasará a todos (fecha, recojo, cuenta de Dinsides…). */
  common?: boolean;
  /** Dinsides ve otro envío igual: la persona puede confirmar que son dos. */
  duplicate?: boolean;
  /** Avisos de Dinsides sobre el envío aceptado. */
  notices?: string[];
  /** Fecha y turno que asignó Dinsides (pueden no ser los pedidos). */
  date?: string | null;
  shift?: string | null;
}

const CHARGE_FIELDS = ["pagaEnvio", "envio", "metodoCobro", "montoCobro", "motivo"] as const;

export const BULK_PAYMENT_LABELS: Record<string, string> = {
  no_cobrar: "No cobrar",
  efectivo: "Efectivo",
  yape_plin: "Yape / Plin",
  pos: "POS",
  transferencia: "Transferencia",
};

/** Filas iniciales a partir de las ventas de la guía. Un pedido repetido cuenta una sola vez. */
export function buildBulkRows(orders: OrderDetail[], districts: DinsidesDistrict[], servicios: string[] = []): BulkRow[] {
  const seen = new Set<string>();
  const rows: BulkRow[] = [];
  for (const order of orders) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const draft = buildDinsidesDraft(order, districts);
    const ventaLinea = draft.linea ?? "";
    const ventaProvincia = order.customer?.province?.trim() ?? "";
    const distrito = draft.distrito ?? "";
    // «Lima» sola en la venta no dice el distrito: aunque Dinsides tenga uno llamado «Lima», no se completa solo.
    const auto = !!distrito && addressMissing(ventaLinea) && !isGenericLima(order.customer?.district);
    rows.push({
      orderId: order.id,
      orderNumber: order.orderNumber,
      ventaDistrito: order.customer?.district?.trim() ?? "",
      nombre: draft.nombre ?? "",
      telefono: draft.telefono ?? "",
      documento: draft.documento ?? "",
      contenido: draft.contenido ?? "",
      distrito,
      linea: auto ? autoAddressLine(ventaLinea, distrito, ventaProvincia) : ventaLinea,
      ...initialCharge(draft.saldo ?? null, draft.envioEnVenta, draft.fletePaga),
      ventaLinea,
      ventaProvincia,
      autoAddress: auto,
      ...(draft.servicio && servicios.includes(draft.servicio) ? { servicio: draft.servicio } : {}),
      ...(draft.observaciones ? { observaciones: draft.observaciones } : {}),
    });
  }
  return rows;
}

/** Dinsides pide en `direccion.linea` calle, número y referencia: mínimo 10 letras o números. */
export const MIN_ADDRESS_CHARS = 10;

/** Cuántas letras o números tiene una dirección (los espacios y signos no cuentan). */
export const addressChars = (line: string): number =>
  (line.match(/[\p{L}\p{N}]/gu) ?? []).length;

export const ADDRESS_INCOMPLETE_MESSAGE = `La dirección está incompleta: escribe calle, número y una referencia (mínimo ${MIN_ADDRESS_CHARS} letras o números).`;

/** `true` si el pedido no tiene una dirección que Dinsides acepte. */
export const addressMissing = (line: string): boolean => addressChars(line) < MIN_ADDRESS_CHARS;

const plainText = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Dirección para una venta que no la tiene: «<lo que traía la venta>, <Distrito>, <Lima | Callao>, Perú». Lo de la
 * venta va delante solo si no es el mismo distrito ni «Lima» sola. Dinsides ubica la zona por el distrito y coordina
 * el punto exacto con el cliente. Sin distrito devuelve "" (no se adivina).
 */
export function autoAddressLine(saleLine: string, district: string, saleProvince: string): string {
  if (!district) return "";
  const sale = saleLine.trim();
  const sameDistrict = matchDinsidesDistrict([{ name: district, hasCoverage: true }], sale) === district;
  const prefix = sale && !sameDistrict && !isGenericLima(sale) ? `${sale}, ` : "";
  const city = plainText(saleProvince).includes("callao") ? "Callao" : "Lima";
  return `${prefix}${district}, ${city}, Perú`;
}

/** Lo que la persona (o la venta) puso delante de la dirección automática de la fila. */
function autoPrefix(row: BulkRow): string {
  const tail = autoAddressLine("", row.distrito, row.ventaProvincia);
  if (row.linea === tail) return "";
  return row.linea.endsWith(`, ${tail}`) ? row.linea.slice(0, -(tail.length + 2)) : row.ventaLinea;
}

/**
 * Cambia una fila. Escribir la dirección la deja fija; cambiar el distrito rehace la automática (o completa una
 * dirección que todavía no alcanza) y quitarlo devuelve la dirección de la venta.
 */
export function editBulkRow(row: BulkRow, patch: Partial<BulkRow>): BulkRow {
  if (CHARGE_FIELDS.some((field) => patch[field] !== undefined)) return editCharge(row, patch);
  if (patch.linea !== undefined) return { ...row, ...patch, autoAddress: false };
  if (patch.distrito === undefined || patch.distrito === row.distrito) return { ...row, ...patch };
  const distrito = patch.distrito;
  if (!distrito)
    return row.autoAddress
      ? { ...row, ...patch, linea: row.ventaLinea, autoAddress: false }
      : { ...row, ...patch };
  if (!row.autoAddress && !addressMissing(row.linea)) return { ...row, ...patch };
  const prefix = row.autoAddress ? autoPrefix(row) : row.linea;
  return {
    ...row,
    ...patch,
    linea: autoAddressLine(prefix, distrito, row.ventaProvincia),
    autoAddress: true,
  };
}

/** Problemas que se ven sin llamar a Dinsides. Vacío = el pedido puede ir a revisión. */
export function localProblems(
  row: BulkRow,
  shared: BulkShared,
  districts: DinsidesDistrict[],
  today: string,
): Partial<Record<BulkField, string>> {
  const problems: Partial<Record<BulkField, string>> = {};
  if (!row.nombre.trim()) problems.nombre = "Falta el nombre de quien recibe.";

  const phone = dinsidesPhone(row.telefono);
  if (!phone) problems.telefono = "Falta el celular.";
  else if (phone.length !== 9)
    problems.telefono = `El celular debe tener 9 números (este tiene ${phone.length}).`;
  else if (!phone.startsWith("9")) problems.telefono = "El celular debe empezar con 9.";

  if (!row.distrito) {
    problems.distrito = !row.ventaDistrito
      ? "Falta el distrito de entrega."
      : isGenericLima(row.ventaDistrito)
        ? "La venta dice solo «Lima», que no es un distrito. Elige el distrito exacto."
        : `El distrito de la venta («${row.ventaDistrito}») no está en la lista de Dinsides. Elige el correcto.`;
  } else {
    const found = districts.find((item) => item.name === row.distrito);
    if (!found) problems.distrito = `«${row.distrito}» no está en la lista de Dinsides.`;
    else if (!found.hasCoverage)
      problems.distrito = `Dinsides no entrega en ${found.name} (sin cobertura).`;
  }

  if (addressMissing(row.linea)) problems.linea = ADDRESS_INCOMPLETE_MESSAGE;

  const charge = chargeProblem(row);
  if (charge) problems[charge === PAYER_MESSAGE ? "paga" : "monto"] = charge;
  if (isAgencyDistrict(row.distrito)) {
    if (!row.documento?.trim()) problems.documento = agencyDocumentMessage(row.distrito);
    if ((row.servicio ?? shared.servicio) === "entrega" && row.metodoCobro !== "no_cobrar")
      problems.monto = agencyChargeMessage(row.distrito);
  }
  if (!row.contenido.trim()) problems.contenido = "Escribe qué lleva el paquete.";
  if (!shared.fechaEnvio) problems.fecha = "Elige la fecha de envío (arriba).";
  else if (shared.fechaEnvio < today) problems.fecha = "La fecha de envío ya pasó.";
  else if (isSunday(shared.fechaEnvio)) problems.fecha = SUNDAY_MESSAGE;
  return problems;
}

/** Cuerpo del envío para Dinsides (servicio de entrega a domicilio; la agencia Shalom va «uno por uno»). */
export function buildBulkInput(
  row: BulkRow,
  shared: BulkShared,
  brand: string | null,
): DinsidesShipmentInput {
  const input: DinsidesShipmentInput = {
    orderId: row.orderId,
    nombre: row.nombre.trim(),
    telefono: dinsidesPhone(row.telefono),
    servicio: row.servicio ?? shared.servicio,
    tamano: shared.tamano,
    contenido: row.contenido.trim(),
    ...chargeInput(row),
    fechaEnvio: shared.fechaEnvio,
    direccion: {
      distrito: row.distrito,
      ...(row.linea.trim() ? { linea: row.linea.trim() } : {}),
    },
  };
  if (brand) input.marca = brand;
  if (row.orderNumber) input.referenciaExterna = row.orderNumber;
  if (shared.recojoDireccion) input.recojoDireccion = shared.recojoDireccion;
  if (shared.recojoTurno) input.recojoTurno = shared.recojoTurno;
  if (isAgencyDistrict(row.distrito) && row.documento?.trim())
    input.documento = row.documento.trim();
  if (row.observaciones) input.observaciones = row.observaciones;
  if (row.permitirDuplicado) input.permitirDuplicado = true;
  return input;
}

/**
 * Llave de registro de un pedido. Es la misma si se repite el clic o se recarga la página, y cambia si los datos
 * cambian. (Con `orderId`, el servidor además no deja crear dos envíos activos de la misma venta.)
 */
export function bulkIdempotencyKey(input: DinsidesShipmentInput): string {
  const text = JSON.stringify(input);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `bulk-${input.orderId ?? "x"}-${hash.toString(16).padStart(8, "0")}`;
}

const FIELD_MATCHERS: [RegExp, BulkField][] = [
  // Lo de «recojo» va primero: `recojo.direccion` no es la dirección del cliente.
  [/turno/i, "turno"],
  [/^recojo/i, "recojo"],
  [/^servicio/i, "servicio"],
  [/^(tamano|medidas)/i, "tamano"],
  [/documento/i, "documento"],
  [/telefono|celular/i, "telefono"],
  [/distrito/i, "distrito"],
  [/linea|direccion/i, "linea"],
  [/nombre/i, "nombre"],
  [/monto|cobro|cobrar/i, "monto"],
  [/contenido/i, "contenido"],
  [/fecha/i, "fecha"],
];

/** Texto de error de Dinsides → campo de la tabla (o `null` si no es de un campo en particular). */
export function bulkFieldFor(dinsidesField: string): BulkField | null {
  for (const [pattern, field] of FIELD_MATCHERS) if (pattern.test(dinsidesField)) return field;
  return null;
}

/** Rechazos de la cuenta de la tienda, no de un pedido: repetir con los demás da lo mismo. */
const ACCOUNT_CODES = new Set([
  "reconnect_required",
  "SCOPE_INSUFICIENTE",
  "CLIENTE_NO_ACTIVO",
  "CLIENTE_BLOQUEADO_MORA",
  "CANAL_NO_HABILITADO",
  "DUENO_NO_HABILITADO",
  "ENVIO_NORMAL_NO_HABILITADO",
  "MARCA_NO_HABILITADA",
  "LIMITE_DIARIO",
]);

/** `true` si el error vale para todos los pedidos: solo falló un dato de arriba o es de la cuenta. */
export function isCommonError(error: DinsidesUiError): boolean {
  const names = Object.keys(error.fields);
  if (!names.length) return !!error.code && ACCOUNT_CODES.has(error.code);
  return names.every((name) => SHARED_FIELDS.includes(bulkFieldFor(name) ?? ""));
}

export interface CommonError {
  message: string;
  fields: Partial<Record<BulkField, string>>;
  count: number;
}

/** El error que comparten los pedidos, para decirlo una sola vez arriba. `null` = no hay. */
export function commonErrorOf(results: (BulkResult | undefined)[]): CommonError | null {
  const failed = results.filter((result) => result?.common) as BulkResult[];
  if (!failed.length) return null;
  return {
    message: [...new Set(failed.map((result) => result.message ?? ""))].filter(Boolean).join(" "),
    fields: Object.assign({}, ...failed.map((result) => result.fields ?? {})),
    count: failed.length,
  };
}

/** Fallos que se arreglan esperando un poco; no son culpa de los datos del pedido. */
export const isRetryableCode = (code: string | null): boolean =>
  code === "LIMITE_POR_MINUTO" ||
  code === "IDEMPOTENCIA_EN_CURSO" ||
  code === "TIEMPO_AGOTADO" ||
  code === "CANAL_NO_DISPONIBLE" ||
  code === "dinsides_unavailable";

/**
 * Convierte el error de Dinsides en un resultado de fila (mensaje claro + campo a corregir).
 * `district` es el distrito que tenía el pedido: sirve para explicar «sin cobertura», que Dinsides decide por la
 * dirección (zona) y no solo por el nombre del distrito.
 */
export function resultFromError(
  error: DinsidesUiError,
  state: "error" | "fallo",
  district?: string,
): BulkResult {
  const fields: Partial<Record<BulkField, string>> = {};
  for (const [name, messages] of Object.entries(error.fields)) {
    const field = bulkFieldFor(name);
    if (field && !fields[field]) fields[field] = messages.join(" ");
  }
  if (fields.distrito && /cobertura/i.test(fields.distrito)) {
    fields.distrito = `Dinsides no entrega en ${district || "este distrito"} para esta dirección. Cambia la dirección o el distrito, o deja el pedido fuera.`;
    return {
      state,
      message: fields.distrito,
      fields,
      ...(error.existingTrackingCode ? { trackingCode: error.existingTrackingCode } : {}),
    };
  }
  const detail = Object.values(error.fields).flat().join(" ");
  let message = detail && detail !== error.message ? `${error.message} ${detail}` : error.message;
  if (error.code === "already_registered" || error.code === "order_has_tracking") {
    message = error.existingTrackingCode
      ? `Este pedido ya tiene el envío ${error.existingTrackingCode}.`
      : "Este pedido ya tiene un envío en Dinsides.";
  }
  return {
    state,
    message,
    ...(isCommonError(error) ? { common: true } : {}),
    ...(error.code === "ENVIO_DUPLICADO" ? { duplicate: true } : {}),
    ...(Object.keys(fields).length ? { fields } : {}),
    ...(error.existingTrackingCode ? { trackingCode: error.existingTrackingCode } : {}),
  };
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface PoolOptions {
  concurrency: number;
  /** Cuántos pedidos van por tanda antes de una pausa corta. */
  batchSize: number;
  batchPauseMs: number;
  shouldStop: () => boolean;
  sleepFn?: (ms: number) => Promise<void>;
}

/** Corre `worker` sobre `items` en tandas: dentro de la tanda hasta `concurrency` a la vez; entre tandas, una pausa. */
export async function runInBatches<T>(
  items: T[],
  worker: (item: T) => Promise<void>,
  { concurrency, batchSize, batchPauseMs, shouldStop, sleepFn = sleep }: PoolOptions,
): Promise<void> {
  for (let start = 0; start < items.length; start += batchSize) {
    if (shouldStop()) return;
    const batch = items.slice(start, start + batchSize);
    let next = 0;
    const lane = async () => {
      while (next < batch.length && !shouldStop()) {
        const item = batch[next++];
        await worker(item);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, batch.length) }, lane));
    if (start + batchSize < items.length && !shouldStop()) await sleepFn(batchPauseMs);
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  /** Tope de espera por intento (segundos). */
  maxWaitSeconds?: number;
  sleepFn?: (ms: number) => Promise<void>;
  /** Avisa que se está esperando (para mostrarlo en pantalla). */
  onWait?: (seconds: number) => void;
  shouldStop?: () => boolean;
}

/**
 * Ejecuta una llamada a Dinsides. Si Dinsides pide esperar (límite por minuto, otra llamada con la misma llave en
 * curso), espera lo que indica y reintenta con la MISMA llave: nunca crea dos envíos.
 */
export async function callWithRetry<T>(
  call: () => Promise<T>,
  {
    maxAttempts = 4,
    maxWaitSeconds = 65,
    sleepFn = sleep,
    onWait,
    shouldStop = () => false,
  }: RetryOptions = {},
): Promise<{ value: T } | { error: DinsidesUiError }> {
  let attempt = 0;
  for (;;) {
    attempt++;
    try {
      return { value: await call() };
    } catch (err) {
      const error = toDinsidesUiError(err, "No se pudo completar. Vuelve a intentar.");
      if (!isRetryableCode(error.code) || attempt >= maxAttempts || shouldStop())
        return { error };
      const seconds = Math.min(error.retryAfterSeconds ?? 5, maxWaitSeconds);
      onWait?.(seconds);
      await sleepFn(seconds * 1000);
    }
  }
}

export interface BulkSummary {
  total: number;
  registrados: number;
  conError: number;
  listos: number;
  sinRevisar: number;
}

export function summarize(
  rows: BulkRow[],
  results: Record<string, BulkResult | undefined>,
): BulkSummary {
  let registrados = 0;
  let conError = 0;
  let listos = 0;
  let sinRevisar = 0;
  for (const row of rows) {
    const state = results[row.orderId]?.state;
    if (state === "registrado") registrados++;
    else if (state === "error" || state === "fallo") conError++;
    else if (state === "listo") listos++;
    else sinRevisar++;
  }
  return { total: rows.length, registrados, conError, listos, sinRevisar };
}
