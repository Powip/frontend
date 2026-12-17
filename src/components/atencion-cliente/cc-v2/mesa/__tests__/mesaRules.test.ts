import type { MesaItem } from "@/services/atencionClienteService";
import {
  adelantoOk,
  adelantoRequerido,
  faltaParaConfirmar,
  grupoMeta,
  siguienteSeleccion,
  telefonoBusqueda,
  textoRespuesta,
} from "../mesaRules";

const item = (id: string, over: Partial<MesaItem> = {}): MesaItem =>
  ({
    grupo: "llamar",
    faltan: [],
    adelanto: { estado: "no", monto: 0 },
    envio: "domicilio",
    agencia: null,
    dni: "12345678",
    order: { id, orderNumber: `ORD-${id}` },
    ...over,
  }) as unknown as MesaItem;

describe("mesaRules", () => {
  it("adelanto requerido solo si la tienda lo activa", () => {
    expect(adelantoRequerido(null)).toBe(0);
    expect(adelantoRequerido({ depositEnabled: false, depositAmount: 25 })).toBe(0);
    expect(adelantoRequerido({ depositEnabled: true, depositAmount: 25 })).toBe(25);
    expect(adelantoRequerido({ depositEnabled: true, depositAmount: Number.NaN })).toBe(0);
  });

  it("puede confirmar = datos ok + envío ok + adelanto ok", () => {
    expect(faltaParaConfirmar(item("1"), 0)).toEqual([]);
    expect(faltaParaConfirmar(item("1"), 25)).toEqual(["adelanto"]);
    expect(faltaParaConfirmar(item("1", { faltan: ["DNI"], adelanto: { estado: "pagado", monto: 25 } }), 25)).toEqual(["DNI"]);
    // Un comprobante por validar no cuenta: lo valida Finanzas.
    expect(adelantoOk(item("1", { adelanto: { estado: "por_validar", monto: 25 } }), 25)).toBe(false);
    expect(adelantoOk(item("1", { adelanto: { estado: "pagado", monto: 20 } }), 25)).toBe(false);
    expect(adelantoOk(item("1", { adelanto: { estado: "pagado", monto: 25 } }), 25)).toBe(true);
  });

  it("subtítulo de «Llamar ahora» usa las horas de escalado", () => {
    expect(grupoMeta("llamar", 3).sub).toContain("3 h");
    expect(grupoMeta("nc", 2).titulo).toBe("No contesta");
  });

  it("selección: conserva la actual y salta la que salió", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(siguienteSeleccion(items, null)).toBe("a");
    expect(siguienteSeleccion(items, "b")).toBe("b");
    expect(siguienteSeleccion(items, "b", "b")).toBe("a");
    expect(siguienteSeleccion([item("b")], "b", "b")).toBeNull();
  });

  it("teléfono de búsqueda = últimos 9 dígitos", () => {
    expect(telefonoBusqueda("+51 913 871 507")).toBe("913871507");
    expect(telefonoBusqueda(null)).toBe("");
  });

  it("respuestas rápidas con nombre, pedido y monto", () => {
    expect(textoRespuesta("adel", { nombre: "Ana", pedido: "ORD-1", adelanto: 25 })).toContain("ORD-1");
    expect(textoRespuesta("adel", { nombre: "Ana", pedido: "ORD-1", adelanto: 25 })).toContain("S/ 25.00");
    expect(textoRespuesta("agen", { nombre: "", pedido: "", adelanto: 0, agencia: "Shalom Miraflores" })).toContain("Shalom Miraflores");
  });
});
