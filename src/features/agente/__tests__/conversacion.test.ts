import {
  formatearUsd,
  historialPara,
  type MensajeChat,
  storeIdsDe,
  sugerenciasActuales,
} from "../conversacion";

const m = (
  rol: "usuario" | "agente",
  texto: string,
  extra: Partial<MensajeChat> = {},
): MensajeChat => ({
  id: `${rol}-${texto}`,
  rol,
  texto,
  ...extra,
});

describe("historialPara", () => {
  it("quita errores locales y deja solo los últimos turnos", () => {
    const mensajes = [
      m("usuario", "a"),
      m("agente", "fallo", { error: true }),
      m("usuario", "b"),
      m("agente", "c"),
      m("usuario", "d"),
    ];
    expect(historialPara(mensajes, 3)).toEqual([
      { rol: "usuario", texto: "b" },
      { rol: "agente", texto: "c" },
      { rol: "usuario", texto: "d" },
    ]);
  });
});

describe("storeIdsDe", () => {
  it("deja ids únicos, sin vacíos y ordenados", () => {
    expect(storeIdsDe([{ id: "b" }, { id: "a" }, { id: "b" }, { id: null }, {}])).toEqual([
      "a",
      "b",
    ]);
    expect(storeIdsDe(undefined)).toEqual([]);
  });
});

describe("sugerenciasActuales", () => {
  it("no sugiere nada mientras hay una propuesta pendiente de confirmar", () => {
    const accion = {
      id: "x",
      nuevoEstado: "PREPARADO",
      etiquetaEstado: "Preparado",
      pedidos: [],
      excluidos: [],
      expiraEn: "",
    };
    expect(
      sugerenciasActuales([
        m("agente", "ok", { accion, estadoAccion: "pendiente", sugerencias: ["s"] }),
      ]),
    ).toEqual([]);
    expect(sugerenciasActuales([m("agente", "ok", { sugerencias: ["s"] })])).toEqual(["s"]);
    expect(sugerenciasActuales([m("usuario", "hola")])).toEqual([]);
  });
});

describe("formatearUsd", () => {
  it("muestra dólares con decimales", () => {
    expect(formatearUsd(0.002)).toBe("US$ 0.002");
    expect(formatearUsd(1)).toBe("US$ 1.00");
  });
});
