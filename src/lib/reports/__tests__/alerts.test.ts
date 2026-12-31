import { alertBadgeText, alertGroups, alertHref, alertOrderIds, alertRows, upcomingAlerts } from "../alerts";
import type { InventoryAlerts } from "@/services/inventoryReportsService";

const DATA: InventoryAlerts = {
  generatedAt: "2026-11-18T15:00:00Z",
  total: 9,
  alerts: [
    {
      type: "bajo_minimo",
      enabled: true,
      count: 3,
      items: [
        { inventoryId: "w1", inventoryName: "Central", variantId: "v1", physical: 2, reserved: 0, available: 2, minStock: 5, outOfStock: false, productName: "Polo", sku: "POL-M", attributes: { Talla: "M" } },
        { inventoryId: "w1", inventoryName: "Central", variantId: "v2", physical: 1, reserved: 1, available: 0, minStock: 3, outOfStock: true, productName: "Gorra", sku: null, attributes: {} },
      ],
    },
    { type: "sin_stock_con_pedidos", enabled: true, count: 1, items: [{ orderId: "o1", inventoryId: "w2", since: "2026-11-15T00:00:00Z", ageDays: 3, lines: [{ variantId: "v1", quantity: 2 }] }] },
    { type: "reservas_viejas", enabled: true, count: 1, releaseAfterDays: 7, items: [{ orderId: "o2", inventoryId: "w1", reservedAt: "2026-11-11T00:00:00Z", ageDays: 7, releasesAt: "2026-11-18T05:00:00Z" }] },
    { type: "devoluciones_por_recibir", enabled: true, count: 1, items: [{ id: "r1", orderId: "o3", orderNumber: "ORD-150001", inventoryId: "w1", createdAt: "2026-11-01T00:00:00Z", ageDays: 17, units: 2 }] },
    { type: "sku_por_vincular", enabled: true, count: 3, items: [] },
    { type: "lotes_por_vencer", enabled: false, dependsOn: "H5", count: 0, items: [] },
    { type: "packs_bajo_margen", enabled: false, dependsOn: "H9", count: 0, items: [] },
  ],
};

const names: Record<string, string> = { w1: "Central", w2: "Courier Olva" };

describe("alertas de inventario (FEAT-24 H10-D8)", () => {
  it("arma una fila por ítem con su tipo, detalle y la pantalla que la resuelve", () => {
    const rows = alertRows(DATA, { orderNumbers: { o1: "ORD-150100" }, warehouseName: (id) => names[id] });
    expect(rows.map((row) => [row.title, row.tone, row.href])).toEqual([
      ["Bajo mínimo", "amber", "/compras"],
      ["Agotado", "red", "/compras"],
      ["Bajo mínimo", "amber", "/compras"],
      ["Pedido sin stock", "red", "/inventario/pedidos-sin-stock"],
      ["Reserva vieja", "amber", "/operaciones/pedidos"],
      ["Devolución sin recibir", "amber", "/inventario/recepciones"],
      ["SKU por vincular", "slate", "/inventario/unificacion"],
    ]);
    expect(rows[0].description).toBe("Polo · Talla: M (POL-M) en Central: 2 disponible, mínimo 5.");
    expect(rows[2].description).toBe("Y 1 más.");
    expect(rows[3].description).toBe("ORD-150100 en Courier Olva espera 2 und hace 3 días.");
    expect(rows[4].description).toBe("Pedido tiene stock reservado sin despachar hace 7 días. Se libera sola el 18/11/2026.");
    expect(rows[5].description).toBe("ORD-150001 · 2 und por recibir en Central hace 17 días.");
    expect(rows[6].description).toMatch(/^3 SKU de tus canales no están unidos/);
  });

  it("cuenta por tipo, lista las apagadas y los pedidos a numerar", () => {
    expect(alertGroups(DATA).map((item) => `${item.title}: ${item.count}`)).toEqual([
      "Pedido sin stock: 1",
      "Bajo mínimo: 3",
      "Reserva vieja: 1",
      "Devolución sin recibir: 1",
      "SKU por vincular: 3",
    ]);
    expect(upcomingAlerts(DATA)).toEqual(["Lotes por vencer", "Pack bajo margen"]);
    expect(alertOrderIds(DATA)).toEqual(["o1", "o2"]);
    expect(alertBadgeText(7)).toBe("7");
    expect(alertBadgeText(140)).toBe("99+");
  });
});

