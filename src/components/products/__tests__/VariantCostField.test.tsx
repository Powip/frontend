import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VariantCostField from "@/components/products/VariantCostField";
import { setVariantCosts } from "@/services/purchasesService";

jest.mock("@/services/purchasesService", () => ({ setVariantCosts: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(setVariantCosts).mockImplementation(async ({ items }) => ({
    items: items.map((item) => ({ ...item, previous: null })),
    duplicate: false,
  }));
});

function renderField(props: Partial<React.ComponentProps<typeof VariantCostField>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onSaved = jest.fn();
  const onSubmit = jest.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <QueryClientProvider client={client}>
      <form onSubmit={onSubmit}>
        <VariantCostField variantId="v1" cost={null} canEdit onSaved={onSaved} {...props} />
      </form>
    </QueryClientProvider>,
  );
  return { client, onSaved, onSubmit };
}
const field = () => screen.getByTestId("variant-cost-v1");

describe("VariantCostField", () => {
  it.each([
    [undefined, "…"],
    [null, "Sin costo"],
    [30.5932, "S/ 30.5932"],
  ])("con costo %s muestra «%s»", (cost, text) => {
    renderField({ cost });
    expect(field()).toHaveTextContent(`Costo promedio sin IGV:${text}`);
  });

  it("quien no edita solo lo ve", () => {
    renderField({ canEdit: false });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("guardar avisa a las otras pantallas que el costo cambió", async () => {
    const user = userEvent.setup();
    const { client, onSaved } = renderField();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await user.click(screen.getByRole("button", { name: "Cargar costo promedio" }));
    await user.type(screen.getByLabelText("Costo promedio sin IGV"), "30.5932");
    await user.click(screen.getByRole("button", { name: "Guardar costo" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(30.5932));
    expect(setVariantCosts).toHaveBeenCalledWith({ items: [{ variantId: "v1", averageCost: 30.5932 }], reason: "Carga manual desde la ficha", operationId: expect.any(String) });
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["variant-costs"] }));
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["pack-component-costs"] }));
  });

  it("Enter guarda el costo y no envía el formulario del producto", async () => {
    const user = userEvent.setup();
    const { onSaved, onSubmit } = renderField();
    await user.click(screen.getByRole("button", { name: "Cargar costo promedio" }));
    await user.type(screen.getByLabelText("Costo promedio sin IGV"), "9.5{Enter}");
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(9.5));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
