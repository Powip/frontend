/**
 * @jest-environment node
 *
 * Tests: catálogo fijo de filas de la pestaña Integraciones (FEAT-37 T4-3, tanda-4-diseno §7.2). El orden, los
 * nombres y los emojis son los del dibujo del jefe; las fechas son las del primer commit de cada módulo en `main`.
 */
import { CATALOGO, type FilaIntegracion, type GrupoIntegracion } from "../integraciones-catalogo";

const del = (grupo: GrupoIntegracion): FilaIntegracion[] => CATALOGO.filter((f) => f.grupo === grupo);
const etiqueta = (f: FilaIntegracion) => `${f.emoji} ${f.nombre}`;
const porCodigo = (codigo: string): FilaIntegracion => {
  const fila = CATALOGO.find((f) => f.codigo === codigo);
  if (!fila) throw new Error(`falta ${codigo}`);
  return fila;
};

describe("catálogo de integraciones", () => {
  it("catalogoEnElOrdenDelDibujo: cada grupo con sus filas, nombres y emojis en el orden del dibujo", () => {
    expect(del("CANALES").map(etiqueta)).toEqual([
      "🛍️ Shopify",
      "🎵 TikTok Shop",
      "💬 WhatsApp API",
      "🛒 Mercado Libre",
      "📱 Meta (FB/IG)",
      "🔴 Powip Live",
      "🤖 YaVendió",
      "📊 Google Sheets",
    ]);
    expect(del("COURIERS").map(etiqueta)).toEqual([
      "🚚 Shalom",
      "📦 Olva Courier",
      "🏍️ Mercourier",
      "📮 Dinsides",
      "🚛 Aliclik",
      "🛵 Indriver",
    ]);
    expect(del("PAGOS").map(etiqueta)).toEqual(["⚡ POWIP Payment", "💳 Mercado Pago", "💳 Culqi", "📲 Yape / Plin (QR)"]);
    expect(del("APPS").map(etiqueta)).toEqual(["✅ Releasit COD", "📧 Klaviyo", "🛵 EVA Courier", "📝 Notion CRM"]);
    // Los grupos salen en el orden de la pantalla.
    expect([...new Set(CATALOGO.map((f) => f.grupo))]).toEqual(["CANALES", "COURIERS", "PAGOS", "APPS"]);
  });

  it("las filas Próximamente son las que el dibujo marca; el resto existe en main", () => {
    expect(CATALOGO.filter((f) => f.base === "PROXIMAMENTE").map((f) => f.codigo)).toEqual([
      "tiktok",
      "mercadolibre",
      "indriver",
      "powip_payment",
      "culqi",
      "releasit",
      "klaviyo",
      "notion",
    ]);
    expect(CATALOGO.filter((f) => f.base === "ACTIVA")).toHaveLength(CATALOGO.length - 8);
  });

  it("las apps llevan su «qué hace» del dibujo; las demás filas no", () => {
    expect(del("APPS").map((f) => f.queHace)).toEqual([
      "Formulario COD para Shopify",
      "Email & SMS marketing",
      "Courier partner (same-day Lima)",
      "Export de leads y pedidos",
    ]);
    expect([...del("CANALES"), ...del("COURIERS"), ...del("PAGOS")].every((f) => f.queHace === undefined)).toBe(true);
  });

  it("fechasDeIntegracion: el primer commit del módulo en main; Shopify, Live y Mercado Pago son «viejos»", () => {
    const fechas = Object.fromEntries(CATALOGO.filter((f) => f.integradaDesde).map((f) => [f.codigo, f.integradaDesde]));
    expect(fechas).toEqual({
      shopify: "2026-01-01",
      live: "2026-01-01",
      mercadopago: "2026-01-01",
      shalom: "2026-04-24",
      google_sheets: "2026-04-24",
      aliclik: "2026-06-18",
      eva: "2026-07-22",
      yavendio: "2026-08-19",
      olva: "2026-11-04",
      yape: "2026-11-27",
      mercourier: "2026-11-30",
      dinsides: "2026-12-04",
    });
  });

  it("el uptime de cada fila sale del proveedor que mide: Meta y WhatsApp comparten `meta`, Yape es `gmoney`", () => {
    const proveedores = Object.fromEntries(CATALOGO.filter((f) => f.uptime).map((f) => [f.codigo, f.uptime]));
    expect(proveedores).toEqual({
      shopify: "shopify",
      whatsapp: "meta",
      meta: "meta",
      yavendio: "yavendio",
      google_sheets: "google",
      shalom: "shalom",
      olva: "olva",
      mercourier: "mercourier",
      dinsides: "dinsides",
      aliclik: "aliclik",
      mercadopago: "mercadopago",
      yape: "gmoney",
      eva: "eva",
    });
    // Powip Live es nuestro: no hay proveedor que medir.
    expect(porCodigo("live").uptime).toBeUndefined();
  });

  it("los códigos no se repiten", () => {
    const codigos = CATALOGO.map((f) => f.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });
});
