import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { guideOrderBalance } from "@/utils/guideOrderBalance";
import { getOrderCollectionAmount } from "@/utils/orderCollectionAmount";
import { orderFinancialState, receiptFinancialState } from "@/utils/orderState";
import { CambioDialog } from "../CambioDialog";
import { accionCambio, columnasCambio, mensajeCliente, indicacionRecojo } from "../cambios";
import { buildMercourierDraft, toMercourierInput } from "@/components/mercourier/mercourierGuide";
import { buildBulkInput, buildBulkRows, type BulkShared } from "@/components/dinsides/dinsidesBulk";
import { MarcaVinculado } from "../EtiquetasPedido";
import { NuevaSolicitudDialog } from "../NuevaSolicitudDialog";
import { SolicitudesTab } from "../SolicitudesTab";

global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
const api = { getCambios: jest.fn(), getCambiosPedido: jest.fn(), calcularCambio: jest.fn(), crearCambio: jest.fn(), anularCambio: jest.fn(), devolverDineroCambio: jest.fn(), reprogramarCambio: jest.fn() };
jest.mock("@/services/cambiosService", () => new Proxy({ __esModule: true }, {
  get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : (...a: unknown[]) => (api as unknown as Record<string, jest.Mock>)[k](...a)),
}));
jest.mock("@/services/solicitudesService", () => ({
  getSolicitudes: jest.fn().mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [] }),
  getSolicitudesResumen: jest.fn().mockResolvedValue({ porRevisar: 0, enProceso: 0, destinosNegocioMes: 0, costoExtraMes: 5, puedeResolver: true }),
}));
const mockBuscar = jest.fn();
jest.mock("@/services/businessSalesService", () => ({ getBusinessSalesPage: (...a: unknown[]) => mockBuscar(...a) }));
let mockRol = "ADMIN";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "c1", name: "Mi Tienda" }, user: { id: "u1", role: mockRol, permissions: [] } }, hasPermission: () => mockRol === "ADMIN" }),
}));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["s1"], scopeKey: "k" }) }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const etiqueta = (c = {}) => ({ id: "c1", codigo: "ORD-1-C1", tipo: "FALTANTE" as const, abierto: true, esVinculado: false, origen: "ORD-1", situacion: "En Preparados", entrega: ["1 × Polo negro"], ...c });
const caso = (c = {}) => ({
  id: "c1", orderId: "o1", orderNumber: "ORD-1", vinculadoId: "h1", vinculado: "ORD-1-C1", vinculadoEstado: "PENDIENTE", vinculadoCourier: null, numero: 1, codigo: "ORD-1-C1",
  causa: "negocio", motivo: "Faltó en el empaque", pagaEnvio: "negocio", costoEnvio: 8, notaAcuerdo: null, acuerdoMedio: "whatsapp", ajuste: 0, cobrar: 0, aFavor: 0,
  destinoAFavor: null, dineroDevueltoEn: null, dineroDevueltoMedio: null, estado: "abierto", estadoTexto: "En Preparados", tipo: "FALTANTE", puedeAnular: true, creadoNombre: "Vendedora",
  creadoEn: new Date().toISOString(), cerradoEn: null, cliente: "Ana Pérez", telefono: null,
  lineas: [{ itemId: "i1", variantId: "v1", cantidad: 1, precioNeto: 50, quePaso: "falto", solucion: "enviar", ubicacion: "almacen", nombre: "Polo negro", llego: null }], ...c,
});
const pedido = (c = {}) => ({
  orderId: "o1", orderNumber: "ORD-1", motivoNo: null, cliente: "Ana Pérez", enAgencia: false, total: 89, pagado: 20, cambios: [],
  items: [
    { id: "i1", variantId: "v1", nombre: "Polo negro", cantidad: 1, libres: 1, esPack: false, pagado: 50, sku: "PN", imagen: null, atributos: null },
    { id: "i2", variantId: "v2", nombre: "Gorra", cantidad: 1, libres: 1, esPack: false, pagado: 39, sku: "GO", imagen: null, atributos: null },
  ], ...c,
});
const mostrar = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>{ui}</QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  mockRol = "ADMIN";
  api.getCambios.mockResolvedValue({ items: [] });
  api.getCambiosPedido.mockResolvedValue(pedido());
  api.calcularCambio.mockResolvedValue({ ajuste: 0, total: 89, pagado: 20, cubierto: 20, totalNuevo: 89, cobrar: 50, cobrarDelOriginal: 50, envioCliente: 0, aFavor: 0 });
});

