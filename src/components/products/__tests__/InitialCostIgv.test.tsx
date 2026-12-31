import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InitialCostIgv } from "../InitialCostIgv";
import { getInventoryRules } from "@/services/warehousesService";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "company-a" }, accessToken: "token" } }) }));
jest.mock("@/services/warehousesService", () => ({ getInventoryRules: jest.fn() }));

const rules = (igvAffected: boolean) => ({ releaseAfterDays: null, pickingRequired: false, igvAffected, allowPurchaseToCourier: false });

function show(props: Partial<React.ComponentProps<typeof InitialCostIgv>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onChange = jest.fn();
  const view = render(
    <QueryClientProvider client={client}>
      <InitialCostIgv includesIgv onChange={onChange} cost={36.1} {...props} />
    </QueryClientProvider>,
  );
  return { ...view, onChange };
}

describe("InitialCostIgv", () => {
  beforeEach(() => jest.clearAllMocks());

  it("pregunta por el IGV y muestra el costo que se verá en Inventario", async () => {
    jest.mocked(getInventoryRules).mockResolvedValue(rules(true));
    const { onChange } = show();
    expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
    expect(screen.getByText(/En Inventario se verá S\/\s30\.59 \(sin IGV\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Sin IGV" }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("sin costo escrito no muestra el valor", () => {
    jest.mocked(getInventoryRules).mockResolvedValue(rules(true));
    show({ cost: null });
    expect(screen.queryByText(/En Inventario se verá/)).not.toBeInTheDocument();
  });

  it("no pregunta si la empresa no está afecta al IGV", async () => {
    jest.mocked(getInventoryRules).mockResolvedValue(rules(false));
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("si las reglas no se pueden leer, sigue preguntando", async () => {
    jest.mocked(getInventoryRules).mockRejectedValue(new Error("503"));
    show();
    await waitFor(() => expect(getInventoryRules).toHaveBeenCalled());
    expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
  });
});
