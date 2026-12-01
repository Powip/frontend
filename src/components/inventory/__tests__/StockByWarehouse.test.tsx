import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BusinessInventoryItem } from "@/services/businessInventoryItemsService";
import { StockByWarehouse } from "../StockBoard";
import { filterStockVariants } from "../stockView";

const INVENTORY = { id: "inv-1", name: "Principal", storeId: "s1" };
const item = (n: number): BusinessInventoryItem => ({
  inventoryItemId: `ii-${n}`, productId: `p-${n}`, variantId: `v-${n}`, productName: `Producto ${String(n).padStart(3, "0")}`, sku: `SKU-${n}`, price: 0,
  availableStock: 1, physicalStock: 1, inventoryId: "inv-1", inventoryName: "Principal", storeId: "s1",
});
const variants = (count: number) =>
  filterStockVariants(Array.from({ length: count }, (_, n) => item(n + 1)), { search: "", storeId: "all", inventoryId: "all", status: "all" });
const board = (count: number) => <StockByWarehouse variants={variants(count)} inventories={[INVENTORY]} isLoading={false} />;
const rows = () => within(screen.getByRole("region", { name: "Almacén Principal" })).getAllByText(/^Producto \d/);

describe("Stock › Por almacén", () => {
  it("con muchos SKU dibuja 100 y el resto al pedirlo, pero el resumen cuenta todos", async () => {
    render(board(250));
    expect(rows()).toHaveLength(100);
    expect(screen.getByText(/250 SKU · 250 físico · 0 reservado · 250 disponible/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mostrar 100 más (quedan 150)" }));
    expect(rows()).toHaveLength(200);
    await userEvent.click(screen.getByRole("button", { name: "Mostrar 50 más (quedan 50)" }));
    expect(rows()).toHaveLength(250);
    expect(screen.queryByRole("button", { name: /^Mostrar/ })).not.toBeInTheDocument();
  });

  it("con 100 o menos no hay botón", () => {
    render(board(100));
    expect(rows()).toHaveLength(100);
    expect(screen.queryByRole("button", { name: /^Mostrar/ })).not.toBeInTheDocument();
  });
});
