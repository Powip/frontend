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
  it("largo de pierna avisa lo que no tiene largo y explica cómo contarlo", () => {
    const mixto = [
      {
        status: "CONFIRMADO",
        items: [
          { productName: "FLARE LUCIA LP-B AZUL 26", quantity: 4, subtotal: 400 },
          { productName: "Camiseta Básica Blanca", quantity: 17, subtotal: 170 },
        ],
      },
    ];
    render(<VentasPorProductoCard orders={mixto} moneda="S/" />);
    fireEvent.click(screen.getByRole("tab", { name: "Largo de pierna" }));
    const filas = within(screen.getByTestId("tabla-ranking")).getAllByRole("row");
    expect(within(filas[1]).getByText("LP-B")).toBeTruthy();
    expect(within(filas[1]).getByText("19.0%")).toBeTruthy();
    expect(within(filas[2]).getByText("Sin largo en el nombre")).toBeTruthy();
    expect(within(filas[2]).getByText("81.0%")).toBeTruthy();
    expect(screen.getByTestId("ayuda-sin-largo").textContent).toBe(
      "Para que cuente aquí, el nombre del producto debe llevar el largo, por ejemplo: FLARE LUCIA LP-A.",
    );
  });
  it("largo de pierna sin ningún largo: mensaje vacío de siempre, sin ayuda", () => {
    render(
      <VentasPorProductoCard
        orders={[
          {
            status: "CONFIRMADO",
            items: [{ productName: "Camiseta Básica", quantity: 2, subtotal: 20 }],
          },
        ]}
        moneda="S/"
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Largo de pierna" }));
    expect(screen.getByText("Sin datos para el periodo")).toBeTruthy();
    expect(screen.queryByTestId("ayuda-sin-largo")).toBeNull();
  });
  it("muestra el aviso bajo el título", () => {
    render(<VentasPorProductoCard orders={orders} moneda="S/" aviso="Aviso de prueba" />);
    expect(screen.getByTestId("aviso-filtros").textContent).toBe("Aviso de prueba");
  });
});
