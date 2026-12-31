import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CuentasAdmin } from "../CuentasAdmin";
import { validarPagosService, type CuentaTienda } from "@/services/validarPagosService";
import { toast } from "sonner";

jest.mock("@/services/validarPagosService", () => ({
  ...jest.requireActual("@/services/validarPagosService"),
  validarPagosService: { crearCuenta: jest.fn(), editarCuenta: jest.fn(), desactivarCuenta: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const svc = validarPagosService as unknown as Record<"crearCuenta" | "editarCuenta" | "desactivarCuenta", jest.Mock>;
const cuenta = (over: Partial<CuentaTienda> = {}): CuentaTienda => ({
  id: "c1", metodo: "YAPE", entidad: "YAPE", alias: "Yape Chantl", numero: "999111222", titular: null, activo: true, ...over,
});

describe("CuentasAdmin — Editar y volver a agregar", () => {
  beforeEach(() => jest.clearAllMocks());

  it("Editar cambia el nombre de una cuenta activa y refresca la lista", async () => {
    svc.editarCuenta.mockResolvedValue(cuenta({ alias: "Yape Chantal" }));
    const onCambio = jest.fn();
    render(<CuentasAdmin abierto onCerrar={jest.fn()} cuentas={[cuenta()]} onCambio={onCambio} />);

    await userEvent.click(screen.getByTestId("cuenta-editar"));
    const caja = screen.getByTestId("cuenta-nombre");
    expect(caja).toHaveValue("Yape Chantl");
    await userEvent.clear(caja);
    await userEvent.type(caja, "Yape Chantal");
    await userEvent.click(screen.getByTestId("cuenta-nombre-guardar"));

    await waitFor(() => expect(svc.editarCuenta).toHaveBeenCalledWith("c1", { alias: "Yape Chantal" }));
    expect(onCambio).toHaveBeenCalled();
  });

  it("no deja guardar un nombre vacío y las cuentas inactivas no tienen Editar", async () => {
    render(<CuentasAdmin abierto onCerrar={jest.fn()} cuentas={[cuenta(), cuenta({ id: "c2", activo: false, numero: "1" })]} onCambio={jest.fn()} />);
    expect(screen.getAllByTestId("cuenta-editar")).toHaveLength(1);
    await userEvent.click(screen.getByTestId("cuenta-editar"));
    await userEvent.clear(screen.getByTestId("cuenta-nombre"));
    expect(screen.getByTestId("cuenta-nombre-guardar")).toBeDisabled();
  });

  it("si el servidor rechaza el cambio muestra el error y deja la caja abierta", async () => {
    svc.editarCuenta.mockRejectedValue({ isAxiosError: true, response: { data: { message: "Cuenta no encontrada o desactivada." } } });
    render(<CuentasAdmin abierto onCerrar={jest.fn()} cuentas={[cuenta()]} onCambio={jest.fn()} />);
    await userEvent.click(screen.getByTestId("cuenta-editar"));
    await userEvent.click(screen.getByTestId("cuenta-nombre-guardar"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByTestId("cuenta-nombre")).toBeInTheDocument();
  });

  it("Agregar con un número desactivado va por el mismo crearCuenta (el servidor lo reactiva)", async () => {
    svc.crearCuenta.mockResolvedValue(cuenta());
    const onCambio = jest.fn();
    render(<CuentasAdmin abierto onCerrar={jest.fn()} cuentas={[]} onCambio={onCambio} />);
    await userEvent.type(screen.getByTestId("cuenta-numero"), "999111222");
    await userEvent.type(screen.getByPlaceholderText("Alias (opcional)"), "Yape Chantal");
    await userEvent.click(screen.getByTestId("cuenta-guardar"));
    await waitFor(() => expect(svc.crearCuenta).toHaveBeenCalledWith({ metodo: "YAPE", numero: "999111222", alias: "Yape Chantal" }));
    expect(onCambio).toHaveBeenCalled();
  });
});
