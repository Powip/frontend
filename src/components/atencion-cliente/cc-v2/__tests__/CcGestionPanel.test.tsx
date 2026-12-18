import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CcGestionPanel } from "../CcGestionPanel";
import { SubEstadoCc } from "@/interfaces/IOrder";

/* ---------------------------------------------------------------
   Mocks de infraestructura
--------------------------------------------------------------- */
let mockPermissions = ["MANAGE_CUSTOMER_SERVICE"];
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    hasPermission: (permission: string) => mockPermissions.includes(permission),
    auth: {
      company: { id: "company-1" },
      user: {
        id: "cc-user-1",
        authorizationVerified: true,
        authorizationCompanyId: "company-1",
        permissions: ["MANAGE_CUSTOMER_SERVICE"],
      },
    },
  }),
}));
jest.mock("@/services/atencionClienteService", () => ({
  updateSubEstadoCC: jest.fn(),
  confirmarEntregaLima: jest.fn(),
  confirmarDespacho: jest.fn(),
  getCcOrderConfirmationCapabilities: jest.fn(),
  confirmarVentaCc: jest.fn(),
}));
jest.mock("@/services/commercialLeadsService", () => ({
  getCommercialLeadConfirmationCapabilities: jest.fn().mockResolvedValue({
    enabled: true,
    canConfirm: false,
  }),
  confirmCommercialOrderPurchase: jest.fn(),
  commercialLeadError: (error: unknown) => error instanceof Error ? error.message : "Error de confirmación",
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  },
}));

import {
  updateSubEstadoCC,
  confirmarEntregaLima,
  confirmarDespacho,
  getCcOrderConfirmationCapabilities,
  confirmarVentaCc,
} from "@/services/atencionClienteService";
import { confirmCommercialOrderPurchase, getCommercialLeadConfirmationCapabilities } from "@/services/commercialLeadsService";
import { toast } from "sonner";

/* ---------------------------------------------------------------
   Helpers
--------------------------------------------------------------- */
interface RenderProps {
  subEstadoCc: SubEstadoCc;
  beforeCancellation?: () => Promise<boolean>;
  callAttempts?: number;
  datosCompletos?: boolean;
  deliveryDataComplete?: boolean;
  commercialStage?: "LEAD" | "SALE" | null;
  commercialLeadId?: string | null;
  canalOrigen?: string | null;
  orderUpdatedAt?: string;
  commercialStockState?: "DEFERRED" | "QUEUED" | "PRESERVED" | null;
  subEstadoEnCola?: boolean;
  externalSource?: string | null;
}

function renderPanel({
  subEstadoCc,
  callAttempts = 0,
  datosCompletos = true,
  ...commercial
}: RenderProps) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");
  const onUpdated = jest.fn();

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <CcGestionPanel
        orderId="order-1"
        subEstadoCc={subEstadoCc}
        callAttempts={callAttempts}
        datosCompletos={datosCompletos}
        onUpdated={onUpdated}
        {...commercial}
      />
    </QueryClientProvider>,
  );

  return { ...utils, invalidateSpy, onUpdated };
}

const CHECKLIST_LABELS = [
  "DNI del cliente verificado",
  "Dirección de entrega confirmada",
  "Productos del pedido correctos",
  "Precio total acordado con el cliente",
];

async function checkAllChecklistItems() {
  for (const label of CHECKLIST_LABELS) {
    await userEvent.click(screen.getByRole("checkbox", { name: label }));
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPermissions = ["MANAGE_CUSTOMER_SERVICE"];
  // clearAllMocks keeps queued *Once results: a failing test must not leak them into the next one.
  jest.mocked(confirmarVentaCc).mockReset();
  jest.mocked(confirmarDespacho).mockReset();
});

