import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import ProductRemovalActions from "@/components/catalog/ficha/ProductRemovalActions";
import { checkProductRemoval, checkProductRetirement, deleteProduct, retireProduct, setProductArchived, type ProductRetirementCheck } from "@/services/productRemovalService";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, back: jest.fn() }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/services/productRemovalService", () => {
  const actual = jest.requireActual("@/services/productRemovalService");
  return {
    ...actual,
    checkProductRemoval: jest.fn(),
    deleteProduct: jest.fn(),
    setProductArchived: jest.fn(),
    checkProductRetirement: jest.fn(),
    retireProduct: jest.fn(),
  };
});

const SALES = [{ key: "orders", label: "Pedidos o ventas", count: 3 }, { key: "stock", label: "Stock en almacén", count: 1 }];

const conflict = (body: unknown) =>
  new AxiosError("409", "ERR", undefined, undefined, { status: 409, statusText: "Conflict", headers: {}, config: { headers: new AxiosHeaders() }, data: body });

const renderProduct = (archived = false) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProductRemovalActions productId="p1" productName="DRESS GALA" archived={archived} variantCount={1} />
    </QueryClientProvider>,
  );

// Por defecto, un backend que todavía no tiene la baja de stock (404 → null): el diálogo queda como antes.
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(checkProductRetirement).mockResolvedValue(null);
});

describe("ProductRemovalActions (item 235)", () => {
  it("sin historial: confirma y borra para siempre, luego vuelve al catálogo", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "delete", reasons: [], archived: false });
    jest.mocked(deleteProduct).mockResolvedValue();
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    expect(await screen.findByText(/Se borrará por completo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Archivar producto/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar para siempre/ }));
    await waitFor(() => expect(deleteProduct).toHaveBeenCalledWith("p1"));
    expect(push).toHaveBeenCalledWith("/productos");
    expect(toast.success).toHaveBeenCalled();
  });

  it("con historial: explica por qué y solo ofrece archivar", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "archive", reasons: SALES, archived: false });
    jest.mocked(setProductArchived).mockResolvedValue();
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    expect(await screen.findByText(/No se puede eliminar porque tiene datos guardados/)).toBeInTheDocument();
    expect(screen.getByText("Pedidos o ventas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar para siempre/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Archivar producto/ }));
    await waitFor(() => expect(setProductArchived).toHaveBeenCalledWith("p1", true));
    expect(deleteProduct).not.toHaveBeenCalled();
  });

  it("si alguien vende entre la revisión y el borrado, el 409 pasa a archivar", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "delete", reasons: [], archived: false });
    jest.mocked(deleteProduct).mockRejectedValue(conflict({ code: "HAS_HISTORY", message: "tiene historial", reasons: SALES }));
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Eliminar para siempre/ }));
    expect(await screen.findByRole("button", { name: /Archivar producto/ })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("serie o IMEI con unidades: muestra el motivo y ofrece archivar", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "archive", reasons: [{ key: "units", label: "Unidades con serie o IMEI", count: 1 }], archived: false });
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    expect(await screen.findByText("Unidades con serie o IMEI")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archivar producto/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar para siempre/ })).not.toBeInTheDocument();
  });

  it("409 sin motivos (la base frenó el borrado): muestra el aviso y ofrece archivar", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "delete", reasons: [], archived: false });
    jest.mocked(deleteProduct).mockRejectedValue(conflict({ code: "HAS_HISTORY", message: "Mientras lo eliminábamos se registró un movimiento", reasons: [] }));
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Eliminar para siempre/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Mientras lo eliminábamos/);
    expect(screen.queryByText("Tiene:")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archivar producto/ })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("si la revisión falla no ofrece borrar y deja reintentar", async () => {
    jest.mocked(checkProductRemoval).mockRejectedValue(new Error("No pudimos revisar el historial"));
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar para siempre/ })).not.toBeInTheDocument();
  });

  it("un producto archivado se puede reactivar", async () => {
    jest.mocked(setProductArchived).mockResolvedValue();
    renderProduct(true);
    await userEvent.click(screen.getByRole("button", { name: /Reactivar/ }));
    await waitFor(() => expect(setProductArchived).toHaveBeenCalledWith("p1", false));
  });
});

