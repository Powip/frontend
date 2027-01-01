import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Finanzas › Validar pagos (v2.0, etapa 2). API de ms-ventas: /finanzas/*.
const BASE = `${GATEWAY.ventas}/finanzas`;

export type EstadoPago = "POR_VALIDAR" | "APROBADO" | "RECHAZADO";
export type MotivoRechazo = "NO_LLEGO" | "MONTO" | "REPETIDO" | "ILEGIBLE";
export type RevisionPago = "REPETIDO" | "POR_REVISAR" | "COINCIDE";
export type Chequeo = "OK" | "ROJO" | "AMBAR" | "SIN_REVISAR" | "NO_COMPARADA";

export interface CuentaTienda {
  id: string;
  metodo: string;
  entidad: string | null;
  alias: string | null;
  numero: string;
  titular: string | null;
  activo: boolean;
}

export interface HistorialPago {
  accion: "REGISTRADO" | "APROBADO" | "RECHAZADO" | "MONTO_CORREGIDO" | "REVERTIDO";
  usuario: string | null;
  detalle: Record<string, unknown>;
  fecha: string;
}

export interface PagoFinanzas {
  id: string;
  estado: EstadoPago;
  orderId: string | null;
  orderNumber: string | null;
  cliente: string;
  canal: string | null;
  vendedor: string | null;
  origen: "FINANZAS" | "LINK" | "LIVE" | "PAU" | "VENDEDOR";
  tipo: string;
  metodo: string;
  entidad: string | null;
  cuentaId: string | null;
  cuenta: { id: string; alias: string | null; numero: string; entidad: string | null } | null;
  nroOperacion: string | null;
  monto: number;
  montoComprobante: number;
  comprobanteUrl: string | null;
  nota: string | null;
  fechaPago: string | null;
  subidoEn: string;
  subidoPor: string | null;
  minutos: number;
  antiguo: boolean;
  validadoEn: string | null;
  validadoPor: string | null;
  motivoRechazo: MotivoRechazo | null;
  enLote: boolean;
  revision: RevisionPago;
  repetido: boolean;
  /** Pago creado por POWIP Live: no se revierte ni se le corrige el monto desde aquí. */
  esLive?: boolean;
  chequeos: { monto: Chequeo; fecha: Chequeo; destino: Chequeo; autenticidad: Chequeo; nroOperacion: Chequeo; captura: Chequeo };
  pedido: { total: number; pagadoValidado: number; saldoSiApruebas: number; estado: string | null };
  apruebaEnLote: boolean;
  /** Un solo voucher para varios pedidos: el grupo se aprueba, rechaza o revierte entero. */
  voucher?: {
    id: string;
    total: number;
    pedidos: { pagoId: string; orderId: string | null; orderNumber: string | null; cliente: string; monto: number }[];
  } | null;
  historial?: HistorialPago[];
  duplicado?: {
    by: "operation" | "image";
    orderNumber: string | null;
    customerName: string | null;
    status: string;
    amount: number;
    approvedBy: string | null;
    date: string;
  } | null;
  avisoClave?: boolean;
  /** El repartidor lo registró al entregar (Yape o Plin directo a la tienda). */
  delRepartidor?: boolean;
}

/** Depósito con el que un repartidor rinde el efectivo de su ruta (FEAT-43 T5). */
export interface Rendicion {
  id: string;
  linkId: string;
  driverName: string;
  courierName: string;
  guideNumber: string | null;
  linkLabel: string;
  amount: number;
  expected: number;
  method: string;
  proofUrl: string;
  createdAt: string;
  orders: { orderNumber: string; amount: number }[];
}

export interface PorRendir {
  linkId: string;
  driverName: string;
  courierName: string;
  guideNumber: string | null;
  linkLabel: string;
  cash: number;
  toRender: number;
}

export interface ResumenPagos {
  porValidar: { cantidad: number; total: number };
  masAntiguoMinutos: number;
  umbralMinutos: number;
  repetidos: number;
  masDe4h: number;
  validadosHoy: { cantidad: number; total: number };
  cuentas: { id: string | null; nombre: string; cantidad: number; deberiaLlegar: number }[];
}

export interface PedidoBusqueda {
  id: string;
  numero: string;
  cliente: string;
  total: number;
  vendedor: string | null;
  fecha: string;
  pagadoValidado: number;
  pendiente: number;
  saldo: number;
  sugerido: boolean;
}

export interface FilaPrecuadre {
  cuentaId: string;
  nombre: string;
  metodo: string;
  validado: number;
  porAprobar: number;
  debiaLlegar: number;
  montoBanco: number | null;
  diferencia: number | null;
  lectura: string;
}

export interface Precuadre {
  periodo: string;
  dias: string[];
  kpis: { validado: number; saldoPorAprobar: number; saldoCuentaNoRegistrada: number; debiaLlegar: number; diferenciaBancos: number | null };
  filas: FilaPrecuadre[];
  porTipo: { tipo: string; total: number }[];
  aviso: string;
}

export interface Yo {
  canValidate: boolean;
  isAdmin: boolean;
  nombre: string;
  rol: string;
}

export interface Avisos {
  rechazos: { id: string; fecha: string; texto: string }[];
  pendientesViejos: number;
  textoPendientesViejos: string | null;
}

export interface FiltrosLista {
  estado: EstadoPago;
  cuenta?: string;
  origen?: string;
  revision?: string;
  q?: string;
  page?: number;
  desde?: string;
  hasta?: string;
  /** 1: el efectivo de ruta por validar sale como rendición y no pedido por pedido. */
  rendiciones?: 1;
}

