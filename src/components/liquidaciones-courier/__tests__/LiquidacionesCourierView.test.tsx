import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { addDays, limaToday, soles } from "../liquidationFormat";
import { courier, detail, guide, order, overview } from "./fixtures";

const service = {
  getLiquidationOverview: jest.fn(),
  getLiquidationDetail: jest.fn(),
  createPayment: jest.fn(),
  reviewPayment: jest.fn(),
  setLiquidationStatus: jest.fn(),
  logWhatsapp: jest.fn(),
  startAgencyReturn: jest.fn(),
  createCharge: jest.fn(),
  getCourierRates: jest.fn(),
  createCourierRate: jest.fn(),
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
    startAgencyReturn: (...args: unknown[]) => service.startAgencyReturn(...args),
    createCharge: (...args: unknown[]) => service.createCharge(...args),
    getCourierRates: (...args: unknown[]) => service.getCourierRates(...args),
    createCourierRate: (...args: unknown[]) => service.createCourierRate(...args),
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

describe("auditoría 30-11", () => {
  const openGuide = async (d = detail(pending)) => {
    service.getLiquidationOverview.mockResolvedValue(overview([d.liquidation]));
    service.getLiquidationDetail.mockResolvedValue(d);
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByText(d.liquidation.guideNumber));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText(/Gestión de Cobro/);
    return { user, dialog };
  };
  const rowOf = (dialog: HTMLElement, number: string) => within(dialog).getByRole("group", { name: number });

  it("un pedido sin entregar muestra lo que falta cobrar, nunca «Pagado ✓»", async () => {
    const { dialog } = await openGuide(
      detail(pending, {
        orders: [
          order({ orderId: "a", orderNumber: "ORD-A" }),
          order({ orderId: "b", orderNumber: "ORD-B", bucket: "en_envio", status: "EN_ENVIO", cobrar: 0, porCobrar: 70, total: 70, deliveryCost: 0 }),
          order({ orderId: "c", orderNumber: "ORD-C", bucket: "fallido", status: "ANULADO", cobrar: 0, deliveryCost: 0 }),
          order({ orderId: "d", orderNumber: "ORD-D", bucket: "en_envio", status: "EN_ENVIO", cobrar: 0, paidToBusiness: 50, deliveryCost: 0 }),
          order({ orderId: "e", orderNumber: "ORD-E", bucket: "otra_guia", otherGuide: "GE-9", cobrar: 0, deliveryCost: 0 }),
        ],
      }),
    );
    expect(within(rowOf(dialog, "ORD-A")).getByText("Pagado ✓")).toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-B")).getByText(soles(70))).toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-B")).queryByText("Pagado ✓")).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-C")).queryByText("Pagado ✓")).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-D")).getByText("Pagado ✓")).toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-E")).getByText(/Se liquida en la guía GE-9/)).toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-E")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("«Iniciar retorno» acepta el costo vacío (usa la tarifa) y también sirve si Shalom ya lo marcó devuelto", async () => {
    service.startAgencyReturn.mockResolvedValue(detail(pending));
    const { user, dialog } = await openGuide(
      detail(pending, { orders: [order({ orderId: "a", orderNumber: "ORD-A", bucket: "retorno", status: "EN_ENVIO", returnStatus: "TRACKING_DEVUELTO" })] }),
    );
    await user.click(within(rowOf(dialog, "ORD-A")).getByRole("button", { name: "Iniciar retorno" }));
    const prompt = await screen.findByRole("dialog", { name: /Iniciar retorno de ORD-A/ });
    await user.click(within(prompt).getByRole("button", { name: "Iniciar retorno" }));
    await waitFor(() => expect(service.startAgencyReturn).toHaveBeenCalledWith("company-1", "g1", "a", { cost: undefined, notes: undefined }));
  });

  it("el monto del pago sigue al saldo mientras nadie lo edite", async () => {
    service.createCharge.mockResolvedValueOnce(detail(guide({ neto: 82, saldo: 82 }))).mockResolvedValueOnce(detail(guide({ neto: 72, saldo: 72 })));
    const { user, dialog } = await openGuide();
    const addCharge = async () => {
      await user.type(within(dialog).getByLabelText("Monto del cargo"), "10");
      await user.type(within(dialog).getByLabelText("Concepto del cargo"), "Penalidad");
      await user.click(within(dialog).getByRole("button", { name: "Agregar" }));
    };
    await addCharge();
    await waitFor(() => expect(within(dialog).getByLabelText(/^Monto \(S\/\)/)).toHaveValue("82.00"));
    const amount = within(dialog).getByLabelText(/^Monto \(S\/\)/);
    await user.clear(amount);
    await user.type(amount, "40");
    await addCharge();
    await waitFor(() => expect(within(dialog).getByPlaceholderText("Saldo: 72.00")).toBeInTheDocument());
    expect(amount).toHaveValue("40"); // lo escrito a mano no se pisa
  });

  it("con pagos vivos no se cambia el tipo de cobro", async () => {
    const { dialog } = await openGuide(
      detail(guide({ cobrado: 10, saldo: 82, status: "pago_parcial" }), {
        payments: [
          {
            id: "p1", batchId: null, direction: "COURIER_TO_BUSINESS", amount: 10, method: "yape_negocio", reference: "Op. 123", observations: null,
            paymentDate: "2026-11-26", status: "APROBADO", hasProof: false, proofName: null, createdBy: "u", createdAt: "2026-11-26T15:00:00.000Z",
            reviewedBy: null, reviewedAt: null, reviewNotes: null,
          },
        ],
      }),
    );
    expect(within(dialog).getByRole("button", { name: /Tipo B/ })).toBeDisabled();
    expect(within(dialog).getByText(/anula o rechaza los pagos/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Op. 123")).toBeInTheDocument();
  });

  it("avisa cuando el courier rindió de más y deja devolver la diferencia", async () => {
    const { dialog } = await openGuide(detail(guide({ neto: 85, cobrado: 100, saldo: -15, status: "liquidado" })));
    expect(within(dialog).getByText(/El courier rindió .* de más/)).toBeInTheDocument();
    expect(within(dialog).getByText("NETO A COBRAR AL COURIER")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Monto \(S\/\)/)).toHaveValue("15.00");
  });

  it("la alerta de rechazados abre la guía en «Rechazados»", async () => {
    const g = guide({ counts: { ...pending.counts, fallido: 2, total: 4 } });
    service.getLiquidationOverview.mockResolvedValue(overview([g]));
    service.getLiquidationDetail.mockResolvedValue(
      detail(g, { orders: [order({ orderId: "a", orderNumber: "ORD-A" }), order({ orderId: "c", orderNumber: "ORD-C", bucket: "fallido", status: "ANULADO", cobrar: 0 })] }),
    );
    const user = userEvent.setup();
    renderView();
    const alert = await screen.findByRole("status", { name: "Alertas de liquidaciones" });
    expect(alert).toHaveTextContent("2 pedidos rechazados disponibles para reasignar");
    await user.click(within(alert).getByRole("button", { name: /GU-001/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("group", { name: "ORD-C" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "ORD-A" })).not.toBeInTheDocument();
  });

  it("el WA de una guía con pedidos en agencia arma el recordatorio para los clientes", async () => {
    const g = guide({ counts: { ...pending.counts, en_agencia: 1 }, maxAgencyDays: 26, agencyExpiringSoon: 1, status: "en_agencia" });
    service.getLiquidationOverview.mockResolvedValue(overview([g]));
    service.getLiquidationDetail.mockResolvedValue(
      detail(g, { orders: [order({ orderId: "a", orderNumber: "ORD-A", bucket: "en_agencia", cobrar: 0, porCobrar: 60, agency: { arrivedAt: null, days: 26, daysLeft: 4, deadline: "2026-12-04", expired: false } })] }),
    );
    service.logWhatsapp.mockResolvedValue(undefined);
    const open = jest.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    renderView();
    expect(await screen.findByRole("status", { name: "Alertas de liquidaciones" })).toHaveTextContent("1 pedido en agencia por vencer");
    await user.click(screen.getByRole("button", { name: "WhatsApp de GU-001" }));
    const dialog = await screen.findByRole("dialog", { name: "Recordatorio de agencia — GU-001" });
    expect((within(dialog).getByRole("textbox", { name: /^Mensaje para/ }) as HTMLTextAreaElement).value).toContain(`A pagar al recoger: ${soles(60)}`);
    await user.click(within(dialog).getByRole("button", { name: "Abrir WhatsApp" }));
    await waitFor(() => expect(service.logWhatsapp).toHaveBeenCalledWith("company-1", expect.objectContaining({ kind: "recordatorio_agencia", guideId: "g1", orderIds: ["a"] })));
    open.mockRestore();
  });

  it("la primera tarifa de un courier rige desde hace 60 días para que las guías abiertas tengan costo", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending]));
    const rates = {
      capabilities: { canApprove: true, canManageRates: true },
      defaultPaymentTermDays: 3,
      couriers: [{ id: "c1", name: "Motorizado Juan", phone: null, isActive: true, settings: null }],
      rates: [],
    };
    service.getCourierRates.mockResolvedValue(rates);
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("button", { name: /Tarifas/ }));
    expect(await screen.findByLabelText("Rige desde")).toHaveValue(addDays(limaToday(), -60));
    expect(screen.getByText(/primera tarifa de este courier/i)).toBeInTheDocument();
  });

  it("la clave de recojo solo se ofrece a quien ya le pagó al negocio", async () => {
    const key = { hasShippingKey: true, shippingKey: "1234", bucket: "en_agencia" as const, status: "EN_ENVIO", cobrar: 0, total: 100 };
    const orders = [
      order({ ...key, orderId: "a", orderNumber: "ORD-A", paidToBusiness: 100 }),
      order({ ...key, orderId: "b", orderNumber: "ORD-B", paidToBusiness: 30, porCobrar: 70 }),
    ];
    const { user, dialog } = await openGuide(detail(guide({ status: "en_agencia" }), { orders }));
    expect(within(dialog).getByText(/1 pedido con clave todavía tiene saldo por pagar/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Enviar clave al cliente" }));
    const wa = await screen.findByRole("dialog", { name: "Clave de recojo" });
    expect(within(wa).getAllByRole("textbox", { name: /^Mensaje para/ })).toHaveLength(1);
    expect(within(wa).getByText(/ORD-A/)).toBeInTheDocument();
  });

  it("si nadie pagó todavía no ofrece enviar la clave", async () => {
    const orders = [order({ hasShippingKey: true, shippingKey: "1234", bucket: "en_agencia", status: "EN_ENVIO", cobrar: 0, total: 100, paidToBusiness: 30, porCobrar: 70 })];
    const { dialog } = await openGuide(detail(guide({ status: "en_agencia" }), { orders }));
    expect(within(dialog).getByText(/1 pedido con clave todavía tiene saldo por pagar/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Enviar clave/ })).not.toBeInTheDocument();
  });

  it("con el pago registrado y por aprobar no se le reclama de nuevo al courier", async () => {
    const waiting = guide({ guideId: "g2", guideNumber: "GU-002", status: "vencido", overdueDays: 4, saldo: 40, neto: 40, pendingPayments: 40 });
    const partial = guide({ guideId: "g3", guideNumber: "GU-003", status: "vencido", overdueDays: 4, saldo: 40, neto: 40, pendingPayments: 15 });
    service.getLiquidationOverview.mockResolvedValue(overview([waiting, partial], [courier({ overdueAmount: 0, codPendiente: 40, maxOverdueDays: 4, estadoGeneral: "vencido" })]));
    const user = userEvent.setup();
    renderView();
    await screen.findByText("GU-002");
    expect(screen.queryByRole("button", { name: /Cobrar S/ })).not.toBeInTheDocument();
    expect(screen.getByText("Pago por aprobar", { selector: "[data-card-note]" })).toBeInTheDocument();
    const cobrar = screen.getAllByRole("button", { name: "📲 Cobrar" });
    expect(cobrar).toHaveLength(1); // solo la que todavía debe algo
    await user.click(cobrar[0]);
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByRole("textbox", { name: /^Mensaje para/ }) as HTMLTextAreaElement).value).toContain(`💰 Monto pendiente: ${soles(25)}`);
  });

  it("«Declarar incobrable» solo aparece si el courier debe algo", async () => {
    const { dialog } = await openGuide(detail(guide({ saldo: 0, neto: 0 })));
    expect(within(dialog).queryByRole("button", { name: "Declarar incobrable" })).not.toBeInTheDocument();
  });

  it("con saldo por cobrar sí ofrece «Declarar incobrable»", async () => {
    const { dialog } = await openGuide();
    expect(within(dialog).getByRole("button", { name: "Declarar incobrable" })).toBeInTheDocument();
  });
});
