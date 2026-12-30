import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import {
  getPedidosCC,
  getUpsellRecords,
  PedidosCcFilters,
} from "@/services/atencionClienteService";
import { OrderHeader, OrderStatus } from "@/interfaces/IOrder";
import { CierreDiaFunnel, CierreDiaProductoRow, CierreDiaSinCosto } from "@/interfaces/ICierreDia";
import { writtenCost } from "@/lib/catalog/productCost";
import { IGV_RATE } from "@/lib/purchaseOrders";
import { getVariantCosts } from "@/services/purchasesService";
import { getInventoryRules } from "@/services/warehousesService";
import { EMPTY_FUNNEL } from "@/utils/cierreDiaFunnel";

/**
 * Todo lo "en vivo" del Cierre del Día — a diferencia del resto del módulo
 * (que se guarda manualmente), esto se calcula cruzando datos reales:
 *  - `getPedidosCC` (embudo real por pedido vía status/subEstadoCc)
 *  - el costo promedio de Inventario o, si falta, el escrito al crear el producto
 *    (ver `fetchSaleUnitCosts`)
 *  - `getUpsellRecords` para unidades/monto de upsell (por SKU y por pedido)
 *
 * Se usa para dos cosas con distinta unidad de conteo, calculadas en el mismo
 * recorrido de pedidos para no duplicar llamadas:
 *  - `rows`/`totals`: por PRODUCTO, embudo en unidades vendidas.
 *  - `byDay`: por DÍA, embudo en cantidad de PEDIDOS — es lo que autocompleta
 *    el Cierre del Día cuando todavía no se guardó manualmente.
 *
 * El bucket categoría no se incluye: el endpoint de variante no trae
 * categoría y resolverla exigiría otra llamada por producto (variante → producto
 * → categoría) que no se pudo probar contra el backend real.
 */

const DESPACHO_STATUSES: OrderStatus[] = ["ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO"];
const MAX_PAGES = 20; // resguardo ante paginación mal formada del backend

/**
 * subEstadoCc de los flujos Lima / Carrito abandonado — no son parte del
 * embudo COD y se excluyen del auto-completado. Ver comentario en
 * `getCierreDiaClosingData` sobre por qué NO se filtra por tipoGestion.
 */
const NON_COD_SUBESTADOS = new Set<string>([
  "entrega_lima",
  "carrito_sin_contactar",
  "carrito_contactado",
  "carrito_recuperado",
]);

/**
 * BUG CONFIRMADO (reportado: % Confirmados / Ingreso / % Neto siempre en 0,
 * todo cae en "por confirmar/anulados"): el supuesto original de este
 * mapeo era que `subEstadoCc` se queda en "confirmado" para siempre una vez
 * seteado. En la práctica, el flujo COD confirma un pedido llamando a
 * `/confirmar-despacho` (ver CcGestionPanel.tsx → "COD: transacción
 * completa → mueve a PREPARADO"), que mueve `order.status` a PREPARADO (y
 * de ahí a LLAMADO) — sin que `subEstadoCc` se quede en "confirmado"
 * (queda null/desactualizado una vez el pedido "gradúa" de Gestión CC a
 * Operaciones). Resultado: todo pedido ya confirmado y despachado por
 * Operaciones, que ya no tiene `subEstadoCc === "confirmado"`, no matcheaba
 * ninguna condición y caía en el default "porConfirmar".
 *
 * Fix: PREPARADO y LLAMADO (los dos estados de Operaciones posteriores a
 * PENDIENTE y anteriores a ASIGNADO_A_GUIA/EN_ENVIO, ver
 * ORDER_STATUS_FLOW en orders-status-flow.ts) también cuentan como
 * "confirmado", sin depender de `subEstadoCc`.
 */
