import { formatMoney } from "@/lib/purchaseOrders";
import { suggestedPurchaseHref } from "@/lib/suggestedPurchase";
import { formatVariantLabel } from "@/lib/variantAttributes";
import type {
  CourierReconciliationAlertItem,
  OldCourierClaimAlertItem,
  InventoryAlert,
  InventoryAlerts,
  LowStockAlertItem,
  OldInRouteAlertItem,
  OldReservationAlertItem,
  OutOfStockAlertItem,
  PendingReturnAlertItem,
  StuckOrderAlertItem,
  UncostedAlertItem,
  VariantStockAlertItem,
} from "@/services/inventoryReportsService";
import { formatYmd } from "./periods";

// FEAT-24 H10-D8 — alertas de inventario (mockup vAlertas): cada alerta con su
// tipo, el detalle y un enlace a la pantalla que la resuelve. Funciones puras.

export type AlertTone = "red" | "amber" | "slate";

export interface AlertRow {
  key: string;
  type: string;
  tone: AlertTone;
  title: string;
  description: string;
  href: string;
  action: string;
  /** FEAT-46 T2: pedido que se puede reintentar desde la misma fila. */
  retryOrderId?: string;
}

interface AlertMeta {
  title: string;
  tone: AlertTone;
  href: string;
  action: string;
  /** Qué significa y qué hacer, en una línea (encabezado del grupo). */
  hint?: string;
  /** Botón de «Y N más», cuando lleva a la pantalla general y no a corregir un ítem. */
  moreAction?: string;
}

/** FEAT-24 H8: Inventario › Couriers; con `almacen` abre ese almacén y con `reclamo`, el detalle del reclamo. */
export const COURIERS_HREF = "/inventario/couriers";
export function couriersHref(params: { inventoryId?: string | null; claimId?: string | null } = {}): string {
  const query = new URLSearchParams();
  if (params.inventoryId) query.set("almacen", params.inventoryId);
  if (params.claimId) query.set("reclamo", params.claimId);
  const text = query.toString();
  return text ? `${COURIERS_HREF}?${text}` : COURIERS_HREF;
}

export const ALERT_META: Record<string, AlertMeta> = {
  // FEAT-46 T2.
  pedidos_trabados: { title: "Pedido trabado", tone: "red", href: "/ventas", action: "Ver pedido", moreAction: "Ver ventas", hint: "Su último movimiento no llegó al inventario, así que el stock no está al día. Reintenta; si vuelve a aparecer, revisa los productos del pedido." },
  en_camino_viejos: { title: "En camino sin cerrar", tone: "amber", href: "/operaciones/pedidos", action: "Ver pedido", moreAction: "Ver pedidos", hint: "Llevan más de 15 días en camino. Márcalos como entregados o devueltos para que las ventas y el stock queden al día." },
  stock_negativo: { title: "Stock negativo", tone: "red", href: "/inventario/stock", action: "Ver movimientos", moreAction: "Ver stock", hint: "Salió más de lo que había registrado. Revisa los movimientos y corrige con un conteo o un ajuste." },
  vendido_sin_stock: { title: "Vendido sin stock", tone: "red", href: "/inventario/stock", action: "Ver movimientos", moreAction: "Ver stock", hint: "Hay más unidades reservadas en pedidos que en el almacén. Compra, traslada o ajusta el stock." },
  archivados_con_stock: { title: "Archivado con stock", tone: "amber", href: "/productos", action: "Abrir producto", moreAction: "Ver productos", hint: "Ya no se venden, pero todavía tienen unidades o reservas. Reactívalos o da de baja el stock." },
  sin_costo: { title: "Sin costo", tone: "slate", href: "/productos", action: "Poner costo", moreAction: "Ver productos", hint: "Tienen stock y no tienen costo: su ganancia y el valor del inventario salen mal." },
  sku_repetido: { title: "SKU repetido", tone: "slate", href: "/inventario/unificacion", action: "Unificar", hint: "Dos o más variantes comparten el mismo SKU. Únelas para que el stock y las ventas vayan a una sola." },
  bajo_minimo: { title: "Bajo mínimo", tone: "amber", href: "/compras", action: "Crear compra" },
  sin_stock_con_pedidos: { title: "Pedido sin stock", tone: "red", href: "/inventario/pedidos-sin-stock", action: "Gestionar" },
  reservas_viejas: { title: "Reserva vieja", tone: "amber", href: "/operaciones/pedidos", action: "Ver pedidos" },
  devoluciones_por_recibir: { title: "Devolución sin recibir", tone: "amber", href: "/inventario/recepciones", action: "Recibir" },
  sku_por_vincular: { title: "SKU por vincular", tone: "slate", href: "/inventario/unificacion", action: "Vincular" },
  lotes_por_vencer: { title: "Lotes por vencer", tone: "amber", href: "/inventario/alertas#vencimiento", action: "Ver vencimientos" },
  investigacion_vencida: { title: "Investigación vencida", tone: "slate", href: "/inventario/stock", action: "Revisar" },
  // FEAT-24 H8: conciliaciones con el courier y reclamos viejos, con enlace a Inventario › Couriers.
  conciliacion_courier_pendiente: { title: "Courier no cuadra", tone: "amber", href: COURIERS_HREF, action: "Conciliar" },
  reclamos_abiertos_viejos: { title: "Reclamo al courier sin cobrar", tone: "amber", href: COURIERS_HREF, action: "Ver reclamo" },
  packs_bajo_margen: { title: "Pack bajo margen", tone: "slate", href: "/productos", action: "Revisar pack" },
  // FEAT-24 H5-L: los dos llevan a «Vencimiento en dinero», en esta misma pantalla.
  lotes_vencidos_con_stock: { title: "Lote vencido con stock", tone: "red", href: "/inventario/alertas#vencimiento", action: "Ver vencimientos" },
};

