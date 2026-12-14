/**
 * Tests: la página /superadmin/crm (FEAT-37 T6-2b) — conecta `useLeads` con Adquisición. Si la lista de leads no se pudo
 * leer, Adquisición lo dice y no muestra «0», «No hay leads sin abordar.» ni «Todavía no hay demos agendadas.» como reales;
 * con un 403 dice que la cuenta no tiene permiso. Corre con el `useLeads` y la página de verdad (solo el servicio HTTP, el
 * resumen del CRM, Unit Economics y el pipeline de hoy están simulados). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { leadService } from "@/services/leadService";
import SuperadminCrmPage from "../crm/page";

jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "tok" } }) }));
jest.mock("@/services/leadService", () => ({ leadService: { getAllLeads: jest.fn() } }));
jest.mock("@/services/subscriptionService", () => ({ getAllPlans: jest.fn().mockResolvedValue([]) }));
jest.mock("@/hooks/usePipelineSummary", () => ({
  usePipelineSummary: () => ({
    data: { leads_this_month: 9, leads_previous_month: 7, states_count: { nuevo: 3 }, salesperson_breakdown: [] },
    isPending: false,
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("@/hooks/useSuperadminData", () => ({
  useUnitEconomics: () => ({ data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() }),
}));
jest.mock("@/components/superadmin/CrmPipelineView", () => ({ CrmPipelineView: () => <div data-testid="pipeline" /> }));
jest.mock("@/components/superadmin/LeadDetailsModal", () => ({ LeadDetailsModal: () => null }));

const getAllLeads = leadService.getAllLeads as jest.Mock;

const pintar = () => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <TooltipProvider>
        <SuperadminCrmPage />
      </TooltipProvider>
    </QueryClientProvider>,
  );
};

const region = (nombre: string) => screen.getByRole("region", { name: nombre });

/** Lo que rechaza axios cuando la ruta responde con un estado que no es 2xx. */
const falla = (status: number) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: {} } });

beforeEach(() => getAllLeads.mockReset());

describe("/superadmin/crm — los leads que no se pudieron leer", () => {
  it("si la ruta responde 502, Adquisición lo dice y no muestra ceros ni vacíos como reales; Reintentar vuelve a pedirlos", async () => {
    getAllLeads.mockRejectedValueOnce(falla(502));
    pintar();

    expect(await screen.findByText("No se pudo leer la lista de leads.")).toBeInTheDocument();
    const demosHoy = within(region("Demos hoy"));
    expect(demosHoy.getByText("—")).toBeInTheDocument();
    expect(demosHoy.queryByText("0")).not.toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay demos agendadas.")).not.toBeInTheDocument();

    getAllLeads.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByText("No se pudo leer la lista de leads.")).not.toBeInTheDocument());
    expect(getAllLeads).toHaveBeenCalledTimes(2);
    // Con la lista leída (y vacía) sí es un «no hay».
    expect(await screen.findByText("No hay leads sin abordar.")).toBeInTheDocument();
  });

  it("con un 403 dice que la cuenta no tiene permiso para la lista de leads", async () => {
    getAllLeads.mockRejectedValueOnce(falla(403));
    pintar();

    expect(await screen.findByText("Tu cuenta no tiene permiso para ver la lista de leads.")).toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
  });

  it("con la lista leída no hay aviso y los números salen de los leads", async () => {
    getAllLeads.mockResolvedValueOnce([
      { id: "l1", contact_name: "Ana Pérez", business_name: "Kunca", pipeline_stage: "nuevo", source: "landing", created_at: new Date().toISOString() },
    ]);
    pintar();

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo leer la lista de leads/)).not.toBeInTheDocument();
    expect(within(region("Demos hoy")).getByText("0")).toBeInTheDocument();
  });
});