it("qué ofrece el menú según el pedido", () => {
  expect(accionCambio({ status: "PREPARADO", cambios: [] })).toBeNull();
  expect(accionCambio({ status: "ANULADO", cambios: [] })).toBeNull();
  expect(accionCambio({ status: "EN_ENVIO", cambios: [] })).toEqual({ texto: "Faltante o cambio" });
  expect(accionCambio({ status: "ENTREGADO", cambios: [etiqueta()] })).toEqual({ texto: "Ver cambio", id: "c1" });
  expect(accionCambio({ status: "ENTREGADO", cambios: [etiqueta({ abierto: false })] })).toEqual({ texto: "Faltante o cambio" });
  expect(accionCambio({ status: "PREPARADO", cambios: [etiqueta({ esVinculado: true })] })).toEqual({ texto: "Ver cambio", id: "c1" });
});

it("Excel: tipo y pedido de origen, también en los cambios viejos; sin v2.3 no agrega nada", () => {
  expect(columnasCambio({ parentOrderNumber: "ORD-1" })).toEqual({});
  expect(columnasCambio({ cambios: [] })).toEqual({ tipoCambio: "Venta", pedidoOrigen: "" });
  expect(columnasCambio({ cambios: [], parentOrderNumber: "ORD-9" })).toEqual({ tipoCambio: "Cambio", pedidoOrigen: "ORD-9" });
  expect(columnasCambio({ cambios: [etiqueta({ esVinculado: true })], parentOrderNumber: "ORD-1" })).toEqual({ tipoCambio: "Faltante", pedidoOrigen: "ORD-1" });
  expect(columnasCambio({ cambios: [etiqueta()] })).toEqual({ tipoCambio: "Venta · Faltante abierto", pedidoOrigen: "" });
});

it("§8: total 89, pagó 20 y faltó uno de 50 → el original cobra 19 en todas las cuentas", () => {
  const payments = [{ amount: 20, status: "PAID" }];
  expect(getOrderCollectionAmount({ grandTotal: 89, saldoVinculado: 50, payments })).toBe(19);
  expect(guideOrderBalance({ grandTotal: 89, saldoVinculado: 50, payments }).pending).toBe(19);
  expect(orderFinancialState({ grandTotal: 89, saldoVinculado: 50, payments } as never).pendingAmount).toBe(19);
  expect(receiptFinancialState({ totals: { grandTotal: 89, totalPaid: 20, saldoVinculado: 50 }, payments } as never).pendingAmount).toBe(19);
  expect(getOrderCollectionAmount({ grandTotal: 89, payments })).toBe(69);
});

it("mensaje al cliente", () => {
  const base = { cliente: "Ana Pérez", orderNumber: "ORD-1", entrega: ["1 × Polo negro"], pagaEnvio: "negocio" as const, costoEnvio: 8, enAgencia: false, cobrar: 50, aFavor: 0, destinoAFavor: null };
  expect(mensajeCliente(base)).toBe("Hola Ana, sobre tu pedido ORD-1: Te enviaremos 1 × Polo negro. El envío lo asumimos nosotros. Total a pagar: S/ 50.00.");
  expect(mensajeCliente({ ...base, entrega: [], cobrar: 0, aFavor: 66.33, destinoAFavor: "saldo" })).toContain("Te quedan S/ 66.33 de saldo");
});

it("la guía marca solo el pedido vinculado", () => {
  const { container, rerender } = render(<MarcaVinculado cambios={[etiqueta()]} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<MarcaVinculado cambios={[etiqueta({ esVinculado: true })]} />);
  expect(container).toHaveTextContent("FALTANTE de ORD-1");
});

it("registra un faltante: calcula, pide lo que falta, guarda y muestra el caso", async () => {
  api.crearCambio.mockImplementation(async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [caso({ cobrar: 50 })] }));
    return caso({ cobrar: 50 });
  });
  mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByRole("button", { name: "Confirmar" })).toBeDisabled();
  const elegir = async (nombre: RegExp, opcion: string) => userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[0], opcion);
  await elegir(/Qué pasó/, "No llegó");
  await elegir(/Qué quiere/, "Enviárselo");
  await elegir(/Dónde está/, "almacen");
  await elegir(/Error de/, "Negocio");
  await elegir(/Motivo/, "Faltó en el empaque");
  await userEvent.type(screen.getByLabelText(/Costo del envío/), "8");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: /aceptó/ }), "whatsapp");
  const guardar = screen.getByRole("button", { name: "Crear" });
  await waitFor(() => expect(guardar).toBeEnabled());
  expect(screen.getByTestId("cambio-resumen")).toHaveTextContent("Saldo que cobra el pedido originalS/ 19.00");
  // Dos clics en el mismo instante: se manda una sola vez.
  act(() => { guardar.click(); guardar.click(); });
  await waitFor(() => expect(api.crearCambio).toHaveBeenCalledTimes(1));
  expect(api.crearCambio).toHaveBeenCalledWith("o1", expect.objectContaining({
    lineas: [{ itemId: "i1", quePaso: "falto", solucion: "enviar", cantidad: 1, ubicacion: "almacen" }],
    causa: "negocio", costoEnvio: 8, pagaEnvio: "negocio", acuerdoMedio: "whatsapp", operationId: expect.any(String),
  }));
  expect(await screen.findByText("Acuerdo con el cliente")).toBeInTheDocument();
  expect(screen.getAllByText(/En Preparados/).length).toBeGreaterThan(0);
});

