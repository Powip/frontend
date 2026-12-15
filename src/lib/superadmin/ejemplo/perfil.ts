/**
 * FEAT-37 T6-2a — datos de ejemplo del Perfil 360 (copiados de `buildEmpProfile` y `completitudCard` del mockup): lo que
 * Powip todavía no tiene de una empresa. Todo se pinta con «Datos de ejemplo» y se oculta con
 * `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`. Sin clientes finales (el mockup los mostraba en los pedidos y no se copian), y
 * los porcentajes son fijos: acá no se calcula nada.
 */

export type TonoEjemplo = "ok" | "warn" | "bad" | "info" | "neutro";

/** Health Score: el puntaje y sus 4 factores. */
export const SALUD_EJEMPLO = {
  puntaje: 82,
  factores: [
    { etiqueta: "Uso del sistema (DAU)", valor: "Alto" },
    { etiqueta: "Volumen de pedidos", valor: "320/mes" },
    { etiqueta: "Pagos al día", valor: "Sí" },
    // Los dos tickets que siguen abiertos en «Soporte».
    { etiqueta: "Tickets abiertos", valor: "2" },
  ],
} as const;

/** «Completitud del negocio»: 4 de 6 listos (el porcentaje va escrito, no se calcula). */
export const COMPLETITUD_EJEMPLO = {
  porcentaje: 67,
  items: [
    { etiqueta: "Catálogo de productos", listo: true, cta: "Cargar catálogo" },
    { etiqueta: "Pedidos / ventas", listo: true, cta: "Importar ventas" },
    { etiqueta: "Módulo de envíos (courier)", listo: true, cta: "Activar envíos" },
    { etiqueta: "Facturación SUNAT", listo: false, cta: "Activar SUNAT" },
    { etiqueta: "Cobros / pagos", listo: true, cta: "Conectar pagos" },
    { etiqueta: "Canales de venta", listo: false, cta: "Completar" },
  ],
} as const;

/** LTV estimado. */
export const LTV_EJEMPLO = 4158;

/** Ventas de los últimos 12 meses (S/), del más viejo al más nuevo, y su total. */
export const VENTAS_12_MESES_EJEMPLO = {
  total: 38400,
  serie: [1650, 1820, 2100, 2240, 2480, 2760, 3020, 3310, 3540, 3890, 4120, 7470],
} as const;

/** Ventas por canal: suman 100 %. */
export const VENTAS_POR_CANAL_EJEMPLO = [
  { canal: "WhatsApp", porcentaje: 45 },
  { canal: "Instagram", porcentaje: 25 },
  { canal: "TikTok Live", porcentaje: 18 },
  { canal: "Web", porcentaje: 12 },
] as const;

/** Últimos pedidos, sin el cliente final. */
export const PEDIDOS_EJEMPLO: readonly { pedido: string; monto: number; estado: string; tono: TonoEjemplo; courier: string }[] = [
  { pedido: "#1210", monto: 145, estado: "Entregado", tono: "ok", courier: "Shalom" },
  { pedido: "#1211", monto: 189, estado: "En camino", tono: "info", courier: "Olva" },
  { pedido: "#1212", monto: 232, estado: "Preparando", tono: "warn", courier: "Indriver" },
  { pedido: "#1213", monto: 145, estado: "Devuelto", tono: "bad", courier: "Shalom" },
  { pedido: "#1214", monto: 189, estado: "Entregado", tono: "ok", courier: "Olva" },
  { pedido: "#1215", monto: 232, estado: "En camino", tono: "info", courier: "Indriver" },
];

/** Catálogo / SKUs del negocio: stock, precio y vendidos en 30 días. */
export const CATALOGO_EJEMPLO: readonly { sku: string; producto: string; stock: number; precio: number; vendidos: number }[] = [
  { sku: "SKU-100", producto: "Polo oversize premium", stock: 12, precio: 129, vendidos: 42 },
  { sku: "SKU-101", producto: "Set deportivo mujer", stock: 0, precio: 159, vendidos: 31 },
  { sku: "SKU-102", producto: "Casaca impermeable", stock: 4, precio: 189, vendidos: 22 },
  { sku: "SKU-103", producto: "Pantalón cargo", stock: 25, precio: 119, vendidos: 18 },
  { sku: "SKU-104", producto: "Vestido lino", stock: 7, precio: 139, vendidos: 11 },
  { sku: "SKU-105", producto: "Gorra trucker", stock: 33, precio: 49, vendidos: 6 },
];

/** «Cómo cobra»: suman 100 % (38/31/19/12). */
export const COMO_COBRA_EJEMPLO = [
  { medio: "Yape / Plin", porcentaje: 38 },
  { medio: "COD (contra entrega)", porcentaje: 31 },
  { medio: "Tarjeta", porcentaje: 19 },
  { medio: "Transferencia", porcentaje: 12 },
] as const;

/** El aviso de POWIP Payment del mockup. */
export const POWIP_PAYMENT_EJEMPLO = "Oportunidad: no usa POWIP Payment. Comisión potencial: S/ 960 por mes.";

/** Tickets de soporte de la empresa: 2 abiertos (uno en proceso) y 1 resuelto. */
export const TICKETS_EJEMPLO: readonly {
  id: string;
  asunto: string;
  prioridad: string;
  tonoPrioridad: TonoEjemplo;
  estado: string;
}[] = [
  { id: "#4567", asunto: "Error al emitir guía Shalom", prioridad: "Alta", tonoPrioridad: "bad", estado: "Abierto" },
  { id: "#4565", asunto: "Consulta sobre facturación", prioridad: "Media", tonoPrioridad: "warn", estado: "En proceso" },
  { id: "#4562", asunto: "Ayuda con onboarding", prioridad: "Baja", tonoPrioridad: "neutro", estado: "Resuelto" },
];
