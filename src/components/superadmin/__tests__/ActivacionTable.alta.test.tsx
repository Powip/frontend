/**
 * Tests: ActivacionTable (CRM) — «Dar de alta» vuelve a la tabla de activaciones y abre el alta completa (FEAT-37 E2,
 * F8). Antes estaba escondido porque el flujo viejo no funcionaba. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import {
  asegurarDueño,
  buscarCuentas,
  crearEmpresaAlta,
  crearSuscripcionManual,
  getAuthActions,
  invitar,
  previsualizarAlta,
} from "@/services/superadminAlta";
import { ActivacionTable } from "../ActivacionTable";

jest.mock("@/services/superadminAlta", () => ({
  buscarCuentas: jest.fn(),
  asegurarDueño: jest.fn(),
  crearSuscripcionManual: jest.fn(),
  crearEmpresaAlta: jest.fn(),
  invitar: jest.fn(),
  getAuthActions: jest.fn(),
  previsualizarAlta: jest.fn(),
}));
jest.mock("@/services/onboardingService", () => ({ fetchPlans: jest.fn(), fetchAddOns: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));

const mockCanales = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "OTHER", label: "Otro" },
];
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminClients: () => ({ data: { acquisitionChannels: mockCanales } }),
}));

const mockRouter = { push: jest.fn(), refresh: jest.fn(), replace: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));

// El menú de cada fila se abre con eventos de puntero que jsdom no trae: los ítems se pintan directo.
jest.mock("@/components/ui/dropdown-menu", () => {
  const R = jest.requireActual<typeof import("react")>("react");
  const Pass = ({ children }: { children?: React.ReactNode }) => R.createElement("div", null, children);
  return {
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: Pass,
    DropdownMenuSeparator: () => null,
    DropdownMenuLabel: Pass,
    DropdownMenuItem: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) =>
      R.createElement("button", { onClick, role: "menuitem" }, children),
  };
});

const mockFetch = jest.fn();
const TOKEN = "token-de-prueba";
const ACTIVACIONES = "/api/superadmin/leads/activations";

/** Una fila de `GET /leads/activations`: la activación con su lead adentro. */
const fila = (over: Record<string, unknown> = {}) => ({
  id: "act-1",
  lead_id: "lead-1",
  business_name: "Negocio de prueba",
  contact_name: "Lia Prueba Lead",
  activation_status: "pendiente_alta",
  lead: { id: "lead-1", contact_name: "Lia Prueba Lead", business_name: "Negocio de prueba", email: "lia@ejemplo.test", phone_whatsapp: "999222333" },
  ...over,
});

const respuesta = (ok: boolean, cuerpo: unknown = {}) => ({ ok, status: ok ? 200 : 500, statusText: "", json: async () => cuerpo });

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

/** D5-6: la vista previa del alta (la arma el backend); fija para el plan Basic de 99. */
const PREVIA_ALTA = {
  currency: "PEN",
  plan: "Basic",
  durationDays: 30,
  annual: false,
  planAmount: 99,
  addOns: [],
  total: 99,
  perMonth: 99,
  courtesy: false,
  period: { start: "2026-12-10", end: "2027-01-09" },
  warnings: [],
};

beforeEach(() => {
  [buscarCuentas, asegurarDueño, crearSuscripcionManual, crearEmpresaAlta, invitar, getAuthActions, mockFetch].forEach((m) =>
    (m as jest.Mock).mockReset(),
  );
  [toast.success, toast.error, toast.warning, mockRouter.push, mockRouter.refresh].forEach((m) => (m as jest.Mock).mockClear());
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue([{ id: "p-basic", name: "Basic", price: 99, durationInDays: 30 }]);
  (fetchAddOns as jest.Mock).mockReset().mockResolvedValue([]);
  (buscarCuentas as jest.Mock).mockResolvedValue([]);
  (asegurarDueño as jest.Mock).mockResolvedValue({ userId: "u-1", created: true, role: "ADMINISTRADOR" });
  (crearSuscripcionManual as jest.Mock).mockResolvedValue({
    subscription: { id: "s-1", userId: "u-1", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-10", endDate: "2027-01-09", autoRenewal: false },
    payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
  });
  (crearEmpresaAlta as jest.Mock).mockResolvedValue({ id: "c-1", name: "Negocio de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" });
  (invitar as jest.Mock).mockResolvedValue({ sentTo: "lia@ejemplo.test", expiresAt: "2026-12-13T15:00:00Z" });
  (getAuthActions as jest.Mock).mockResolvedValue([]);
  (previsualizarAlta as jest.Mock).mockReset().mockResolvedValue(PREVIA_ALTA);
  mockFetch.mockImplementation(async () => respuesta(true));
  global.fetch = mockFetch as unknown as typeof fetch;
});

function pintar(activations: unknown[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = jest.spyOn(queryClient, "invalidateQueries");
  render(
    <QueryClientProvider client={queryClient}>
      <ActivacionTable activations={activations as never[]} token={TOKEN} plans={[]} />
    </QueryClientProvider>,
  );
  return { invalidar };
}

const escribir = (label: string, valor: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });
const pulsar = (nombre: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
  });

