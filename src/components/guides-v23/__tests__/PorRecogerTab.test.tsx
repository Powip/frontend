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
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

const pedido = (n: number, cambios: Partial<AgencyPickupOrder> = {}) => ({
  guideId: "g1", orderId: `o${n}`, orderNumber: `ORD-${n}`, customerName: "Ana Paz", customerPhone: "987654321", district: "Piura",
  agencyName: "Piura Centro", courierId: "k1", courierName: "Shalom", conApi: true, etapa: "agencia", dias: 4, limite: 30, aviso: "recordatorio",
  recordatorio: null, diasRetorno: null, retornoDemorado: false, debe: 0, costoProducto: 40, costoRecuperar: 16, incluyeIda: false,
  convieneDejarlo: false, entregadoAMano: false, solicitud: null, clave: null, ...cambios,
}) as unknown as AgencyPickupOrder;
const mostrar = (pedidos: AgencyPickupOrder[]) => {
  getAgencyPickup.mockResolvedValue({
    today: "2026-12-24", resumen: { pasaronLimite: 0, pidenRetorno: 0, retornosDemorados: 0, couriers: [] },
    couriers: [{ courierId: "k1", name: "Shalom", dias: [3, 7, 15, 20, 25, 30] }], pedidos,
  });
  render(<QueryClientProvider client={new QueryClient()}><PorRecogerTab /></QueryClientProvider>);
};
beforeEach(() => { jest.clearAllMocks(); duenoId = "otro"; });

it("dice qué toca y por qué sigue ahí", () => {
  expect(queToca(pedido(1, { aviso: "paso_limite" })).texto).toBe("Pasó el límite: llama hoy a Shalom");
  expect(queToca(pedido(1, { recordatorio: 1 })).texto).toBe("Toca recordatorio");
  expect(queToca(pedido(1)).texto).toBe("Recordatorio enviado");
  expect(queToca(pedido(1, { etapa: "retorno", diasRetorno: 12, retornoDemorado: true })).texto).toBe("Retorno demorado: 12 días, reclama");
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
  getAgencyPickup.mockResolvedValue({ today: "2026-12-24", resumen: { pasaronLimite: 0, pidenRetorno: 0, retornosDemorados: 0, couriers: [] }, couriers: [], pedidos: [pedido(1)], porConfirmar });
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

it("pide el retorno de los marcados y confirma antes de mandar a Merma", async () => {
  markAgencyPickup.mockResolvedValue({ hechos: 1, omitidos: [] });
  mostrar([pedido(1), pedido(2)]);
  await userEvent.click(await screen.findByRole("checkbox", { name: "Marcar ORD-1" }));
  await userEvent.click(screen.getByRole("button", { name: "Ya pedí el retorno (1)" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o1"], accion: "retorno" }));

  markAgencyPickup.mockClear();
  const fila = screen.getByText("ORD-2").closest("tr")!;
  await waitFor(() => expect(within(fila).getByRole("button", { name: "Dejarlo perder" })).toBeEnabled());
  await userEvent.click(within(fila).getByRole("button", { name: "Dejarlo perder" }));
  expect(markAgencyPickup).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Sí, a Merma" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o2"], accion: "perdido" }));
});

it("sin API: marca la llegada con fecha y no deja cerrar un pedido que debe", async () => {
  markAgencyPickup.mockResolvedValue({ hechos: 1, omitidos: [] });
  mostrar([pedido(3, { conApi: false, etapa: "por_llegar", dias: null }), pedido(4, { conApi: false, debe: 10 })]);
  expect(await screen.findByRole("button", { name: "Ya lo recogió" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Ya llegó a la agencia" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o3"], accion: "llego", fecha: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }));
});

it("un pedido que figura entregado deja pedir su retorno, no darlo por perdido", async () => {
  markAgencyPickup.mockResolvedValue({ hechos: 1, omitidos: [] });
  mostrar([pedido(5, { entregadoAMano: true })]);
  const fila = (await screen.findByText("ORD-5")).closest("tr")!;
  expect(within(fila).queryByRole("button", { name: "Dejarlo perder" })).toBeNull();
  await userEvent.click(within(fila).getByRole("button", { name: "Ya pedí el retorno" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o5"], accion: "retorno" }));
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

it("al llegar un retorno pregunta si se anula o vuelve a salir", async () => {
  markAgencyPickup.mockResolvedValue({ hechos: 1, omitidos: [] });
  mostrar([pedido(7, { etapa: "retorno", diasRetorno: 3 })]);
  await userEvent.click(await screen.findByRole("button", { name: "Ya lo recibí" }));
  expect(markAgencyPickup).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Volver a enviar" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenCalledWith("c1", { orderIds: ["o7"], accion: "reenviar" }));
  await userEvent.click(await screen.findByRole("button", { name: "Ya lo recibí" }));
  await userEvent.click(await screen.findByRole("button", { name: "Anular el pedido" }));
  await waitFor(() => expect(markAgencyPickup).toHaveBeenLastCalledWith("c1", { orderIds: ["o7"], accion: "recibido" }));
});
