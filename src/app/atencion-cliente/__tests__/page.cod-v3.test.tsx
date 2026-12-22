import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { contexto } from "@/components/atencion-cliente/cod-v3/__tests__/fixtures";
import { useContextoCod } from "@/hooks/useCod";
import AtencionClientePage from "../page";

jest.mock("@/hooks/useCod", () => ({ useContextoCod: jest.fn() }));
jest.mock("@/components/atencion-cliente/cod-v3/CodV3View", () => ({
  CodV3View: ({ onOtrasColas }: { onOtrasColas: () => void }) => <button type="button" onClick={onOtrasColas}>COD v3 · otras colas</button>,
}));
jest.mock("../AtencionClienteClasica", () => ({ AtencionClienteClasica: () => <p>Pantalla de siempre</p> }));
jest.mock("@/components/orders/OrderDetailModal", () => ({
  OrderDetailModalProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useOrderDetailModal: () => ({ openOrderDetail: jest.fn() }),
}));

afterEach(() => window.history.replaceState(null, "", "/"));

it("sin v3 (o si no responde) se ve la pantalla de siempre", () => {
  jest.mocked(useContextoCod).mockReturnValue(null);
  render(<AtencionClientePage />);
  expect(screen.getByText("Pantalla de siempre")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Volver a Gestión COD" })).not.toBeInTheDocument();
});

it("con v3 abre Gestión COD, y deja ir a las otras colas y volver", async () => {
  jest.mocked(useContextoCod).mockReturnValue(contexto("asesora"));
  render(<AtencionClientePage />);
  const user = userEvent.setup();
  expect(screen.queryByText("Pantalla de siempre")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /otras colas/ }));
  expect(screen.getByText("Pantalla de siempre")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Volver a Gestión COD" }));
  expect(screen.getByRole("button", { name: /otras colas/ })).toBeInTheDocument();
});

it("un enlace directo a Correcciones sigue abriendo la pantalla que lo entiende", () => {
  window.history.replaceState(null, "", "/atencion-cliente?tab=correcciones&orderId=1");
  jest.mocked(useContextoCod).mockReturnValue(contexto("gestor"));
  render(<AtencionClientePage />);
  expect(screen.getByText("Pantalla de siempre")).toBeInTheDocument();
});
