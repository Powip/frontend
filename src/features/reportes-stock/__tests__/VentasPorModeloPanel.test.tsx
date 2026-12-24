import { render, screen } from "@testing-library/react";
import { VentasPorModeloPanel } from "../VentasPorModeloPanel";

const mockUseMetricOrders = jest.fn();
jest.mock("@/hooks/useMetricOrders", () => ({
  useMetricOrders: (...args: unknown[]) => mockUseMetricOrders(...args),
}));
jest.mock("@/contexts/DashboardScopeContext", () => ({
  useDashboardScope: () => ({ currency: "PEN" }),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));

const pedido = (storeId: string, nombre: string, cantidad: number) => ({
  status: "CONFIRMADO",
  storeId,
  items: [{ productName: nombre, quantity: cantidad, subtotal: cantidad * 100 }],
});

describe("VentasPorModeloPanel (Panel de Control › Ventas › Productos)", () => {
  beforeEach(() => {
    mockUseMetricOrders.mockReturnValue({
      orders: [
        pedido("t1", "FLARE LUCIA LP-A AZUL 26", 2),
        pedido("t2", "RECTO KELSIE LP-B NEGRO 28", 5),
      ],
      loading: false,
      error: false,
      retry: jest.fn(),
    });
  });
  it("usa el periodo del panel y la tienda elegida", () => {
    render(<VentasPorModeloPanel desde="2026-12-01" hasta="2026-12-23" tiendaId="t1" conMontos />);
    expect(mockUseMetricOrders).toHaveBeenCalledWith("2026-12-01", "2026-12-23");
    expect(screen.getByText("FLARE LUCIA")).toBeTruthy();
    expect(screen.queryByText("RECTO KELSIE")).toBeNull();
  });
  it("sin tienda suma todas", () => {
    render(<VentasPorModeloPanel desde="2026-12-01" hasta="2026-12-23" conMontos />);
    expect(screen.getByText("RECTO KELSIE")).toBeTruthy();
  });
  it("quien no ve montos no los ve", () => {
    render(<VentasPorModeloPanel desde="2026-12-01" hasta="2026-12-23" conMontos={false} />);
    expect(screen.queryByText("Monto")).toBeNull();
  });
  it("sin filtros del panel no muestra aviso", () => {
    render(<VentasPorModeloPanel desde="2026-12-01" hasta="2026-12-23" conMontos />);
    expect(screen.queryByTestId("aviso-filtros")).toBeNull();
  });
  it("con canal elegido avisa que cuenta todos los canales", () => {
    render(
      <VentasPorModeloPanel
        desde="2026-12-01"
        hasta="2026-12-23"
        conMontos
        filtrosNoAplicados={["canal"]}
      />,
    );
    expect(screen.getByTestId("aviso-filtros").textContent).toBe(
      "Este cuadro cuenta todos los canales: solo sigue el periodo y la tienda elegidos.",
    );
  });
  it("con zona o asesor nombra el filtro que no aplica", () => {
    render(
      <VentasPorModeloPanel
        desde="2026-12-01"
        hasta="2026-12-23"
        conMontos
        filtrosNoAplicados={["zona", "asesor"]}
      />,
    );
    expect(screen.getByTestId("aviso-filtros").textContent).toBe(
      "Este cuadro no aplica el filtro de zona, asesor: solo sigue el periodo y la tienda elegidos.",
    );
  });
});
