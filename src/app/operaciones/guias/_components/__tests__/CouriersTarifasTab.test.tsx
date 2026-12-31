import { render, screen } from "@testing-library/react";
import CouriersTarifasTab from "../CouriersTarifasTab";
import { templatesResponse } from "@/lib/order-labels/__tests__/fixtures";

const table = jest.fn();
const zones = jest.fn();
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("tab=config&courier=abc") }));
let mockRole = "ADMINISTRADOR";
const mockTemplates = templatesResponse();
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "co-1" }, user: { email: "ops@empresa.pe", role: mockRole } } }) }));
jest.mock("@/hooks/useCrmPlan", () => ({ useCrmAccess: () => ({ data: { allowed: false } }) }));
jest.mock("@/hooks/useOrderLabels", () => ({ useLabelTemplates: () => ({ data: mockTemplates }) }));
jest.mock("@/features/shipping/couriers/CourierCardsTable", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    table(props);
    return <div>Couriers y tarifas</div>;
  },
}));
jest.mock("@/features/shipping/rules/ShippingRulesTab", () => ({
  __esModule: true,
  default: (props: { companyId: string }) => <div>Envíos por canal de {props.companyId}</div>,
}));
jest.mock("@/features/shipping/ShippingZonesTab", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    zones(props);
    return <div>Zonas de la empresa</div>;
  },
}));
jest.mock("../CourierStatusMappingTable", () => ({ __esModule: true, default: () => null }));
jest.mock("../WhatsAppNotificationsSection", () => ({ __esModule: true, default: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = "ADMINISTRADOR";
});
afterEach(() => jest.restoreAllMocks());

it("con ?courier= abre la ficha de ese courier", () => {
  render(<CouriersTarifasTab />);
  expect(screen.getByText("Couriers y tarifas")).toBeInTheDocument();
  expect(table).toHaveBeenCalledWith(expect.objectContaining({ companyId: "co-1", initialCourierId: "abc" }));
});

it("muestra los envíos por canal de la empresa (Operaciones no entra a Configuración › Tiendas)", () => {
  render(<CouriersTarifasTab />);
  expect(screen.getByText("Envíos por canal de co-1")).toBeInTheDocument();
});

it("trae las zonas de envío en la misma pestaña: Operaciones no entra a Configuración", () => {
  const scrollIntoView = jest.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  render(<CouriersTarifasTab />);
  expect(screen.getByRole("region", { name: "Zonas de envío" })).toHaveTextContent("Zonas de la empresa");
  expect(zones).toHaveBeenCalledWith(expect.objectContaining({ companyId: "co-1" }));
  const { onGoToZones } = table.mock.calls[0][0] as { onGoToZones: () => void };
  onGoToZones();
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
});

it("pasa las plantillas de etiquetas y el permiso a la tabla de couriers", () => {
  render(<CouriersTarifasTab />);
  expect(table).toHaveBeenCalledWith(expect.objectContaining({ labelTemplates: templatesResponse(), canEditLabels: true }));
});

it("quien no es administrador no puede configurar etiquetas desde la tabla", () => {
  mockRole = "OPERACIONES";
  render(<CouriersTarifasTab />);
  expect(table).toHaveBeenCalledWith(expect.objectContaining({ canEditLabels: false }));
});
