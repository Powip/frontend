import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { guideOrderBalance } from "@/utils/guideOrderBalance";
import { getOrderCollectionAmount } from "@/utils/orderCollectionAmount";
import { orderFinancialState, receiptFinancialState } from "@/utils/orderState";
import { CambioDialog } from "../CambioDialog";
import { accionCambio, columnasCambio, grupoCambio, mensajeAviso, mensajeCliente, indicacionRecojo, movimientosStock, precioAcordado, siguientePaso, textoCompensa } from "../cambios";
import { buildMercourierDraft, toMercourierInput } from "@/components/mercourier/mercourierGuide";
import { buildBulkInput, buildBulkRows, type BulkShared } from "@/components/dinsides/dinsidesBulk";
import { rememberTrackingTokens } from "@/lib/trackingToken";
import { MarcaVinculado } from "../EtiquetasPedido";
import { AvisosGuias } from "../AvisosGuias";
import { CambiosPorAtender } from "../CambiosPorAtender";
import { NuevaSolicitudDialog } from "../NuevaSolicitudDialog";
import { SolicitudesTab } from "../SolicitudesTab";

global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
const api = { getCambios: jest.fn(), getCambiosPedido: jest.fn(), calcularCambio: jest.fn(), crearCambio: jest.fn(), anularCambio: jest.fn(), devolverDineroCambio: jest.fn(), reprogramarCambio: jest.fn(),
  cerrarSinCambio: jest.fn(), recibirCambio: jest.fn(), registrarAviso: jest.fn(), getDevoluciones: jest.fn(), guardarLimites: jest.fn(), getProductosNuevos: jest.fn(), getTarifaEnvio: jest.fn(),
  getDatosDevolucion: jest.fn(), guardarDatosDevolucion: jest.fn(), guardarGuiaCliente: jest.fn(), subirFotoGuia: jest.fn(), getFotoGuia: jest.fn(), verClaveCliente: jest.fn(), claveNoFunciona: jest.fn(),
  consultarShalom: jest.fn(), marcarLlego: jest.fn(), rechazarDevolucion: jest.fn(), retornoPedido: jest.fn() };
const mockIr = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockIr }) }));
jest.mock("@/services/shalomService", () => ({ fetchShalomAgencyOptions: () => Promise.resolve([{ id_agencia: "7", nombre_agencia: "LIMA / LIMA / ATE / ATE CO", departamento: "LIMA", provincia: "LIMA" }]) }));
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
const bandeja = (items: unknown[] = []) => ({
  items, total: items.length, limites: { espera: 5, transito: 7, agencia: 3, repartidor: 1 }, atrasadas: { total: items.length, provincia: 0, lima: items.length },
});
const conRecojo = (c = {}) => caso({
  tipo: "CAMBIO", estadoTexto: "Por recibir en almacén", vinculadoEstado: "ENTREGADO", vinculadoCourier: "Motorizado", etapa: "repartidor", recoge: ["1 × Polo azul"], puedeRecibir: true, puedeAnular: false,
  lineas: [{ itemId: "i1", variantId: "v1", cantidad: 1, precioNeto: 50, quePaso: "llego_otro", solucion: "cambiar", ubicacion: null, nombre: "Polo negro", llego: "Polo azul" }], ...c,
});
const devolucion = (c = {}) => ({ ...conRecojo(), dias: 4, zona: "lima", limite: 1, atrasada: true, avisos: 1, ...c });
const mostrar = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>{ui}</QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  mockRol = "ADMIN";
  api.getCambios.mockResolvedValue({ items: [] });
  api.getDevoluciones.mockResolvedValue(bandeja());
  api.getCambiosPedido.mockResolvedValue(pedido());
  api.getTarifaEnvio.mockResolvedValue(null);
  api.getDatosDevolucion.mockResolvedValue(null);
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
  const base = { cliente: "Ana Pérez", orderNumber: "ORD-1", entrega: ["1 × Polo negro"], recoge: [] as string[], pagaEnvio: "negocio" as const, costoEnvio: 8, enAgencia: false, cobrar: 50, aFavor: 0, destinoAFavor: null };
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

