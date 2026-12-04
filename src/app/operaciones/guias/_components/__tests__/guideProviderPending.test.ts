import { guideProviderPending, needsShalom, shalomPendingOrders } from "../guideProviderPending";

// FEAT-39 T6 (6.10) — pedidos de una guía aprobada que faltan registrar en el courier integrado. Shalom usa la misma
// regla que el botón «Registrar en Shalom (N)» de «Gestionar»; Olva, la del registro masivo; EVA y Aliclik, las del modal.

type Order = Record<string, string | null | undefined>;
const byId = (orders: Record<string, Order>) => new Map(Object.entries(orders));
const guide = (courierName: string | null, orderIds: string[], status = "APROBADA") => ({ status, courierName, orderIds });

describe("needsShalom / shalomPendingOrders: sin estado de Shalom o FALLIDO", () => {
  it.each([
    [undefined, true],
    [null, true],
    ["", true],
    ["FALLIDO", true],
    ["PENDIENTE", false],
    ["EXITOSO", false],
    ["EN_TRANSITO", false],
    ["ENTREGADO", false],
  ] as const)("shalomStatus %s → %s", (shalomStatus, expected) => {
    expect(needsShalom({ shalomStatus })).toBe(expected);
  });

  it("filtra conservando el orden", () => {
    const orders = [{ id: "a", shalomStatus: "EXITOSO" }, { id: "b", shalomStatus: "FALLIDO" }, { id: "c" }];
    expect(shalomPendingOrders(orders).map((o) => o.id)).toEqual(["b", "c"]);
  });
});

describe("guideProviderPending", () => {
  const orders = byId({
    s1: { shalomStatus: null },
    s2: { shalomStatus: "FALLIDO" },
    s3: { shalomStatus: "PENDIENTE" },
    o1: { status: "EN_ENVIO", externalTrackingNumber: null },
    o2: { status: "EN_ENVIO", externalTrackingNumber: "3223015-26" },
    o3: { status: "ENTREGADO", externalTrackingNumber: null },
    e1: { evaStatus: null },
    e2: { evaStatus: "CREATED" },
    a1: { aliclikDispatchStatus: null },
    a2: { aliclikDispatchStatus: "SENT" },
  });

  it("Shalom aprobada: cuenta los pedidos sin registrar o fallidos", () => {
    expect(guideProviderPending(guide("Shalom", ["s1", "s2", "s3"]), orders)).toEqual({ provider: "SHALOM", pending: 2 });
    expect(guideProviderPending(guide(" SHALOM ", ["s3"]), orders)).toEqual({ provider: "SHALOM", pending: 0 });
  });

  it("Olva aprobada: los que se pueden registrar (salió del almacén sin guía de Olva)", () => {
    expect(guideProviderPending(guide("Olva Courier", ["o1", "o2", "o3"]), orders)).toEqual({ provider: "OLVA", pending: 1 });
  });

  it("EVA y Aliclik aprobadas: la regla de su botón en «Gestionar»", () => {
    expect(guideProviderPending(guide("EVA", ["e1", "e2"]), orders)).toEqual({ provider: "EVA", pending: 1 });
    expect(guideProviderPending(guide("Aliclik", ["a1", "a2"]), orders)).toEqual({ provider: "ALICLIK", pending: 1 });
  });

  it("solo guías APROBADA: creada o entregada no tienen pendientes", () => {
    expect(guideProviderPending(guide("Shalom", ["s1"], "CREADA"), orders)).toEqual({ provider: "SHALOM", pending: 0 });
    expect(guideProviderPending(guide("Shalom", ["s1"], "ENTREGADA"), orders)).toEqual({ provider: "SHALOM", pending: 0 });
  });

  it("courier no integrado o sin courier: sin proveedor", () => {
    expect(guideProviderPending(guide("Motorizado Propio", ["s1"]), orders)).toEqual({ provider: null, pending: 0 });
    expect(guideProviderPending(guide(null, ["s1"]), orders)).toEqual({ provider: null, pending: 0 });
  });

  it("un pedido que no está en la lista cargada no se cuenta (no se sabe si falta)", () => {
    expect(guideProviderPending(guide("Shalom", ["s1", "no-cargado"]), orders)).toEqual({ provider: "SHALOM", pending: 1 });
    expect(guideProviderPending({ status: "APROBADA", courierName: "Shalom" }, orders)).toEqual({ provider: "SHALOM", pending: 0 });
  });
});
