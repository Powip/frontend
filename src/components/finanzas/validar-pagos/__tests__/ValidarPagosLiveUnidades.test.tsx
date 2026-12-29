import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { validarPagosService, type PagoFinanzas } from "@/services/validarPagosService";
import { LIVE_PAYMENTS_HREF } from "@/features/live/liveService";
import { ValidarPagosScreen } from "../ValidarPagosScreen";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), message: jest.fn() },
}));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: jest.fn() }));
jest.mock("@/services/validarPagosService", () => ({
  mensajeError: (e: { response?: { data?: { message?: string } } }, f: string) => e?.response?.data?.message ?? f,
  esImagenRepetida: () => false,
  validarPagosService: {
    yo: jest.fn(),
    lista: jest.fn(),
    resumen: jest.fn(),
    cuentas: jest.fn(),
    avisos: jest.fn(),
    rendiciones: jest.fn(),
    aprobar: jest.fn(),
    rechazar: jest.fn(),
    revertir: jest.fn(),
  },
}));
const api = jest.mocked(validarPagosService);
const notificar = jest.mocked(toast);

const chequeo = { estado: "OK", texto: "ok" };
const pago = (extra: Partial<PagoFinanzas> = {}): PagoFinanzas =>
  ({
    id: "p-1",
    estado: "POR_VALIDAR",
    orderId: "o-1",
    orderNumber: "ORD-1",
    cliente: "Ana",
    canal: null,
    vendedor: null,
    origen: "LIVE",
    tipo: "PAGO",
    metodo: "YAPE",
    entidad: null,
    cuentaId: null,
    cuenta: null,
    nroOperacion: "123456",
    monto: 80,
    montoComprobante: 80,
    comprobanteUrl: null,
    nota: null,
    fechaPago: null,
    subidoEn: "2026-12-28T15:00:00.000Z",
    subidoPor: null,
    minutos: 5,
    antiguo: false,
    validadoEn: null,
    validadoPor: null,
    motivoRechazo: null,
    enLote: false,
    revision: "COINCIDE",
    repetido: false,
    chequeos: { monto: chequeo, fecha: chequeo, destino: chequeo, autenticidad: chequeo, nroOperacion: chequeo, captura: chequeo },
    pedido: { total: 80, pagadoValidado: 0, saldoSiApruebas: 0, estado: null },
    apruebaEnLote: true,
    esLive: true,
    ...extra,
  }) as unknown as PagoFinanzas;

const abrir = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ValidarPagosScreen />
    </QueryClientProvider>,
  );

const lista = (items: PagoFinanzas[]) => api.lista.mockResolvedValue({ items, total: items.length, page: 1, pageSize: 50 });

beforeEach(() => {
  jest.clearAllMocks();
  (useGuiasV23 as jest.Mock).mockReturnValue(false);
  api.yo.mockResolvedValue({ canValidate: true, isAdmin: true, nombre: "Ana", rol: "Finanzas" });
  api.resumen.mockResolvedValue({
    porValidar: { cantidad: 1, total: 80 },
    masAntiguoMinutos: 0,
    umbralMinutos: 240,
    repetidos: 0,
    masDe4h: 0,
    validadosHoy: { cantidad: 0, total: 0 },
    cuentas: [],
  });
  api.cuentas.mockResolvedValue([]);
  api.avisos.mockResolvedValue({ rechazos: [], pendientesViejos: 0, textoPendientesViejos: null });
});

describe("Validar pagos · pedido de Live con IMEI o serie", () => {
  it("si el pedido Live lleva IMEI o serie avisa y el botón lleva a POWIP Live", async () => {
    lista([pago()]);
    const msg = "Este pedido lleva IMEI o serie. Se aprueba desde POWIP Live, donde eliges la unidad de cada producto.";
    api.aprobar.mockRejectedValue({ response: { status: 409, data: { code: "LIVE_UNITS_REQUIRED", message: msg } } });
    abrir();
    fireEvent.click(await screen.findByTestId("btn-aprobar"));
    await waitFor(() => expect(notificar.error).toHaveBeenCalled());
    const [texto, opciones] = notificar.error.mock.calls[0] as [string, { action?: { label: string; onClick: () => void } }];
    expect(texto).toBe(msg);
    expect(opciones.action?.label).toBe("Ir a POWIP Live");
    opciones.action?.onClick();
    expect(push).toHaveBeenCalledWith(LIVE_PAYMENTS_HREF);
  });
});
