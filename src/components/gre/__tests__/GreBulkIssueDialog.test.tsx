/**
 * Tests: guías de remisión masivas desde «Detalles de Guía».
 *
 * 1. Caso mixto: un pedido listo, uno que ya tiene guía y uno sin datos. El resumen dice cuántas se
 *    emitirán y cuáles se omiten y por qué; se confirma y solo se emite el listo, con resultado en la fila.
 * 2. Doble clic en «Sí, emitir»: un solo lote.
 * 3. 201 PENDING no se muestra como emitida.
 * 4. GRE_SERIE_FRENADA detiene el lote: los pedidos que no empezaron quedan «No se emitió».
 * 5. Si entre la revisión y la emisión el pedido recibió una guía, no se emite (idempotente).
 * 6. Un fallo de red se puede reintentar y solo se reintenta ese pedido.
 * 7. Sin conexión con SUNAT: no se puede emitir y cada fila dice por qué.
 * SUNAT nunca se llama: la API de ms-sunat está mockeada.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  getGreSettingsApi,
  getOrderForGreApi,
  issueDespatchAdviceApi,
  listDespatchAdvicesApi,
  refreshDespatchAdviceStatusApi,
  resolveUbigeoApi,
} from "@/features/sunat/despatch-advice/api/despatch-advice.api";
import type { DespatchAdvice, GreSettings } from "@/features/sunat/despatch-advice/types/despatch-advice.types";
import { getWarehouseDetails } from "@/services/warehouseOpsService";
import GreBulkIssueDialog, { type GreBulkOrderRef, GreBulkIssueButton } from "../GreBulkIssueDialog";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", company: { id: "c-1" }, user: { id: "u-1" } } }),
}));
jest.mock("@/lib/peruDate", () => ({ todayInPeru: () => "2026-12-02" }));
jest.mock("@/services/warehouseOpsService", () => ({ getWarehouseDetails: jest.fn() }));
jest.mock("@/features/sunat/despatch-advice/api/despatch-advice.api", () => ({
  getGreSettingsApi: jest.fn(),
  getOrderForGreApi: jest.fn(),
  issueDespatchAdviceApi: jest.fn(),
  listDespatchAdvicesApi: jest.fn(),
  refreshDespatchAdviceStatusApi: jest.fn(),
  resolveUbigeoApi: jest.fn(),
}));

const SETTINGS: GreSettings = {
  sunatConnection: "OTHER",
  enabledForCompany: true,
  profiles: [
    {
      sunatProfileId: "p-1",
      ruc: "20111111111",
      razonSocial: "ACME S.A.C.",
      isDefault: true,
      isActive: true,
      configured: true,
      clientId: "cid",
      series: "T001",
      nextCorrelative: 5,
      updatedAt: null,
    },
  ],
};

const order = (id: string, orderNumber: string, customer: Record<string, unknown> = {}) => ({
  id,
  orderNumber,
  status: "PREPARADO",
  inventoryId: "w-1",
  customer: {
    fullName: `Cliente ${orderNumber}`,
    documentType: "DNI",
    documentNumber: "45678912",
    city: "Lima",
    province: "Lima",
    district: "Miraflores",
    address: "Av. Larco 123",
    ...customer,
  },
  items: [{ sku: "POLO-M", productName: "Polo", quantity: 2 }],
});

const ORDERS: Record<string, ReturnType<typeof order>> = {
  "o-1": order("o-1", "ORD-1"),
  "o-2": order("o-2", "ORD-2"),
  "o-3": order("o-3", "ORD-3", { documentNumber: "", address: "" }),
  "o-4": order("o-4", "ORD-4"),
};

const refs = (...ids: string[]): GreBulkOrderRef[] =>
  ids.map((id) => ({ id, orderNumber: ORDERS[id].orderNumber, status: "PREPARADO", customerName: ORDERS[id].customer.fullName as string }));

let nextCorrelative = 5;
function advice(overrides: Partial<DespatchAdvice> = {}): DespatchAdvice {
  const correlative = String(nextCorrelative++).padStart(8, "0");
  return {
    id: `gre-${correlative}`,
    sunatProfileId: "p-1",
    rucIssuer: "20111111111",
    documentType: "09",
    series: "T001",
    correlative,
    number: `T001-${correlative}`,
    issueDate: "2026-12-02",
    issueTime: "10:00:00",
    transferReason: "01",
    transportMode: "01",
    externalReference: "ORD-1",
    status: "SENT",
    ticket: "tk",
    ticketReceivedAt: null,
    sunatCode: null,
    sunatDescription: null,
    observations: [],
    qrUrl: null,
    hasSignedXml: true,
    hasCdr: false,
    sendAttempts: 1,
    lastError: null,
    payload: {} as DespatchAdvice["payload"],
    createdAt: "2026-12-02T15:00:00Z",
    updatedAt: "2026-12-02T15:00:00Z",
    ...overrides,
  };
}

const page = (items: DespatchAdvice[] = []) => ({ items, total: items.length, page: 1, pageSize: 10 });

function setup(orders: GreBulkOrderRef[]) {
  const onClose = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GreBulkIssueDialog orders={orders} guideNumber="G-100" onClose={onClose} pollMs={0} />
    </QueryClientProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

const row = (orderNumber: string) => screen.getByTestId(`gre-bulk-row-${orderNumber}`);

async function fillCommon(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("RUC del transportista"), "20100070970");
  await user.type(screen.getByLabelText("Razón social del transportista"), "Transportes Demo S.A.C.");
  await user.type(screen.getByLabelText("Peso bruto por pedido (kg)"), "1.5");
}

async function reviewReady() {
  await screen.findByTestId("gre-bulk-summary");
}

beforeEach(() => {
  jest.clearAllMocks();
  nextCorrelative = 5;
  jest.mocked(getGreSettingsApi).mockResolvedValue(SETTINGS);
  jest.mocked(getOrderForGreApi).mockImplementation(async (id: string) => ORDERS[id]);
  jest.mocked(listDespatchAdvicesApi).mockResolvedValue(page());
  jest.mocked(getWarehouseDetails).mockResolvedValue({
    id: "w-1",
    name: "Central",
    type: "PROPIO",
    isMain: true,
    active: true,
    code: null,
    ubigeo: "150101",
    address: "Jr. Puno 890",
    contactName: null,
    contactPhone: null,
    sunatEstablishmentCode: "0001",
  });
  jest.mocked(resolveUbigeoApi).mockResolvedValue({ resolved: true, ubigeo: "150122", department: "LIMA", province: "LIMA", district: "MIRAFLORES" });
  jest.mocked(issueDespatchAdviceApi).mockImplementation(async (request) => advice({ externalReference: request.externalReference ?? null }));
  jest.mocked(refreshDespatchAdviceStatusApi).mockImplementation(async (id: string) => advice({ id, status: "ACCEPTED", number: "T001-00000005" }));
});

it("caso mixto: resume, omite con motivo, confirma y emite solo el pedido listo", async () => {
  jest.mocked(listDespatchAdvicesApi).mockImplementation(async (query) =>
    page(query.externalReference === "ORD-2" ? [advice({ number: "T001-00000002", status: "ACCEPTED", externalReference: "ORD-2" })] : []),
  );
  const { user } = setup(refs("o-1", "o-2", "o-3"));
  await reviewReady();
  await fillCommon(user);

  expect(screen.getByTestId("gre-bulk-summary")).toHaveTextContent("Se emitirá 1 guía de remisión. Se omiten 2");
  expect(within(row("ORD-1")).getByText("Se emitirá")).toBeInTheDocument();
  expect(row("ORD-2")).toHaveTextContent("Ya tiene la guía T001-00000002 (aceptada).");
  expect(row("ORD-3")).toHaveTextContent("Faltan datos:");

  await user.click(screen.getByTestId("gre-bulk-emit"));
  expect(screen.getByRole("alertdialog", { name: "Confirmar emisión" })).toHaveTextContent("Vas a emitir 1 guía de remisión con ACME S.A.C. · RUC 20111111111, serie T001");
  expect(issueDespatchAdviceApi).not.toHaveBeenCalled();
  await user.click(screen.getByTestId("gre-bulk-confirm"));

  await waitFor(() => expect(row("ORD-1")).toHaveTextContent("Emitida T001-00000005"));
  expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(1);
  const request = jest.mocked(issueDespatchAdviceApi).mock.calls[0][0];
  expect(request).toMatchObject({
    sunatProfileId: "p-1",
    transferReason: "01",
    externalReference: "ORD-1",
    grossWeightKg: 1.5,
    carrier: { ruc: "20100070970" },
  });
  expect(row("ORD-2")).toHaveTextContent("Omitida");
  expect(row("ORD-3")).toHaveTextContent("Omitida");
  await waitFor(() => expect(row("ORD-1")).toHaveTextContent("Aceptada"));
  expect(screen.getByTestId("gre-bulk-progress")).toHaveTextContent("1 emitida · 2 omitidas");
});

it("un doble clic en «Sí, emitir» corre un solo lote", async () => {
  const { user } = setup(refs("o-1"));
  await reviewReady();
  await fillCommon(user);
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.dblClick(screen.getByTestId("gre-bulk-confirm"));
  await waitFor(() => expect(row("ORD-1")).toHaveTextContent("Emitida"));
  expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(1);
});

it("201 PENDING no se muestra como emitida", async () => {
  jest.mocked(issueDespatchAdviceApi).mockResolvedValue(advice({ status: "PENDING", ticket: null, lastError: "SUNAT timeout" }));
  const { user } = setup(refs("o-1"));
  await reviewReady();
  await fillCommon(user);
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.click(screen.getByTestId("gre-bulk-confirm"));
  await waitFor(() => expect(row("ORD-1")).toHaveTextContent("T001-00000005 pendiente de envío"));
  expect(row("ORD-1")).not.toHaveTextContent("Emitida");
  expect(screen.getByTestId("gre-bulk-progress")).toHaveTextContent("0 emitidas · 1 pendiente de envío");
});

it("GRE_SERIE_FRENADA detiene el lote y deja los pedidos sin empezar como «No se emitió»", async () => {
  jest
    .mocked(issueDespatchAdviceApi)
    .mockRejectedValue(
      Object.assign(new Error("409"), { response: { status: 409, data: { code: "GRE_SERIE_FRENADA", message: "La serie T001 está frenada." } } }),
    );
  const { user } = setup(refs("o-1", "o-2", "o-4"));
  await reviewReady();
  await fillCommon(user);
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.click(screen.getByTestId("gre-bulk-confirm"));
  await screen.findByText(/Se detuvo el lote/);
  // Con 2 a la vez, el tercero nunca empezó.
  expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(2);
  expect(row("ORD-4")).toHaveTextContent("No se emitió");
});

it("no emite un pedido que recibió su guía después de la revisión", async () => {
  const { user } = setup(refs("o-1"));
  await reviewReady();
  await fillCommon(user);
  jest.mocked(listDespatchAdvicesApi).mockResolvedValue(page([advice({ number: "T001-00000009", status: "SENT" })]));
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.click(screen.getByTestId("gre-bulk-confirm"));
  await waitFor(() => expect(row("ORD-1")).toHaveTextContent("Ya tiene la guía T001-00000009"));
  expect(issueDespatchAdviceApi).not.toHaveBeenCalled();
});

it("si no se puede comprobar la guía existente, no emite y se puede reintentar", async () => {
  const { user } = setup(refs("o-1", "o-4"));
  await reviewReady();
  await fillCommon(user);
  jest.mocked(listDespatchAdvicesApi).mockImplementation(async (query) => {
    if (query.externalReference === "ORD-4") throw new Error("Network Error");
    return page();
  });
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.click(screen.getByTestId("gre-bulk-confirm"));
  await waitFor(() => expect(row("ORD-4")).toHaveTextContent("No se emitió"));
  expect(row("ORD-4")).toHaveTextContent("no se emitió para no duplicarla");
  expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(1);

  jest.mocked(listDespatchAdvicesApi).mockResolvedValue(page());
  await user.click(await screen.findByTestId("gre-bulk-retry"));
  await waitFor(() => expect(row("ORD-4")).toHaveTextContent("Emitida"));
  expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(2);
  expect(jest.mocked(issueDespatchAdviceApi).mock.calls[1][0].externalReference).toBe("ORD-4");
});

it("un error de red al emitir se puede reintentar sin tocar los ya emitidos", async () => {
  jest
    .mocked(issueDespatchAdviceApi)
    .mockImplementationOnce(async () => advice({ externalReference: "ORD-1" }))
    .mockRejectedValueOnce(new Error("Network Error"));
  const { user } = setup(refs("o-1", "o-4"));
  await reviewReady();
  await fillCommon(user);
  await user.click(screen.getByTestId("gre-bulk-emit"));
  await user.click(screen.getByTestId("gre-bulk-confirm"));
  const retry = await screen.findByTestId("gre-bulk-retry");
  expect(retry).toHaveTextContent("Reintentar las que fallaron (1)");
  await user.click(retry);
  await waitFor(() => expect(issueDespatchAdviceApi).toHaveBeenCalledTimes(3));
  expect(jest.mocked(issueDespatchAdviceApi).mock.calls[2][0].externalReference).toBe("ORD-4");
});

it("sin conexión con SUNAT no se puede emitir y cada fila dice por qué", async () => {
  jest.mocked(getGreSettingsApi).mockResolvedValue({ ...SETTINGS, sunatConnection: "NOT_CONFIGURED" });
  const { user } = setup(refs("o-1"));
  await reviewReady();
  await fillCommon(user);
  expect(screen.getByTestId("gre-bulk-emit")).toBeDisabled();
  expect(row("ORD-1")).toHaveTextContent("Powip todavía no envía guías de remisión a SUNAT");
});

it("el botón muestra cuántos pedidos hay seleccionados y no consulta nada hasta abrirse", async () => {
  const client = new QueryClient();
  const { rerender } = render(
    <QueryClientProvider client={client}>
      <GreBulkIssueButton orders={[]} />
    </QueryClientProvider>,
  );
  expect(screen.getByTestId("gre-bulk-open")).toBeDisabled();
  rerender(
    <QueryClientProvider client={client}>
      <GreBulkIssueButton orders={refs("o-1", "o-2")} />
    </QueryClientProvider>,
  );
  expect(screen.getByTestId("gre-bulk-open")).toHaveTextContent("GR masivos (2)");
  expect(getGreSettingsApi).not.toHaveBeenCalled();
  await userEvent.setup().click(screen.getByTestId("gre-bulk-open"));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Guías de remisión masivas");
});
