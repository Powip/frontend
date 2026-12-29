/**
 * Tests: «Completar alta» de la ficha (FEAT-37 E2, F5). Un alta que murió después de crear la empresa (sin dueño
 * vinculado o sin almacén) se completa repitiendo el paso de empresa para ese dueño: el backend no crea otra.
 * Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { AdminClients, UserSummary } from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";
import { crearEmpresaAlta } from "@/services/superadminAlta";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { filaDeEmpresa } from "./fixtures/insights";

jest.mock("@/services/superadminAlta", () => ({ invitar: jest.fn(), crearEmpresaAlta: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/hooks/useSuperadminData", () => {
  const vacio = () => ({ data: [], isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn(), aviso: null });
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

const mockEmpresa = crearEmpresaAlta as jest.Mock;
const NOW = new Date("2026-12-10T15:00:00Z");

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

const empresa = (over: Partial<Company> = {}): Company => ({
  id: "c-1",
  name: "Tienda de prueba",
  userId: "u-1",
  stores: [],
  cuit: "20123456789",
  billingAddress: "Av. Ejemplo 123",
  phone: "999000111",
  billingEmail: "facturacion@ejemplo.test",
  createdAt: "2026-12-05T15:00:00Z",
  ...over,
});

const dueño = (over: Partial<UserSummary> = {}): UserSummary => ({
  id: "u-1",
  name: "Ana",
  surname: "Prueba",
  email: "ana@ejemplo.test",
  phoneNumber: "988777666",
  companyId: null,
  roleName: "ADMINISTRADOR",
  status: true,
  createdAt: null,
  lastSignInAt: null,
  ...over,
});

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

beforeEach(() => {
  mockEmpresa.mockReset().mockResolvedValue({ id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" });
  (toast.success as jest.Mock).mockClear();
});

function ficha(company: Company = empresa(), users: UserSummary[] = [dueño()]) {
  const row = filaDeEmpresa(company, users.find((u) => u.id === company.userId) ?? null);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PerfilEmpresa row={row} empresa={company} clients={clientes} now={NOW} nowDialogos={NOW} empresasDelDueño={[]} />
    </QueryClientProvider>,
  );
  return screen.getByRole("region", { name: "Perfil 360" });
}

const abrir = (f: HTMLElement) => fireEvent.click(within(f).getByRole("button", { name: "Completar alta" }));

it("completarAltaRepiteLaEmpresaConLosDatosActuales", async () => {
  const f = ficha();
  abrir(f);
  expect(screen.getByRole("heading", { name: "Completar alta" })).toBeInTheDocument();
  expect(screen.getByText("Vuelve a asociar el dueño y el almacén principal. No crea otra empresa.")).toBeInTheDocument();
  expect(mockEmpresa).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Alta completa"));
  expect(mockEmpresa).toHaveBeenCalledTimes(1);
  expect(mockEmpresa).toHaveBeenCalledWith({
    userId: "u-1",
    name: "Tienda de prueba",
    ruc: "20123456789",
    billingAddress: "Av. Ejemplo 123",
    phone: "999000111",
    billingEmail: "facturacion@ejemplo.test",
  });
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Completar alta" })).not.toBeInTheDocument());
});

describe("completarAltaConAlmacenFallidoMuestraElMotivo", () => {
  it("almacén fallido: no es un éxito, queda abierto con el motivo y se reintenta", async () => {
    mockEmpresa.mockResolvedValueOnce({ id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "failed" });
    const f = ficha();
    abrir(f);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La empresa quedó creada, pero no se pudo crear el almacén");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Completar alta" })).toBeInTheDocument();

    // El reintento repite la misma llamada (idempotente) y esta vez sale todo.
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Alta completa"));
    expect(mockEmpresa).toHaveBeenCalledTimes(2);
    expect(mockEmpresa.mock.calls[1][0]).toEqual(mockEmpresa.mock.calls[0][0]);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Completar alta" })).not.toBeInTheDocument());
  });

  it("dueño sin vincular: lo dice", async () => {
    mockEmpresa.mockResolvedValue({ id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "failed", warehouse: "ok" });
    abrir(ficha());
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La empresa quedó creada, pero no se pudo vincular al dueño");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("los dos fallidos: dice los dos motivos", async () => {
    mockEmpresa.mockResolvedValue({ id: "c-1", name: "Tienda de prueba", ownerSync: "failed", warehouse: "failed" });
    abrir(ficha());
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La empresa quedó creada, pero no se pudo vincular al dueño y no se pudo crear el almacén",
    );
  });
});

it("sin suscripción activa muestra el mensaje del backend", async () => {
  mockEmpresa.mockRejectedValue(errorHttp(409, { message: "Debes tener una suscripción activa (plan pagado) para crear la empresa." }));
  abrir(ficha());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  const alerta = await screen.findByRole("alert");
  expect(alerta).toHaveTextContent("Debes tener una suscripción activa (plan pagado) para crear la empresa.");
  // Un 409 es una respuesta clara: no hay aviso de «no sabemos si se guardó».
  expect(alerta).not.toHaveTextContent("No sabemos si se guardó");
  expect(toast.success).not.toHaveBeenCalled();
});

describe("completarAltaNoApareceEnUnaEmpresaVieja", () => {
  it("empresa de más de 30 días con el dueño ya vinculado: sin botón", () => {
    const f = ficha(empresa({ createdAt: "2026-09-01T15:00:00Z" }), [dueño({ companyId: "c-1" })]);
    expect(within(f).queryByRole("button", { name: "Completar alta" })).not.toBeInTheDocument();
  });

  it("empresa vieja pero con el dueño sin empresa: sí aparece", () => {
    const f = ficha(empresa({ createdAt: "2026-09-01T15:00:00Z" }), [dueño({ companyId: null })]);
    expect(within(f).getByRole("button", { name: "Completar alta" })).toBeInTheDocument();
  });

  it("empresa reciente aparece aunque el dueño ya figure vinculado", () => {
    const f = ficha(empresa({ createdAt: "2026-12-05T15:00:00Z" }), [dueño({ companyId: "c-1" })]);
    expect(within(f).getByRole("button", { name: "Completar alta" })).toBeInTheDocument();
  });

  it("sin dueño no aparece", () => {
    const f = ficha(empresa({ userId: "" }), []);
    expect(within(f).queryByRole("button", { name: "Completar alta" })).not.toBeInTheDocument();
  });
});

it("si a la empresa le falta un dato que el backend exige, lo dice y no deja confirmar", () => {
  abrir(ficha(empresa({ billingAddress: undefined }), [dueño()]));
  expect(screen.getByText(/Falta la dirección de facturación/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  expect(mockEmpresa).not.toHaveBeenCalled();
});
