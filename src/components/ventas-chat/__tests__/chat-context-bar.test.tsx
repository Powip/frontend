import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import ChatContextBar, { agencyMessage, money, orderStatusLabel } from "@/components/ventas-chat/ChatContextBar";
import * as svc from "@/services/crmContext";
import type { Conversation } from "@/types/crm";
import type { ConversationContext, OpenOrder } from "@/types/crmContext";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/services/crmContext", () => ({
  getConversationContext: jest.fn(),
  setConversationZone: jest.fn(),
  setConversationAgency: jest.fn(),
  getAgenciesForCity: jest.fn(),
}));
const s = svc as jest.Mocked<typeof svc>;

const conv = { id: "c1", contactName: "María López", contactPhone: "51913871507", channel: "whatsapp" } as Conversation;

const order = (over: Partial<OpenOrder> = {}): OpenOrder => ({
  id: "o1",
  orderNumber: "PED-0042",
  storeId: "s1",
  status: "EN_ENVIO",
  courier: "Shalom",
  deliveryType: "AGENCY",
  agency: "Arequipa Centro",
  total: 120,
  paid: 80,
  balance: 40,
  hasShippingKey: true,
  trackingUrl: "https://rastreo.local/PED-0042",
  createdAt: "2026-12-10T10:00:00Z",
  ...over,
});

const ctx = (over: Partial<ConversationContext> = {}): ConversationContext => ({
  openOrder: null,
  openOrders: [],
  statusMessage: null,
  zone: null,
  adProduct: null,
  adWithoutProduct: false,
  agency: null,
  agencyLabel: null,
  showAgencies: false,
  agencies: { sugerir: true, shalom: true, olva: true, n: 3 },
  coreUnavailable: false,
  ...over,
});

function setup(windowOpen = true) {
  const onFill = jest.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ChatContextBar conversation={conv} windowOpen={windowOpen} onFill={onFill} />
    </QueryClientProvider>,
  );
  return { onFill };
}

beforeEach(() => jest.clearAllMocks());

