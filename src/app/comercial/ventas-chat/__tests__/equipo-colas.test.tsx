import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import EquipoColasView, { NEED_ONE_QUEUE } from "@/components/ventas-chat/EquipoColasView";
import { NEED_PEOPLE, clampInt } from "@/components/ventas-chat/EquipoReglasCards";
import * as crmService from "@/services/crmService";
import * as teamService from "@/services/crmTeamService";
import * as queues from "@/services/crmQueues";
import { resetCrmMeCache } from "@/hooks/useCrmMe";
import type { CrmSettings } from "@/types/crmTeam";
import type { TeamScope } from "@/types/crmQueues";

let mockRole = "ADMIN";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "t", user: { id: "u1", name: "Jairo", role: mockRole }, company: { id: "co1" } },
  }),
}));
jest.mock("@/config/permissions.config", () => ({
  hasAdminAccess: (role?: string) => role === "ADMIN",
}));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/services/crmService", () => ({
  ...jest.requireActual("@/services/crmService"),
  getCrmMe: jest.fn(),
}));
jest.mock("@/services/crmTeamService", () => ({
  ...jest.requireActual("@/services/crmTeamService"),
  getCrmSettings: jest.fn(),
  updateCrmSettings: jest.fn(),
}));
jest.mock("@/services/crmQueues", () => ({
  moveConversationQueue: jest.fn(),
  getTeamScope: jest.fn(),
  setUserScope: jest.fn(),
}));
const crm = crmService as jest.Mocked<typeof crmService>;
const team = teamService as jest.Mocked<typeof teamService>;
const q = queues as jest.Mocked<typeof queues>;

const scope = (): TeamScope => ({
  queuesEnabled: true,
  codMax: 2,
  stores: [
    { id: "s1", name: "KUNCA" },
    { id: "s2", name: "LIVII" },
  ],
  members: [
    { userId: "a1", userName: "ana@tienda.pe", storeIds: [], queues: ["venta", "rescate", "atencion"], configured: false },
    { userId: "b1", userName: "Bea", storeIds: ["s2"], queues: ["cod"], configured: true },
  ],
});

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <EquipoColasView />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  resetCrmMeCache();
  mockRole = "ADMIN";
  crm.getCrmMe.mockResolvedValue({ level: "admin", stores: [] } as never);
  team.getCrmSettings.mockResolvedValue({ queuesEnabled: false } as CrmSettings);
  team.updateCrmSettings.mockResolvedValue({ queuesEnabled: true } as CrmSettings);
  q.getTeamScope.mockResolvedValue(scope());
  q.setUserScope.mockResolvedValue({ userId: "a1", storeIds: [], queues: ["venta"] });
});

