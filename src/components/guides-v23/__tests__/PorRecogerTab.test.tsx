import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgencyPickupOrder } from "@/services/courierLiquidationsService";
import { rememberTrackingToken } from "@/lib/trackingToken";
import { avisoEntregado, mensajeRecordatorio, PorRecogerTab, porQueSigueAhi, queToca } from "../PorRecogerTab";

const getAgencyPickup = jest.fn();
const markAgencyPickup = jest.fn();
const logWhatsapp = jest.fn();
const trackShalomMassive = jest.fn();
let duenoId = "otro";
jest.mock("@/services/shalomService", () => ({ trackShalomMassive: (...a: unknown[]) => trackShalomMassive(...a) }));
jest.mock("@/services/courierLiquidationsService", () => ({
  getAgencyPickup: (...a: unknown[]) => getAgencyPickup(...a),
  markAgencyPickup: (...a: unknown[]) => markAgencyPickup(...a),
  logWhatsapp: (...a: unknown[]) => logWhatsapp(...a),
  liquidationErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", company: { id: "c1", name: "Mi Tienda", userId: duenoId, stores: [{ id: "s1" }] }, user: { id: "u1" } } }) }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));
const getRetornos = jest.fn();
const confirmarRetorno = jest.fn();
const enviarAOperaciones = jest.fn();
const perderEnAgencia = jest.fn();
jest.mock("@/services/retornosService", () => ({
  getRetornos: (...a: unknown[]) => getRetornos(...a),
  confirmarRetorno: (...a: unknown[]) => confirmarRetorno(...a),
  enviarAOperaciones: (...a: unknown[]) => enviarAOperaciones(...a),
  perderEnAgencia: (...a: unknown[]) => perderEnAgencia(...a),
  getRetornosPedido: () => Promise.resolve({ retornos: [], pedido: { pagado: 0, porValidar: 0, gastado: 0 }, permisos: {}, config: { creditoDias: 90, destinoDinero: "NEGOCIO" } }),
}));
const documentos = jest.fn();
jest.mock("@/features/sunat/sunat-document/utils/fetch-all-sunat-documents", () => ({ fetchAllSunatDocuments: () => documentos() }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

const pedido = (n: number, cambios: Partial<AgencyPickupOrder> = {}) => ({
  guideId: "g1", orderId: `o${n}`, orderNumber: `ORD-${n}`, customerName: "Ana Paz", customerPhone: "987654321", district: "Piura",
  agencyName: "Piura Centro", tracking: "7001", codigo: "AB12", courierId: "k1", courierName: "Shalom", conApi: true, etapa: "agencia", dias: 4, limite: 30, aviso: "recordatorio",
  recordatorio: null, debe: 0, costoProducto: 40, costoRecuperar: 16, incluyeIda: false,
  convieneDejarlo: false, entregadoAMano: false, solicitud: null, clave: null, ...cambios,
}) as unknown as AgencyPickupOrder;
const mostrar = (pedidos: AgencyPickupOrder[]) => {
  getAgencyPickup.mockResolvedValue({
    today: "2026-12-24", resumen: { pasaronLimite: 0, pidenRetorno: 0, couriers: [] },
    couriers: [{ courierId: "k1", name: "Shalom", dias: [3, 7, 15, 20, 25, 30] }], pedidos,
  });
  render(<QueryClientProvider client={new QueryClient()}><PorRecogerTab /></QueryClientProvider>);
};
const PERMISOS = { operar: true, acordar: true, anular: true };
const responder = (items: unknown[] = [], permisos = PERMISOS) => getRetornos.mockResolvedValue({
  items, total: items.length, pagina: 1, porPagina: 50, couriers: ["Shalom"], permisos,
  resumen: { enCamino: 2, demorados: 1, porResolver: 3, sinResolver: 1, cerrados: 4 }, config: { diasSinResolver: 3, creditoDias: 90, destinoDinero: "NEGOCIO" },
});
beforeEach(() => { jest.clearAllMocks(); duenoId = "otro"; documentos.mockResolvedValue([]); responder(); });

it("dice qué toca y por qué sigue ahí", () => {
  expect(queToca(pedido(1, { aviso: "paso_limite" })).texto).toBe("Pasó el límite");
  expect(queToca(pedido(1, { recordatorio: 1 })).texto).toBe("Toca recordatorio");
  expect(queToca(pedido(1)).texto).toBe("Recordatorio enviado");
  expect(queToca(pedido(1, { aviso: "paso_limite", dias: 34 })).texto).toBe("Pasó el límite hace 4 días");
  expect(porQueSigueAhi(pedido(1, { debe: 25 }))).toContain("Debe su saldo");
  expect(porQueSigueAhi(pedido(1))).toBe("Pagado, no lo recoge");
});

it("un pedido que figura entregado dice de cuándo es el dato de Shalom", () => {
  const ahora = Date.parse("2026-12-28T15:00:00Z");
  const o = (confirmadoEl: string | null) => pedido(1, { entregadoAMano: true, confirmadoEl });
  expect(avisoEntregado(o("2026-12-28T12:00:00Z"), ahora)).toBe("Figura como entregado, pero Shalom dice que sigue en agencia.");
  expect(avisoEntregado(o("2026-12-24T15:40:00Z"), ahora)).toContain("(dato del 24/12)");
  expect(avisoEntregado(o(null), ahora)).toContain("Confírmalo con Shalom");
});

it("sin costos (Operaciones) no dice que hay S/ 0 en riesgo", async () => {
  mostrar([pedido(1, { aviso: "pide_retorno", costoProducto: null, costoRecuperar: null })]);
  expect(await screen.findByText("antes de que venza")).toBeInTheDocument();
  expect(screen.queryByText(/en riesgo/)).not.toBeInTheDocument();
});

it("con costos dice cuánto producto está en riesgo", async () => {
  mostrar([pedido(1, { aviso: "pide_retorno" })]);
  expect(await screen.findByText(/en riesgo: .*40/)).toBeInTheDocument();
});

it("al abrir pregunta una sola vez a Shalom por los que figuran entregados y recarga", async () => {
  trackShalomMassive.mockResolvedValue([]);
  const porConfirmar = [{ orderNumber: "12345678", orderCode: "ABCD" }];
  getAgencyPickup.mockResolvedValue({ today: "2026-12-24", resumen: { pasaronLimite: 0, pidenRetorno: 0, couriers: [] }, couriers: [], pedidos: [pedido(1)], porConfirmar });
  render(<QueryClientProvider client={new QueryClient()}><PorRecogerTab /></QueryClientProvider>);
  await waitFor(() => expect(getAgencyPickup).toHaveBeenCalledTimes(2), { timeout: 4000 });
  expect(trackShalomMassive).toHaveBeenCalledTimes(1);
  expect(trackShalomMassive).toHaveBeenCalledWith("t", porConfirmar);
});

it("el recordatorio dice dónde recoger y el saldo", () => {
  const texto = mensajeRecordatorio(pedido(7, { debe: 25 }), "Mi Tienda");
  expect(texto).toContain("Piura Centro");
  expect(texto).toContain("25");
});

it("confirma los retornos marcados y lo que ya no está se da por perdido con su ventana", async () => {
  confirmarRetorno.mockResolvedValue([{ orderId: "o1", orderNumber: "ORD-1", ok: true, retornoId: "r1" }]);
  mostrar([pedido(1), pedido(2)]);
  await userEvent.click(await screen.findByRole("checkbox", { name: "Marcar ORD-1" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Ya pedí el retorno (1)" })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: "Ya pedí el retorno (1)" }));
  const ventana = await screen.findByRole("dialog");
  expect(confirmarRetorno).not.toHaveBeenCalled();
  await userEvent.click(within(ventana).getByRole("button", { name: /^Cancelar$/ }));
  const fila = screen.getByText("ORD-2").closest("tr")!;
  await userEvent.click(within(fila).getByRole("button", { name: "Dejarlo perder" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("ORD-2");
  expect(perderEnAgencia).not.toHaveBeenCalled();
});

it("las tarjetas filtran y se puede quitar el filtro", async () => {
  mostrar([pedido(1), pedido(2, { aviso: "paso_limite", dias: 33 })]);
  await userEvent.click(await screen.findByRole("button", { name: /Pasaron el límite/ }));
  expect(screen.queryByText("ORD-1")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Quitar filtro: pasaron el límite" }));
  expect(screen.getByText("ORD-1")).toBeInTheDocument();
});

it("sin permiso de Operaciones no se pide un retorno", async () => {
  responder([], { operar: false, acordar: true, anular: false });
  mostrar([pedido(1)]);
  const fila = (await screen.findByText("ORD-1")).closest("tr")!;
  expect(within(fila).queryByRole("button", { name: "Pedir el retorno" })).toBeNull();
  expect(within(fila).queryByRole("button", { name: "Dejarlo perder" })).toBeNull();
});

const retorno = (cambios: object = {}) => ({
  id: "r1", orderId: "o9", orderNumber: "ORD-9", origen: "no_recogido", estado: "recibido", orderStatus: "DEVUELTO_POR_RESOLVER", nroEnvio: 1, cliente: "Ana Paz",
  telefono: "987654321", courier: "Shalom", courierId: "k1", agencia: "Piura Centro", ciudad: "Piura", solicitud: { fecha: "2026-12-10", por: "Luz", numero: null },
  dias: 14, demorado: true, decision: "nuevo_envio", stock: "listo", recibidoEn: "2026-12-20", productos: [{ itemId: "i1", nombre: "Polo", cantidad: 1 }],
  lineas: [{ itemId: "i1", nombre: "Polo", cantidad: 1, recepcion: "bueno" }], dinero: { total: 50, pagado: 50, porValidar: 0, debe: 0, reversas: [] },
  costos: { gastado: 16, nuevo: 10 }, nuevo: { monto: 10, momento: "antes", pago: "ok", agencia: "Trujillo", ciudad: "Trujillo", courier: "Shalom", costo: 10 },
  listo: { paquete: true, producto: true }, puedeEnviar: true, puedeCancelar: false, aviso: null, resultado: null, motivo: null, guiaActual: null, trackingActual: null, cerradoEn: null, cerradoPor: null, ...cambios,
});

it("lo que está listo se envía a Operaciones; con el pago por validar no", async () => {
  enviarAOperaciones.mockResolvedValue(retorno({ estado: "reenviado", resultado: "reenviado" }));
  responder([retorno(), retorno({ id: "r2", orderId: "o10", orderNumber: "ORD-10", puedeEnviar: false, nuevo: { monto: 10, momento: "antes", pago: "val", agencia: "Trujillo", ciudad: "Trujillo", courier: "Shalom", costo: 10 } })]);
  mostrar([pedido(1)]);
  await userEvent.click(await screen.findByRole("tab", { name: /De vuelta, por resolver/ }));
  const espera = await screen.findByTestId("retorno-ORD-10");
  expect(within(espera).getByRole("button", { name: "Enviar a Operaciones" })).toBeDisabled();
  expect(within(espera).getByRole("link", { name: "Ir a Validar pagos" })).toBeInTheDocument();
  expect(within(espera).queryByRole("button", { name: "Cambiar" })).toBeNull();
  await userEvent.click(within(screen.getByTestId("retorno-ORD-9")).getByRole("button", { name: "Enviar a Operaciones" }));
  await waitFor(() => expect(enviarAOperaciones).toHaveBeenCalledWith("r1"));
  expect(await screen.findByRole("tab", { name: /Cerrados/, selected: true })).toBeInTheDocument();
});

it("un retorno en camino: recibir, escribirle y, si está demorado, a Merma", async () => {
  responder([retorno({ estado: "en_camino", decision: null, nuevo: null, stock: null, lineas: [] })]);
  mostrar([pedido(1)]);
  await userEvent.click(await screen.findByRole("tab", { name: /Retornos pedidos/ }));
  const fila = await screen.findByTestId("retorno-ORD-9");
  expect(within(fila).getByRole("button", { name: "Decidir" })).toBeEnabled();
  expect(within(fila).getByRole("button", { name: "Marcar: llegó a tu agencia" })).toBeEnabled();
  expect(within(fila).queryByRole("button", { name: "Cancelar retorno" })).toBeNull();
  expect(within(fila).getByRole("button", { name: "No llegó, a Merma" })).toBeEnabled();
  await userEvent.click(within(fila).getByRole("button", { name: "Escribirle" }));
  const texto = (await screen.findByRole("textbox", { name: /Mensaje para ORD-9/ })) as HTMLTextAreaElement;
  expect(texto.value).toContain("está volviendo a nuestra tienda");
  expect(texto.value).not.toMatch(/clave/i);
});

it("sin API: marca la llegada con fecha y no deja cerrar un pedido que debe", async () => {
  markAgencyPickup.mockResolvedValue({ hechos: 1, omitidos: [] });
  mostrar([pedido(3, { conApi: false, etapa: "por_llegar", dias: null }), pedido(4, { conApi: false, debe: 10 })]);
  expect(await screen.findByRole("button", { name: "Ya lo recogió" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Ya llegó a la agencia" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o3"], accion: "llego", fecha: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }));
});

it("quien no es dueño envía la clave lista con el link, y queda anotado", async () => {
  logWhatsapp.mockResolvedValue({ ok: true });
  rememberTrackingToken("ORD-6", "tok");
  jest.spyOn(window, "open").mockReturnValue(null);
  mostrar([
    pedido(6, { clave: { estado: "lista", label: "Lista para enviar" } }),
    pedido(7, { clave: { estado: "debe_saldo", label: "Debe su saldo" }, debe: 10 }),
    pedido(8, { clave: { estado: "lista", label: "Lista para enviar" }, solicitud: "clave" }),
  ]);
  await userEvent.click(await screen.findByRole("button", { name: "Enviar clave" }));
  const texto = (await screen.findByRole("textbox", { name: /Mensaje para ORD-6/ })) as HTMLTextAreaElement;
  expect(texto.value).toContain("/rastreo/ORD-6?t=tok");
  await userEvent.click(screen.getByRole("button", { name: /Abrir WhatsApp/ }));
  expect(logWhatsapp).toHaveBeenCalledWith("c1", { kind: "clave_recojo", guideId: "g1", orderIds: ["o6"] });
});

it("el dueño sigue como hoy en Por recoger", async () => {
  duenoId = "u1";
  mostrar([pedido(6, { clave: { estado: "lista", label: "Lista para enviar" } })]);
  expect(await screen.findByText("ORD-6")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Enviar clave" })).toBeNull();
});

it("al confirmar viene marcado que ya se pidió, con la fecha de hoy y el tracking del courier; todos quedan resaltados", async () => {
  mostrar([pedido(1), pedido(2)]);
  confirmarRetorno.mockResolvedValue([{ orderId: "o1", orderNumber: "ORD-1", ok: true }, { orderId: "o2", orderNumber: "ORD-2", ok: false, message: "Ya lo recogió" }]);
  await userEvent.click(await screen.findByLabelText("Marcar ORD-1"));
  await userEvent.click(screen.getByLabelText("Marcar ORD-2"));
  await userEvent.click(screen.getByRole("button", { name: "Ya pedí el retorno (2)" }));
  expect(screen.getByText("ORD-1 · Guía 7001 · Código AB12 · Piura Centro · Ana Paz")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Confirmar retorno" }));
  expect(confirmarRetorno).toHaveBeenCalledWith({ pedido_ids: ["o1", "o2"], ya_pedido: true, pedido_en: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  expect(await screen.findByRole("tab", { name: /Retornos pedidos/, selected: true })).toBeInTheDocument();
});

it("si no cargan los retornos, lo dice y deja reintentar", async () => {
  getRetornos.mockRejectedValue(new Error("caído"));
  mostrar([pedido(1)]);
  expect(await screen.findByText("No se pudieron cargar los retornos.", {}, { timeout: 5000 })).toBeInTheDocument();
});

const boleta = { id: "b1", orderId: "o9", taxDocumentType: "03", cdrStatus: "ACCEPTED", voidStatus: null, series: "B001", correlative: "5", referenceDocumentId: null, taxDocumentPayload: { totals: { grandTotal: 50 } } };
const anulado = (reversas: object[]) => retorno({ estado: "anulado", resultado: "anulado", decision: "anulado", nuevo: null, dinero: { total: 50, pagado: 50, porValidar: 0, debe: 0, reversas } });
const verCerrados = async () => { mostrar([pedido(1)]); await userEvent.click(await screen.findByRole("tab", { name: /Cerrados/ })); return screen.findByTestId("retorno-ORD-9"); };

it("un anulado con crédito y boleta avisa que falta la nota y lleva a emitirla con el monto", async () => {
  documentos.mockResolvedValue([boleta]);
  responder([anulado([{ destino: "CREDITO", monto: 34, medio: null, operacion: null, notaCredito: true }])]);
  const fila = await verCerrados();
  expect(await within(fila).findByText("Falta la nota de crédito de B001-5")).toBeInTheDocument();
  expect(within(fila).getByRole("link", { name: "Emitir nota de crédito" })).toHaveAttribute("href", "/facturacion?nota=o9&queda=16.00");
});

it("con la nota ya emitida lo dice y no la vuelve a pedir", async () => {
  documentos.mockResolvedValue([boleta, { ...boleta, id: "n1", taxDocumentType: "07", series: "BC01", correlative: "3", referenceDocumentId: "b1" }]);
  responder([anulado([{ destino: "DEVOLVER", monto: 50, medio: "YAPE", operacion: null, notaCredito: true }])]);
  const fila = await verCerrados();
  expect(await within(fila).findByText(/Nota de crédito BC01-3/)).toBeInTheDocument();
  expect(within(fila).queryByRole("link", { name: "Emitir nota de crédito" })).toBeNull();
});

it("si el dinero quedó en el negocio no pide ninguna nota", async () => {
  documentos.mockResolvedValue([boleta]);
  responder([anulado([{ destino: "NEGOCIO", monto: 50, medio: null, operacion: null, notaCredito: false }])]);
  const fila = await verCerrados();
  expect(within(fila).queryByRole("link", { name: "Emitir nota de crédito" })).toBeNull();
  expect(documentos).not.toHaveBeenCalled();
});
