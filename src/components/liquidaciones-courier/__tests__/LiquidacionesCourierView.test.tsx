import { randomUUID } from "node:crypto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { limaToday, soles } from "../liquidationFormat";
import { courier, detail, guide, order, overview } from "./fixtures";

const service = {
  getLiquidationOverview: jest.fn(),
  getLiquidationDetail: jest.fn(),
  createPayment: jest.fn(),
  createBatchPayment: jest.fn(),
  reviewPayment: jest.fn(),
  reviewBatchPayment: jest.fn(),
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
    createBatchPayment: (...args: unknown[]) => service.createBatchPayment(...args),
    reviewPayment: (...args: unknown[]) => service.reviewPayment(...args),
    reviewBatchPayment: (...args: unknown[]) => service.reviewBatchPayment(...args),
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
const router = { push: jest.fn() };
let searchParams = new URLSearchParams();
jest.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => searchParams }));
const toast = { success: jest.fn(), error: jest.fn() };
jest.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a) } }));

beforeAll(() => {
  // jsdom 20 no trae crypto.randomUUID (el modal lo usa para el requestId del pago).
  if (typeof globalThis.crypto.randomUUID !== "function") Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
  Element.prototype.scrollIntoView = jest.fn();
});
beforeEach(() => {
  jest.clearAllMocks();
  searchParams = new URLSearchParams();
});

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<LiquidacionesCourierView companyId="company-1" />, { wrapper });
}

const pending = guide();
const overdue = guide({ guideId: "g2", guideNumber: "GU-002", status: "vencido", overdueDays: 4, daysSinceFirstDelivery: 7, saldo: 40, neto: 40 });

