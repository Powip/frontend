/**
 * Caso Dealer — pedidos ya registrados en Shalom con «paga el negocio» cuyo cliente pagó el flete en la agencia:
 * - «Cliente pagó flete» en la fila (uno) y «Corregir varios» (con casillas) piden motivo y llaman a ms-courier.
 * - Los que ms-courier omite se avisan con su motivo; sin `fleteClienteCorregible` no hay botón.
 * - Shalom no recibe quién paga: hasta confirmar que en su página quedó como pago en destino, el flete se sigue
 *   descontando («Falta confirmar en Shalom»). Se confirma al corregir (casilla) o después; «Shalom me cobró» lo regresa.
 */
import { randomUUID } from "node:crypto";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  confirmarFleteShalom: jest.fn(),
  fleteCobradoAlNegocio: jest.fn(),
  createPayment: jest.fn(),
};
jest.mock("@/services/courierLiquidationsService", () => {
  const actual = jest.requireActual("@/services/courierLiquidationsService");
  return {
    ...actual,
    getLiquidationOverview: (...args: unknown[]) => service.getLiquidationOverview(...args),
    getLiquidationDetail: (...args: unknown[]) => service.getLiquidationDetail(...args),
    setFleteCliente: (...args: unknown[]) => service.setFleteCliente(...args),
    undoFleteCliente: (...args: unknown[]) => service.undoFleteCliente(...args),
    confirmarFleteShalom: (...args: unknown[]) => service.confirmarFleteShalom(...args),
    fleteCobradoAlNegocio: (...args: unknown[]) => service.fleteCobradoAlNegocio(...args),
    createPayment: (...args: unknown[]) => service.createPayment(...args),
  };
});
jest.mock("@/api/Ventas", () => ({ getShippingCostHistory: jest.fn() }));
jest.mock("@/services/userService", () => ({ listCompanyUsers: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1", name: "Octa", surname: "Admin" } } }),
}));
jest.mock("@/hooks/usePdfDownload", () => ({ usePdfDownload: () => jest.fn(), useReportAuthor: () => "Tester" }));
let mockSearch = new URLSearchParams();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => mockSearch }));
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
beforeEach(() => {
  jest.clearAllMocks();
  mockSearch = new URLSearchParams();
});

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
  it("un pedido con la casilla de Shalom: pide motivo, corrige, confirma y la fila queda «lo paga el cliente»", async () => {
    const g = guide();
    const { user, dialog } = await openGuide(g, [shalom({}), order({ orderId: "o2", orderNumber: "ORD-2" })]);
    expect(within(dialog).queryByRole("button", { name: "Corregir varios" })).not.toBeInTheDocument();
    service.setFleteCliente.mockResolvedValue({
      ...detail(g, { orders: [shalom({ fletePagaCliente: true, fleteClienteCorregible: false, fleteSinConfirmar: true }), order({ orderId: "o2", orderNumber: "ORD-2" })] }),
      fleteCliente: { omitidos: [] },
    });
    service.confirmarFleteShalom.mockResolvedValue({
      ...detail(g, { orders: [shalom({ deliveryCost: 0, fletePagaCliente: true, fleteClienteCorregible: false }), order({ orderId: "o2", orderNumber: "ORD-2" })] }),
      fleteCliente: { omitidos: [] },
    });

    await user.click(within(dialog).getByRole("button", { name: "El cliente pagó el flete de ORD-1" }));
    const prompt = await screen.findByRole("dialog", { name: /ORD-1: el cliente pagó el flete/ });
    expect(within(prompt).getByText(/Shalom no recibe este dato/)).toBeInTheDocument();
    expect(within(prompt).queryByText(/Deja de descontarse/)).not.toBeInTheDocument();
    await user.click(within(prompt).getByRole("checkbox", { name: "Ya lo dejé como pago en destino en la página de Shalom" }));
    expect(within(prompt).getByText(/Deja de descontarse/)).toHaveTextContent("12.00");
    const confirm = within(prompt).getByRole("button", { name: "Corregir" });
    await user.type(within(prompt).getByLabelText(/Motivo/), "ok");
    expect(confirm).toBeDisabled(); // mínimo 3 letras
    await user.type(within(prompt).getByLabelText(/Motivo/), " pagó en agencia");
    await user.click(confirm);

    await waitFor(() => expect(service.setFleteCliente).toHaveBeenCalledWith("company-1", "g1", ["o1"], "ok pagó en agencia"));
    await waitFor(() => expect(service.confirmarFleteShalom).toHaveBeenCalledWith("company-1", "g1", ["o1"]));
    expect(toast.success).toHaveBeenCalledWith("Listo: confirmado en Shalom, el flete ya no se descuenta");
    expect(await within(dialog).findByText("Flete: lo paga el cliente en la agencia")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "El cliente pagó el flete de ORD-1" })).not.toBeInTheDocument();
  });

  it("varios sin la casilla de Shalom: corrige, quedan «falta confirmar» y avisa los que ms-courier omitió", async () => {
    const g = guide();
    const orders = [shalom({}), shalom({ orderId: "o2", orderNumber: "ORD-2", customerName: "Luis" }), shalom({ orderId: "o3", orderNumber: "ORD-3", customerName: "Rosa" })];
    const { user, dialog } = await openGuide(g, orders);
    service.setFleteCliente.mockResolvedValue({
      ...detail(g, { orders }),
      fleteCliente: { omitidos: [{ id: "o3", orderNumber: "ORD-3", motivo: "El cliente no recogió el paquete: ese flete lo paga el negocio" }] },
    });

    await user.click(within(dialog).getByRole("button", { name: "Corregir varios" }));
    const prompt = await screen.findByRole("dialog", { name: "El cliente pagó el flete en la agencia" });
    await user.click(within(prompt).getByRole("checkbox", { name: "Corregir ORD-2" }));
    // Sin confirmar en Shalom el flete sigue descontándose: no se promete ahorro.
    expect(within(prompt).queryByText(/Deja de descontarse/)).not.toBeInTheDocument();
    await user.type(within(prompt).getByLabelText(/Motivo/), "Dealer: pagan en agencia");
    await user.click(within(prompt).getByRole("button", { name: "Corregir 2 pedidos" }));

    await waitFor(() => expect(service.setFleteCliente).toHaveBeenCalledWith("company-1", "g1", ["o1", "o3"], "Dealer: pagan en agencia"));
    expect(toast.success).toHaveBeenCalledWith("1 pedido corregido: falta confirmar en Shalom");
    expect(service.confirmarFleteShalom).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith("ORD-3: El cliente no recogió el paquete: ese flete lo paga el negocio");
  });

  const pendiente = (over: Partial<LiquidationOrder> = {}) =>
    shalom({ fletePagaCliente: true, fleteClienteCorregible: false, fleteSinConfirmar: true, fleteConfirmable: true, fleteCobrableAlNegocio: true, ...over });

  it("falta confirmar en Shalom: la fila lo dice, se confirma después y deja de descontarse", async () => {
    const g = guide({ fleteSinConfirmar: 1 });
    const { user, dialog } = await openGuide(g, [pendiente()]);
    expect(within(dialog).getByText(/Falta confirmar en Shalom · su flete se descuenta/)).toBeInTheDocument();
    service.confirmarFleteShalom.mockResolvedValue({
      ...detail(guide(), { orders: [shalom({ deliveryCost: 0, fletePagaCliente: true, fleteClienteCorregible: false })] }),
      fleteCliente: { omitidos: [] },
    });

    await user.click(within(dialog).getByRole("button", { name: "Confirmar en Shalom ORD-1" }));
    const prompt = await screen.findByRole("dialog", { name: /ORD-1: confirmar en Shalom/ });
    expect(within(prompt).queryByLabelText(/Motivo/)).not.toBeInTheDocument();
    expect(within(prompt).getByText(/Deja de descontarse/)).toHaveTextContent("12.00");
    await user.click(within(prompt).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(service.confirmarFleteShalom).toHaveBeenCalledWith("company-1", "g1", ["o1"]));
    expect(toast.success).toHaveBeenCalledWith("Listo: confirmado en Shalom, el flete ya no se descuenta");
    expect(await within(dialog).findByText("Flete: lo paga el cliente en la agencia")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Falta confirmar en Shalom · su flete se descuenta/)).not.toBeInTheDocument();
  });

  it("«Shalom me cobró»: vuelve a paga el negocio, con motivo opcional", async () => {
    const g = guide({ fleteSinConfirmar: 1 });
    const { user, dialog } = await openGuide(g, [pendiente()]);
    service.fleteCobradoAlNegocio.mockResolvedValue({ ...detail(guide(), { orders: [shalom({})] }), fleteCliente: { omitidos: [] } });

    await user.click(within(dialog).getByRole("button", { name: "Shalom me cobró el flete de ORD-1" }));
    const prompt = await screen.findByRole("dialog", { name: /ORD-1: Shalom me cobró el flete/ });
    await user.click(within(prompt).getByRole("button", { name: "Volver a paga el negocio" }));

    await waitFor(() => expect(service.fleteCobradoAlNegocio).toHaveBeenCalledWith("company-1", "g1", ["o1"], undefined));
    expect(toast.success).toHaveBeenCalledWith("Listo: el flete vuelve a pagarlo el negocio");
    expect(await within(dialog).findByRole("button", { name: "El cliente pagó el flete de ORD-1" })).toBeInTheDocument();
  });

  it("antes de liquidar avisa los que faltan confirmar en Shalom; «Registrar igual» sigue", async () => {
    const g = guide({ fleteSinConfirmar: 1 });
    const { user, dialog } = await openGuide(g, [pendiente()]);
    expect(within(dialog).getByText(/Falta confirmar en Shalom \(1\)\./)).toBeInTheDocument();
    service.createPayment.mockResolvedValue(detail(guide({ cobrado: 92, saldo: 0, status: "liquidado" })));

    await user.click(within(dialog).getByRole("button", { name: "Registrar Pago" }));
    const prompt = await screen.findByRole("dialog", { name: "Falta confirmar en Shalom" });
    expect(within(prompt).getByText(/1 pedido figura «paga el cliente»/)).toBeInTheDocument();
    expect(service.createPayment).not.toHaveBeenCalled();
    await user.click(within(prompt).getByRole("button", { name: "Registrar igual" }));
    await waitFor(() => expect(service.createPayment).toHaveBeenCalledTimes(1));
  });

  it("historial: confirmar y «Shalom me cobró» con su texto y quién lo hizo", async () => {
    const ev = (id: string, eventType: string) => ({
      id, guideId: "g1", eventType, actorId: "u1", createdAt: "2026-12-31T15:00:00.000Z",
      data: { orders: [{ orderId: "o1", orderNumber: "ORD-1" }], por: "ana@tienda.pe" },
    });
    const { user, dialog } = await openGuide(guide(), [shalom({})], [
      ev("e2", "FLETE_CLIENTE_COBRADO_AL_NEGOCIO"),
      ev("e1", "FLETE_CLIENTE_CONFIRMADO"),
    ]);
    await user.click(within(dialog).getByRole("button", { name: /Historial de cambios \(2\)/ }));
    expect(within(dialog).getByText("Confirmado en Shalom: pago en destino")).toBeInTheDocument();
    expect(within(dialog).getByText("Shalom le cobró el flete al negocio")).toBeInTheDocument();
    expect(within(dialog).getAllByText(/ORD-1 · por ana@tienda\.pe/)).toHaveLength(2);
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

  it("el aviso global llega con ?tab=flete: abre «Falta confirmar en Shalom» y solo muestra esas guías", async () => {
    mockSearch = new URLSearchParams("tab=flete");
    service.getLiquidationOverview.mockResolvedValue(
      overview([guide({ guideId: "g1", guideNumber: "GE-FALTA", fleteSinConfirmar: 2 }), guide({ guideId: "g2", guideNumber: "GE-OTRA" })]),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LiquidacionesCourierView companyId="company-1" canSeeShippingCosts canEditShippingCosts />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("GE-FALTA")).toBeInTheDocument();
    expect(screen.queryByText("GE-OTRA")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Falta confirmar en Shalom/ })).toHaveClass("bg-[#027778]");

    // Al cambiar de pestaña se quita «?tab=flete» de la URL, para que un nuevo clic en el aviso vuelva a abrirla.
    const replace = jest.spyOn(window.history, "replaceState");
    fireEvent.click(screen.getByRole("button", { name: /^Todas/ }));
    expect(replace).toHaveBeenCalledWith(null, "", window.location.pathname);
    expect(screen.getByText("GE-OTRA")).toBeInTheDocument();
    replace.mockRestore();
  });
});