it("sin respuesta del servidor, «Reintentar» repite lo mismo aunque el pedido ya no admita otro cambio", async () => {
  api.getCambiosPedido.mockResolvedValue(pedido({ pagado: 89 }));
  api.calcularCambio.mockResolvedValue({ ajuste: -50, total: 89, pagado: 89, totalNuevo: 39, cobrar: 0, cobrarDelOriginal: 0, envioCliente: 0, aFavor: 50 });
  api.crearCambio.mockImplementationOnce(async () => {
    // Se guardó, pero la respuesta se perdió.
    api.getCambiosPedido.mockResolvedValue(pedido({ motivoNo: "Todos sus productos ya están en un cambio.", cambios: [caso()] }));
    throw Object.assign(new Error("Network Error"), { isAxiosError: true });
  });
  mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
  const elegir = async (nombre: RegExp, opcion: string) => userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[0], opcion);
  await elegir(/Qué pasó/, "No llegó");
  await elegir(/Qué quiere/, "Ya no lo quiere");
  await elegir(/Dónde está/, "almacen");
  await elegir(/Error de/, "Negocio");
  await elegir(/Motivo/, "Faltó en el empaque");
  await userEvent.click(await screen.findByRole("button", { name: /Saldo para su próxima compra/ }));
  const confirmar = screen.getByRole("button", { name: "Confirmar" });
  await waitFor(() => expect(confirmar).toBeEnabled());
  await userEvent.click(confirmar);
  const reintentar = await screen.findByRole("button", { name: "Reintentar" });
  await waitFor(() => expect(api.getCambiosPedido.mock.calls.length).toBeGreaterThan(1));
  expect(reintentar).toBeEnabled();
  api.crearCambio.mockResolvedValue(caso());
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(api.crearCambio).toHaveBeenCalledTimes(2));
  expect(api.crearCambio.mock.calls[1]).toEqual(api.crearCambio.mock.calls[0]);
});

it("si el pedido no admite un cambio, dice por qué", async () => {
  api.getCambiosPedido.mockResolvedValue(pedido({ motivoNo: "Es un pedido de Live." }));
  mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText("Es un pedido de Live.")).toBeInTheDocument();
});

it("«Nueva solicitud»: un pedido entregado abre «Faltante o cambio» y uno con caso en curso abre su caso", async () => {
  const fila = (c = {}) => ({ id: "o1", orderNumber: "ORD-1", status: "ENTREGADO", customer: { fullName: "Ana Pérez" }, cambios: [], ...c });
  api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [caso()] }));
  for (const [cambios, titulo] of [[[], "Faltante o cambio"], [[etiqueta()], "Acuerdo con el cliente"]] as const) {
    mockBuscar.mockResolvedValue({ data: [fila({ cambios }), fila({ id: "o9", orderNumber: "ORD-9", status: "ANULADO" })] });
    const { unmount } = mostrar(<NuevaSolicitudDialog onClose={jest.fn()} />);
    await userEvent.type(screen.getByLabelText("Buscar pedido"), "ana");
    await userEvent.click(await screen.findByRole("button", { name: /ORD-1/ }));
    expect(screen.queryByText("ORD-9")).not.toBeInTheDocument();
    expect(await screen.findByText(titulo)).toBeInTheDocument();
    unmount();
  }
});

it("Solicitudes: los casos salen en la lista, se filtran, suman al costo y los cerrados van a «Hechas»", async () => {
  api.getCambios.mockResolvedValue({ items: [caso(), caso({ id: "c2", codigo: "ORD-2-C1", orderNumber: "ORD-2", estado: "cerrado", estadoTexto: "Cerrado" }), caso({ id: "c3", codigo: "ORD-3-C1", estado: "anulado" })] });
  mostrar(<SolicitudesTab />);
  const tarjeta = await screen.findByTestId("caso-ORD-1-C1");
  expect(within(tarjeta).getByText("1 × Polo negro")).toBeInTheDocument();
  expect(screen.queryByTestId("caso-ORD-3-C1")).not.toBeInTheDocument();
  expect(await screen.findByText("S/ 21.00")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Faltante o cambio/ }));
  expect(screen.getByTestId("caso-ORD-1-C1")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Hechas/ }));
  expect(screen.getByTestId("caso-ORD-2-C1")).toBeInTheDocument();
  expect(screen.queryByTestId("caso-ORD-1-C1")).not.toBeInTheDocument();
});

