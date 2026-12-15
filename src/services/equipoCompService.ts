import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Comisiones v2 del módulo Equipo (mockup POWIP_Comisiones_v2). API de ms-ventas: /equipo/comp/*.
// El cálculo vive en ms-ventas (comp.calc.ts); aquí solo viajan configuraciones y resultados.

export type AreaV2 = "ventas" | "marketing" | "operaciones" | "courier";
export type BaseUnidad = "vendido" | "confirmado" | "entregado" | "lead" | "despachado";
export type Unidad = "S/" | "%" | "ped" | "un" | "lead" | "h" | "d" | "x";
export type Alcance = "propio" | "tienda" | "parcial";
export type Operador = ">" | ">=" | "<" | "=";
export type AjusteTipo = "adelanto" | "devolucion" | "premio" | "manual";
export type EstadoLiquidacion = "estimada" | "por_aprobar" | "observada" | "aprobada" | "pagada";

export interface KpiDef {
  label: string;
  unidad: Unidad;
  dir: "up" | "down";
  agg?: "sum" | "avg" | "ratio";
  scope?: boolean;
  vol?: boolean;
  areas: AreaV2[];
  fuente: string;
}

export interface KpiCfg {
  on: boolean;
  meta: number | null;
  peso: number;
  scope: Alcance;
  tiendas: string[];
}

export interface Tramo {
  min: number;
  monto: number;
}

export interface Regla {
  cond: string;
  op: Operador;
  val: number;
  ef: string;
  m: number;
}

export interface Zona {
  z: string;
  monto: number;
}

export interface CompConfig {
  area: AreaV2;
  cargo: string;
  basico: { on: boolean; monto: number };
  comp: { kpi: boolean; unidad: boolean; vol: boolean; pct: boolean };
  calc: "simple" | "ponderado";
  tope: number;
  kpis: Record<string, KpiCfg>;
  tramos: Tramo[];
  unidad: {
    base: BaseUnidad;
    monto: number;
    adic: number;
    upTipo: "pct" | "monto";
    upVal: number;
    minN: number;
    porZona: boolean;
    zonas: Zona[];
  };
  vol: { base: BaseUnidad; tramos: Tramo[] };
  pct: { pct: number; scope: Alcance; tiendas: string[] };
  rules: Regla[];
  courier?: string | null;
}

export interface Asistencia {
  dias: number;
  aus: number;
  ausTipo: string;
  inj: number;
  jus: number;
  tard: number;
}

export interface Ajuste {
  l: string;
  v: number;
  tipo?: AjusteTipo;
  por?: string | null;
  en?: string | null;
}

export interface Reales {
  kpi: Record<string, number | null>;
  cnt: Record<string, number>;
  ventas: number;
  adic: number;
  upN: number;
  upMonto: number;
  rechMot?: Record<string, number> | null;
  dif_caja?: number | null;
  zonas?: Record<string, number>;
  transito?: number;
  sinLiquidar?: number;
}

export interface KpiFila {
  k: string;
  meta: number | null;
  metaEf: number | null;
  real: number | null;
  p: number | null;
}

export interface Resultado {
  fb: number;
  fm: number;
  basico: number;
  parts: { kpi: number; unidad: number; vol: number; pct: number };
  before: { kpi: number; unidad: number; vol: number; pct: number };
  kpiRows: KpiFila[];
  cumpl: number | null;
  tramo: Tramo | null;
  next: Tramo | null;
  uN: number;
  uOk: boolean;
  vN: number;
  vTramos: Array<Tramo & { orig: number }>;
  vTramo: Tramo | null;
  vNext: Tramo | null;
  pctBase: number;
  lines: Array<{ p: "kpi" | "unidad" | "vol" | "pct"; l: string; v: number | null }>;
  rulesHit: Array<{ i: number; txt: string; valor: number; lost: number }>;
  ded: number;
  bruto: number;
  topeAplicado: number;
  comision: number;
  ajustes: Ajuste[];
  ajTot: number;
  total: number;
}

export interface ReglasEmpresa {
  mes: "entrega" | "venta" | "confirmacion";
  transito: "siguiente" | "nunca";
  sinIgv: boolean;
  sinEnvio: boolean;
  netoDesc: boolean;
  excluir: {
    prueba: boolean;
    cancelados: boolean;
    duplicados: boolean;
    canje: boolean;
    cambio: boolean;
    reprog: boolean;
  };
  atrib: {
    venta: "registro" | "asignado" | "cupon";
    conf: "confirmo" | "vendedora";
    upsell: "agrego" | "vendedora";
    reasig: "original" | "final" | "mitad";
  };
  devolDesc: boolean;
  devolDias: number;
  upsellRev: boolean;
  motivosCuentan: string[];
  prorrateo: boolean;
  lab: number;
  ausMeta: boolean;
  bloqueoMeta: number;
  tope: number;
  adelantos: boolean;
  liquidado: boolean;
  observaciones: boolean;
  plazoAprob: number;
}

export interface CompOpciones {
  areas: Record<AreaV2, { label: string; unidad: string; bases: BaseUnidad[] }>;
  bases: Record<BaseUnidad, string>;
  kpis: Record<string, KpiDef>;
  condiciones: Record<string, string>;
  efectos: Record<string, string>;
  operadores: Operador[];
  motivosRechazo: Array<{ id: string; label: string }>;
  reglasDefecto: ReglasEmpresa;
  tiendas: Array<{ id: string; name: string }>;
  couriers: string[];
  periodoActual: string;
}

export interface CompColaborador {
  userId: string;
  userName: string;
  config: CompConfig;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface FilaLiquidacion {
  userId: string;
  userName: string;
  area: AreaV2;
  cargo: string;
  comoGana: string;
  estado: EstadoLiquidacion;
  asistencia: Asistencia;
  asistenciaConfirmada: boolean;
  ajustes: Ajuste[];
  observacion: string | null;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  config: CompConfig;
  real: Reales;
  resultado: Resultado;
  rechazoTotal: number | null;
  sinDato: string[];
}

export interface CompAlerta {
  tono: "amber" | "red" | "blue";
  titulo: string;
  detalle: string;
}

export interface LiquidacionMes {
  periodo: string;
  reglas: ReglasEmpresa;
  filas: FilaLiquidacion[];
  totales: {
    comisiones: number;
    porAprobar: number;
    reglasActivadas: number;
    basicos: number;
    planilla: number;
    aprobadas: number;
  };
  alertas: CompAlerta[];
}

export type MiLiquidacion =
  | { periodo: string; configurado: false }
  | {
      periodo: string;
      configurado: true;
      fila: FilaLiquidacion;
      reglas: ReglasEmpresa;
      puedeObservar: boolean;
    };

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/equipo/comp`;

export async function getCompOpciones(): Promise<CompOpciones> {
  const { data } = await axiosAuth.get(`${base()}/opciones`);
  return data;
}

export async function getCompReglas(): Promise<ReglasEmpresa> {
  const { data } = await axiosAuth.get(`${base()}/reglas`);
  return data;
}

export async function guardarCompReglas(reglas: ReglasEmpresa): Promise<ReglasEmpresa> {
  const { data } = await axiosAuth.put(`${base()}/reglas`, { reglas });
  return data;
}

export async function getCompColaboradores(): Promise<CompColaborador[]> {
  const { data } = await axiosAuth.get(`${base()}/colaboradores`);
  return data;
}

export async function guardarCompColaborador(
  userId: string,
  userName: string,
  config: CompConfig,
): Promise<{ userId: string; config: CompConfig }> {
  const { data } = await axiosAuth.put(`${base()}/colaboradores/${encodeURIComponent(userId)}`, {
    userName,
    config,
  });
  return data;
}

export async function quitarCompColaborador(userId: string): Promise<void> {
  await axiosAuth.delete(`${base()}/colaboradores/${encodeURIComponent(userId)}`);
}

export async function aplicarCondicionesArea(
  area: AreaV2,
  rules: Regla[],
): Promise<{ actualizados: number }> {
  const { data } = await axiosAuth.post(`${base()}/condiciones/aplicar-area`, { area, rules });
  return data;
}

export async function simularComp(
  userId: string,
  config: CompConfig,
  periodo?: string,
): Promise<{ periodo: string; fila: FilaLiquidacion }> {
  const { data } = await axiosAuth.post(`${base()}/simular`, { userId, config, periodo });
  return data;
}

export async function getLiquidacion(periodo: string): Promise<LiquidacionMes> {
  const { data } = await axiosAuth.get(`${base()}/liquidaciones`, { params: { periodo } });
  return data;
}

const fila = (periodo: string, userId: string) =>
  `${base()}/liquidaciones/${periodo}/${encodeURIComponent(userId)}`;

export async function guardarAsistencia(
  periodo: string,
  userId: string,
  asistencia: Asistencia,
): Promise<void> {
  await axiosAuth.put(`${fila(periodo, userId)}/asistencia`, asistencia);
}

export async function agregarAjuste(
  periodo: string,
  userId: string,
  ajuste: { motivo: string; monto: number; tipo: AjusteTipo },
): Promise<void> {
  await axiosAuth.post(`${fila(periodo, userId)}/ajustes`, ajuste);
}

export async function quitarAjuste(periodo: string, userId: string, indice: number): Promise<void> {
  await axiosAuth.delete(`${fila(periodo, userId)}/ajustes/${indice}`);
}

export async function aprobarLiquidaciones(
  periodo: string,
  userIds: string[],
): Promise<{ aprobadas: number }> {
  const { data } = await axiosAuth.post(`${base()}/liquidaciones/${periodo}/aprobar`, { userIds });
  return data;
}

export async function cambiarEstadoLiquidacion(
  periodo: string,
  userId: string,
  estado: "estimada" | "pagada",
): Promise<void> {
  await axiosAuth.put(`${fila(periodo, userId)}/estado`, { estado });
}

export async function getMiLiquidacion(periodo: string, userId?: string): Promise<MiLiquidacion> {
  const { data } = await axiosAuth.get(`${base()}/mi-liquidacion`, {
    params: { periodo, userId },
  });
  return data;
}

export async function observarMiLiquidacion(periodo: string, mensaje: string): Promise<void> {
  await axiosAuth.post(`${base()}/mi-liquidacion/${periodo}/observar`, { mensaje });
}
