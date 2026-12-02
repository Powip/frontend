import { avisoPublicidad } from "../aviso-publicidad";
import type { PublicidadDelPeriodo } from "../usePublicidadDelPeriodo";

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

describe("avisoPublicidad (cuándo la publicidad restada es menor que la real; FEAT-34)", () => {
  it("completa no avisa nada", () => {
    expect(avisoPublicidad(pub())).toBeNull();
    expect(avisoPublicidad(pub({ estadoConectada: "sin_cuentas", conectada: null }))).toBeNull();
  });

  it.each(["sin_permiso", "sin_servicio", "error"] as const)(
    "sin Meta/TikTok legible (%s) dice que es solo lo de Gastos › Publicidad",
    (estado) => {
      expect(avisoPublicidad(pub({ estadoConectada: estado, conectada: null }))).toBe(
        "Solo Gastos › Publicidad: no se pudo leer Meta/TikTok",
      );
    },
  );

  it("con días sin importar o gasto en otra moneda avisa que la publicidad está incompleta", () => {
    expect(avisoPublicidad(pub({ faltanDias: true }))).toBe(
      "Publicidad incompleta: faltan días por importar de Meta/TikTok",
    );
    expect(avisoPublicidad(pub({ faltanDias: true, otrasMonedas: ["USD"] }))).toBe(
      "Publicidad incompleta: faltan días por importar de Meta/TikTok · sin contar el gasto en USD",
    );
  });
});
