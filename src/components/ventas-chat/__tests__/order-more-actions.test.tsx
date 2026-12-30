import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OrderMoreActions, { OrderProgressChips } from "@/components/ventas-chat/OrderMoreActions";
import type { OpenOrder } from "@/types/crmContext";
import type { Complaint } from "@/types/crmSaleProduct";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/components/guides-v23/NuevaSolicitudDialog", () => ({
  NuevaSolicitudDialog: ({ tipo }: { tipo: string }) => <div data-testid="core-solicitud">{tipo}</div>,
}));
jest.mock("@/components/guides-v23/CambioDialog", () => ({
  CambioDialog: () => <div data-testid="core-cambio" />,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({
  __esModule: true,
  default: () => <div data-testid="core-pagos" />,
}));
let mockSolicitudes: unknown[] = [];
jest.mock("@/hooks/useGuiasT4", () => ({ useSolicitudes: () => ({ data: { items: mockSolicitudes } }) }));
jest.mock("@/hooks/useCambios", () => ({ useCambiosPedido: () => ({ data: { cambios: [] } }) }));
const create = jest.fn();
const resolve = jest.fn();
let mockComplaints: Complaint[] = [];
let mockMessages: unknown[] = [];
jest.mock("@/hooks/useCrmChat", () => ({ useMessages: () => ({ data: { items: mockMessages } }) }));
jest.mock("@/components/ventas-chat/WhatsAppMedia", () => ({ useBlobUrl: (u: string) => ({ url: `blob:${u}`, failed: false }) }));
const foto = (id: string, over: Record<string, unknown> = {}) => ({
  id, conversationId: "c1", direction: "in", type: "image", body: null, mediaMime: "image/jpeg",
  mediaUrl: `/crm/conversations/c1/messages/${id}/media`, createdAt: "2026-12-29T10:00:00Z", ...over,
});
jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useComplaints: () => ({ data: mockComplaints }),
  useComplaintActions: () => ({ create: { mutate: create, isPending: false }, resolve: { mutate: resolve, isPending: false } }),
}));

const order = (over: Partial<OpenOrder> = {}): OpenOrder => ({
  id: "o1", orderNumber: "V-1", storeId: "s1", status: "ENVIADO", courier: "Shalom", deliveryType: "AGENCY", agency: null,
  total: 100, paid: 70, balance: 30, hasShippingKey: true, trackingUrl: "", createdAt: "2026-12-29T10:00:00Z", ...over,
});

