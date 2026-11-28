import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { limaToday, soles } from "../liquidationFormat";
import { courier, detail, guide, overview } from "./fixtures";

const service = {
  getLiquidationOverview: jest.fn(),
  getLiquidationDetail: jest.fn(),
  createPayment: jest.fn(),
  reviewPayment: jest.fn(),
  setLiquidationStatus: jest.fn(),
  logWhatsapp: jest.fn(),
};
jest.mock("@/services/courierLiquidationsService", () => {
  const actual = jest.requireActual("@/services/courierLiquidationsService");
  return {
    ...actual,
    getLiquidationOverview: (...args: unknown[]) => service.getLiquidationOverview(...args),
    getLiquidationDetail: (...args: unknown[]) => service.getLiquidationDetail(...args),
    createPayment: (...args: unknown[]) => service.createPayment(...args),
    reviewPayment: (...args: unknown[]) => service.reviewPayment(...args),
    setLiquidationStatus: (...args: unknown[]) => service.setLiquidationStatus(...args),
    logWhatsapp: (...args: unknown[]) => service.logWhatsapp(...args),
  };
});
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1" } } }),
}));
jest.mock("@/hooks/usePdfDownload", () => ({
  usePdfDownload: () => jest.fn().mockResolvedValue(undefined),
  useReportAuthor: () => "Tester",
}));
const toast = { success: jest.fn(), error: jest.fn() };
jest.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a) } }));

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});
beforeEach(() => jest.clearAllMocks());

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<LiquidacionesCourierView companyId="company-1" />, { wrapper });
}

const pending = guide();
const overdue = guide({ guideId: "g2", guideNumber: "GU-002", status: "vencido", overdueDays: 4, daysSinceFirstDelivery: 7, saldo: 40, neto: 40 });

it("muestra KPIs, cards por courier y filtra la tabla por pestaña", async () => {
  service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue], [courier({ overdueAmount: 40, maxOverdueDays: 4, estadoGeneral: "vencido" })]));
  const user = userEvent.setup();
  renderView();

  expect(await screen.findByText("GU-001")).toBeInTheDocument();
  expect(screen.getByText("GU-002")).toBeInTheDocument();
  expect(service.getLiquidationOverview).toHaveBeenCalledWith("company-1", expect.objectContaining({ to: limaToday() }), expect.anything());
  expect(screen.getByText(soles(250))).toBeInTheDocument(); // Liquidado este mes
  expect(screen.getByRole("button", { name: `📲 Cobrar ${soles(40)}` })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /^Vencidas/ }));
  expect(screen.queryByText("GU-001")).not.toBeInTheDocument();
  expect(screen.getByText("GU-002")).toBeInTheDocument();

  await user.click(screen.getByRole("checkbox", { name: "Seleccionar GU-002" }));
  expect(screen.getByRole("button", { name: "💵 Pago conjunto (1)" })).toBeInTheDocument();
});

it("«📲 Cobrar» de una guía vencida abre el WhatsApp de cobro con la guía y lo registra", async () => {
  service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue], [courier({ overdueAmount: 40, maxOverdueDays: 4, estadoGeneral: "vencido" })]));
  service.logWhatsapp.mockResolvedValue(undefined);
  const open = jest.spyOn(window, "open").mockReturnValue(null);
  const user = userEvent.setup();
  renderView();

  await user.click(await screen.findByRole("button", { name: "📲 Cobrar" }));
  const dialog = await screen.findByRole("dialog");
  const message = within(dialog).getByRole("textbox", { name: /^Mensaje para/ });
  expect((message as HTMLTextAreaElement).value).toContain("📋 Guía GU-002");
  expect((message as HTMLTextAreaElement).value).toContain(`💰 Monto pendiente: ${soles(40)}`);
  expect(within(dialog).getByRole("textbox", { name: /^Teléfono de/ })).toHaveValue("987654321");
  await user.click(within(dialog).getByRole("button", { name: "Abrir WhatsApp" }));
  expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/51987654321\?text=/), "_blank", "noopener,noreferrer");
  await waitFor(() => expect(service.logWhatsapp).toHaveBeenCalledWith("company-1", expect.objectContaining({ kind: "cobro_courier", guideId: "g2" })));
  open.mockRestore();
});

