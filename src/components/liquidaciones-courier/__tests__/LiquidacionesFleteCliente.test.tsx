/**
 * Caso Dealer — pedidos ya registrados en Shalom con «paga el negocio» cuyo cliente pagó el flete en la agencia:
 * - «Cliente pagó flete» en la fila (uno) y «Corregir varios» (con casillas) piden motivo y llaman a ms-courier.
 * - Los que ms-courier omite se avisan con su motivo; sin `fleteClienteCorregible` no hay botón.
 */
import { randomUUID } from "node:crypto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { GuideLiquidation, LiquidationEvent, LiquidationOrder } from "@/services/courierLiquidationsService";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { detail, guide, order, overview } from "./fixtures";

const service = {
  getLiquidationOverview: jest.fn(),
  getLiquidationDetail: jest.fn(),
  setFleteCliente: jest.fn(),
  undoFleteCliente: jest.fn(),
};
jest.mock("@/services/courierLiquidationsService", () => {
  const actual = jest.requireActual("@/services/courierLiquidationsService");
  return {
    ...actual,
    getLiquidationOverview: (...args: unknown[]) => service.getLiquidationOverview(...args),
    getLiquidationDetail: (...args: unknown[]) => service.getLiquidationDetail(...args),
    setFleteCliente: (...args: unknown[]) => service.setFleteCliente(...args),
    undoFleteCliente: (...args: unknown[]) => service.undoFleteCliente(...args),
  };
});
jest.mock("@/api/Ventas", () => ({ getShippingCostHistory: jest.fn() }));
jest.mock("@/services/userService", () => ({ listCompanyUsers: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1", name: "Octa", surname: "Admin" } } }),
}));
jest.mock("@/hooks/usePdfDownload", () => ({ usePdfDownload: () => jest.fn(), useReportAuthor: () => "Tester" }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));
const toast = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
jest.mock("sonner", () => ({
  toast: {
    success: (...a: unknown[]) => toast.success(...a),
    error: (...a: unknown[]) => toast.error(...a),
    warning: (...a: unknown[]) => toast.warning(...a),
  },
}));

beforeAll(() => {
  if (typeof globalThis.crypto.randomUUID !== "function") Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
  Element.prototype.scrollIntoView = jest.fn();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
});
beforeEach(() => jest.clearAllMocks());

const shalom = (over: Partial<LiquidationOrder>) =>
  order({ bucket: "en_agencia", status: "EN_AGENCIA", agencyName: "Shalom Arequipa", deliveryCost: 12, fletePagaCliente: false, fleteClienteCorregible: true, ...over });

