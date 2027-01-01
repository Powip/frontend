import React from "react";
import { render, screen, within } from "@testing-library/react";
import AuditFichaProductos from "../AuditFichaProductos";

jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useCompleteness: (storeId: string) => ({
    isError: false,
    data:
      storeId === "T1"
        ? [
            {
              productId: "P1",
              percent: 71,
              tone: "amber",
              missing: ["manual"],
              detail: {
                venta: "Activo",
                guion: "Hereda",
                objeciones: 3,
                manual: { done: 1, need: 3 },
                material: 4,
                ficha: "4/4",
                seguimiento: "Sin rompe visto",
              },
            },
          ]
        : [],
  }),
}));
jest.mock("@/hooks/useCrmStoreProducts", () => ({
  useStoreProducts: (storeId: string) => ({ data: storeId === "T1" ? [{ productId: "p1", name: "Chompa Ovejera" }] : [] }),
}));

const STORES = [
  { id: "T1", name: "KUNCA" },
  { id: "T2", name: "LIVII" },
];

describe("Auditoría › Ficha de cada producto (mockup v19)", () => {
  it("muestra las 7 casillas, el % y cada casilla abre Editar en la pestaña que falta", () => {
    render(<AuditFichaProductos stores={STORES} storeId="" />);
    const card = screen.getByTestId("audit-ficha");
    expect(within(card).getByText("Ficha de cada producto")).toBeInTheDocument();
    expect(within(card).getByText("Lo que le falta a cada producto en venta. Toca una casilla para completarla.")).toBeInTheDocument();
    const row = within(card).getByTestId("ficha-producto-row");
    expect(row).toHaveTextContent("Chompa Ovejera");
    expect(row).toHaveTextContent("KUNCA");
    expect(row).toHaveTextContent("71 %");
    expect(within(row).getByRole("link", { name: "Manual: 1/3 (falta)" })).toHaveAttribute(
      "href",
      "/comercial/ventas-chat/productos?tienda=T1&editar=P1&tab=man",
    );
    expect(within(row).getByRole("link", { name: "Venta: Activo" })).toHaveTextContent("✓ Activo");
  });

  it("con una tienda elegida solo lee esa tienda", () => {
    render(<AuditFichaProductos stores={STORES} storeId="T2" />);
    expect(screen.queryAllByTestId("ficha-producto-row")).toHaveLength(0);
  });
});
