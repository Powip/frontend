import { render, screen } from "@testing-library/react";
import LiquidacionesPage from "../page";

let finance = true;
let ops = false;
let shippingCosts = false;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "company" }, user: { id: "finance-user", role: "CONTADOR" } },
    hasPermission: (permission: string) =>
      (finance && permission === "VIEW_FINANCES") || (shippingCosts && permission === "VIEW_SHIPPING_COSTS"),
  }),
}));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: (permission: string) => ops && permission === "OPS_MANAGE_LIQUIDACIONES" }),
  OPS_PERMISSIONS: { MANAGE_LIQUIDACIONES: "OPS_MANAGE_LIQUIDACIONES" },
}));
jest.mock("@/components/liquidaciones-courier/LiquidacionesCourierView", () => ({
  LiquidacionesCourierView: ({ companyId, canSeeShippingCosts, canEditShippingCosts }: { companyId: string; canSeeShippingCosts?: boolean; canEditShippingCosts?: boolean }) => (
    <div>
      Liquidaciones de {companyId} · costos {canSeeShippingCosts ? "visibles" : "ocultos"} · edición {canEditShippingCosts ? "sí" : "no"}
    </div>
  ),
}));
beforeEach(() => {
  shippingCosts = false;
});

it("Finanzas entra a las liquidaciones de su empresa", () => {
  finance = true;
  ops = false;
  render(<LiquidacionesPage />);
  expect(screen.getByText(/^Liquidaciones de company/)).toBeInTheDocument();
});
it("Operaciones con «Gestionar liquidaciones» también entra", () => {
  finance = false;
  ops = true;
  render(<LiquidacionesPage />);
  expect(screen.getByText(/^Liquidaciones de company/)).toBeInTheDocument();
});
it("sin Finanzas ni Operaciones no pide datos", () => {
  finance = false;
  ops = false;
  render(<LiquidacionesPage />);
  expect(screen.getByText("No tienes acceso a Liquidaciones")).toBeInTheDocument();
});

it("FEAT-39 T5: Finanzas ve y edita el costo de envío por pedido", () => {
  finance = true;
  ops = false;
  render(<LiquidacionesPage />);
  expect(screen.getByText("Liquidaciones de company · costos visibles · edición sí")).toBeInTheDocument();
});
it("FEAT-39 T5: Operaciones sin VIEW_SHIPPING_COSTS edita intentos pero no ve costos; con el permiso, los ve", () => {
  finance = false;
  ops = true;
  const { unmount } = render(<LiquidacionesPage />);
  expect(screen.getByText("Liquidaciones de company · costos ocultos · edición sí")).toBeInTheDocument();
  unmount();
  shippingCosts = true;
  render(<LiquidacionesPage />);
  expect(screen.getByText("Liquidaciones de company · costos visibles · edición sí")).toBeInTheDocument();
});
