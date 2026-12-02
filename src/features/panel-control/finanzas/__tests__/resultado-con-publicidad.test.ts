import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import type { EstadoResultados } from "../models/resultado.model";
import { resultadoConPublicidad } from "../utils/resultado-con-publicidad";

const er = (extra: Partial<EstadoResultados> = {}): EstadoResultados => ({
  ventaEntregada: 600,
  envioCobrado: 40,
  costoProducto: 200,
  entregasSinCosto: 0,
  entregasSinFlete: 0,
  entregasSinComision: 0,
  publicidadDirecta: null,
  publicidadGeneralEstimada: null,
  envios: 60,
  comisiones: 30,
  ganancia: 350,
  gastosFijos: 150,
  gastosFijosMensuales: 300,
  utilidadOperativa: 200,
  gananciaParcial: true,
  ...extra,
});
const pub = (extra: Partial<PublicidadDelPeriodo> = {}): PublicidadDelPeriodo => ({
  total: 100,
  conectada: 40,
  gastos: 60,
  estadoConectada: "ok",
  faltanDias: false,
  otrasMonedas: [],
  cargando: false,
  error: false,
  ...extra,
});

describe("resultadoConPublicidad (FEAT-34: el Resultado del Panel resta la publicidad de Administración)", () => {
  it("con la publicidad conocida la resta de la ganancia y de la utilidad, y deja de ser «antes de publicidad»", () => {
    expect(resultadoConPublicidad(er(), pub(), false)).toEqual({
      publicidad: { monto: 100, nota: undefined },
      ganancia: 250,
      antesDePublicidad: false,
      parcial: false,
      utilidadOperativa: 100,
    });
  });

  it("sigue parcial si faltan costos, fletes o comisiones", () => {
    expect(resultadoConPublicidad(er({ entregasSinFlete: 2 }), pub(), false).parcial).toBe(true);
  });

  it("si el servidor ya trae su publicidad (demo), no toca nada", () => {
    const r = resultadoConPublicidad(
      er({ publicidadDirecta: 20, publicidadGeneralEstimada: 10 }),
      pub(),
      false,
    );
    expect(r).toMatchObject({
      publicidad: null,
      ganancia: 350,
      utilidadOperativa: 200,
      parcial: true,
    });
  });

  it("con un filtro de dimensión queda «Pendiente» y antes de publicidad", () => {
    const r = resultadoConPublicidad(er(), pub(), true);
    expect(r).toMatchObject({ ganancia: 350, antesDePublicidad: true, utilidadOperativa: 200 });
    expect(r.publicidad).toEqual({
      monto: null,
      nota: expect.stringMatching(/no se reparte por canal/),
    });
  });

  it("mientras carga o si falló, queda antes de publicidad y lo dice", () => {
    expect(
      resultadoConPublicidad(er(), pub({ total: null, cargando: true }), false).publicidad?.nota,
    ).toMatch(/Cargando/);
    const fallo = resultadoConPublicidad(er(), pub({ total: null, error: true }), false);
    expect(fallo).toMatchObject({ antesDePublicidad: true, ganancia: 350 });
    expect(fallo.publicidad?.nota).toMatch(/no se pudo leer/i);
  });

  it("sin Meta/TikTok legible avisa que es solo lo de Gastos › Publicidad", () => {
    const r = resultadoConPublicidad(
      er(),
      pub({ total: 60, conectada: null, estadoConectada: "sin_permiso" }),
      false,
    );
    expect(r.publicidad).toEqual({
      monto: 60,
      nota: expect.stringMatching(/Solo Gastos › Publicidad/),
    });
  });

  it("con días de Meta/TikTok sin importar avisa que la publicidad está incompleta", () => {
    expect(resultadoConPublicidad(er(), pub({ faltanDias: true }), false).publicidad?.nota).toBe(
      "Publicidad incompleta: faltan días por importar de Meta/TikTok",
    );
  });

  it("ganancia o utilidad null siguen null", () => {
    const r = resultadoConPublicidad(er({ ganancia: null, utilidadOperativa: null }), pub(), false);
    expect(r).toMatchObject({ ganancia: null, utilidadOperativa: null });
  });
});
