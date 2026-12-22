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
}

export interface FiltroResumenCod { tienda?: string; vista?: VistaCod; asesora?: string; anteriores?: true }
export interface FiltroLeadsCod extends FiltroResumenCod { estado?: string; q?: string; orden?: OrdenCod; pagina?: number }

export interface ResultadoEstado { cambiados: number; cerrados: number; errores: { id: string; numero: string; motivo: string }[] }

export const getContextoCod = async (signal?: AbortSignal) =>
  (await axiosAuth.get<ContextoCod | { habilitado: false }>(`${COD}/contexto`, { signal })).data;
export const getLeadsCod = async (params: FiltroLeadsCod, signal?: AbortSignal) =>
  (await axiosAuth.get<PaginaLeads>(`${COD}/leads`, { params, signal })).data;
export const getResumenCod = async (params: FiltroResumenCod, signal?: AbortSignal) =>
  (await axiosAuth.get<ResumenCod>(`${COD}/resumen`, { params, signal })).data;
export const tomarLeadCod = async (id: string) => { await axiosAuth.post(`${COD}/leads/${id}/tomar`); };
export const asignarLeadsCod = async (ids: string[], asesoraId: string) =>
  (await axiosAuth.post<{ asignados: number; omitidos: string[] }>(`${COD}/leads/asignar`, { ids, asesoraId })).data;
export const cambiarEstadoLeadsCod = async (cuerpo: { ids: string[]; estadoId: string; nota?: string; venceAt?: string }) =>
  (await axiosAuth.post<ResultadoEstado>(`${COD}/leads/estado`, cuerpo)).data;
/** Sin `ausente`, solo mantiene «conectada». */
export const presenciaCod = async (ausente?: boolean) => { await axiosAuth.post(`${COD}/presencia`, ausente === undefined ? {} : { ausente }); };
