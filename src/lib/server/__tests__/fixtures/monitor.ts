/**
 * Datos inventados con la forma de las respuestas de los backends (ms-ventas `integration-volume` y ms-integrations
 * `integration-status` y `problems`), para probar el armado del monitor y su pantalla.
 */
import type { EstadoIntegraciones, ProblemasIntegraciones, VolumenIntegraciones } from "../../plataforma";

export const uptimeBase = (provider: string, over: Record<string, unknown> = {}) => ({
  provider,
  calls30d: 800,
  uptime30d: 0.9981,
  measuringSince: null,
  calls24h: 30,
  degraded24h: false,
  lastErrorAt: null,
  lastError: null,
  ...over,
});

export const PROVEEDORES = ["shopify", "shalom", "olva", "mercourier", "dinsides", "aliclik", "eva", "gmoney", "meta", "yavendio", "google"];

export function estadoFixture(over: Partial<EstadoIntegraciones> = {}, uptimes: Record<string, Record<string, unknown>> = {}): EstadoIntegraciones {
  return {
    generatedAt: "2026-12-09T15:00:00.000Z",
    from: "2026-11-09T05:00:00.000Z",
    to: "2026-12-09T15:00:00.000Z",
    connected: { shopify: 12, yavendio: 3, google: 5, eva: 4, shalom: 7, mercourier: 3, dinsides: 2, aliclik: 1 },
    yape: { payments: 30, amount: 1250.5, commission: null },
    uptime: PROVEEDORES.map((p) => uptimeBase(p, uptimes[p])) as EstadoIntegraciones["uptime"],
    ...over,
  };
}

export const totales = (orders: number, gmv: number, leads = 0) => ({ orders, gmv, ticket: orders > 0 ? Math.round((gmv / orders) * 100) / 100 : null, leads });
export const curier = (code: string, over: Record<string, unknown> = {}) => ({
  code,
  stores: 4,
  shipments: 100,
  finished: 80,
  delivered: 72,
  returned: 6,
  deliveredPct: 0.9,
  returnedPct: 0.075,
  ...over,
});

export function volumenFixture(over: Partial<VolumenIntegraciones> = {}): VolumenIntegraciones {
  return {
    from: "2026-11-09T05:00:00.000Z",
    to: "2026-12-09T15:00:00.000Z",
    network: totales(1000, 250000, 40),
    sources: [
      { source: "shopify", stores: 11, ...totales(420, 105000, 12) },
      { source: "POWIP_LIVE", stores: 6, ...totales(60, 9000, 3) },
      { source: "yavendio", stores: 2, ...totales(30, 4500, 1) },
      { source: "google_sheets", stores: 4, ...totales(0, 0, 0) },
    ],
    channels: { whatsapp: { companies: 22, ...totales(200, 50000, 9) }, meta: { companies: 8, ...totales(40, 8000, 2) } },
    couriers: [
      curier("shalom", { shipments: 420, stores: 7 }),
      curier("olva", { shipments: 300, stores: 6 }),
      curier("mercourier", { shipments: 160, stores: 3 }),
      curier("dinsides", { shipments: 20, stores: 2 }),
      curier("aliclik", { shipments: 0, stores: 0, finished: 0, delivered: 0, returned: 0, deliveredPct: null, returnedPct: null }),
    ] as VolumenIntegraciones["couriers"],
    mercadoPago: { payments: 120, amount: 30000, powipCommission: 150.75 },
    mercadoPagoUptime: { calls30d: 500, uptime30d: 0.9996, measuringSince: null, calls24h: 20, degraded24h: false },
    ...over,
  };
}

export const SIN_PROBLEMAS: ProblemasIntegraciones = {
  shalomNoResponde: { count24h: 0, count7d: 0, oldest: null, empresas: [] },
  shalomRastreo: { count7d: 0 },
  olva: { count24h: 0, count7d: 0, oldest: null, empresas: [] },
  flow: { cuarentena: 0, oldest: null },
};

