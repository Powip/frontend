/**
 * Tests: el encabezado de `CrmPipelineView` (FEAT-37 T6-2b). Adquisición lo usa con `cabecera={false}`: sin el título «CRM
 * Leads» ni su subtítulo, pero con los botones, los KPIs y las tres pestañas de siempre. Sin la prop, todo igual que antes.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { CrmPipelineView } from "../CrmPipelineView";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), replace: jest.fn() }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useLeads", () => ({
  useLeadActivations: () => ({ data: [], refetch: jest.fn() }),
  useLeadPostventa: () => ({ data: [], refetch: jest.fn() }),
  useCreateActivation: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock("../CrmPipelineKpis", () => ({
  CrmPipelineKpis: ({ avisoDeError }: { avisoDeError?: boolean }) => <div data-testid="kpis" data-aviso-de-error={String(avisoDeError)} />,
}));
jest.mock("../CrmComercialTable", () => ({ CrmComercialTable: () => <div data-testid="tabla-comercial" /> }));
jest.mock("../ActivacionTable", () => ({ ActivacionTable: () => <div data-testid="tabla-activacion" /> }));
jest.mock("../PostventaTable", () => ({ PostventaTable: () => <div data-testid="tabla-postventa" /> }));
jest.mock("../CreateLeadModal", () => ({
  CreateLeadModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div role="dialog" aria-label="Nuevo lead" /> : null),
}));

const pintar = (cabecera?: boolean) => render(<CrmPipelineView leads={[]} token="tok" auth={{}} plans={[]} cabecera={cabecera} />);

const SUBTITULO = "Ciclo comercial completo: Lead → Venta → Activación → Cliente";

describe("CrmPipelineView — cabecera", () => {
  it("por defecto lleva el título «CRM Leads» y su subtítulo", () => {
    pintar();
    expect(screen.getByRole("heading", { level: 2, name: "CRM Leads" })).toBeInTheDocument();
    expect(screen.getByText(SUBTITULO)).toBeInTheDocument();
    // Suelto, los KPIs avisan solos si el resumen del CRM no llega.
    expect(screen.getByTestId("kpis")).toHaveAttribute("data-aviso-de-error", "true");
  });

  it("con cabecera={false} no hay título ni subtítulo, pero siguen los botones, los KPIs y las tres pestañas", () => {
    pintar(false);
    expect(screen.queryByRole("heading", { name: "CRM Leads" })).not.toBeInTheDocument();
    expect(screen.queryByText(SUBTITULO)).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Importar Excel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo Lead" }));
    expect(screen.getByRole("dialog", { name: "Nuevo lead" })).toBeInTheDocument();

    // Metido en Adquisición (que ya avisa arriba), los KPIs no repiten el aviso.
    expect(screen.getByTestId("kpis")).toHaveAttribute("data-aviso-de-error", "false");
    expect(screen.getByRole("button", { name: /CRM Comercial/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Activación \/ Alta/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Postventa \/ Seguimiento/ })).toBeInTheDocument();
    expect(screen.getByTestId("tabla-comercial")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Postventa \/ Seguimiento/ }));
    expect(screen.getByTestId("tabla-postventa")).toBeInTheDocument();
  });
});