export function mapOrderToFunnelBucket(
  order: Pick<OrderHeader, "status" | "subEstadoCc"> &
    Partial<Pick<OrderHeader, "commercialStage">>,
): keyof CierreDiaFunnel {
  // Financial/operative labels do not confirm a new opportunity.
  if (order.commercialStage === "LEAD") {
    if (order.subEstadoCc === "no_contesta") return "noContesta";
    if (order.subEstadoCc === "contactado") return "contactado";
    return "porConfirmar";
  }
  if (order.status === "ANULADO" || order.subEstadoCc === "anulado_cc")
    return "anulado";
  if (order.status === "ENTREGADO") return "entregado";
  if (DESPACHO_STATUSES.includes(order.status)) return "despachado";
  if (
    order.commercialStage === "SALE" ||
    order.subEstadoCc === "confirmado" ||
    order.status === "PREPARADO" ||
    order.status === "LLAMADO"
  ) {
    return "confirmado";
  }
  if (order.subEstadoCc === "no_contesta") return "noContesta";
  if (order.subEstadoCc === "contactado") return "contactado";
  return "porConfirmar";
}

function esFacturable(bucket: keyof CierreDiaFunnel): boolean {
  return (
    bucket === "confirmado" || bucket === "despachado" || bucket === "entregado"
  );
}

/** Convierte un ISO (UTC) a fecha local YYYY-MM-DD — mismo criterio que usan las vistas. */
function toLimaDateStr(iso: string): string {
  return new Date(new Date(iso).getTime() - 5 * 3600000)
    .toISOString()
    .slice(0, 10);
}

function toLocalDateStr(iso: string): string {
  const d = new Date(iso);
  const tz = d.getTimezoneOffset();
  return new Date(d.getTime() - tz * 60000).toISOString().slice(0, 10);
}

/** Límites ISO de un solo día local (para la vista Día). */
export function isoDayBounds(date: string): {
  startDate: string;
  endDate: string;
} {
  return {
    startDate: new Date(`${date}T00:00:00`).toISOString(),
    endDate: new Date(`${date}T23:59:59`).toISOString(),
  };
}

/** Límites ISO entre dos fechas YYYY-MM-DD (para Rango / Mes). */
export function isoRangeBounds(
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string } {
  return {
    startDate: new Date(`${startDate}T00:00:00`).toISOString(),
    endDate: new Date(`${endDate}T23:59:59`).toISOString(),
  };
}

async function fetchAllPedidosCC(
  filters: PedidosCcFilters,
): Promise<OrderHeader[]> {
  const limit = 200;
  let page = 1;
  let all: OrderHeader[] = [];
  while (page <= MAX_PAGES) {
    const res = await getPedidosCC({ ...filters, page, limit });
    all = all.concat(res.data);
    if (res.data.length === 0 || page >= res.totalPages) break;
    page += 1;
  }
  return all;
}

interface SaleUnitCosts {
  costs: Map<string, number>;
  failed: boolean;
}

/**
 * Costo por unidad de cada variante, para comparar con el ingreso, que incluye IGV:
 *  1. el promedio de Inventario; se guarda sin IGV, así que se le suma si la empresa está afecta. Un promedio 0
 *     guardado cuenta como 0, igual que en la ficha;
 *  2. si falta, el costo escrito al crear el producto, tal cual (no se sabe si incluye IGV);
 *  3. si tampoco hay, la variante no aparece: «sin costo», que no es lo mismo que 0.
 * Un rol que no puede leer promedios (403) sigue viendo el costo escrito. Con otro error no se usa el escrito (el
 * número cambiaría solo porque falló una llamada): queda lo ya leído y `failed` avisa que el resto no se pudo leer.
 */
async function fetchSaleUnitCosts(variantIds: string[]): Promise<SaleUnitCosts> {
  const costs = new Map<string, number>();
  if (variantIds.length === 0) return { costs, failed: false };
  try {
    const [averages, igvAffected] = await Promise.all([
      getVariantCosts(variantIds).catch((error) => {
        if (error?.response?.status === 403) return [];
        throw error;
      }),
      // Sin la regla se asume empresa afecta, igual que en Compras.
      getInventoryRules().then((rules) => rules.igvAffected !== false, () => true),
    ]);
    for (const { variantId, averageCost } of averages) {
      if (averageCost !== null) costs.set(variantId, averageCost * (igvAffected ? 1 + IGV_RATE : 1));
    }
    const missing = variantIds.filter((id) => !costs.has(id));
    if (missing.length > 0) {
      const { data } = await axiosAuth.post<Array<{ id: string; priceBase?: string | number; priceVta?: string | number }>>(
        `${process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products}/product-variant/multiple/by-ids`,
        { ids: missing, light: true },
      );
      for (const variant of data) {
        const cost = writtenCost(variant);
        if (cost !== null) costs.set(variant.id, cost);
      }
    }
    return { costs, failed: false };
  } catch (error) {
    console.error("No se pudo leer el costo de los productos del cierre", error);
    return { costs, failed: true };
  }
}

