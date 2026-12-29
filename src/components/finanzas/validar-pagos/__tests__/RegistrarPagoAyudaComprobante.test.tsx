import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { RegistrarPago } from "../RegistrarPago";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";

jest.mock("@/hooks/usePaymentProofPolicy", () => ({ usePaymentProofPolicy: jest.fn() }));
jest.mock("@/services/validarPagosService", () => ({
  validarPagosService: { buscarPedidos: jest.fn().mockResolvedValue([]), checkOp: jest.fn(), registrar: jest.fn(), registrarVoucher: jest.fn() },
  esImagenRepetida: () => false,
  mensajeError: (_e: unknown, f: string) => f,
}));

const abrir = (exempt: boolean) => {
  (usePaymentProofPolicy as jest.Mock).mockReturnValue({ exempt, canEdit: false, exemptRoles: [], loading: false });
  render(<RegistrarPago abierto onCerrar={jest.fn()} isAdmin usuario="Ana" rol="Vendedora" cuentas={[]} onRegistrado={jest.fn()} />);
};

it("perfil sin exención: el comprobante solo es opcional para efectivo", () => {
  abrir(false);
  expect(screen.getByTestId("ayuda-comprobante")).toHaveTextContent("El comprobante es opcional para efectivo.");
});

it("perfil exento: dice que su perfil puede registrar sin comprobante", () => {
  abrir(true);
  const texto = screen.getByTestId("ayuda-comprobante");
  expect(texto).toHaveTextContent("Tu perfil puede registrar un pago sin comprobante");
  expect(texto).not.toHaveTextContent("opcional para efectivo");
});
