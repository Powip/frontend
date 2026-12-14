/**
 * FEAT-37 T6-2a — datos de ejemplo del Dashboard (copiados de `buildDashboard` y sus tarjetas del mockup, L630–794, y de
 * `clientesComp`, L1963): lo que Powip todavía no mide. Todo se pinta con «Datos de ejemplo» y se oculta con
 * `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`. Cambios contra el mockup (§5.5 y las cuentas arregladas del informe §3): Trials =
 * 6 en todos lados, tickets abiertos 4 y críticos 2 (lo del módulo Soporte), y solo negocios genéricos (Kunca, Livii, Tech
 * Store, Moda Express, Casa Verde, Demo SAC). Los textos y los porcentajes van escritos: acá no se calcula nada.
 */
import { TRIALS_EJEMPLO } from "./empresas";

export { TRIALS_EJEMPLO };

/** Los KPIs de la segunda fila del Business Overview. */
export const KPIS_EJEMPLO = {
  trials: TRIALS_EJEMPLO,
  conversion: { valor: "31 %", variacion: "8 %" },
  ingresosHoy: { valor: 2340, actualizado: "actualizado 10:30 a. m." },
  demosHoy: 7,
} as const;

/** Las 8 métricas de «Infraestructura» de Salud de la Plataforma. */
export const INFRAESTRUCTURA_EJEMPLO: readonly { valor: string; etiqueta: string }[] = [
  { valor: "412 ms", etiqueta: "Tiempo API" },
  { valor: "12", etiqueta: "Errores 30m" },
  { valor: "256", etiqueta: "Pedidos/min" },
  { valor: "8", etiqueta: "Webhooks" },
  { valor: "3", etiqueta: "Colas" },
  { valor: "32 %", etiqueta: "CPU" },
  { valor: "61 %", etiqueta: "RAM" },
  { valor: "99.9 %", etiqueta: "Uptime" },
];

/** «Actividad en tiempo real»: el feed (solo negocios genéricos) y los conectados. */
export const ACTIVIDAD_EJEMPLO: readonly { hace: string; negocio: string; accion: string; referencia: string; color: string }[] = [
  { hace: "Hace 3 seg", negocio: "Kunca", accion: "Pedido creado", referencia: "#123456", color: "#0891B2" },
  { hace: "Hace 7 seg", negocio: "Livii", accion: "Guía emitida", referencia: "G-98765", color: "#7C3AED" },
  { hace: "Hace 15 seg", negocio: "Tech Store", accion: "Pago recibido", referencia: "S/ 129.90", color: "#F5A623" },
  { hace: "Hace 18 seg", negocio: "Moda Express", accion: "Pedido entregado", referencia: "#123123", color: "#12B886" },
  { hace: "Hace 21 seg", negocio: "Casa Verde", accion: "Inventario actualizado", referencia: "SKU-876", color: "#EC4899" },
  { hace: "Hace 28 seg", negocio: "Demo SAC", accion: "Cliente registrado", referencia: "", color: "#94A3B8" },
  { hace: "Hace 33 seg", negocio: "Kunca", accion: "Integración Shopify OK", referencia: "", color: "#027778" },
];

export const CONECTADOS_EJEMPLO = 24;

/** «Clientes en Riesgo»: la probabilidad promedio, sus factores y los críticos (score > 80 %). */
export const RIESGO_EJEMPLO = {
  probabilidad: 92,
  factores: [
    "No ingresó hace +14 días",
    "Disminución de pedidos +60%",
    "No emite guías",
    "No usa módulos clave",
    "Tiene tickets abiertos",
    "No configuró Shopify",
  ],
  criticos: [
    { negocio: "Livii", score: "92 %", ultimoAcceso: "Hace 18 días" },
    { negocio: "Demo SAC", score: "88 %", ultimoAcceso: "Nunca" },
    { negocio: "Tech Store", score: "85 %", ultimoAcceso: "Hace 20 días" },
  ],
} as const;

/** «Tiempo del ciclo» del embudo comercial. */
export const CICLO_EJEMPLO = "18,6 días";

/** «KPIs de Producto»: uso y adopción de módulos (el porcentaje va escrito). */
export const PRODUCTO_EJEMPLO = {
  metricas: [
    { valor: "312", etiqueta: "DAU", variacion: "12 %" },
    { valor: "892", etiqueta: "WAU", variacion: "15 %" },
    { valor: "2,450", etiqueta: "MAU", variacion: "18 %" },
    { valor: "06:24", etiqueta: "Sesión", variacion: "8 %" },
  ],
  adopcion: [
    { modulo: "Ventas", porcentaje: 99 },
    { modulo: "Inventario", porcentaje: 92 },
    { modulo: "Guías / Envíos", porcentaje: 84 },
    { modulo: "Liquidaciones COD", porcentaje: 76 },
    { modulo: "Reportes", porcentaje: 61 },
    { modulo: "Agentes IA", porcentaje: 14 },
  ],
} as const;

/** «Soporte & Experiencia»: tickets abiertos 4 y críticos 2, como el módulo Soporte. */
export const SOPORTE_EJEMPLO = {
  metricas: [
    { valor: "4", etiqueta: "Tickets abiertos" },
    { valor: "2 h 15 m", etiqueta: "Resp. prom." },
    { valor: "2", etiqueta: "Críticos" },
    { valor: "4.6/5", etiqueta: "CSAT" },
    { valor: "62", etiqueta: "NPS" },
  ],
  temas: [
    { tema: "Integración Shopify", tickets: 13 },
    { tema: "Shalom / Envíos", tickets: 8 },
    { tema: "Facturación / Pagos", tickets: 6 },
    { tema: "Inventario", tickets: 2 },
  ],
  csat: "4.6",
  estrellas: 4,
} as const;
