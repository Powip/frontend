import axios from "axios";
import { addDays, hoyLima } from "@/lib/superadmin/fechas";
import { CATALOGO, type FilaIntegracion, type GrupoIntegracion, type ProveedorUptime } from "./integraciones-catalogo";

/**
 * FEAT-37 — armado de la pestaña Integraciones del superadmin. Dos partes:
 *
 * - «Servicios de Powip» (plan 11, tanda-3-diseno §4.2, §4.3 y §5.2): la salud de cada servicio y los problemas que
 *   ninguno resuelve solo.
 * - El monitor de integraciones (plan 18, tanda-4-diseno §7): volumen, uptime y estado de cada integración.
 * - Las integraciones conectadas de cada empresa (plan 18 F2, tanda-3-diseno §4.4 y §5.3). Desde T5-1 Clientes y la
 *   ficha las leen de `admin/insights`; `?parte=integraciones` y `?parte=uso-addons` quedan sin consumidor en el panel.
 * - Los comprobantes SUNAT de una empresa (T5-4, Perfil 360), para la sección «Operación (30 días)» de la ficha.
 *
 * Todo corre en el servidor porque las rutas internas solo aceptan `x-internal-token`. Cada llamada tiene 3 s; cada
 * bloque cae solo (`ok: false`) y los demás se muestran. Las respuestas buenas se guardan 30 s; una falla no se guarda,
 * así «Reintentar» vuelve a pedir lo que falló. Aquí no se calcula dinero: solo se ubican números que ya vienen
 * calculados, y se arma el estado de cada fila con las reglas de tanda-4-diseno §7.2.
 */

export const TIMEOUT_MS = 3000;
export const LENTO_MS = 1500;
export const CACHE_MS = 30_000;
const DIAS_NUEVO = 30;

// ---------------------------------------------------------------------------------------------------------------
// Dependencias (se inyectan en las pruebas)
// ---------------------------------------------------------------------------------------------------------------

export type Leer = (url: string, opciones: { headers?: Record<string, string>; timeoutMs: number }) => Promise<unknown>;

interface EntradaCache {
  at: number;
  valor: unknown;
}

export interface Dependencias {
  /** GET que devuelve el cuerpo y rechaza ante cualquier respuesta que no sea 2xx. */
  leer: Leer;
  ahora: () => number;
  env: Record<string, string | undefined>;
  cache: Map<string, EntradaCache>;
}

const CACHE_DEL_MODULO = new Map<string, EntradaCache>();

