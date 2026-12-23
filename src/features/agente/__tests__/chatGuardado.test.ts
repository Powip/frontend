import {
  claveChat,
  guardarChat,
  leerChat,
  RECARGA_VIGENTE_MS,
  recargaVigente,
} from "../conversacion";

describe("conversación guardada en la pestaña", () => {
  beforeEach(() => sessionStorage.clear());

  it("separa por usuario y empresa", () => {
    expect(claveChat("u1", "e1")).not.toBe(claveChat("u1", "e2"));
    expect(claveChat(undefined, undefined)).toBe("powip-agente-chat:-:-");
  });

  it("guarda y lee la conversación con la marca de recarga", () => {
    const clave = claveChat("u1", "e1");
    guardarChat(clave, {
      mensajes: [{ id: "1", rol: "usuario", texto: "No puedo imprimir la guía" }],
      conversacionId: "c1",
      abierto: true,
      automaticos: 1,
      recargaPendienteEn: 1_000,
    });
    expect(leerChat(clave)).toEqual({
      mensajes: [{ id: "1", rol: "usuario", texto: "No puedo imprimir la guía" }],
      conversacionId: "c1",
      abierto: true,
      automaticos: 1,
      recargaPendienteEn: 1_000,
    });
  });

  it("ignora datos rotos", () => {
    sessionStorage.setItem("x", "{no es json");
    expect(leerChat("x")).toBeNull();
    sessionStorage.setItem("y", JSON.stringify({ mensajes: "no" }));
    expect(leerChat("y")).toBeNull();
    expect(leerChat("nada")).toBeNull();
  });

  it("solo sigue solo si la recarga es reciente", () => {
    const base = { mensajes: [], abierto: true, automaticos: 1 };
    expect(recargaVigente({ ...base, recargaPendienteEn: 10_000 }, 12_000)).toBe(true);
    expect(
      recargaVigente({ ...base, recargaPendienteEn: 10_000 }, 10_000 + RECARGA_VIGENTE_MS),
    ).toBe(false);
    expect(recargaVigente(base, 12_000)).toBe(false);
    expect(recargaVigente(null)).toBe(false);
  });
});
