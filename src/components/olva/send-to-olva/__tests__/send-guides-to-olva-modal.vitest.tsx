import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { toOlvaHeadquarter } from "@/features/olva/olva-catalog/mappers/to-olva-headquarter";
import { toOlvaStandardSize } from "@/features/olva/olva-catalog/mappers/to-olva-standard-size";
import {
  buildOlvaHeadquarterResponse,
  buildOlvaStandardSizesResponse,
} from "@/features/olva/olva-catalog/test-utils/olva-catalog.fixtures";
import SendGuidesToOlvaModal from "../SendGuidesToOlvaModal";
import {
  buildAgency,
  buildBulkResult,
  buildGuide,
  buildHeadquarter,
  buildOrderDetail,
  buildSenderProfile,
  buildShipmentSummary,
  COMPANY_ID,
} from "../test-utils/send-to-olva.fixtures";

const services = vi.hoisted(() => ({
  getOlvaShipments: vi.fn(),
  bulkCreateOlvaShipments: vi.fn(),
  getOlvaHeadquarters: vi.fn(),
  getOlvaStandardSizes: vi.fn(),
  getOlvaArticleCategories: vi.fn(),
  getOlvaAgencyDepartments: vi.fn(),
  getOlvaAgencyProvinces: vi.fn(),
  getOlvaAgencyDistricts: vi.fn(),
  getOlvaAgencies: vi.fn(),
  getOlvaAgency: vi.fn(),
  getOlvaSenderProfiles: vi.fn(),
  calculateOlvaQuote: vi.fn(),
  getReceipt: vi.fn(),
  getOlvaPerson: vi.fn(),
  getCourierCard: vi.fn(),
}));

vi.mock("@/features/olva/olva-shipment/services/olva-shipment.service", () => ({
  getOlvaShipments: services.getOlvaShipments,
  getOlvaShipment: vi.fn(),
  regenerateOlvaShipmentPaymentLink: vi.fn(),
  bulkCreateOlvaShipments: services.bulkCreateOlvaShipments,
  getOlvaShipmentLabel: vi.fn(),
  retryOlvaShipment: vi.fn(),
  discardOlvaShipment: vi.fn(),
}));
vi.mock("@/features/olva/olva-catalog/services/olva-catalog.service", () => ({
  getOlvaHeadquarters: services.getOlvaHeadquarters,
  getOlvaStandardSizes: services.getOlvaStandardSizes,
  getOlvaArticleCategories: services.getOlvaArticleCategories,
  getOlvaUbigeos: vi.fn(),
}));
vi.mock("@/features/olva/olva-agency/services/olva-agency.service", () => ({
  getOlvaAgencyDepartments: services.getOlvaAgencyDepartments,
  getOlvaAgencyProvinces: services.getOlvaAgencyProvinces,
  getOlvaAgencyDistricts: services.getOlvaAgencyDistricts,
  getOlvaAgencies: services.getOlvaAgencies,
  getOlvaAgency: services.getOlvaAgency,
}));
vi.mock("@/features/olva/olva-sender-profile/services/olva-sender-profile.service", () => ({
  getOlvaSenderProfiles: services.getOlvaSenderProfiles,
}));
vi.mock("@/features/olva/olva-quote/services/olva-quote.service", () => ({
  calculateOlvaQuote: services.calculateOlvaQuote,
}));
vi.mock("@/features/olva/olva-person/services/olva-person.service", () => ({
  getOlvaPerson: services.getOlvaPerson,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "token", user: { id: "user-1" }, company: { id: "company-1", name: "X" } },
  }),
}));
vi.mock("@/lib/axiosAuth", () => ({ default: { get: services.getReceipt } }));
// FEAT-39 T6: the card of each guide's courier (only read when the guide has a courierId)
vi.mock("@/features/shipping/shippingService", () => ({ getCourierCard: services.getCourierCard }));
vi.mock("@/utils/printShippingGuide", () => ({ printShippingGuide: vi.fn() }));
vi.mock("@/utils/printOrderLabel", () => ({ printOrderLabelsBatch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
// FEAT-40 F5: the labels modal (its own tests live with it); here only where the body mounts it and when it closes
const labels = vi.hoisted(() => ({
  enabled: false,
  open: vi.fn(),
  close: vi.fn(),
  dialog: null as ReactNode,
}));
vi.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => labels,
}));