async function openGuide(g: GuideLiquidation, orders: LiquidationOrder[], events: LiquidationEvent[] = []) {
  service.getLiquidationOverview.mockResolvedValue(overview([g]));
  service.getLiquidationDetail.mockResolvedValue(detail(g, { orders, events }));
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  render(<LiquidacionesCourierView companyId="company-1" canSeeShippingCosts canEditShippingCosts />, { wrapper });
  await user.click(await screen.findByRole("button", { name: /Gestionar|^Ver$/ }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText(/Gestión de Cobro — GU-001/);
  return { user, dialog };
}

describe("Liquidaciones: el cliente pagó el flete en Shalom (caso Dealer)", () => {
  it("un pedido: pide motivo, llama a ms-courier y la fila queda «lo paga el cliente»", async () => {
    const g = guide();
    const { user, dialog } = await openGuide(g, [shalom({}), order({ orderId: "o2", orderNumber: "ORD-2" })]);
    expect(within(dialog).queryByRole("button", { name: "Corregir varios" })).not.toBeInTheDocument();
    service.setFleteCliente.mockResolvedValue({
      ...detail(g, { orders: [shalom({ deliveryCost: 0, fletePagaCliente: true, fleteClienteCorregible: false }), order({ orderId: "o2", orderNumber: "ORD-2" })] }),
      fleteCliente: { omitidos: [] },
    });

    await user.click(within(dialog).getByRole("button", { name: "El cliente pagó el flete de ORD-1" }));
    const prompt = await screen.findByRole("dialog", { name: /ORD-1: el cliente pagó el flete/ });
    expect(within(prompt).getByText(/Deja de descontarse/)).toHaveTextContent("12.00");
    const confirm = within(prompt).getByRole("button", { name: "Corregir" });
    await user.type(within(prompt).getByLabelText(/Motivo/), "ok");
    expect(confirm).toBeDisabled(); // mínimo 3 letras
    await user.type(within(prompt).getByLabelText(/Motivo/), " pagó en agencia");
    await user.click(confirm);

    await waitFor(() => expect(service.setFleteCliente).toHaveBeenCalledWith("company-1", "g1", ["o1"], "ok pagó en agencia"));
    expect(toast.success).toHaveBeenCalledWith("Listo: el flete ya no se descuenta");
    expect(await within(dialog).findByText("Flete: lo paga el cliente en la agencia")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "El cliente pagó el flete de ORD-1" })).not.toBeInTheDocument();
  });

  it("varios: elige con casillas y avisa los que ms-courier omitió", async () => {
    const g = guide();
    const orders = [shalom({}), shalom({ orderId: "o2", orderNumber: "ORD-2", customerName: "Luis" }), shalom({ orderId: "o3", orderNumber: "ORD-3", customerName: "Rosa" })];
    const { user, dialog } = await openGuide(g, orders);
    service.setFleteCliente.mockResolvedValue({
      ...detail(g, { orders }),
      fleteCliente: { omitidos: [{ id: "o3", orderNumber: "ORD-3", motivo: "El cliente no recogió el paquete: ese flete lo paga el negocio" }] },
    });

    await user.click(within(dialog).getByRole("button", { name: "Corregir varios" }));
    const prompt = await screen.findByRole("dialog", { name: "El cliente pagó el flete en la agencia" });
    expect(within(prompt).getByText(/Deja de descontarse/)).toHaveTextContent("36.00");
    await user.click(within(prompt).getByRole("checkbox", { name: "Corregir ORD-2" }));
    expect(within(prompt).getByText(/Deja de descontarse/)).toHaveTextContent("24.00");
    await user.type(within(prompt).getByLabelText(/Motivo/), "Dealer: pagan en agencia");
    await user.click(within(prompt).getByRole("button", { name: "Corregir 2 pedidos" }));

    await waitFor(() => expect(service.setFleteCliente).toHaveBeenCalledWith("company-1", "g1", ["o1", "o3"], "Dealer: pagan en agencia"));
    expect(toast.success).toHaveBeenCalledWith("1 pedido corregido");
    expect(toast.warning).toHaveBeenCalledWith("ORD-3: El cliente no recogió el paquete: ese flete lo paga el negocio");
  });

  it("sin «corregible» (guía liquidada, otra courier o ms-courier anterior) no hay botón", async () => {
    await openGuide(guide({ status: "liquidado" }), [shalom({ fleteClienteCorregible: false }), order({ orderId: "o2", orderNumber: "ORD-2" })]);
    expect(screen.queryByRole("button", { name: /El cliente pagó el flete/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Corregir varios" })).not.toBeInTheDocument();
  });
  it("deshacer: vuelve a «paga el negocio» con motivo y la fila descuenta el flete otra vez", async () => {
    const g = guide();
    const corregido = shalom({ deliveryCost: 0, fletePagaCliente: true, fleteClienteCorregible: false, fleteClienteDeshacible: true });
    const { user, dialog } = await openGuide(g, [corregido]);
    service.undoFleteCliente.mockResolvedValue({ ...detail(g, { orders: [shalom({})] }), fleteCliente: { omitidos: [] } });

    await user.click(within(dialog).getByRole("button", { name: "Volver a flete del negocio en ORD-1" }));
    const prompt = await screen.findByRole("dialog", { name: /ORD-1: volver a «el flete lo paga el negocio»/ });
    expect(within(prompt).queryByText(/Deja de descontarse/)).not.toBeInTheDocument();
    await user.type(within(prompt).getByLabelText(/Motivo/), "Me equivoqué de pedido");
    await user.click(within(prompt).getByRole("button", { name: "Deshacer" }));

    await waitFor(() => expect(service.undoFleteCliente).toHaveBeenCalledWith("company-1", "g1", ["o1"], "Me equivoqué de pedido"));
    expect(service.setFleteCliente).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Listo: el flete vuelve a descontarse");
    expect(await within(dialog).findByRole("button", { name: "El cliente pagó el flete de ORD-1" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Volver a flete del negocio en ORD-1" })).not.toBeInTheDocument();
  });

  it("historial: etiqueta la corrección y el deshacer con los pedidos y el motivo", async () => {
    const ev = (id: string, eventType: string, motivo: string) => ({
      id, guideId: "g1", eventType, actorId: "u1", createdAt: "2026-12-31T15:00:00.000Z",
      data: { motivo, orders: [{ orderId: "o1", orderNumber: "ORD-1" }] },
    });
    const { user, dialog } = await openGuide(guide({ status: "liquidado" }), [shalom({ fleteClienteCorregible: false })], [
      ev("e2", "FLETE_CLIENTE_DESHECHO", "Me equivoqué"),
      ev("e1", "FLETE_CLIENTE_CORREGIDO", "Pagó en agencia"),
    ]);
    expect(within(dialog).queryByRole("button", { name: /Volver a flete del negocio/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Historial de cambios \(2\)/ }));
    expect(within(dialog).getByText("Flete corregido: lo paga el cliente en la agencia")).toBeInTheDocument();
    expect(within(dialog).getByText("Corrección deshecha: el flete vuelve a pagarlo el negocio")).toBeInTheDocument();
    expect(within(dialog).getByText(/ORD-1 «Pagó en agencia»/)).toBeInTheDocument();
    expect(within(dialog).queryByText("FLETE_CLIENTE_CORREGIDO")).not.toBeInTheDocument();
  });
});
