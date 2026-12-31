import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { fn } from "storybook/test";
import { AuthContext } from "../../../contexts/AuthContext";
import { count, countLine } from "../__tests__/fixtures";
import CountSheet from "./CountSheet";

const session = {
  auth: {
    accessToken: "storybook-token",
    user: { id: "user-1", email: "demo@powip.test", role: "ADMINISTRADOR", permissions: [] },
    company: { id: "company-1", name: "Powip Demo" },
  },
} as never;

const lines = [
  countLine("l-1", "Polo oversize negro talla M", { sku: "POL-M-NEG", systemInitial: 10, movementsDuring: -2, expected: 8, counted: 5, difference: -3, differenceValue: -90, withinTolerance: false, outWithoutDispatch: 3 }),
  countLine("l-2", "Gorra clásica", { sku: "GOR-01", systemInitial: 3, movementsDuring: 0, expected: 3, counted: 3, difference: 0, withinTolerance: true, outWithoutDispatch: 0 }),
];
const handler = (overrides: Parameters<typeof count>[0]) => ({
  msw: { handlers: [http.get("*/stock-counts/:id", () => HttpResponse.json(count({ lines, ...overrides })))] },
});

const meta = {
  title: "Inventario/CountSheet",
  component: CountSheet,
  decorators: [
    (Story) => (
      <AuthContext.Provider value={session}>
        <Story />
      </AuthContext.Provider>
    ),
  ],
  parameters: { layout: "padded" },
  args: { companyId: "company-1", countId: "ct-1", warehouseName: "Almacén principal", courierWarehouse: false, onChanged: fn(), onClose: fn() },
} satisfies Meta<typeof CountSheet>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PorValidar: Story = { parameters: handler({ status: "por_validar", blind: false }) };

export const CiegoEnCurso: Story = { parameters: handler({ status: "en_curso", blind: true }) };