describe("alertas de FEAT-46 T2", () => {
  const variant = { inventoryId: "w1", inventoryName: "Central", variantId: "v1", productId: "p1", productName: "Polo", sku: "POL-M", attributes: { Talla: "M" } };
  const data: InventoryAlerts = {
    generatedAt: "2026-12-31T12:00:00Z",
    total: 5,
    alerts: [
      { type: "sin_costo", enabled: true, informative: true, count: 1, items: [{ ...variant, quantity: 10 }] },
      { type: "sku_repetido", enabled: true, informative: true, count: 9, items: [] },
      { type: "archivados_con_stock", enabled: true, count: 1, items: [{ ...variant, physical: 6, reserved: 0, available: 6 }] },
      { type: "stock_negativo", enabled: true, count: 1, items: [{ ...variant, physical: -2, reserved: 0, available: -2 }] },
      { type: "vendido_sin_stock", enabled: true, count: 1, items: [{ ...variant, physical: 1, reserved: 4, available: -3 }] },
      { type: "pedidos_trabados", enabled: true, count: 1, items: [{ orderId: "o9", orderNumber: "ORD-9", orderStatus: "ENTREGADO", inventoryId: "w1", since: null, ageDays: 3 }] },
    ],
  };

  it("dicen qué pasa y llevan a donde se corrige; lo urgente primero y los avisos al final", () => {
    const groups = alertGroups(data, { warehouseName: (id) => names[id] });
    expect(groups.map((group) => group.type)).toEqual(["stock_negativo", "vendido_sin_stock", "pedidos_trabados", "archivados_con_stock", "sin_costo", "sku_repetido"]);
    expect(groups.map((group) => [group.rows[0].description, group.rows[0].href])).toEqual([
      ["Polo · Talla: M (POL-M) en Central: -2 en el almacén.", "/inventario/movimientos?variantId=v1&q=Polo"],
      ["Polo · Talla: M (POL-M) en Central: 4 reservadas y 1 en el almacén: faltan 3.", "/inventario/movimientos?variantId=v1&q=Polo"],
      ["ORD-9 en Central: movimiento de stock sin aplicar hace 3 días.", "/ventas?search=ORD-9"],
      ["Polo · Talla: M (POL-M) en Central: 6 en el almacén.", "/productos/p1"],
      ["Polo · Talla: M (POL-M): 10 und en stock sin costo.", "/productos/p1?tab=variantes"],
      ["9 variantes tienen un SKU que ya usa otra.", "/inventario/unificacion"],
    ]);
    expect(groups[2].rows[0].retryOrderId).toBe("o9");
    expect(groups[5].rows).toHaveLength(1);
  });
});

describe("en camino sin cerrar (FEAT-46 T4)", () => {
  it("dice hace cuánto salió y si su stock todavía figura en el almacén", () => {
    const item = { orderId: "o1", orderNumber: "ORD-1", orderStatus: "EN_ENVIO", inventoryId: "w1", since: null, ageDays: 20, stockOut: false };
    const [group] = alertGroups(
      {
        generatedAt: "2026-12-31T12:00:00Z",
        total: 2,
        alerts: [{ type: "en_camino_viejos", enabled: true, count: 2, items: [item, { ...item, orderId: "o2", orderNumber: "ORD-2", orderStatus: "DESPACHADO", stockOut: true }] }],
      },
      { warehouseName: (id) => names[id] },
    );
    expect(group.rows.map((row) => [row.description, row.href])).toEqual([
      ["ORD-1 de Central: en envío hace 20 días. Su stock todavía figura en el almacén.", "/ventas?search=ORD-1"],
      ["ORD-2 de Central: despachado hace 20 días.", "/ventas?search=ORD-2"],
    ]);
  });
});

describe("atajo de la alerta «Bajo mínimo» al pedido sugerido (FEAT-24 H13)", () => {
  it("con la acción `suggested_purchase` todas sus filas (y «Y N más») abren el pedido sugerido con sus parámetros", () => {
    const withAction: InventoryAlerts = {
      ...DATA,
      alerts: DATA.alerts.map((alert) =>
        alert.type === "bajo_minimo" ? { ...alert, action: { type: "suggested_purchase", params: { includeWithoutSales: true } } } : alert,
      ),
    };
    const rows = alertRows(withAction).filter((row) => row.type === "bajo_minimo");
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.href === "/compras/sugerido?includeWithoutSales=true" && row.action === "Crear compra")).toBe(true);
  });

  it("sin acción (servidor anterior) sigue yendo a Compras; otra acción no cambia el destino", () => {
    expect(alertHref({ type: "bajo_minimo" })).toBe("/compras");
    expect(alertHref({ type: "reservas_viejas", action: { type: "otra" } })).toBe("/operaciones/pedidos");
  });
});
