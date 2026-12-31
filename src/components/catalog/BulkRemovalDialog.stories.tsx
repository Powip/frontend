import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import BulkRemovalDialog from "./BulkRemovalDialog";

const ids = Array.from({ length: 24 }, (_, i) => `p${i}`);
const names = new Map(ids.map((id, i) => [id, `Polo oversize modelo ${i + 1}`]));
const run = async (chunk: string[]) => {
  await new Promise((resolve) => setTimeout(resolve, 400));
  return chunk.map((id) => {
    const n = Number(id.slice(1));
    if (n % 4 === 0) return { id, ok: false, reasons: [{ key: "sales", label: "Pedidos o ventas", count: 3 }] };
    if (n % 7 === 0) return { id, ok: false, reasons: [{ key: "stock", label: "Tiene stock, reservas o unidades en tránsito", count: 1 }] };
    return { id, ok: true };
  });
};

const meta: Meta<typeof BulkRemovalDialog> = {
  title: "Productos/Acción masiva",
  component: BulkRemovalDialog,
  args: { productIds: ids, productName: names, onClose: () => undefined, onDone: () => undefined, run },
};
export default meta;

export const Eliminar: StoryObj<typeof BulkRemovalDialog> = { args: { action: "delete" } };
export const Archivar: StoryObj<typeof BulkRemovalDialog> = { args: { action: "archive" } };
