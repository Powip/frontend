/**
 * Tests: lo que el Dashboard del superadmin (FEAT-37 T6-2a) arma con lo que ya llegó del servidor: canales del
 * cuestionario contados por empresa, la oportunidad de producto por canal, los clientes en riesgo de más MRR, el rango del
 * mes y los pasos del embudo comercial. Nada calcula plata ni estados. Datos inventados.
 */
import { colaActivacion } from "@/app/superadmin/__tests__/fixtures/activacion";
import { clienteAdmin, fila, riesgo, senales } from "@/app/superadmin/__tests__/fixtures/insights";
import { enActivacion } from "../activacion";
import { canalesDeLaRed, clientesEnRiesgo, OPORTUNIDAD_POR_CANAL, oportunidadDe, pasosEmbudo, rangoDelMes } from "../panel";

describe("canalesDeLaRed", () => {
  it("cuenta empresas por canal, de mayor a menor, y cuántas respondieron", () => {
    const { canales, respondieron } = canalesDeLaRed([
      { onboarding_sales_channels: ["Mercado Libre", "TikTok Live"] },
      { onboarding_sales_channels: ["Mercado Libre"] },
      { onboarding_sales_channels: null },
    ]);
    expect(canales[0]).toEqual({ canal: "Mercado Libre", negocios: 2 });
    expect(canales).toEqual([
      { canal: "Mercado Libre", negocios: 2 },
      { canal: "TikTok Live", negocios: 1 },
    ]);
    expect(respondieron).toBe(2);
  });

  it("un canal repetido en una empresa cuenta una vez; el texto va sin espacios de más", () => {
    const { canales, respondieron } = canalesDeLaRed([{ onboarding_sales_channels: ["Mercado Libre", " Mercado Libre ", "Mercado Libre"] }]);
    expect(canales).toEqual([{ canal: "Mercado Libre", negocios: 1 }]);
    expect(respondieron).toBe(1);
  });

  it("en empate sigue el orden del cuestionario", () => {
    const { canales } = canalesDeLaRed([{ onboarding_sales_channels: ["Ripley", "TikTok Live", "Instagram conversacional"] }]);
    expect(canales.map((c) => c.canal)).toEqual(["Instagram conversacional", "TikTok Live", "Ripley"]);
  });

  it("una empresa sin canales (vacía, sin el campo o solo espacios) no respondió", () => {
    const { canales, respondieron } = canalesDeLaRed([{}, { onboarding_sales_channels: [] }, { onboarding_sales_channels: ["  "] }]);
    expect(canales).toEqual([]);
    expect(respondieron).toBe(0);
  });
});

describe("OPORTUNIDAD_POR_CANAL", () => {
  it.each([
    ["Mercado Libre", "Integrar Mercado Libre"],
    ["Falabella", "Integrar Falabella"],
    ["Ripley", "Integrar Ripley"],
    ["TikTok Live", "Módulo TikTok Live"],
    ["Shopify con pasarela de pago", "Conector Shopify"],
    ["Shopify contraentrega", "Conector Shopify"],
    ["Instagram conversacional", "Catálogo Instagram"],
    ["WhatsApp conversacional", "Chat IA WhatsApp"],
  ])("«%s» → «%s»", (canal, oportunidad) => {
    expect(OPORTUNIDAD_POR_CANAL[canal]).toBe(oportunidad);
    expect(oportunidadDe(canal)).toBe(oportunidad);
  });

  it.each(["POS (Punto de venta)", "Otras plataformas", "Facebook conversacional", "constructor", "toString"])("«%s» → «—»", (canal) => {
    expect(oportunidadDe(canal)).toBe("—");
  });
});

describe("rangoDelMes", () => {
  it.each([
    ["2026-12-14", "1 – 31 dic 2026"],
    ["2026-02-10", "1 – 28 feb 2026"],
    ["2028-02-01", "1 – 29 feb 2028"],
    ["2026-04-30", "1 – 30 abr 2026"],
  ])("%s → «%s»", (hoy, rango) => {
    expect(rangoDelMes(hoy)).toBe(rango);
  });
});

describe("clientesEnRiesgo", () => {
  const enRiesgo = senales([riesgo("sin-ingreso", "Sin ingresos", "nadie entra hace 20 días")]);

  it("filtra por riesgo, ordena por MRR de mayor a menor y corta en 5", () => {
    const filas = [
      fila("a", { client: clienteAdmin("ua", { mrr: 99 }), signals: enRiesgo }),
      fila("sano", { client: clienteAdmin("us", { mrr: 999 }) }),
      fila("b", { client: clienteAdmin("ub", { mrr: 269 }), signals: enRiesgo }),
      fila("c", { client: null, signals: enRiesgo }),
      fila("d", { client: clienteAdmin("ud", { mrr: 189 }), signals: enRiesgo }),
      fila("e", { client: clienteAdmin("ue", { mrr: 50 }), signals: enRiesgo }),
      fila("f", { client: clienteAdmin("uf", { mrr: 120 }), signals: enRiesgo }),
    ];
    expect(clientesEnRiesgo(filas).map((r) => r.key)).toEqual(["b", "d", "f", "a", "e"]);
    expect(clientesEnRiesgo(filas, 2).map((r) => r.key)).toEqual(["b", "d"]);
  });

  it("sin nadie en riesgo, nada", () => {
    expect(clientesEnRiesgo([fila("sano")])).toEqual([]);
  });
});

describe("pasosEmbudo", () => {
  it("sin datos da los 5 pasos del CRM en 0 y no rompe", () => {
    expect(pasosEmbudo(undefined, undefined)).toEqual([
      { etiqueta: "Sin abordar", valor: 0 },
      { etiqueta: "Contactado", valor: 0 },
      { etiqueta: "Demo agendada", valor: 0 },
      { etiqueta: "Demo realizada", valor: 0 },
      { etiqueta: "Pendiente de pago", valor: 0 },
    ]);
  });

  it("con la cola suma «En activación» (los estados de la cola) y «Activos»", () => {
    const cola = colaActivacion([], {
      counts: { PAYMENT: 1, ACCOUNT: 2, INTEGRATION: 0, TRAINING: 3, READY: 1, ACTIVE: 7, DISCARDED: 4, LEGACY: 9, OLD_UNPAID: 5 },
    });
    expect(pasosEmbudo({ nuevo: 4, contactado: 3, demo_agendada: 2, demo_realizada: 1, pendiente_pago: 1, cerrado: 8 }, cola)).toEqual([
      { etiqueta: "Sin abordar", valor: 4 },
      { etiqueta: "Contactado", valor: 3 },
      { etiqueta: "Demo agendada", valor: 2 },
      { etiqueta: "Demo realizada", valor: 1 },
      { etiqueta: "Pendiente de pago", valor: 1 },
      { etiqueta: "En activación", valor: 7 },
      { etiqueta: "Activos", valor: 7 },
    ]);
  });

  it("una cola sin «ACTIVE» da 0, no «undefined»", () => {
    const pasos = pasosEmbudo({}, colaActivacion([], { counts: {} }));
    expect(pasos.slice(-2)).toEqual([
      { etiqueta: "En activación", valor: 0 },
      { etiqueta: "Activos", valor: 0 },
    ]);
  });
});

describe("enActivacion", () => {
  it("suma los estados de la cola (PAYMENT a READY) y nada más", () => {
    expect(enActivacion({ PAYMENT: 1, ACCOUNT: 2, TRAINING: 3, READY: 1, ACTIVE: 7, DISCARDED: 4 })).toBe(7);
    expect(enActivacion({})).toBe(0);
  });
});
