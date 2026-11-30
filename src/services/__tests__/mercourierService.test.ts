import {
  normalizeMercourierCatalog,
  normalizeMercourierTimeline,
  toMercourierUiError,
} from "@/services/mercourierService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

describe("mercourierService · catálogo", () => {
  it("acepta listas de objetos", () => {
    const catalog = normalizeMercourierCatalog({
      services: [{ code: "normal", label: "MERC Emprendedor" }, { code: "express", label: "MERC Express" }],
      branches: [{ id: 1013, name: "Sede Miraflores", address: "Av. Larco 1", district: "Miraflores" }],
      districts: [
        { name: "Surco", rates: { normal: 12, express: null } },
        { name: "Miraflores", rates: { normal: "10.00", express: 18 } },
      ],
      next_service_date: "2026-12-01",
    });
    expect(catalog.services).toEqual([
      { value: "normal", label: "MERC Emprendedor" },
      { value: "express", label: "MERC Express" },
    ]);
    expect(catalog.branches).toEqual([{ id: 1013, name: "Sede Miraflores", detail: "Av. Larco 1, Miraflores" }]);
    expect(catalog.districts.map((district) => district.name)).toEqual(["Miraflores", "Surco"]);
    expect(catalog.districts[0].rates).toEqual({ normal: 10, express: 18 });
    expect(catalog.districts[1].rates.express).toBeNull();
    expect(catalog.nextServiceDate).toBe("2026-12-01");
  });

  it("acepta mapas y textos sueltos, y no falla con datos vacíos", () => {
    const catalog = normalizeMercourierCatalog({
      services: { normal: "MERC Emprendedor", full_fitment: "Full Fitment" },
      districts: { Miraflores: { normal: 10, express: null }, Surco: { normal: 12 } },
    });
    expect(catalog.services).toEqual([
      { value: "normal", label: "MERC Emprendedor" },
      { value: "full_fitment", label: "Full Fitment" },
    ]);
    expect(catalog.districts).toEqual([
      { name: "Miraflores", rates: { normal: 10, express: null } },
      { name: "Surco", rates: { normal: 12 } },
    ]);
    expect(normalizeMercourierCatalog(null)).toEqual({ services: [], branches: [], districts: [], nextServiceDate: null });
    expect(normalizeMercourierCatalog({ services: ["express"] }).services).toEqual([{ value: "express", label: "Express" }]);
  });
});

describe("mercourierService · seguimiento y errores", () => {
  it("arma la línea de tiempo con los nombres de campo que lleguen", () => {
    expect(
      normalizeMercourierTimeline([
        { status: "PENDIENTE", label: "Pedido registrado", at: "2026-11-30T15:00:00Z" },
        { status_label: "En ruta", occurred_at: "2026-12-01T14:00:00Z", note: "Motorizado Juan" },
        "basura",
      ]),
    ).toEqual([
      { label: "Pedido registrado", at: "2026-11-30T15:00:00Z", note: null },
      { label: "En ruta", at: "2026-12-01T14:00:00Z", note: "Motorizado Juan" },
    ]);
    expect(normalizeMercourierTimeline(undefined)).toEqual([]);
  });

  it("traduce los errores del servidor", () => {
    const fail = (status: number, data: unknown, headers = {}) =>
      Object.assign(new Error("x"), { isAxiosError: true, response: { status, data, headers } });

    expect(toMercourierUiError(fail(409, { code: "duplicate_reference", message: "Ya existe.", existingTrackingCode: "MERC-1" }), "f")).toEqual(
      expect.objectContaining({ code: "duplicate_reference", message: "Ya existe.", existingTrackingCode: "MERC-1" }),
    );
    expect(toMercourierUiError(fail(429, { code: "rate_limited", message: "Espera." }, { "retry-after": "7" }), "f").retryAfterSeconds).toBe(7);
    expect(toMercourierUiError(fail(400, { message: ["Escribe el motivo.", "Elige el distrito."] }), "f").message).toBe("Escribe el motivo. Elige el distrito.");
    expect(toMercourierUiError(fail(422, { message: "m", fields: { recipient_phone: ["malo"], x: "y" } }), "f").fields).toEqual({ recipient_phone: ["malo"], x: ["y"] });
    expect(toMercourierUiError(Object.assign(new Error("net"), { isAxiosError: true }), "f").message).toMatch(/No pudimos conectar/);
    expect(toMercourierUiError(new Error("otro"), "Mensaje base").message).toBe("Mensaje base");
  });
});