describe("FEAT-44 T3 — cambio con recojo", () => {
  beforeAll(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: jest.fn().mockResolvedValue(undefined) } }));
  const elegir = async (nombre: RegExp, opcion: string) => userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[0], opcion);

  it("cambia por otro producto más caro: cobra la diferencia y paga antes de enviar", async () => {
    api.getProductosNuevos.mockResolvedValue([
      { variantId: "v7", productoId: "p7", nombre: "Polo negro", variante: "L", sku: "PL", imagen: null, precio: 70, stock: 0, mismoProducto: true },
      { variantId: "v8", productoId: "p8", nombre: "Casaca", variante: null, sku: "CA", imagen: null, precio: 70, stock: 3, mismoProducto: false },
    ]);
    api.crearCambio.mockResolvedValue(conRecojo());
    api.calcularCambio.mockResolvedValue({ ajuste: 0, total: 89, pagado: 89, cubierto: 89, totalNuevo: 109, cobrar: 32, cobrarDelOriginal: 0, envioCliente: 12, aFavor: 0 });
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    await elegir(/Qué pasó/, "quiere_cambiar");
    await elegir(/Qué quiere/, "cambiar");
    expect(await screen.findByRole("button", { name: /Polo negro.*sin stock/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Casaca.*3 u\..*S\/ 70\.00/ }));
    await elegir(/Error de/, "cliente");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /Motivo/ }), screen.getAllByRole("option").filter((o) => o.closest("select")?.id === screen.getByRole("combobox", { name: /Motivo/ }).id)[1]);
    await userEvent.type(screen.getByLabelText("Costo del envío, ida y vuelta (S/)"), "12");
    await elegir(/El nuevo cuesta más/, "cobra_diferencia");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /aceptó/ }), "whatsapp");
    await elegir(/Cuándo paga S\/ 32\.00/, "antes");
    expect(screen.getByTestId("cambio-resumen")).toHaveTextContent(/Se recoge en su casa.*Polo negro/);
    const crear = screen.getByRole("button", { name: "Crear" });
    await waitFor(() => expect(crear).toBeEnabled());
    await userEvent.click(crear);
    await waitFor(() => expect(api.crearCambio).toHaveBeenCalledWith("o1", expect.objectContaining({
      reglaPrecio: "cobra_diferencia", momentoPago: "antes", lineas: [expect.objectContaining({ itemId: "i1", quePaso: "quiere_cambiar", solucion: "cambiar" })],
    })));
  });

  it("el costo del envío viene con la tarifa del courier y respeta el que escribe la persona; sin devolución no ofrece devolver dinero", async () => {
    api.getTarifaEnvio.mockResolvedValue(9);
    api.calcularCambio.mockResolvedValue({ ajuste: 0, total: 89, pagado: 89, cubierto: 89, totalNuevo: 79, cobrar: 0, cobrarDelOriginal: 0, envioCliente: 0, aFavor: 10 });
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    await elegir(/Qué pasó/, "falto");
    await elegir(/Qué quiere/, "enviar");
    await elegir(/Dónde está/, "almacen");
    const costo = await screen.findByLabelText("Costo del envío (S/)");
    await waitFor(() => expect(costo).toHaveValue("9"));
    expect(screen.getByText("Tarifa del courier.")).toBeInTheDocument();
    await userEvent.clear(costo);
    await userEvent.type(costo, "15");
    expect(costo).toHaveValue("15");
    expect(await screen.findByText("Saldo para su próxima compra")).toBeInTheDocument();
    expect(screen.queryByText("Devolver el dinero")).not.toBeInTheDocument();
  });

  it("lo que queda a favor se puede compensar con otro producto del mismo envío (§8)", async () => {
    api.getTarifaEnvio.mockResolvedValue(9);
    const base = { ajuste: 0, total: 89, pagado: 89, cubierto: 89, totalNuevo: 79, cobrar: 0, cobrarDelOriginal: 0, envioCliente: 0 };
    api.calcularCambio.mockImplementation(async (_id: string, b: { aFavor?: string }) => (b.aFavor === "compensar" ? { ...base, totalNuevo: 89, aFavor: 0, compensado: 10 } : { ...base, aFavor: 10, compensado: 0 }));
    api.getProductosNuevos.mockResolvedValue([
      { variantId: "v9", productoId: "p9", nombre: "Medias", variante: "Negro", sku: "M", imagen: null, precio: 14, stock: 3, mismoProducto: false },
      { variantId: "v8", productoId: "p8", nombre: "Correa", variante: "", sku: "C", imagen: null, precio: 9, stock: 0, mismoProducto: false },
    ]);
    api.crearCambio.mockResolvedValue(caso());
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    await elegir(/Qué pasó/, "falto");
    await elegir(/Qué quiere/, "enviar");
    await elegir(/Dónde está/, "almacen");
    await userEvent.click(await screen.findByText("Enviar otro producto para compensar"));
    await elegir(/Error de/, "negocio");
    await elegir(/Motivo/, "Faltó en el empaque");
    await elegir(/El cliente aceptó/, "whatsapp");
    expect(await screen.findByText("Elige el producto para compensar.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Correa/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Medias/ }));
    expect(await screen.findByText("Cubre S/ 10.00 de saldo. Los S/ 4.00 restantes los asume el negocio.")).toBeInTheDocument();
    expect(screen.getByTestId("cambio-resumen")).toHaveTextContent(/1 × Medias · Negro/);
    const crear = screen.getByRole("button", { name: "Crear" });
    await waitFor(() => expect(crear).toBeEnabled());
    await userEvent.click(crear);
    await waitFor(() => expect(api.crearCambio).toHaveBeenCalledWith("o1", expect.objectContaining({ aFavor: "compensar", varianteCompensaId: "v9" })));
  });

  it("si no se puede calcular con el que compensa, se puede elegir otro", async () => {
    const base = { ajuste: 0, total: 89, pagado: 89, cubierto: 89, totalNuevo: 79, cobrar: 0, cobrarDelOriginal: 0, envioCliente: 0 };
    api.calcularCambio.mockImplementation(async (_id: string, b: { varianteCompensaId?: string }) => { if (b.varianteCompensaId) throw new Error("x"); return { ...base, aFavor: 10, compensado: 0 }; });
    api.getProductosNuevos.mockResolvedValue([
      { variantId: "v9", productoId: "p9", nombre: "Medias", variante: "Negro", sku: "M", imagen: null, precio: 14, stock: 3, mismoProducto: false },
      { variantId: "v7", productoId: "p7", nombre: "Muestra", variante: "", sku: "G", imagen: null, precio: 0, stock: 5, mismoProducto: false },
    ]);
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    await elegir(/Qué pasó/, "falto");
    await elegir(/Qué quiere/, "enviar");
    await elegir(/Dónde está/, "almacen");
    await userEvent.click(await screen.findByText("Enviar otro producto para compensar"));
    expect(await screen.findByRole("button", { name: /Muestra/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Medias/ }));
    expect((await screen.findAllByText(/No se pudo calcular/)).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "Cambiar" }));
    expect(await screen.findByRole("button", { name: /Medias/ })).toBeEnabled();
  });

  it("si el que compensa cuesta menos, el resto queda para la próxima compra", () => {
    expect(textoCompensa({ aFavor: 4, compensado: 6 }, 6)).toBe("Cubre S/ 6.00 de saldo. Quedan S/ 4.00 para su próxima compra.");
    expect(textoCompensa({ aFavor: 0, compensado: 10 }, 10)).toBe("Cubre S/ 10.00 de saldo.");
    const c = caso({ compensa: "Medias · Negro", compensado: 6, codigo: "ORD-1-C1" });
    expect(precioAcordado(c)).toBe("Compensado con Medias · Negro");
    expect(movimientosStock(c)).toContain("−1 Medias · Negro: sale con ORD-1-C1");
  });

  it("si no se pudo cargar la lista lo dice, en vez de «Sin solicitudes»", async () => {
    api.getCambios.mockRejectedValue(new Error("caído"));
    mostrar(<CambiosPorAtender onAbrir={jest.fn()} />);
    expect(await screen.findByText(/No se pudo cargar todo/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/Sin solicitudes/)).not.toBeInTheDocument();
  });

  it("lo que marcó el repartidor abre el formulario ya con el faltante, que no se puede quitar", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [caso({ estado: "por_definir", estadoTexto: "Por definir", origen: "repartidor", causa: null, motivo: null, lineas: [], vinculado: null, vinculadoId: null, faltan: [{ itemId: "i2", nombre: "Gorra", cantidad: 1 }] })] }));
    mostrar(<CambioDialog orderId="o1" cambioId="c1" onClose={jest.fn()} />);
    expect(await screen.findByText(/Lo reportó el repartidor/)).toBeInTheDocument();
    const que = screen.getAllByRole("combobox", { name: /Qué pasó/ });
    expect(que[1]).toHaveValue("falto");
    expect(que[1]).toBeDisabled();
    expect(que[0]).toBeEnabled();
    expect(screen.getByRole("button", { name: "Anular" })).toBeInTheDocument();
  });

  it("recibir en almacén: el correcto vuelve al stock; si llegó otro queda con diferencia y no ofrece pérdida todavía", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [conRecojo()] }));
    api.recibirCambio.mockResolvedValue(conRecojo());
    mostrar(<CambioDialog orderId="o1" cambioId="c1" paso="recibir" onClose={jest.fn()} />);
    const panel = await screen.findByRole("region", { name: "Recibir en almacén" });
    expect(within(panel).getByRole("button", { name: "Confirmar recepción" })).toBeDisabled();
    await userEvent.click(within(panel).getByRole("button", { name: /Llegó otro producto/ }));
    expect(within(panel).getByText(/sigue a cargo del repartidor/)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /pérdida/ })).not.toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: /Es el correcto/ }));
    await userEvent.click(within(panel).getByRole("button", { name: /Vuelve al stock/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Confirmar recepción" }));
    await waitFor(() => expect(api.recibirCambio).toHaveBeenCalledWith("c1", { lineas: [{ itemId: "i1", resultado: "stock" }] }));
  });

  it("con diferencia, solo el administrador la cierra como pérdida y confirma antes", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [conRecojo({ etapa: "diferencia", estadoTexto: "Recepción con diferencia", devNota: "No llegó Polo azul" })] }));
    api.recibirCambio.mockResolvedValue(conRecojo());
    const { unmount } = mostrar(<CambioDialog orderId="o1" cambioId="c1" paso="recibir" onClose={jest.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /^No llegó/ }));
    await userEvent.click(screen.getByRole("button", { name: /Cerrar como pérdida/ }));
    expect(api.recibirCambio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sí, cerrar como pérdida" }));
    await waitFor(() => expect(api.recibirCambio).toHaveBeenCalledWith("c1", expect.objectContaining({ lineas: [{ itemId: "i1", resultado: "perdida" }] })));
    unmount();
    mockRol = "OPERACIONES";
    mostrar(<CambioDialog orderId="o1" cambioId="c1" paso="recibir" onClose={jest.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /^No llegó/ }));
    expect(screen.queryByRole("button", { name: /Cerrar como pérdida/ })).not.toBeInTheDocument();
  });

  it("no pasó la revisión: se cierra sin cambio o se reprograma", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [conRecojo({ estadoTexto: "No se hizo el cambio", noSeHizo: true, revision: "mal", revisionNota: "Está manchado", puedeCerrarSinCambio: true, etapa: "no" })] }));
    api.cerrarSinCambio.mockResolvedValue(conRecojo());
    mostrar(<CambioDialog orderId="o1" cambioId="c1" onClose={jest.fn()} />);
    expect(await screen.findByText(/no pasó la revisión: Está manchado/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reprogramar" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Cerrar sin cambio" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, cerrar" }));
    await waitFor(() => expect(api.cerrarSinCambio).toHaveBeenCalledWith("c1"));
  });

  it("«Devoluciones por llegar»: atrasada en rojo, avisa con su número y Ventas no recibe ni cambia los días", async () => {
    api.getDevoluciones.mockResolvedValue(bandeja([devolucion()]));
    api.registrarAviso.mockResolvedValue({ avisos: 2 });
    const { unmount } = mostrar(<SolicitudesTab vistaInicial="devoluciones" />);
    const fila = await screen.findByTestId("devolucion-ORD-1-C1");
    expect(within(fila).getByText("4 de 1")).toBeInTheDocument();
    await userEvent.click(within(fila).getByRole("button", { name: /Avisar al repartidor/ }));
    await waitFor(() => expect(api.registrarAviso).toHaveBeenCalledWith("c1", expect.any(String)));
    expect((jest.requireMock("sonner").toast.success as jest.Mock)).toHaveBeenCalledWith("Mensaje copiado. Aviso 2 registrado.");
    expect(within(fila).getByRole("button", { name: /Recibir en almacén/ })).toBeInTheDocument();
    await userEvent.click(screen.getByText("Días para avisar"));
    const dias = screen.getByLabelText("El cliente no lo envía");
    await userEvent.clear(dias);
    await userEvent.type(dias, "0");
    expect(screen.getByRole("button", { name: "Guardar días" })).toBeDisabled();
    await userEvent.clear(dias);
    await userEvent.type(dias, "6");
    await userEvent.click(screen.getByRole("button", { name: "Guardar días" }));
    await waitFor(() => expect(api.guardarLimites).toHaveBeenCalledWith({ espera: 6, transito: 7, agencia: 3, repartidor: 1 }));
    unmount();
    mockRol = "VENTAS";
    mostrar(<SolicitudesTab vistaInicial="devoluciones" />);
    expect(within(await screen.findByTestId("devolucion-ORD-1-C1")).queryByRole("button", { name: /Recibir en almacén/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("El cliente no lo envía")).toBeDisabled();
  });

  it("aviso rojo solo si hay atrasadas", async () => {
    api.getDevoluciones.mockResolvedValue(bandeja([devolucion()]));
    mostrar(<AvisosGuias />);
    const aviso = await screen.findByTestId("aviso-devoluciones");
    expect(aviso).toHaveTextContent("1 devolución atrasada");
    expect(aviso).toHaveTextContent("Provincia: 0 · Lima: 1");
    expect(within(aviso).getByRole("link", { name: "Resolver ahora" })).toHaveAttribute("href", "/operaciones/guias?tab=solicitudes&ver=devoluciones");
  });

  it("Necesita atención: primero lo atrasado, después lo listo para despachar, sin repetir", async () => {
    api.getDevoluciones.mockResolvedValue(bandeja([devolucion()]));
    api.getCambios.mockResolvedValue({ items: [caso({ id: "c2", codigo: "ORD-2-C1", vinculado: "ORD-2-C1", vinculadoCourier: "Motorizado" }), conRecojo()] });
    mostrar(<CambiosPorAtender />);
    const filas = await screen.findAllByTestId(/^atender-/);
    expect(filas.map((f) => f.dataset.testid)).toEqual(["atender-ORD-1-C1", "atender-ORD-2-C1"]);
    expect(filas[0]).toHaveTextContent("4 días");
    expect(filas[1]).toHaveTextContent("Listo para despacharSale 1 × Polo negro con Motorizado");
    expect(within(filas[1]).getByRole("link", { name: /Asignar guía/ })).toHaveAttribute("href", "/operaciones/pedidos?tab=preparados&q=ORD-2-C1");
  });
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

describe("FEAT-44 T4 — cambio por Shalom", () => {
  const datos = { agencia: "Shalom — LIMA / LIMA / ATE / ATE CO", nombre: "Tienda SAC", documento: "20123456789", telefono: "999888777" };
  const sh = (c = {}) => ({ ...datos, conFoto: false, oficina: null, consultadoEn: null, llegoEn: null, retornoPaga: null, retornoPedidoEn: null, guia: "12345678", codigo: "AB12", conClave: true,
    estadoShalom: null, falta: null, otraOficina: false, recogidaSinRecibir: false, ...c });
  const porShalom = (c = {}, d = {}) => conRecojo({ porAgencia: true, etapa: "agencia", estadoTexto: "Por recoger en Shalom", vinculadoEstado: "PENDIENTE", vinculadoCourier: "Shalom", pagaEnvio: "cliente",
    entrega: ["1 × Polo negro"], devolucion: sh(d), ...c });
  const abrir = (c: unknown, paso?: "recibir" | "guia" | "consultar", onClose = jest.fn()) => {
    api.getCambiosPedido.mockResolvedValue(pedido({ enAgencia: true, cambios: [c] }));
    return mostrar(<CambioDialog orderId="o1" cambioId="c1" paso={paso} onClose={onClose} />);
  };

  it("cada estado con su botón", () => {
    const paso = (estadoTexto: string, etapa = "espera") => siguientePaso(porShalom({ estadoTexto, etapa }) as never)?.texto;
    expect(paso("Esperando que el cliente lo envíe")).toBe("Agregar datos de la guía");
    expect(paso("Falta la guía y el código del cliente")).toBe("Completar datos de la guía");
    expect(paso("Shalom no encuentra la guía")).toBe("Corregir datos de la guía");
    expect(paso("En camino a tu agencia", "transito")).toBe("Consultar Shalom");
    expect(paso("Falta la clave del cliente", "agencia")).toBe("Completar datos de la guía");
    expect(paso("Por recoger en Shalom", "agencia")).toBe("Recoger y recibir");
    expect(paso("Por pedir retorno en Shalom", "retorno")).toBe("Ya pedí el retorno");
    expect(paso("Falta registrar en Shalom", "recibido")).toBe("Registrar en Shalom");
    expect(grupoCambio({ estadoTexto: "Falta el código del cliente" })).toBe("Con el cliente");
  });

  it("mensajes: a dónde enviarlo, el recordatorio y el retorno; el courier no recoge nada", () => {
    const base = { cliente: "Ana Pérez", orderNumber: "ORD-1", entrega: ["1 × Polo negro"], recoge: ["1 × Polo azul"], costoEnvio: 16, enAgencia: true, cobrar: 0, aFavor: 0, destinoAFavor: null, devolucion: datos };
    const m = mensajeCliente({ ...base, pagaEnvio: "cliente" });
    expect(m).toContain("Envíanos 1 × Polo azul por Shalom con el envío pagado, a estos datos: agencia Shalom ATE CO, a nombre de Tienda SAC, RUC 20123456789, teléfono 999888777.");
    expect(m).toContain("El envío de ida y vuelta va por tu cuenta, como acordamos.");
    expect(m).not.toMatch(/repartidor/);
    expect(mensajeCliente({ ...base, pagaEnvio: "negocio" })).toMatch(/con el envío por pagar.*El envío lo asumimos nosotros/);
    expect(mensajeCliente({ ...base, pagaEnvio: "cliente", retornoPaga: "negocio" })).toMatch(/no pasó la revisión.*El retorno lo paga la tienda/);
    expect(mensajeAviso({ ...porShalom({ etapa: "espera" }), dias: 6 } as never)).toBe("Hola Ana, para tu cambio del pedido ORD-1 todavía nos falta que envíes 1 × Polo azul por Shalom a la agencia Shalom ATE CO. Cuando lo dejes, mándanos el número de guía, el código y la clave.");
    expect(mensajeAviso({ ...porShalom(), dias: 4 } as never)).toBe("Hay que recoger la guía 12345678 en Shalom ATE CO. Lleva 4 días en agencia.");
    expect(indicacionRecojo([etiqueta({ esVinculado: true, recoge: ["1 × Polo azul"], porAgencia: true })], 200)).toBe("");
    const aviso = (etapa: string) => mensajeAviso({ ...porShalom({ etapa } as never), dias: 2 } as never);
    expect(aviso("retorno")).toMatch(/pedir a Shalom el retorno de la guía 12345678/);
    expect(aviso("puerta")).toBe("ORD-1: falta recoger 1 × Polo azul de Ana Pérez.");
    expect(aviso("repartidor")).toMatch(/^Tienes pendiente entregar en almacén: 1 × Polo azul/);
    expect(aviso("diferencia")).toMatch(/^Revisar /);
  });

  it("registrar: usa los datos guardados del negocio y los manda con el cambio", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ enAgencia: true }));
    api.getDatosDevolucion.mockResolvedValue(datos);
    api.crearCambio.mockResolvedValue(porShalom({ etapa: "espera" }));
    api.calcularCambio.mockResolvedValue({ ajuste: -50, total: 89, pagado: 89, cubierto: 89, totalNuevo: 39, cobrar: 0, cobrarDelOriginal: 0, envioCliente: 0, aFavor: 0 });
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    const elegir = async (nombre: RegExp, opcion: string, n = 0) => userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[n], opcion);
    await elegir(/Qué pasó/, "quiere_cambiar");
    await elegir(/Qué quiere/, "devolver");
    const seccion = await screen.findByRole("region", { name: "Datos para la devolución" });
    await waitFor(() => expect(within(seccion).getByLabelText("A nombre de")).toHaveValue("Tienda SAC"));
    await elegir(/Error de/, "cliente");
    await elegir(/Motivo/, "No le gustó o se arrepintió");
    await userEvent.type(screen.getByLabelText("Costo del envío, ida y vuelta (S/)"), "0");
    await elegir(/aceptó/, "whatsapp");
    await waitFor(() => expect(screen.getByTestId("cambio-resumen")).toHaveTextContent(/Lo envía el cliente por Shalom.*Polo negro/));
    await userEvent.clear(within(seccion).getByLabelText("DNI o RUC"));
    expect(screen.getByRole("button", { name: "Crear" })).toBeDisabled();
    expect(screen.getByText("El documento tiene de 8 a 15 letras o números.")).toBeInTheDocument();
    await userEvent.type(within(seccion).getByLabelText("DNI o RUC"), "45678912");
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(api.crearCambio).toHaveBeenCalledWith("o1", expect.objectContaining({ devolucion: { ...datos, documento: "45678912" } })));
    await waitFor(() => expect(api.guardarDatosDevolucion).toHaveBeenCalledWith({ ...datos, documento: "45678912" }));
  });

  it("lo que faltó no va junto con una devolución por Shalom", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ enAgencia: true }));
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    const paso = await screen.findAllByRole("combobox", { name: /Qué pasó/ });
    await userEvent.selectOptions(paso[0], "falto");
    await userEvent.selectOptions(paso[1], "quiere_cambiar");
    const quiere = screen.getAllByRole("combobox", { name: /Qué quiere/ });
    await userEvent.selectOptions(quiere[0], "enviar");
    await userEvent.selectOptions(quiere[1], "devolver");
    expect(screen.getByText(/registra aparte lo que faltó/)).toBeInTheDocument();
  });

  it("la guía se completa por partes y solo manda lo nuevo", async () => {
    abrir(porShalom({ etapa: "espera", estadoTexto: "Falta el código y la clave del cliente" }, { codigo: null, conClave: false, falta: "Falta el código y la clave del cliente" }), "guia");
    await userEvent.type(await screen.findByLabelText("Clave"), "12");
    expect(screen.getByRole("button", { name: "Guardar datos" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Clave"), "34");
    await userEvent.type(screen.getByLabelText("Código"), "xy9z");
    await userEvent.click(screen.getByRole("button", { name: "Guardar datos" }));
    await waitFor(() => expect(api.guardarGuiaCliente).toHaveBeenCalledWith("c1", { codigo: "XY9Z", clave: "1234" }));
  });

  it("consultar desde la lista consulta una vez; si Shalom no responde lo dice", async () => {
    api.consultarShalom.mockResolvedValue({ consultado: false });
    abrir(porShalom({ etapa: "transito", estadoTexto: "En camino a tu agencia" }), "consultar");
    await waitFor(() => expect(jest.requireMock("sonner").toast.error).toHaveBeenCalledWith(expect.stringMatching(/Shalom no respondió/)));
    expect(api.consultarShalom).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Ya llegó, marcar a mano" })).toBeInTheDocument();
  });

  it("recoger y recibir: muestra los datos, la clave al tocarla, y despacha abriendo la guía del vinculado", async () => {
    api.verClaveCliente.mockResolvedValue("4321");
    api.recibirCambio.mockResolvedValue(porShalom({ etapa: "recibido", vinculadoEstado: "PREPARADO" }));
    const cerrar = jest.fn();
    abrir(porShalom(), "recibir", cerrar);
    const panel = await screen.findByRole("region", { name: "Recibir en almacén" });
    expect(panel).toHaveTextContent(/Recojo en agencia Shalom.*Nro tracking12345678.*CódigoAB12.*FleteLo pagó el cliente/);
    await userEvent.click(within(panel).getByRole("button", { name: "Ver clave" }));
    expect(await within(panel).findByText("4321")).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: /Es el correcto/ }));
    await userEvent.click(within(panel).getByRole("button", { name: /Vuelve al stock/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Recibir y despachar el cambio" }));
    await waitFor(() => expect(mockIr).toHaveBeenCalledWith("/operaciones/pedidos?tab=preparados&q=ORD-1-C1&guia=h1"));
    expect(cerrar).toHaveBeenCalled();
  });

  it("si el pago sigue sin validar, recibe pero no va a despachar", async () => {
    api.recibirCambio.mockResolvedValue(porShalom({ etapa: "recibido", vinculadoEstado: "PENDIENTE", pagoPendiente: true }));
    abrir(porShalom(), "recibir");
    const panel = await screen.findByRole("region", { name: "Recibir en almacén" });
    await userEvent.click(within(panel).getByRole("button", { name: /Es el correcto/ }));
    await userEvent.click(within(panel).getByRole("button", { name: /Merma/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Recibir y despachar el cambio" }));
    await waitFor(() => expect(jest.requireMock("sonner").toast.error).toHaveBeenCalledWith(expect.stringMatching(/falta validar el pago/)));
    expect(mockIr).not.toHaveBeenCalled();
  });

  it("en la agencia: rechazar elige quién paga el retorno; la clave que no sirve se pide otra vez", async () => {
    const { unmount } = abrir(porShalom(), "recibir");
    await userEvent.click(await screen.findByRole("button", { name: /No está como se entregó/ }));
    expect(screen.getByLabelText("Paga el retorno")).toHaveValue("cliente");
    await userEvent.selectOptions(screen.getByLabelText("Paga el retorno"), "negocio");
    await userEvent.click(screen.getByRole("button", { name: "Rechazar el cambio" }));
    await waitFor(() => expect(api.rechazarDevolucion).toHaveBeenCalledWith("c1", { paga: "negocio" }));
    unmount();
    abrir(porShalom(), "recibir");
    await userEvent.click(await screen.findByRole("button", { name: /La clave no funciona/ }));
    await userEvent.click(screen.getByRole("button", { name: "Pedir la clave otra vez" }));
    await waitFor(() => expect(api.claveNoFunciona).toHaveBeenCalledWith("c1"));
  });

  it("sin la clave igual se puede recibir, si Shalom lo entregó", async () => {
    abrir(porShalom({ estadoTexto: "Falta la clave del cliente", puedeRecibir: true }, { conClave: false }));
    expect(await screen.findByRole("button", { name: "Completar datos de la guía" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Recibir" }));
    expect(await screen.findByRole("button", { name: /Es el correcto/ })).toBeInTheDocument();
  });

  it("retorno: se confirma antes de cerrar el caso", async () => {
    abrir(porShalom({ etapa: "retorno", estadoTexto: "Por pedir retorno en Shalom" }, { retornoPaga: "cliente" }));
    expect(await screen.findByRole("list", { name: "Avance" })).toHaveTextContent(/No pasó la revisión: sin cambio.*Retorno al cliente pedido en Shalom/);
    await userEvent.click(screen.getByRole("button", { name: "Ya pedí el retorno" }));
    expect(api.retornoPedido).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sí, ya lo pedí" }));
    await waitFor(() => expect(api.retornoPedido).toHaveBeenCalledWith("c1"));
  });

  it("Ventas no ve la clave ni recibe", async () => {
    mockRol = "VENTAS";
    abrir(porShalom(), "recibir");
    const envio = await screen.findByRole("region", { name: "Envío del cliente por Shalom" });
    expect(envio).toHaveTextContent("ClaveYa la mandó");
    expect(screen.queryByRole("button", { name: "Ver clave" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Recibir en almacén" })).not.toBeInTheDocument();
  });

  it("alerta de llegada: con una muestra cuál es y se recibe; con varias lleva a la bandeja", async () => {
    const llego = (c = {}) => ({ ...porShalom(c), dias: 0, limite: 3, atrasada: false, zona: "provincia" });
    const cola = (items: unknown[]) => ({ ...bandeja(items), atrasadas: { total: 0, provincia: 0, lima: 0 } });
    api.getDevoluciones.mockResolvedValue(cola([llego()]));
    const { unmount } = mostrar(<AvisosGuias />);
    const aviso = await screen.findByTestId("aviso-llegaron");
    expect(aviso).toHaveTextContent("1 devolución llegó a tu agenciaShalom ATE CO · Ana Pérez · 1 × Polo azul · Guía 12345678. Recógela para despachar el cambio.");
    expect(within(aviso).getByRole("button", { name: "Recoger y recibir" })).toBeInTheDocument();
    unmount();
    api.getDevoluciones.mockResolvedValue(cola([llego(), llego({ id: "c2" })]));
    mostrar(<AvisosGuias />);
    expect(await screen.findByTestId("aviso-llegaron")).toHaveTextContent("2 devoluciones llegaron a tu agencia");
    expect(screen.getByRole("link", { name: "Ver devoluciones" })).toBeInTheDocument();
  });

  it("bandeja: guía, código, última consulta y aviso de otra oficina", async () => {
    api.getDevoluciones.mockResolvedValue(bandeja([{ ...porShalom({ etapa: "transito", estadoTexto: "En camino a tu agencia" }, { otraOficina: true, oficina: "HUACHO", consultadoEn: new Date().toISOString() }), dias: 1, limite: 7, atrasada: false, zona: "provincia" }]));
    mostrar(<SolicitudesTab vistaInicial="devoluciones" />);
    const fila = await screen.findByTestId("devolucion-ORD-1-C1");
    expect(fila).toHaveTextContent(/Guía 12345678 · Código AB12 · Shalom ATE CO/);
    expect(fila).toHaveTextContent(/Consultado a Shalom:/);
    expect(fila).toHaveTextContent("Va a otra agencia: HUACHO.");
  });
});

describe("link del cliente", () => {
  const reporte = { itemId: "i2", nombre: "Gorra", quePaso: "quiere_cambiar" as const, comentario: "Me queda chica" };
  const reportado = (c = {}) => caso({ estado: "por_definir", estadoTexto: "Por definir", origen: "cliente_link", causa: null, motivo: null, lineas: [], vinculado: null, vinculadoId: null, vinculadoEstado: null, creadoNombre: "Cliente", tipo: "CAMBIO", reporte, ...c });

  it("lo que reportó el cliente se lee en Solicitudes y abre el formulario con su producto", async () => {
    api.getCambios.mockResolvedValue({ items: [reportado()] });
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [reportado()] }));
    mostrar(<SolicitudesTab />);
    expect(await screen.findByText(/Me queda chica/)).toBeInTheDocument();
    expect(screen.getByText(/Lo reportó el cliente en su link/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Definir solución/ }));
    const dialogo = await screen.findByRole("dialog");
    expect(await within(dialogo).findByText(/El cliente reportó en su link/)).toHaveTextContent("Gorra, quiere cambiarlo");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Anular" }));
    expect(within(dialogo).getByText(/No se hará nada con lo que reportó/)).toBeInTheDocument();
  });

  it("mientras no acepta: espera al cliente, y el mensaje y el link llevan su token", async () => {
    const c = caso({ acuerdoMedio: "link", faltaAceptar: true, estadoTexto: "Falta que el cliente acepte" });
    expect(grupoCambio(c)).toBe("Con el cliente");
    expect(siguientePaso(c as never)).toBeNull();
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [c] }));
    rememberTrackingTokens({ orderNumber: "ORD-1", trackingToken: "tok" });
    const user = userEvent.setup();
    const escribir = jest.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    mostrar(<CambioDialog orderId="o1" cambioId="c1" onClose={jest.fn()} />);
    expect(await screen.findByText("Link (pendiente)")).toBeInTheDocument();
    expect(screen.getByText(/falta que acepte en su link/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Link del cliente" }));
    expect(escribir).toHaveBeenLastCalledWith(expect.stringContaining("/rastreo/ORD-1?t=tok"));
    await user.click(screen.getByRole("button", { name: "Copiar mensaje" }));
    expect(escribir).toHaveBeenLastCalledWith(expect.stringMatching(/acepta en tu link: .*\/rastreo\/ORD-1\?t=tok/));
  });

  it("al crearlo avisa que sigue cuando el cliente acepte, no que ya salió", async () => {
    api.crearCambio.mockResolvedValue(caso({ acuerdoMedio: "link", faltaAceptar: true }));
    mostrar(<CambioDialog orderId="o1" onClose={jest.fn()} />);
    const elegir = async (nombre: RegExp, opcion: string) => userEvent.selectOptions((await screen.findAllByRole("combobox", { name: nombre }))[0], opcion);
    await elegir(/Qué pasó/, "No llegó");
    await elegir(/Qué quiere/, "Enviárselo");
    await elegir(/Dónde está/, "almacen");
    await elegir(/Error de/, "Negocio");
    await elegir(/Motivo/, "Faltó en el empaque");
    await userEvent.type(screen.getByLabelText(/Costo del envío/), "8");
    await elegir(/aceptó/, "link");
    const guardar = screen.getByRole("button", { name: "Crear" });
    await waitFor(() => expect(guardar).toBeEnabled());
    await userEvent.click(guardar);
    await waitFor(() => expect(jest.requireMock("sonner").toast.success).toHaveBeenCalledWith("Listo. Copia el mensaje: sigue cuando el cliente acepte en su link."));
    expect(api.crearCambio).toHaveBeenCalledWith("o1", expect.objectContaining({ acuerdoMedio: "link" }));
  });

  it("ya aceptó: lo dice con la fecha y el mensaje no lo vuelve a pedir", async () => {
    api.getCambiosPedido.mockResolvedValue(pedido({ cambios: [caso({ acuerdoMedio: "link", faltaAceptar: false, aceptadoEn: new Date().toISOString() })] }));
    mostrar(<CambioDialog orderId="o1" cambioId="c1" onClose={jest.fn()} />);
    expect(await screen.findByText(/^Link \((?!pendiente)/)).toBeInTheDocument();
    expect(mensajeCliente({ cliente: "Ana", orderNumber: "ORD-1", entrega: ["1 × Polo"], recoge: [], pagaEnvio: "negocio", costoEnvio: 8, enAgencia: false, cobrar: 0, aFavor: 0, destinoAFavor: null, faltaAceptar: false })).not.toContain("acepta");
  });
});