test("a classified Lead cannot dispatch or confirm through a historical CC status", async () => {
  renderPanel({
    subEstadoCc: "confirmado",
    commercialStage: "LEAD",
    commercialLeadId: "lead-1",
    commercialStockState: "PRESERVED",
  });
  expect(
    screen.getByRole("link", { name: "Gestionar y confirmar Lead" }),
  ).toHaveAttribute("href", "/leads-comerciales?leadId=lead-1");
  expect(screen.queryByText("✓ PEDIDO CONFIRMADO")).not.toBeInTheDocument();
  expect(confirmarEntregaLima).not.toHaveBeenCalled();
  expect(confirmarDespacho).not.toHaveBeenCalled();
  expect(await screen.findByText("Necesitas el permiso Confirmar compras para confirmar esta venta.")).toBeInTheDocument();
});

test("a confirmed sale with deferred preparation completes dispatch from CC", async () => {
  jest.mocked(confirmarDespacho).mockResolvedValue(undefined);
  renderPanel({
    subEstadoCc: "por_confirmar",
    commercialStage: "SALE",
    commercialStockState: "DEFERRED",
  });
  expect(screen.getByText(/Ya puedes confirmar el despacho aquí/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar despacho" }));
  await checkAllChecklistItems();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledWith("order-1"));
  expect(screen.queryByText(/Prepara el pedido en Ventas/)).not.toBeInTheDocument();
});

const PENDING_COD_LEAD = {
  subEstadoCc: "por_confirmar",
  commercialStage: "LEAD",
  commercialLeadId: "lead-1",
  canalOrigen: "shopify_cod",
  orderUpdatedAt: "2026-10-22T22:00:00.000Z",
  commercialStockState: "DEFERRED",
} as const;

test("Shopify COD keeps calling in CC and confirms the sale and the dispatch in one step, without a Leads link", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false });
  jest.mocked(confirmarVentaCc).mockResolvedValue({ lead: { id: "lead-1" } } as Awaited<ReturnType<typeof confirmarVentaCc>>);
  jest.mocked(confirmarDespacho).mockResolvedValue(undefined);
  const { invalidateSpy, onUpdated } = renderPanel(PENDING_COD_LEAD);
  await userEvent.click(screen.getByRole("button", { name: "Contactado" }));
  expect(updateSubEstadoCC).toHaveBeenCalledWith("order-1", "contactado", expect.any(String));

  await userEvent.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
  expect(screen.queryByRole("button", { name: "Confirmar venta" })).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox", { name: "El cliente aceptó los productos y el total del pedido" })).not.toBeInTheDocument();
  await checkAllChecklistItems();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledWith("order-1"));
  expect(confirmarVentaCc).toHaveBeenCalledWith("order-1", {
    commandId: expect.any(String), leadId: "lead-1", expectedOrderUpdatedAt: "2026-10-22T22:00:00.000Z",
  });
  expect(jest.mocked(confirmarVentaCc).mock.invocationCallOrder[0])
    .toBeLessThan(jest.mocked(confirmarDespacho).mock.invocationCallOrder[0]);
  expect(toast.success).toHaveBeenCalledWith("Venta confirmada y despacho enviado a Ventas");
  expect(onUpdated).toHaveBeenCalled();
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] });
  expect(screen.queryByRole("link", { name: "Gestionar y confirmar Lead" })).not.toBeInTheDocument();
});

test("a Flujos COD Lead confirms its sale through CC too, then the dispatch", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmarVentaCc).mockResolvedValue({ lead: { id: "lead-1" } } as Awaited<ReturnType<typeof confirmarVentaCc>>);
  jest.mocked(confirmarDespacho).mockResolvedValue(undefined);
  renderPanel({ ...PENDING_COD_LEAD, canalOrigen: "flujos_cod" });

  await userEvent.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
  await checkAllChecklistItems();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledWith("order-1"));
  expect(confirmarVentaCc).toHaveBeenCalledTimes(1);
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
});

