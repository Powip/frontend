/**
 * Tests: Compras › Actualizar costos.
 *
 * 1. Administrador: edita un costo, ve el aviso de cambio, revisa (dryRun) y confirma con operationId.
 * 2. Edición masiva: elige líneas, aplica un costo y se copia a todas las elegidas.
 * 3. Mal uso: costo 0, negativo, más de 4 decimales y texto avisan y bloquean el botón.
 * 4. Operaciones no corrige (solo ve); línea sin costo de entrada queda de solo lectura.
 * 5. Rol sin acceso a costos ve un aviso y no se llama al servicio.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  correctPurchaseCosts,
  listPurchaseCostHistory,
  listPurchaseCosts,
  listProductVariants,
  searchProductIdsByVariant,
  type PurchaseCostLine,
} from "@/services/purchasesService";
import UpdateCostsView from "../UpdateCostsView";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => "/compras/actualizar-costos" }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/purchasesService", () => ({
  PURCHASE_COST_MAX_VARIANTS: 200,
  listPurchaseCosts: jest.fn(),
  listPurchaseCostHistory: jest.fn(),
  correctPurchaseCosts: jest.fn(),
  searchProductIdsByVariant: jest.fn(),
  listProductVariants: jest.fn(),
}));

function line(over: Partial<PurchaseCostLine>): PurchaseCostLine {
  return {
    purchaseItemId: "pi-1",
    purchaseId: "p-1",
    purchaseNumber: "CMP-0001",
    origin: "DIRECT",
    receptionNumbers: [],
    supplierName: "Apple Perú",
    receivedAt: "2026-12-10T15:00:00Z",
    variantId: "v-1",
    sku: "IPAD-128",
    productName: "iPad 128",
    attributes: { Color: "Purple" },
    receivedQuantity: 10,
    returnedQuantity: 0,
    entryCost: 100,
    unitPrice: 100,
    pricesIncludeIgv: false,
    changes: 0,
    editable: true,
    blockedReason: null,
    ...over,
  };
}

const lines = [
  line({}),
  line({ purchaseItemId: "pi-2", purchaseId: "p-2", purchaseNumber: "CMP-0002", variantId: "v-2", sku: "IPAD-256", productName: "iPad 256", entryCost: 200 }),
  line({ purchaseItemId: "pi-3", purchaseId: "p-3", purchaseNumber: "CMP-0003", variantId: "v-3", sku: "OLD-1", productName: "Antiguo", entryCost: null, editable: false, blockedReason: "Compra anterior al costo de entrada." }),
];

function loginAs(role: string) {
  jest.mocked(useAuth).mockReturnValue({
    auth: { accessToken: "t", user: { id: "u-1", role, permissions: [] }, company: { id: "c-1", stores: [] } },
  } as unknown as ReturnType<typeof useAuth>);
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UpdateCostsView />
    </QueryClientProvider>,
  );
}

const reviewResult = {
  items: [
    { purchaseItemId: "pi-1", purchaseId: "p-1", purchaseNumber: "CMP-0001", variantId: "v-1", sku: "IPAD-128", productName: "iPad 128", quantity: 10, previousCost: 100, newCost: 120, unchanged: false, averageBefore: 100, averageAfter: 120, averageKept: false },
  ],
  variants: [{ variantId: "v-1", sku: "IPAD-128", averageBefore: 100, averageAfter: 120 }],
  duplicate: false,
  dryRun: true,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(listPurchaseCosts).mockResolvedValue({ items: lines, total: 3, page: 1, limit: 50 });
  jest.mocked(listPurchaseCostHistory).mockResolvedValue([]);
  jest.mocked(searchProductIdsByVariant).mockResolvedValue([]);
  jest.mocked(listProductVariants).mockResolvedValue([]);
  jest.mocked(correctPurchaseCosts).mockImplementation(async (body) => ({ ...reviewResult, dryRun: body.dryRun === true }));
});

const costBox = (name: string) => screen.getByLabelText(`Nuevo costo de ${name}`) as HTMLInputElement;
const updateButton = () => screen.getByRole("button", { name: /^Actualizar costos/ });

describe("Actualizar costos", () => {
  it("Administrador: edita un costo, revisa (dryRun) y confirma con operationId", async () => {
    loginAs("ADMIN");
    setup();
    await screen.findByText("CMP-0001");
    expect(updateButton()).toBeDisabled();
    fireEvent.change(costBox("iPad 128 en CMP-0001"), { target: { value: "120" } });
    expect(updateButton()).toBeEnabled();
    expect(screen.getByTestId("costs-pending")).toHaveTextContent(/1 línea con cambio/);
    fireEvent.click(updateButton());
    const dialog = await screen.findByRole("dialog");
    expect(correctPurchaseCosts).toHaveBeenCalledWith({ items: [{ purchaseItemId: "pi-1", newCost: 120 }], dryRun: true });
    expect(within(dialog).getByTestId("costs-review-averages")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "Factura distinta" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar y actualizar" }));
    await waitFor(() => expect(correctPurchaseCosts).toHaveBeenCalledTimes(2));
    const real = jest.mocked(correctPurchaseCosts).mock.calls[1][0];
    expect(real.items).toEqual([{ purchaseItemId: "pi-1", newCost: 120 }]);
    expect(real.reason).toBe("Factura distinta");
    expect(typeof real.operationId).toBe("string");
    expect(real.dryRun).toBeUndefined();
  });

  it("edición masiva: aplica un costo a las líneas elegidas; la línea sin costo de entrada no se puede elegir", async () => {
    loginAs("ADMIN");
    setup();
    await screen.findByText("CMP-0001");
    expect(screen.getByLabelText("Elegir Antiguo de CMP-0003")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Elegir todas las líneas"));
    expect(screen.getByText("2 de 2 elegidas")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Aplicar costo/), { target: { value: "150.5" } });
    fireEvent.click(screen.getByRole("button", { name: /^Aplicar a 2/ }));
    expect(costBox("iPad 128 en CMP-0001")).toHaveValue("150.5");
    expect(costBox("iPad 256 en CMP-0002")).toHaveValue("150.5");
    expect(screen.getByTestId("costs-pending")).toHaveTextContent(/2 líneas con cambio/);
  });

  it("mal uso: 0, negativo, 5 decimales y texto avisan y bloquean el botón", async () => {
    loginAs("ADMIN");
    setup();
    await screen.findByText("CMP-0001");
    const box = costBox("iPad 128 en CMP-0001");
    for (const [value, message] of [
      ["0", "El costo tiene que ser mayor que 0."],
      ["-3", "El costo no puede ser negativo."],
      ["1.12345", "Máximo 4 decimales."],
      ["abc", "Escribe solo números (ej. 45.50)."],
    ] as const) {
      fireEvent.change(box, { target: { value } });
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(updateButton()).toBeDisabled();
    }
    // Aplicar masivo con valor inválido tampoco escribe nada.
    fireEvent.click(screen.getByLabelText("Elegir todas las líneas"));
    fireEvent.change(screen.getByLabelText(/Aplicar costo/), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: /^Aplicar a/ }));
    expect(await screen.findByText("El costo no puede ser negativo.", { selector: "p[role=alert]" })).toBeInTheDocument();
    expect(correctPurchaseCosts).not.toHaveBeenCalled();
  });

  it("Operaciones solo mira: sin cajas de edición ni botón de actualizar", async () => {
    loginAs("OPERACIONES");
    setup();
    await screen.findByText("CMP-0001");
    expect(screen.getByText(/Solo el Administrador puede corregir costos/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nuevo costo de/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Actualizar costos/ })).not.toBeInTheDocument();
  });

  it("un rol sin acceso a costos ve el aviso y no se consulta nada", async () => {
    loginAs("VENTAS");
    setup();
    expect(await screen.findByText(/no ve costos/)).toBeInTheDocument();
    expect(listPurchaseCosts).not.toHaveBeenCalled();
  });
});