// FEAT-39 T6 (6.10): «Liquidar →» de Guías activas llega con ?guia=<N°> y la tabla abre filtrada por esa guía.
it("con ?guia= arranca buscando esa guía", async () => {
  searchParams = new URLSearchParams("guia=GU-002");
  service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue]));
  renderView();

  expect(await screen.findByText("GU-002")).toBeInTheDocument();
  expect(screen.queryByText("GU-001")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Buscar guía o courier" })).toHaveValue("GU-002");
});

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
    // Se liquida en otra guía: la única acción es ver el pedido.
    expect(within(rowOf(dialog, "ORD-E")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Ver pedido ORD-E"]);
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

  it("un pedido en envío (el cliente ya no lo quiere) también inicia su retorno; uno sin despachar no", async () => {
    service.startAgencyReturn.mockResolvedValue(detail(pending));
    const { user, dialog } = await openGuide(
      detail(pending, {
        orders: [
          order({ orderId: "a", orderNumber: "ORD-A", bucket: "en_envio", status: "DESPACHADO", cobrar: 0, deliveryCost: 0 }),
          order({ orderId: "b", orderNumber: "ORD-B", bucket: "pendiente", status: "PREPARADO", cobrar: 0, deliveryCost: 0 }),
          order({ orderId: "c", orderNumber: "ORD-C", bucket: "retorno", status: "DESPACHADO", returnStatus: "EN_RETORNO", cobrar: 0, deliveryCost: 0 }),
          order({ orderId: "d", orderNumber: "ORD-D", bucket: "en_envio", status: "ASIGNADO_A_GUIA", cobrar: 0, deliveryCost: 0 }),
        ],
      }),
    );
    expect(within(rowOf(dialog, "ORD-A")).getAllByRole("button", { name: "Iniciar retorno" })).toHaveLength(1);
    expect(within(rowOf(dialog, "ORD-B")).queryByRole("button", { name: "Iniciar retorno" })).not.toBeInTheDocument();
    // Solo asignado a la guía: todavía no salió, no hay nada que devolver.
    expect(within(rowOf(dialog, "ORD-D")).queryByRole("button", { name: "Iniciar retorno" })).not.toBeInTheDocument();
    // Ya en retorno: no se pide dos veces, se espera a que llegue.
    expect(within(rowOf(dialog, "ORD-C")).queryByRole("button", { name: "Iniciar retorno" })).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-C")).getByRole("button", { name: "Llegó al almacén" })).toBeInTheDocument();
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

  it("«Tarifas» lleva a la ficha de los couriers en Couriers & Tarifas", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending]));
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("button", { name: /Tarifas/ }));
    expect(router.push).toHaveBeenCalledWith("/operaciones/guias?tab=config");
  });

  it("una guía de un courier sin tarifa enlaza a su ficha", async () => {
    const d = detail(pending);
    const { dialog } = await openGuide({ ...d, liquidation: { ...d.liquidation, hasRates: false } });
    expect(within(dialog).getByRole("link", { name: /Cargar la tarifa/ })).toHaveAttribute("href", "/operaciones/guias?tab=config&courier=c1");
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

describe("ver el pedido y registrar el pago (30-11)", () => {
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
  const scrolledToForm = () =>
    (Element.prototype.scrollIntoView as jest.Mock).mock.contexts.some((el) => /^Registrar nuevo pago del courier/.test((el as HTMLElement).textContent ?? ""));

  it.each(["entregado", "en_agencia", "en_envio", "fallido", "reasignado", "retorno", "anulado", "otra_guia", "pendiente"] as const)(
    "un pedido «%s» tiene «Ver» y muestra su resumen",
    async (bucket) => {
      const { user, dialog } = await openGuide(
        detail(pending, { orders: [order({ bucket, items: [{ name: "Crema ACLARI", quantity: 2 }], address: "Av. Larco 123" })] }),
      );
      const row = rowOf(dialog, "ORD-1");
      expect(within(row).queryByText("Crema ACLARI")).not.toBeInTheDocument();
      await user.click(within(row).getByRole("button", { name: "Ver pedido ORD-1" }));
      const summary = within(row).getByRole("region", { name: "Detalle del pedido ORD-1" });
      expect(within(summary).getByText("Crema ACLARI")).toBeInTheDocument();
      expect(within(summary).getByText("×2")).toBeInTheDocument();
      expect(within(summary).getByText("Av. Larco 123")).toBeInTheDocument();
      await user.click(within(row).getByRole("button", { name: "Cerrar detalle de ORD-1" }));
      expect(within(row).queryByRole("region")).not.toBeInTheDocument();
    },
  );

  it("el resumen trae cliente, cobro, costos y seguimiento, pero nunca la clave de recojo", async () => {
    const { user, dialog } = await openGuide(
      detail(pending, {
        orders: [
          order({
            bucket: "en_agencia", status: "EN_ENVIO", agencyName: "Shalom Cusco", total: 120, shippingTotal: 15, paidToBusiness: 30, cobrar: 0, porCobrar: 90,
            deliveryCost: 8, returnCost: 5, shalomStatus: "EN_AGENCIA", deliveredAt: null, hasShippingKey: true, shippingKey: "4821", pickupKeySentAt: null,
          }),
        ],
      }),
    );
    const row = rowOf(dialog, "ORD-1");
    await user.click(within(row).getByRole("button", { name: "Ver pedido ORD-1" }));
    const summary = within(row).getByRole("region", { name: "Detalle del pedido ORD-1" });
    const value = (label: string) => within(summary).getByText(label).nextElementSibling?.textContent;
    expect(value("Teléfono")).toBe("912345678");
    expect(value("Agencia")).toBe("Shalom Cusco");
    expect(value("Total del pedido")).toBe(soles(120));
    expect(value("Envío")).toBe(soles(15));
    expect(value("Pagado al negocio")).toBe(soles(30));
    expect(value("Falta cobrar")).toBe(soles(90));
    expect(value("Costo de entrega")).toBe(soles(8));
    expect(value("Costo de retorno")).toBe(soles(5));
    expect(value("Estado")).toBe("EN ENVIO");
    expect(value("Shalom")).toBe("EN AGENCIA");
    expect(value("Clave de recojo")).toBe("No enviada");
    expect(within(summary).queryByText("Cobró el courier")).not.toBeInTheDocument();
    expect(dialog.textContent).not.toContain("4821");
  });

  it("un rechazado dice cuándo y por qué; uno entregado, cuándo y cuánto cobró el courier", async () => {
    const { user, dialog } = await openGuide(
      detail(pending, {
        orders: [
          order({ orderId: "a", orderNumber: "ORD-A", bucket: "fallido", status: "ANULADO", cobrar: 0, deliveredAt: null, rejectedAt: "2026-11-22T03:30:00.000Z", cancellationReason: "No quiso recibir" }),
          order({ orderId: "b", orderNumber: "ORD-B" }),
        ],
      }),
    );
    await user.click(within(rowOf(dialog, "ORD-A")).getByRole("button", { name: "Ver pedido ORD-A" }));
    expect(within(rowOf(dialog, "ORD-A")).getByText(/^21\/11\/2026/)).toBeInTheDocument(); // 22:30 de Lima
    expect(within(rowOf(dialog, "ORD-A")).getByText("No quiso recibir")).toBeInTheDocument();
    // De a uno: abrir otro cierra el anterior.
    await user.click(within(rowOf(dialog, "ORD-B")).getByRole("button", { name: "Ver pedido ORD-B" }));
    expect(within(rowOf(dialog, "ORD-A")).queryByRole("region")).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-B")).getByText("Cobró el courier").nextElementSibling).toHaveTextContent(soles(50));
    expect(within(rowOf(dialog, "ORD-B")).getByText("Entregado el").nextElementSibling).toHaveTextContent("21/11/2026");
    expect(service.createPayment).not.toHaveBeenCalled();
  });

  it("una guía vencida ofrece «Cobrar» y «Registrar pago», sin el WhatsApp repetido", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue]));
    service.getLiquidationDetail.mockResolvedValue(detail(overdue));
    const user = userEvent.setup();
    renderView();
    const row = (await screen.findByText("GU-002")).closest("tr")!;
    expect(within(row).getByRole("button", { name: "📲 Cobrar" })).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "WhatsApp de GU-002" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "WhatsApp de GU-001" })).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Registrar pago de GU-002" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Gestión de Cobro — GU-002/)).toBeInTheDocument();
    expect(await within(dialog).findByLabelText(/^Monto \(S\/\)/)).toHaveValue("40.00");
    expect(scrolledToForm()).toBe(true);
    expect(service.createPayment).not.toHaveBeenCalled();
    expect(service.logWhatsapp).not.toHaveBeenCalled();
  });

  it("una vencida con pedidos en agencia suma «Registrar pago» y conserva su botón de agencia y el WhatsApp a los clientes", async () => {
    const atAgency = guide({ ...overdue, counts: { ...overdue.counts, en_agencia: 2 } });
    service.getLiquidationOverview.mockResolvedValue(overview([atAgency]));
    service.getLiquidationDetail.mockResolvedValue(detail(atAgency));
    const user = userEvent.setup();
    renderView();
    const row = (await screen.findByText("GU-002")).closest("tr")!;
    expect(within(row).getByRole("button", { name: "Agencia 2 de GU-002" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "WhatsApp de GU-002" })).toHaveAttribute("title", "Recordatorio a los clientes con pedidos en agencia");
    expect(within(row).queryByRole("button", { name: /📲 Cobrar|Gestionar/ })).not.toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Registrar pago de GU-002" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Gestión de Cobro — GU-002/)).toBeInTheDocument();
    expect(await within(dialog).findByLabelText(/^Monto \(S\/\)/)).toHaveValue("40.00");
    expect(scrolledToForm()).toBe(true);
    expect(service.createPayment).not.toHaveBeenCalled();
    expect(service.logWhatsapp).not.toHaveBeenCalled();
  });

  it.each([
    ["no está vencida", { status: "en_agencia" as const }],
    ["su pago ya espera aprobación", { pendingPayments: 40 }],
    ["el negocio le debe al courier", { saldo: -8, neto: -8 }],
    ["está liquidada", { status: "liquidado" as const, saldo: 0 }],
    ["es incobrable", { status: "incobrable" as const }],
  ])("una guía con pedidos en agencia no ofrece «Registrar pago» si %s", async (_, over) => {
    service.getLiquidationOverview.mockResolvedValue(overview([guide({ ...overdue, counts: { ...overdue.counts, en_agencia: 2 }, ...over })]));
    renderView();
    const row = (await screen.findByText("GU-002")).closest("tr")!;
    expect(within(row).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
  });

  it("«Gestionar» sigue abriendo la guía desde arriba y no ofrece «Registrar pago» en la fila", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending]));
    service.getLiquidationDetail.mockResolvedValue(detail(pending));
    const user = userEvent.setup();
    renderView();
    const row = (await screen.findByText("GU-001")).closest("tr")!;
    expect(within(row).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: /Gestionar/ }));
    await within(await screen.findByRole("dialog")).findByLabelText(/^Monto \(S\/\)/);
    expect(scrolledToForm()).toBe(false);
  });

  const late = courier({ overdueAmount: 40, maxOverdueDays: 4, estadoGeneral: "vencido" });

  it("la tarjeta con una sola guía vencida abre esa guía en el formulario de pago", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue], [late]));
    service.getLiquidationDetail.mockResolvedValue(detail(overdue));
    const user = userEvent.setup();
    renderView();
    expect(await screen.findByRole("button", { name: `📲 Cobrar ${soles(40)}` })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Registrar pago de Motorizado Juan" }));
    expect(await screen.findByText(/Gestión de Cobro — GU-002/)).toBeInTheDocument();
    expect(scrolledToForm()).toBe(true);
    expect(service.createPayment).not.toHaveBeenCalled();
  });

  it("la tarjeta con varias vencidas abre el pago conjunto solo con esas y no cambia lo marcado en la tabla", async () => {
    const overdue3 = guide({ ...overdue, guideId: "g3", guideNumber: "GU-003", saldo: 60, neto: 60 });
    const other = guide({ ...overdue, guideId: "g4", guideNumber: "GU-004", courierKey: "c2", courierName: "Otro" });
    const waiting = guide({ ...overdue, guideId: "g5", guideNumber: "GU-005", pendingPayments: 40 });
    service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue, overdue3, other, waiting], [{ ...late, overdueAmount: 100 }]));
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("checkbox", { name: "Seleccionar GU-001" }));
    await user.click(screen.getByRole("button", { name: "Registrar pago de Motorizado Juan" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/Total/)).toHaveValue("100.00");
    expect(within(dialog).getByText(/GU-002/)).toBeInTheDocument();
    expect(within(dialog).getByText(/GU-003/)).toBeInTheDocument();
    for (const n of [/GU-001/, /GU-004/, /GU-005/]) expect(within(dialog).queryByText(n)).not.toBeInTheDocument();
    expect(service.createBatchPayment).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: "Seleccionar GU-001" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Seleccionar GU-002" })).not.toBeChecked();
    // El pago conjunto de la tabla sigue siendo el de lo marcado.
    await user.click(screen.getByRole("button", { name: "💵 Pago conjunto (1)" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText(/Total/)).toHaveValue("92.00");
  });

  it("registrar desde la tarjeta conserva lo marcado; desde la tabla lo limpia", async () => {
    const overdue3 = guide({ ...overdue, guideId: "g3", guideNumber: "GU-003", saldo: 60, neto: 60 });
    service.getLiquidationOverview.mockResolvedValue(overview([pending, overdue, overdue3], [{ ...late, overdueAmount: 100 }]));
    service.createBatchPayment.mockResolvedValue({ batchId: "b1", guides: 2 });
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("checkbox", { name: "Seleccionar GU-001" }));
    await user.click(screen.getByRole("button", { name: "Registrar pago de Motorizado Juan" }));
    await user.click(await screen.findByRole("button", { name: "Registrar pago conjunto" }));
    await waitFor(() => expect(service.createBatchPayment).toHaveBeenCalledTimes(1));
    expect(service.createBatchPayment.mock.calls[0][1].allocations).toEqual([
      { guideId: "g2", amount: "40.00" },
      { guideId: "g3", amount: "60.00" },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: "Seleccionar GU-001" })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "💵 Pago conjunto (1)" }));
    await user.click(await screen.findByRole("button", { name: "Registrar pago conjunto" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Seleccionar GU-001" })).not.toBeChecked());
  });

  it("con más de 100 vencidas carga las 100 más antiguas (máximo del pago conjunto)", async () => {
    // Llegan de la más nueva a la más vieja, como las manda el backend.
    const many = Array.from({ length: 101 }, (_, i) =>
      guide({ ...overdue, guideId: `m${i}`, guideNumber: `GM-${i}`, createdAt: new Date(Date.UTC(2026, 10, 20, 15) - i * 60_000).toISOString() }),
    );
    service.getLiquidationOverview.mockResolvedValue(overview(many, [{ ...late, overdueAmount: 4040 }]));
    service.createBatchPayment.mockResolvedValue({ batchId: "b1", guides: 100 });
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("button", { name: "Registrar pago de Motorizado Juan" }));
    await user.click(await screen.findByRole("button", { name: "Registrar pago conjunto" }));
    await waitFor(() => expect(service.createBatchPayment).toHaveBeenCalledTimes(1));
    const ids = service.createBatchPayment.mock.calls[0][1].allocations.map((a: { guideId: string }) => a.guideId);
    expect(ids).toHaveLength(100);
    expect(ids).toContain("m100");
    expect(ids).not.toContain("m0");
  });

  it("al cerrar y volver a abrir la guía, el detalle del pedido no queda abierto", async () => {
    const { user, dialog } = await openGuide();
    await user.click(within(rowOf(dialog, "ORD-1")).getByRole("button", { name: "Ver pedido ORD-1" }));
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByText("GU-001"));
    const again = await screen.findByRole("dialog");
    expect(await within(again).findByRole("button", { name: "Ver pedido ORD-1" })).toBeInTheDocument();
    expect(within(again).queryByRole("region")).not.toBeInTheDocument();
  });

  it("sin deuda vencida la tarjeta no ofrece ninguna de las dos", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([pending], [courier()]));
    renderView();
    await screen.findByText("GU-001");
    expect(screen.queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /📲 Cobrar/ })).not.toBeInTheDocument();
  });
});

