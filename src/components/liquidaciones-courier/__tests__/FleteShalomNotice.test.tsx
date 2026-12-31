/**
 * Caso Dealer — aviso global «Falta confirmar en Shalom»: lo ve solo quien puede entrar a Liquidaciones, dice
 * cuántos pedidos y por qué, lleva a la pestaña donde se confirman y desaparece cuando no queda ninguno.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import FleteShalomNotice, { FLETE_SHALOM_NOTICE_ROUTE, fleteShalomNoticeKey } from "../FleteShalomNotice";

const mockGet = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args) },
}));
let mockAuth: { company?: { id: string }; user: { role?: string; permissions?: string[]; platformAdmin?: boolean } } | null = null;
let mockFinance = false;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: mockAuth, hasPermission: (p: string) => p === "VIEW_FINANCES" && mockFinance }),
}));

function renderNotice() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <FleteShalomNotice />
    </QueryClientProvider>,
  );
  return { client, ...view };
}

beforeEach(() => {
  mockGet.mockReset();
  mockFinance = false;
  mockAuth = { company: { id: "company-1" }, user: { role: "VENDEDOR", permissions: ["OPS_MANAGE_LIQUIDACIONES"] } };
});

describe("FleteShalomNotice", () => {
  it("con pedidos sin confirmar: dice cuántos, por qué y lleva a la pestaña de Liquidaciones", async () => {
    mockGet.mockResolvedValue({ data: { pedidos: 5, guias: [{ guideId: "g1", guideNumber: "GE-1", courierName: "Shalom", pedidos: 5 }] } });
    renderNotice();

    const notice = await screen.findByTestId("flete-shalom-notice");
    expect(notice).toHaveTextContent("5 pedidos de Shalom esperan que confirmes que el cliente paga el flete");
    expect(notice).toHaveTextContent("Shalom no recibe ese dato: mientras no lo confirmes, el flete se descuenta como costo de tu negocio.");
    expect(screen.getByRole("link", { name: "Confirmar en Liquidaciones" })).toHaveAttribute("href", FLETE_SHALOM_NOTICE_ROUTE);
    expect(mockGet).toHaveBeenCalledWith(expect.stringMatching(/\/courier-liquidations\/company\/company-1\/flete-cliente\/sin-confirmar$/), expect.anything());
  });

  it("con un solo pedido usa singular", async () => {
    mockGet.mockResolvedValue({ data: { pedidos: 1, guias: [] } });
    renderNotice();
    expect(await screen.findByTestId("flete-shalom-notice")).toHaveTextContent("1 pedido de Shalom espera que confirmes");
  });

  it("con 0 pedidos no muestra nada y al confirmar el último desaparece", async () => {
    mockGet.mockResolvedValue({ data: { pedidos: 2, guias: [] } });
    const { client } = renderNotice();
    await screen.findByTestId("flete-shalom-notice");

    mockGet.mockResolvedValue({ data: { pedidos: 0, guias: [] } });
    await client.invalidateQueries({ queryKey: fleteShalomNoticeKey("company-1") });
    await waitFor(() => expect(screen.queryByTestId("flete-shalom-notice")).not.toBeInTheDocument());
  });

  it("sin permiso de Liquidaciones no consulta ni muestra nada", async () => {
    mockAuth = { company: { id: "company-1" }, user: { role: "VENDEDOR", permissions: ["OPS_VIEW_GUIAS"] } };
    renderNotice();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.queryByTestId("flete-shalom-notice")).not.toBeInTheDocument();
  });

  it("con Finanzas sí consulta aunque no tenga permisos de Operaciones", async () => {
    mockFinance = true;
    mockAuth = { company: { id: "company-1" }, user: { role: "VENDEDOR", permissions: ["OPS_VIEW_GUIAS"] } };
    mockGet.mockResolvedValue({ data: { pedidos: 3, guias: [] } });
    renderNotice();
    expect(await screen.findByTestId("flete-shalom-notice")).toHaveTextContent("3 pedidos");
  });

  it("si el servidor lo rechaza (403 u otro error) no muestra nada", async () => {
    mockGet.mockRejectedValue(Object.assign(new Error("Forbidden"), { response: { status: 403 } }));
    renderNotice();
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByTestId("flete-shalom-notice")).not.toBeInTheDocument();
  });

  it("sin empresa elegida no consulta", async () => {
    mockAuth = { user: { role: "ADMIN", permissions: ["OPS_MANAGE_LIQUIDACIONES"] } };
    renderNotice();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockGet).not.toHaveBeenCalled();
  });
});