it("un segundo cambio: lo que ya cobra el primer vinculado no se le pide otra vez al original", async () => {
  api.calcularCambio.mockResolvedValue({ ajuste: 0, total: 130, pagado: 70, cubierto: 115, totalNuevo: 130, cobrar: 10, cobrarDelOriginal: 10, envioCliente: 0, aFavor: 0 });
  mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
  for (const [nombre, opcion] of [[/Qué pasó/, "No llegó"], [/Qué quiere/, "Enviárselo"], [/Dónde está/, "almacen"], [/Error de/, "Negocio"], [/Motivo/, "Faltó en el empaque"]] as const)
    await userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[0], opcion);
  await waitFor(() => expect(screen.getByTestId("cambio-resumen")).toHaveTextContent("Saldo que cobra el pedido originalS/ 5.00"));
});

it("el aviso de un caso se ve en la lista", async () => {
  api.getCambios.mockResolvedValue({ items: [caso({ aviso: "Falta aprobar el ajuste AJ-7 en Inventario." })] });
  mostrar(<SolicitudesTab />);
  expect(within(await screen.findByTestId("caso-ORD-1-C1")).getByText(/AJ-7/)).toBeInTheDocument();
});

describe("FEAT-44 T3 — recojo hacia el courier (§5)", () => {
  const caso = (extra = {}) => [{ id: "c", codigo: "ORD-1-C1", tipo: "CAMBIO" as const, abierto: true, esVinculado: true, origen: "ORD-1", situacion: "En Preparados", entrega: ["1 × Polo M"], recoge: ["1 × Polo S"], ...extra }];
  const pedido = (cambios: ReturnType<typeof caso>) => ({ id: "h", orderNumber: "ORD-2", grandTotal: 0, cambios }) as unknown as import("@/components/modals/GuideDetailsModal").OrderDetail;

  it("la indicación dice qué recoger y qué entregar, y entra en el límite del courier", () => {
    expect(indicacionRecojo(caso(), 200)).toBe("CAMBIO: recoger 1 × Polo S antes de entregar 1 × Polo M. Si no lo tiene, no entregar.");
    expect(indicacionRecojo(caso({ entrega: [] }), 200)).toBe("RECOJO: recoger 1 × Polo S. No se entrega nada.");
    expect(indicacionRecojo(caso({ recoge: ["x".repeat(300)] }), 200)).toHaveLength(200);
    // Un faltante solo entrega; el pedido original no lleva la indicación; un ms-ventas viejo no manda `recoge`.
    for (const c of [caso({ recoge: [] }), caso({ esVinculado: false }), caso({ recoge: undefined }), null]) expect(indicacionRecojo(c, 200)).toBe("");
  });

  it("MERCourier lo registra como cambio; un recojo solo, como entrega con indicación", () => {
    const manda = (c: ReturnType<typeof caso>) => toMercourierInput(pedido(c), buildMercourierDraft(pedido(c), null));
    expect(manda(caso())).toMatchObject({ isExchange: true, packageNotes: expect.stringContaining("recoger 1 × Polo S") });
    expect(manda(caso({ entrega: [] }))).not.toHaveProperty("isExchange");
    expect(manda(caso({ recoge: [] }))).not.toHaveProperty("packageNotes");
  });

  it("Dinsides usa su servicio de cambio o recojo solo en esa fila, y si la cuenta no lo tiene, observaciones", () => {
    const shared = { servicio: "entrega", tamano: "estandar", fechaEnvio: "2027-01-04", contenido: "Ropa", recojoDireccion: "", recojoTurno: "" } as BulkShared;
    const manda = (c: ReturnType<typeof caso>, servicios: string[]) => buildBulkInput(buildBulkRows([pedido(c)], [], servicios)[0], shared, null);
    expect(manda(caso(), ["entrega", "cambio", "recojo"])).toMatchObject({ servicio: "cambio", observaciones: expect.stringContaining("CAMBIO") });
    expect(manda(caso({ entrega: [] }), ["entrega", "recojo"]).servicio).toBe("recojo");
    expect(manda(caso(), ["entrega"])).toMatchObject({ servicio: "entrega", observaciones: expect.stringContaining("CAMBIO") });
    expect(manda(caso({ recoge: [] }), ["entrega", "cambio"])).not.toHaveProperty("observaciones");
  });
});