describe("pago conjunto neto (cobros menos fletes)", () => {
  const day = { dispatchDate: "2026-12-30" };
  const cobro = (n: number, amount: number) => guide({ ...day, guideId: `d${n}`, guideNumber: `GE-${n}`, codBruto: amount, codNeto: amount, neto: amount, saldo: amount });
  const flete = (n: number, amount: number) =>
    guide({ ...day, guideId: `d${n}`, guideNumber: `GE-${n}`, codBruto: 0, codNeto: 0, neto: -amount, saldo: -amount, costs: { ...guide().costs, total: amount } });
  const dealer = [cobro(3635, 89), cobro(3632, 140), flete(3630, 23), flete(3625, 23), flete(3615, 24)];

  const openBatch = async (guides = dealer) => {
    service.getLiquidationOverview.mockResolvedValue(overview(guides, [courier({ overdueAmount: 0 })]));
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("checkbox", { name: `Seleccionar ${guides[0].guideNumber}` }));
    return user;
  };

  it("caso Dealer: «Elegir todas del courier y día» y un solo pago neto de 159", async () => {
    const other = guide({ guideId: "x1", guideNumber: "GE-OTRO", dispatchDate: "2026-12-29" });
    service.createBatchPayment.mockResolvedValue({ batchId: "b1", guides: 5 });
    const user = await openBatch([...dealer, other]);
    await user.click(screen.getByRole("button", { name: "Elegir todas las del courier y día (5)" }));
    await user.click(screen.getByRole("button", { name: "💵 Pago conjunto (5)" }));
    const dialog = await screen.findByRole("dialog");
    const summary = within(dialog).getByLabelText("Resumen del pago neto");
    expect(within(summary).getByText(/Cobros del courier \(2 guías\)/)).toBeInTheDocument();
    expect(within(summary).getByText(/Menos fletes que le debes \(3 guías\)/)).toBeInTheDocument();
    expect(within(summary).getByText("Neto: el courier te debe")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Neto a pagar/)).toHaveValue("159.00");
    await user.click(within(dialog).getByRole("button", { name: "Registrar pago conjunto" }));
    await waitFor(() => expect(service.createBatchPayment).toHaveBeenCalledTimes(1));
    const body = service.createBatchPayment.mock.calls[0][1];
    expect(body.method).toBe("yape_negocio");
    const amounts = Object.fromEntries(body.allocations.map((a: { guideId: string; amount: string }) => [a.guideId, a.amount]));
    expect(amounts).toEqual({ d3635: "89.00", d3632: "140.00", d3630: "23.00", d3625: "23.00", d3615: "24.00" });
  });

  it("cobros iguales a fletes: compensación sin método ni total", async () => {
    const guides = [cobro(1, 50), flete(2, 50)];
    service.createBatchPayment.mockResolvedValue({ batchId: "b1", guides: 2 });
    const user = await openBatch(guides);
    await user.click(screen.getByRole("button", { name: "Elegir todas las del courier y día (2)" }));
    await user.click(screen.getByRole("button", { name: "💵 Pago conjunto (2)" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Neto: queda compensado, sin dinero que mover")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Neto a pagar/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Registrar compensación" }));
    await waitFor(() => expect(service.createBatchPayment).toHaveBeenCalledTimes(1));
    const body = service.createBatchPayment.mock.calls[0][1];
    expect(body.method).toBeUndefined();
    expect(body.allocations).toEqual([
      { guideId: "d1", amount: "50.00" },
      { guideId: "d2", amount: "50.00" },
    ]);
  });

  it("el modal aprueba el pago neto completo con una sola llamada al lote", async () => {
    const g = flete(3630, 23);
    const withLot = detail(g, {
      payments: [
        {
          id: "p1",
          batchId: "b1",
          direction: "BUSINESS_TO_COURIER",
          amount: 23,
          method: "yape_negocio",
          reference: "OP-1",
          observations: null,
          paymentDate: "2026-12-30",
          status: "PENDIENTE",
          hasProof: false,
          proofName: null,
          createdBy: "u2",
          createdAt: "2026-12-30T15:00:00.000Z",
          reviewedBy: null,
          reviewedAt: null,
          reviewNotes: null,
          batch: { guides: 5, net: 159, collections: 229, freight: 70, isNet: true, compensation: true },
        },
      ],
    });
    service.getLiquidationOverview.mockResolvedValue(overview([g]));
    service.getLiquidationDetail.mockResolvedValue(withLot);
    service.reviewBatchPayment.mockResolvedValue({ batchId: "b1", status: "APROBADO", guides: 5 });
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole("button", { name: /Gestionar/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Pago conjunto neto")).toBeInTheDocument();
    expect(within(dialog).getByText(/Neto S\/ ?159\.00 = cobros S\/ ?229\.00 − fletes S\/ ?70\.00 · 5 guías/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(service.reviewBatchPayment).toHaveBeenCalledWith("company-1", "b1", { action: "approve" }));
    expect(service.reviewPayment).not.toHaveBeenCalled();
  });
});
