import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Módulo Equipo (cuotas, comisiones, campañas y notas al equipo). API de ms-ventas: /equipo/*.
// Lo abre la lista TEAM_MODULE_ACCESS_EMAILS de ms-ventas; el menú pregunta a GET /equipo/acceso (sin variable en Vercel).

export type EquipoMetrica =
  | "pedidos"
  | "facturacion"
  | "unidades"
  | "upsell"
  | "confirmaciones"
  | "devoluciones";
export type CampanaMetrica = EquipoMetrica | "despachos";
export type EquipoArea = "ventas" | "call" | "operaciones";
export type EstadoMeta = "sin_meta" | "completada" | "en_ruta" | "atencion" | "en_riesgo";
export type ComisionTipo = "pct_ventas" | "monto_pedido" | "pct_upsell" | "monto_confirmacion";
export type ComisionModo = "solo_meta" | "proporcional";
export type EquipoFuncion =
  | "venta_organica"
  | "upsell"
  | "confirmacion_call"
  | "despacho"
  | "gestion_guias";

export interface EquipoTotales {
  pedidos: number;
  facturacion: number;
  unidades: number;
  upsell: number;
  upsellMonto: number;
  confirmaciones: number;
  devoluciones: number;
}

export interface AvanceMetrica {
  metrica: EquipoMetrica;
  meta: number;
  valor: number;
  pct: number;
  cumple: boolean;
}

export interface MiembroResumen {
  userId: string;
  nombre: string;
  email: string | null;
  rol: string | null;
  area: EquipoArea;
  configurado: boolean;
  cuotasActivas: boolean;
  rankingVisible: boolean;
  comisionesActivas: boolean;
  funciones: string[];
  metricas: string[];
  metas: Partial<Record<EquipoMetrica, number>>;
  metricaPrincipal: EquipoMetrica;
  mes: EquipoTotales;
  hoy: EquipoTotales;
  ayer: EquipoTotales;
  semana: EquipoTotales;
  semanaPasada: EquipoTotales;
  serie7: number[];
  avances: AvanceMetrica[];
  avance: number | null;
  proyeccion: number | null;
  estado: EstadoMeta;
  necesitaPorDia: number | null;
  promedioDiario: number;
  comision: {
    monto: number;
    bruta: number;
    detalle: string;
    tipo: string | null;
    valor: number | null;
    modo: string;
  };
  comisionAprobada: { monto: number; aprobadaEl: string } | null;
  sinActividadHoy: boolean;
}

export interface ComisionFila {
  userId: string;
  nombre: string;
  rol: string | null;
  area: EquipoArea;
  monto: number;
  avance: number | null;
  detalle: string;
  aprobada?: boolean;
}

export interface EquipoResumen {
  hoy: string;
  periodo: string;
  kpis: {
    conMeta: number;
    miembros: number;
    completadas: number;
    promedio: number | null;
    enRiesgo: number;
    comisiones: number;
  };
  miembros: MiembroResumen[];
  porArea: Record<EquipoArea, MiembroResumen[]>;
  hoyEquipo: {
    pedidos: number;
    facturacion: number;
    confirmaciones: number;
    upsell: number;
    despachos: number;
    sinActividad: string[];
  };
  alertas: Array<{ tipo: "riesgo" | "exito" | "info"; texto: string }>;
  comisionesPendientes: ComisionFila[];
  comisiones: ComisionFila[];
}

export interface ColaboradorConfig {
  userId: string;
  userName: string | null;
  userEmail: string | null;
  roleLabel: string | null;
  area: string | null;
  cuotasActivas: boolean;
  rankingVisible: boolean;
  comisionesActivas: boolean;
  metricas: string[];
  funciones: string[];
  commissionType: string | null;
  commissionValue: number | null;
  commissionMode: string;
  updatedBy: string | null;
  updatedAt: string;
  metas: Partial<Record<EquipoMetrica, number>>;
}

export interface PersonaRef {
  userId: string;
  userName?: string;
  userEmail?: string;
  roleLabel?: string;
}

export interface GuardarColaboradorInput {
  periodo?: string;
  userName?: string;
  userEmail?: string;
  roleLabel?: string;
  area?: EquipoArea;
  cuotasActivas: boolean;
  rankingVisible: boolean;
  comisionesActivas: boolean;
  metricas: EquipoMetrica[];
  funciones: EquipoFuncion[];
  commissionType?: ComisionTipo;
  commissionValue?: number;
  commissionMode: ComisionModo;
  metas: Partial<Record<EquipoMetrica, number>>;
  aplicarA?: PersonaRef[];
}

export interface CambioHistorial {
  id: string;
  userId: string;
  userName: string | null;
  changedBy: string | null;
  changes: Array<{ campo: string; antes: unknown; despues: unknown }>;
  createdAt: string;
}

export type NotaTipo = "nota_meta" | "mensaje" | "alerta";
export type NotaAlcance = "todos" | "rol" | "persona";

export interface Nota {
  id: string;
  kind: NotaTipo;
  scope: NotaAlcance;
  scopeValue: string | null;
  recipients: Array<{ userId: string; nombre: string }>;
  message: string;
  channels: string[];
  whatsappStatus: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface NotaInput {
  kind: NotaTipo;
  scope: NotaAlcance;
  scopeValue?: string;
  recipients: Array<{ userId: string; nombre: string }>;
  message: string;
  channels: Array<"in_app" | "whatsapp">;
}

export type CampanaAlcance = "individual" | "equipo" | "ambos";
export type CampanaModo = "ranking" | "primero" | "todos";

export interface CampanaInput {
  name: string;
  startDate: string;
  endDate: string;
  metric: CampanaMetrica;
  scope: CampanaAlcance;
  winnerMode: CampanaModo;
  prizeType: "dinero" | "regalo";
  prizeAmount?: number;
  prizeDescription?: string;
  prizeApplies?: "ganador" | "top3" | "todos";
  goal?: number;
  teamGoal?: number;
  teamPrize?: string;
  participants: Array<{ userId: string; nombre: string; area?: string }>;
  note?: string;
}

export interface CampanaParticipante {
  userId: string;
  nombre: string;
  area?: string | null;
  valor: number;
  llegoEl: string | null;
  posicion: number;
  gana: boolean;
}

export interface Campana {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  metric: CampanaMetrica;
  scope: CampanaAlcance;
  winnerMode: CampanaModo;
  prizeType: "dinero" | "regalo";
  prizeAmount: number | null;
  prizeDescription: string | null;
  prizeApplies: "ganador" | "top3" | "todos" | null;
  goal: number | null;
  teamGoal: number | null;
  teamPrize: string | null;
  participants: Array<{ userId: string; nombre: string; area?: string | null }>;
  note: string | null;
  status: string;
  createdBy: string | null;
  createdAt: string;
  finishedAt: string | null;
  estado: "activa" | "proxima" | "historial";
  ranking: CampanaParticipante[];
  porPersonaDisponible: boolean;
  equipoValor: number;
  equipoPct: number | null;
  diasTotales: number;
  diasRestantes: number;
}

export interface MiResumen {
  hoy: string;
  periodo: string;
  previsualizando: boolean;
  yo: MiembroResumen;
  semana: {
    metrica: EquipoMetrica;
    dias: Array<{ dia: string; actual: number | null; anterior: number }>;
  };
  ranking: Array<{
    posicion: number;
    userId: string;
    nombre: string;
    avance: number | null;
    yo: boolean;
  }>;
  notas: Nota[];
  campanas: Campana[];
  historialComisiones: Array<{ periodo: string; monto: number; aprobadaEl: string }>;
}

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/equipo`;

export async function getEquipoAcceso(): Promise<{ userId: string; esAdmin: boolean }> {
  const { data } = await axiosAuth.get(`${base()}/acceso`);
  return data;
}

export async function getEquipoResumen(periodo?: string): Promise<EquipoResumen> {
  const { data } = await axiosAuth.get(`${base()}/resumen`, { params: { periodo } });
  return data;
}

export async function getColaboradores(
  periodo?: string,
): Promise<{ periodo: string; colaboradores: ColaboradorConfig[] }> {
  const { data } = await axiosAuth.get(`${base()}/colaboradores`, { params: { periodo } });
  return data;
}

export async function guardarColaborador(
  userId: string,
  input: GuardarColaboradorInput,
): Promise<{ guardados: number; periodo: string }> {
  const { data } = await axiosAuth.put(
    `${base()}/colaboradores/${encodeURIComponent(userId)}`,
    input,
  );
  return data;
}

export async function getHistorialCambios(): Promise<CambioHistorial[]> {
  const { data } = await axiosAuth.get(`${base()}/historial`);
  return data;
}

export async function getNotas(): Promise<Nota[]> {
  const { data } = await axiosAuth.get(`${base()}/notas`);
  return data;
}

export async function enviarNota(input: NotaInput): Promise<Nota> {
  const { data } = await axiosAuth.post(`${base()}/notas`, input);
  return data;
}

export async function getCampanas(): Promise<Campana[]> {
  const { data } = await axiosAuth.get(`${base()}/campanas`);
  return data;
}

export async function crearCampana(input: CampanaInput): Promise<Campana> {
  const { data } = await axiosAuth.post(`${base()}/campanas`, input);
  return data;
}

export async function terminarCampana(id: string): Promise<{ id: string; status: string }> {
  const { data } = await axiosAuth.post(`${base()}/campanas/${encodeURIComponent(id)}/terminar`);
  return data;
}

export async function aprobarComisiones(input: {
  periodo?: string;
  userIds?: string[];
}): Promise<{ aprobadas: number; periodo: string }> {
  const { data } = await axiosAuth.post(`${base()}/comisiones/aprobar`, input);
  return data;
}

export async function getMiResumen(params: {
  userId?: string;
  periodo?: string;
}): Promise<MiResumen> {
  const { data } = await axiosAuth.get(`${base()}/mi-resumen`, { params });
  return data;
}
