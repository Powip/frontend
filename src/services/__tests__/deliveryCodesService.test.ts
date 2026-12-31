import axiosAuth from "@/lib/axiosAuth";
import {
  deliveryCodeCustomerMessage,
  deliveryCodeState,
  getDeliveryCodeCustomerLink,
  getDeliveryCodeSettings,
  listDeliveryCodes,
  regenerateDeliveryCode,
  rejectDeliveryCodeRelease,
  releaseDeliveryCode,
  revealDeliveryCode,
  updateDeliveryCodeSettings,
} from "../deliveryCodesService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);
const put = jest.mocked(axiosAuth.put);
const API = "http://ventas.test";
const ORDER = "11111111-2222-4333-8444-555555555555";

describe("deliveryCodesService", () => {
  const previous = process.env.NEXT_PUBLIC_API_VENTAS;
  beforeAll(() => {
    process.env.NEXT_PUBLIC_API_VENTAS = API;
  });
  afterAll(() => {
    process.env.NEXT_PUBLIC_API_VENTAS = previous;
  });
  beforeEach(() => jest.clearAllMocks());

  it("lista por pestaña", async () => {
    get.mockResolvedValue({ data: { tab: "requests", kpis: { requests: 2 }, items: [] } });
    await expect(listDeliveryCodes("requests")).resolves.toMatchObject({ kpis: { requests: 2 } });
    expect(get).toHaveBeenCalledWith(`${API}/delivery-codes`, { params: { tab: "requests" } });
  });

  it("lee el ajuste del código y lo cambia por PUT", async () => {
    get.mockResolvedValue({ data: { requireDeliveryCode: true, updatedAt: null, updatedByEmail: null } });
    await expect(getDeliveryCodeSettings()).resolves.toMatchObject({ requireDeliveryCode: true });
    expect(get).toHaveBeenCalledWith(`${API}/delivery-codes/settings`);
    put.mockResolvedValue({ data: { requireDeliveryCode: false, updatedAt: "x", updatedByEmail: "u@test" } });
    await expect(updateDeliveryCodeSettings({ requireDeliveryCode: false })).resolves.toMatchObject({ requireDeliveryCode: false });
    expect(put).toHaveBeenCalledWith(`${API}/delivery-codes/settings`, { requireDeliveryCode: false });
  });

  it("cambia solo el ajuste de la foto sin tocar el del código", async () => {
    put.mockResolvedValue({ data: { requireDeliveryCode: true, requireDeliveryPhoto: false } });
    await expect(updateDeliveryCodeSettings({ requireDeliveryPhoto: false })).resolves.toMatchObject({
      requireDeliveryPhoto: false,
    });
    expect(put).toHaveBeenLastCalledWith(`${API}/delivery-codes/settings`, { requireDeliveryPhoto: false });
  });

  it("manda solo los filtros con valor", async () => {
    get.mockResolvedValue({ data: { tab: "active", items: [], couriers: [] } });
    await listDeliveryCodes("active", { courier: "Shalom", from: "2026-12-01", to: "" });
    expect(get).toHaveBeenCalledWith(`${API}/delivery-codes`, {
      params: { tab: "active", courier: "Shalom", from: "2026-12-01" },
    });
  });

  it("acciones del dueño usan el pedido en la ruta", async () => {
    post.mockResolvedValue({ data: { orderId: ORDER, code: "0420" } });
    await expect(revealDeliveryCode(ORDER)).resolves.toMatchObject({ code: "0420" });
    await regenerateDeliveryCode(ORDER);
    await rejectDeliveryCodeRelease(ORDER);
    await getDeliveryCodeCustomerLink(ORDER);
    expect(post.mock.calls.map((call) => call[0])).toEqual([
      `${API}/delivery-codes/${ORDER}/reveal`,
      `${API}/delivery-codes/${ORDER}/regenerate`,
      `${API}/delivery-codes/${ORDER}/reject-release`,
      `${API}/delivery-codes/${ORDER}/customer-link`,
    ]);
  });

  it("liberar manda el motivo", async () => {
    post.mockResolvedValue({ data: { orderId: ORDER, status: "RELEASED", releaseStatus: "APPROVED" } });
    await releaseDeliveryCode(ORDER, "Confirmé por llamada");
    expect(post).toHaveBeenCalledWith(`${API}/delivery-codes/${ORDER}/release`, { reason: "Confirmé por llamada" });
  });

  it("el mensaje al cliente lleva el link, nunca el código", () => {
    const text = deliveryCodeCustomerMessage("Ana María Pérez", "ORD-000005", "https://www.powip.lat/rastreo/ORD-000005?k=abc");
    expect(text).toContain("Hola Ana,");
    expect(text).toContain("https://www.powip.lat/rastreo/ORD-000005?k=abc");
    expect(text).not.toMatch(/\b\d{4}\b/);
    expect(deliveryCodeCustomerMessage(null, "ORD-1", "u")).toMatch(/^Hola, /);
  });

  it("estado visible: bloqueado y solicitud mandan sobre activo", () => {
    const base = { status: "ACTIVE" as const, locked: false, releaseStatus: "NONE" as const, deliveredVia: null };
    expect(deliveryCodeState(base).label).toBe("Activo");
    expect(deliveryCodeState({ ...base, releaseStatus: "REQUESTED" }).label).toBe("Pide liberación");
    expect(deliveryCodeState({ ...base, locked: true, releaseStatus: "REQUESTED" })).toEqual({ label: "Bloqueado", badge: "error" });
    expect(deliveryCodeState({ ...base, status: "VALIDATED" }).badge).toBe("success");
    expect(deliveryCodeState({ ...base, status: "RELEASED" }).label).toBe("Liberado por ti");
  });
});