type BulkInput = { items: { itemKey: string }[] };

// The shared fixture has no payment on delivery, which is the only one the bulk modal uses
const headquarterWithDestination = () => {
  const headquarter = toOlvaHeadquarter(buildOlvaHeadquarterResponse());

  return {
    ...headquarter,
    paymentModalities: [
      ...headquarter.paymentModalities,
      {
        ...headquarter.paymentModalities[0],
        code: "DESTINATION" as const,
        title: "Pago en destino",
      },
    ],
  };
};

const EMPTY_PAGE = { items: [], page: 1, limit: 100, total: 0, totalPages: 1 };
const receipt = (id: string, overrides: Partial<OrderDetail> = {}) => ({
  ...buildOrderDetail({ orderNumber: `PED-${id}`, status: "EN_ENVIO", ...overrides }),
  id: undefined,
  orderId: id,
  // ms-ventas only sends the total inside `totals`
  grandTotal: undefined,
  totals: { grandTotal: 120.5, totalPaid: 0, pendingAmount: 120.5 },
});

let receipts: Record<string, ReturnType<typeof receipt>>;

function renderModal(guides = [buildGuide({ id: "guide-1", orderIds: Object.keys(receipts) })]) {
  const onClose = vi.fn();
  const onSuccess = vi.fn();

  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <SendGuidesToOlvaModal
        open
        guides={guides}
        companyId={COMPANY_ID}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    </QueryClientProvider>,
  );

  return { onClose, onSuccess, user: userEvent.setup({ delay: null }) };
}

type User = ReturnType<typeof userEvent.setup>;

async function chooseCommonCategory(user: User) {
  await user.click(await screen.findByRole("combobox", { name: "Categoría para todos" }));
  await user.click(await screen.findByRole("option", { name: "Ropa" }));
}

const submitButton = (count: number) =>
  screen.findByRole(
    "button",
    { name: `Registrar ${count} ${count === 1 ? "envío" : "envíos"} en Olva` },
    { timeout: 5000 },
  );

const manyReceipts = (count: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`o${i}`, receipt(`o${i}`)]));

