/**
 * Tests: eximir y suspender empresas desde el superadmin (FEAT-37 tanda 2). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { buildClientRows } from "@/lib/superadmin/model";
import type { AccessOverride, AdminClients } from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";
import { eximir, levantarSuspension, quitarExencion, suspender } from "@/services/superadminActions";
import { ExencionDialog } from "../_components/acciones/ExencionDialog";
import { SuspensionDialog } from "../_components/acciones/SuspensionDialog";
import { ClienteFicha } from "../_components/ClienteFicha";

jest.mock("@/services/superadminActions", () => ({
  eximir: jest.fn(),
  quitarExencion: jest.fn(),
  suspender: jest.fn(),
  levantarSuspension: jest.fn(),
}));
jest.mock("@/hooks/useSuperadminData", () => {
  const vacio = () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
  return { useClientPayments: vacio, useAdminActions: vacio, useUsersSummary: vacio };
});
const mockConexiones = jest.fn();
jest.mock("@/hooks/usePartnerConnections", () => ({
  useAdminPartnerConnections: (companyId: string | null) => {
    mockConexiones(companyId);
    return { data: [], isError: false, refetch: jest.fn() };
  },
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
const RUC = "Al vencer, el control de RUC (cada hora) apaga los RUC por encima del cupo pagado";

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}` });
});

beforeEach(() => {
  mockConexiones.mockReset();
  for (const fn of [eximir, quitarExencion, suspender, levantarSuspension]) (fn as jest.Mock).mockReset().mockResolvedValue([]);
});

const conQuery = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const override = (kind: AccessOverride["kind"], over: Partial<AccessOverride> = {}): AccessOverride => ({
  companyId: "c1",
  kind,
  until: null,
  reason: "Acuerdo comercial",
  createdBy: null,
  createdAt: "2026-12-01T15:00:00Z",
  ...over,
});

const fuente = (over: Partial<AdminClients> = {}): AdminClients => ({
  generatedAt: "",
  today: "2026-12-10",
  accessDeadline: null,
  pilotCompanyIds: [],
  exemptCompanyIds: [],
  suspendedCompanyIds: [],
  accessOverrides: [],
  accessWithoutSubscription: null,
  clients: [],
  ...over,
});

const ficha = (clients: AdminClients, companies: Company[] = [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }]) => {
  const rows = buildClientRows({ companies, clients, users: [], usage: null, now: NOW });
  conQuery(<ClienteFicha row={rows[0]} clients={clients} now={NOW} onOpenChange={jest.fn()} />);
  return screen.getByRole("dialog");
};

it("suspender avisa que Flow sigue cobrando", async () => {
  const onClose = jest.fn();
  conQuery(<SuspensionDialog companyId="c1" suspendida={false} onClose={onClose} />);
  expect(screen.getByText("El dueño y su equipo dejan de entrar; Flow sigue cobrando")).toBeInTheDocument();
  const boton = screen.getByRole("button", { name: "Suspender" });
  expect(boton).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Pedido del dueño" } });
  fireEvent.click(boton);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(suspender).toHaveBeenCalledWith("c1", { requestId: expect.any(String), reason: "Pedido del dueño" });
});

it("levantar la suspensión pide motivo", async () => {
  const onClose = jest.fn();
  conQuery(<SuspensionDialog companyId="c1" suspendida onClose={onClose} />);
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Ya habló con Powip" } });
  fireEvent.click(screen.getByRole("button", { name: "Levantar suspensión" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(levantarSuspension).toHaveBeenCalledWith("c1", { requestId: expect.any(String), reason: "Ya habló con Powip" });
});

it("eximir con fecha avisa el control de RUC", async () => {
  const onClose = jest.fn();
  conQuery(<ExencionDialog companyId="c1" vigente={null} onClose={onClose} now={NOW} />);
  expect(screen.getByRole("heading", { name: "Eximir" })).toBeInTheDocument();
  expect(screen.getByText("Entra aunque no pague. Cuenta como exenta en su plan, add-ons de cortesía y RUC sin tope")).toBeInTheDocument();
  expect(screen.queryByText(RUC)).not.toBeInTheDocument();

  fireEvent.click(screen.getByLabelText("Hasta"));
  fireEvent.change(screen.getByLabelText("Último día"), { target: { value: "2027-01-31" } });
  expect(screen.getByText(RUC)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Socio" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(eximir).toHaveBeenCalledWith("c1", { requestId: expect.any(String), until: "2027-01-31", reason: "Socio" });
});

it("con exención vigente ofrece quitar y cambiar, y muestra motivo y fechas", async () => {
  const exencion = override("EXEMPT", { until: "2027-01-31" });
  const dialogo = ficha(fuente({ exemptCompanyIds: ["c1"], accessOverrides: [exencion] }));
  expect(within(dialogo).getByText(/Exenta desde el 01-12-2026 hasta el 31-01-2027/)).toBeInTheDocument();
  expect(within(dialogo).getByText(/Acuerdo comercial/)).toBeInTheDocument();
  expect(within(dialogo).queryByRole("button", { name: "Eximir" })).not.toBeInTheDocument();
  expect(within(dialogo).getByRole("button", { name: "Quitar exención" })).toBeInTheDocument();
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cambiar exención" }));
  expect(await screen.findByRole("heading", { name: "Cambiar exención" })).toBeInTheDocument();
});

it("suspendida ofrece levantar la suspensión", () => {
  const dialogo = ficha(fuente({ suspendedCompanyIds: ["c1"], accessOverrides: [override("SUSPEND")] }));
  expect(within(dialogo).getByText(/Suspendida desde el 01-12-2026/)).toBeInTheDocument();
  expect(within(dialogo).getByRole("button", { name: "Levantar suspensión" })).toBeInTheDocument();
  expect(within(dialogo).queryByRole("button", { name: "Suspender" })).not.toBeInTheDocument();
});

it("exenta por configuración no ofrece quitarla, pero sí eximirla en el panel para pasarla antes de sacarla de ahí", async () => {
  const dialogo = ficha(fuente({ exemptCompanyIds: ["c1"] }));
  expect(within(dialogo).getByText(/Exenta por la configuración del servicio/)).toBeInTheDocument();
  expect(within(dialogo).queryByRole("button", { name: "Quitar exención" })).not.toBeInTheDocument();
  expect(within(dialogo).getByRole("button", { name: "Suspender" })).toBeInTheDocument();
  fireEvent.click(within(dialogo).getByRole("button", { name: "Eximir en el panel" }));
  expect(await screen.findByRole("heading", { name: "Eximir" })).toBeInTheDocument();
  expect(
    screen.getByText("Ya está exenta por la configuración del servicio. Esta exención sigue cuando se la saque de ahí."),
  ).toBeInTheDocument();
});

it("sin empresa no hay botones de empresa", () => {
  const clients = fuente({
    clients: [
      {
        userId: "u9", state: "PAYING", chargeInProgress: false, access: "OK", plan: "Basic", gateway: "FLOW",
        startDate: "2026-11-25", endDate: "2026-12-24", autoRenewal: true, mrr: 99, nextChargeDate: "2026-12-25",
        nextAmount: 99, pendingPlan: null, scheduled: null, addOns: [], extraRucs: [], firstPaymentAt: null,
        lastPaymentAt: null, lastPaymentAmount: null, paymentsCount: 1, totalPaid: 99, lastFailedAt: null,
        checkoutAttempts: 0, subscriptionId: null, flowCharging: null,
      },
    ],
  });
  const dialogo = ficha(clients, []);
  for (const nombre of ["Eximir", "Suspender", "Quitar exención", "Levantar suspensión"]) {
    expect(within(dialogo).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
  }
});

it("la ficha de una empresa muestra las integraciones con partners después de las tiendas, con su empresa y sus tiendas", () => {
  const dialogo = ficha(fuente(), [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [{ id: "s1", name: "Tienda Norte" }] }]);
  const tiendas = within(dialogo).getByRole("heading", { name: "Tiendas y canales" });
  const partners = within(dialogo).getByRole("heading", { name: "Integraciones con partners" });
  expect(tiendas.compareDocumentPosition(partners) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(mockConexiones).toHaveBeenCalledWith("c1");
  // Con una sola tienda, el diálogo de «Conectar Wizybot» ya la trae elegida.
  fireEvent.click(within(dialogo).getByRole("button", { name: "Conectar Wizybot" }));
  expect(screen.getByLabelText("Tienda")).toHaveValue("s1");
});

it("sin empresa la ficha no muestra integraciones con partners ni las pide", () => {
  const clients = fuente({
    clients: [
      {
        userId: "u9", state: "PAYING", chargeInProgress: false, access: "OK", plan: "Basic", gateway: "FLOW",
        startDate: "2026-11-25", endDate: "2026-12-24", autoRenewal: true, mrr: 99, nextChargeDate: "2026-12-25",
        nextAmount: 99, pendingPlan: null, scheduled: null, addOns: [], extraRucs: [], firstPaymentAt: null,
        lastPaymentAt: null, lastPaymentAmount: null, paymentsCount: 1, totalPaid: 99, lastFailedAt: null,
        checkoutAttempts: 0, subscriptionId: null, flowCharging: null,
      },
    ],
  });
  const dialogo = ficha(clients, []);
  expect(within(dialogo).queryByRole("heading", { name: "Integraciones con partners" })).not.toBeInTheDocument();
  expect(mockConexiones).not.toHaveBeenCalled();
});
