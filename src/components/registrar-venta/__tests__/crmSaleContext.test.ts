import { toast } from "sonner";
import { SalesChannel } from "@/enum/Order.enum";
import * as svc from "@/services/crmService";
import * as clients from "@/services/clients.service";
import { toLocalPhone } from "@/lib/crmPhone";
import {
  chatHidesPhone,
  createSaleClient,
  crmSalePayload,
  hiddenPhoneParams,
  keepHiddenPhone,
  linkSaleToConversation,
  parseCrmSaleContext,
  pickWhatsappChannel,
  withHiddenPhone,
} from "../crmSaleContext";
import type { SaleSalesChannel } from "@/services/saleContextService";
import type { Client } from "@/interfaces/ICliente";

jest.mock("sonner", () => ({ toast: { warning: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/crmService", () => ({
  linkConversationOrder: jest.fn(),
  createConversationClient: jest.fn(),
}));
jest.mock("@/services/clients.service", () => ({ createClient: jest.fn(), updateClient: jest.fn() }));
const link = svc.linkConversationOrder as jest.Mock;
const createFromChat = svc.createConversationClient as jest.Mock;
const createClient = clients.createClient as jest.Mock;
const updateClient = clients.updateClient as jest.Mock;

const q = (s: string) => new URLSearchParams(s);
const ch = (over: Partial<SaleSalesChannel>): SaleSalesChannel => ({
  id: "x",
  storeId: "s",
  type: "WHATSAPP",
  label: "WA",
  identifier: null,
  ...over,
});

beforeEach(() => jest.clearAllMocks());

describe("parseCrmSaleContext", () => {
  it("sin crmConversationId devuelve null (la página no cambia)", () => {
    expect(parseCrmSaleContext(q("orderId=1"))).toBeNull();
    expect(crmSalePayload(null)).toEqual({});
  });
  it("lee conversación, teléfono y returnTo", () => {
    const ctx = parseCrmSaleContext(
      q("crmConversationId=c1&crmPhone=51999&returnTo=%2Fcomercial%2Fventas-chat%2Fbandeja%3Fc%3Dc1"),
    );
    expect(ctx).toEqual({
      conversationId: "c1",
      phone: "51999",
      returnTo: "/comercial/ventas-chat/bandeja?c=c1",
    });
    expect(crmSalePayload(ctx)).toEqual({ conversationId: "c1" });
  });
  it("rechaza returnTo externo y usa la bandeja", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/a\\b"]) {
      const ctx = parseCrmSaleContext(q(`crmConversationId=c1&returnTo=${encodeURIComponent(bad)}`));
      expect(ctx?.returnTo).toBe("/comercial/ventas-chat/bandeja?c=c1");
    }
  });
  it("rechaza conversationId de más de 200 caracteres", () => {
    expect(parseCrmSaleContext(q(`crmConversationId=${"a".repeat(201)}`))).toBeNull();
  });
});

describe("pickWhatsappChannel", () => {
  it("elige el único canal WhatsApp activo de la tienda", () => {
    expect(pickWhatsappChannel([ch({ id: "w1" }), ch({ id: "i", type: "INSTAGRAM" })], [])).toEqual({
      id: "w1",
      type: SalesChannel.WHATSAPP,
    });
  });
  it("no elige si hay dos WhatsApp o ninguno", () => {
    expect(pickWhatsappChannel([ch({ id: "a" }), ch({ id: "b" })], ["WHATSAPP"])).toBeNull();
    expect(pickWhatsappChannel([ch({ type: "WEB" })], ["WHATSAPP"])).toBeNull();
    expect(pickWhatsappChannel([ch({ id: "a", isActive: false })], ["WHATSAPP"])).toBeNull();
  });
  it("sin canales configurados usa el canal heredado", () => {
    expect(pickWhatsappChannel([], ["TIENDA_FISICA", "WHATSAPP"])).toEqual({
      id: undefined,
      type: SalesChannel.WHATSAPP,
    });
    expect(pickWhatsappChannel([], ["TIENDA_FISICA"])).toBeNull();
  });
});

describe("linkSaleToConversation", () => {
  const ctx = { conversationId: "c1", phone: "51999", returnTo: "/x" };
  it("vincula con orderId y orderNumber", async () => {
    link.mockResolvedValue({});
    await expect(linkSaleToConversation(ctx, { id: "o1", orderNumber: "ORD-1" })).resolves.toBe(true);
    expect(link).toHaveBeenCalledWith("c1", { orderId: "o1", orderNumber: "ORD-1" });
  });
  it("omite orderNumber si no hay", async () => {
    link.mockResolvedValue({});
    await linkSaleToConversation(ctx, { id: "o1" });
    expect(link).toHaveBeenCalledWith("c1", { orderId: "o1" });
  });
  it("si falla avisa con toast y no lanza", async () => {
    link.mockRejectedValue(new Error("down"));
    await expect(linkSaleToConversation(ctx, { id: "o1" })).resolves.toBe(false);
    expect(toast.warning).toHaveBeenCalled();
  });
});

