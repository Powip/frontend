import {
  accionesPendientes,
  chatVacio,
  claveChat,
  guardarChat,
  hayConfirmandose,
  leerChat,
  RECARGA_VIGENTE_MS,
  type MensajeChat,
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

  it("chat nuevo: sin mensajes, conversación, automáticos ni recarga pendiente, y lo guardado queda vacío", () => {
    const clave = claveChat("u1", "e1");
    guardarChat(clave, {
      mensajes: [{ id: "1", rol: "usuario", texto: "hola" }],
      conversacionId: "c1",
      abierto: true,
      automaticos: 2,
      recargaPendienteEn: 1_000,
    });
    guardarChat(clave, chatVacio(true));
    expect(leerChat(clave)).toEqual({ mensajes: [], conversacionId: undefined, abierto: true, automaticos: 0, recargaPendienteEn: undefined });
    expect(recargaVigente(leerChat(clave), 1_500)).toBe(false);
  });

  it("encuentra las acciones que esperan confirmar y las que se están confirmando", () => {
    const accion = (id: string) => ({ id } as NonNullable<MensajeChat["accion"]>);
    const mensajes: MensajeChat[] = [
      { id: "1", rol: "agente", texto: "a", accion: accion("acc-1"), estadoAccion: "pendiente" },
      { id: "2", rol: "agente", texto: "b", accion: accion("acc-2"), estadoAccion: "confirmada" },
      { id: "3", rol: "agente", texto: "c", accion: accion("acc-3"), estadoAccion: "cancelada" },
      { id: "4", rol: "agente", texto: "d", accion: accion("acc-4"), estadoAccion: "pendiente" },
    ];
    expect(accionesPendientes(mensajes)).toEqual(["acc-1", "acc-4"]);
    expect(hayConfirmandose(mensajes)).toBe(false);
    expect(hayConfirmandose([...mensajes, { id: "5", rol: "agente", texto: "e", accion: accion("acc-5"), estadoAccion: "confirmando" }])).toBe(true);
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
