import axiosAuth from "@/lib/axiosAuth";

/** Gestión COD v3 (FEAT-42): contrato de `cod/*` en ms-ventas. La empresa y el usuario salen del token. */
const COD = `${process.env.NEXT_PUBLIC_API_VENTAS}/cod`;

export type TipoEstadoCod = "entrada" | "gestion" | "ganado" | "perdido";
export type TipoSeguimiento = "tarde" | "dia" | "pago";
export type VistaCod = "mios" | "libres" | "equipo" | "agenda";
export type OrdenCod = "prioridad" | "recientes" | "antiguos";

export interface EstadoCod {
  id: string;
  codigo: string | null;
  nombre: string;
  tipo: TipoEstadoCod;
  color: string;
  orden: number;
  cuentaIntento: boolean;
  pideFecha: boolean;
  esSistema: boolean;
}

export interface TiendaCod { id: string; nombre: string; color: string | null; integraciones: string[] }

export interface ContextoCod {
  habilitado: true;
  usuarioId: string;
  nombre: string | null;
  rol: "gestor" | "asesora";
  tiendas: TiendaCod[];
  estados: EstadoCod[];
}

export interface SeguimientoLead { id: string; tipo: TipoSeguimiento; venceAt: string; nota: string | null }

export interface LeadCod {
  id: string;
  numero: string;
  externo: string | null;
  canal: string | null;
  tiendaId: string;
  llegoAt: string;
  abierto: boolean;
  tipo: TipoEstadoCod;
  estado: { id: string; nombre: string; color: string } | null;
  cliente: { nombre: string; telefono: string | null; departamento: string | null };
  faltan: string[];
  recurrente: { id: string; numero: string; estado: string } | null;
  items: { nombre: string; cantidad: number; upsell: boolean }[];
  total: number;
  pagado: number;
  porValidar: number;
  intentos: number;
  maxIntentos: number;
  asesora: { id: string; nombre: string } | null;
  reasignaciones: number;
  /** Cuándo pasa a otra asesora si nadie lo gestiona; null si no corre el reloj. */
  reasignaAt: string | null;
  confirmadoPor: string | null;
  seguimiento: SeguimientoLead | null;
}

export interface PaginaLeads { items: LeadCod[]; total: number; pagina: number; paginas: number }

export interface AsesoraEquipo {
  id: string;
  nombre: string;
  conectada: boolean;
  recibeLeads: boolean;
  abiertos: number;
  vencidos: number;
  seguimientosVencidos: number;
  confirmadosHoy: number;
  efectividadHoy: number;
}

export interface ResumenCod {
  kpis: {
    porGestionar: number; sinAsignar: number; vencidos: number; alertaVencidoH: number; agendaHoy: number; agendaVencidos: number;
    esperandoAdelanto: number; confirmadosHoy: number; gestionadosHoy: number; efectividadHoy: number; facturacionHoy: number; upsellHoy: number;
  };
  vistas: Partial<Record<VistaCod | "agendaVencidos", number>>;
  chips: { abiertos: number; confirmados: number; perdidos: number; estados: Record<string, number> };
  /** Leads abiertos de más de 30 días: no entran en la Bandeja salvo que se pidan. */
  anteriores: number;
  equipo: AsesoraEquipo[] | null;
  reparto: {
    modo: "auto" | "bandeja" | "manual"; reasignar: boolean; reasignarMin: number; reasignarDestino: "siguiente" | "sin_asignar";
    conectadas: string[]; ausente: boolean;
  };
  alertas: { total: number; items: { id: string; cliente: string; tipo: TipoSeguimiento; venceAt: string; asesora: string | null }[] };
  avisos: {
    /** Seguimientos que acaban de llegar a su hora: suenan una vez. */
    sonar: { id: string; cliente: string; tipo: TipoSeguimiento; venceAt: string; asesora: string | null }[];
    sinAsignar: number; pagosVencidos: number; pagoVenceH: number;
  };
}

export interface FiltroResumenCod { tienda?: string; vista?: VistaCod; asesora?: string; anteriores?: true }
export interface FiltroLeadsCod extends FiltroResumenCod { estado?: string; q?: string; orden?: OrdenCod; pagina?: number }

