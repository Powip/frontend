import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Comisiones v2 del módulo Equipo (mockup POWIP_Comisiones_v2). API de ms-ventas: /equipo/comp/*.
// El cálculo vive en ms-ventas (comp.calc.ts); aquí solo viajan configuraciones y resultados.

export type AreaV2 = "ventas" | "marketing" | "operaciones" | "courier";
export type BaseUnidad = "vendido" | "confirmado" | "entregado" | "lead" | "despachado";
export type Unidad = "S/" | "%" | "ped" | "un" | "lead" | "h" | "d" | "x";
export type Alcance = "propio" | "tienda" | "parcial";
export type Operador = ">" | ">=" | "<" | "=";
export type AjusteTipo = "adelanto" | "devolucion" | "premio" | "manual" | "descuento";
export type Contrato = "planilla" | "directo" | "rh" | "tercero";
export type Moneda = "PEN" | "USD";
export type Desde = "este" | "siguiente";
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
  custom?: boolean;
}

/** KPI propio del negocio (manual o fórmula de métricas de Powip). */
export interface KpiPropio {
  key: string;
  nombre: string;
  area: AreaV2;
  u: Unidad;
  dir: "up" | "down";
  fuente: "manual" | "formula";
  num: string;
  den: string;
}

/** Concepto de pago propio del negocio. */
export interface Concepto {
  id: string;
  nombre: string;
  area: AreaV2;
  tipo: "fijo" | "desc" | "unidad" | "pct";
  metr: string;
  remun: boolean;
  destino: "comision" | "basico";
  /** Monto (o %) que se propone al activarlo en un colaborador. */
  monto?: number;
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
  contrato: Contrato;
  moneda: Moneda;
  tiendasTrab: string[];
  conc: Record<string, { on: boolean; monto: number }>;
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
    ex: { rech: number; recojo: number; express: number; pctCod: number };
  };
  vol: { base: BaseUnidad; tramos: Tramo[] };
  pct: { pct: number; scope: Alcance; tiendas: string[] };
  rules: Regla[];
  courier?: string | null;
  /** Código de cupón de la vendedora (minúsculas). Cuenta si Reglas › bloque 4 atribuye la venta por cupón. */
  cupon?: string | null;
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
  destino?: "comision" | "basico";
  dias?: number | null;
  /** Pedido que volvió después de pagarse. Con `v` 0: se decidió no descontarlo. */
  retorno?: { orderId: string; orden: string; mesPagado: string };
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
  devueltos?: number;
  recojos?: number;
  express?: number;
  codCobrado?: number;
  man?: Record<string, number | null>;
  manQ?: Record<string, number | null>;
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
  parts: { kpi: number; unidad: number; vol: number; pct: number; otros?: number };
  before: { kpi: number; unidad: number; vol: number; pct: number; otros?: number };
  basExtra?: Array<{ l: string; v: number }>;
  noRem?: number;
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
  lines: Array<{ p: string; l: string; v: number | null }>;
  rulesHit: Array<{ i: number; txt: string; valor: number; lost: number }>;
  ded: number;
  bruto: number;
  topeAplicado: number;
  comision: number;
  ajustes: Ajuste[];
  ajTot: number;
  ajBasico?: number;
  ajComision?: number;
  total: number;
  moneda?: Moneda;
  totalSoles?: number;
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
    compartido: "completo" | "mitad";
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
  reparto: "ventas" | "pedidos" | "igual";
  provision: boolean;
  diaPago: number;
  regimen: "mype" | "pequena" | "general";
  essalud: number;
  cts: number;
  grati: number;
  ret4ta: number;
  ret4taMin: number;
  tc: number;
  renovacion: "copiar" | "esperar";
  planDesde: number;
  kpisPropios: KpiPropio[];
  conceptos: Concepto[];
  aprobadores: string[];
}

export interface CompRol {
  esAdmin: boolean;
  esAprobador: boolean;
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
  diaHoy?: number;
  rol?: CompRol;
}

export interface CompColaborador {
  userId: string;
  userName: string;
  config: CompConfig;
  /** Mes de la versión vigente; null = configuración anterior a las versiones por mes. */
  desde?: string | null;
  versiones?: string[];
  /** El mes pedido ya está aprobado o pagado para esta persona. */
  congelada?: boolean;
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
  observadaEn?: string | null;
  respuesta?: string | null;
  respondidoPor?: string | null;
  respondidoEn?: string | null;
  revertido?: { motivo: string; por: string | null; en: string | null } | null;
  autoAprobada?: boolean;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  pagadaEn?: string | null;
  config: CompConfig;
  configDesde?: string | null;
  real: Reales;
  resultado: Resultado;
  rechazoTotal: number | null;
  sinDato: string[];
  manual?: { man?: Record<string, number | null>; manQ?: Record<string, number | null> } | null;
  faltanManuales?: string[];
  proyeccion?: Proyeccion | null;
}

