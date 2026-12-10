/**
 * Tests: «Dar de alta» del CRM abre el alta completa (FEAT-37 E2, F8). El lead llena el diálogo y, cuando el alta
 * termina, se le escribe lo mismo que antes (onboarding, activación, lead cerrado). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { ChannelOption } from "@/lib/superadmin/types";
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
import { LeadCard } from "../LeadCard";
import { LeadsTable } from "../LeadsTable";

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

const mockCanales: ChannelOption[] = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "OTHER", label: "Otro" },
];
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminClients: () => ({ data: { acquisitionChannels: mockCanales } }),
}));

const mockRouter = { push: jest.fn(), refresh: jest.fn(), replace: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));

// El menú de la tabla se abre con eventos de puntero que jsdom no trae: los ítems se pintan directo.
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

const mockBuscar = buscarCuentas as jest.Mock;
const mockCuenta = asegurarDueño as jest.Mock;
const mockPlan = crearSuscripcionManual as jest.Mock;
const mockEmpresa = crearEmpresaAlta as jest.Mock;
const mockInvitar = invitar as jest.Mock;
const mockHistorial = getAuthActions as jest.Mock;
const mockFetch = jest.fn();

const LEAD = {
  id: "lead-1",
  pipeline_stage: "cerrado",
  contact_name: "Lia Prueba Lead",
  business_name: "Tienda de prueba",
  email: "lia@ejemplo.test",
  phone_whatsapp: "999222333",
  source: "instagram",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-05T10:00:00Z",
};
const TOKEN = "token-de-prueba";

const PLANES = [{ id: "p-basic", name: "Basic", price: 99, durationInDays: 30 }];
const CUENTA_NUEVA = { userId: "u-1", created: true, role: "ADMINISTRADOR" };
const PLAN_OK = {
  subscription: { id: "s-1", userId: "u-1", gateway: "MANUAL", status: "ACTIVE", plan: "Basic", startDate: "2026-12-10", endDate: "2027-01-09", autoRenewal: false },
  payment: { date: "2026-12-10T12:00:00", concept: "PLAN", amount: 99, status: "PAID", method: "YAPE" },
};
const EMPRESA_OK = { id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" };
const LINK_OK = { sentTo: "lia@ejemplo.test", expiresAt: "2026-12-13T15:00:00Z" };

const respuesta = (ok: boolean, cuerpo: unknown = {}, statusText = "") => ({ ok, status: ok ? 200 : 500, statusText, json: async () => cuerpo });

const ACTIVACIONES = "/api/superadmin/leads/activations";
type Init = { method?: string };

/**
 * El servidor del CRM de mentira: todavía no hay activación del lead, la crea y acepta el resto. `propia` puede
 * contestar antes (o lanzar) para una ruta en particular.
 */
function servidor(propia?: (url: string, init?: Init) => unknown) {
  mockFetch.mockImplementation(async (url: string, init?: Init) => {
    const contestada = propia?.(url, init);
    if (contestada) return contestada;
    if (url === ACTIVACIONES && (init?.method ?? "GET") === "GET") return respuesta(true, { data: [] });
    if (url === ACTIVACIONES && init?.method === "POST") return respuesta(true, { data: { id: "act-nueva" } });
    return respuesta(true);
  });
}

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
  [mockBuscar, mockCuenta, mockPlan, mockEmpresa, mockInvitar, mockHistorial, mockFetch].forEach((m) => m.mockReset());
  [toast.success, toast.error, toast.warning, mockRouter.push, mockRouter.refresh].forEach((m) => (m as jest.Mock).mockClear());
  (fetchPlans as jest.Mock).mockReset().mockResolvedValue(PLANES);
  (fetchAddOns as jest.Mock).mockReset().mockResolvedValue([]);
  mockBuscar.mockResolvedValue([]);
  mockCuenta.mockResolvedValue(CUENTA_NUEVA);
  mockPlan.mockResolvedValue(PLAN_OK);
  mockEmpresa.mockResolvedValue(EMPRESA_OK);
  mockInvitar.mockResolvedValue(LINK_OK);
  mockHistorial.mockResolvedValue([]);
  (previsualizarAlta as jest.Mock).mockReset().mockResolvedValue(PREVIA_ALTA);
  servidor();
  global.fetch = mockFetch as unknown as typeof fetch;
});