const roundCents = (value: number) => Math.round(value * 100) / 100;

/** Costo de un grupo de ventas por variante, y lo vendido que quedó sin costo o con costo 0. */
function costOfSales(
  sales: Iterable<[string, { unidades: number; ingreso: number }]>,
  { costs, failed }: SaleUnitCosts,
): { costo: number; sinCosto: CierreDiaSinCosto } {
  let costo = 0;
  const sinCosto: CierreDiaSinCosto = { productos: 0, ingreso: 0 };
  for (const [variantId, { unidades, ingreso }] of sales) {
    if (unidades === 0) continue;
    const unitCost = costs.get(variantId);
    if (!unitCost) {
      sinCosto.productos += 1;
      sinCosto.ingreso += ingreso;
      if (failed && unitCost === undefined) sinCosto.noLeido = true;
    } else {
      costo += unitCost * unidades;
    }
  }
  return { costo: roundCents(costo), sinCosto: { ...sinCosto, ingreso: roundCents(sinCosto.ingreso) } };
}

interface Accumulator {
  productVariantId: string;
  nombre: string;
  sku: string;
  buckets: CierreDiaFunnel;
  ingreso: number;
  unidadesFacturables: number; // unidades en confirmado+despachado+entregado — base del costo
}

interface DayAccumulator {
  buckets: CierreDiaFunnel; // cantidad de PEDIDOS por bucket (no unidades)
  ingreso: number;
  upsells: number;
  variantSales: Map<string, { unidades: number; ingreso: number }>; // lo facturable por variante — base del costo del día
}

export interface CierreDiaUpsellSummary {
  pedidosConfirmados: number;
  pedidosConUpsell: number;
  pctConversion: number;
  ingresoExtra: number;
  ticketSinUpsell: number;
  ticketConUpsell: number;
  pctIncremento: number;
}

/** Embudo + financiero de UN día, calculado en vivo a partir de pedidos reales. */
export interface CierreDiaDayTotals extends CierreDiaFunnel {
  date: string; // YYYY-MM-DD
  ingreso: number;
  /** Con IGV, igual que el ingreso. No incluye lo de `sinCosto`. */
  costo: number;
  sinCosto: CierreDiaSinCosto;
  upsells: number;
  /**
   * Pedidos CREADOS ese día (por order.created_at), sin importar su estado
   * actual. Es un cohorte distinto del embudo de arriba (bucketeado por
   * updated_at, ver comentario "BUG CONFIRMADO" más abajo): un pedido creado
   * el jueves y confirmado el viernes suma acá en jueves, pero su bucket
   * "confirmado" suma en viernes. Los dos números no tienen por qué coincidir.
   */
  pedidosIngresados: number;
}

export interface CierreDiaClosingData {
  rows: CierreDiaProductoRow[];
  totals: CierreDiaProductoRow;
  upsellSummary: CierreDiaUpsellSummary;
  byDay: CierreDiaDayTotals[]; // ordenado por fecha ascendente
}

/**
 * Trae y agrega todo lo que necesitan las secciones "en vivo" del Cierre del
 * Día (tabla de productos, resumen de upsell y auto-completado por día) para
 * un rango de fechas. `startDate`/`endDate` deben venir en ISO datetime (ver
 * `isoDayBounds` / `isoRangeBounds`).
 */
