import type { CellValue, SheetColumn } from "@/lib/reports/excel";
import {
  type AddOnDeCliente,
  addOnsDeFila,
  type FilaAddOn,
  filasAddOns,
  mismoCodigo,
  type SunatUso,
  usoSeMide,
} from "./addons";
import type { ClientRow } from "./model";
import type { AdminOverview, PlatformUsage } from "./types";

// FEAT-37 T4-2 — la pestaña «Oportunidades» (tanda-4-diseno §8.6): qué add-ons tiene cada negocio que paga, cuáles no
// se cobran o no se usan, y qué se le puede vender a quién. Reglas puras sobre las filas de clientes y los datos ya
// calculados; cada add-on de cada cliente sale de `addOnsDeFila` (la misma regla que la ficha).

/** Un add-on de un cliente que paga. */
export interface ParAddOn {
  row: ClientRow;
  item: AddOnDeCliente;
}

/**
 * Una fila de «Add-ons de la red». En una fila «Próximamente» todo es null («—»). `loUsan` null = el uso no se puede
 * medir (no llegó, o el add-on no tiene uso medible).
 */
export interface FilaDeRed {
  fila: FilaAddOn;
  proximamente: boolean;
  clientes: number | null;
  /** Del total de clientes que pagan; null si no paga nadie. */
  porcentaje: number | null;
  loUsan: number | null;
  ingreso: number | null;
  negocios: string[];
}

/** Un add-on activo y con precio que un cliente que paga todavía no tiene. */
export interface Oportunidad {
  row: ClientRow;
  fila: FilaAddOn;
  /** El precio mensual del catálogo. */
  mrr: number;
}

export interface RedDeAddOns {
  /** Clientes que pagan (estado PAYING), por nombre. */
  pagan: ClientRow[];
  /** Cuántos de ellos tienen al menos un add-on vigente, y cuántos add-ons suman. */
  conAddOns: number;
  totalAddOns: number;
  /**
   * Cada add-on de cada cliente que paga que está a la venta: filas «Próximamente» y add-ons que el catálogo tiene
   * apagados (aunque el cliente los tenga: en la ficha se ven con su estado real) no entran.
   */
  pares: ParAddOn[];
  sinCobrar: ParAddOn[];
  noLoUsa: ParAddOn[];
  /** Algún cliente que paga tiene un add-on con uso medible cuyo uso no llegó: las dos listas pueden quedarse cortas. */
  usoSinDato: boolean;
  /** Lo mismo, pero solo entre quienes tienen ese add-on: «Paga y no lo usa» no puede afirmar que todo se usa. */
  usoSinDatoDeLosQueLoTienen: boolean;
  filas: FilaDeRed[];
  oportunidades: Oportunidad[];
  mrrPotencial: number;
}

export function armarRed({
  rows,
  catalogo,
  byAddOn,
  usage,
  sunat,
}: {
  rows: ClientRow[];
  catalogo: AdminOverview["addOnCatalog"];
  byAddOn: AdminOverview["byAddOn"];
  usage: PlatformUsage | null;
  sunat: SunatUso;
}): RedDeAddOns {
  const filas = filasAddOns(catalogo);
  const pagan = rows.filter((r) => r.state === "PAYING").sort((a, b) => a.name.localeCompare(b.name));
  const todos = pagan.flatMap((row) => addOnsDeFila(row, filas, usage, sunat).map((item) => ({ row, item })));
  // Un add-on apagado en el catálogo (un CRM o Agentes IA viejos) no es de la red a la venta: ni una lista, ni el KPI
  // «sin cobrar», ni el Excel. La fila apagada siempre está «Próximamente» para quien no la tiene.
  const pares = todos.filter((p) => p.item.fila.activo && p.item.estado !== "PROXIMAMENTE");

  const conAddOns = pagan.filter((r) => (r.client?.addOns.length ?? 0) > 0);
  const totalAddOns = conAddOns.reduce((n, r) => n + (r.client?.addOns.length ?? 0), 0);

  const oportunidades = todos
    .filter((p) => p.item.ofrecible)
    .map((p): Oportunidad => ({ row: p.row, fila: p.item.fila, mrr: p.item.fila.precioMes ?? 0 }))
    .sort((a, b) => b.mrr - a.mrr || a.row.name.localeCompare(b.row.name));

  return {
    pagan,
    conAddOns: conAddOns.length,
    totalAddOns,
    pares,
    sinCobrar: pares.filter((p) => p.item.estado === "SIN_COBRAR"),
    noLoUsa: pares.filter((p) => p.item.noLoUsa),
    usoSinDato: pares.some((p) => p.item.usoDesconocido),
    usoSinDatoDeLosQueLoTienen: pares.some((p) => p.item.usoDesconocido && p.item.tieneAddOn),
    filas: filas.map((fila) => filaDeRed(fila, pagan.length, byAddOn, todos)),
    oportunidades,
    mrrPotencial: oportunidades.reduce((suma, o) => suma + o.mrr, 0),
  };
}