describe("Dar de alta en la tabla de activaciones", () => {
  it("activacionPendienteOfreceDarDeAlta", () => {
    pintar([fila()]);
    expect(screen.getByRole("menuitem", { name: /Dar de alta/ })).toBeInTheDocument();
  });

  it("tocar la fila no abre nada: el alta se abre desde el menú", () => {
    pintar([fila()]);
    fireEvent.click(screen.getByText("Negocio de prueba"));
    expect(screen.queryByText("Alta de cliente")).not.toBeInTheDocument();
    expect(screen.queryByText(/Dar de Alta a/)).not.toBeInTheDocument();
  });

  it("activacionYaDadaDeAltaNoOfreceElBoton", () => {
    pintar([
      fila({ id: "act-activo", business_name: "Negocio activo", activation_status: "activo" }),
      // La tabla ya manda las altas completas a Postventa: ni siquiera se dibujan.
      fila({ id: "act-completa", business_name: "Negocio con alta completa", activation_status: "alta_completa" }),
    ]);
    expect(screen.getByText("Negocio activo")).toBeInTheDocument();
    expect(screen.queryByText("Negocio con alta completa")).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Dar de alta/ })).not.toBeInTheDocument();
  });

  it("solo las filas pendientes ofrecen el botón", () => {
    pintar([
      fila({ id: "act-1", business_name: "Negocio pendiente" }),
      fila({ id: "act-2", business_name: "Negocio activo", activation_status: "activo" }),
    ]);
    expect(screen.getAllByRole("menuitem", { name: /Dar de alta/ })).toHaveLength(1);
  });

  it("darDeAltaDesdeLaActivacionAbreElAltaConLosDatosDelLead", async () => {
    pintar([fila()]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Dar de alta/ }));
    await screen.findByText("Alta de cliente");
    expect(screen.queryByText(/Dar de Alta a/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Buscar cuenta")).toHaveValue("lia@ejemplo.test");

    await pulsar("Buscar");
    await screen.findByLabelText("Correo");
    expect(screen.getByLabelText("Correo")).toHaveValue("lia@ejemplo.test");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Lia");
    expect(screen.getByLabelText("Apellido")).toHaveValue("Prueba Lead");
    expect(screen.getByLabelText("Teléfono")).toHaveValue("999222333");
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("Negocio de prueba");
    // Abrir el alta no escribe nada.
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("al terminar el alta cierra la activación de la fila, cierra el lead y vuelve a pedir las listas del CRM", async () => {
    const { invalidar } = pintar([fila()]);
    fireEvent.click(screen.getByRole("menuitem", { name: /Dar de alta/ }));
    await screen.findByText("Alta de cliente");
    await pulsar("Buscar");
    await screen.findByLabelText("Correo");
    escribir("Documento (DNI o RUC)", "12345678");
    await screen.findByRole("option", { name: /Basic/ });
    escribir("Plan", "p-basic");
    fireEvent.click(screen.getByRole("radio", { name: "Meta Ads" }));
    escribir("Dirección de facturación", "Av. Ejemplo 123");
    // El monto sugerido del pago llega con la vista previa del backend (D5-6).
    await waitFor(() => expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("99"));
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(mockRouter.refresh).toHaveBeenCalledTimes(1));

    // La fila ya es una activación: se usa su id, sin leer ni crear otra.
    expect(mockFetch.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`)).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `PATCH ${ACTIVACIONES}/act-1`,
      "PATCH /api/superadmin/leads/lead-1",
    ]);
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      activation_status: "alta_completa",
      activation_date: expect.any(String),
      business_id: "c-1",
    });
    expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({ pipeline_stage: "cerrado", business_id: "c-1" });
    expect(toast.warning).not.toHaveBeenCalled();
    // Los tabs del CRM muestran el estado nuevo.
    const claves = invalidar.mock.calls.map(([filtro]) => filtro?.queryKey);
    expect(claves).toEqual(expect.arrayContaining([["leads"], ["lead-activations"], ["lead-postventa"]]));
  });
});
