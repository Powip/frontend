import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { validarPagosService, type PagoFinanzas } from "@/services/validarPagosService";
import { ValidarPagosScreen } from "../ValidarPagosScreen";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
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
    aprobarLote: jest.fn(),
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

describe("Validar pagos · pagos de POWIP Live", () => {
  it("un pago Live por validar no ofrece «Corregir monto»; uno normal sí", async () => {
    lista([pago()]);
    const { unmount } = abrir();
    expect(await screen.findByTestId("btn-aprobar")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-corregir")).toBeNull();
    unmount();
    lista([pago({ esLive: false, origen: "VENDEDOR" })]);
    abrir();
    expect(await screen.findByTestId("btn-corregir")).toBeInTheDocument();
  });

  it("un pago Live aprobado no ofrece revertir", async () => {
    lista([pago({ estado: "APROBADO", validadoPor: "Ana", validadoEn: "2026-12-28T16:00:00.000Z" })]);
    abrir();
    fireEvent.click(await screen.findByTestId("tab-aprobado"));
    expect(await screen.findByTestId("detalle-pago")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-revertir")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Revertir$/ })).toBeNull();
  });

  it("un pago Live rechazado no ofrece volver a revisar", async () => {
    lista([pago({ estado: "RECHAZADO", motivoRechazo: "OTRO" as never, validadoPor: "Ana", validadoEn: "2026-12-28T16:00:00.000Z" })]);
    abrir();
    fireEvent.click(await screen.findByTestId("tab-rechazado"));
    expect(await screen.findByTestId("detalle-pago")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-volver-revisar")).toBeNull();
    expect(screen.queryByTestId("btn-volver-revisar-fila")).toBeNull();
  });

  it("al aprobar un pago Live el aviso no ofrece «Deshacer»", async () => {
    lista([pago()]);
    api.aprobar.mockResolvedValue(pago({ estado: "APROBADO" }));
    abrir();
    fireEvent.click(await screen.findByTestId("btn-aprobar"));
    await waitFor(() => expect(notificar.success).toHaveBeenCalled());
    expect(notificar.success.mock.calls[0][1]).toEqual(expect.objectContaining({ action: undefined }));
  });

  it("al rechazar un pago Live dice solo «Pago rechazado.»", async () => {
    lista([pago()]);
    api.rechazar.mockResolvedValue(pago({ estado: "RECHAZADO" }));
    abrir();
    fireEvent.click(await screen.findByTestId("btn-rechazar"));
    fireEvent.click(await screen.findByTestId("confirmar-rechazo"));
    await waitFor(() => expect(notificar.success).toHaveBeenCalledWith("Pago rechazado."));
  });

  it("al rechazar un pago normal conserva «Se avisó a la vendedora»", async () => {
    lista([pago({ esLive: false, origen: "VENDEDOR" })]);
    api.rechazar.mockResolvedValue(pago({ estado: "RECHAZADO", esLive: false }));
    abrir();
    fireEvent.click(await screen.findByTestId("btn-rechazar"));
    fireEvent.click(await screen.findByTestId("confirmar-rechazo"));
    await waitFor(() => expect(notificar.success).toHaveBeenCalledWith("Pago rechazado. Se avisó a la vendedora."));
  });

  it("al aprobar en lote solo Live no ofrece «Deshacer»; con un pago normal solo deshace ese", async () => {
    lista([pago({ id: "p-1" })]);
    api.aprobarLote.mockResolvedValue({ aprobados: [{ id: "p-1", monto: 80 }], fallidos: [] });
    const { unmount } = abrir();
    await waitFor(() => expect(screen.getByTestId("btn-lote")).toBeEnabled());
    fireEvent.click(screen.getByTestId("btn-lote"));
    fireEvent.click(await screen.findByTestId("confirmar-lote"));
    await waitFor(() => expect(notificar.success).toHaveBeenCalled());
    expect(notificar.success.mock.calls[0][1]).toEqual(expect.objectContaining({ action: undefined }));
    unmount();
    jest.clearAllMocks();
    lista([pago({ id: "p-1" }), pago({ id: "p-2", esLive: false, origen: "VENDEDOR", orderNumber: "ORD-2" })]);
    api.aprobarLote.mockResolvedValue({ aprobados: [{ id: "p-1", monto: 80 }, { id: "p-2", monto: 80 }], fallidos: [] });
    api.revertir.mockResolvedValue(pago());
    abrir();
    await waitFor(() => expect(screen.getByTestId("btn-lote")).toBeEnabled());
    fireEvent.click(screen.getByTestId("btn-lote"));
    fireEvent.click(await screen.findByTestId("confirmar-lote"));
    await waitFor(() => expect(notificar.success).toHaveBeenCalled());
    const opciones = notificar.success.mock.calls[0][1] as { action: { label: string; onClick: () => Promise<void> } };
    await opciones.action.onClick();
    expect(api.revertir).toHaveBeenCalledTimes(1);
    expect(api.revertir).toHaveBeenCalledWith("p-2");
  });
});
