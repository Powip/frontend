import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { EnviosAdministracion, PedidosEnvios } from "@/interfaces/IAdministracion";
import { ubicarPagina } from "../../_components/secciones";
import EnviosPage from "../page";

const mockEnvios = jest.fn();
const mockPedidos = jest.fn();
let mockRol = "ADMIN";

jest.mock("@/api/Administracion", () => ({
  getEnviosAdministracion: (...args: unknown[]) => mockEnvios(...args),
  getPedidosEnvios: (...args: unknown[]) => mockPedidos(...args),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "u1", role: mockRol }, company: { id: "c1" } } }),
}));
jest.mock("@/contexts/AdminPeriodContext", () => ({
  useAdminPeriod: () => ({ fromDate: "2026-11-01", toDate: "2026-11-30", setPeriod: jest.fn() }),
}));

const totales = { pedidos: 0, entregados: 0, cobrado: 0, pagado: 0, resultado: 0, conGratis: 0, sinCosto: 0 };
const grupo = (clave: string, etiqueta: string, extra: Record<string, unknown> = {}) => ({
  ...totales,
  clave,
  etiqueta,
  tiendaId: null,
  canalId: null,
  cobroPromedio: null,
  costoPromedio: null,
  porPedido: null,
  ...extra,
});

const ENVIOS: EnviosAdministracion = {
  desde: "2026-11-01",
  hasta: "2026-11-30",
  tiendaId: null,
  resumen: {
    pedidos: 12,
    entregados: 11,
    cobrado: 76,
    pagado: 158.8,
    resultado: -82.8,
    conGratis: 3,
    sinCosto: 2,
    sinCostoCobrado: 10,
    estimado: { monto: 72, pedidos: 4 },
    gratis: { monto: -35, pedidos: 3 },
    cobrasteMas: { monto: 6, pedidos: 3 },
    cobrasteMenos: { monto: -32.8, pedidos: 5 },
    rechazados: { monto: -21, pedidos: 1 },
  },
  grupos: {
    canal: [
      grupo("canal:1", "KUNCA · Kunca COD - web", { pedidos: 4, conGratis: 1, cobrado: 24, pagado: 72, resultado: -48, cobroPromedio: 6, costoPromedio: 18, porPedido: -12, tiendaId: "t1", canalId: "1" }),
      grupo("canal:2", "LIVII · TikTok Live", { pedidos: 2, conGratis: 2, pagado: 23, resultado: -23 }),
    ],
    courier: [grupo("courier:s", "Shalom", { pedidos: 8, resultado: -70 })],
    zona: [grupo("lugar:PROVINCIA", "Provincia", { pedidos: 8 })],
  },
  ticket: [
    { zona: "LIMA_CALLAO", etiqueta: "Lima y Callao", pedidos: 4, entregados: 4, cobrasPromedio: 10.5, pagasPromedio: 9.45, teDejaPorPedido: 1.05, porcentajeGratis: 0, gratisAsumido: 0 },
    { zona: "PROVINCIA", etiqueta: "Provincia", pedidos: 8, entregados: 7, cobrasPromedio: 4.86, pagasPromedio: 15.13, teDejaPorPedido: -10.88, porcentajeGratis: 42.9, gratisAsumido: -35 },
    { zona: "TOTAL", etiqueta: "Total", pedidos: 12, entregados: 11, cobrasPromedio: 6.91, pagasPromedio: 13.23, teDejaPorPedido: -6.9, porcentajeGratis: 27.3, gratisAsumido: -35 },
  ],
};

const PEDIDOS: PedidosEnvios = {
  pagina: 1,
  porPagina: 25,
  total: 2,
  pedidos: [
    { id: "o1", numero: "ORD-160393", cliente: "Nicole Gómez", dia: "2026-11-12", canal: "KUNCA · Kunca COD - web", regla: "Tarifa fija del canal", courier: "Shalom", destino: "Amarilis, Huánuco", cobrado: 0, pagado: 21, estimado: true, fuente: "TARIFA", resultado: -21, rechazado: true, gratis: false },
    { id: "o2", numero: "ORD-160503", cliente: null, dia: "2026-11-10", canal: "KUNCA · TikTok Live", regla: null, courier: "Motorizado propio", destino: "Miraflores, Lima", cobrado: 10, pagado: 8, estimado: false, fuente: "COURIER", resultado: 2, rechazado: false, gratis: false },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EnviosPage />
    </QueryClientProvider>,
  );
}