describe("SendGuidesToOlvaModal", () => {
  beforeEach(() => {
    labels.enabled = false;
    labels.dialog = null;
    receipts = { "order-1": receipt("order-1"), "order-2": receipt("order-2") };
    services.getReceipt.mockImplementation(async (url: string) => ({
      data: receipts[url.split("/").at(-2) ?? ""],
    }));
    services.getOlvaShipments.mockResolvedValue(EMPTY_PAGE);
    services.getOlvaHeadquarters.mockResolvedValue([headquarterWithDestination()]);
    services.getOlvaStandardSizes.mockResolvedValue(
      buildOlvaStandardSizesResponse().map(toOlvaStandardSize),
    );
    services.getOlvaArticleCategories.mockResolvedValue([
      { id: 396, name: "Documentos", code: "DOC", groupCode: null },
      { id: 12, name: "Ropa", code: "ROP", groupCode: null },
    ]);
    services.getOlvaSenderProfiles.mockResolvedValue([buildSenderProfile()]);
    services.getOlvaAgencyDepartments.mockResolvedValue([{ name: "LIMA", agencyCount: 5 }]);
    services.getOlvaAgencyProvinces.mockResolvedValue([{ name: "LIMA", agencyCount: 5 }]);
    services.getOlvaAgencyDistricts.mockResolvedValue([{ name: "MIRAFLORES", agencyCount: 1 }]);
    services.getOlvaAgencies.mockResolvedValue([buildAgency()]);
    services.getOlvaAgency.mockResolvedValue(buildAgency());
    services.calculateOlvaQuote.mockResolvedValue({
      amount: 12.5,
      currency: "PEN",
      excessWeightKg: 0,
      deliveryType: "O",
    });
    services.bulkCreateOlvaShipments.mockImplementation(async ({ items }: BulkInput) =>
      buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "created" as const }))),
    );
  });

  it("names the labels button «Imprimir etiquetas» while the new labels modal is off", async () => {
    const { user } = renderModal([
      buildGuide({ id: "guide-1", orderIds: ["order-1"] }),
      buildGuide({ id: "guide-2", orderIds: ["order-2"] }),
    ]);

    await chooseCommonCategory(user);
    await user.click(await submitButton(2));

    expect(await screen.findByRole("button", { name: "Imprimir etiquetas" })).toBeEnabled();
  });

  it("suggests the only agency of the district and registers with one category for all", async () => {
    const { user, onSuccess } = renderModal([
      buildGuide({ id: "guide-1", orderIds: ["order-1"] }),
      buildGuide({ id: "guide-2", orderIds: ["order-2"] }),
    ]);

    expect(await screen.findAllByText("(sugerida)", {}, { timeout: 5000 })).toHaveLength(2);
    expect(screen.getAllByText("Falta la categoría")).toHaveLength(2);

    await chooseCommonCategory(user);
    await user.click(await submitButton(2));

    await waitFor(() => expect(services.bulkCreateOlvaShipments).toHaveBeenCalledTimes(1));
    expect(services.bulkCreateOlvaShipments.mock.calls[0][0].items).toEqual([
      expect.objectContaining({
        itemKey: "order-1",
        origin: { headquarterId: "12" },
        destination: expect.objectContaining({ agencyCode: "LIM01" }),
        package: expect.objectContaining({ weightKg: 1, articleId: 12, declaredValue: 120.5 }),
        whoPays: "DESTINATION",
        externalRef: { orderId: "order-1", guideId: "guide-1" },
      }),
      expect.objectContaining({
        whoPays: "DESTINATION",
        externalRef: { orderId: "order-2", guideId: "guide-2" },
      }),
    ]);
    expect(await screen.findAllByRole("button", { name: /Rótulo Olva/ })).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: /guía de salida/ })).not.toBeInTheDocument();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("leaves out what was already sent, delivered or given a courier guide", async () => {
    receipts = {
      "order-1": receipt("order-1"),
      "order-2": receipt("order-2", { status: "ENTREGADO" }),
      "order-3": receipt("order-3", { externalTrackingNumber: "3223015-26" }),
      "order-4": receipt("order-4"),
    };
    services.getOlvaShipments.mockResolvedValue({
      ...EMPTY_PAGE,
      items: [buildShipmentSummary("order-4")],
      total: 1,
    });

    renderModal();

    expect(await screen.findByText("Pedido PED-order-1")).toBeInTheDocument();
    expect(screen.queryByText("Pedido PED-order-2")).not.toBeInTheDocument();
    expect(screen.queryByText("Pedido PED-order-3")).not.toBeInTheDocument();
    expect(screen.queryByText("Pedido PED-order-4")).not.toBeInTheDocument();
    expect(screen.getByText(/No se incluyen.*PED-order-2, PED-order-3/)).toBeInTheDocument();
    expect(screen.getByText("1 pedido ya tiene envío en Olva")).toBeInTheDocument();
  });

  it("says so when nothing is left to register", async () => {
    receipts = { "order-1": receipt("order-1", { status: "DESPACHADO" }) };
    renderModal();

    expect(await screen.findByText(/No hay pedidos por registrar/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Registrar/ })).not.toBeInTheDocument();
  });

  it("registers only the complete orders and keeps the others out of the request", async () => {
    receipts["order-2"] = receipt("order-2", {
      customer: { ...buildOrderDetail().customer, district: "Otro distrito" },
    } as Partial<OrderDetail>);
    const { user } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(1));

    await waitFor(() => expect(services.bulkCreateOlvaShipments).toHaveBeenCalledTimes(1));
    expect(
      services.bulkCreateOlvaShipments.mock.calls[0][0].items.map(
        ({ itemKey }: { itemKey: string }) => itemKey,
      ),
    ).toEqual(["order-1"]);
    // The incomplete one is still there to be finished
    await user.click(await screen.findByRole("button", { name: "Seguir con los que faltan (1)" }));
    expect(await screen.findByText("Pedido PED-order-2")).toBeInTheDocument();
    expect(screen.queryByText("Pedido PED-order-1")).not.toBeInTheDocument();
    expect(screen.getByText("Falta la agencia")).toBeInTheDocument();
  });

  it("does not overwrite the weight of an order edited by hand", async () => {
    const { user } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Editar el pedido PED-order-1" }));
    const own = await screen.findByLabelText("Peso (kg)");
    await user.clear(own);
    // «2» is a step on the way to typing «2.5» in the common weight
    await user.type(own, "2");

    const common = screen.getByLabelText("Peso para todos (kg)");
    await user.clear(common);
    await user.type(common, "2.5");
    await user.tab();

    expect(screen.getByText(/^2 kg/)).toBeInTheDocument();
    expect(screen.getByText(/^2\.5 kg/)).toBeInTheDocument();
  });

  it("applies the common weight before sending even if the field was never left", async () => {
    const { user } = renderModal();

    await chooseCommonCategory(user);
    const common = screen.getByLabelText("Peso para todos (kg)");
    await user.clear(common);
    await user.type(common, "2.5");
    await user.click(await submitButton(2));

    await waitFor(() => expect(services.bulkCreateOlvaShipments).toHaveBeenCalledTimes(1));
    for (const item of services.bulkCreateOlvaShipments.mock.calls[0][0].items) {
      expect(item.package.weightKg).toBe(2.5);
    }
  });

  it("keeps the common category and weight when the rejected orders come back", async () => {
    services.bulkCreateOlvaShipments.mockImplementationOnce(async ({ items }: BulkInput) =>
      buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "failed" as const }))),
    );
    const { user } = renderModal();

    await chooseCommonCategory(user);
    const common = screen.getByLabelText("Peso para todos (kg)");
    await user.clear(common);
    await user.type(common, "3");
    await user.click(await submitButton(2));
    await user.click(await screen.findByRole("button", { name: "Seguir con los que faltan (2)" }));

    expect(await screen.findByLabelText("Peso para todos (kg)")).toHaveValue("3");
    expect(screen.getByRole("combobox", { name: "Categoría para todos" })).toHaveTextContent(
      "Ropa",
    );
    // Changing it now still reaches every row
    const again = screen.getByLabelText("Peso para todos (kg)");
    await user.clear(again);
    await user.type(again, "4{Enter}");
    expect(screen.getAllByText(/^4 kg/)).toHaveLength(2);
  });

  it("does not let the lot go from an origin that refuses payment on delivery", async () => {
    services.getOlvaHeadquarters.mockResolvedValue([buildHeadquarter()]);
    const { user } = renderModal();

    await chooseCommonCategory(user);

    expect(await screen.findByText(/no acepta que pague el destinatario/)).toBeInTheDocument();
    expect(await submitButton(2)).toBeDisabled();
  });

  it("sends in groups of five and cannot be closed meanwhile", async () => {
    receipts = manyReceipts(7);
    let release: (() => void) | undefined;

    services.bulkCreateOlvaShipments.mockImplementation(async ({ items }: BulkInput) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return buildBulkResult(
        items.map(({ itemKey }) => ({ key: itemKey, status: "created" as const })),
      );
    });
    const { user, onClose } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(7));
    await screen.findByText(/Registrando 0 de 7/);
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    release?.();
    await screen.findByText(/Registrando 5 de 7/);
    release?.();

    await screen.findAllByRole("button", { name: /Rótulo Olva/ });
    expect(services.bulkCreateOlvaShipments.mock.calls.map(([{ items }]) => items.length)).toEqual([
      5, 2,
    ]);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("shows what was registered when the lot is cut, and offers only the rest", async () => {
    receipts = manyReceipts(7);
    services.bulkCreateOlvaShipments.mockImplementationOnce(async ({ items }: BulkInput) =>
      buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "created" as const }))),
    );
    services.bulkCreateOlvaShipments.mockRejectedValueOnce(new Error("timeout"));
    const { user, onSuccess } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(7));

    expect(await screen.findByText(/El envío se cortó\. Quedaron 2 pedidos/)).toBeInTheDocument();
    expect(onSuccess).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Seguir con los que faltan (2)" }));
    expect(await screen.findByText("Pedido PED-o5")).toBeInTheDocument();
    expect(screen.queryByText("Pedido PED-o4")).not.toBeInTheDocument();
  });

  it("keeps the form when the first group gets no answer", async () => {
    services.bulkCreateOlvaShipments.mockRejectedValueOnce(new Error("timeout"));
    const { user } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(2));

    expect(await screen.findByText(/El envío se cortó/)).toBeInTheDocument();
    expect(await submitButton(2)).toBeEnabled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("never offers to resend an order Olva has not confirmed", async () => {
    services.bulkCreateOlvaShipments.mockImplementationOnce(async ({ items }: BulkInput) =>
      buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "unknown" as const }))),
    );
    const { user } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(2));

    expect((await screen.findAllByText(/No lo registres de nuevo/)).length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: /Seguir con los que faltan/ }),
    ).not.toBeInTheDocument();
  });

  it("points at the wrong field when an incomplete order is opened, until it is fixed", async () => {
    receipts["order-1"] = receipt("order-1", {
      customer: { ...buildOrderDetail().customer, dni: "123" },
    } as Partial<OrderDetail>);
    const { user } = renderModal();

    await chooseCommonCategory(user);
    expect(await screen.findByText("Revisa los datos del cliente")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Editar el pedido PED-order-1" }));

    const number = await screen.findByLabelText("Número");
    await waitFor(() => expect(number).toHaveAttribute("aria-invalid", "true"));

    await user.clear(number);
    await user.type(number, "12345678");
    await waitFor(() => expect(number).not.toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Revisa los datos del cliente")).not.toBeInTheDocument();
  });

  it("drops a field error solved from «Para todos»", async () => {
    const { user } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Editar el pedido PED-order-1" }));
    expect(await screen.findByText(/Elige la categoría del artículo/)).toBeInTheDocument();

    await chooseCommonCategory(user);
    await waitFor(() =>
      expect(screen.queryByText(/Elige la categoría del artículo/)).not.toBeInTheDocument(),
    );
  });

  it("has a single place to choose the category of the whole lot", async () => {
    const { user } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Editar el pedido PED-order-1" }));
    await user.click(await screen.findByRole("combobox", { name: /Categoría del artículo/ }));
    await user.click(await screen.findByRole("option", { name: "Ropa" }));

    expect(
      screen.queryByRole("button", { name: /Usar esta categoría en todos/ }),
    ).not.toBeInTheDocument();
  });

  it("keeps the results on screen even if the previous shipments could not be read", async () => {
    services.getOlvaShipments.mockRejectedValue(new Error("network"));
    const { user } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await submitButton(2));
    expect(await screen.findAllByRole("button", { name: /Rótulo Olva/ })).not.toHaveLength(0);

    // Sending refreshes the shipments: that lookup fails again behind the results
    await waitFor(() => expect(services.getOlvaShipments.mock.calls.length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getAllByRole("button", { name: /Rótulo Olva/ })).not.toHaveLength(0);
  });

  it("does not let a phone corrected by hand come back when another row is removed", async () => {
    services.getOlvaPerson.mockResolvedValue({ fullName: "Juan Olva", phone: "911111111" });
    const { user } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Editar el pedido PED-order-2" }));
    await user.click(screen.getByRole("button", { name: /Buscar/ }));
    const phone = await screen.findByLabelText("Teléfono");
    await waitFor(() => expect(phone).toHaveValue("911111111"));
    await user.clear(phone);
    await user.type(phone, "922222222");
    await user.click(screen.getByRole("button", { name: "Quitar el pedido PED-order-1" }));

    await waitFor(() => expect(screen.queryByText("Pedido PED-order-1")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Teléfono")).toHaveValue("922222222");
  });

  it("removes an order from the lot", async () => {
    const { user } = renderModal();

    await chooseCommonCategory(user);
    await user.click(await screen.findByRole("button", { name: "Quitar el pedido PED-order-1" }));

    expect(screen.queryByText("Pedido PED-order-1")).not.toBeInTheDocument();
    expect(await submitButton(1)).toBeEnabled();
  });

  it("lets the user try again when the orders could not be read", async () => {
    services.getReceipt.mockRejectedValueOnce(new Error("network"));
    const { user } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Pedido PED-order-1")).toBeInTheDocument();
  });

  it("does not trust a receipt of another company", async () => {
    receipts["order-2"] = receipt("order-2", { companyId: "other" } as Partial<OrderDetail>);
    renderModal();

    expect(await screen.findByText(/No se pudieron cargar los pedidos/)).toBeInTheDocument();
  });

  describe("FEAT-40 F5 · labels modal", () => {
    const TESTID = "labels-dialog";

    beforeEach(() => {
      labels.enabled = true;
      labels.dialog = <div data-testid={TESTID} />;
    });

    it("keeps the labels modal mounted from the form to the results and back to the retry form", async () => {
      services.bulkCreateOlvaShipments.mockImplementationOnce(async ({ items }: BulkInput) =>
        buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "failed" as const }))),
      );
      const { user } = renderModal();

      await chooseCommonCategory(user);
      const mounted = screen.getByTestId(TESTID);

      await user.click(await submitButton(2));
      await user.click(
        await screen.findByRole("button", { name: "Seguir con los que faltan (2)" }),
      );
      expect(await screen.findByLabelText("Peso para todos (kg)")).toBeInTheDocument();

      // The very same node: it was never unmounted by the view changing under it
      expect(screen.getByTestId(TESTID)).toBe(mounted);
    });

    it("names the labels button «Imprimir etiquetas de despacho» (decisión 1)", async () => {
      const { user } = renderModal();

      await chooseCommonCategory(user);
      await user.click(await submitButton(2));

      expect(
        await screen.findByRole("button", { name: "Imprimir etiquetas de despacho" }),
      ).toBeEnabled();
    });

    it("opens Dispatch with the courier of each order's guide as the hint (P6)", async () => {
      // A guide with a courier reads its card (not needed here)
      services.getCourierCard.mockRejectedValue(new Error("no card"));
      const { user } = renderModal([
        buildGuide({ id: "guide-1", orderIds: ["order-1"], courierId: "courier-olva" }),
        buildGuide({ id: "guide-2", orderIds: ["order-2"] }),
      ]);

      await chooseCommonCategory(user);
      await user.click(await submitButton(2));
      await user.click(await screen.findByRole("button", { name: /Imprimir etiquetas/ }));

      expect(labels.open).toHaveBeenCalledTimes(1);
      expect(labels.open.mock.calls[0][0]).toMatchObject({
        initialTab: "despacho",
        orders: [
          { id: "order-1", courierId: "courier-olva", courier: null },
          { id: "order-2", courierId: null, courier: null },
        ],
      });
    });

    it("closes it when the modal closes, and not before", async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const modal = (open: boolean) => (
        <QueryClientProvider client={queryClient}>
          <SendGuidesToOlvaModal
            open={open}
            guides={[buildGuide({ id: "guide-1", orderIds: Object.keys(receipts) })]}
            companyId={COMPANY_ID}
            onClose={vi.fn()}
          />
        </QueryClientProvider>
      );
      const { rerender } = render(modal(true));

      await screen.findByLabelText("Peso para todos (kg)", {}, { timeout: 5000 });
      expect(labels.close).not.toHaveBeenCalled();

      rerender(modal(false));

      expect(labels.close).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId(TESTID)).not.toBeInTheDocument();
    });
  });
});

