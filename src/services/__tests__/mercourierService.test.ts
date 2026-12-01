import {
  mercourierCostBreakdown,
  normalizeMercourierCatalog,
  normalizeMercourierFinanceDay,
  normalizeMercourierFinanceDayDetail,
  normalizeMercourierPayout,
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

  it("muestra en español la línea de tiempo real de MERCourier, sin el nombre de la clave", () => {
    expect(
      normalizeMercourierTimeline([
        { at: "30/11/2026 17:50", event: "STATUS_CHANGE", event_label: "Cambio de estado", status: "ANULADO", remarks: "Anulado por la tienda vía API (clave: Powip (conexión)): el cliente canceló" },
        { at: "30/11/2026 17:50", event: "CREATED", event_label: "Pedido registrado", status: "PENDIENTE", remarks: "Envío registrado por API (clave: Powip (conexión))." },
        { status: "EN_RUTA" },
      ]),
    ).toEqual([
      { label: "Anulado", at: "30/11/2026 17:50", note: "Anulado por la tienda vía API: el cliente canceló" },
      { label: "Pedido registrado", at: "30/11/2026 17:50", note: "Envío registrado por API." },
      { label: "En ruta", at: null, note: null },
    ]);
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

describe("mercourierService · finanzas", () => {
  const rawDay = {
    date: "2026-12-01",
    shipment_counts: { total: 2, delivered: 1, on_route: 0, pending: 1, incidents: 0 },
    collected_total: 85.5,
    collected_by_merc: 85.5,
    pos_commission: 0,
    paid_directly_to_brand: 0,
    service_cost: 10,
    service_cost_in_progress: 10,
    balance: 65.5,
    balance_type: "MERC_DEBE",
    day_closed: false,
    paid_by_merc: 0,
    paid_by_store: 0,
    under_review: 0,
    pending: 65.5,
    payment_status: "en_proceso",
  };

  it("deja la caja del día en una forma fija y no suma dos veces el costo en curso", () => {
    const day = normalizeMercourierFinanceDay(rawDay);
    expect(day).toMatchObject({ date: "2026-12-01", collectedTotal: 85.5, serviceCost: 10, serviceCostInProgress: 10, balance: 65.5, paymentStatus: "en_proceso", dayClosed: false });
    expect(day?.orders).toEqual({ total: 2, delivered: 1, onRoute: 0, pending: 1, incidents: 0 });
    expect(normalizeMercourierFinanceDay(null)).toBeNull();
    expect(normalizeMercourierFinanceDay({ collected_total: 5 })).toBeNull();
  });

  it("lee los pedidos del detalle del día", () => {
    const detail = normalizeMercourierFinanceDayDetail({
      ...rawDay,
      shipments: [
        { tracking_code: "MERC-9000002", recipient_name: "Ana", recipient_district: "Barranco", status: "ENTREGADO", collected: { total: 85.5, paid_to_brand: 0 }, service_cost: 10, service_cost_in_progress: true },
        { recipient_name: "sin guía" },
      ],
    });
    expect(detail?.shipments).toEqual([
      { trackingCode: "MERC-9000002", recipientName: "Ana", recipientDistrict: "Barranco", status: "ENTREGADO", collectedTotal: 85.5, paidToBrand: 0, serviceCost: 10, costInProgress: true },
    ]);
  });

  it("lee una liquidación con los nombres de campo que lleguen", () => {
    expect(normalizeMercourierPayout({ id: 7, action: "pagar_a_cliente", amount: "120.50", paid_at: "2026-12-02", notes: "Depósito BCP" })).toEqual({
      id: "7",
      date: "2026-12-02",
      action: "pagar_a_cliente",
      amount: 120.5,
      note: "Depósito BCP",
      receiptUrl: null,
    });
    expect(normalizeMercourierPayout({}, 3)).toEqual({ id: "fila-3", date: null, action: null, amount: null, note: null, receiptUrl: null });
    expect(normalizeMercourierPayout({ id: 8, receipt_url: "https://merc.test/receipts/8.pdf" })?.receiptUrl).toBe("https://merc.test/receipts/8.pdf");
    expect(normalizeMercourierPayout("basura")).toBeNull();
  });
});

describe("mercourierService · total que paga la tienda", () => {
  it("suma el envío y los recargos (payment.charges)", () => {
    expect(
      mercourierCostBreakdown({ shipping_cost: "10.00", charges: [{ description: "Envío único (MERC Emprendedor)", amount: 3 }], charges_total: 3 } as never),
    ).toEqual({ shipping: 10, charges: [{ description: "Envío único (MERC Emprendedor)", amount: 3 }], chargesTotal: 3, total: 13 });
  });
  it("usa charges_total aunque no lleguen los recargos detallados", () => {
    expect(mercourierCostBreakdown({ shipping_cost: 10, charges_total: "2.50" } as never).total).toBe(12.5);
  });
  it("sin recargos el total es el envío; sin envío no hay total", () => {
    expect(mercourierCostBreakdown({ shipping_cost: 10 } as never).total).toBe(10);
    expect(mercourierCostBreakdown(null).total).toBeNull();
  });
});
