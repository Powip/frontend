import React from "react";
import { render, screen } from "@testing-library/react";
import { FichaManual, FichaPacksRv } from "@/components/ventas-chat/FichaV19";
import type { Sheet } from "@/types/crmContent";

jest.mock("next/link", () => ({ __esModule: true, default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
let manual: Record<string, unknown> | undefined;
let rows: unknown[] = [];
jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useProductManual: () => ({ data: manual, isLoading: false }),
  useByProduct: () => ({ data: rows }),
}));

const base = { howToUse: "Aplicar de noche", composition: "", care: "", sizeGuide: "", warnings: "", hasSizes: false, updatedByName: null, updatedAt: null };

describe("Ficha de venta: secciones del mockup v19", () => {
  it("manual incompleto muestra «Falta manual» y el enlace solo al que edita", () => {
    manual = { ...base, complete: false };
    const { rerender } = render(<FichaManual productId="p1" canEdit storeId="s1" />);
    expect(screen.getByText("Falta manual")).toBeInTheDocument();
    expect(screen.getByText("Aplicar de noche")).toBeInTheDocument();
    expect(screen.queryByText("Guía de tallas o medidas")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar el manual en Productos en venta" })).toHaveAttribute(
      "href",
      "/comercial/ventas-chat/productos?tienda=s1&editar=p1&tab=man",
    );
    rerender(<FichaManual productId="p1" canEdit={false} storeId="s1" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("manual completo no muestra «Falta manual»", () => {
    manual = { ...base, composition: "Algodón", care: "A mano", complete: true };
    render(<FichaManual productId="p1" canEdit={false} storeId="s1" />);
    expect(screen.queryByText("Falta manual")).not.toBeInTheDocument();
  });

  it("packs y rompe visto del producto", () => {
    rows = [{ productId: "P1", rompeVisto: { active: true, chips: ["Precio · 10%"] } }];
    render(<FichaPacksRv sheet={{ coreProductId: "p1", storeId: "s1", offers: "2x S/ 99" } as unknown as Sheet} />);
    expect(screen.getByText("2x S/ 99")).toBeInTheDocument();
    expect(screen.getByText("Precio · 10%")).toBeInTheDocument();
  });
});