const metaOf = (type: string): AlertMeta => ALERT_META[type] ?? { title: type, tone: "slate", href: "/inventario/stock", action: "Ver" };

/** Adónde lleva el botón: el atajo que trae la alerta (H13: «Bajo mínimo» → pedido sugerido) o la pantalla de su tipo. */
export function alertHref(alert: Pick<InventoryAlert, "type" | "action">): string {
  if (alert.action?.type === "suggested_purchase") return suggestedPurchaseHref(alert.action.params);
  return metaOf(alert.type).href;
}

const days = (value: number | null | undefined) => (value === null || value === undefined ? "" : value === 1 ? "1 día" : `${value} días`);

/** «Polo · Talla: M (POL-M)». */
function variantText(item: { productName?: string | null; sku?: string | null; attributes?: Record<string, string> | null }): string {
  const name = [item.productName || "Variante", formatVariantLabel(item.attributes ?? undefined)].filter(Boolean).join(" · ");
  return `${name}${item.sku ? ` (${item.sku})` : ""}`;
}

const reserved = (units: number) => `${units} ${units === 1 ? "reservada" : "reservadas"}`;

const movementsHref = (item: VariantStockAlertItem) =>
  `/inventario/movimientos?${new URLSearchParams({ variantId: item.variantId, q: item.productName || item.sku || "" })}`;
const productHref = (productId: string | null | undefined, tab?: string) =>
  productId ? `/productos/${encodeURIComponent(productId)}${tab ? `?tab=${tab}` : ""}` : "/productos";

/** Número legible del pedido: el que resolvió ventas o «Pedido». */
const orderText = (orderId: string, orderNumbers: Record<string, string>) => orderNumbers[orderId] ?? "Pedido";

interface RowsContext {
  orderNumbers: Record<string, string>;
  warehouseName: (id: string) => string;
  /** FEAT-24 H5-L: nombre de la variante (las alertas de lotes solo traen `variantId`). */
  variantName: (variantId: string) => string | undefined;
}