export interface Proyeccion {
  cumpl: number | null;
  tramo: Tramo | null;
  next: Tramo | null;
  faltaPts: number | null;
  comision: number;
  total: number;
  factor: number;
}

export interface CompAlerta {
  tono: "amber" | "red" | "blue";
  titulo: string;
  detalle: string;
}

export interface LiquidacionMes {
  periodo: string;
  actual?: string;
  abierto?: boolean;
  rol?: CompRol;
  reglas: ReglasEmpresa;
  filas: FilaLiquidacion[];
  totales: {
    comisiones: number;
    porAprobar: number;
    reglasActivadas: number;
    basicos: number;
    planilla: number;
    aprobadas: number;
    observadas?: number;
    proyeccionComisiones?: number | null;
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
      actual?: string;
      dia?: number;
      siguiente?: { periodo: string; publicada: boolean; planDesde: number };
      metasSiguiente?: Array<{
        k: string;
        label: string;
        meta: number | null;
        unidad: string;
        dir: string;
      }> | null;
      feedback?: Feedback[];
    };

export interface Feedback {
  id: string;
  userId: string;
  fecha: string;
  tipo: "reconocimiento" | "mejora" | "compromiso";
  texto: string;
  compromiso: string | null;
  vence: string | null;
  cumplido: boolean | null;
  visible: boolean;
  autor?: string | null;
  createdAt: string;
  semana?: number;
}

export interface CambioLog {
  id: string;
  userId: string | null;
  userName: string | null;
  periodo: string | null;
  tipo: string;
  campo: string | null;
  antes: string | null;
  despues: string | null;
  motivo: string | null;
  por: string | null;
  en: string;
}

export interface KpiResumen {
  k: string;
  label: string;
  unidad: string;
  dir: string;
  meta: number | null;
  real: number | null;
  p: number | null;
}

/** Resumen de un mes de una persona (Seguimiento, Mis meses e Historial por colaborador). */
export interface ResumenMes {
  estado: EstadoLiquidacion | "sin_datos";
  enCurso?: boolean;
  cumpl?: number | null;
  comision?: number;
  basico?: number;
  total?: number;
  reglas?: number;
  proyCumpl?: number | null;
  proyComision?: number | null;
  proyTotal?: number | null;
  componentes?: boolean;
  kpis?: KpiResumen[];
}

export interface HistorialColaborador {
  userId: string;
  userName: string;
  anio: number;
  actual: string;
  filas: Array<
    ResumenMes & {
      periodo: string;
      version: string | null;
      cambios: string[];
      igualA: string | null;
    }
  >;
  siguiente: {
    periodo: string;
    plan: string | null;
    publicadaEn: string | null;
    renovacion: "copiar" | "esperar";
    cambios: string[];
    metas: Array<{ k: string; label: string; meta: number | null }> | null;
  };
  cambios: CambioLog[] | null;
}

export interface MetaKpiFila {
  k: string;
  label: string;
  unidad: string;
  dir: string;
  vol: boolean;
  anterior: { meta: number | null; real: number | null; p: number | null } | null;
  actual: { meta: number | null; proyeccion: number | null };
  siguiente: number | null;
  vsActual: number | null;
}

export interface MetasMes {
  periodo: string;
  actual: string;
  anterior: string;
  plan: { status: string; publicadoPor: string | null; publicadoEn: string | null };
  renovacion: "copiar" | "esperar";
  planDesde: number;
  editable: boolean;
  filas: Array<{
    userId: string;
    userName: string;
    area: AreaV2;
    cargo: string;
    kpis: MetaKpiFila[];
  }>;
}

export interface SeguimientoFila {
  userId: string;
  userName: string;
  area: AreaV2;
  cargo: string;
  contrato: string;
  moneda: string;
  componentes: boolean;
  meses: Array<(ResumenMes & { periodo: string }) | null>;
  anio: {
    prom: number | null;
    bono: number;
    n: number;
    mesesCien: number;
    comisiones: number;
    basicos: number;
    total: number;
  };
}

export interface Seguimiento {
  anio: number;
  actual: string;
  dia: number;
  periodos: string[];
  tarjetas: {
    costo: number;
    basicos: number;
    comisiones: number;
    mejor: { userName: string; prom: number | null } | null;
    constante: { userName: string; bono: number; n: number } | null;
  };
  filas: SeguimientoFila[];
  costoPorMes: Array<{ periodo: string; basicos: number; comisiones: number; enCurso: boolean }>;
  semana: Array<{
    userId: string;
    userName: string;
    semanas: Array<{ semana: number; dia: number; enCurso: boolean; valor: number | null }>;
    kpi: boolean;
    ritmo: {
      label: string;
      k: string | null;
      porDia: number;
      necesita: number | null;
      proyeccion: number;
    } | null;
    estado: "asegurado" | "en_camino" | "en_riesgo" | null;
  }>;
  feedback: Feedback[];
}

export interface AsientoAdmin {
  userId: string;
  nombre: string;
  dest: string;
  grupo: "fijo" | "var";
  concepto: string;
  tienda: string;
  tiendaNombre: string;
  monto: number;
  caja: boolean;
  estado: string;
}

export interface CostoEquipo {
  comisiones: number;
  fleteEquipo: number;
  porPedido: number | null;
  semaforo: "verde" | "ambar" | "rojo" | null;
}

export interface AdministracionEquipo {
  periodo: string;
  actual: string;
  abierto: boolean;
  provision: boolean;
  diaPago: number;
  nota: string;
  tiendas: Array<{ id: string; name: string }>;
  tienda: string | null;
  asientos: AsientoAdmin[];
  porCategoria: Array<{ dest: string; grupo: string; delMes: number; periodo: number }>;
  dias: { transcurridos: number; delMes: number };
  cuentasPorPagar: Array<{
    userId: string;
    nombre: string;
    contrato: Contrato;
    contratoLabel: string;
    moneda: Moneda;
    total: number;
    adelantos: number;
    retencion: number;
    neto: number;
    essalud: number;
    estado: string;
    pagada: boolean;
    puedePagar: boolean;
  }>;
  essalud: number;
  retenciones: number;
  faltantes: Array<{ userId: string; userName: string; monto: number }>;
  envios: {
    entregados: number;
    entregadosEquipo: number;
    fleteEquipo: number;
    fleteExterno: number | null;
  };
  costoEquipo: CostoEquipo;
  resumen: Array<{
    periodo: string;
    planilla: number;
    comisiones: number;
    fleteEquipo: number;
    estimado: boolean;
  }>;
}

export type DashboardEquipo =
  | { visible: false; periodo: string }
  | {
      visible: true;
      periodo: string;
      dia: number;
      rol: CompRol;
      comisiones: { aHoy: number; proyectado: number; pctVentas: number | null };
      costoEquipo: CostoEquipo;
      pendientes: { periodo: string; n: number; plazo: number };
      enRiesgo: Array<{ userId: string; userName: string; area: AreaV2; proyCumpl: number | null }>;
      cerca: Array<{
        userId: string;
        userName: string;
        proyCumpl: number | null;
        faltaPts: number | null;
        siguiente: Tramo | null;
      }>;
      condiciones: Array<{ userId: string; userName: string; texto: string }>;
      compromisos: Array<{
        id: string;
        userId: string;
        userName: string;
        compromiso: string | null;
        vence: string | null;
        vencido: boolean;
      }>;
      top: Array<{ area: AreaV2; userId: string; userName: string; cumpl: number }>;
      catalogo: Record<string, string>;
    };

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/equipo/comp`;

export async function getCompOpciones(): Promise<CompOpciones> {
  const { data } = await axiosAuth.get(`${base()}/opciones`);
  return data;
}

export async function getCompRol(): Promise<CompRol & { userId: string }> {
  const { data } = await axiosAuth.get(`${base()}/rol`);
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

export interface PedidoPrueba {
  orderId: string;
  codigo: string | null;
  cliente: string | null;
  total: number;
  creado: string | null;
  marcadoPor: string | null;
  marcadoEn: string | null;
}

export interface PedidosPrueba {
  /** false si la base aún no tiene la tabla de pedidos de prueba. */
  disponible: boolean;
  pedidos: PedidoPrueba[];
}

/** Pedidos marcados como prueba: no cuentan para comisiones ni metas (Reglas › bloque 3). */
export async function getPedidosPrueba(): Promise<PedidosPrueba> {
  const { data } = await axiosAuth.get(`${base()}/pruebas`);
  return data;
}

/** Marca o desmarca un pedido como prueba por su código (solo el administrador). */
export async function marcarPedidoPrueba(codigo: string, prueba: boolean): Promise<PedidosPrueba> {
  const { data } = await axiosAuth.post(`${base()}/pruebas`, { codigo, prueba });
  return data;
}

export async function getCompColaboradores(periodo?: string): Promise<CompColaborador[]> {
  const { data } = await axiosAuth.get(`${base()}/colaboradores`, { params: { periodo } });
  return data;
}

export async function guardarCompColaborador(
  userId: string,
  userName: string,
  config: CompConfig,
  opciones: { desde?: Desde; motivo?: string } = {},
): Promise<{
  userId: string;
  config: CompConfig;
  desde: string;
  cambios?: string[];
  vueltaABorrador?: boolean;
}> {
  const { data } = await axiosAuth.put(`${base()}/colaboradores/${encodeURIComponent(userId)}`, {
    userName,
    config,
    ...opciones,
  });
  return data;
}

export async function aplicarConfig(body: {
  origen: string;
  destinos: string[];
  conMetas?: boolean;
  desde?: Desde;
}): Promise<{
  desde: string;
  actualizados: number;
  hechos: string[];
  saltados: Array<{ userName: string; motivo: string }>;
}> {
  const { data } = await axiosAuth.post(`${base()}/colaboradores/aplicar-config`, body);
  return data;
}

export async function getHistorialColaborador(
  userId?: string,
  anio?: number,
): Promise<HistorialColaborador> {
  const { data } = await axiosAuth.get(`${base()}/colaboradores/historial`, {
    params: { userId, anio },
  });
  return data;
}

export async function getHistorialComp(filtro: {
  userId?: string;
  tipo?: string;
  periodo?: string;
}): Promise<CambioLog[]> {
  const { data } = await axiosAuth.get(`${base()}/historial`, { params: filtro });
  return data;
}

export async function getMetas(periodo?: string): Promise<MetasMes> {
  const { data } = await axiosAuth.get(`${base()}/metas`, { params: { periodo } });
  return data;
}

export async function guardarMetas(
  periodo: string,
  cambios: Array<{ userId: string; k: string; meta: number | null }>,
  motivo?: string,
): Promise<{ actualizados: number; vueltaABorrador: boolean }> {
  const { data } = await axiosAuth.put(`${base()}/metas/${periodo}`, { cambios, motivo });
  return data;
}

export async function accionMetas(
  periodo: string,
  accion: "copiar" | "subir_pct" | "proyeccion",
  opciones: { pct?: number; area?: string } = {},
): Promise<{ actualizados: number }> {
  const { data } = await axiosAuth.post(`${base()}/metas/${periodo}/accion`, {
    accion,
    ...opciones,
  });
  return data;
}

export async function publicarMetas(periodo: string): Promise<void> {
  await axiosAuth.post(`${base()}/metas/${periodo}/publicar`);
}

export async function quitarCompColaborador(userId: string): Promise<void> {
  await axiosAuth.delete(`${base()}/colaboradores/${encodeURIComponent(userId)}`);
}

export async function aplicarCondicionesArea(
  area: AreaV2,
  rules: Regla[],
  desde?: Desde,
): Promise<{ actualizados: number }> {
  const { data } = await axiosAuth.post(`${base()}/condiciones/aplicar-area`, {
    area,
    rules,
    desde,
  });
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

/** Pedido que volvió después de pagarse su comisión. `monto` < 0 descuenta; > 0 devuelve un descuento. */
export interface RetornoPagado {
  userId: string;
  userName: string;
  orderId: string;
  orden: string;
  mesPagado: string;
  dias: number;
  monto: number;
  moneda: string;
  /** Por qué no se puede decidir en este mes. */
  bloqueo: string | null;
}

export async function getRetornosPagados(periodo: string): Promise<RetornoPagado[]> {
  const { data } = await axiosAuth.get<{ items: RetornoPagado[] }>(
    `${base()}/liquidaciones/${periodo}/retornos`,
  );
  return data.items;
}

export async function decidirRetornoPagado(
  periodo: string,
  r: Pick<RetornoPagado, "userId" | "orderId" | "mesPagado" | "monto">,
  accion: "ajustar" | "no_descontar",
): Promise<void> {
  const { orderId, mesPagado, monto } = r;
  await axiosAuth.post(`${fila(periodo, r.userId)}/retornos`, { orderId, mesPagado, monto, accion });
}

export async function agregarAjuste(
  periodo: string,
  userId: string,
  ajuste: { motivo: string; monto: number; tipo: AjusteTipo; destino?: "comision" | "basico" },
): Promise<void> {
  await axiosAuth.post(`${fila(periodo, userId)}/ajustes`, ajuste);
}

export async function quitarAjuste(periodo: string, userId: string, indice: number): Promise<void> {
  await axiosAuth.delete(`${fila(periodo, userId)}/ajustes/${indice}`);
}

export async function aprobarLiquidaciones(
  periodo: string,
  seleccion: { userIds?: string[]; area?: AreaV2; todas?: boolean },
): Promise<{ aprobadas: number }> {
  const { data } = await axiosAuth.post(`${base()}/liquidaciones/${periodo}/aprobar`, seleccion);
  return data;
}

export async function pagarLiquidacion(periodo: string, userId: string): Promise<void> {
  await axiosAuth.put(`${fila(periodo, userId)}/estado`, { estado: "pagada" });
}

export async function revertirLiquidacion(
  periodo: string,
  userId: string,
  motivo: string,
): Promise<void> {
  await axiosAuth.post(`${fila(periodo, userId)}/revertir`, { motivo });
}

export async function responderObservacion(
  periodo: string,
  userId: string,
  texto: string,
): Promise<void> {
  await axiosAuth.post(`${fila(periodo, userId)}/responder`, { texto });
}

export async function guardarManuales(
  periodo: string,
  userId: string,
  valores: { man?: Record<string, number | null>; manQ?: Record<string, number | null> },
): Promise<void> {
  await axiosAuth.put(`${fila(periodo, userId)}/manuales`, valores);
}

export interface ImportacionAsistencia {
  filas: Array<{ userId: string; nombre: string; asis: Asistencia }>;
  sinEmparejar: string[];
  bloqueadas: string[];
  aplicado: boolean;
}

export async function importarAsistencia(
  periodo: string,
  texto: string,
  aplicar: boolean,
): Promise<ImportacionAsistencia> {
  const { data } = await axiosAuth.post(`${base()}/liquidaciones/${periodo}/asistencia/importar`, {
    texto,
    aplicar,
  });
  return data;
}

/** Descarga un CSV de ms-ventas con el nombre que manda el servidor. */
async function descargarCsv(url: string, params: Record<string, unknown>, porDefecto: string) {
  const res = await axiosAuth.get(url, { params, responseType: "blob" });
  const cd = String(res.headers?.["content-disposition"] ?? "");
  const nombre = /filename="?([^";]+)"?/.exec(cd)?.[1] ?? porDefecto;
  const href = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
  return nombre;
}

export const exportarPlanilla = (periodo: string) =>
  descargarCsv(`${base()}/liquidaciones/${periodo}/exportar`, {}, `planilla_${periodo}.csv`);

export const exportarSeguimiento = (anio: number, area?: string) =>
  descargarCsv(`${base()}/seguimiento/exportar`, { anio, area }, `seguimiento_${anio}.csv`);

export async function getSeguimiento(anio?: number, area?: string): Promise<Seguimiento> {
  const { data } = await axiosAuth.get(`${base()}/seguimiento`, { params: { anio, area } });
  return data;
}

export async function getFeedback(userId?: string): Promise<Feedback[]> {
  const { data } = await axiosAuth.get(`${base()}/feedback`, { params: { userId } });
  return data;
}

export async function crearFeedback(body: {
  userId: string;
  tipo: Feedback["tipo"];
  texto: string;
  compromiso?: string;
  vence?: string;
  visible?: boolean;
  /** Día que representa la semana del feedback (por defecto hoy). */
  fecha?: string;
}): Promise<{ id: string }> {
  const { data } = await axiosAuth.post(`${base()}/feedback`, body);
  return data;
}

export async function actualizarFeedback(
  id: string,
  campos: { cumplido?: boolean; visible?: boolean },
): Promise<void> {
  await axiosAuth.patch(`${base()}/feedback/${encodeURIComponent(id)}`, campos);
}

export async function borrarFeedback(id: string): Promise<void> {
  await axiosAuth.delete(`${base()}/feedback/${encodeURIComponent(id)}`);
}

export async function getAdministracionEquipo(
  periodo?: string,
  tienda?: string,
): Promise<AdministracionEquipo> {
  const { data } = await axiosAuth.get(`${base()}/administracion`, {
    params: { periodo, tienda: tienda || undefined },
  });
  return data;
}

export async function getDashboardEquipo(): Promise<DashboardEquipo> {
  const { data } = await axiosAuth.get(`${base()}/dashboard`);
  return data;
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
