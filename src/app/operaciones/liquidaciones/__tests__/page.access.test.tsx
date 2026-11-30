import { render, screen } from "@testing-library/react";
import LiquidacionesPage from "../page";

let finance = true;
let ops = false;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "company" }, user: { id: "finance-user", role: "CONTADOR" } },
    hasPermission: (permission: string) => finance && permission === "VIEW_FINANCES",
  }),
}));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: (permission: string) => ops && permission === "OPS_MANAGE_LIQUIDACIONES" }),
  OPS_PERMISSIONS: { MANAGE_LIQUIDACIONES: "OPS_MANAGE_LIQUIDACIONES" },
}));
jest.mock("@/components/liquidaciones-courier/LiquidacionesCourierView", () => ({
  LiquidacionesCourierView: ({ companyId }: { companyId: string }) => <div>Liquidaciones de {companyId}</div>,
}));

it("Finanzas entra a las liquidaciones de su empresa", () => {
  finance = true;
  ops = false;
  render(<LiquidacionesPage />);
  expect(screen.getByText("Liquidaciones de company")).toBeInTheDocument();
});
it("Operaciones con «Gestionar liquidaciones» también entra", () => {
  finance = false;
  ops = true;
  render(<LiquidacionesPage />);
  expect(screen.getByText("Liquidaciones de company")).toBeInTheDocument();
});
it("sin Finanzas ni Operaciones no pide datos", () => {
  finance = false;
  ops = false;
  render(<LiquidacionesPage />);
  expect(screen.getByText("No tienes acceso a Liquidaciones")).toBeInTheDocument();
});