function rowsOf(alert: InventoryAlert, ctx: RowsContext): AlertRow[] {
  const meta = metaOf(alert.type);
  const href = alertHref(alert);
  const base = (key: string, description: string, overrides: Partial<AlertRow> = {}): AlertRow => ({
    key: `${alert.type}:${key}`,
    type: alert.type,
    tone: meta.tone,
    title: meta.title,
    description,
    href,
    action: meta.action,
    ...overrides,
  });
  switch (alert.type) {
    // FEAT-46 T2.
    case "pedidos_trabados":
      return (alert.items as StuckOrderAlertItem[]).map((item) => {
        const age = item.ageDays ? ` hace ${days(item.ageDays)}` : "";
        const number = item.orderNumber || "Pedido";
        return base(item.orderId, `${number}${item.inventoryId ? ` en ${ctx.warehouseName(item.inventoryId)}` : ""}: movimiento de stock sin aplicar${age}.`, {
          href: item.orderNumber ? `/ventas?search=${encodeURIComponent(item.orderNumber)}` : href,
          retryOrderId: item.orderId,
        });
      });
    case "en_camino_viejos":
      return (alert.items as OldInRouteAlertItem[]).map((item) => {
        const age = days(item.ageDays);
        return base(
          item.orderId,
          `${item.orderNumber || "Pedido"}${item.inventoryId ? ` de ${ctx.warehouseName(item.inventoryId)}` : ""}: ${item.orderStatus === "DESPACHADO" ? "despachado" : "en envío"}${age ? ` hace ${age}` : ""}.${item.stockOut ? "" : " Su stock todavía figura en el almacén."}`,
          { href: item.orderNumber ? `/ventas?search=${encodeURIComponent(item.orderNumber)}` : href },
        );
      });
    case "stock_negativo":
    case "vendido_sin_stock":
    case "archivados_con_stock":
      return (alert.items as VariantStockAlertItem[]).map((item) => {
        const detail =
          alert.type === "vendido_sin_stock"
            ? `${reserved(item.reserved)} y ${item.physical} en el almacén: ${item.reserved - item.physical === 1 ? "falta" : "faltan"} ${item.reserved - item.physical}`
            : `${item.physical} en el almacén${item.reserved ? `, ${reserved(item.reserved)}` : ""}`;
        return base(`${item.inventoryId}:${item.variantId}`, `${variantText(item)} en ${item.inventoryName || ctx.warehouseName(item.inventoryId)}: ${detail}.`, {
          href: alert.type === "archivados_con_stock" ? productHref(item.productId) : movementsHref(item),
        });
      });
    case "sin_costo":
      return (alert.items as UncostedAlertItem[]).map((item) =>
        base(item.variantId, `${variantText(item)}: ${item.quantity} und en stock sin costo.`, { href: productHref(item.productId, "variantes") }),
      );
    case "sku_repetido":
      return [base("total", `${alert.count} ${alert.count === 1 ? "variante tiene" : "variantes tienen"} un SKU que ya usa otra.`)];
    case "bajo_minimo":
      return (alert.items as LowStockAlertItem[]).map((item) => {
        const attributes = formatVariantLabel(item.attributes);
        const name = [item.productName || "Variante", attributes].filter(Boolean).join(" · ");
        const where = item.inventoryName || ctx.warehouseName(item.inventoryId);
        return base(
          `${item.inventoryId}:${item.variantId}`,
          `${name}${item.sku ? ` (${item.sku})` : ""} en ${where}: ${item.available} disponible, mínimo ${item.minStock}.`,
          item.outOfStock ? { title: "Agotado", tone: "red" } : {},
        );
      });
    case "sin_stock_con_pedidos":
      return (alert.items as OutOfStockAlertItem[]).map((item) => {
        const units = item.lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
        const age = days(item.ageDays);
        return base(item.orderId, `${orderText(item.orderId, ctx.orderNumbers)} en ${ctx.warehouseName(item.inventoryId)} espera ${units} und${age ? ` hace ${age}` : ""}.`);
      });
    case "reservas_viejas":
      return (alert.items as OldReservationAlertItem[]).map((item) => {
        const age = days(item.ageDays);
        const release = item.releasesAt ? ` Se libera sola el ${formatYmd(item.releasesAt)}.` : "";
        return base(item.orderId, `${orderText(item.orderId, ctx.orderNumbers)} tiene stock reservado sin despachar${age ? ` hace ${age}` : ""}.${release}`);
      });
    case "devoluciones_por_recibir":
      return (alert.items as PendingReturnAlertItem[]).map((item) => {
        const age = days(item.ageDays);
        return base(item.id, `${item.orderNumber || orderText(item.orderId, ctx.orderNumbers)} · ${item.units} und por recibir en ${ctx.warehouseName(item.inventoryId)}${age ? ` hace ${age}` : ""}.`);
      });
    case "conciliacion_courier_pendiente":
      return (alert.items as CourierReconciliationAlertItem[]).map((item) => {
        const age = days(item.ageDays);
        const surplus = item.surplusUnits > 0 ? `, sobran ${item.surplusUnits}` : "";
        return base(
          item.id,
          `${item.number} en ${ctx.warehouseName(item.inventoryId)}: ${item.unexplainedLines} SKU sin explicar (faltan ${item.shortageUnits} und${surplus})${age ? `, abierta hace ${age}` : ""}.`,
          { href: couriersHref({ inventoryId: item.inventoryId }) },
        );
      });
    case "reclamos_abiertos_viejos":
      return (alert.items as OldCourierClaimAlertItem[]).map((item) => {
        const age = days(item.ageDays);
        const amount = typeof item.value === "number" ? ` por ${formatMoney(item.value)}` : "";
        return base(
          item.id,
          `${item.number} (${item.status === "aceptado" ? "aceptado" : "abierto"}) en ${ctx.warehouseName(item.inventoryId)}: ${item.units} und${amount} sin cobrar${age ? ` hace ${age}` : ""}.`,
          { href: couriersHref({ inventoryId: item.inventoryId, claimId: item.id }) },
        );
      });
    case "sku_por_vincular":
      return [
        base(
          "total",
          `${alert.count} ${alert.count === 1 ? "SKU de tus canales no está unido" : "SKU de tus canales no están unidos"} a una variante de POWIP. Las ventas con esos SKU no reservan stock.`,
        ),
      ];
    // FEAT-24 H5-L: un renglón por lote y almacén.
    case "lotes_por_vencer":
      return (alert.items as LotAlertItem[]).map((item) => {
        const left = item.daysToExpiry === null || item.daysToExpiry === undefined ? "" : item.daysToExpiry <= 0 ? " vencen hoy" : ` vencen en ${days(item.daysToExpiry)}`;
        const blocked = item.status === "bloqueado" ? " (bloqueado)" : "";
        return base(
          `${item.lotId}:${item.inventoryId}`,
          `${lotWhat(item, ctx)}${blocked} en ${item.inventoryName || ctx.warehouseName(item.inventoryId)}: ${item.quantity} und${left}. Véndelo primero, trasládalo o haz una promoción.`,
        );
      });
    case "lotes_vencidos_con_stock":
      return (alert.items as LotAlertItem[]).map((item) => {
        const ago = item.daysToExpiry !== null && item.daysToExpiry !== undefined && item.daysToExpiry < 0 ? ` hace ${days(-item.daysToExpiry)}` : "";
        return base(
          `${item.lotId}:${item.inventoryId}`,
          `${lotWhat(item, ctx)} en ${item.inventoryName || ctx.warehouseName(item.inventoryId)}: ${item.quantity} und vencidas${ago}. No se despachan: registra la merma.`,
        );
      });
    default:
      return alert.count > 0 ? [base("total", `${alert.count} por revisar.`)] : [];
  }
}