describe("teléfono oculto del chat", () => {
  const hidden = parseCrmSaleContext(q("crmConversationId=c1&crmPhoneHidden=1"));
  const base = {
    companyId: "co",
    fullName: "Ana",
    clientType: "TRADICIONAL" as const,
    province: "Lima",
    city: "Lima",
    district: "Miraflores",
    address: "Av. 1",
  };

  it("solo cuenta como oculto si la Bandeja lo marcó y no vino teléfono", () => {
    expect(chatHidesPhone(hidden)).toBe(true);
    expect(chatHidesPhone(parseCrmSaleContext(q("crmConversationId=c1")))).toBe(false);
    expect(chatHidesPhone(parseCrmSaleContext(q("crmConversationId=c1&crmPhone=51999&crmPhoneHidden=1")))).toBe(false);
    expect(chatHidesPhone(null)).toBe(false);
  });

  it("marca las peticiones a ms-ventas solo cuando el chat oculta el teléfono", () => {
    const visible = parseCrmSaleContext(q("crmConversationId=c1&crmPhone=51999"));
    expect(hiddenPhoneParams(hidden)).toEqual({ crmPhoneHidden: "1" });
    expect(hiddenPhoneParams(visible)).toBeUndefined();
    expect(hiddenPhoneParams(null)).toBeUndefined();
    expect(withHiddenPhone("/ventas/order-header/manual", hidden)).toBe("/ventas/order-header/manual?crmPhoneHidden=1");
    expect(withHiddenPhone("/ventas/x?a=1", hidden)).toBe("/ventas/x?a=1&crmPhoneHidden=1");
    expect(withHiddenPhone("/ventas/order-header/manual", visible)).toBe("/ventas/order-header/manual");
    expect(withHiddenPhone("/ventas/order-header/manual", null)).toBe("/ventas/order-header/manual");
  });

  it("crea el cliente por el chat (número real en el servidor) y guarda el resto de datos", async () => {
    createFromChat.mockResolvedValue({ id: "cl1", phoneNumber: "+51 951 *** 245" });
    // ms-ventas responde con el número real: no debe salir de createSaleClient.
    updateClient.mockResolvedValue({ id: "cl1", email: "a@b.pe", phoneNumber: "951000245" });
    const client = await createSaleClient(hidden, { ...base, email: "a@b.pe", documentType: "DNI", documentNumber: "12345678" });
    expect(createClient).not.toHaveBeenCalled();
    expect(createFromChat).toHaveBeenCalledWith("c1", {
      fullName: "Ana",
      city: "Lima",
      province: "Lima",
      district: "Miraflores",
      address: "Av. 1",
    });
    // Con la marca, ms-ventas responde con el número tapado (no se ve en la pestaña Red).
    expect(updateClient).toHaveBeenCalledWith(
      "cl1",
      { companyId: "co", email: "a@b.pe", documentType: "DNI", documentNumber: "12345678" },
      { crmPhoneHidden: "1" },
    );
    expect(client).toEqual({ id: "cl1", email: "a@b.pe", phoneNumber: "+51 951 *** 245" });
  });

  it("si falla el guardado de los datos extra, devuelve el cliente creado y avisa", async () => {
    const created = { id: "cl1", phoneNumber: "+51 951 *** 245" };
    createFromChat.mockResolvedValue(created);
    updateClient.mockRejectedValue(new Error("down"));
    await expect(createSaleClient(hidden, { ...base, email: "a@b.pe" })).resolves.toEqual(created);
    expect(toast.warning).toHaveBeenCalledWith(
      "Cliente creado, pero no se guardaron algunos datos (email, documento o referencia). Complétalos en su ficha.",
    );
  });

  it("nunca guarda un teléfono oculto como número del cliente", async () => {
    createFromChat.mockResolvedValue({ id: "cl4" });
    createClient.mockResolvedValue({ id: "cl5" });
    await createSaleClient(hidden, { ...base, phoneNumber: "+51 951 *** 245" });
    expect(createClient).not.toHaveBeenCalled();
    expect(createFromChat).toHaveBeenCalledTimes(1);
    await createSaleClient(null, { ...base, phoneNumber: "+51 951 *** 245" });
    expect(createClient).toHaveBeenCalledWith({ ...base, phoneNumber: undefined });
  });

  it("conserva oculto el teléfono al actualizar la ficha", () => {
    const prev = { id: "cl1", phoneNumber: "+51 951 *** 245" } as Client;
    const next = { id: "cl1", phoneNumber: "951000245" } as Client;
    expect(keepHiddenPhone(next, prev).phoneNumber).toBe("+51 951 *** 245");
    expect(keepHiddenPhone(next, { ...prev, phoneNumber: "999111222" })).toBe(next);
    expect(keepHiddenPhone(next, null)).toBe(next);
  });

  it("sin datos extra no hace una segunda llamada", async () => {
    createFromChat.mockResolvedValue({ id: "cl2" });
    await expect(createSaleClient(hidden, base)).resolves.toEqual({ id: "cl2" });
    expect(updateClient).not.toHaveBeenCalled();
  });

  it("si la vendedora escribió otro teléfono, o el chat no lo oculta, crea normal", async () => {
    createClient.mockResolvedValue({ id: "cl3" });
    await createSaleClient(hidden, { ...base, phoneNumber: "999111222" });
    await createSaleClient(parseCrmSaleContext(q("crmConversationId=c1&crmPhone=51999")), base);
    expect(createClient).toHaveBeenCalledTimes(2);
    expect(createFromChat).not.toHaveBeenCalled();
  });
});

describe("toLocalPhone", () => {
  it("convierte el teléfono de WhatsApp al formato de los formularios", () => {
    expect(toLocalPhone("51999111222")).toBe("999111222");
    expect(toLocalPhone("999111222")).toBe("999111222");
    expect(toLocalPhone("5491123456789")).toBe("+5491123456789");
    expect(toLocalPhone("")).toBe("");
  });
});
