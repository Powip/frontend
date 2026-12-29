/**
 * Tests: eximir y suspender empresas desde el superadmin (FEAT-37 tanda 2). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AccessOverride, AdminClients, InsightsRow } from "@/lib/superadmin/types";
import { eximir, levantarSuspension, quitarExencion, suspender } from "@/services/superadminActions";
import { ExencionDialog } from "../_components/acciones/ExencionDialog";
import { SuspensionDialog } from "../_components/acciones/SuspensionDialog";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { clienteAdmin, fila, filaDeEmpresa } from "./fixtures/insights";

jest.mock("@/services/superadminActions", () => ({
  eximir: jest.fn(),
  quitarExencion: jest.fn(),
  suspender: jest.fn(),
  levantarSuspension: jest.fn(),
}));
jest.mock("@/hooks/useSuperadminData", () => {
  const vacio = () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
  const sinDatos = () => ({ data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() });
  return {
    useClientPayments: vacio,
    useAdminActions: vacio,
    useUsersSummary: vacio,
    useOffers: sinDatos,
    // T5-4: «Operación (30 días)» tiene sus pruebas en OperacionFicha.test.tsx; acá se queda cargando.
    useCompanyProfile: sinDatos,
    useComprobantesEmpresa: sinDatos,
    // T5-3: el bloque «Activación» tiene sus pruebas en ActivacionFicha.test.tsx; acá se queda cargando.
    useActivacionDe: sinDatos,
    // T5-5: «Facturación» y «Avisos de cobro» se prueban en FacturacionFicha.test.tsx; acá se quedan cargando.
    useFacturasCliente: sinDatos,
    useAvisosCliente: sinDatos,
    useCobrosFlow: sinDatos,
  };
});
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
const RUC = "Al vencer, el control de RUC (cada hora) apaga los RUC por encima del cupo pagado";

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}` });
});

beforeEach(() => {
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
  acquisitionChannels: [],
  ...over,
});

/** La exención, la suspensión y sus registros llegan ya resueltos en la fila de `admin/insights`. */
const ficha = (cambio: Partial<InsightsRow> = {}, row: InsightsRow = filaDeEmpresa({ id: "c1", name: "Empresa c1", userId: "u1" }, null, cambio)) => {
  conQuery(<PerfilEmpresa row={row} clients={fuente()} now={NOW} empresasDelDueño={[]} />);
  return screen.getByRole("region", { name: "Perfil 360" });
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
  const dialogo = ficha({ exempt: true, overrides: [exencion] });
  expect(within(dialogo).getByText(/Exenta desde el 01-12-2026 hasta el 31-01-2027/)).toBeInTheDocument();
  expect(within(dialogo).getByText(/Acuerdo comercial/)).toBeInTheDocument();
  expect(within(dialogo).queryByRole("button", { name: "Eximir" })).not.toBeInTheDocument();
  expect(within(dialogo).getByRole("button", { name: "Quitar exención" })).toBeInTheDocument();
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cambiar exención" }));
  expect(await screen.findByRole("heading", { name: "Cambiar exención" })).toBeInTheDocument();
});

it("suspendida ofrece levantar la suspensión", () => {
  const dialogo = ficha({ suspended: true, overrides: [override("SUSPEND")] });
  expect(within(dialogo).getByText(/Suspendida desde el 01-12-2026/)).toBeInTheDocument();
  expect(within(dialogo).getByRole("button", { name: "Levantar suspensión" })).toBeInTheDocument();
  expect(within(dialogo).queryByRole("button", { name: "Suspender" })).not.toBeInTheDocument();
});

it("exenta por configuración no ofrece quitarla, pero sí eximirla en el panel para pasarla antes de sacarla de ahí", async () => {
  const dialogo = ficha({ exempt: true });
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
  const dialogo = ficha({}, fila("user:u9", { owner: null, client: clienteAdmin("u9", { subscriptionId: null }) }));
  for (const nombre of ["Eximir", "Suspender", "Quitar exención", "Levantar suspensión"]) {
    expect(within(dialogo).queryByRole("button", { name: nombre })).not.toBeInTheDocument();
  }
});
