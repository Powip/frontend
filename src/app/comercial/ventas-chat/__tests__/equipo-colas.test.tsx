import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import EquipoColasView, { NEED_ONE_QUEUE } from "@/components/ventas-chat/EquipoColasView";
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