export interface ResultadoEstado { cambiados: number; cerrados: number; errores: { id: string; numero: string; motivo: string }[] }

export interface EventoCod { tipo: string; detalle: Record<string, unknown>; quien: string | null; at: string }
export interface ProductoFicha {
  id: string; variantId: string | null; nombre: string; variante: string | null; sku: string | null; cantidad: number; precio: number; subtotal: number;
  upsell: boolean; cambiada: boolean; imagen: string | null; agregadoPor: string | null;
}
export type MetodoPagoCod = "YAPE" | "PLIN" | "BCP" | "INTERBANK";
export interface PagoFicha {
  id: string; monto: number; metodo: string; operacion: string | null; comprobanteUrl: string | null; estado: "por_validar" | "validado" | "rechazado";
}
export type SeccionFicha = "datos" | "productos" | "pago" | "envio";
export interface FichaCod extends Omit<LeadCod, "cliente" | "items" | "faltan"> {
  tiendaNombre: string;
  cliente: {
    nombre: string; telefono: string | null; dni: string | null; departamento: string | null; provincia: string | null; distrito: string | null;
    direccion: string | null; referencia: string | null;
  };
  envio: {
    metodo: "agencia" | "domicilio" | "tienda"; courier: string | null; courierId: string | null; agencia: string | null; agenciaId: string | null;
    registro: string | null; fechaEntrega: string | null;
  };
  productos: ProductoFicha[];
  montos: { original: number; upsell: number; envio: number; total: number };
  pagos: PagoFicha[];
  checklist: { faltan: { seccion: SeccionFicha; etiqueta: string }[]; adelantoRequerido: number; adelantoPagado: number };
  sinAdelanto: string | null;
  /** Del más nuevo al más viejo. */
  historial: EventoCod[];
  puede: { gestionar: boolean; tomar: boolean; asignar: boolean; sinAdelanto: boolean; reabrir: boolean };
}
export type DatosCliente = Partial<Record<"nombre" | "telefono" | "dni" | "departamento" | "provincia" | "distrito" | "direccion" | "referencia", string>>;
export interface CambioEnvio {
  metodo?: "agencia" | "domicilio"; courierId?: string | null; agenciaId?: string | null; agencia?: string | null; registro?: string | null; fechaEntrega?: string | null;
}
export interface CourierCod { id: string; nombre: string; tipo: "shalom" | "olva" | "otro" }
export interface AgenciaCod { id: string; nombre: string; direccion: string; departamento: string; provincia: string; distrito: string }
export interface ProductoCod { variantId: string; nombre: string; variante: string | null; sku: string | null; precio: number; stock: number | null; imagen: string | null }
export interface VentaConfirmada { numero: string; vendedor: string; total: number; upsell: number }

export const getContextoCod = async (signal?: AbortSignal) =>
  (await axiosAuth.get<ContextoCod | { habilitado: false }>(`${COD}/contexto`, { signal })).data;
export const getLeadsCod = async (params: FiltroLeadsCod, signal?: AbortSignal) =>
  (await axiosAuth.get<PaginaLeads>(`${COD}/leads`, { params, signal })).data;
export const getResumenCod = async (params: FiltroResumenCod, signal?: AbortSignal) =>
  (await axiosAuth.get<ResumenCod>(`${COD}/resumen`, { params, signal })).data;
export const tomarLeadCod = async (id: string) => { await axiosAuth.post(`${COD}/leads/${id}/tomar`); };
export const asignarLeadsCod = async (ids: string[], asesoraId: string) =>
  (await axiosAuth.post<{ asignados: number; omitidos: number }>(`${COD}/leads/asignar`, { ids, asesoraId })).data;
export const cambiarEstadoLeadsCod = async (cuerpo: { ids: string[]; estadoId: string; nota?: string; venceAt?: string }) =>
  (await axiosAuth.post<ResultadoEstado>(`${COD}/leads/estado`, cuerpo)).data;
/** Sin `ausente`, solo mantiene «conectada». */
export const presenciaCod = async (ausente?: boolean) => { await axiosAuth.post(`${COD}/presencia`, ausente === undefined ? {} : { ausente }); };