describe("Más acciones del pedido (CRM v19, cap. 44)", () => {
  beforeEach(() => {
    create.mockReset();
    resolve.mockReset();
    mockComplaints = [];
    mockSolicitudes = [];
    mockMessages = [];
  });

  it("lista las 5 acciones y abre el formulario de Core para cambiar destino", async () => {
    render(<OrderMoreActions conversationId="c1" order={order()} />);
    await userEvent.click(screen.getByRole("button", { name: /Más acciones/ }));
    for (const t of [
      "Cambiar destino, contacto o clave",
      "Cambio o faltante",
      "Devolución o cancelación parcial",
      "Registrar reclamo",
      "Subir comprobante del saldo",
    ])
      expect(screen.getByRole("menuitem", { name: t })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Cambiar destino, contacto o clave" }));
    expect(screen.getByTestId("core-solicitud")).toHaveTextContent("destino");
  });

  it("sin saldo no ofrece subir comprobante", async () => {
    render(<OrderMoreActions conversationId="c1" order={order({ balance: 0 })} />);
    await userEvent.click(screen.getByRole("button", { name: /Más acciones/ }));
    expect(screen.queryByRole("menuitem", { name: "Subir comprobante del saldo" })).toBeNull();
  });

  it("registra un reclamo con motivo y lo que dice el cliente", async () => {
    render(<OrderMoreActions conversationId="c1" order={order()} />);
    await userEvent.click(screen.getByRole("button", { name: /Más acciones/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Registrar reclamo" }));
    expect(screen.getByText(/Libro de reclamaciones/)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Registrar reclamo" });
    expect(btn).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "demora" } });
    fireEvent.change(screen.getByLabelText("Qué dice el cliente"), { target: { value: "  No llega hace 5 días " } });
    fireEvent.click(btn);
    expect(create).toHaveBeenCalledWith({ orderId: "o1", reason: "demora", detail: "No llega hace 5 días" }, expect.anything());
  });

  it("adjunta fotos que mandó el cliente; no ofrece las enviadas por la tienda ni los textos", async () => {
    mockMessages = [
      foto("m1"),
      foto("m2", { direction: "out" }),
      { ...foto("m3"), type: "text", mediaMime: null, mediaUrl: null },
      foto("m4"),
    ];
    render(<OrderMoreActions conversationId="c1" order={order()} />);
    await userEvent.click(screen.getByRole("button", { name: /Más acciones/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Registrar reclamo" }));
    const picks = screen.getAllByRole("button", { name: "Adjuntar foto al reclamo" });
    expect(picks).toHaveLength(2);
    fireEvent.click(picks[1]);
    expect(screen.getByRole("button", { name: "Quitar foto del reclamo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText("Qué dice el cliente"), { target: { value: "Llegó roto" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar reclamo" }));
    expect(create).toHaveBeenCalledWith(
      { orderId: "o1", reason: "danado", detail: "Llegó roto", mediaMessageIds: ["m1"] },
      expect.anything(),
    );
  });

  it("las fotos del reclamo se ven en el chip y al resolver", async () => {
    mockComplaints = [
      { id: "k1", conversationId: "c1", orderId: "o1", reason: "danado", reasonLabel: "Llegó dañado o con falla", detail: "Llegó roto", status: "open", chip: "Reclamo · Llegó dañado · abierto", resolution: null, resolutionLabel: null, resolutionNote: null, createdByName: null, createdAt: "", resolvedByName: null, resolvedAt: null, photos: [foto("m1"), foto("m4")] as never },
    ];
    render(<OrderProgressChips conversationId="c1" orderId="o1" />);
    expect(screen.getByTestId("complaint-chip")).toHaveTextContent("2");
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));
    expect(screen.getByText("Llegó roto")).toBeInTheDocument();
    expect(screen.getByTestId("complaint-photos").querySelectorAll("img")).toHaveLength(2);
  });

  it("chip del reclamo abierto con Resolver; la solicitud muestra su estado", async () => {
    mockComplaints = [
      { id: "k1", conversationId: "c1", orderId: "o1", reason: "danado", reasonLabel: "Llegó dañado o con falla", detail: "x", status: "open", chip: "Reclamo · Llegó dañado · abierto", resolution: null, resolutionLabel: null, resolutionNote: null, createdByName: null, createdAt: "", resolvedByName: null, resolvedAt: null },
      { id: "k2", conversationId: "c1", orderId: "o1", reason: "otro", reasonLabel: "Otro", detail: "y", status: "resolved", chip: "Reclamo · Otro · resuelto", resolution: "conforme", resolutionLabel: null, resolutionNote: null, createdByName: null, createdAt: "", resolvedByName: null, resolvedAt: null },
    ];
    mockSolicitudes = [{ id: "s1", orderId: "o1", tipo: "destino", estado: "revision" }];
    render(<OrderProgressChips conversationId="c1" orderId="o1" />);
    expect(screen.getAllByTestId("complaint-chip")).toHaveLength(1);
    expect(screen.getByText(/Destino equivocado · /)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Resolver" }));
    fireEvent.change(screen.getByLabelText("Cómo se resolvió"), { target: { value: "saldo" } });
    fireEvent.click(screen.getByRole("button", { name: "Marcar resuelto" }));
    expect(resolve).toHaveBeenCalledWith({ id: "k1", resolution: "saldo", note: undefined }, expect.anything());
  });
});