test.each(["no_contesta", "reprogramado"] as const)("a non-COD Lead in %s must be contacted first: the backend would reject its dispatch", async (subEstadoCc) => {
  jest.mocked(getCommercialLeadConfirmationCapabilities).mockResolvedValueOnce({ enabled: true, canConfirm: true });
  mockPermissions = ["CONFIRM_SALE"];
  renderPanel({ ...PENDING_COD_LEAD, canalOrigen: null, externalSource: "shopify", subEstadoCc });
  expect(await screen.findByRole("button", { name: "Confirmar despacho" })).toBeDisabled();
  expect(screen.getByText(/Marcá «Contactado» cuando el cliente responda/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Contactado" })).toBeEnabled();
  expect(confirmCommercialOrderPurchase).not.toHaveBeenCalled();
});

test("a Shopify COD Lead in no_contesta confirms directly: the backend dispatches it", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  renderPanel({ ...PENDING_COD_LEAD, subEstadoCc: "no_contesta" });
  expect(await screen.findByRole("button", { name: "Confirmar despacho" })).toBeEnabled();
});

test.each([
  ["a confirmed Shopify sale waiting for its dispatch", {}, true],
  ["a confirmed sale from another source", { externalSource: "yavendio" }, false],
  ["a Shopify sale whose stock is already queued", { commercialStockState: "QUEUED" }, false],
  ["a Shopify sale nobody answers", { subEstadoCc: "no_contesta" }, false],
] as const)("with only Confirmar compras, %s: dispatch offered = %s", (_case, overrides, offered) => {
  mockPermissions = ["CONFIRM_SALE"];
  renderPanel({ ...PENDING_COD_LEAD, canalOrigen: null, externalSource: "shopify", commercialStage: "SALE", ...overrides });
  expect(screen.queryAllByRole("button", { name: "Confirmar despacho" })).toHaveLength(offered ? 1 : 0);
  expect(screen.queryByRole("button", { name: "Anular pedido" })).not.toBeInTheDocument();
});

test("a Shopify COD Lead without DNI cannot confirm until the data is complete: no sale-only shortcut", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  renderPanel({ ...PENDING_COD_LEAD, datosCompletos: false, deliveryDataComplete: true });
  const dispatch = await screen.findByRole("button", { name: "Confirmar despacho" });
  expect(dispatch).toBeDisabled();
  expect(screen.getByText("Completá el DNI y los datos de entrega para confirmar el despacho.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar venta" })).not.toBeInTheDocument();
  expect(confirmarVentaCc).not.toHaveBeenCalled();
  expect(confirmarDespacho).not.toHaveBeenCalled();
});

test("if the dispatch fails after the sale, the sale stays confirmed and the order reloads to retry only the dispatch", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmarVentaCc).mockResolvedValue({ lead: { id: "lead-1" } } as Awaited<ReturnType<typeof confirmarVentaCc>>);
  jest.mocked(confirmarDespacho).mockRejectedValue({ response: { data: { message: "Selecciona un almacén antes de confirmar." } } });
  const { onUpdated, invalidateSpy } = renderPanel(PENDING_COD_LEAD);

  await userEvent.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
  await checkAllChecklistItems();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
    "La venta quedó confirmada, pero el despacho no: Selecciona un almacén antes de confirmar.",
  ));
  expect(confirmarVentaCc).toHaveBeenCalledTimes(1);
  expect(onUpdated).toHaveBeenCalled();
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] });
  expect(toast.success).not.toHaveBeenCalled();
});

test("a retry before the reload replays the same sale command instead of a new one", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmarVentaCc).mockResolvedValue({ lead: { id: "lead-1" } } as Awaited<ReturnType<typeof confirmarVentaCc>>);
  jest.mocked(confirmarDespacho).mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(undefined);
  renderPanel(PENDING_COD_LEAD);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
    await checkAllChecklistItems();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(confirmarDespacho).toHaveBeenCalledTimes(attempt + 1));
  }

  const [first, second] = jest.mocked(confirmarVentaCc).mock.calls.map(([, command]) => command.commandId);
  expect(first).toBe(second);
  expect(toast.success).toHaveBeenCalledWith("Venta confirmada y despacho enviado a Ventas");
});