describe("ProductRemovalActions — dar de baja el stock", () => {
  const order = (n: number, over: Partial<ProductRetirementCheck["orders"][number]> = {}) => ({
    orderId: `o${n}`, orderNumber: `ORD-${n}`, status: "PENDIENTE", payment: "sin_pago" as const, shipped: false, units: 1, blocks: false, legacy: false, ...over,
  });
  const retirement = (over: Partial<ProductRetirementCheck> = {}): ProductRetirementCheck => ({
    physical: 37, reserved: 2, unexplainedReserved: 0, orders: [], blockers: [], canRetire: true,
    stock: [{ inventoryId: "w1", inventoryName: "Central", variantId: "v1", physical: 37, reserved: 2, unexplained: 0 }], ...over,
  });
  const open = async (check: ProductRetirementCheck, archived = false) => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "archive", reasons: SALES, archived });
    jest.mocked(checkProductRetirement).mockResolvedValue(check);
    renderProduct(archived);
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    await screen.findByText(/37 u en físico/);
  };

  it("sin pedidos: muestra las unidades reales y da de baja y archiva de una vez", async () => {
    jest.mocked(retireProduct).mockResolvedValue({ pendingApproval: false });
    await open(retirement({ reserved: 0 }));
    expect(screen.queryByText("Stock en almacén")).not.toBeInTheDocument(); // no se confunde el conteo de ítems con unidades
    await userEvent.click(screen.getByRole("button", { name: "Dar de baja el stock y archivar" }));
    await waitFor(() => expect(retireProduct).toHaveBeenCalledWith("p1", []));
    expect(setProductArchived).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalled();
  });

  it("con pedidos sin pagos: hay que confirmar que se liberan; los viejos se muestran pero no se mandan", async () => {
    jest.mocked(retireProduct).mockResolvedValue({ pendingApproval: false });
    await open(retirement({ orders: [order(1), order(2), order(3, { legacy: true })] }));
    const button = screen.getByRole("button", { name: "Dar de baja el stock y archivar" });
    expect(button).toBeDisabled();
    expect(screen.getByText(/ORD-1/)).toBeInTheDocument();
    expect(screen.getByText(/también la de sus otros productos/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /Liberar 2 pedidos sin pagos/ }));
    await userEvent.click(button);
    await waitFor(() => expect(retireProduct).toHaveBeenCalledWith("p1", ["o1", "o2"]));
  });

  it("con un pedido pagado, parcial o en camino: dice cuáles son y no deja dar de baja, pero sí archivar", async () => {
    await open(retirement({ canRetire: false, orders: [
      order(1), order(7, { payment: "parcial", blocks: true }), order(8, { payment: "por_validar", blocks: true }), order(9, { shipped: true, blocks: true }),
    ] }));
    expect(screen.getByText(/ORD-7/)).toHaveTextContent("ORD-7 · pago parcial");
    expect(screen.getByText(/ORD-8/)).toHaveTextContent("ORD-8 · pago por validar");
    expect(screen.getByText(/ORD-9/)).toHaveTextContent("ORD-9 · en guía o en camino");
    expect(screen.queryByText(/ORD-1\b/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Dar de baja/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archivar producto/ })).toBeInTheDocument();
  });

  it("ya archivado con stock: se puede dar de baja lo que quedó", async () => {
    jest.mocked(retireProduct).mockResolvedValue({ pendingApproval: true });
    await open(retirement({ reserved: 0 }), true);
    await userEvent.click(screen.getByRole("button", { name: "Dar de baja el stock" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/Administrador/)));
  });

  it("si los pedidos cambiaron mientras tanto, avisa y vuelve a revisar", async () => {
    jest.mocked(retireProduct).mockRejectedValue(conflict({ code: "BAJA_CAMBIO", message: "Los pedidos o el stock del producto cambiaron." }));
    await open(retirement({ reserved: 0 }));
    await userEvent.click(screen.getByRole("button", { name: "Dar de baja el stock y archivar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/cambiaron/)));
    await waitFor(() => expect(checkProductRetirement).toHaveBeenCalledTimes(2));
  });

  it("si no se pudo revisar el stock, lo dice y deja archivar como antes", async () => {
    jest.mocked(checkProductRemoval).mockResolvedValue({ mode: "archive", reasons: SALES, archived: false });
    jest.mocked(checkProductRetirement).mockRejectedValue(new Error("caído"));
    renderProduct();
    await userEvent.click(screen.getByRole("button", { name: /Eliminar producto/ }));
    expect(await screen.findByText(/No pudimos revisar el stock/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Archivar producto/ })).toBeInTheDocument();
  });
});
