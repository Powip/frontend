import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import ProductRemovalActions from "@/components/catalog/ficha/ProductRemovalActions";
import { checkProductRemoval, deleteProduct, setProductArchived } from "@/services/productRemovalService";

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

beforeEach(() => jest.clearAllMocks());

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