const leerConAxios: Leer = async (url, { headers, timeoutMs }) => {
  const res = await axios.get(url, { headers, timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
  return res.data;
};

function conDefectos(parcial: Partial<Dependencias>): Dependencias {
  return {
    leer: parcial.leer ?? leerConAxios,
    ahora: parcial.ahora ?? (() => Date.now()),
    env: parcial.env ?? process.env,
    cache: parcial.cache ?? CACHE_DEL_MODULO,
  };
}

class LimiteExcedido extends Error {
  constructor() {
    super("límite de tiempo");
  }
}

/** Corta a los `ms` aunque el cliente HTTP no haga caso de su propio límite. */
function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const reloj = setTimeout(() => reject(new LimiteExcedido()), ms);
    promesa.then(
      (valor) => {
        clearTimeout(reloj);
        resolve(valor);
      },
      (error) => {
        clearTimeout(reloj);
        reject(error);
      },
    );
  });
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esNumero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function estadoHttp(err: unknown): number | undefined {
  const status = (err as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status === "number" ? status : undefined;
}

const CODIGOS_DE_TIEMPO = new Set(["ECONNABORTED", "ETIMEDOUT", "ERR_CANCELED"]);

function esTiempo(err: unknown): boolean {
  if (err instanceof LimiteExcedido) return true;
  const e = err as { code?: unknown; name?: unknown } | null;
  return (typeof e?.code === "string" && CODIGOS_DE_TIEMPO.has(e.code)) || e?.name === "TimeoutError";
}

async function conCache<T>(
  deps: Dependencias,
  clave: string,
  producir: () => Promise<{ valor: T; guardar: boolean }>,
): Promise<{ valor: T; at: number }> {
  const guardado = deps.cache.get(clave);
  if (guardado && deps.ahora() - guardado.at < CACHE_MS) return { valor: guardado.valor as T, at: guardado.at };
  const { valor, guardar } = await producir();
  const at = deps.ahora();
  if (guardar) deps.cache.set(clave, { at, valor });
  return { valor, at };
}

// ---------------------------------------------------------------------------------------------------------------
// Formas de los backends (solo los campos que se leen)
// ---------------------------------------------------------------------------------------------------------------

export type Bloque<T> = { ok: true; data: T } | { ok: false };

interface EmpresaConCasos {
  companyId: string;
  count: number;
}

/** ms-sunat `GET /api/v1/internal/platform/problems`. */
export interface ProblemasSunat {
  sinEnviar: { count7d: number; oldest: string | null; empresas: EmpresaConCasos[]; masViejos: number };
  /**
   * `oldest` = el `updated_at` más viejo de los rechazados de la ventana de 7 días (ISO UTC o null, como el de `sinEnviar`).
   * Opcional: ms-sunat de antes no lo manda, y el guard no lo exige (es solo la línea «desde hace X»).
   */
  rechazados: { count24h: number; count7d: number; oldest?: string | null; empresas: EmpresaConCasos[] };
}

interface EmpresaConCasos24h7d {
  companyId: string;
  count24h: number;
  count7d: number;
}

/** ms-integrations `GET /internal/platform/problems`. */
export interface ProblemasIntegraciones {
  shalomNoResponde: { count24h: number; count7d: number; oldest: string | null; empresas: EmpresaConCasos24h7d[] };
  shalomRastreo: { count7d: number };
  olva: { count24h: number; count7d: number; oldest: string | null; empresas: EmpresaConCasos24h7d[] };
  flow: { cuarentena: number; oldest: string | null };
}

/** ms-ventas y ms-logistics `GET /internal/platform/stock-queue`. */
export interface ColaStock {
  count: number;
  oldest: string | null;
}

interface TotalesVolumen {
  orders: number;
  gmv: number;
  ticket: number | null;
  leads: number;
}

interface UptimeProveedor {
  calls30d: number;
  /** Fracción de 0 a 1 con 4 decimales, truncada; null con menos de 20 llamadas. */
  uptime30d: number | null;
  /** Día de Lima (`YYYY-MM-DD`) desde el que se mide, si hace menos de 30 días. */
  measuringSince: string | null;
  calls24h: number;
  degraded24h: boolean;
}

/** ms-ventas `GET /internal/platform/integration-volume`. */
export interface VolumenIntegraciones {
  from: string;
  to: string;
  network: TotalesVolumen;
  sources: Array<TotalesVolumen & { source: string; stores: number }>;
  channels: { whatsapp: TotalesVolumen & { companies: number }; meta: TotalesVolumen & { companies: number } };
  couriers: Array<{
    code: string;
    stores: number;
    shipments: number;
    finished: number;
    delivered: number;
    returned: number;
    deliveredPct: number | null;
    returnedPct: number | null;
  }>;
  mercadoPago: { payments: number; amount: number; powipCommission: number };
  mercadoPagoUptime: UptimeProveedor;
}

/** ms-integrations `GET /internal/platform/integration-status`. */
export interface EstadoIntegraciones {
  generatedAt: string;
  from: string;
  to: string;
  connected: {
    shopify: number;
    yavendio: number;
    google: number;
    eva: number;
    shalom: number;
    mercourier: number;
    dinsides: number;
    aliclik: number;
  };
  yape: { payments: number; amount: number; commission: number | null };
  uptime: Array<UptimeProveedor & { provider: string }>;
}

/**
 * Una lista cuyos elementos son objetos con `clave` de texto (la que se usa para buscarlos o mostrarlos). Un null o un
 * dato sin forma adentro tiraría una excepción al armar el monitor: así el bloque entero sale con error, que es lo que
 * le toca a un bloque mal formado.
 */
const hayListaDe = (x: unknown, clave: string): boolean =>
  Array.isArray(x) && x.every((e) => esObjeto(e) && typeof e[clave] === "string");

function esProblemasSunat(x: unknown): x is ProblemasSunat {
  if (!esObjeto(x) || !esObjeto(x.sinEnviar) || !esObjeto(x.rechazados)) return false;
  return (
    esNumero(x.sinEnviar.count7d) &&
    hayListaDe(x.sinEnviar.empresas, "companyId") &&
    esNumero(x.rechazados.count24h) &&
    esNumero(x.rechazados.count7d) &&
    hayListaDe(x.rechazados.empresas, "companyId")
  );
}

function esProblemasIntegraciones(x: unknown): x is ProblemasIntegraciones {
  if (!esObjeto(x) || !esObjeto(x.shalomNoResponde) || !esObjeto(x.shalomRastreo) || !esObjeto(x.olva) || !esObjeto(x.flow)) {
    return false;
  }
  return (
    esNumero(x.shalomNoResponde.count24h) &&
    hayListaDe(x.shalomNoResponde.empresas, "companyId") &&
    esNumero(x.shalomRastreo.count7d) &&
    esNumero(x.olva.count24h) &&
    hayListaDe(x.olva.empresas, "companyId") &&
    esNumero(x.flow.cuarentena)
  );
}

/**
 * Una integración conectada de una empresa (ms-integrations `GET /internal/platform/integrations`). `grupo` lo pone el
 * servicio con su propia lista del corte (`INTEGRATIONS_CUT_BY_ENFORCEMENT`): `CORTE` = la corta `INTEGRATIONS_ENFORCEMENT`,
 * `INFO` = solo informativa. Es la fuente de verdad del grupo. Desde T5-1 el panel ya no arma las integraciones de cada
 * empresa: le llegan resueltas (con `cut`) en `admin/insights` de ms-subscription, que guarda su propia copia de respaldo
 * de esa lista. Las guías de 30 días que manda el servicio no se leen.
 */
export interface IntegracionConectada {
  codigo: string;
  grupo?: string;
  /** ISO; null = el servicio no tiene una fecha de uso barata para esa integración. */
  ultimaActividad: string | null;
}

/** Una fila por empresa con algo conectado (o con guías de courier): puede venir con `conectadas` vacío. */
export interface IntegracionesDeEmpresa {
  companyId: string;
  conectadas: IntegracionConectada[];
}

const esFechaOnula = (x: unknown): boolean => x === null || (typeof x === "string" && !Number.isNaN(Date.parse(x)));

/**
 * Cada fila es un objeto con `companyId` de texto y una lista `conectadas` de objetos con `codigo` de texto y una fecha
 * válida o null: es lo que el panel busca y muestra. Una fecha que no se puede leer dejaría «hace NaN días» en pantalla.
 * `grupo` no se exige: sin él (un servicio más viejo) el panel decide el grupo con su copia de la lista del corte.
 */
function esIntegracionesPorEmpresa(x: unknown): x is IntegracionesDeEmpresa[] {
  return (
    Array.isArray(x) &&
    x.every(
      (fila) =>
        esObjeto(fila) &&
        typeof fila.companyId === "string" &&
        Array.isArray(fila.conectadas) &&
        fila.conectadas.every((c) => esObjeto(c) && typeof c.codigo === "string" && esFechaOnula(c.ultimaActividad)),
    )
  );
}

function esColaStock(x: unknown): x is ColaStock {
  return esObjeto(x) && esNumero(x.count);
}

function esVolumen(x: unknown): x is VolumenIntegraciones {
  if (!esObjeto(x) || !esObjeto(x.network) || !hayListaDe(x.sources, "source") || !hayListaDe(x.couriers, "code")) return false;
  const canales = x.channels;
  return (
    esObjeto(canales) &&
    esObjeto(canales.whatsapp) &&
    esObjeto(canales.meta) &&
    esObjeto(x.mercadoPago) &&
    esObjeto(x.mercadoPagoUptime)
  );
}

function esEstado(x: unknown): x is EstadoIntegraciones {
  return esObjeto(x) && esObjeto(x.connected) && esObjeto(x.yape) && hayListaDe(x.uptime, "provider");
}

// ---------------------------------------------------------------------------------------------------------------
// Lectura de un bloque con token interno
// ---------------------------------------------------------------------------------------------------------------

interface BloqueLeido<T> {
  bloque: Bloque<T>;
  at: number;
}

const unirUrl = (base: string, ruta: string) => `${base.replace(/\/+$/, "")}${ruta}`;

/** Variables que ya se avisaron como faltantes en este proceso: un aviso por variable, no uno por lectura. */
const FALTANTES_AVISADAS = new Set<string>();

/**
 * Sin la URL del servicio o sin el token, el bloque sale caído («—» en pantalla) sin que nadie sepa por qué. Se deja
 * una línea en el log del servidor, una sola vez por proceso y por variable (como `leerEmitidos`). Lleva el NOMBRE de
 * la variable, nunca su valor.
 */
function avisarFaltante(nombre: string): void {
  if (FALTANTES_AVISADAS.has(nombre)) return;
  FALTANTES_AVISADAS.add(nombre);
  console.error(`superadmin/plataforma: falta ${nombre}; los bloques que la usan salen sin datos`);
}

/** Un bloque de una ruta interna: sin la URL o el token, o ante cualquier falla, sale `ok: false` y no se guarda. */
async function leerBloque<T>(
  deps: Dependencias,
  clave: string,
  variable: string,
  ruta: string,
  valido: (x: unknown) => x is T,
): Promise<BloqueLeido<T>> {
  const base = deps.env[variable]?.trim();
  const token = deps.env.INTERNAL_SERVICE_TOKEN;
  if (!base || !token) {
    if (!base) avisarFaltante(variable);
    if (!token) avisarFaltante("INTERNAL_SERVICE_TOKEN");
    return { bloque: { ok: false }, at: deps.ahora() };
  }
  const { valor, at } = await conCache<Bloque<T>>(deps, clave, async () => {
    try {
      const cuerpo = await conLimite(
        Promise.resolve(deps.leer(unirUrl(base, ruta), { headers: { "x-internal-token": token }, timeoutMs: TIMEOUT_MS })),
        TIMEOUT_MS,
      );
      if (!valido(cuerpo)) {
        console.error(`superadmin/plataforma: ${clave} respondió con una forma que no es la esperada`);
        return { valor: { ok: false }, guardar: false };
      }
      return { valor: { ok: true, data: cuerpo }, guardar: true };
    } catch (err) {
      console.error(`superadmin/plataforma: ${clave}`, estadoHttp(err) ?? (err as { code?: unknown } | null)?.code ?? "sin respuesta");
      return { valor: { ok: false }, guardar: false };
    }
  });
  return { bloque: valor, at };
}

const RUTA_PROBLEMAS_SUNAT = "/api/v1/internal/platform/problems";
const leerProblemasSunat = (deps: Dependencias) =>
  leerBloque(deps, "problemas:sunat", "NEXT_PUBLIC_API_SUNAT", RUTA_PROBLEMAS_SUNAT, esProblemasSunat);
const leerProblemasIntegraciones = (deps: Dependencias) =>
  leerBloque(deps, "problemas:integraciones", "NEXT_PUBLIC_API_INTEGRATIONS", "/internal/platform/problems", esProblemasIntegraciones);
const leerColaVentas = (deps: Dependencias) =>
  leerBloque(deps, "problemas:ventas-stock", "NEXT_PUBLIC_API_VENTAS", "/internal/platform/stock-queue", esColaStock);
const leerColaLogistica = (deps: Dependencias) =>
  leerBloque(deps, "problemas:logistica-stock", "NEXT_PUBLIC_API_INVENTORY", "/internal/platform/stock-queue", esColaStock);
const leerVolumen = (deps: Dependencias) =>
  leerBloque(deps, "monitor:volumen", "NEXT_PUBLIC_API_VENTAS", "/internal/platform/integration-volume", esVolumen);
const leerEstado = (deps: Dependencias) =>
  leerBloque(deps, "monitor:estado", "NEXT_PUBLIC_API_INTEGRATIONS", "/internal/platform/integration-status", esEstado);
const leerIntegraciones = (deps: Dependencias) =>
  leerBloque(deps, "integraciones:empresas", "NEXT_PUBLIC_API_INTEGRATIONS", "/internal/platform/integrations", esIntegracionesPorEmpresa);

/**
 * `?parte=integraciones`: lo conectado de cada empresa. Un solo servicio (ms-integrations), 3 s y 30 s de caché; sin
 * respuesta o con una forma que no es la esperada sale `{ ok: false }`, sin tumbar nada más.
 */
export async function leerIntegracionesPorEmpresa(parcial: Partial<Dependencias> = {}): Promise<Bloque<IntegracionesDeEmpresa[]>> {
  return (await leerIntegraciones(conDefectos(parcial))).bloque;
}

// ---------------------------------------------------------------------------------------------------------------
// Comprobantes SUNAT de una empresa (T5-4, Perfil 360)
// ---------------------------------------------------------------------------------------------------------------

/** Días de la ventana de la sección «Operación (30 días)» de la ficha. */
export const DIAS_COMPROBANTES = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El `companyId` que se pasa a ms-sunat: solo un uuid (así no se arma ninguna otra ruta con lo que manda el navegador). */
export const esUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

/** Una fila por tipo (01 factura, 03 boleta, 07 nota de crédito, 08 nota de débito, 09 guía), siempre las 5. */
export interface ComprobantesPorTipo {
  tipo: string;
  nombre: string;
  emitidos: number;
  aceptados: number;
  pendientes: number;
  rechazados: number;
  anulados: number;
  /** Suma aceptada en soles y en dólares, por separado (nunca se mezclan). null en las guías, que no tienen monto. */
  montoAceptado: number | null;
  montoAceptadoUsd: number | null;
}

/** Uno de los 10 más nuevos (comprobantes y guías juntos). Sin datos del comprador. */
export interface ComprobanteReciente {
  serieNumero: string;
  tipo: string;
  monto: number | null;
  moneda: string | null;
  /** aceptado, pendiente, rechazado o anulado. */
  estado: string;
  /** Fecha de emisión, día `YYYY-MM-DD`. */
  fecha: string | null;
}

/** ms-sunat `GET /api/v1/internal/platform/companies/:companyId/documents?days=30`. */
export interface ComprobantesEmpresa {
  companyId: string;
  from: string;
  to: string;
  days: number;
  porTipo: ComprobantesPorTipo[];
  totales: {
    emitidos: number;
    aceptados: number;
    pendientes: number;
    rechazados: number;
    anulados: number;
    /** Facturas + boletas + notas de débito − notas de crédito, aceptadas. */
    montoAceptadoNeto: number;
    montoAceptadoNetoUsd: number;
  };
  ultimos: ComprobanteReciente[];
}

const esNumeroOnulo = (x: unknown): boolean => x === null || esNumero(x);

function esComprobantesEmpresa(x: unknown): x is ComprobantesEmpresa {
  if (!esObjeto(x) || !Array.isArray(x.porTipo) || !esObjeto(x.totales) || !Array.isArray(x.ultimos)) return false;
  const t = x.totales;
  return (
    x.porTipo.every(
      (f) =>
        esObjeto(f) &&
        typeof f.tipo === "string" &&
        typeof f.nombre === "string" &&
        [f.emitidos, f.aceptados, f.pendientes, f.rechazados, f.anulados].every(esNumero) &&
        esNumeroOnulo(f.montoAceptado) &&
        esNumeroOnulo(f.montoAceptadoUsd),
    ) &&
    [t.emitidos, t.aceptados, t.pendientes, t.rechazados, t.anulados, t.montoAceptadoNeto, t.montoAceptadoNetoUsd].every(esNumero) &&
    x.ultimos.every((u) => esObjeto(u) && typeof u.serieNumero === "string" && typeof u.estado === "string" && esNumeroOnulo(u.monto))
  );
}

/**
 * `?parte=comprobantes&companyId=`: los comprobantes SUNAT de una empresa en 30 días (por tipo y estado, la suma aceptada
 * en soles y en dólares, los últimos 10). Un solo servicio (ms-sunat), 3 s y 30 s de caché por empresa; sin respuesta o con
 * otra forma sale `{ ok: false }`. Quien llama valida antes que `companyId` sea un uuid; si no lo es, acá tampoco se llama.
 */
export async function leerComprobantesEmpresa(companyId: string, parcial: Partial<Dependencias> = {}): Promise<Bloque<ComprobantesEmpresa>> {
  if (!esUuid(companyId)) return { ok: false };
  const ruta = `/api/v1/internal/platform/companies/${companyId}/documents?days=${DIAS_COMPROBANTES}`;
  const leido = await leerBloque(conDefectos(parcial), `comprobantes:${companyId.toLowerCase()}`, "NEXT_PUBLIC_API_SUNAT", ruta, esComprobantesEmpresa);
  return leido.bloque;
}

// ---------------------------------------------------------------------------------------------------------------
// Servicios de Powip
// ---------------------------------------------------------------------------------------------------------------

export type EstadoServicio = "ok" | "lento" | "caido" | "sin-configurar";

export interface ServicioSalud {
  id: string;
  nombre: string;
  estado: EstadoServicio;
  /** Lo que tardó en responder; null si no respondió o no está configurado. */
  ms: number | null;
  /** Por qué se lo da por caído, en palabras. */
  detalle?: string;
  causa?: "tiempo" | "http" | "conexion";
}

export interface Problemas {
  sunat: Bloque<ProblemasSunat>;
  integraciones: Bloque<ProblemasIntegraciones>;
  ventasStock: Bloque<ColaStock>;
  logisticaStock: Bloque<ColaStock>;
}

export interface Servicios {
  /** ISO: la hora del dato más viejo que se usó. */
  generadoEn: string;
  servicios: ServicioSalud[];
  problemas: Problemas;
}

interface DefinicionServicio {
  id: string;
  nombre: string;
  variable: string;
  ruta: string;
  /** ms-auth y ms-subscription cuelgan de `/api/v1` en la URL de la variable; su salud está en la raíz. */
  quitarApiV1?: boolean;
}

/** `/health` en todos, salvo ms-subscription y ms-gateway (`/actuator/health`) y ms-sunat (cuelga de `/api/v1`). */
const SERVICIOS: readonly DefinicionServicio[] = [
  { id: "auth", nombre: "auth", variable: "NEXT_PUBLIC_API_USERS", ruta: "/health", quitarApiV1: true },
  { id: "subscription", nombre: "suscripciones", variable: "NEXT_PUBLIC_API_SUBS", ruta: "/actuator/health", quitarApiV1: true },
  { id: "company", nombre: "empresas", variable: "NEXT_PUBLIC_API_COMPANY", ruta: "/health" },
  { id: "ventas", nombre: "ventas", variable: "NEXT_PUBLIC_API_VENTAS", ruta: "/health" },
  { id: "logistics", nombre: "logística", variable: "NEXT_PUBLIC_API_INVENTORY", ruta: "/health" },
  { id: "products", nombre: "productos", variable: "NEXT_PUBLIC_API_PRODUCTOS", ruta: "/health" },
  { id: "integrations", nombre: "integraciones", variable: "NEXT_PUBLIC_API_INTEGRATIONS", ruta: "/health" },
  { id: "courier", nombre: "courier", variable: "NEXT_PUBLIC_API_COURIER", ruta: "/health" },
  { id: "sunat", nombre: "sunat", variable: "NEXT_PUBLIC_API_SUNAT", ruta: "/api/v1/health" },
  { id: "gateway", nombre: "gateway", variable: "NEXT_PUBLIC_API_GATEWAY", ruta: "/actuator/health" },
];

/** La URL de salud de un servicio, o null si su variable falta o no es una URL. */
function urlDeSalud(def: DefinicionServicio, env: Dependencias["env"]): string | null {
  const crudo = env[def.variable]?.trim();
  if (!crudo) return null;
  try {
    new URL(crudo);
  } catch {
    return null;
  }
  let base = crudo.replace(/\/+$/, "");
  if (def.quitarApiV1) base = base.replace(/\/api\/v1$/, "");
  return `${base}${def.ruta}`;
}

function causaDeFalla(err: unknown): Pick<ServicioSalud, "detalle" | "causa"> {
  if (esTiempo(err)) return { detalle: `no respondió en ${TIMEOUT_MS / 1000} s`, causa: "tiempo" };
  const status = estadoHttp(err);
  return status !== undefined ? { detalle: `respondió ${status}`, causa: "http" } : { detalle: "sin conexión", causa: "conexion" };
}

async function pingear(def: DefinicionServicio, deps: Dependencias): Promise<{ salud: ServicioSalud; at: number }> {
  const url = urlDeSalud(def, deps.env);
  if (!url) return { salud: { id: def.id, nombre: def.nombre, estado: "sin-configurar", ms: null }, at: deps.ahora() };
  const { valor, at } = await conCache<ServicioSalud>(deps, `salud:${def.id}`, async () => {
    try {
      const inicio = deps.ahora();
      await conLimite(Promise.resolve(deps.leer(url, { timeoutMs: TIMEOUT_MS })), TIMEOUT_MS);
      const ms = deps.ahora() - inicio;
      return { valor: { id: def.id, nombre: def.nombre, estado: ms > LENTO_MS ? "lento" : "ok", ms }, guardar: true };
    } catch (err) {
      return { valor: { id: def.id, nombre: def.nombre, estado: "caido", ms: null, ...causaDeFalla(err) }, guardar: false };
    }
  });
  return { salud: valor, at };
}

export async function leerServicios(parcial: Partial<Dependencias> = {}): Promise<Servicios> {
  const deps = conDefectos(parcial);
  const [salud, sunat, integraciones, ventasStock, logisticaStock] = await Promise.all([
    Promise.all(SERVICIOS.map((def) => pingear(def, deps))),
    leerProblemasSunat(deps),
    leerProblemasIntegraciones(deps),
    leerColaVentas(deps),
    leerColaLogistica(deps),
  ]);
  const horas = [...salud.map((s) => s.at), sunat.at, integraciones.at, ventasStock.at, logisticaStock.at];
  return {
    generadoEn: new Date(Math.min(...horas)).toISOString(),
    servicios: salud.map((s) => s.salud),
    problemas: {
      sunat: sunat.bloque,
      integraciones: integraciones.bloque,
      ventasStock: ventasStock.bloque,
      logisticaStock: logisticaStock.bloque,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Monitor de integraciones
// ---------------------------------------------------------------------------------------------------------------

export type EstadoFila = "OPERATIVO" | "NUEVO" | "CON_FALLAS" | "PROXIMAMENTE";

export interface UptimeFila {
  /** Fracción de 0 a 1 como la manda el backend; null con menos de 20 llamadas en 30 días. */
  fraccion: number | null;
  /** Día de Lima (`YYYY-MM-DD`) desde el que se mide, si hace menos de 30 días. */
  medidoDesde: string | null;
}

export interface FilaBase {
  codigo: string;
  nombre: string;
  emoji: string;
  /** null = falta un bloque que lo decide: se muestra «—». */
  estado: EstadoFila | null;
  /** Qué regla marcó «Con fallas» (una o las dos). */
  motivosFallas: string[];
}

export interface FilaCanal extends FilaBase {
  tiendas: number | null;
  pedidos: number | null;
  /** Los leads aparte, para el InfoTip «además N leads». */
  leads: number | null;
  gmv: number | null;
  ticket: number | null;
  uptime: UptimeFila | null;
  /** WhatsApp API y Meta miden el mismo proveedor (`meta`): el InfoTip lo dice. */
  comparteMeta: boolean;
}

export interface FilaCourier extends FilaBase {
  tiendas: number | null;
  envios: number | null;
  /** Fracción de los envíos que ya terminaron; null sin terminados. */
  entregados: number | null;
  devoluciones: number | null;
}

export interface FilaPago extends FilaBase {
  transacciones: number | null;
  monto: number | null;
  comision: number | null;
  uptime: UptimeFila | null;
}

export interface FilaApp extends FilaBase {
  queHace: string;
  negocios: number | null;
}

export interface SeccionMonitor<F> {
  filas: F[];
  /** Falta algún bloque que esta sección lee: sus celdas dan «—». */
  error: boolean;
  /** Cuáles faltan, por el nombre del servicio. */
  faltan: string[];
}

export interface KpisMonitor {
  integracionesActivas: number;
  pedidos: number | null;
  gmv: number | null;
  ticket: number | null;
  transacciones: number | null;
  comision: number | null;
}

export interface Monitor {
  kpis: KpisMonitor;
  canales: SeccionMonitor<FilaCanal>;
  couriers: SeccionMonitor<FilaCourier>;
  pagos: SeccionMonitor<FilaPago>;
  apps: SeccionMonitor<FilaApp>;
}

const VENTAS = "ms-ventas";
const INTEGRACIONES = "ms-integrations";

/** Problemas del plan 11 que marcan «Con fallas» a su fila. */
const PROBLEMA_DE: Record<string, "shalomNoResponde" | "olva"> = { shalom: "shalomNoResponde", olva: "olva" };

interface Contexto {
  volumen: VolumenIntegraciones | null;
  estado: EstadoIntegraciones | null;
  problemas: ProblemasIntegraciones | null;
  /** Hoy, en día de Lima. */
  hoy: string;
}

function uptimeDe(proveedor: ProveedorUptime, ctx: Contexto): (UptimeProveedor & { provider?: string }) | null {
  if (proveedor === "mercadopago") return ctx.volumen?.mercadoPagoUptime ?? null;
  return ctx.estado?.uptime.find((u) => u.provider === proveedor) ?? null;
}

/** ¿Llegó el bloque del que sale el uptime de esta fila? */
const llegaElUptime = (proveedor: ProveedorUptime, ctx: Contexto) => (proveedor === "mercadopago" ? ctx.volumen : ctx.estado) !== null;

function celdaUptime(fila: FilaIntegracion, ctx: Contexto): UptimeFila | null {
  if (!fila.uptime || fila.base === "PROXIMAMENTE") return null;
  const u = uptimeDe(fila.uptime, ctx);
  return u ? { fraccion: u.uptime30d, medidoDesde: u.measuringSince } : null;
}

function textoProblema(tipo: "shalomNoResponde" | "olva", n: number): string {
  return tipo === "shalomNoResponde"
    ? `Shalom no respondió ${n} ${n === 1 ? "vez" : "veces"} en las últimas 24 h`
    : `${n} ${n === 1 ? "envío de Olva falló" : "envíos de Olva fallaron"} en las últimas 24 h`;
}

/** Estado de una fila (tanda-4-diseno §7.2): Próximamente, Con fallas (tapa a los otros dos), Nuevo u Operativo. */
function resolverEstado(fila: FilaIntegracion, ctx: Contexto): { estado: EstadoFila | null; motivos: string[] } {
  if (fila.base === "PROXIMAMENTE") return { estado: "PROXIMAMENTE", motivos: [] };
  const problema = PROBLEMA_DE[fila.codigo];
  // Sin el bloque que dice si hay fallas no se afirma que todo anda: «—».
  if ((fila.uptime && !llegaElUptime(fila.uptime, ctx)) || (problema && !ctx.problemas)) return { estado: null, motivos: [] };

  const motivos: string[] = [];
  if (problema && ctx.problemas) {
    const n = ctx.problemas[problema].count24h;
    if (n > 0) motivos.push(textoProblema(problema, n));
  }
  const u = fila.uptime ? uptimeDe(fila.uptime, ctx) : null;
  if (u?.degraded24h) motivos.push(`Uptime de las últimas 24 h menor que 95 % (${u.calls24h} llamadas)`);
  if (motivos.length > 0) return { estado: "CON_FALLAS", motivos };
  if (fila.integradaDesde && addDays(fila.integradaDesde, DIAS_NUEVO) > ctx.hoy) return { estado: "NUEVO", motivos: [] };
  return { estado: "OPERATIVO", motivos: [] };
}

function base(fila: FilaIntegracion, ctx: Contexto): FilaBase {
  const { estado, motivos } = resolverEstado(fila, ctx);
  return { codigo: fila.codigo, nombre: fila.nombre, emoji: fila.emoji, estado, motivosFallas: motivos };
}

const enGrupo = (grupo: GrupoIntegracion) => CATALOGO.filter((f) => f.grupo === grupo);

/** Los bloques que lee una sección y cuáles faltaron, por servicio y sin repetir. */
function faltanDe(ctx: Contexto, lee: { volumen?: boolean; estado?: boolean; problemas?: boolean }): string[] {
  const faltan: string[] = [];
  if (lee.volumen && !ctx.volumen) faltan.push(VENTAS);
  if (((lee.estado && !ctx.estado) || (lee.problemas && !ctx.problemas)) && !faltan.includes(INTEGRACIONES)) faltan.push(INTEGRACIONES);
  return faltan;
}

function seccion<F>(filas: F[], faltan: string[]): SeccionMonitor<F> {
  return { filas, error: faltan.length > 0, faltan };
}

function totalesDe(t: TotalesVolumen | null | undefined) {
  return { pedidos: t?.orders ?? null, leads: t?.leads ?? null, gmv: t?.gmv ?? null, ticket: t?.ticket ?? null };
}

function filaCanal(fila: FilaIntegracion, ctx: Contexto): FilaCanal {
  const { volumen, estado } = ctx;
  const fuente = (source: string) => volumen?.sources.find((s) => s.source === source) ?? null;
  let totales: TotalesVolumen | null = null;
  let tiendas: number | null = null;
  if (fila.base === "ACTIVA") {
    switch (fila.codigo) {
      case "shopify":
        totales = fuente("shopify");
        tiendas = estado?.connected.shopify ?? null;
        break;
      case "whatsapp":
        totales = volumen?.channels.whatsapp ?? null;
        tiendas = volumen?.channels.whatsapp.companies ?? null;
        break;
      case "meta":
        totales = volumen?.channels.meta ?? null;
        tiendas = volumen?.channels.meta.companies ?? null;
        break;
      case "live":
        totales = fuente("POWIP_LIVE");
        tiendas = fuente("POWIP_LIVE")?.stores ?? null;
        break;
      case "yavendio":
        totales = fuente("yavendio");
        tiendas = estado?.connected.yavendio ?? null;
        break;
      case "google_sheets":
        totales = fuente("google_sheets");
        tiendas = estado?.connected.google ?? null;
        break;
    }
  }
  return {
    ...base(fila, ctx),
    tiendas,
    ...totalesDe(totales),
    uptime: celdaUptime(fila, ctx),
    comparteMeta: fila.uptime === "meta",
  };
}

function filaCourier(fila: FilaIntegracion, ctx: Contexto): FilaCourier {
  const c = fila.base === "ACTIVA" ? ctx.volumen?.couriers.find((x) => x.code === fila.codigo) : undefined;
  return {
    ...base(fila, ctx),
    tiendas: c?.stores ?? null,
    envios: c?.shipments ?? null,
    entregados: c?.deliveredPct ?? null,
    devoluciones: c?.returnedPct ?? null,
  };
}

function filaPago(fila: FilaIntegracion, ctx: Contexto): FilaPago {
  let transacciones: number | null = null;
  let monto: number | null = null;
  let comision: number | null = null;
  if (fila.codigo === "mercadopago" && ctx.volumen) {
    ({ payments: transacciones, amount: monto, powipCommission: comision } = ctx.volumen.mercadoPago);
  }
  if (fila.codigo === "yape" && ctx.estado) {
    ({ payments: transacciones, amount: monto, commission: comision } = ctx.estado.yape);
  }
  return { ...base(fila, ctx), transacciones, monto, comision, uptime: celdaUptime(fila, ctx) };
}

function filaApp(fila: FilaIntegracion, ctx: Contexto): FilaApp {
  return {
    ...base(fila, ctx),
    queHace: fila.queHace ?? "",
    negocios: fila.codigo === "eva" ? (ctx.estado?.connected.eva ?? null) : null,
  };
}

/**
 * Arma el monitor con lo que llegó de cada backend. Solo ubica números ya calculados y decide el estado de cada fila;
 * la única cuenta es la suma de las dos pasarelas del KPI «Transacciones de pago». Un bloque `null` deja sus celdas en
 * null (se ven «—») y marca `error` en las secciones que lo leen; las otras se arman igual.
 */
export function armarMonitor(
  volumen: VolumenIntegraciones | null,
  estado: EstadoIntegraciones | null,
  problemas: ProblemasIntegraciones | null,
  hoy: Date,
): Monitor {
  const ctx: Contexto = { volumen, estado, problemas, hoy: hoyLima(hoy) };

  const sumaPagos = volumen && estado ? volumen.mercadoPago.payments + estado.yape.payments : null;
  const sumaComision = volumen && estado ? volumen.mercadoPago.powipCommission + (estado.yape.commission ?? 0) : null;

  return {
    kpis: {
      integracionesActivas: CATALOGO.filter((f) => f.grupo !== "APPS" && f.base === "ACTIVA").length,
      pedidos: volumen?.network.orders ?? null,
      gmv: volumen?.network.gmv ?? null,
      ticket: volumen?.network.ticket ?? null,
      transacciones: sumaPagos,
      comision: sumaComision,
    },
    canales: seccion(enGrupo("CANALES").map((f) => filaCanal(f, ctx)), faltanDe(ctx, { volumen: true, estado: true })),
    couriers: seccion(
      enGrupo("COURIERS").map((f) => filaCourier(f, ctx)),
      faltanDe(ctx, { volumen: true, estado: true, problemas: true }),
    ),
    pagos: seccion(enGrupo("PAGOS").map((f) => filaPago(f, ctx)), faltanDe(ctx, { volumen: true, estado: true })),
    apps: seccion(enGrupo("APPS").map((f) => filaApp(f, ctx)), faltanDe(ctx, { estado: true })),
  };
}

export interface RespuestaMonitor {
  /** ISO: la hora del dato más viejo que se usó. */
  generadoEn: string;
  monitor: Monitor;
}

/** `?parte=monitor`: ms-ventas y ms-integrations en paralelo (3 s cada uno, 30 s de caché). */
export async function leerMonitor(parcial: Partial<Dependencias> = {}, hoy: Date = new Date()): Promise<RespuestaMonitor> {
  const deps = conDefectos(parcial);
  const [volumen, estado, problemas] = await Promise.all([leerVolumen(deps), leerEstado(deps), leerProblemasIntegraciones(deps)]);
  const dato = <T>(l: BloqueLeido<T>): T | null => (l.bloque.ok ? l.bloque.data : null);
  return {
    generadoEn: new Date(Math.min(volumen.at, estado.at, problemas.at)).toISOString(),
    monitor: armarMonitor(dato(volumen), dato(estado), dato(problemas), hoy),
  };
}
