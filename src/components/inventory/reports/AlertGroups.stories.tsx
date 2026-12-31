import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { alertGroups } from "../../../lib/reports/alerts";
import AlertGroups from "./AlertGroups";

const variant = (n: number, productName: string, sku: string) => ({ inventoryId: "w1", inventoryName: "Almacén principal", variantId: `v${n}`, productId: `p${n}`, productName, sku, attributes: { Talla: "M", Color: "Negro" } });

const groups = alertGroups(
  {
    generatedAt: "2026-12-31T12:00:00Z",
    total: 12,
    alerts: [
      { type: "stock_negativo", enabled: true, count: 1, items: [{ ...variant(1, "Polo oversize", "POL-M-NEG"), physical: -4, reserved: 0, available: -4 }] },
      { type: "vendido_sin_stock", enabled: true, count: 5, items: [1, 2, 3, 4, 5].map((n) => ({ ...variant(n, `Aretes de plata modelo ${n}`, `ARE-${n}`), physical: 0, reserved: n, available: -n })) },
      { type: "pedidos_trabados", enabled: true, count: 1, items: [{ orderId: "o1", orderNumber: "ORD-150001", orderStatus: "ENTREGADO", inventoryId: "w1", since: null, ageDays: 3 }] },
      { type: "archivados_con_stock", enabled: true, count: 1, items: [{ ...variant(6, "Gorra clásica", "GOR-01"), physical: 6, reserved: 1, available: 5 }] },
      { type: "sin_costo", enabled: true, informative: true, count: 45, items: [{ ...variant(7, "Casaca impermeable", "CAS-07"), quantity: 12 }] },
      { type: "sku_repetido", enabled: true, informative: true, count: 9, items: [] },
    ],
  },
  { warehouseName: () => "Almacén principal" },
);

const meta = {
  title: "Inventario/AlertGroups",
  component: AlertGroups,
  parameters: { layout: "padded" },
  args: { groups, onRetry: fn() },
} satisfies Meta<typeof AlertGroups>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Todas: Story = {};

export const Reintentando: Story = { args: { retryingId: "o1" } };

export const SinAlertas: Story = { args: { groups: [] } };