describe("Administración › Envíos (FEAT-39 T4d)", () => {
  beforeEach(() => {
    mockRol = "ADMIN";
    mockEnvios.mockReset().mockResolvedValue(ENVIOS);
    mockPedidos.mockReset().mockResolvedValue(PEDIDOS);
  });

  it("está en el menú de Administración, entre Costos y Publicidad", () => {
    expect(ubicarPagina("/administracion/envios")?.seccion.label).toBe("Envíos");
  });

  it("muestra las tarjetas, el aviso de sin costo y el de estimados, la tabla por canal y el ticket", async () => {
    renderPage();
    const resultado = await screen.findByRole("region", { name: "Resultado de envíos" });
    expect(resultado).toHaveTextContent("−S/ 82.80");
    expect(resultado).toHaveTextContent("Cobraste S/ 76.00 · pagaste S/ 158.80");
    expect(screen.getByRole("region", { name: "Envío gratis que asumiste" })).toHaveTextContent("3 pedidos · resta a tu rentabilidad");
    expect(screen.getByRole("region", { name: "Cobraste más que el courier" })).toHaveTextContent("+S/ 6.00");
    expect(screen.getByText("2 pedidos sin costo de envío")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "4 pedidos con costo estimado (falta liquidar)" })).toBeInTheDocument();

    const tabla = screen.getByRole("table", { name: "Envíos por canal de venta" });
    expect(within(tabla).getByRole("button", { name: "KUNCA · Kunca COD - web" })).toBeInTheDocument();
    expect(within(tabla).getAllByRole("link", { name: "Ajustar tarifa del canal" })).toHaveLength(1);

    const ticket = screen.getByRole("table", { name: "Ticket promedio de envío por zona" });
    expect(within(ticket).getByRole("row", { name: /Provincia/ })).toHaveTextContent("−S/ 10.88");
    expect(within(ticket).getByRole("row", { name: /Lima y Callao/ })).toHaveTextContent("+S/ 1.05");
    expect(mockEnvios).toHaveBeenCalledWith("2026-11-01", "2026-11-30", null, expect.anything());
  });

  it("la lista marca rechazado, estimado y real, y las tarjetas y grupos la filtran", async () => {
    renderPage();
    const lista = await screen.findByRole("table", { name: "Pedidos de envíos" });
    const rechazado = within(lista).getByRole("row", { name: /ORD-160393/ });
    expect(rechazado).toHaveTextContent("Rechazado");
    expect(rechazado).toHaveTextContent("estimado");
    expect(within(lista).getByRole("row", { name: /ORD-160503/ })).toHaveTextContent("real");

    fireEvent.click(within(screen.getByRole("region", { name: "Cobraste menos que el courier" })).getByRole("button", { name: /Ver pedidos/ }));
    await waitFor(() =>
      expect(mockPedidos).toHaveBeenLastCalledWith("2026-11-01", "2026-11-30", expect.objectContaining({ tarjeta: "menos", pagina: 1 }), expect.anything()),
    );
    expect(screen.getByText("Pedidos · Cobraste menos que el courier")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Courier" }));
    fireEvent.click(within(screen.getByRole("table", { name: "Envíos por courier" })).getByRole("button", { name: "Shalom" }));
    await waitFor(() =>
      expect(mockPedidos).toHaveBeenLastCalledWith(
        "2026-11-01",
        "2026-11-30",
        expect.objectContaining({ tarjeta: "menos", agrupar: "courier", clave: "courier:s" }),
        expect.anything(),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() =>
      expect(mockPedidos).toHaveBeenLastCalledWith("2026-11-01", "2026-11-30", expect.objectContaining({ tarjeta: undefined, clave: undefined }), expect.anything()),
    );
  });

  it("sin admin no ofrece «Ajustar tarifa del canal» (Configuración › Tiendas es solo admin)", async () => {
    mockRol = "VENTAS";
    renderPage();
    await screen.findByRole("table", { name: "Envíos por canal de venta" });
    expect(screen.queryByRole("link", { name: "Ajustar tarifa del canal" })).not.toBeInTheDocument();
  });

  it("si falla el servidor muestra el error con reintento", async () => {
    mockEnvios.mockRejectedValue(new Error("caído"));
    renderPage();
    expect(await screen.findByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });

  it("FEAT-43: el envío que paga el cliente en agencia va en su tarjeta y con su columna", async () => {
    mockEnvios.mockResolvedValue({ ...ENVIOS, resumen: { ...ENVIOS.resumen, clienteEnAgencia: { monto: -4, pedidos: 2, fleteCliente: 12 } } });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <EnviosPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Cliente paga en agencia")).toBeInTheDocument();
    expect(await screen.findByRole("columnheader", { name: /Pagó el cliente/ })).toBeInTheDocument();
  });
});
