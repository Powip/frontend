import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import type { ResumenGane } from "../models/resumen.model";
import { filtraDimension, ganeConPublicidad } from "../utils/gane-con-publicidad";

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
    });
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
