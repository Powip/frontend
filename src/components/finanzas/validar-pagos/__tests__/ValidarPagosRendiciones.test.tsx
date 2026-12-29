import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { validarPagosService } from "@/services/validarPagosService";
import { ValidarPagosScreen } from "../ValidarPagosScreen";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), message: jest.fn() },
}));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: jest.fn() }));
jest.mock("@/services/validarPagosService", () => ({
  mensajeError: (_e: unknown, f: string) => f,
  esImagenRepetida: () => false,
  validarPagosService: {
    yo: jest.fn(),
    lista: jest.fn(),
    resumen: jest.fn(),
    cuentas: jest.fn(),
    avisos: jest.fn(),
    rendiciones: jest.fn(),
    aprobarRendicion: jest.fn(),
    rechazarRendicion: jest.fn(),
  },
}));
const api = jest.mocked(validarPagosService);
const v23 = jest.mocked(useGuiasV23);

const abrir = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ValidarPagosScreen />
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  api.yo.mockResolvedValue({ canValidate: true, isAdmin: false, nombre: "Ana", rol: "Finanzas" });
  api.lista.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
  api.resumen.mockResolvedValue({
    porValidar: { cantidad: 0, total: 0 },
    masAntiguoMinutos: 0,
    umbralMinutos: 240,
    repetidos: 0,
    masDe4h: 0,
    validadosHoy: { cantidad: 0, total: 0 },
    cuentas: [],
  });
  api.cuentas.mockResolvedValue([]);
  api.avisos.mockResolvedValue({ rechazos: [], pendientesViejos: 0, textoPendientesViejos: null });
  api.aprobarRendicion.mockResolvedValue({});
  const ruta = { driverName: "Juan", courierName: "Moto", guideNumber: "GE-1", linkLabel: "MOT-1" };
  api.rendiciones.mockResolvedValue({
    items: [
      {
        ...ruta,
        id: "d-1",
        linkId: "l-1",
        amount: 50,
        expected: 80,
        method: "YAPE",
        proofUrl: "https://x/p.jpg",
        createdAt: "2026-12-24T19:00:00.000Z",
        orders: [{ orderNumber: "ORD-1", amount: 80 }],
      },
    ],
    porRendir: [{ ...ruta, driverName: "Beto", linkId: "l-2", cash: 20, toRender: 20 }],
  });
});

describe("Validar pagos · rendiciones", () => {
  it("con la versión 2.3 muestra la rendición, lo que falta y permite corregir el monto con motivo", async () => {
    v23.mockReturnValue(true);
    abrir();
    expect(await screen.findByTestId("detalle-rendicion")).toHaveTextContent(
      "Cubre ORD-1 (S/ 80.00). Faltan S/ 30.00: quedan como deuda del repartidor.",
    );
    expect(screen.getByTestId("por-rendir")).toHaveTextContent("Beto");
    expect(screen.getByTestId("tab-por_validar")).toHaveTextContent("Por validar · 1");
    expect(api.lista).toHaveBeenCalledWith(expect.objectContaining({ rendiciones: 1 }));
    expect(api.resumen).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: /Corregir monto/ }));
    fireEvent.change(screen.getByTestId("input-monto"), { target: { value: "45" } });
    expect(screen.getByTestId("confirmar-monto")).toBeDisabled();
    fireEvent.change(screen.getByTestId("motivo-monto"), { target: { value: "Llegó menos" } });
    fireEvent.click(screen.getByTestId("confirmar-monto"));
    await waitFor(() =>
      expect(api.aprobarRendicion).toHaveBeenCalledWith("d-1", { monto: 45, nota: "Llegó menos" }),
    );
  });

  it("sin la versión 2.3 no pide rendiciones", async () => {
    v23.mockReturnValue(false);
    abrir();
    expect(await screen.findByTestId("vacio")).toBeInTheDocument();
    expect(api.rendiciones).not.toHaveBeenCalled();
    expect(api.resumen).toHaveBeenCalledWith(undefined);
    expect(screen.queryByRole("button", { name: /Qué cambió/ })).toBeNull();
  });
});