it("abre la guía, prellena el saldo y registra el pago con el método del negocio", async () => {
  service.getLiquidationOverview.mockResolvedValue(overview([pending]));
  service.getLiquidationDetail.mockResolvedValue(detail(pending));
  service.createPayment.mockResolvedValue(detail(guide({ cobrado: 92, saldo: 0, status: "liquidado" })));
  const user = userEvent.setup();
  renderView();

  await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText(/Gestión de Cobro — GU-001/)).toBeInTheDocument();
  expect(within(dialog).getByLabelText(/^Monto \(S\/\)/)).toHaveValue("92.00");

  await user.type(within(dialog).getByLabelText("Nº de operación"), "OP-123");
  await user.click(within(dialog).getByRole("button", { name: "Registrar Pago" }));

  await waitFor(() =>
    expect(service.createPayment).toHaveBeenCalledWith(
      "company-1",
      "g1",
      expect.objectContaining({ amount: "92.00", method: "yape_negocio", reference: "OP-123", paymentDate: limaToday(), requestId: expect.any(String) }),
      null,
    ),
  );
  expect(toast.success).toHaveBeenCalledWith("Pago registrado y aprobado");
  expect(await within(dialog).findByText("No hay saldo pendiente para registrar.")).toBeInTheDocument();
  expect(service.getLiquidationOverview.mock.calls.length).toBeGreaterThanOrEqual(2); // se refrescó la vista
});

it("no deja registrar más que el saldo", async () => {
  service.getLiquidationOverview.mockResolvedValue(overview([pending]));
  service.getLiquidationDetail.mockResolvedValue(detail(pending));
  const user = userEvent.setup();
  renderView();

  await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
  const dialog = await screen.findByRole("dialog");
  const amount = await within(dialog).findByLabelText(/^Monto \(S\/\)/);
  await user.clear(amount);
  await user.type(amount, "100");
  await user.click(within(dialog).getByRole("button", { name: "Registrar Pago" }));
  expect(toast.error).toHaveBeenCalledWith(`El monto supera el saldo pendiente (${soles(92)}).`);
  expect(service.createPayment).not.toHaveBeenCalled();
});

it("Finanzas aprueba un pago por aprobar; sin permiso no ve los botones", async () => {
  const withPayment = detail(guide({ pendingPayments: 92 }), {
    payments: [
      {
        id: "p1",
        batchId: null,
        direction: "COURIER_TO_BUSINESS",
        amount: 92,
        method: "yape_negocio",
        reference: "OP-9",
        observations: null,
        paymentDate: "2026-11-26",
        status: "PENDIENTE",
        hasProof: false,
        proofName: null,
        createdBy: "u2",
        createdAt: "2026-11-26T15:00:00.000Z",
        reviewedBy: null,
        reviewedAt: null,
        reviewNotes: null,
      },
    ],
  });
  service.getLiquidationOverview.mockResolvedValue(overview([pending]));
  service.getLiquidationDetail.mockResolvedValue(withPayment);
  service.reviewPayment.mockResolvedValue(detail(guide({ cobrado: 92, saldo: 0, status: "liquidado" })));
  const user = userEvent.setup();
  const view = renderView();

  await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
  const dialog = await screen.findByRole("dialog");
  await user.click(await within(dialog).findByRole("button", { name: "Aprobar" }));
  await waitFor(() => expect(service.reviewPayment).toHaveBeenCalledWith("company-1", "g1", "p1", { action: "approve" }));
  view.unmount();

  service.getLiquidationDetail.mockResolvedValue({ ...withPayment, capabilities: { canApprove: false, canManageRates: false } });
  renderView();
  await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
  const second = await screen.findByRole("dialog");
  expect(await within(second).findByText("⏳ Por aprobar")).toBeInTheDocument();
  expect(within(second).queryByRole("button", { name: "Aprobar" })).not.toBeInTheDocument();
  expect(within(second).getByText(/Tu pago queda por aprobar por Finanzas/)).toBeInTheDocument();
});

it("tipo C: sin formulario de pago, se cierran confirmando costos", async () => {
  const prepaid = guide({ chargeType: "C", neto: 0, saldo: 0, status: "pendiente" });
  service.getLiquidationOverview.mockResolvedValue(overview([prepaid]));
  service.getLiquidationDetail.mockResolvedValue(detail(prepaid));
  service.setLiquidationStatus.mockResolvedValue(detail({ ...prepaid, status: "sin_cod", costsConfirmedAt: "2026-11-27T15:00:00.000Z" }));
  const user = userEvent.setup();
  renderView();

  await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText(/El envío ya fue pagado al registrar/)).toBeInTheDocument();
  expect(within(dialog).queryByLabelText(/^Monto \(S\/\)/)).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Confirmar costos" }));
  await waitFor(() => expect(service.setLiquidationStatus).toHaveBeenCalledWith("company-1", "g1", { action: "confirmar_costos" }));
});