/** Ficha del lead (T3). Cada acción devuelve la ficha como quedó; `confirmar`, el resumen de la venta. */
const LEAD = (id: string) => `${COD}/leads/${id}`;
export const getFichaCod = async (id: string, signal?: AbortSignal) => (await axiosAuth.get<FichaCod>(LEAD(id), { signal })).data;
export const guardarClienteCod = async (id: string, datos: DatosCliente) => (await axiosAuth.patch<FichaCod>(LEAD(id), datos)).data;
export const guardarEnvioCod = async (id: string, envio: CambioEnvio) => (await axiosAuth.patch<FichaCod>(`${LEAD(id)}/envio`, envio)).data;
export const agregarNotaCod = async (id: string, texto: string) => (await axiosAuth.post<FichaCod>(`${LEAD(id)}/notas`, { texto })).data;
export const agendarCod = async (id: string, cuerpo: { tipo: TipoSeguimiento; venceAt: string; nota?: string }) =>
  (await axiosAuth.post<FichaCod>(`${LEAD(id)}/seguimiento`, cuerpo)).data;
export const cerrarSeguimientoCod = async (id: string, estado: "hecho" | "cancelado") => (await axiosAuth.patch<FichaCod>(`${LEAD(id)}/seguimiento`, { estado })).data;
/** Solo anota que se le escribió: el mensaje sale por WhatsApp Web. */
export const anotarRecordatorioCod = async (id: string) => (await axiosAuth.post<FichaCod>(`${LEAD(id)}/recordatorio`)).data;
export const agregarItemCod = async (id: string, variantId: string, cantidad: number) => (await axiosAuth.post<FichaCod>(`${LEAD(id)}/items`, { variantId, cantidad })).data;
export const cambiarItemCod = async (id: string, itemId: string, cambio: { variantId?: string; cantidad?: number }) =>
  (await axiosAuth.patch<FichaCod>(`${LEAD(id)}/items/${itemId}`, cambio)).data;
export const quitarItemCod = async (id: string, itemId: string) => (await axiosAuth.delete<FichaCod>(`${LEAD(id)}/items/${itemId}`)).data;
/** Repetir `capturaId` no duplica el pago. */
export const registrarPagoCod = async (id: string, pago: { capturaId: string; monto: number; metodo: MetodoPagoCod; operacion: string; captura: File }) => {
  const cuerpo = new FormData();
  cuerpo.append("capturaId", pago.capturaId); cuerpo.append("monto", String(pago.monto)); cuerpo.append("metodo", pago.metodo);
  cuerpo.append("operacion", pago.operacion); cuerpo.append("file", pago.captura);
  return (await axiosAuth.post<FichaCod>(`${LEAD(id)}/pagos`, cuerpo)).data;
};
export const adjuntarCapturaCod = async (id: string, pagoId: string, captura: File) => {
  const cuerpo = new FormData();
  cuerpo.append("file", captura);
  return (await axiosAuth.post<FichaCod>(`${LEAD(id)}/pagos/${pagoId}/captura`, cuerpo)).data;
};
export const reabrirLeadCod = async (id: string) => (await axiosAuth.post<FichaCod>(`${LEAD(id)}/reabrir`)).data;
export const confirmarVentaCod = async (id: string, cuerpo: { totalEsperado: number; sinAdelantoMotivo?: string }) =>
  (await axiosAuth.post<VentaConfirmada>(`${LEAD(id)}/confirmar`, cuerpo)).data;
export const getProductosCod = async (id: string, q: string, signal?: AbortSignal) =>
  (await axiosAuth.get<ProductoCod[]>(`${LEAD(id)}/productos`, { params: { q }, signal })).data;
export const getVariantesCod = async (id: string, itemId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<ProductoCod[]>(`${LEAD(id)}/items/${itemId}/variantes`, { signal })).data;
export const getCouriersCod = async (signal?: AbortSignal) => (await axiosAuth.get<CourierCod[]>(`${COD}/couriers`, { signal })).data;
export const getAgenciasCod = async (params: { departamento?: string; provincia?: string }, signal?: AbortSignal) =>
  (await axiosAuth.get<AgenciaCod[]>(`${COD}/agencias`, { params, signal })).data;
export const getAsesorasCod = async (signal?: AbortSignal) => (await axiosAuth.get<{ id: string; nombre: string }[]>(`${COD}/asesoras`, { signal })).data;
