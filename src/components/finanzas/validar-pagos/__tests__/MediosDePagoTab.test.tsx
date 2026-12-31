import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MediosDePagoTab from "../MediosDePagoTab";
import { validarPagosService, type CuentaTienda } from "@/services/validarPagosService";

jest.mock("@/services/validarPagosService", () => ({
  ...jest.requireActual("@/services/validarPagosService"),
  validarPagosService: { cuentas: jest.fn(), crearCuenta: jest.fn(), editarCuenta: jest.fn(), desactivarCuenta: jest.fn() },
}));
const svc = validarPagosService as unknown as { cuentas: jest.Mock };
const cuenta = (over: Partial<CuentaTienda> = {}): CuentaTienda => ({
  id: "c1", metodo: "YAPE", entidad: "YAPE", alias: "Yape Christian", numero: "999111222", titular: null, activo: true, ...over,
});
const renderTab = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MediosDePagoTab />
    </QueryClientProvider>,
  );

describe("Configuración › Medios de pago", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lista los medios por nombre y deja crear, renombrar y desactivar", async () => {
    svc.cuentas.mockResolvedValue([cuenta()]);
    renderTab();
    expect(await screen.findByText(/Yape Christian · 999111222/)).toBeInTheDocument();
    expect(screen.getByTestId("cuenta-editar")).toBeInTheDocument();
    expect(screen.getByTestId("cuenta-guardar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desactivar" })).toBeInTheDocument();
  });

  it("sin medios creados dice que aún no hay y todo sigue como hoy", async () => {
    svc.cuentas.mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText("Aún no hay cuentas.")).toBeInTheDocument();
  });

  it("si no tiene permiso (403) muestra el aviso y no la lista", async () => {
    svc.cuentas.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { message: "No tiene permiso." } } });
    renderTab();
    await waitFor(() => expect(screen.getByTestId("medios-de-pago-error")).toBeInTheDocument());
    expect(screen.queryByTestId("cuenta-guardar")).not.toBeInTheDocument();
  });
});
