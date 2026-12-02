import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import type { ResumenGane } from "../models/resumen.model";
import { avisoParcial, filtraDimension, ganeConPublicidad } from "../utils/gane-con-publicidad";

const gane = (extra: Partial<ResumenGane> = {}): ResumenGane => ({
  ganancia: 1000,
  entregado: 3800,
  envioCobrado: 200,
  margen: 0.25,
  publicidad: null,
  costoProducto: 2000,
  flete: 700,
  comisiones: 300,
  entregasSinCosto: 0,
  ...extra,
});
const pub = (extra: Partial<PublicidadDelPeriodo> = {}): PublicidadDelPeriodo => ({
  total: 200,
  conectada: 0,
  gastos: 200,
  estadoConectada: "sin_cuentas",
  faltanDias: false,
  otrasMonedas: [],
  cargando: false,
  error: false,
  ...extra,
});

describe("ganeConPublicidad (FEAT-34: «Gané» resta la publicidad de Administración)", () => {
  it("con S/ 200 de publicidad muestra la ganancia menos 200 y el margen sobre lo cobrado", () => {
    expect(ganeConPublicidad(gane(), pub(), false)).toEqual({
      ganancia: 800,
      margen: 800 / 4000,
      publicidad: 200,
      nota: null,
      cargando: false,
      parcial: false,
    });
  });

  it("una entrega sin flete o sin comisión también la deja parcial, como Finanzas › Resultado", () => {
    expect(ganeConPublicidad(gane({ entregasSinFlete: 40 }), pub(), false).parcial).toBe(true);
    expect(ganeConPublicidad(gane({ entregasSinComision: 1 }), pub(), false).parcial).toBe(true);
    expect(ganeConPublicidad(gane({ entregasSinCosto: 2 }), pub(), false).parcial).toBe(true);
  });

  it("si no se pudo leer Meta/TikTok o faltan días lo avisa (la ganancia puede ser menor)", () => {
    expect(
      ganeConPublicidad(gane(), pub({ estadoConectada: "error", conectada: null }), false).nota,
    ).toBe("Solo Gastos › Publicidad: no se pudo leer Meta/TikTok");
    expect(
      ganeConPublicidad(gane(), pub({ estadoConectada: "ok", faltanDias: true }), false).nota,
    ).toBe("Publicidad incompleta: faltan días por importar de Meta/TikTok");
  });

  it("si el servidor ya trae la publicidad (demo), la deja como está", () => {
    expect(ganeConPublicidad(gane({ publicidad: 50 }), pub(), false)).toMatchObject({
      ganancia: 1000,
      publicidad: 50,
    });
  });

  it("con un filtro de canal, zona, asesora o tienda queda antes de publicidad, con su nota", () => {
    const r = ganeConPublicidad(gane(), pub(), true);
    expect(r).toMatchObject({ ganancia: 1000, publicidad: null, cargando: false });
    expect(r.nota).toMatch(/antes de publicidad/i);
  });

  it("mientras carga la publicidad no muestra un número a medias", () => {
    expect(ganeConPublicidad(gane(), pub({ total: null, cargando: true }), false).cargando).toBe(
      true,
    );
  });

  it("si no se pudo leer la publicidad queda antes de publicidad, con su nota", () => {
    const r = ganeConPublicidad(gane(), pub({ total: null, error: true }), false);
    expect(r).toMatchObject({ ganancia: 1000, publicidad: null, cargando: false });
    expect(r.nota).toMatch(/no se pudo leer la publicidad/i);
  });
});

describe("filtraDimension (la misma regla que los gastos fijos del servidor)", () => {
  const base = {
    desde: "2026-11-01",
    hasta: "2026-11-30",
    anterior_desde: "",
    anterior_hasta: "",
    zona_horaria: "America/Lima",
  };
  it("canal, entrada, cobro, zona, asesora y tienda son filtros que la publicidad no puede repartir", () => {
    expect(filtraDimension(base)).toBe(false);
    for (const extra of [
      { canal: "c" },
      { entrada: "lead" },
      { cobro: "cod" },
      { zona: "lima" },
      { asesor: "a" },
      { tienda: "t" },
    ]) {
      expect(filtraDimension({ ...base, ...extra } as never)).toBe(true);
    }
  });
});

describe("avisoParcial (qué le falta a «Gané» para ser la ganancia final)", () => {
  it("nombra lo que falta y dice que la cifra es un tope", () => {
    expect(avisoParcial(gane())).toBeNull();
    expect(avisoParcial(gane({ entregasSinFlete: 40 }))).toBe(
      "40 entregas sin flete informado: la cifra es un tope, no la ganancia final",
    );
    expect(avisoParcial(gane({ entregasSinCosto: 3, entregasSinFlete: 1 }))).toBe(
      "3 entregas sin costo cargado y 1 sin flete informado: la cifra es un tope, no la ganancia final",
    );
    expect(avisoParcial(gane({ entregasSinCosto: 1 }))).toBe(
      "1 entrega sin costo cargado: la cifra es un tope, no la ganancia final",
    );
  });
});