describe("Equipo y colas", () => {
  it("prende la bandeja por colas desde el interruptor", async () => {
    setup();
    const sw = await screen.findByRole("switch", { name: "Bandeja por colas" });
    await waitFor(() => expect(sw).not.toBeDisabled());
    fireEvent.click(sw);
    await waitFor(() => expect(team.updateCrmSettings).toHaveBeenCalledWith({ queuesEnabled: true }));
  });

  it("pinta la matriz y guarda al marcar una cola o una tienda", async () => {
    setup();
    const rows = await screen.findAllByTestId("scope-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("ana");
    expect(rows[0]).toHaveTextContent("Colas por defecto");
    // Sin límite de tiendas = las dos marcadas.
    expect(screen.getByRole("checkbox", { name: "ana atiende KUNCA" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Bea atiende KUNCA" })).not.toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "ana ve la cola Confirmación COD" }));
    await waitFor(() =>
      expect(q.setUserScope).toHaveBeenCalledWith("a1", {
        storeIds: [],
        queues: ["venta", "rescate", "atencion", "cod"],
      }),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "ana atiende LIVII" }));
    await waitFor(() => expect(q.setUserScope).toHaveBeenCalledWith("a1", expect.objectContaining({ storeIds: ["s1"] })));
  });

  it("no deja a nadie sin colas", async () => {
    setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Bea ve la cola Confirmación COD" }));
    expect(toast.error).toHaveBeenCalledWith(NEED_ONE_QUEUE);
    expect(q.setUserScope).not.toHaveBeenCalled();
  });

  it("muestra el error del servidor (tope de 2 en COD)", async () => {
    q.setUserScope.mockRejectedValue({
      isAxiosError: true,
      response: { status: 400, data: { message: "Máximo 2 personas en Gestión COD. Quita una primero." } },
    });
    setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "ana ve la cola Confirmación COD" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it("quien no es administrador no ve la sección", async () => {
    mockRole = "SELLER";
    crm.getCrmMe.mockResolvedValue({ level: "agent", stores: [] } as never);
    setup();
    expect(await screen.findByText("Solo un administrador puede ver esta sección")).toBeInTheDocument();
    expect(q.getTeamScope).not.toHaveBeenCalled();
    expect(within(document.body).queryByTestId("card-team-scope")).not.toBeInTheDocument();
  });
});

describe("Equipo y colas · reparto, permisos y rescate", () => {
  const full = (over: Partial<CrmSettings> = {}) =>
    ({
      queuesEnabled: true,
      assignMode: "round_robin",
      assignUsers: [{ userId: "a1", userName: "Ana" }],
      ...over,
    }) as CrmSettings;

  it("pinta las reglas con los valores por defecto de ms-crm", async () => {
    team.getCrmSettings.mockResolvedValue(full());
    setup();
    const rescate = within(await screen.findByTestId("card-rescate"));
    expect(rescate.getByLabelText("Pau envió precio y no responde en")).toHaveValue(2);
    expect(rescate.getByLabelText("Pedido mayor a")).toHaveValue(600);
    expect(rescate.getByRole("switch", { name: "Activar: Reclamo o enojo" })).toBeChecked();
    const reparto = within(screen.getByTestId("card-reparto"));
    expect(reparto.getByRole("combobox", { name: "Cómo se reparte" })).toHaveValue("round_robin");
    expect(reparto.getByLabelText("Minutos sin responder antes de reasignar")).toHaveValue(2);
    expect(reparto.getByRole("combobox", { name: "Si no hay nadie conectado" })).toHaveValue("pau");
    const permisos = within(screen.getByTestId("card-permisos-chat"));
    expect(permisos.getByRole("switch", { name: "La vendedora puede pausar a Pau en el chat del cliente" })).toBeChecked();
    expect(permisos.getByText("Administrador")).toBeInTheDocument();
  });

  it("guarda las reglas de rescate cambiadas", async () => {
    team.getCrmSettings.mockResolvedValue(full({ rescueRules: { monto: { on: true, v: 900 } } as never }));
    team.updateCrmSettings.mockResolvedValue(full());
    setup();
    const rescate = within(await screen.findByTestId("card-rescate"));
    expect(rescate.getByLabelText("Pedido mayor a")).toHaveValue(900);
    expect(rescate.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.change(rescate.getByLabelText("Pau envió precio y no responde en"), { target: { value: "5" } });
    fireEvent.click(rescate.getByRole("switch", { name: "Activar: Reclamo o enojo" }));
    fireEvent.click(rescate.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(team.updateCrmSettings).toHaveBeenCalled());
    const sent = team.updateCrmSettings.mock.calls[0][0];
    expect(sent.rescueRules?.precio).toEqual({ on: true, min: 5 });
    expect(sent.rescueRules?.reclamo).toBe(false);
    expect(sent.rescueRules?.monto).toEqual({ on: true, v: 900 });
  });

  it("guarda el reparto: modo, minutos y qué pasa si no hay nadie", async () => {
    team.getCrmSettings.mockResolvedValue(full());
    team.updateCrmSettings.mockResolvedValue(full());
    setup();
    const reparto = within(await screen.findByTestId("card-reparto"));
    fireEvent.change(reparto.getByRole("combobox", { name: "Cómo se reparte" }), { target: { value: "least_load" } });
    fireEvent.change(reparto.getByLabelText("Minutos sin responder antes de reasignar"), { target: { value: "500" } });
    fireEvent.blur(reparto.getByLabelText("Minutos sin responder antes de reasignar"));
    expect(reparto.getByLabelText("Minutos sin responder antes de reasignar")).toHaveValue(120);
    fireEvent.change(reparto.getByRole("combobox", { name: "Si no hay nadie conectado" }), { target: { value: "espera" } });
    fireEvent.click(reparto.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(team.updateCrmSettings).toHaveBeenCalledWith({
        assignMode: "least_load",
        assignmentRules: { firstResponseMin: 120, onlyOnShift: true, nobodyOnline: "espera", redistribute: true },
      }),
    );
  });

  it("sin personas en el reparto no deja guardar y explica dónde elegirlas", async () => {
    team.getCrmSettings.mockResolvedValue(full({ assignUsers: [] }));
    setup();
    const reparto = within(await screen.findByTestId("card-reparto"));
    fireEvent.click(reparto.getByRole("switch", { name: "Al conectarse más vendedoras, redistribuir" }));
    expect(reparto.getByText(NEED_PEOPLE)).toBeInTheDocument();
    expect(reparto.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("el administrador quita a la vendedora el permiso de pausar a Pau", async () => {
    team.getCrmSettings.mockResolvedValue(full());
    team.updateCrmSettings.mockResolvedValue(full({ sellersCanPausePau: false }));
    setup();
    const permisos = within(await screen.findByTestId("card-permisos-chat"));
    fireEvent.click(permisos.getByRole("switch", { name: "La vendedora puede pausar a Pau en el chat del cliente" }));
    fireEvent.click(permisos.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(team.updateCrmSettings).toHaveBeenCalledWith({ sellersCanPausePau: false }));
  });

  it("clampInt acota a enteros dentro del rango", () => {
    expect(clampInt("abc", 1, 10)).toBe(1);
    expect(clampInt("0", 1, 10)).toBe(1);
    expect(clampInt("7.6", 1, 10)).toBe(8);
    expect(clampInt("99", 1, 10)).toBe(10);
  });
});

describe("Equipo y colas · atención, Lima o provincia y agencias (fase 3)", () => {
  const base = { queuesEnabled: true, assignMode: "round_robin", assignUsers: [{ userId: "a1", userName: "Ana" }] };

  it("pinta las tres tarjetas con los valores por defecto de ms-crm", async () => {
    team.getCrmSettings.mockResolvedValue(base as CrmSettings);
    setup();
    const atencion = within(await screen.findByTestId("card-atencion"));
    expect(
      atencion.getByRole("switch", { name: "Activar: Si pregunta por su pedido, Pau responde el estado con el rastreo" }),
    ).toBeChecked();
    expect(atencion.getByRole("switch", { name: "Activar: Reclamo, cambio o devolución → cola Atención" })).toBeChecked();
    const zona = within(screen.getByTestId("card-zona"));
    expect(zona.getByRole("switch", { name: "Activar: Por su historial de pedidos" })).toBeChecked();
    expect(zona.getByTestId("zona-meta-note")).toHaveTextContent("Meta envía el anuncio pero no la ciudad");
    const agencias = within(screen.getByTestId("card-agencias"));
    expect(agencias.getByLabelText("Cuántas agencias mostrar")).toHaveValue(3);
    expect(agencias.getByRole("switch", { name: "Activar: Olva" })).toBeChecked();
  });

  it("guarda solo el grupo de la tarjeta cambiada", async () => {
    team.getCrmSettings.mockResolvedValue({
      ...base,
      contextRules: { atencion: { estado: true, reclamo: true, aviso: false } },
    } as CrmSettings);
    team.updateCrmSettings.mockResolvedValue(base as CrmSettings);
    setup();
    const atencion = within(await screen.findByTestId("card-atencion"));
    expect(atencion.getByRole("switch", { name: "Activar: Respuestas a los avisos de envío → cola Atención" })).not.toBeChecked();
    fireEvent.click(atencion.getByRole("switch", { name: "Activar: Reclamo, cambio o devolución → cola Atención" }));
    fireEvent.click(atencion.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(team.updateCrmSettings).toHaveBeenCalledWith({
        contextRules: { atencion: { estado: true, reclamo: false, aviso: false } },
      }),
    );
  });

  it("agencias: acota a 10 y apagado bloquea Shalom, Olva y el número", async () => {
    team.getCrmSettings.mockResolvedValue(base as CrmSettings);
    team.updateCrmSettings.mockResolvedValue(base as CrmSettings);
    setup();
    const agencias = within(await screen.findByTestId("card-agencias"));
    const n = agencias.getByLabelText("Cuántas agencias mostrar");
    fireEvent.change(n, { target: { value: "25" } });
    fireEvent.blur(n);
    expect(n).toHaveValue(10);
    fireEvent.click(agencias.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(team.updateCrmSettings).toHaveBeenCalledWith({
        contextRules: { agencias: { sugerir: true, shalom: true, olva: true, n: 10 } },
      }),
    );
    fireEvent.click(
      agencias.getByRole("switch", { name: "Activar: Pau y la vendedora sugieren agencias cuando el cliente es de provincia" }),
    );
    expect(agencias.getByRole("switch", { name: "Activar: Shalom" })).toBeDisabled();
    expect(n).toBeDisabled();
  });
});
