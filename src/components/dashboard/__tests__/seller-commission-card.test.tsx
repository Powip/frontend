import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { commissionOf, SellerCommissionCard } from "../SellerCommissionCard";

const mockGet = jest.fn();
const mockSet = jest.fn();
jest.mock("@/api/Ventas", () => ({
  getSellerCommissions: (...a: unknown[]) => mockGet(...a),
  setSellerCommission: (...a: unknown[]) => mockSet(...a),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "co-1" } } }),
}));

const SELLERS = [
  { sellerId: "u1", sellerName: "Ana", totalSales: 1000 },
  { sellerId: "u2", sellerName: "Beto", totalSales: 500 },
];

describe("commissionOf", () => {
  it("sin porcentaje es null; con porcentaje es ventas × % a 2 decimales", () => {
    expect(commissionOf(1000, undefined)).toBeNull();
    expect(commissionOf(1000, 5)).toBe(50);
    expect(commissionOf(1234.56, 3.5)).toBe(43.21);
    expect(commissionOf(500, 0)).toBe(0);
  });
});

describe("SellerCommissionCard", () => {
  beforeEach(() => {
    mockGet.mockReset().mockResolvedValue([{ sellerKey: "u1", sellerName: "Ana", percent: 5 }]);
    mockSet.mockReset().mockResolvedValue({});
  });

  it("cerrada por defecto: no pide nada", () => {
    render(<SellerCommissionCard sellers={SELLERS} fromDate="2026-12-01" toDate="2026-12-03" />);
    expect(mockGet).not.toHaveBeenCalled();
    expect(screen.queryByText("Ventas válidas")).toBeNull();
  });

  it("abierta: comisión solo para quien tiene porcentaje", async () => {
    render(<SellerCommissionCard sellers={SELLERS} fromDate="2026-12-01" toDate="2026-12-03" />);
    fireEvent.click(screen.getByText("Ver y configurar"));
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith("co-1"));
    await waitFor(() =>
      expect(screen.getByTestId("commission-row-u1").textContent).toMatch(/50[.,]00/),
    );
    expect(screen.getByTestId("commission-row-u2").textContent).toContain("—");
  });

  it("guardar manda el porcentaje y vaciarlo manda null", async () => {
    render(<SellerCommissionCard sellers={SELLERS} fromDate="2026-12-01" toDate="2026-12-03" />);
    fireEvent.click(screen.getByText("Ver y configurar"));
    const input = await screen.findByLabelText("Porcentaje de comisión de Beto");
    fireEvent.change(input, { target: { value: "7,5" } });
    fireEvent.click(screen.getAllByText("Guardar")[1]);
    await waitFor(() =>
      expect(mockSet).toHaveBeenCalledWith("co-1", {
        sellerId: "u2",
        sellerName: "Beto",
        percent: 7.5,
      }),
    );
    const ana = screen.getByLabelText("Porcentaje de comisión de Ana");
    fireEvent.change(ana, { target: { value: "" } });
    fireEvent.click(screen.getAllByText("Guardar")[0]);
    await waitFor(() =>
      expect(mockSet).toHaveBeenCalledWith("co-1", {
        sellerId: "u1",
        sellerName: "Ana",
        percent: null,
      }),
    );
  });

  it("rechaza porcentajes fuera de 0-100", async () => {
    render(<SellerCommissionCard sellers={SELLERS} fromDate="2026-12-01" toDate="2026-12-03" />);
    fireEvent.click(screen.getByText("Ver y configurar"));
    const input = await screen.findByLabelText("Porcentaje de comisión de Beto");
    fireEvent.change(input, { target: { value: "150" } });
    fireEvent.click(screen.getAllByText("Guardar")[1]);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mockSet).not.toHaveBeenCalled();
  });
});
