import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BulkRemovalDialog, { reasonSummary } from "@/components/catalog/BulkRemovalDialog";
import type { BulkRemovalResult } from "@/services/productRemovalService";

const SALES = [{ key: "sales", label: "Pedidos o ventas", count: 9 }];
const names = new Map([["a", "Polo azul"], ["b", "Gorra"]]);

describe("BulkRemovalDialog (FEAT-46 T5)", () => {
  it("elimina por tandas, explica los que no y ofrece archivarlos", async () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const run = jest.fn(async (chunk: string[], action: string): Promise<BulkRemovalResult[]> =>
      chunk.map((id) => (action === "delete" && id === "b" ? { id, ok: false, message: "Tiene ventas", reasons: SALES } : { id, ok: true })));
    const onDone = jest.fn();
    render(<BulkRemovalDialog action="delete" productIds={ids} productName={names} onClose={jest.fn()} onDone={onDone} run={run} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar 6 productos" }));
    expect(await screen.findByText(/5 productos eliminados/)).toBeInTheDocument();
    expect(run.mock.calls.map(([chunk]) => chunk.length)).toEqual([5, 1]);
    expect(onDone).toHaveBeenLastCalledWith(["a", "c", "d", "e", "f"]);
    expect(screen.getByText("Pedidos o ventas")).toBeInTheDocument();
    expect(screen.getByText("Gorra")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Archivar ese producto" }));
    expect(await screen.findByText(/1 producto archivado/)).toBeInTheDocument();
    expect(run).toHaveBeenLastCalledWith(["b"], "archive");
  });

  it("si una tanda falla, sigue y no ofrece archivar lo que no se pudo revisar", async () => {
    const run = jest.fn().mockRejectedValue(new Error("sin red"));
    const onDone = jest.fn();
    render(<BulkRemovalDialog action="delete" productIds={["a"]} productName={names} onClose={jest.fn()} onDone={onDone} run={run} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar 1 producto" }));
    expect(await screen.findByText("1 no se cambió")).toBeInTheDocument();
    expect(onDone).toHaveBeenCalledWith([]);
    expect(screen.queryByRole("button", { name: /^Archivar/ })).not.toBeInTheDocument();
  });

  it("reasonSummary cuenta productos, no registros", () => {
    expect(reasonSummary([{ id: "a", ok: false, reasons: SALES }, { id: "b", ok: false, reasons: SALES }])).toEqual([{ label: "Pedidos o ventas", count: 2 }]);
  });
});
