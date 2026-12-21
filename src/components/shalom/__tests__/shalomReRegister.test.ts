import { canCheckReRegister, decideReRegister } from "../shalomReRegister";

const NOW = new Date("2026-12-21T15:00:00Z").getTime();
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const snap = (over: Record<string, unknown> = {}) => ({
  statusKey: "origen",
  registeredAt: hoursAgo(30),
  syncedAt: hoursAgo(0),
  search: { success: true },
  ...over,
});

const guide = { courierName: "Shalom", status: "APROBADA" };
const order = { status: "EN_ENVIO", externalTrackingNumber: "105935474", shippingCode: "DN9M", shalomStatus: "PENDIENTE" };

describe("canCheckReRegister", () => {
  it("pedido con guía de Shalom en guía de Shalom: sí", () => {
    expect(canCheckReRegister(guide, order)).toBe(true);
  });

  it.each(["EN_ENVIO", "ASIGNADO_A_GUIA", "DESPACHADO"])("pedido en %s: sí", (status) => {
    expect(canCheckReRegister(guide, { ...order, status })).toBe(true);
  });

  it.each<[string, object, object]>([
    ["otro courier", { courierName: "Olva" }, {}],
    ["sin número de guía", {}, { externalTrackingNumber: null }],
    ["sin código", {}, { shippingCode: null }],
    ["fallido (usa su reintento)", {}, { shalomStatus: "FALLIDO" }],
    ["pedido entregado", {}, { status: "ENTREGADO" }],
    ["pedido anulado", {}, { status: "ANULADO" }],
    ["guía entregada", { status: "ENTREGADA" }, {}],
    ["guía cancelada", { status: "CANCELADA" }, {}],
  ])("%s: no", (_, g, o) => {
    expect(canCheckReRegister({ ...guide, ...g }, { ...order, ...o })).toBe(false);
  });
});

describe("decideReRegister", () => {
  it.each(["registrado", "origen", "cancelado"])("pasadas 24 h y en %s: se ofrece", (statusKey) => {
    expect(decideReRegister(snap({ statusKey }), NOW)).toEqual({ kind: "offer" });
  });

  it.each(["transito", "destino", "reparto", "entregado", "devuelto"])("ya movido (%s): no", (statusKey) => {
    expect(decideReRegister(snap({ statusKey }), NOW)).toEqual({ kind: "moved" });
  });

  it("menos de 24 h: dice desde cuándo", () => {
    expect(decideReRegister(snap({ registeredAt: hoursAgo(23) }), NOW)).toEqual({
      kind: "wait",
      availableAt: new Date(NOW + 3_600_000),
    });
  });

  it.each<[string, object | undefined]>([
    ["sin respuesta", undefined],
    ["sin hora de registro", { registeredAt: undefined }],
    ["estado desconocido", { statusKey: "desconocido" }],
    ["sin estado", { statusKey: undefined }],
    ["Shalom no encontró la guía", { search: { success: false } }],
  ])("%s: no se ofrece", (_, over) => {
    expect(decideReRegister(over === undefined ? undefined : snap(over), NOW)).toEqual({ kind: "unknown" });
  });

  it("al confirmar exige estado recién consultado", () => {
    expect(decideReRegister(snap({ syncedAt: hoursAgo(2) }), NOW, { requireFresh: true })).toEqual({ kind: "unknown" });
    expect(decideReRegister(snap(), NOW, { requireFresh: true })).toEqual({ kind: "offer" });
  });

  it("una guía anulada por Shalom ya no se vuelve a consultar: vale lo guardado", () => {
    const stale = snap({ statusKey: "cancelado", syncedAt: hoursAgo(20) });
    expect(decideReRegister(stale, NOW, { requireFresh: true })).toEqual({ kind: "offer" });
  });
});