describe("ChatContextBar (CRM v16 fase 3)", () => {
  it("pedido abierto: muestra lo que debe y «Enviar estado» llena la caja sin enviar", async () => {
    const o = order();
    s.getConversationContext.mockResolvedValue(
      ctx({ openOrder: o, openOrders: [o], statusMessage: "Hola María, tu pedido PED-0042 va en camino." }),
    );
    const { onFill } = setup();
    const bar = within(await screen.findByTestId("open-order-bar"));
    expect(bar.getByText("Pedido abierto PED-0042")).toBeInTheDocument();
    expect(bar.getByText("debe S/ 40.00")).toBeInTheDocument();
    expect(bar.getByText(/clave retenida/)).toBeInTheDocument();
    fireEvent.click(bar.getByRole("button", { name: "Enviar estado" }));
    expect(onFill).toHaveBeenCalledWith("Hola María, tu pedido PED-0042 va en camino.");
    expect(toast.success).toHaveBeenCalledWith("Estado del pedido listo para enviar");
  });

  it("con la ventana de 24 h cerrada no deja usar «Enviar estado»", async () => {
    const o = order({ balance: 0 });
    s.getConversationContext.mockResolvedValue(ctx({ openOrder: o, openOrders: [o], statusMessage: "x" }));
    setup(false);
    const bar = within(await screen.findByTestId("open-order-bar"));
    expect(bar.getByText(/pagado · el cliente ve su clave/)).toBeInTheDocument();
    expect(bar.getByRole("button", { name: "Enviar estado" })).toBeDisabled();
  });

  it("sin clave de recojo aún no dice «clave retenida»", async () => {
    const o = order({ hasShippingKey: false });
    s.getConversationContext.mockResolvedValue(ctx({ openOrder: o, openOrders: [o], statusMessage: "x" }));
    setup();
    const bar = within(await screen.findByTestId("open-order-bar"));
    expect(bar.getByText("debe S/ 40.00")).toBeInTheDocument();
    expect(bar.queryByText(/clave/)).not.toBeInTheDocument();
  });

  it("«Ver pedido» abre el detalle con la clave retenida por saldo", async () => {
    const o = order();
    s.getConversationContext.mockResolvedValue(ctx({ openOrder: o, openOrders: [o], statusMessage: "x" }));
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Ver pedido" }));
    const dlg = within(await screen.findByRole("dialog"));
    expect(dlg.getByText("Retenida hasta que pague")).toBeInTheDocument();
    expect(dlg.getByText("https://rastreo.local/PED-0042")).toBeInTheDocument();
  });

  it("sin zona muestra «Zona sin confirmar» y la vendedora la pone a mano", async () => {
    s.getConversationContext.mockResolvedValue(ctx({ adWithoutProduct: true }));
    s.setConversationZone.mockResolvedValue(
      ctx({ zone: { zone: "provincia", city: "Arequipa", source: "manual", label: "puesta a mano" } }),
    );
    setup();
    expect(await screen.findByText("Anuncio sin producto")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Zona sin confirmar/ }));
    const dlg = within(await screen.findByRole("dialog"));
    fireEvent.click(dlg.getByRole("button", { name: "Provincia" }));
    expect(dlg.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.change(dlg.getByLabelText("Ciudad"), { target: { value: " Arequipa " } });
    fireEvent.click(dlg.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(s.setConversationZone).toHaveBeenCalledWith("c1", "provincia", "Arequipa"));
    expect(await screen.findByText("Provincia · Arequipa · puesta a mano")).toBeInTheDocument();
  });

  it("Lima: muestra contraentrega y el producto del anuncio con precio", async () => {
    s.getConversationContext.mockResolvedValue(
      ctx({
        zone: { zone: "lima", city: null, source: "anuncio", label: "por el anuncio" },
        adProduct: { adId: "123", productId: "p1", name: "Faja reductora", price: 89.9 },
      }),
    );
    setup();
    expect(await screen.findByText("Lima: contraentrega a domicilio")).toBeInTheDocument();
    expect(screen.getByText("Producto del anuncio: Faja reductora · S/ 89.90")).toBeInTheDocument();
    expect(screen.queryByTestId("agencies-bar")).not.toBeInTheDocument();
  });

  it("provincia sin agencias en la API pide la dirección", async () => {
    s.getConversationContext.mockResolvedValue(
      ctx({ zone: { zone: "provincia", city: "Puno", source: "cliente", label: "lo dijo el cliente" }, showAgencies: true }),
    );
    s.getAgenciesForCity.mockResolvedValue([]);
    setup();
    const bar = within(await screen.findByTestId("agencies-bar"));
    expect(await bar.findByText(/Sin agencias en la API para esta ciudad/)).toBeInTheDocument();
  });

  it("elegir una agencia la guarda y deja el mensaje en la caja", async () => {
    s.getConversationContext.mockResolvedValue(
      ctx({
        zone: { zone: "provincia", city: "Arequipa", source: "cliente", label: "lo dijo el cliente" },
        showAgencies: true,
        agencies: { sugerir: true, shalom: true, olva: false, n: 1 },
      }),
    );
    s.getAgenciesForCity.mockResolvedValue([
      { courier: "shalom", id: "10", name: "Arequipa Centro", address: "Av. Ejército 101" },
      { courier: "shalom", id: "11", name: "Cayma", address: "Calle 2" },
    ]);
    s.setConversationAgency.mockResolvedValue(ctx({ agencyLabel: "Shalom Arequipa Centro" }));
    const { onFill } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Shalom (2)" }));
    const dlg = within(await screen.findByRole("dialog"));
    expect(dlg.getAllByRole("button", { name: "Elegir" })).toHaveLength(1);
    fireEvent.click(dlg.getByRole("button", { name: "Elegir" }));
    await waitFor(() =>
      expect(s.setConversationAgency).toHaveBeenCalledWith("c1", {
        courier: "shalom",
        id: "10",
        name: "Arequipa Centro",
        address: "Av. Ejército 101",
        city: "Arequipa",
      }),
    );
    expect(onFill).toHaveBeenCalledWith(agencyMessage("María", "Shalom Arequipa Centro"));
    expect(s.getAgenciesForCity).not.toHaveBeenCalledWith("olva", expect.anything());
  });

  it("si ms-crm no responde, no pinta nada", async () => {
    s.getConversationContext.mockRejectedValue(new Error("down"));
    setup();
    await waitFor(() => expect(s.getConversationContext).toHaveBeenCalled());
    expect(screen.queryByTestId("chat-context-bar")).not.toBeInTheDocument();
  });

  it("textos de apoyo", () => {
    expect(orderStatusLabel("EN_ENVIO")).toBe("En camino");
    expect(orderStatusLabel("RARO")).toBe("raro");
    expect(money(12.5)).toBe("S/ 12.50");
    expect(agencyMessage("", "Olva Cusco")).toBe(
      "Perfecto 🙌 Te lo envío a Olva Cusco. Para registrar tu pedido me confirmas tu nombre completo y DNI.",
    );
  });
});