test("when the sale cannot be confirmed, the dispatch is not attempted", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  jest.mocked(confirmarVentaCc).mockRejectedValue(new Error("El pedido cambió: vuelve a abrirlo."));
  renderPanel(PENDING_COD_LEAD);

  await userEvent.click(await screen.findByRole("button", { name: "Confirmar despacho" }));
  await checkAllChecklistItems();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El pedido cambió: vuelve a abrirlo."));
  expect(confirmarDespacho).not.toHaveBeenCalled();
});

test.each([
  ["a historical confirmed CC state without deferred stock", { subEstadoCc: "confirmado", commercialStockState: "PRESERVED" }],
  ["a sub-state the modal assumed for a COD purchase outside the CC queue", { subEstadoEnCola: false }],
] as const)("%s keeps the sale-only confirmation: the dispatch would not be available after it", async (_case, overrides) => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: true });
  renderPanel({ ...PENDING_COD_LEAD, ...overrides });
  expect(await screen.findByRole("button", { name: "Confirmar venta" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Confirmar despacho" })).not.toBeInTheDocument();
});

test("a Shopify COD Lead whose purchase confirmation the server denies offers no dispatch button", async () => {
  jest.mocked(getCcOrderConfirmationCapabilities).mockResolvedValue({ enabled: true, canConfirm: false });
  renderPanel(PENDING_COD_LEAD);
  expect(await screen.findByText("Necesitas el permiso Confirmar compras para confirmar esta venta.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Confirmar despacho" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Contactado" })).toBeEnabled();
});

test("a confirmed sale without DNI still cannot confirm the dispatch: the DNI is required there", () => {
  renderPanel({
    subEstadoCc: "por_confirmar",
    commercialStage: "SALE",
    commercialStockState: "DEFERRED",
    datosCompletos: false,
    deliveryDataComplete: true,
  });
  const dispatch = screen.getByRole("button", { name: "Confirmar despacho" });
  expect(dispatch).toBeDisabled();
  expect(dispatch).toHaveAttribute("title", "Completá los datos requeridos antes de confirmar");
  expect(confirmarDespacho).not.toHaveBeenCalled();
});

test("a historical confirmed CC state still allows preparation when commercial stock is deferred", () => {
  renderPanel({
    subEstadoCc: "confirmado",
    commercialStage: "SALE",
    commercialStockState: "DEFERRED",
  });
  expect(screen.getByRole("button", { name: "Confirmar despacho" })).toBeEnabled();
  expect(screen.queryByText("✓ PEDIDO CONFIRMADO")).not.toBeInTheDocument();
});

describe('CcGestionPanel — invalidación de queryKey ["orders"]', () => {
  it('al llegar a un estado terminal (anulado_cc) invalida ["orders"]', async () => {
    jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false });

    const { invalidateSpy } = renderPanel({ subEstadoCc: "por_confirmar" });

    await userEvent.click(
      screen.getByRole("button", { name: /anular pedido/i }),
    );

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] });
  });

  it('cuando el servicio responde autoCanceled=true (límite de intentos) invalida ["orders"] aunque el estado no sea terminal', async () => {
    jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: true });

    const { invalidateSpy } = renderPanel({
      subEstadoCc: "por_confirmar",
      callAttempts: 2,
    });

    await userEvent.click(screen.getByRole("button", { name: /no contesta/i }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] });
  });

  it('NO invalida ["orders"] cuando el nuevo estado no es terminal ni hay auto-cancelación', async () => {
    jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false });

    const { invalidateSpy } = renderPanel({ subEstadoCc: "por_confirmar" });

    await userEvent.click(screen.getByRole("button", { name: "Contactado" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('al confirmar entrega Lima invalida ["orders"]', async () => {
    jest.mocked(confirmarEntregaLima).mockResolvedValue(undefined);

    const { invalidateSpy, container } = renderPanel({
      subEstadoCc: "entrega_lima",
    });

    await userEvent.click(
      screen.getByRole("button", { name: /confirmar entrega lima/i }),
    );

    const dateInput = container.querySelector('input[type="datetime-local"]');
    expect(dateInput).not.toBeNull();
    // userEvent.type() no soporta bien inputs datetime-local (limitación conocida
    // de user-event) — se usa fireEvent.change como excepción justificada.
    fireEvent.change(dateInput as HTMLInputElement, {
      target: { value: "2026-08-25T10:00" },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Confirmar entrega" }),
    );

    // Se espera directo sobre invalidateSpy (no sobre la llamada al service):
    // confirmarEntregaLima ya fue invocado en cuanto se hizo click, pero
    // invalidateQueries recién se dispara DESPUÉS de que su promesa resuelve.
    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] }),
    );
    expect(confirmarEntregaLima).toHaveBeenCalledWith(
      "order-1",
      expect.any(String),
    );
  });

  it('al confirmar despacho (checklist COD) invalida ["orders"]', async () => {
    jest.mocked(confirmarDespacho).mockResolvedValue(undefined);

    const { invalidateSpy } = renderPanel({ subEstadoCc: "por_confirmar" });

    await userEvent.click(
      screen.getByRole("button", { name: /confirmar despacho/i }),
    );
    await checkAllChecklistItems();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    // Idem: se espera sobre invalidateSpy, que se dispara después de que
    // resuelve la promesa de confirmarDespacho.
    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["orders"] }),
    );
    expect(confirmarDespacho).toHaveBeenCalledWith("order-1");
  });
});