describe("SendGuidesToOlvaModal with the Olva courier card (FEAT-39 T6)", () => {
  const FROM_CARD = "De la ficha de Olva";
  const COURIER_ID = "courier-olva";
  const olvaCard = (proDefaults: Record<string, unknown>) => ({
    profile: { integration: "OLVA", proDefaults },
  });
  const twoGuides = () => [
    buildGuide({ id: "guide-1", orderIds: ["order-1"], courierId: COURIER_ID }),
    buildGuide({ id: "guide-2", orderIds: ["order-2"], courierId: COURIER_ID }),
  ];
  const surco = () => ({
    ...headquarterWithDestination(),
    id: "13",
    headquarterName: "Olva Courier Surco",
  });

  beforeEach(() => {
    receipts = { "order-1": receipt("order-1"), "order-2": receipt("order-2") };
    services.getReceipt.mockImplementation(async (url: string) => ({
      data: receipts[url.split("/").at(-2) ?? ""],
    }));
    services.getOlvaShipments.mockResolvedValue(EMPTY_PAGE);
    services.getOlvaHeadquarters.mockResolvedValue([headquarterWithDestination()]);
    services.getOlvaStandardSizes.mockResolvedValue(
      buildOlvaStandardSizesResponse().map(toOlvaStandardSize),
    );
    services.getOlvaArticleCategories.mockResolvedValue([
      { id: 12, name: "Ropa", code: "ROP", groupCode: null },
    ]);
    services.getOlvaSenderProfiles.mockResolvedValue([buildSenderProfile()]);
    services.getOlvaAgencyDepartments.mockResolvedValue([{ name: "LIMA", agencyCount: 5 }]);
    services.getOlvaAgencyProvinces.mockResolvedValue([{ name: "LIMA", agencyCount: 5 }]);
    services.getOlvaAgencyDistricts.mockResolvedValue([{ name: "MIRAFLORES", agencyCount: 1 }]);
    services.getOlvaAgencies.mockResolvedValue([buildAgency()]);
    services.getOlvaAgency.mockResolvedValue(buildAgency());
    services.calculateOlvaQuote.mockResolvedValue({
      amount: 12.5,
      currency: "PEN",
      excessWeightKg: 0,
      deliveryType: "O",
    });
  });

  it("reads the card once per courier and preloads every row and «Peso para todos»", async () => {
    services.getCourierCard.mockResolvedValue(olvaCard({ weightKg: 1.5 }));
    renderModal(twoGuides());

    await waitFor(() => expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(2), {
      timeout: 5000,
    });
    expect(services.getCourierCard).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(FROM_CARD)).toHaveLength(2);
    await waitFor(() => expect(screen.getByLabelText("Peso para todos (kg)")).toHaveValue("1.5"));
  });

  it("«Peso para todos» still reaches the rows the card filled, and their pill goes", async () => {
    services.getCourierCard.mockResolvedValue(olvaCard({ weightKg: 1.5 }));
    const { user } = renderModal(twoGuides());

    await waitFor(() => expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(2), {
      timeout: 5000,
    });
    const common = screen.getByLabelText("Peso para todos (kg)");

    await waitFor(() => expect(common).toHaveValue("1.5"));
    await user.clear(common);
    await user.type(common, "3");
    await user.tab();

    expect(screen.getAllByText(/^3 kg/)).toHaveLength(2);
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
  });

  it("keeps the common weight the user set when the rejected orders come back", async () => {
    services.getCourierCard.mockResolvedValue(olvaCard({ weightKg: 1.5 }));
    services.bulkCreateOlvaShipments.mockImplementationOnce(async ({ items }: BulkInput) =>
      buildBulkResult(items.map(({ itemKey }) => ({ key: itemKey, status: "failed" as const }))),
    );
    const { user } = renderModal(twoGuides());
    const common = await screen.findByLabelText("Peso para todos (kg)", {}, { timeout: 5000 });

    await waitFor(() => expect(common).toHaveValue("1.5"));
    await chooseCommonCategory(user);
    await user.clear(common);
    await user.type(common, "3");
    await user.click(await submitButton(2));
    await user.click(await screen.findByRole("button", { name: "Seguir con los que faltan (2)" }));

    expect(await screen.findByLabelText("Peso para todos (kg)")).toHaveValue("3");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText("Peso para todos (kg)")).toHaveValue("3");
    expect(screen.getAllByText(/^3 kg/)).toHaveLength(2);
  });

  it("with rows the card did not fill, «Peso para todos» stays as it was", async () => {
    services.getCourierCard.mockResolvedValue(olvaCard({ weightKg: 1.5 }));
    const { user } = renderModal([
      buildGuide({ id: "guide-1", orderIds: ["order-1"], courierId: COURIER_ID }),
      buildGuide({ id: "guide-2", orderIds: ["order-2"] }),
    ]);

    await waitFor(() => expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(1), {
      timeout: 5000,
    });
    const common = screen.getByLabelText("Peso para todos (kg)");

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(common).toHaveValue("1");
    await user.clear(common);
    await user.type(common, "3");
    await user.tab();

    expect(screen.getAllByText(/^3 kg/)).toHaveLength(1);
    expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(1);
  });

  it("what was typed in «Peso para todos» before the card came is kept and reaches every row", async () => {
    let resolveCard: (card: unknown) => void = () => undefined;

    services.getCourierCard.mockReturnValue(
      new Promise((resolve) => {
        resolveCard = resolve;
      }),
    );
    const { user } = renderModal(twoGuides());
    const common = await screen.findByLabelText("Peso para todos (kg)", {}, { timeout: 5000 });

    await screen.findAllByText(/^1 kg/, {}, { timeout: 5000 });
    await user.clear(common);
    await user.type(common, "3");
    resolveCard(olvaCard({ weightKg: 1.5 }));
    await waitFor(() => expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(2));

    expect(common).toHaveValue("3");
    // Nobody leaves the field in the same instant the card arrives
    await new Promise((resolve) => setTimeout(resolve, 50));
    await user.tab();
    expect(screen.getAllByText(/^3 kg/)).toHaveLength(2);
  });

  it("leaving «Peso para todos» without typing before the card comes does not stop it from following the card", async () => {
    let resolveCard: (card: unknown) => void = () => undefined;

    services.getCourierCard.mockReturnValue(
      new Promise((resolve) => {
        resolveCard = resolve;
      }),
    );
    const { user } = renderModal(twoGuides());
    const common = await screen.findByLabelText("Peso para todos (kg)", {}, { timeout: 5000 });

    await screen.findAllByText(/^1 kg/, {}, { timeout: 5000 });
    await user.click(common);
    await user.tab();
    resolveCard(olvaCard({ weightKg: 1.5 }));
    await waitFor(() => expect(screen.getAllByText(/^1\.5 kg/)).toHaveLength(2));
    await waitFor(() => expect(common).toHaveValue("1.5"));

    await user.clear(common);
    await user.type(common, "3");
    await user.tab();
    expect(screen.getAllByText(/^3 kg/)).toHaveLength(2);
  });

  it("chooses the card's origin when there are several headquarters", async () => {
    services.getOlvaHeadquarters.mockResolvedValue([headquarterWithDestination(), surco()]);
    services.getCourierCard.mockResolvedValue(olvaCard({ originHeadquarterId: "13" }));
    renderModal(twoGuides());

    await waitFor(
      () =>
        expect(screen.getByRole("combobox", { name: "Sede de origen" })).toHaveTextContent(
          "Olva Courier Surco",
        ),
      { timeout: 5000 },
    );
    expect(screen.getAllByText(FROM_CARD)).toHaveLength(1);
  });

  it("works as before when the card cannot be read", async () => {
    services.getCourierCard.mockRejectedValue(new Error("ms-courier is down"));
    renderModal(twoGuides());

    await waitFor(() => expect(services.getCourierCard).toHaveBeenCalled());
    expect(await screen.findAllByText(/^1 kg/, {}, { timeout: 5000 })).toHaveLength(2);
    expect(screen.getByLabelText("Peso para todos (kg)")).toHaveValue("1");
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
  });

  it("does not read a card when the guides carry no courier (as the list sends them today)", async () => {
    renderModal([buildGuide({ id: "guide-1", orderIds: ["order-1", "order-2"] })]);

    expect(await screen.findAllByText(/^1 kg/, {}, { timeout: 5000 })).toHaveLength(2);
    expect(services.getCourierCard).not.toHaveBeenCalled();
  });
});