/** Alertas que se cuentan en una sola fila, sin ítems. */
const SUMMARY_ALERTS = ["sku_por_vincular", "sku_repetido"];

export interface AlertGroup {
  type: string;
  title: string;
  tone: AlertTone;
  hint?: string;
  /** Aviso sin urgencia: no suma al total. */
  informative: boolean;
  count: number;
  rows: AlertRow[];
}

const TONE_ORDER: Record<AlertTone, number> = { red: 0, amber: 1, slate: 2 };

/** FEAT-46 T2 — las filas por tipo: lo urgente primero y los avisos al final (dentro, el orden del servidor). */
export function alertGroups(data: InventoryAlerts, ctx: Parameters<typeof alertRows>[1] = {}): AlertGroup[] {
  const rows = alertRows(data, ctx);
  return data.alerts
    .filter((alert) => alert.enabled && alert.count > 0)
    .map((alert) => {
      const { title, tone, hint } = metaOf(alert.type);
      return { type: alert.type, title, tone, hint, informative: alert.informative === true, count: alert.count, rows: rows.filter((row) => row.type === alert.type) };
    })
    .sort((a, b) => Number(a.informative) - Number(b.informative) || TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

/**
 * Filas de la lista: solo las alertas encendidas y con algo. Si una alerta tiene más de lo que trajo la lista
 * corta, una fila final dice cuántas faltan.
 */
export function alertRows(
  data: InventoryAlerts,
  ctx: { orderNumbers?: Record<string, string>; warehouseName?: (id: string) => string; variantName?: (variantId: string) => string | undefined } = {},
): AlertRow[] {
  const context: RowsContext = {
    orderNumbers: ctx.orderNumbers ?? {},
    warehouseName: ctx.warehouseName ?? (() => "Almacén"),
    variantName: ctx.variantName ?? (() => undefined),
  };
  return data.alerts
    .filter((alert) => alert.enabled && alert.count > 0)
    .flatMap((alert) => {
      const rows = rowsOf(alert, context);
      const missing = SUMMARY_ALERTS.includes(alert.type) ? 0 : alert.count - rows.length;
      if (missing > 0) {
        const meta = metaOf(alert.type);
        rows.push({ key: `${alert.type}:more`, type: alert.type, tone: meta.tone, title: meta.title, description: `Y ${missing} más.`, href: alertHref(alert), action: meta.moreAction ?? meta.action });
      }
      return rows;
    });
}

/** Alertas apagadas hasta su hito (lotes, conciliaciones, packs…). */
export function upcomingAlerts(data: InventoryAlerts): string[] {
  return data.alerts.filter((alert) => !alert.enabled).map((alert) => metaOf(alert.type).title);
}

/** Pedidos de las alertas, para pedir sus números a ventas. */
export function alertOrderIds(data: InventoryAlerts): string[] {
  const ids = new Set<string>();
  for (const alert of data.alerts) {
    if (!["sin_stock_con_pedidos", "reservas_viejas", "devoluciones_por_recibir"].includes(alert.type)) continue;
    for (const item of alert.items as Array<{ orderId?: string; orderNumber?: string | null }>) {
      if (item.orderId && !item.orderNumber) ids.add(item.orderId);
    }
  }
  return [...ids].sort();
}

/** Texto del contador (badge): «99+» desde 100. */
export const alertBadgeText = (total: number): string => (total > 99 ? "99+" : String(total));

/* ---------------------------------------------------------------------------
   FEAT-24 H5-L — alertas de lotes
--------------------------------------------------------------------------- */

/** Ítem de `lotes_por_vencer` y `lotes_vencidos_con_stock`: lote × almacén con stock (sin nombre de producto). */
interface LotAlertItem {
  lotId: string;
  lotNumber: string;
  variantId: string;
  inventoryId: string;
  inventoryName?: string | null;
  daysToExpiry?: number | null;
  status?: string;
  quantity: number;
}

const LOT_ALERTS = ["lotes_por_vencer", "lotes_vencidos_con_stock"];

/** «Crema Centella · 50 ml · lote L2402» (o «Lote L2402» si todavía no se sabe el nombre). */
function lotWhat(item: LotAlertItem, ctx: RowsContext): string {
  const name = ctx.variantName(item.variantId);
  return name ? `${name} · lote ${item.lotNumber}` : `Lote ${item.lotNumber}`;
}

/** Variantes de las alertas de lotes, para pedir sus nombres al catálogo. */
export function alertLotVariantIds(data: InventoryAlerts): string[] {
  const ids = new Set<string>();
  for (const alert of data.alerts) {
    if (!LOT_ALERTS.includes(alert.type) || !alert.enabled) continue;
    for (const item of alert.items as Array<{ variantId?: string }>) if (item.variantId) ids.add(item.variantId);
  }
  return [...ids].sort();
}