function filaDeRed(fila: FilaAddOn, pagan: number, byAddOn: AdminOverview["byAddOn"], todos: ParAddOn[]): FilaDeRed {
  if (!fila.activo) {
    return { fila, proximamente: true, clientes: null, porcentaje: null, loUsan: null, ingreso: null, negocios: [] };
  }
  // El servidor solo trae los add-ons que alguien tiene: sin fila, nadie lo tiene.
  const resumen = byAddOn.find((b) => mismoCodigo(b.code, fila.code));
  const clientes = resumen?.customers ?? 0;
  const tienen = todos.filter((p) => p.item.fila.key === fila.key && p.item.tieneAddOn);

  // Si el uso de alguno de los que lo tienen no llegó, no se sabe cuántos lo usan (el uso llega para todos o para
  // ninguno). Sin ninguno, 0 de 0 es 0; un cliente sin empresa no tiene uso que medir y cuenta como que no lo usa.
  const sinMedir = !usoSeMide(fila.key) || tienen.some((p) => p.item.usoDesconocido);
  return {
    fila,
    proximamente: false,
    clientes,
    porcentaje: pagan > 0 ? clientes / pagan : null,
    loUsan: sinMedir ? null : tienen.filter((p) => (p.item.uso ?? 0) > 0).length,
    ingreso: resumen?.mrr ?? 0,
    negocios: tienen.map((p) => p.row.name),
  };
}

// --- Excel `addons_por_negocio` ---

export const COLUMNAS_EXCEL: SheetColumn[] = [
  { header: "Empresa", key: "empresa", width: 32 },
  { header: "Add-on", key: "addon", width: 26 },
  { header: "Contratado", key: "contratado", width: 12 },
  { header: "Cobro", key: "cobro", width: 12 },
  { header: "Lo usa", key: "loUsa", width: 10 },
  { header: "Uso real", key: "usoReal", width: 22 },
  { header: "Ingreso por mes", key: "ingreso", width: 16, numFmt: '"S/" #,##0.00' },
];

const COBRO: Partial<Record<AddOnDeCliente["estado"], string>> = { CONTRATADO: "Cobrado", SIN_COBRAR: "Sin cobrar" };

/** Una fila por cliente que paga y por add-on que se muestra: lo que tiene, si se cobra y si lo usa. */
export function filasExcel(pares: ParAddOn[]): Array<Record<string, CellValue>> {
  return pares.map(({ row, item }) => ({
    empresa: row.name,
    addon: item.fila.label,
    contratado: item.tieneAddOn ? "Sí" : "No",
    cobro: COBRO[item.estado] ?? "—",
    loUsa: item.uso === null ? "—" : item.uso > 0 ? "Sí" : "No",
    usoReal: item.usoTexto,
    ingreso: item.ingresoMes,
  }));
}