/** Texto del 409 (PAYMENT_PROOF_DUPLICATE) o del error genérico para mostrar al usuario. */
export function mensajeError(e: unknown, fallback: string): string {
  const data = (e as { response?: { data?: { message?: unknown } } })?.response?.data;
  const m = data?.message;
  if (typeof m === "string") return m;
  if (Array.isArray(m)) return m.join(" ");
  return fallback;
}

export function esImagenRepetida(e: unknown): boolean {
  const r = (e as { response?: { status?: number; data?: { code?: string } } })?.response;
  return r?.status === 409 && r?.data?.code === "PAYMENT_PROOF_DUPLICATE";
}

export const validarPagosService = {
  yo: async () => (await axiosAuth.get<Yo>(`${BASE}/yo`)).data,
  lista: async (f: FiltrosLista) =>
    (await axiosAuth.get<{ items: PagoFinanzas[]; total: number; page: number; pageSize: number }>(`${BASE}/pagos`, { params: f })).data,
  resumen: async (rendiciones?: 1) =>
    (await axiosAuth.get<ResumenPagos>(`${BASE}/pagos/resumen`, { params: { rendiciones } })).data,
  rendiciones: async () =>
    (await axiosAuth.get<{ items: Rendicion[]; porRendir: PorRendir[] }>(`${BASE}/rendiciones`)).data,
  aprobarRendicion: async (id: string, correccion?: { monto: number; nota: string }) =>
    (await axiosAuth.post(`${BASE}/rendiciones/${id}/aprobar`, correccion ?? {})).data,
  rechazarRendicion: async (id: string, motivo: string) =>
    (await axiosAuth.post(`${BASE}/rendiciones/${id}/rechazar`, { motivo })).data,
  detalle: async (id: string) => (await axiosAuth.get<PagoFinanzas>(`${BASE}/pagos/${id}`)).data,
  aprobar: async (id: string) => (await axiosAuth.post<PagoFinanzas>(`${BASE}/pagos/${id}/aprobar`)).data,
  rechazar: async (id: string, motivo: MotivoRechazo, nota?: string) =>
    (await axiosAuth.post<PagoFinanzas>(`${BASE}/pagos/${id}/rechazar`, { motivo, nota })).data,
  corregirMonto: async (id: string, monto: number, motivo: string) =>
    (await axiosAuth.patch<PagoFinanzas>(`${BASE}/pagos/${id}/monto`, { monto, nota: motivo })).data,
  revertir: async (id: string) => (await axiosAuth.post<PagoFinanzas>(`${BASE}/pagos/${id}/revertir`)).data,
  aprobarLote: async (ids: string[]) =>
    (await axiosAuth.post<{ aprobados: { id: string; monto: number }[]; fallidos: { id: string; motivo: string }[] }>(`${BASE}/pagos/aprobar-lote`, { ids })).data,
  buscarPedidos: async (q: string) => (await axiosAuth.get<PedidoBusqueda[]>(`${BASE}/pedidos/buscar`, { params: { q } })).data,
  checkOp: async (metodo: string, nro: string) =>
    (await axiosAuth.get<{ available: boolean; message: string | null; warning?: string | null }>(`${BASE}/pagos/check-op`, { params: { metodo, nro } })).data,
  registrar: async (form: FormData) => (await axiosAuth.post<PagoFinanzas>(`${BASE}/pagos`, form)).data,
  registrarVoucher: async (form: FormData) => (await axiosAuth.post<PagoFinanzas>(`${BASE}/vouchers`, form)).data,
  cuentas: async () => (await axiosAuth.get<CuentaTienda[]>(`${BASE}/cuentas`)).data,
  crearCuenta: async (b: { metodo: string; numero: string; alias?: string; titular?: string }) =>
    (await axiosAuth.post<CuentaTienda>(`${BASE}/cuentas`, b)).data,
  editarCuenta: async (id: string, b: { alias: string; titular?: string }) =>
    (await axiosAuth.patch<CuentaTienda>(`${BASE}/cuentas/${id}`, b)).data,
  desactivarCuenta: async (id: string) => (await axiosAuth.patch(`${BASE}/cuentas/${id}/desactivar`)).data,
  precuadre: async (periodo: string) => (await axiosAuth.get<Precuadre>(`${BASE}/precuadre`, { params: { periodo } })).data,
  guardarPrecuadre: async (b: { fecha: string; cuentaId: string; montoBanco: number | null }) =>
    (await axiosAuth.put(`${BASE}/precuadre`, b)).data,
  avisos: async () => (await axiosAuth.get<Avisos>(`${BASE}/avisos`)).data,
  /** Excel con TODOS los pagos de la pestaña según búsqueda y fechas. `null` = no hay ningún pago con esos filtros (204). */
  exportar: async (f: Pick<FiltrosLista, "estado" | "q" | "desde" | "hasta">): Promise<Blob | null> => {
    const r = await axiosAuth.get<Blob>(`${BASE}/pagos/export.xlsx`, { params: f, responseType: "blob" });
    return r.status === 204 ? null : r.data;
  },
};

function leerBlob(b: Blob): Promise<string> {
  if (typeof b.text === "function") return b.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error);
    r.readAsText(b);
  });
}

/** Como `mensajeError`, pero para descargas: con `responseType: "blob"` el cuerpo del error llega como Blob y hay que leerlo. */
export async function mensajeErrorArchivo(e: unknown, fallback: string): Promise<string> {
  const data = (e as { response?: { data?: unknown } })?.response?.data;
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    try {
      const texto = await leerBlob(data);
      const m = (JSON.parse(texto) as { message?: unknown })?.message;
      if (typeof m === "string") return m;
      if (Array.isArray(m)) return m.join(" ");
    } catch {
      /* cuerpo que no es JSON: se usa el texto por defecto */
    }
    return fallback;
  }
  return mensajeError(e, fallback);
}