function envolver(hijo: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = jest.spyOn(queryClient, "invalidateQueries");
  render(<QueryClientProvider client={queryClient}>{hijo}</QueryClientProvider>);
  return { invalidar };
}

/** Las listas del CRM que tienen que volver a pedirse después de tocar el lead. */
const CLAVES_DEL_CRM = [["leads"], ["lead-activations"], ["lead-postventa"]];
const clavesInvalidadas = (invalidar: jest.SpyInstance) => invalidar.mock.calls.map(([filtro]) => filtro?.queryKey);

const escribir = (label: string, valor: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });
const boton = (name: string) => screen.getByRole("button", { name });
const pulsar = (nombre: string) =>
  act(async () => {
    fireEvent.click(boton(nombre));
  });

/** Abre el alta desde la tarjeta del CRM. */
async function abrirDesdeLaTarjeta(lead = LEAD) {
  const { invalidar } = envolver(<LeadCard lead={lead} token={TOKEN} />);
  fireEvent.click(screen.getByRole("button", { name: "Dar de alta" }));
  await screen.findByText("Alta de cliente");
  return { invalidar };
}

/** Busca (sin coincidencias) y completa lo que el CRM no sabe: documento, plan, canal y dirección. */
async function completarLoQueFalta() {
  await pulsar("Buscar");
  await screen.findByLabelText("Correo");
  escribir("Documento (DNI o RUC)", "12345678");
  await screen.findByRole("option", { name: /Basic/ });
  escribir("Plan", "p-basic");
  fireEvent.click(screen.getByRole("radio", { name: "Meta Ads" }));
  escribir("Dirección de facturación", "Av. Ejemplo 123");
  // El monto sugerido del pago llega con la vista previa del backend (D5-6).
  await waitFor(() => expect(screen.getByLabelText("Monto del pago (S/)")).toHaveValue("99"));
}

const llamadasA = (ruta: string) => mockFetch.mock.calls.filter(([url]) => url === ruta);