export async function getCierreDiaClosingData(
  storeId: string,
  startDate: string,
  endDate: string,
): Promise<CierreDiaClosingData> {
  // Ojo: NO se filtra por tipoGestion: "cod" acá. Un pedido confirmado deja
  // de estar "en gestión CC" (pasa a Operaciones con status PREPARADO en
  // adelante) y por eso el listado con tipoGestion=cod dejaba de traerlo —
  // eso hacía que "confirmados" nunca se contara. En su lugar se trae todo
  // el rango y se descartan a mano los pedidos de Lima/Carrito abandonado
  // (subEstadoCc en NON_COD_SUBESTADOS), que no son parte de este embudo.
  const [allOrders, upsell] = await Promise.all([
    fetchAllPedidosCC({
      storeId,
      startDate,
      endDate,
      dateBasis: "COMMERCIAL_EVENTS",
    }),
    getUpsellRecords(storeId, startDate, endDate).catch(() => null),
  ]);
  const orders = allOrders.filter(
    (o) =>
      (!o.subEstadoCc || !NON_COD_SUBESTADOS.has(o.subEstadoCc)) &&
      (o.commercialStage !== "SALE" ||
        o.commercialLead?.confirmationBasis === "SELLER"),
  );

  // The saved closing format has no currency field and labels amounts as PEN.
  // Never fill that format with mixed/unknown currencies or reinterpret history.
  const liveMoney = new Map<string, number>();
  for (const order of orders) {
    if (!esFacturable(mapOrderToFunnelBucket(order))) continue;
    const firstDate = order.commercialLead?.confirmedAt;
    if (
      order.commercialStage === "SALE" &&
      (!firstDate ||
        new Date(firstDate) < new Date(startDate) ||
        new Date(firstDate) > new Date(endDate))
    )
      continue;
    const currency = order.currency ?? "UNKNOWN";
    liveMoney.set(
      currency,
      (liveMoney.get(currency) ?? 0) + Number(order.grandTotal ?? 0),
    );
  }
  if ([...liveMoney.keys()].some((currency) => currency !== "PEN")) {
    const detail = [...liveMoney]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([currency, total]) =>
          `${currency === "UNKNOWN" ? "Sin moneda registrada" : currency}: ${total.toFixed(2)}`,
      )
      .join("; ");
    throw new Error(
      `El cálculo vivo de este cierre requiere importes en PEN. Hay ventas en otras monedas o sin moneda registrada (${detail}). Los cierres guardados se conservan como históricos; revisa cada moneda en los reportes de ventas antes de regularizar.`,
    );
  }

  const upsellBySku = new Map<string, number>();
  const upsellOrderNumbers = new Set<string>();
  let ingresoExtraUpsell = 0;
  upsell?.items.forEach((it) => {
    upsellBySku.set(it.sku, (upsellBySku.get(it.sku) ?? 0) + it.quantity);
    upsellOrderNumbers.add(it.orderNumber);
    ingresoExtraUpsell += it.subtotal;
  });

  const byVariant = new Map<string, Accumulator>();
  const byDayAcc = new Map<string, DayAccumulator>();
  const ingresadosByDay = new Map<string, number>();
  const confirmados: OrderHeader[] = [];

  for (const order of orders) {
    const bucket = mapOrderToFunnelBucket(order);
    const facturable = esFacturable(bucket);
    const commercialLead = (
      order as OrderHeader & {
        commercialLead?: {
          receivedAt?: string;
          updatedAt?: string;
          confirmedAt?: string | null;
        };
      }
    ).commercialLead;

    // "Pedidos Ingresados" del día: cohorte fijo por fecha de creación, no
    // se mueve aunque el pedido cambie de estado más adelante (a diferencia
    // del bucket del embudo, ver comentario BUG CONFIRMADO debajo).
    const receivedAt = order.commercialStage
      ? (commercialLead?.receivedAt ?? order.created_at)
      : order.created_at;
    const createdDate = order.commercialStage
      ? toLimaDateStr(receivedAt)
      : toLocalDateStr(receivedAt);
    if (
      !order.commercialStage ||
      (new Date(receivedAt) >= new Date(startDate) &&
        new Date(receivedAt) <= new Date(endDate))
    )
      ingresadosByDay.set(
        createdDate,
        (ingresadosByDay.get(createdDate) ?? 0) + 1,
      );

    // Históricos sin clasificación conservan updated_at como aproximación.
    // BUG CONFIRMADO: se usaba order.created_at acá, pero el bucket
    // (confirmado/despachado/etc.) refleja el ESTADO ACTUAL del pedido, no
    // su estado el día de creación — un pedido creado el jueves y confirmado
    // recién el viernes contaba como "confirmado" del jueves, y el cierre
    // del viernes no lo veía. OrderHeader no tiene un campo de fecha por
    // transición de estado (BACKEND GAP), así que se usa updated_at como
    // mejor aproximación disponible: coincide con la fecha del último
    // cambio de estado en la mayoría de los casos.
    // New classified sales retain their first confirmation date. Missing evidence
    // remains unknown instead of attributing a sale to its last edit or payment.
    const canonicalDate = commercialLead?.confirmedAt;
    if (order.commercialStage === "SALE" && facturable && !canonicalDate)
      continue;
    if (
      order.commercialStage === "SALE" &&
      facturable &&
      (new Date(canonicalDate!) < new Date(startDate) ||
        new Date(canonicalDate!) > new Date(endDate))
    )
      continue;
    if (facturable) confirmados.push(order);
    const orderDate = (order.commercialStage ? toLimaDateStr : toLocalDateStr)(
      order.commercialStage === "SALE" && facturable
        ? canonicalDate!
        : order.commercialStage === "LEAD"
          ? (commercialLead?.receivedAt ?? order.created_at)
          : (order.updated_at ?? order.created_at),
    );
    if (!byDayAcc.has(orderDate)) {
      byDayAcc.set(orderDate, {
        buckets: { ...EMPTY_FUNNEL },
        ingreso: 0,
        upsells: 0,
        variantSales: new Map(),
      });
    }
    const dayAcc = byDayAcc.get(orderDate)!;
    dayAcc.buckets[bucket] += 1; // conteo de PEDIDOS, no de unidades
    if (facturable) {
      // El ingreso del día se toma de OrderHeader.grandTotal (siempre viene
      // en la respuesta de este listado) y NO de sumar order.items[].subtotal
      // — así no depende de que el endpoint de Gestión CC traiga el detalle
      // de items, que puede venir vacío/parcial en listados paginados. El
      // desglose por producto (`rows`/`byVariant`, más abajo) sí necesita
      // items y se queda como estaba: solo afecta a la pestaña "Productos",
      // no al Ingreso/% Neto de Día/Rango/Mes.
      dayAcc.ingreso += Number(order.grandTotal ?? 0);
      if (upsellOrderNumbers.has(order.orderNumber)) dayAcc.upsells += 1;
    }

    for (const item of order.items ?? []) {
      const key = item.productVariantId;
      if (!byVariant.has(key)) {
        byVariant.set(key, {
          productVariantId: key,
          nombre: item.productName,
          sku: item.sku,
          buckets: { ...EMPTY_FUNNEL },
          ingreso: 0,
          unidadesFacturables: 0,
        });
      }
      const acc = byVariant.get(key)!;
      acc.buckets[bucket] += item.quantity;
      if (facturable) {
        acc.ingreso += Number(item.subtotal ?? 0);
        acc.unidadesFacturables += item.quantity;
        const sold = dayAcc.variantSales.get(key) ?? { unidades: 0, ingreso: 0 };
        dayAcc.variantSales.set(key, {
          unidades: sold.unidades + item.quantity,
          ingreso: sold.ingreso + Number(item.subtotal ?? 0),
        });
      }
    }
  }

  const variantIds = [...byVariant.keys()];
  // Solo lo vendido necesita costo: un producto que quedó en gestión o anulado no suma ni falta.
  const unitCosts = await fetchSaleUnitCosts(
    variantIds.filter((id) => byVariant.get(id)!.unidadesFacturables > 0),
  );

  const rows: CierreDiaProductoRow[] = variantIds
    .map((id) => {
      const acc = byVariant.get(id)!;
      const unitCost = acc.unidadesFacturables > 0 ? unitCosts.costs.get(id) : 0;
      const costo = unitCost === undefined ? null : roundCents(unitCost * acc.unidadesFacturables);
      // Vendido con costo 0: el margen saldría de 100 %, así que tampoco se muestra.
      const margen = costo === null || (unitCost === 0 && acc.unidadesFacturables > 0) ? null : acc.ingreso - costo;
      return {
        productVariantId: id,
        nombre: acc.nombre,
        sku: acc.sku,
        ...acc.buckets,
        upsell: upsellBySku.get(acc.sku) ?? 0,
        ingreso: acc.ingreso,
        costo,
        margen,
        pctMargen: margen === null ? null : acc.ingreso ? (margen / acc.ingreso) * 100 : 0,
      };
    })
    .sort((a, b) => b.ingreso - a.ingreso);

  const totals: CierreDiaProductoRow = rows.reduce(
    (acc, r) => ({
      ...acc,
      porConfirmar: acc.porConfirmar + r.porConfirmar,
      contactado: acc.contactado + r.contactado,
      noContesta: acc.noContesta + r.noContesta,
      confirmado: acc.confirmado + r.confirmado,
      despachado: acc.despachado + r.despachado,
      entregado: acc.entregado + r.entregado,
      anulado: acc.anulado + r.anulado,
      upsell: acc.upsell + r.upsell,
      ingreso: acc.ingreso + r.ingreso,
    }),
    {
      productVariantId: "TOTAL",
      nombre: "TOTAL",
      sku: "",
      ...EMPTY_FUNNEL,
      upsell: 0,
      ingreso: 0,
      costo: 0,
      margen: 0,
      pctMargen: 0,
    },
  );
  // El margen total sale solo de lo que tiene costo; lo que falta se avisa aparte (`sinCosto`).
  const soldByVariant = [...byVariant].map(
    ([id, acc]) => [id, { unidades: acc.unidadesFacturables, ingreso: acc.ingreso }] as [string, { unidades: number; ingreso: number }],
  );
  const { costo: costoTotal, sinCosto } = costOfSales(soldByVariant, unitCosts);
  const ingresoConCosto = totals.ingreso - sinCosto.ingreso;
  const nadaConCosto = sinCosto.productos > 0 && ![...unitCosts.costs.values()].some((cost) => cost > 0);
  totals.sinCosto = sinCosto;
  totals.costo = nadaConCosto && unitCosts.costs.size === 0 ? null : costoTotal;
  totals.margen = nadaConCosto ? null : ingresoConCosto - costoTotal;
  totals.pctMargen = nadaConCosto ? null : ingresoConCosto ? ((ingresoConCosto - costoTotal) / ingresoConCosto) * 100 : 0;

  // Unión de fechas de ambos mapas: un día puede tener pedidos ingresados
  // sin ningún cambio de estado ese mismo día (o viceversa), ya que cada uno
  // se agrupa por una fecha distinta (created_at vs. updated_at).
  const byDayDates = new Set([...byDayAcc.keys(), ...ingresadosByDay.keys()]);
  const byDay: CierreDiaDayTotals[] = [...byDayDates]
    .map((date) => {
      const acc = byDayAcc.get(date);
      return {
        date,
        ...(acc?.buckets ?? EMPTY_FUNNEL),
        ingreso: acc?.ingreso ?? 0,
        ...costOfSales(acc?.variantSales ?? [], unitCosts),
        upsells: acc?.upsells ?? 0,
        pedidosIngresados: ingresadosByDay.get(date) ?? 0,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const conUpsell = confirmados.filter((o) =>
    upsellOrderNumbers.has(o.orderNumber),
  );
  const sinUpsell = confirmados.filter(
    (o) => !upsellOrderNumbers.has(o.orderNumber),
  );
  const avgTicket = (list: OrderHeader[]) =>
    list.length
      ? list.reduce((s, o) => s + Number(o.grandTotal ?? 0), 0) / list.length
      : 0;
  const ticketSinUpsell = avgTicket(sinUpsell);
  const ticketConUpsell = avgTicket(conUpsell);

  const upsellSummary: CierreDiaUpsellSummary = {
    pedidosConfirmados: confirmados.length,
    pedidosConUpsell: conUpsell.length,
    pctConversion: confirmados.length
      ? (conUpsell.length / confirmados.length) * 100
      : 0,
    ingresoExtra: ingresoExtraUpsell,
    ticketSinUpsell,
    ticketConUpsell,
    pctIncremento: ticketSinUpsell
      ? ((ticketConUpsell - ticketSinUpsell) / ticketSinUpsell) * 100
      : 0,
  };

  return { rows, totals, upsellSummary, byDay };
}
