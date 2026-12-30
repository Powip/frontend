import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VariantCostField from "@/components/products/VariantCostField";
import { setVariantCosts } from "@/services/purchasesService";
import { getInventoryRules } from "@/services/warehousesService";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", company: { id: "c1" } } }) }));
jest.mock("@/services/purchasesService", () => ({ setVariantCosts: jest.fn() }));
jest.mock("@/services/warehousesService", () => ({ getInventoryRules: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOTE = "Costo escrito al crear. Falta registrarlo en Inventario.";

beforeAll(() => {
  // Los botones «Con IGV / Sin IGV» (Radix) dentro de un formulario lo necesitan y jsdom no lo trae.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getInventoryRules).mockResolvedValue({ igvAffected: true } as never);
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
  it("sin promedio muestra el costo escrito al crear, con su nota y «Registrar»", () => {
    renderField({ writtenCost: 36.1 });
    expect(field()).toHaveTextContent(/S\/\s36\.10/);
    expect(field()).not.toHaveTextContent("sin IGV");
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar" })).toBeInTheDocument();
  });

  it("con promedio muestra solo el promedio", () => {
    renderField({ cost: 30.5932, writtenCost: 36.1 });
    expect(field()).toHaveTextContent(/Costo promedio sin IGV:\s*S\/\s30\.5932/);
    expect(field()).not.toHaveTextContent("36.10");
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("mientras carga no muestra el costo escrito; sin ninguno, «Sin costo»", () => {
    renderField({ cost: undefined, writtenCost: 36.1 });
    expect(field()).toHaveTextContent("…");
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("sin costo escrito sigue «Sin costo»", () => {
    renderField({ writtenCost: null });
    expect(field()).toHaveTextContent("Sin costo");
  });

  it("quien no edita ve el costo escrito y la nota, sin «Registrar»", () => {
    renderField({ writtenCost: 36.1, canEdit: false });
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["Con IGV", 30.5932],
    ["Sin IGV", 36.1],
  ])("«Registrar» con «%s» guarda %s sin IGV", async (option, averageCost) => {
    const user = userEvent.setup();
    const { client, onSaved } = renderField({ writtenCost: 36.1 });
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await user.click(screen.getByRole("button", { name: "Registrar" }));
    expect(screen.getByLabelText("Costo")).toHaveValue("36.10");
    await user.click(screen.getByRole("radio", { name: option }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Guardar costo" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Guardar costo" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(averageCost));
    expect(setVariantCosts).toHaveBeenCalledWith(expect.objectContaining({ items: [{ variantId: "v1", averageCost }], operationId: expect.any(String) }));
    // Las otras pantallas no se quedan con el costo viejo en caché.
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["variant-costs"] }));
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["pack-component-costs"] }));
  });

  it("empresa no afecta: no pregunta y guarda lo escrito", async () => {
    jest.mocked(getInventoryRules).mockResolvedValue({ igvAffected: false } as never);
    const user = userEvent.setup();
    const { onSaved } = renderField({ writtenCost: 36.1 });
    await user.click(screen.getByRole("button", { name: "Registrar" }));
    await waitFor(() => expect(screen.queryByRole("radio")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Guardar costo" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(36.1));
  });

  it("si no se sabe si la empresa está afecta, no quita el IGV a ciegas: pide reintentar", async () => {
    jest.mocked(getInventoryRules).mockRejectedValueOnce(new Error("503"));
    const user = userEvent.setup();
    renderField({ writtenCost: 36.1 });
    await user.click(screen.getByRole("button", { name: "Registrar" }));
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Guardar costo" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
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
