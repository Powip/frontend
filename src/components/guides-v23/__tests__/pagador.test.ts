import { calcularPagador, guardarPagador, pagadorPayload, type PagadorBase } from "../pagador";
import axiosAuth from "@/lib/axiosAuth";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

const base = (patch: Partial<PagadorBase> = {}): PagadorBase => ({
  id: "o-1", fletePaga: null, envioCents: 1000, saldoCents: 11000, enAgencia: true, tarifaCents: 800, ...patch,
});

describe("quién paga el flete de un pedido", () => {
  it("sin definir en la venta lo paga el negocio y no cambia nada", () => {
    expect(calcularPagador(base())).toMatchObject({ paga: "negocio", envioCents: 1000, saldoCents: 11000, cambia: false, error: null });
  });

  it("en la agencia pide qué hacer con lo ya cobrado y después lo resta del saldo", () => {
    const sinElegir = calcularPagador(base(), { paga: "cliente" });
    expect(sinElegir).toMatchObject({ pagaEnAgencia: true, envioCents: 1000, saldoCents: 11000, yaCobrado: { corresponde: "restar", elegido: false } });
    expect(calcularPagador(base(), { paga: "cliente", yaCobrado: "restar" })).toMatchObject({ envioCents: 0, saldoCents: 10000, porDevolverCents: 0 });
  });

  it("si el saldo no alcanza, corresponde devolver la diferencia", () => {
    expect(calcularPagador(base({ saldoCents: 300 }), { paga: "cliente", yaCobrado: "restar" }).yaCobrado?.elegido).toBe(false);
    expect(calcularPagador(base({ saldoCents: 300 }), { paga: "cliente", yaCobrado: "devolver" })).toMatchObject({ saldoCents: 0, porDevolverCents: 700 });
  });

  it("a domicilio usa la tarifa si la venta no cobró, y no acepta S/ 0", () => {
    const casa = base({ envioCents: 0, saldoCents: 10000, enAgencia: false });
    expect(calcularPagador(casa, { paga: "cliente" })).toMatchObject({ envioCents: 800, saldoCents: 10800, cambia: true });
    expect(calcularPagador(casa, { paga: "cliente", envio: "0" }).error).toBe("Si no le cobras, elige Negocio");
    expect(calcularPagador({ ...casa, tarifaCents: null }, { paga: "cliente" }).error).toBe("Escribe cuánto le cobras");
  });

  it("editar el monto cambia el saldo; un monto mal escrito es un error y no cambia nada", () => {
    expect(calcularPagador(base(), { envio: "12,5" })).toMatchObject({ envioCents: 1250, saldoCents: 11250, cambia: true });
    expect(calcularPagador(base(), { envio: "abc" })).toMatchObject({ envioCents: 1000, cambia: false, error: "Escribe un monto válido" });
  });

  it("manda solo lo que cambia, en lotes de 100", async () => {
    const filas = new Map([
      ["a", calcularPagador(base())],
      ["b", calcularPagador(base(), { paga: "cliente", yaCobrado: "restar" })],
      ["c", calcularPagador(base(), { envio: "15" })],
    ]);
    expect(pagadorPayload(filas)).toEqual([
      { id: "b", fletePaga: "cliente", yaCobrado: "restar" },
      { id: "c", fletePaga: "negocio", envioCobrado: 15 },
    ]);
    const post = axiosAuth.post as jest.Mock;
    post.mockResolvedValue({ data: { cambiados: [{ id: "x" }], omitidos: [] } });
    const muchos = Array.from({ length: 150 }, (_, i) => ({ id: String(i), fletePaga: "negocio" as const }));
    expect((await guardarPagador(muchos, { motivo: "m" })).cambiados).toHaveLength(2);
    expect(post.mock.calls.map(([, body]) => body.orders.length)).toEqual([100, 50]);
  });
});
