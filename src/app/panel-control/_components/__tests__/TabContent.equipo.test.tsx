import { render, screen } from "@testing-library/react";
import { TabContent } from "../views/TabContent";

let mockView: Record<string, unknown> = {};

jest.mock("@/features/panel-control/shared/state/panel-context", () => ({
  usePanel: () => ({ view: mockView }),
}));
jest.mock("@/features/equipo/EquipoResumenCard", () => ({
  EquipoResumenCard: () => <div>bloque-equipo</div>,
}));
jest.mock("../views/callcenter/CallCenterView", () => ({
  CallCenterView: () => <div>vista-callcenter</div>,
}));
jest.mock("../views/MisVentasView", () => ({ MisVentasView: () => <div>vista-misventas</div> }));
jest.mock("../views/resumen/ResumenView", () => ({ ResumenView: () => <div>vista-resumen</div> }));
jest.mock("../views/ventas/VentasCanalesView", () => ({
  VentasCanalesView: () => <div>vista-canales</div>,
}));
jest.mock("../views/operaciones/OperacionesView", () => ({ OperacionesView: () => null }));
jest.mock("../views/finanzas/FinanzasView", () => ({ FinanzasView: () => null }));
jest.mock("../views/equipo/EquipoView", () => ({ EquipoView: () => null }));
jest.mock("../views/ConfigCanalesView", () => ({ ConfigCanalesView: () => null }));
jest.mock("../views/configuracion/ConfigCostosView", () => ({ ConfigCostosView: () => null }));
jest.mock("../views/configuracion/ConfigCuadresView", () => ({ ConfigCuadresView: () => null }));
jest.mock("../views/configuracion/ConfigEstadosView", () => ({ ConfigEstadosView: () => null }));
jest.mock("../views/configuracion/ConfigMetasView", () => ({ ConfigMetasView: () => null }));
jest.mock("../views/DeveloperContractsView", () => ({ DeveloperContractsView: () => null }));
jest.mock("../views/PreviewAsesorPrompt", () => ({ PreviewAsesorPrompt: () => null }));
jest.mock("../views/ViewScaffold", () => ({ ViewScaffold: () => null }));

const vista = (tabs: string[], tab: string) => {
  mockView = { access: "permitido", requiereAsesorPreview: false, tabs, tab, subtab: null };
};

describe("TabContent · bloque Equipo para quien no tiene Resumen", () => {
  it("sin Resumen: el bloque Equipo va en la primera pestaña", () => {
    vista(["callcenter"], "callcenter");
    render(<TabContent />);
    expect(screen.getByText("vista-callcenter")).toBeInTheDocument();
    expect(screen.getByText("bloque-equipo")).toBeInTheDocument();
  });

  it("sin Resumen: en otra pestaña no se repite", () => {
    vista(["misventas", "callcenter"], "callcenter");
    render(<TabContent />);
    expect(screen.queryByText("bloque-equipo")).not.toBeInTheDocument();
  });

  it("con Resumen: TabContent no lo agrega (ya va dentro de Resumen)", () => {
    vista(["resumen", "canales"], "resumen");
    render(<TabContent />);
    expect(screen.getByText("vista-resumen")).toBeInTheDocument();
    expect(screen.queryByText("bloque-equipo")).not.toBeInTheDocument();
  });
});
