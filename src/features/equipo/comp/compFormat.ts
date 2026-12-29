import type {
  AreaV2,
  CompConfig,
  CompOpciones,
  EstadoLiquidacion,
  KpiCfg,
  Operador,
  Regla,
  Tramo,
  Unidad,
} from "@/services/equipoCompService";

// Textos y valores por defecto de Comisiones v2 (mismos que el mockup de Joel y que comp.calc.ts de ms-ventas).

export const AREAS: AreaV2[] = ["ventas", "marketing", "operaciones", "courier"];

export const OPS_LABEL: Record<Operador, string> = {
  ">": "mayor a",
  ">=": "mayor o igual a",
  "<": "menor a",
  "=": "igual a",
};

const SUFIJO: Record<Unidad, string> = {
  "S/": "",
  "%": "%",
  ped: " ped",
  un: " un",
  lead: " leads",
  h: " h",
  d: " días",
  x: "x",
};

export const soles = (n: number | null | undefined) =>
  `S/ ${(Number(n) || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Monto en la moneda del colaborador (US$ o S/). */
export const dinero = (n: number | null | undefined, moneda?: string | null) =>
  `${moneda === "USD" ? "US$" : "S/"} ${(Number(n) || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const solesCorto = (n: number | null | undefined) =>
  `S/ ${(Number(n) || 0).toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;

/** Valor de un KPI con su unidad (S/ 1,200 · 95% · 200 ped). */
export function valorKpi(v: number | null | undefined, unidad: Unidad): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "sin dato";
  const dec = unidad === "S/" || unidad === "x" || unidad === "un" ? 2 : unidad === "%" ? 1 : 0;
  const n = Number(v).toLocaleString("es-PE", { maximumFractionDigits: dec });
  return unidad === "S/" ? `S/ ${n}` : `${n}${SUFIJO[unidad]}`;
}

export const ESTADO_LIQ: Record<
  EstadoLiquidacion,
  { label: string; variant: "info" | "warning" | "error" | "success" | "secondary" }
> = {
  estimada: { label: "Estimada", variant: "info" },
  por_aprobar: { label: "Por aprobar", variant: "warning" },
  observada: { label: "Observada", variant: "error" },
  aprobada: { label: "Aprobada", variant: "success" },
  pagada: { label: "Pagada", variant: "secondary" },
};

export const AJUSTE_TIPOS = [
  { id: "manual", label: "Ajuste manual" },
  { id: "premio", label: "Premio" },
  { id: "adelanto", label: "Adelanto (descuenta)" },
  { id: "devolucion", label: "Devolución (descuenta)" },
  { id: "descuento", label: "Descuento" },
] as const;

export const CONTRATOS = [
  { id: "planilla", label: "En planilla", detalle: "En planilla: genera EsSalud y provisiones." },
  {
    id: "directo",
    label: "Pago directo",
    detalle:
      "Pago directo sin planilla: sin EsSalud, provisiones ni retención; se paga el neto completo.",
  },
  {
    id: "rh",
    label: "Recibo por honorarios",
    detalle: "Recibo por honorarios: retención de 4ta si supera el mínimo.",
  },
  {
    id: "tercero",
    label: "Tercero con factura",
    detalle: "Tercero con factura: sin cargas; courier va a Envíos.",
  },
] as const;

/** Prefijo de dinero según la moneda del colaborador. */
export const simboloMoneda = (m?: string | null) => (m === "USD" ? "US$" : "S/");

export const ESCALA_DEFECTO: Tramo[] = [
  { min: 101, monto: 700 },
  { min: 100, monto: 500 },
  { min: 90, monto: 400 },
  { min: 80, monto: 350 },
  { min: 70, monto: 200 },
];

export const TOPES = [0, 110, 120, 130, 150];

export const PRESETS: Array<{ n: string; r: Regla }> = [
  {
    n: "Cero faltas injustificadas",
    r: { cond: "faltas_inj", op: ">", val: 0, ef: "pierde_todo", m: 0 },
  },
  {
    n: "Máx. 2 faltas justificadas",
    r: { cond: "faltas_jus", op: ">", val: 2, ef: "pierde_kpi", m: 0 },
  },
  { n: "Tardanzas descuentan", r: { cond: "tard", op: ">", val: 3, ef: "desc_pct", m: 20 } },
  { n: "Cobranza al 100%", r: { cond: "cobranza", op: "<", val: 100, ef: "pierde_vol", m: 0 } },
  { n: "Rechazo máximo", r: { cond: "rechazo", op: ">", val: 20, ef: "desc_pct", m: 30 } },
  { n: "Faltante de caja", r: { cond: "dif_caja", op: ">", val: 0, ef: "desc_dif", m: 0 } },
  {
    n: "% de entrega mínimo",
    r: { cond: "efect_entrega", op: "<", val: 80, ef: "desc_pct", m: 10 },
  },
  { n: "Mínimo 70% para cobrar", r: { cond: "cumpl", op: "<", val: 70, ef: "pierde_todo", m: 0 } },
];

const kpiVacio = (): KpiCfg => ({ on: false, meta: null, peso: 1, scope: "propio", tiendas: [] });

export function kpisVacios(op: CompOpciones): Record<string, KpiCfg> {
  return Object.fromEntries(Object.keys(op.kpis).map((k) => [k, kpiVacio()]));
}

export function configDefecto(op: CompOpciones, area: AreaV2 = "ventas"): CompConfig {
  const bases = op.areas[area].bases;
  const base = bases[bases.length - 1];
  return {
    area,
    cargo: "",
    contrato: "planilla",
    moneda: "PEN",
    tiendasTrab: [],
    conc: {},
    basico: { on: true, monto: 1130 },
    comp: { kpi: false, unidad: false, vol: false, pct: false },
    calc: "simple",
    tope: 0,
    kpis: kpisVacios(op),
    tramos: ESCALA_DEFECTO.map((t) => ({ ...t })),
    unidad: {
      base,
      monto: 0,
      adic: 0,
      upTipo: "pct",
      upVal: 0,
      minN: 0,
      porZona: false,
      zonas: [],
      ex: { rech: 0, recojo: 0, express: 0, pctCod: 0 },
    },
    vol: { base, tramos: [] },
    pct: { pct: 0, scope: "tienda", tiendas: [] },
    rules: [{ ...PRESETS[0].r }],
    courier: null,
  };
}

/** KPIs con meta; `s` = se mide sobre toda la tienda. */
function K(
  op: CompOpciones,
  metas: Record<string, number | { m: number; s: "tienda" }>,
): Record<string, KpiCfg> {
  const out = kpisVacios(op);
  for (const [k, v] of Object.entries(metas)) {
    if (!out[k]) continue;
    const m = typeof v === "number" ? v : v.m;
    out[k] = { ...out[k], on: true, meta: m, scope: typeof v === "number" ? "propio" : v.s };
  }
  return out;
}

const T = (pares: Array<[number, number]>): Tramo[] =>
  pares.map(([min, monto]) => ({ min, monto }));

export interface Plantilla {
  nombre: string;
  detalle: string;
  aplicar: (c: CompConfig, op: CompOpciones) => CompConfig;
}

export const PLANTILLAS: Record<AreaV2, Plantilla[]> = {
  ventas: [
    {
      nombre: "Vendedora por KPIs",
      detalle:
        "Básico + bono por cumplimiento (ventas, pedidos, EE, ticket, CPO, ticket mínimo). Escala 70→S/200 … 101→S/700. Cero faltas injustificadas.",
      aplicar: (c, op) => ({
        ...c,
        basico: { on: true, monto: 1130 },
        comp: { kpi: true, unidad: false, vol: false, pct: false },
        kpis: K(op, { ventas: 27000, pedidos: 200, ee: 95, tprom: 1.4, cpo: 20, tmin: 120 }),
        tramos: ESCALA_DEFECTO.map((t) => ({ ...t })),
        rules: [{ ...PRESETS[0].r }, { ...PRESETS[1].r }],
      }),
    },
    {
      nombre: "Vendedora solo comisión",
      detalle:
        "Sin básico. S/ 4 por pedido entregado + S/ 2 por producto adicional + 10% del upsell.",
      aplicar: (c) => ({
        ...c,
        basico: { on: false, monto: 0 },
        comp: { kpi: false, unidad: true, vol: false, pct: false },
        unidad: {
          ...c.unidad,
          base: "entregado",
          monto: 4,
          adic: 2,
          upTipo: "pct",
          upVal: 10,
          minN: 0,
        },
        rules: [],
      }),
    },
  ],
  marketing: [
    {
      nombre: "Trafficker",
      detalle:
        "Básico + bono por KPIs de toda la tienda (facturación, leads de Shopify, costo por lead, ROAS) + 0.3% de la facturación.",
      aplicar: (c, op) => ({
        ...c,
        basico: { on: true, monto: 1500 },
        comp: { kpi: true, unidad: false, vol: false, pct: true },
        kpis: K(op, {
          fact_tienda: { m: 200000, s: "tienda" },
          leads: { m: 1800, s: "tienda" },
          cpa: { m: 10, s: "tienda" },
          roas: { m: 4, s: "tienda" },
        }),
        tramos: T([
          [100, 600],
          [90, 400],
          [80, 250],
        ]),
        pct: { pct: 0.3, scope: "tienda", tiendas: [] },
        rules: [{ ...PRESETS[0].r }],
      }),
    },
    {
      nombre: "Marketing por facturación",
      detalle: "Solo % sobre la facturación de las tiendas que maneja.",
      aplicar: (c, op) => ({
        ...c,
        comp: { kpi: false, unidad: false, vol: false, pct: true },
        pct: { pct: 0.5, scope: "parcial", tiendas: op.tiendas.slice(0, 1).map((t) => t.id) },
      }),
    },
  ],
  operaciones: [
    {
      nombre: "Almacén y despacho",
      detalle:
        "Básico + bono por cumplimiento de despacho (despachados ÷ ingresados), tiempo de despacho, % en el día, errores y cobranza. Tardanzas descuentan.",
      aplicar: (c, op) => ({
        ...c,
        basico: { on: true, monto: 1130 },
        comp: { kpi: true, unidad: false, vol: false, pct: false },
        kpis: K(op, {
          cump_despacho: { m: 98, s: "tienda" },
          t_despacho: 24,
          a_tiempo: 90,
          errores: 1,
          cobranza: 100,
        }),
        tramos: T([
          [100, 500],
          [90, 400],
          [80, 250],
        ]),
        rules: [
          { cond: "faltas_inj", op: ">", val: 0, ef: "pierde_kpi", m: 0 },
          { ...PRESETS[2].r },
        ],
      }),
    },
  ],
  courier: [
    {
      nombre: "Motorizado con básico",
      detalle:
        "Básico + S/ 2 por entrega + bono por volumen (≥250 / ≥300) + bono por % de entrega, rechazo y cobranza. Cobranza al 100% o pierde volumen.",
      aplicar: (c, op) => ({
        ...c,
        basico: { on: true, monto: 900 },
        comp: { kpi: true, unidad: true, vol: true, pct: false },
        kpis: K(op, { efect_entrega: 90, rechazo: 15, cobranza: 100 }),
        tope: 120,
        tramos: T([
          [100, 150],
          [90, 80],
        ]),
        unidad: { ...c.unidad, base: "entregado", monto: 2, adic: 0, upVal: 0, minN: 0 },
        vol: {
          base: "entregado",
          tramos: T([
            [300, 200],
            [250, 100],
          ]),
        },
        rules: [{ ...PRESETS[3].r }, { ...PRESETS[5].r }],
      }),
    },
    {
      nombre: "Courier tercero (por entrega)",
      detalle:
        "Sin básico. S/ 5 por entrega + bono si pasa 200. Rechazo >20% descuenta 30%; faltante de caja se descuenta.",
      aplicar: (c) => ({
        ...c,
        basico: { on: false, monto: 0 },
        comp: { kpi: false, unidad: true, vol: true, pct: false },
        unidad: { ...c.unidad, base: "entregado", monto: 5, adic: 0, upVal: 0, minN: 0 },
        vol: { base: "entregado", tramos: T([[200, 80]]) },
        rules: [{ ...PRESETS[4].r }, { ...PRESETS[5].r }],
      }),
    },
  ],
};

/** Unidad de la condición (para el sufijo del valor). */
export function unidadCondicion(cond: string): Unidad {
  if (cond === "dif_caja") return "S/";
  if (["faltas_inj", "faltas_jus", "tard"].includes(cond)) return "d";
  return "%";
}

export const efectoConMonto = (ef: string) => ef === "desc_pct" || ef === "desc_monto";

export function textoRegla(r: Regla, op: CompOpciones): string {
  const u = unidadCondicion(r.cond);
  const val = u === "d" ? `${r.val}` : valorKpi(r.val, u);
  const ef =
    r.ef === "desc_pct"
      ? `descuenta ${r.m}% de la comisión`
      : r.ef === "desc_monto"
        ? `descuenta S/ ${r.m}`
        : (op.efectos[r.ef] ?? r.ef);
  return `Si ${(op.condiciones[r.cond] ?? r.cond).toLowerCase()} es ${OPS_LABEL[r.op]} ${val} → ${ef}`;
}

/** Métricas que puede usar un concepto o KPI propio (mismas claves que ms-ventas). */
export const METRICAS: Record<string, string> = {
  pedidos: "Pedidos entregados",
  ventas: "Facturación (S/)",
  confirmados: "Ventas confirmadas",
  leads: "Leads de Shopify",
  unidades: "Unidades vendidas",
  inversion: "Inversión publicitaria (S/)",
  despachados: "Pedidos despachados",
  ingresados: "Ingresados para despacho",
  entregas: "Entregas del courier",
  asignados: "Asignados al courier",
  recojos: "Recojos / cambios",
  manual: "Valor que se carga cada mes",
};

/** Texto corto de cómo paga un concepto propio (como en el mockup v7). */
export function conceptoTexto(k: { tipo: string; metr: string; remun: boolean }) {
  const m = (METRICAS[k.metr] ?? k.metr).toLowerCase();
  const base =
    k.tipo === "fijo"
      ? "Monto fijo al mes"
      : k.tipo === "unidad"
        ? `S/ por cada ${m}`
        : k.tipo === "pct"
          ? `% de ${m}`
          : "Descuento fijo";
  return `${base} · ${k.tipo === "fijo" || k.tipo === "desc" ? "fijo" : "variable"}${k.remun ? "" : " · no remunerativo"}`;
}
