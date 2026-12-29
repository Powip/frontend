/**
 * Tests: «Reenviar link» de la ficha del cliente (FEAT-37 E2, F5). Manda de nuevo al dueño el link de 72 horas para
 * crear su contraseña. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { AdminAction, AdminClients, UserSummary } from "@/lib/superadmin/types";
import { invitar } from "@/services/superadminAlta";
import { ReenviarLinkDialog } from "../_components/acciones/ReenviarLinkDialog";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { filaDeEmpresa } from "./fixtures/insights";

jest.mock("@/services/superadminAlta", () => ({ invitar: jest.fn(), crearEmpresaAlta: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
// El historial que devuelve la ficha (el de ms-auth y el de suscripciones, ya juntos).
let mockAcciones: AdminAction[] = [];
let mockAccionesCaido = false;
jest.mock("@/hooks/useSuperadminData", () => {
  const vacio = () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn(), aviso: null });
  const historial = () => ({
    data: mockAccionesCaido ? undefined : mockAcciones,
    isPending: mockAccionesCaido,
    isError: mockAccionesCaido,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
    aviso: null,
  });
  const sinDatos = () => ({ data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() });
  return {
    useClientPayments: vacio,
    useAdminActions: historial,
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

const mockInvitar = invitar as jest.Mock;
const NOW = new Date("2026-12-10T15:00:00Z");
const LINK_OK = { sentTo: "ana@ejemplo.test", expiresAt: "2026-12-13T15:00:00Z" };

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

const accion = (action: string, targetUserId: string): AdminAction => ({
  id: `${action}-${targetUserId}`,
  createdAt: "2026-12-09T15:00:00Z",
  actorUserId: "admin-1",
  action,
  targetUserId,
  companyId: null,
  subscriptionId: null,
  reason: null,
  detail: null,
  source: "usuarios",
});

beforeEach(() => {
  mockAcciones = [];
  mockAccionesCaido = false;
  mockInvitar.mockReset().mockResolvedValue(LINK_OK);
  (toast.success as jest.Mock).mockClear();
});

const conQuery = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const confirmar = () => screen.getByRole("button", { name: "Reenviar" });

it("pide confirmación, dice a qué correo va y manda el link con un requestId", async () => {
  const onClose = jest.fn();
  conQuery(<ReenviarLinkDialog userId="u-1" correo="ana@ejemplo.test" onClose={onClose} />);
  expect(screen.getByRole("heading", { name: "Reenviar link" })).toBeInTheDocument();
  expect(screen.getByText("Se manda a ana@ejemplo.test.")).toBeInTheDocument();
  expect(mockInvitar).not.toHaveBeenCalled();

  fireEvent.click(confirmar());
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mockInvitar).toHaveBeenCalledWith("u-1", { requestId: expect.any(String) });
  expect(toast.success).toHaveBeenCalledWith("Link enviado a ana@ejemplo.test");
});

it("reenviarUsaUnRequestIdNuevoCadaVez", async () => {
  const primera = render(
    <QueryClientProvider client={new QueryClient()}>
      <ReenviarLinkDialog userId="u-1" correo={null} onClose={jest.fn()} />
    </QueryClientProvider>,
  );
  fireEvent.click(confirmar());
  await waitFor(() => expect(mockInvitar).toHaveBeenCalledTimes(1));
  primera.unmount();

  conQuery(<ReenviarLinkDialog userId="u-1" correo={null} onClose={jest.fn()} />);
  fireEvent.click(confirmar());
  await waitFor(() => expect(mockInvitar).toHaveBeenCalledTimes(2));

  const [[, a], [, b]] = mockInvitar.mock.calls as [[string, { requestId: string }], [string, { requestId: string }]];
  expect(a.requestId).toBeTruthy();
  expect(b.requestId).toBeTruthy();
  expect(b.requestId).not.toBe(a.requestId);
});

it("si el correo no salió (502) lo dice y el reintento usa el mismo requestId", async () => {
  mockInvitar.mockRejectedValueOnce(errorHttp(502, { code: "EMAIL_SEND_FAILED", message: "No se pudo mandar" }));
  const onClose = jest.fn();
  conQuery(<ReenviarLinkDialog userId="u-1" correo={null} onClose={onClose} />);
  fireEvent.click(confirmar());
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo mandar el correo. Probá de nuevo");
  expect(onClose).not.toHaveBeenCalled();
  // No es una falla incierta: ms-auth no registró nada, no hay aviso de «no sabemos si se guardó».
  expect(screen.getByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");

  fireEvent.click(confirmar());
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  const [[, primero], [, segundo]] = mockInvitar.mock.calls as [[string, { requestId: string }], [string, { requestId: string }]];
  expect(segundo.requestId).toBe(primero.requestId);
});

describe("demasiadoSeguidoMuestraEsperaUnMinuto", () => {
  it("con el código de ms-auth", async () => {
    mockInvitar.mockRejectedValue(errorHttp(429, { code: "TOO_SOON", message: "Too soon", details: { retryAfterSeconds: 42 } }));
    const onClose = jest.fn();
    conQuery(<ReenviarLinkDialog userId="u-1" correo={null} onClose={onClose} />);
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Esperá un minuto antes de volver a mandarlo");
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("con un 429 que no trae el código", async () => {
    mockInvitar.mockRejectedValue(errorHttp(429, "Too Many Requests"));
    conQuery(<ReenviarLinkDialog userId="u-1" correo={null} onClose={jest.fn()} />);
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Esperá un minuto antes de volver a mandarlo");
  });
});

describe("en la ficha", () => {
  const clientes: AdminClients = {
    generatedAt: "",
    today: "2026-12-10",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: [],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    clients: [],
  };
  const dueño: UserSummary = {
    id: "u-1",
    name: "Ana",
    surname: "Prueba",
    email: "ana@ejemplo.test",
    phoneNumber: null,
    companyId: "c-1",
    roleName: "ADMINISTRADOR",
    status: true,
    createdAt: null,
    lastSignInAt: null,
  };

  const ficha = (company = { id: "c-1", name: "Tienda de prueba", userId: "u-1" }, users: UserSummary[] = [dueño]) => {
    const row = filaDeEmpresa(company, users.find((u) => u.id === company.userId) ?? null);
    conQuery(<PerfilEmpresa row={row} clients={clientes} now={NOW} nowDialogos={NOW} empresasDelDueño={[]} />);
    return screen.getByRole("region", { name: "Perfil 360" });
  };

  it("el botón abre el diálogo con el correo del dueño y manda el link", async () => {
    const f = ficha();
    fireEvent.click(within(f).getByRole("button", { name: "Reenviar link" }));
    expect(screen.getByText("Se manda a ana@ejemplo.test.")).toBeInTheDocument();
    fireEvent.click(confirmar());
    await waitFor(() => expect(mockInvitar).toHaveBeenCalledWith("u-1", { requestId: expect.any(String) }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Reenviar link" })).not.toBeInTheDocument());
  });

  it("cada vez que se abre desde la ficha lleva un requestId nuevo", async () => {
    const f = ficha();
    for (let i = 0; i < 2; i++) {
      fireEvent.click(within(f).getByRole("button", { name: "Reenviar link" }));
      fireEvent.click(confirmar());
      await waitFor(() => expect(mockInvitar).toHaveBeenCalledTimes(i + 1));
      await waitFor(() => expect(screen.queryByRole("heading", { name: "Reenviar link" })).not.toBeInTheDocument());
    }
    const ids = mockInvitar.mock.calls.map(([, body]) => (body as { requestId: string }).requestId);
    expect(new Set(ids).size).toBe(2);
  });

  const AVISO = "Nunca se le mandó el link para crear la contraseña.";

  it("altaCortadaAvisaQueNuncaSeLeMandoElLink: cuenta creada por el panel y sin link enviado", () => {
    mockAcciones = [accion("OWNER_CREATED", "u-1")];
    const f = ficha();
    expect(within(f).getByText(AVISO)).toBeInTheDocument();
    // Junto a la acción que lo arregla.
    expect(within(f).getByRole("button", { name: "Reenviar link" })).toBeInTheDocument();
  });

  it("con el link ya mandado no avisa", () => {
    mockAcciones = [accion("OWNER_CREATED", "u-1"), accion("INVITE_SENT", "u-1")];
    expect(within(ficha()).queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("una cuenta que se registró sola (sin OWNER_CREATED) no avisa", () => {
    mockAcciones = [];
    expect(within(ficha()).queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("el alta de otra cuenta no cuenta", () => {
    mockAcciones = [accion("OWNER_CREATED", "u-otro")];
    expect(within(ficha()).queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("si el historial no se pudo leer no inventa el aviso", () => {
    mockAccionesCaido = true;
    expect(within(ficha()).queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("sin dueño no hay botón", () => {
    const f = ficha({ id: "c-1", name: "Tienda de prueba", userId: "" }, []);
    expect(within(f).queryByRole("button", { name: "Reenviar link" })).not.toBeInTheDocument();
  });
});
