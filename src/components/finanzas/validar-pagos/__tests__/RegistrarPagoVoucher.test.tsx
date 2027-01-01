import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RegistrarPago } from "../RegistrarPago";
import { agruparVouchers } from "@/lib/validarPagos";
import { validarPagosService, type PagoFinanzas } from "@/services/validarPagosService";

jest.mock("@/services/validarPagosService", () => ({
  validarPagosService: {
    buscarPedidos: jest.fn(),
    checkOp: jest.fn().mockResolvedValue({ available: true, message: null }),
    registrar: jest.fn().mockResolvedValue({}),
    registrarVoucher: jest.fn().mockResolvedValue({}),
  },
  esImagenRepetida: () => false,
  mensajeError: (_e: unknown, f: string) => f,
}));

const pedido = (n: number, saldo: number, pendiente = 0) => ({
  id: `o${n}`, numero: `ORD-${n}`, cliente: `Cliente ${n}`, total: saldo, vendedor: null, fecha: "2026-12-21",
  pagadoValidado: 0, pendiente, saldo, sugerido: false,
});

async function hastaDatos(marcar: string[]) {
  render(<RegistrarPago abierto onCerrar={jest.fn()} isAdmin usuario="Ana" rol="Administrador" cuentas={[]} onRegistrado={jest.fn()} />);
  const file = new File(["x"], "v.png", { type: "image/png" });
  URL.createObjectURL = jest.fn(() => "blob:v"); URL.revokeObjectURL = jest.fn();
  fireEvent.change(screen.getByTestId("zona-comprobante-input"), { target: { files: [file] } });
  fireEvent.click(screen.getByTestId("siguiente-1"));
  await screen.findByText("Cliente 1", { exact: false });
  for (const n of marcar) fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(n) }));
  fireEvent.click(screen.getByTestId("siguiente-2"));
  fireEvent.change(screen.getByTestId("input-nro"), { target: { value: "774411" } });
}

beforeEach(() => {
  jest.clearAllMocks();
  (validarPagosService.buscarPedidos as jest.Mock).mockResolvedValue([pedido(1, 50.1), pedido(2, 30.2), pedido(3, 20)]);
});

it("con varios pedidos prellena la suma, muestra cada saldo y manda un solo voucher aunque se haga doble clic", async () => {
  await hastaDatos(["ORD-1", "ORD-2", "ORD-3"]);
  expect(screen.getByTestId("input-monto-registrar")).toHaveValue(100.3);
  expect(screen.getByTestId("saldos-voucher")).toHaveTextContent("ORD-2");
  const boton = screen.getByTestId("registrar-pago");
  fireEvent.click(boton);
  fireEvent.click(boton);
  await waitFor(() => expect(validarPagosService.registrarVoucher).toHaveBeenCalled());
  expect(validarPagosService.registrarVoucher).toHaveBeenCalledTimes(1);
  expect(validarPagosService.registrar).not.toHaveBeenCalled();
  const fd = (validarPagosService.registrarVoucher as jest.Mock).mock.calls[0][0] as FormData;
  expect(JSON.parse(fd.get("orderIds") as string)).toEqual(["o1", "o2", "o3"]);
  expect(fd.get("montoTotal")).toBe("100.3");
  expect(fd.get("grupoId")).toBeTruthy();
});

it("total distinto a la suma de saldos no se puede registrar", async () => {
  await hastaDatos(["ORD-1", "ORD-2"]);
  fireEvent.change(screen.getByTestId("input-monto-registrar"), { target: { value: "70" } });
  expect(screen.getByTestId("total-no-cuadra")).toHaveTextContent("80.30");
  expect(screen.getByTestId("registrar-pago")).toBeDisabled();
});

it("con un solo pedido usa el registro de siempre", async () => {
  await hastaDatos(["ORD-3"]);
  fireEvent.click(screen.getByTestId("registrar-pago"));
  await waitFor(() => expect(validarPagosService.registrar).toHaveBeenCalled());
  const fd = (validarPagosService.registrar as jest.Mock).mock.calls[0][0] as FormData;
  expect(fd.get("orderId")).toBe("o3");
  expect(fd.get("monto")).toBe("20");
  expect(validarPagosService.registrarVoucher).not.toHaveBeenCalled();
});

it("agruparVouchers deja una sola fila por voucher con el total", () => {
  const voucher = { id: "g", total: 80, pedidos: [
    { pagoId: "a", orderId: "o1", orderNumber: "ORD-1", cliente: "x", monto: 50 },
    { pagoId: "b", orderId: "o2", orderNumber: "ORD-2", cliente: "y", monto: 30 },
  ] };
  const filas = agruparVouchers([
    { id: "a", monto: 50, voucher }, { id: "c", monto: 9 }, { id: "b", monto: 30, voucher },
  ] as PagoFinanzas[]);
  expect(filas.map((f) => f.id)).toEqual(["a", "c"]);
  expect(filas[0]).toMatchObject({ monto: 80, cliente: "Voucher de 2 pedidos", orderNumber: "ORD-1, ORD-2" });
});

it("al cerrar y volver a abrir es otro voucher, aunque los datos sean iguales", async () => {
  const props = { onCerrar: jest.fn(), isAdmin: true, usuario: "Ana", rol: "Administrador", cuentas: [], onRegistrado: jest.fn() };
  const { rerender } = render(<RegistrarPago abierto {...props} />);
  URL.createObjectURL = jest.fn(() => "blob:v"); URL.revokeObjectURL = jest.fn();
  const llenar = async () => {
    fireEvent.change(screen.getByTestId("zona-comprobante-input"), { target: { files: [new File(["x"], "v.png", { type: "image/png" })] } });
    fireEvent.click(screen.getByTestId("siguiente-1"));
    await screen.findByText("Cliente 1", { exact: false });
    for (const n of ["ORD-1", "ORD-2"]) fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(n) }));
    fireEvent.click(screen.getByTestId("siguiente-2"));
    fireEvent.change(screen.getByTestId("input-nro"), { target: { value: "774411" } });
    fireEvent.click(screen.getByTestId("registrar-pago"));
  };
  await llenar();
  await waitFor(() => expect(validarPagosService.registrarVoucher).toHaveBeenCalledTimes(1));
  rerender(<RegistrarPago abierto={false} {...props} />);
  rerender(<RegistrarPago abierto {...props} />);
  await llenar();
  await waitFor(() => expect(validarPagosService.registrarVoucher).toHaveBeenCalledTimes(2));
  const [a, b] = (validarPagosService.registrarVoucher as jest.Mock).mock.calls.map((c) => (c[0] as FormData).get("grupoId"));
  expect(a).not.toBe(b);
});
