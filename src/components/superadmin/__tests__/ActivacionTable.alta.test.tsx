/**
 * Tests: ActivacionTable (CRM) — el alta desde lead está rota y se esconde (FEAT-37): tocar la fila no abre el flujo.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { ActivacionTable } from "../ActivacionTable";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));

const PLANES: never[] = [];

it("tocar una activación no abre «Dar de alta»", () => {
  render(
    <ActivacionTable
      activations={[{ id: "a1", lead_id: "l1", business_name: "Negocio de prueba", activation_status: "pendiente", lead: {} }]}
      token="t"
      plans={PLANES}
    />,
  );
  fireEvent.click(screen.getByText("Negocio de prueba"));
  expect(screen.queryByText(/Dar de Alta a/)).not.toBeInTheDocument();
  expect(screen.queryByText("Dar de alta")).not.toBeInTheDocument();
});
