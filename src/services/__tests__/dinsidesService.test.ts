import axiosAuth from "@/lib/axiosAuth";
import {
  createDinsidesShipment,
  dinsidesPrice,
  getDinsidesLabel,
  listDinsidesShipments,
  normalizeDinsidesAccount,
  pullDinsidesShipments,
  normalizeDinsidesTimeline,
  toDinsidesUiError,
  validateDinsidesShipment,
} from "@/services/dinsidesService";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const http = axiosAuth as unknown as { get: jest.Mock; post: jest.Mock };
const axiosError = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  Object.assign(new Error("fail"), { isAxiosError: true, response: { status, data, headers } });

beforeEach(() => jest.clearAllMocks());

describe("dinsidesService · cuenta", () => {
  it("normaliza /v1/cuenta y detecta el servicio agencia", () => {
    const account = normalizeDinsidesAccount({
      modo: "live",
      cliente: { nombre: "Tienda" },
      marcas: [
        {
          alias: "M-1",
          nombre: "Marca",
          puede_escribir: true,
          direcciones_recojo: [
            {
              alias: "D-1",
              nombre: "Casa",
              linea: "Av. 1",
              distrito: "Lince",
              predeterminada: true,
            },
          ],
          turnos: [{ codigo: "tarde", nombre: "Tarde" }],
        },
        { nombre: "sin alias" },
      ],
      servicios: [{ codigo: "entrega", nombre: "Entrega" }, { codigo: "agencia" }],
      tamanos: [{ codigo: "a4", nombre: "A4" }],
      metodos_pago: [{ codigo: "yape_plin" }],
    });
    expect(account.mode).toBe("live");
    expect(account.clientName).toBe("Tienda");
    expect(account.brands).toHaveLength(1);
    expect(account.brands[0].pickupAddresses[0]).toEqual({
      alias: "D-1",
      name: "Casa",
      detail: "Av. 1, Lince",
      isDefault: true,
      hasCoverage: true,
    });
    expect(account.services.map((s) => s.value)).toEqual(["entrega", "agencia"]);
    expect(account.services[1].label).toBe("Agencia (Shalom)");
    expect(account.hasAgency).toBe(true);
    expect(normalizeDinsidesAccount(null).hasAgency).toBe(false);
  });

  it("línea de tiempo y precio", () => {
    expect(
      normalizeDinsidesTimeline([{ estado: "EN_RUTA", fecha: "2026-12-04T10:00:00Z" }, "x"]),
    ).toEqual([{ status: "en_ruta", label: "En ruta", at: "2026-12-04T10:00:00Z" }]);
    expect(dinsidesPrice({ precio: { monto: "12.5" } })).toBe(12.5);
    expect(dinsidesPrice({ precio: null })).toBeNull();
  });
});

describe("dinsidesService · llamadas", () => {
  it("revisar manda dryRun; registrar manda la llave de registro", async () => {
    http.post.mockResolvedValue({ data: { dryRun: true } });
    const input = {
      nombre: "A",
      telefono: "987654321",
      servicio: "entrega",
      tamano: "estandar",
      contenido: "x",
      metodoCobro: "no_cobrar",
      montoCobro: 0,
      fechaEnvio: "2026-12-05",
      direccion: { distrito: "Lince" },
    } as const;
    await validateDinsidesShipment(input);
    expect(http.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/dinsides\/shipments$/), {
      ...input,
      dryRun: true,
    });
    await createDinsidesShipment(input, "llave-1");
    expect(http.post).toHaveBeenLastCalledWith(expect.any(String), input, {
      headers: { "Idempotency-Key": "llave-1" },
    });
  });

  it("«Traer» manda el contexto solo si hay otras ventas con el mismo celular", async () => {
    http.post.mockResolvedValue({ data: { results: [] } });
    await pullDinsidesShipments(["a"]);
    await pullDinsidesShipments(["a"], []);
    await pullDinsidesShipments(["a"], ["b"]);
    expect(http.post.mock.calls.map((c) => c[1])).toEqual([
      { orderIds: ["a"] },
      { orderIds: ["a"] },
      { orderIds: ["a"], contextOrderIds: ["b"] },
    ]);
  });

  it("la lista manda las ventas separadas por coma", async () => {
    http.get.mockResolvedValue({ data: { items: [] } });
    await listDinsidesShipments({ orderIds: ["a", "b"], perPage: 100 });
    expect(http.get).toHaveBeenCalledWith(expect.stringMatching(/\/dinsides\/shipments$/), {
      params: { orderIds: "a,b", perPage: 100 },
    });
  });

  it("si la etiqueta falla, lee el error JSON que llega como Blob", async () => {
    const body = new Blob(
      [JSON.stringify({ code: "dinsides_unavailable", message: "Dinsides no responde." })],
      { type: "application/json" },
    );
    http.get.mockRejectedValue(axiosError(502, body));
    const error = await getDinsidesLabel("TEST-1").catch((err) => err);
    expect(toDinsidesUiError(error, "x").message).toBe("Dinsides no responde.");
  });
});

describe("dinsidesService · errores", () => {
  it("campos, espera y número ya registrado", () => {
    const ui = toDinsidesUiError(
      axiosError(429, {
        code: "LIMITE_POR_MINUTO",
        message: "Espera.",
        retryAfterSeconds: 30,
        existingTrackingCode: "TEST-5",
        fields: [{ campo: "destinatario.telefono", mensaje: "Mal." }],
      }),
      "fallback",
    );
    expect(ui).toMatchObject({
      code: "LIMITE_POR_MINUTO",
      retryAfterSeconds: 30,
      existingTrackingCode: "TEST-5",
    });
    expect(ui.fields["destinatario.telefono"]).toEqual(["Mal."]);
    expect(toDinsidesUiError(new Error("x"), "fallback").message).toBe("fallback");
  });
});