describe("el lead llena el alta", () => {
  it("darDeAltaAbreElAltaConLosDatosDelLead", async () => {
    await abrirDesdeLaTarjeta();
    // No se abre el flujo viejo.
    expect(screen.queryByText(/Dar de Alta a/)).not.toBeInTheDocument();
    expect(screen.queryByText("Onboarding Automático")).not.toBeInTheDocument();

    expect(screen.getByLabelText("Buscar cuenta")).toHaveValue("lia@ejemplo.test");
    await pulsar("Buscar");
    await screen.findByLabelText("Correo");
    expect(screen.getByLabelText("Correo")).toHaveValue("lia@ejemplo.test");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Lia");
    expect(screen.getByLabelText("Apellido")).toHaveValue("Prueba Lead");
    expect(screen.getByLabelText("Teléfono")).toHaveValue("999222333");
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("Tienda de prueba");
    // Lo que el CRM no tiene se pide.
    expect(screen.getByLabelText("Documento (DNI o RUC)")).toHaveValue("");
    // Abrir el alta no escribe nada del lead.
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("un lead sin correo busca por el teléfono y sin datos deja los campos vacíos", async () => {
    await abrirDesdeLaTarjeta({ ...LEAD, email: "", contact_name: "", business_name: "" } as typeof LEAD);
    expect(screen.getByLabelText("Buscar cuenta")).toHaveValue("999222333");
    await pulsar("Buscar");
    await screen.findByLabelText("Correo");
    expect(screen.getByLabelText("Correo")).toHaveValue("");
    expect(screen.getByLabelText("Nombre")).toHaveValue("");
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("");
  });

  it("también abre desde la tabla de leads", async () => {
    envolver(<LeadsTable leads={[LEAD]} token={TOKEN} />);
    fireEvent.click(screen.getByRole("menuitem", { name: /Dar de alta/ }));
    await screen.findByText("Alta de cliente");
    expect(screen.getByLabelText("Buscar cuenta")).toHaveValue("lia@ejemplo.test");
  });
});

describe("después del alta", () => {
  it("altaExitosaActualizaElLeadComoHoy", async () => {
    const { invalidar } = await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    expect(mockFetch).not.toHaveBeenCalled();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(5));

    // 1. Onboarding de la empresa creada, con la sesión y sin cuerpo.
    expect(mockFetch.mock.calls[0]).toEqual([
      "/api/superadmin/businesses/c-1/onboarding",
      { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` } },
    ]);
    // 2. El lead suelto no trae su activación: se busca y, como no hay, se crea con sus datos.
    expect(mockFetch.mock.calls[1]).toEqual([ACTIVACIONES, { headers: { Authorization: `Bearer ${TOKEN}` } }]);
    const [urlCreacion, opcionesCreacion] = mockFetch.mock.calls[2];
    expect(urlCreacion).toBe(ACTIVACIONES);
    expect(opcionesCreacion.method).toBe("POST");
    expect(JSON.parse(opcionesCreacion.body)).toEqual({ lead_id: "lead-1", business_name: "Tienda de prueba", contact_name: "Lia Prueba Lead" });
    // 3. La activación pasa a alta_completa con la empresa.
    const [urlActivacion, opcionesActivacion] = mockFetch.mock.calls[3];
    expect(urlActivacion).toBe(`${ACTIVACIONES}/act-nueva`);
    expect(opcionesActivacion.method).toBe("PATCH");
    expect(opcionesActivacion.headers).toEqual({ "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` });
    const cuerpoActivacion = JSON.parse(opcionesActivacion.body);
    expect(cuerpoActivacion).toEqual({ activation_status: "alta_completa", activation_date: expect.any(String), business_id: "c-1" });
    expect(new Date(cuerpoActivacion.activation_date).toISOString()).toBe(cuerpoActivacion.activation_date);
    // 4. El lead pasa a cerrado con su empresa.
    const [urlLead, opcionesLead] = mockFetch.mock.calls[4];
    expect(urlLead).toBe("/api/superadmin/leads/lead-1");
    expect(opcionesLead.method).toBe("PATCH");
    expect(opcionesLead.headers).toEqual({ "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` });
    expect(JSON.parse(opcionesLead.body)).toEqual({ pipeline_stage: "cerrado", business_id: "c-1" });

    // Las listas del CRM se vuelven a pedir (los tres tabs) y no hay aviso de falla.
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
    expect(clavesInvalidadas(invalidar)).toEqual(expect.arrayContaining(CLAVES_DEL_CRM));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Cliente dado de alta");
    // El diálogo sigue abierto para abrir la ficha.
    fireEvent.click(boton("Abrir ficha"));
    expect(mockRouter.push).toHaveBeenCalledWith("/superadmin/clientes?ficha=c-1");
    expect(screen.queryByText("Alta de cliente")).not.toBeInTheDocument();
  });

  it("un lead que ya tiene activación la reutiliza y no crea otra", async () => {
    servidor((url, init) =>
      url === ACTIVACIONES && (init?.method ?? "GET") === "GET" ? respuesta(true, { data: [{ id: "act-7", lead_id: "lead-1" }] }) : undefined,
    );
    await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(4));
    expect(mockFetch.mock.calls.some(([, init]) => init?.method === "POST" && init?.body)).toBe(false);
    expect(mockFetch.mock.calls[2][0]).toBe(`${ACTIVACIONES}/act-7`);
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it("altaBienPeroLeadFallaAvisaSinDeshacer", async () => {
    servidor((url) =>
      url.startsWith(`${ACTIVACIONES}/`) ? respuesta(false, { error: "sin conexión con la base" }, "Internal Server Error") : undefined,
    );
    const consola = jest.spyOn(console, "error").mockImplementation(() => {});
    await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));

    const aviso = (toast.warning as jest.Mock).mock.calls[0][0] as string;
    expect(aviso).toContain("El cliente quedó dado de alta, pero no se pudo actualizar el lead");
    expect(aviso).toContain("sin conexión con la base");
    expect(aviso).toContain("a mano");

    // Nada se deshace: el alta sigue completa, no hay borrados ni más intentos.
    expect(mockFetch.mock.calls.some(([, opciones]) => opciones?.method === "DELETE")).toBe(false);
    expect(mockCuenta).toHaveBeenCalledTimes(1);
    expect(mockPlan).toHaveBeenCalledTimes(1);
    expect(mockEmpresa).toHaveBeenCalledTimes(1);
    expect(mockInvitar).toHaveBeenCalledTimes(1);
    expect(mockRouter.refresh).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(boton("Abrir ficha")).toBeInTheDocument();
    consola.mockRestore();
  });

  it("si solo falla cerrar el lead también avisa y no deja pasar el error en silencio", async () => {
    servidor((url, init) => (url === "/api/superadmin/leads/lead-1" && init?.method === "PATCH" ? respuesta(false, { error: "lead bloqueado" }) : undefined));
    const consola = jest.spyOn(console, "error").mockImplementation(() => {});
    const { invalidar } = await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));

    const aviso = (toast.warning as jest.Mock).mock.calls[0][0] as string;
    expect(aviso).toContain("El cliente quedó dado de alta, pero no se pudo actualizar el lead");
    expect(aviso).toContain("lead bloqueado");
    expect(aviso).toContain("a mano");
    // La activación sí se cerró: las listas se vuelven a pedir aunque el lead haya quedado sin su empresa.
    expect(llamadasA(`${ACTIVACIONES}/act-nueva`)).toHaveLength(1);
    expect(clavesInvalidadas(invalidar)).toEqual(expect.arrayContaining(CLAVES_DEL_CRM));
    expect(mockRouter.refresh).not.toHaveBeenCalled();
    expect(mockFetch.mock.calls.some(([, opciones]) => opciones?.method === "DELETE")).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Cliente dado de alta");
    consola.mockRestore();
  });

  it("si la red cae al actualizar el lead también avisa y deja el alta como está", async () => {
    servidor((url) => {
      if (url.startsWith(`${ACTIVACIONES}/`)) throw new Error("Failed to fetch");
    });
    const consola = jest.spyOn(console, "error").mockImplementation(() => {});
    await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    expect((toast.warning as jest.Mock).mock.calls[0][0]).toContain("Failed to fetch");
    expect(boton("Abrir ficha")).toBeInTheDocument();
    consola.mockRestore();
  });

  it("el onboarding que falla no corta: el lead se actualiza igual", async () => {
    servidor((url) => (url.includes("/onboarding") ? respuesta(false) : undefined));
    const consola = jest.spyOn(console, "error").mockImplementation(() => {});
    await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(5));
    expect(llamadasA("/api/superadmin/leads/lead-1")).toHaveLength(1);
    expect(toast.warning).not.toHaveBeenCalled();
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
    consola.mockRestore();
  });

  it("con el alta a medias no se toca el lead y, al terminarla, se actualiza una sola vez", async () => {
    mockPlan.mockRejectedValueOnce(Object.assign(new Error("x"), { isAxiosError: true, response: { status: 422, data: { code: "ANNUAL_NOT_SUPPORTED" } } }));
    await abrirDesdeLaTarjeta();
    await completarLoQueFalta();
    await pulsar("Dar de alta");
    await screen.findByRole("button", { name: "Reintentar" });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();

    await pulsar("Reintentar");
    await screen.findByRole("button", { name: "Abrir ficha" });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(5));
    expect(llamadasA("/api/superadmin/businesses/c-1/onboarding")).toHaveLength(1);
    expect(llamadasA("/api/superadmin/leads/lead-1")).toHaveLength(1);
  });

  it("cerrar sin dar de alta no escribe nada del lead", async () => {
    await abrirDesdeLaTarjeta();
    fireEvent.click(boton("Cerrar"));
    expect(screen.queryByText("Alta de cliente")).not.toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