describe('CcGestionPanel — retorno físico antes de anular', () => {
  test.each(['Anular pedido', 'No contesta (3/3)'])('%s opens physical return and leaves the CC state unchanged', async (label) => {
    const beforeCancellation = jest.fn().mockResolvedValue(true);
    const { onUpdated, invalidateSpy } = renderPanel({ subEstadoCc: 'por_confirmar', callAttempts: 2, beforeCancellation });
    await userEvent.click(screen.getByRole('button', { name: label }));
    await waitFor(() => expect(beforeCancellation).toHaveBeenCalledTimes(1));
    expect(updateSubEstadoCC).not.toHaveBeenCalled();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
  test('NONE keeps the original CC cancellation after classification', async () => {
    const beforeCancellation = jest.fn().mockResolvedValue(false);
    jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false });
    renderPanel({ subEstadoCc: 'por_confirmar', beforeCancellation });
    await userEvent.click(screen.getByRole('button', { name: 'Anular pedido' }));
    await waitFor(() => expect(updateSubEstadoCC).toHaveBeenCalledWith('order-1', 'anulado_cc', 'Anulado por CC'));
    expect(beforeCancellation).toHaveBeenCalledTimes(1);
  });
  test('a first unanswered call is still recorded without starting a return', async () => {
    const beforeCancellation = jest.fn().mockResolvedValue(true);
    jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false });
    renderPanel({ subEstadoCc: 'por_confirmar', callAttempts: 0, beforeCancellation });
    await userEvent.click(screen.getByRole('button', { name: 'No contesta (1/3)' }));
    await waitFor(() => expect(updateSubEstadoCC).toHaveBeenCalled());
    expect(beforeCancellation).not.toHaveBeenCalled();
  });
  test('an unresolved cancellation preflight never falls through to CC mutation', async () => {
    const beforeCancellation = jest.fn().mockRejectedValue(new Error('unavailable'));
    renderPanel({ subEstadoCc: 'por_confirmar', beforeCancellation });
    await userEvent.click(screen.getByRole('button', { name: 'Anular pedido' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(updateSubEstadoCC).not.toHaveBeenCalled();
  });
});
