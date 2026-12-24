import { fireEvent, render, screen, within } from "@testing-library/react";
import { VentasPorProductoCard } from "../VentasPorProductoCard";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));

const orders = [
  {
    status: "CONFIRMADO",
    items: [
      { productName: "FLARE LUCIA LP-A AZUL 26", quantity: 3, subtotal: 300 },
      { productName: "FLARE LUCIA LP-A NEGRO 28", quantity: 2, subtotal: 200 },
      { productName: "RECTO MARTA LP-B AZUL 30", quantity: 1, subtotal: 100 },
    ],
  },
];

describe("VentasPorProductoCard", () => {
  it("muestra el modelo más vendido primero", () => {
    render(<VentasPorProductoCard orders={orders} moneda="S/" />);
    const filas = within(screen.getByTestId("tabla-ranking")).getAllByRole("row");
    expect(within(filas[1]).getByText("FLARE LUCIA")).toBeTruthy();
    expect(within(filas[1]).getByText("5")).toBeTruthy();
  });
  it("cambia a colores de un modelo y filtra el detalle por columna", () => {
    render(<VentasPorProductoCard orders={orders} moneda="S/" />);
    fireEvent.click(screen.getByRole("tab", { name: "Colores de un modelo" }));
    expect(within(screen.getByTestId("tabla-ranking")).getByText("AZUL")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Detalle filtrable" }));
    expect(within(screen.getByTestId("tabla-detalle")).getAllByRole("row")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Color"), { target: { value: "AZUL" } });
    expect(within(screen.getByTestId("tabla-detalle")).getAllByRole("row")).toHaveLength(3);
  });
  it("sin ventas avisa", () => {
    render(<VentasPorProductoCard orders={[]} moneda="S/" />);
    expect(screen.getByText("Sin datos para el periodo")).toBeTruthy();
  });
  it("sin permiso de montos no muestra ni una columna de dinero", () => {
    render(<VentasPorProductoCard orders={orders} moneda="S/" conMontos={false} />);
    expect(screen.queryByText("Monto")).toBeNull();
    expect(screen.queryByText(/S\/\s/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Detalle filtrable" }));
    expect(screen.queryByText("Monto")).toBeNull();
  });
});
