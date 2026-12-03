import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { getTabDefinition } from "@/features/panel-control/shared/config/panel-tabs.config";
import type { EnviosAdministracion } from "@/interfaces/IAdministracion";
import { EnviosSubtab } from "../views/operaciones/EnviosSubtab";

const mockEnvios = jest.fn();
let mockPermisos: string[] = [];

jest.mock("@/api/Administracion", () => ({ getEnviosAdministracion: (...args: unknown[]) => mockEnvios(...args) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasPermission: (p: string) => mockPermisos.includes(p) }),
}));
jest.mock("@/features/panel-control/shared/state/panel-context", () => ({
  usePanel: () => ({
    view: { access: "permitido", period: { desde: "2026-11-01", hasta: "2026-11-30" }, filters: { tiendaId: "tienda-1" } },
  }),
}));

const ENVIOS: EnviosAdministracion = {
  desde: "2026-11-01",
  hasta: "2026-11-30",
  tiendaId: "tienda-1",
  resumen: {
    pedidos: 12,
    entregados: 11,
    cobrado: 76,
    pagado: 158.8,
    resultado: -82.8,
    conGratis: 3,
    sinCosto: 0,
    sinCostoCobrado: 0,
    estimado: { monto: 72, pedidos: 4 },
    gratis: { monto: -35, pedidos: 3 },
    cobrasteMas: { monto: 6, pedidos: 3 },
    cobrasteMenos: { monto: -32.8, pedidos: 5 },
    rechazados: { monto: -21, pedidos: 1 },
  },
  grupos: { canal: [], courier: [], zona: [] },
  ticket: [
    { zona: "LIMA_CALLAO", etiqueta: "Lima y Callao", pedidos: 4, entregados: 4, cobrasPromedio: 10.5, pagasPromedio: 9.45, teDejaPorPedido: 1.05, porcentajeGratis: 0, gratisAsumido: 0 },
    { zona: "TOTAL", etiqueta: "Total", pedidos: 12, entregados: 11, cobrasPromedio: 6.91, pagasPromedio: 13.23, teDejaPorPedido: -6.9, porcentajeGratis: 27.3, gratisAsumido: -35 },
  ],
};

const renderSubtab = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EnviosSubtab />
    </QueryClientProvider>,
  );

describe("Panel › Operaciones › Envíos (FEAT-39 T4d)", () => {
  beforeEach(() => {
    mockPermisos = ["VIEW_SHIPPING_COSTS"];
    mockEnvios.mockReset().mockResolvedValue(ENVIOS);
  });

  it("es una subpestaña de Operaciones que pide ver costos", () => {
    expect(getTabDefinition("operaciones").subtabs).toContainEqual({ id: "envios", label: "Envíos", capability: "ver_costos" });
  });

  it("con «Ver costos de envío» muestra las 5 tarjetas y el ticket con el periodo y la tienda del Panel", async () => {
    renderSubtab();
    expect(await screen.findByRole("region", { name: "Resultado de envíos" })).toHaveTextContent("−S/ 82.80");
    expect(screen.getByRole("region", { name: "Resultado de envíos" })).toHaveTextContent("te cuesta");
    expect(screen.getByRole("region", { name: "Pagado a couriers" })).toHaveTextContent("12 pedidos");
    expect(screen.getByRole("region", { name: "Flete perdido en rechazos" })).toHaveTextContent("−S/ 21.00");
    expect(screen.getByText(/4 pedidos con costo estimado/)).toBeInTheDocument();
    const ticket = screen.getByRole("table", { name: "Ticket promedio de envío por zona" });
    expect(within(ticket).getByRole("row", { name: /Lima y Callao/ })).toHaveTextContent("+S/ 1.05");
    expect(mockEnvios).toHaveBeenCalledWith("2026-11-01", "2026-11-30", "tienda-1", expect.anything());
    // «Ver detalle en Administración» solo con Finanzas (Administración pide VIEW_FINANCES).
    expect(screen.queryByRole("link", { name: /Ver detalle en Administración/ })).not.toBeInTheDocument();
  });

  it("con Finanzas ofrece ir al detalle en Administración", async () => {
    mockPermisos = ["VIEW_FINANCES"];
    renderSubtab();
    expect(await screen.findByRole("link", { name: /Ver detalle en Administración/ })).toHaveAttribute("href", "/administracion/envios");
  });

  it("sin permiso no consulta y lo explica", () => {
    mockPermisos = ["VIEW_SALES"];
    renderSubtab();
    expect(screen.getByText(/necesitas el permiso «Ver costos de envío»/)).toBeInTheDocument();
    expect(mockEnvios).not.toHaveBeenCalled();
  });
});
