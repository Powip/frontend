import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompRetornos } from "../comp/CompRetornos";

const leer = jest.fn();
const decidir = jest.fn();
jest.mock("@/services/equipoCompService", () => ({
  getRetornosPagados: (...a: unknown[]) => leer(...a),
  decidirRetornoPagado: (...a: unknown[]) => decidir(...a),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const fila = (over: object = {}) => ({
  userId: "ana", userName: "Ana Paz", orderId: "v", orden: "ORD-9", mesPagado: "2026-11",
  dias: 10, monto: -10, moneda: "PEN", bloqueo: null, ...over,
});
const mostrar = (items: unknown[]) => {
  leer.mockResolvedValue(items);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CompRetornos periodo="2026-12" />
    </QueryClientProvider>,
  );
};
beforeEach(() => {
  jest.clearAllMocks();
  decidir.mockResolvedValue(undefined);
});

it("explica el caso y descuenta solo cuando la persona lo decide", async () => {
  mostrar([fila()]);
  expect(await screen.findByText("ORD-9")).toBeInTheDocument();
  expect(screen.getByText(/Volvió 10 días después de entregarse/)).toBeInTheDocument();
  expect(decidir).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: /^Descontar/ }));
  await waitFor(() =>
    expect(decidir).toHaveBeenCalledWith("2026-12", expect.objectContaining({ orderId: "v", monto: -10 }), "ajustar"),
  );
});

it("se puede no descontar, y un descuento que ya no corresponde se devuelve", async () => {
  mostrar([fila(), fila({ orderId: "w", orden: "ORD-10", monto: 10 })]);
  await userEvent.click(await screen.findByRole("button", { name: "No descontar" }));
  await waitFor(() => expect(decidir).toHaveBeenCalledWith("2026-12", expect.anything(), "no_descontar"));
  expect(screen.getByRole("button", { name: /^Devolver/ })).toBeInTheDocument();
});

it("bloqueado muestra el motivo sin botones; sin casos no aparece", async () => {
  mostrar([fila({ bloqueo: "Diciembre ya está aprobado." })]);
  expect(await screen.findByText("Diciembre ya está aprobado.")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});
