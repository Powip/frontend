import axiosAuth from "@/lib/axiosAuth";
import {
  cancelDeliveryLink,
  closeDeliveryLinkDay,
  createDeliveryLink,
  deliveryLinkError,
  deliveryLinkMessage,
  getDeliveryLink,
  getDeliveryLinkClosing,
  listDeliveryLinks,
  listGuideDeliveryLinks,
  receiveDeliveryLinkCash,
  reassignDeliveryLinkOrder,
  returnDeliveryLinkOrderToPrepared,
  settleDeliveryLinkGuide,
  whatsappUrl,
} from "../deliveryLinksService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);
const API = "http://ventas.test";

describe("deliveryLinksService", () => {
  const previous = process.env.NEXT_PUBLIC_API_VENTAS;
  beforeAll(() => {
    process.env.NEXT_PUBLIC_API_VENTAS = API;
  });
  afterAll(() => {
    process.env.NEXT_PUBLIC_API_VENTAS = previous;
  });
  beforeEach(() => jest.clearAllMocks());

  it("lista activos o historial", async () => {
    get.mockResolvedValue({ data: { items: [], kpis: { activeLinks: 1 } } });
    await expect(listDeliveryLinks("history")).resolves.toMatchObject({ kpis: { activeLinks: 1 } });
    expect(get).toHaveBeenCalledWith(`${API}/delivery-links`, { params: { status: "history" } });
  });

  it('reasignar manda el link de destino', async () => {
    post.mockResolvedValue({ data: { action: 'REASSIGNED' } });
    await expect(reassignDeliveryLinkOrder('l1', 'o1', 'l2')).resolves.toEqual({ action: 'REASSIGNED' });
    expect(post).toHaveBeenCalledWith(`${API}/delivery-links/l1/orders/o1/reassign`, { targetLinkId: 'l2' });
  });

  it('devolver a preparado y cerrar la guía llaman sus rutas', async () => {
    post.mockResolvedValue({ data: { action: 'RETURNED' } });
    await returnDeliveryLinkOrderToPrepared('l1', 'o1');
    expect(post).toHaveBeenCalledWith(`${API}/delivery-links/l1/orders/o1/return-to-prepared`);
    post.mockResolvedValue({ data: { state: 'DELIVERED' } });
    await expect(settleDeliveryLinkGuide('l1')).resolves.toEqual({ state: 'DELIVERED' });
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/settle-guide`);
  });

  it("links de una guía", async () => {
    get.mockResolvedValue({ data: { items: [{ id: "l1" }] } });
    await expect(listGuideDeliveryLinks("g-1")).resolves.toEqual([{ id: "l1" }]);
    expect(get).toHaveBeenCalledWith(`${API}/delivery-links/by-guide/g-1`);
  });

  it("crea, pide el detalle y anula con motivo", async () => {
    post.mockResolvedValueOnce({ data: { link: { id: "l1" }, url: "http://rep/rep/x" } });
    const input = { guideId: "g-1", driverName: "Carlos", courierName: "Shalom", validity: "TODAY" as const };
    await expect(createDeliveryLink(input)).resolves.toMatchObject({ url: "http://rep/rep/x" });
    expect(post).toHaveBeenCalledWith(`${API}/delivery-links`, input);

    get.mockResolvedValue({ data: { link: { id: "l1" }, url: null, orders: [] } });
    await getDeliveryLink("l1");
    expect(get).toHaveBeenCalledWith(`${API}/delivery-links/l1`);

    post.mockResolvedValueOnce({ data: { link: { id: "l1", status: "CANCELLED" } } });
    await expect(cancelDeliveryLink("l1", "Cambió de ruta")).resolves.toMatchObject({ status: "CANCELLED" });
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/cancel`, { reason: "Cambió de ruta" });
  });

  it("parte 5: lee el cierre, cierra el día y recibe el efectivo", async () => {
    get.mockResolvedValue({ data: { closing: null, canClose: true } });
    await expect(getDeliveryLinkClosing("l1")).resolves.toMatchObject({ canClose: true });
    expect(get).toHaveBeenCalledWith(`${API}/delivery-links/l1/closing`);

    post.mockResolvedValue({ data: {} });
    await closeDeliveryLinkDay("l1", "  No volvió a tiempo ");
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/close`, { note: "No volvió a tiempo" });
    await closeDeliveryLinkDay("l1", "   ");
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/close`, {});

    await receiveDeliveryLinkCash("l1", 80, " Faltó vuelto ");
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/closing/receive-cash`, { amount: 80, note: "Faltó vuelto" });
    await receiveDeliveryLinkCash("l1", 0);
    expect(post).toHaveBeenLastCalledWith(`${API}/delivery-links/l1/closing/receive-cash`, { amount: 0 });
  });

  it("WhatsApp: celular de 9 dígitos con 51; sin celular, wa.me sin número", () => {
    expect(whatsappUrl("987 654 321", "hola")).toBe("https://wa.me/51987654321?text=hola");
    expect(whatsappUrl("+51987654321", "a b")).toBe("https://wa.me/51987654321?text=a%20b");
    expect(whatsappUrl(null, "hola")).toBe("https://wa.me/?text=hola");
  });

  it("mensaje con validez y número de pedidos", () => {
    const text = deliveryLinkMessage({ driverName: "Carlos", validity: "48H", counts: { orders: 3, delivered: 0, failed: 0, pending: 3 } }, "http://x/rep/t");
    expect(text).toBe("Hola Carlos, este es tu link de pedidos (3). Válido 48 horas: http://x/rep/t");
  });

  it("errores: mensaje del backend o el genérico", () => {
    expect(deliveryLinkError({ response: { data: { message: "Pedido ORD-3 no está listo" } } }, "x")).toBe("Pedido ORD-3 no está listo");
    expect(deliveryLinkError({ response: { data: { message: ["Escribe el motivo"] } } }, "x")).toBe("Escribe el motivo");
    expect(deliveryLinkError({ response: { data: { message: "Bad Request Exception" } } }, "genérico")).toBe("genérico");
    expect(deliveryLinkError(new Error("red"), "genérico")).toBe("genérico");
  });
});
