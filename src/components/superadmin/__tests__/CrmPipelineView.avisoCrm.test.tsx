/**
 * Tests: con los KPIs reales (sin mockearlos), `CrmPipelineView` no repite el aviso «No se pudo leer el resumen del CRM»
 * cuando va metido en Adquisición (`cabecera={false}`), que ya lo dice arriba; suelto, lo dice una vez como siempre.
 */
import { render, screen } from "@testing-library/react";
import { CrmPipelineView } from "../CrmPipelineView";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), replace: jest.fn() }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useLeads", () => ({
  useLeadActivations: () => ({ data: [], refetch: jest.fn() }),
  useLeadPostventa: () => ({ data: [], refetch: jest.fn() }),
  useCreateActivation: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("@/hooks/usePipelineSummary", () => ({
  usePipelineSummary: () => ({ data: undefined, isLoading: false, isError: true, isFetching: false, refetch: jest.fn() }),
}));
jest.mock("../CrmComercialTable", () => ({ CrmComercialTable: () => <div data-testid="tabla-comercial" /> }));
jest.mock("../ActivacionTable", () => ({ ActivacionTable: () => null }));
jest.mock("../PostventaTable", () => ({ PostventaTable: () => null }));
jest.mock("../CreateLeadModal", () => ({ CreateLeadModal: () => null }));

const pintar = (cabecera?: boolean) => render(<CrmPipelineView leads={[]} token="tok" auth={{}} plans={[]} cabecera={cabecera} />);

describe("CrmPipelineView — el resumen del CRM no llega", () => {
  it("suelto, los KPIs dicen que no se pudo leer, con Reintentar, una vez", () => {
    pintar();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo leer el resumen del CRM.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("metido en Adquisición (cabecera={false}) no hay aviso propio ni ceros, y lo demás sigue", () => {
    pintar(false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/No se pudo leer el resumen del CRM/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo Lead" })).toBeInTheDocument();
    expect(screen.getByTestId("tabla-comercial")).toBeInTheDocument();
  });
});
