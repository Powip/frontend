import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { NuevaSolicitudDialog } from "../NuevaSolicitudDialog";
import { QueResponderPanel } from "../QueResponderPanel";
import { claveValida, faltaElegirAgencia, pedidoCerrado, yaSalio } from "../solicitudes";
import { SolicitudesTab } from "../SolicitudesTab";

const api = {
  getSolicitudes: jest.fn(), getSolicitudesResumen: jest.fn(), resolverSolicitud: jest.fn(), crearSolicitud: jest.fn(),
  getSolicitudContexto: jest.fn(), getQueResponder: jest.fn(),
};
jest.mock("@/services/solicitudesService", () => new Proxy({ __esModule: true }, {
  get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : (...a: unknown[]) => (api as unknown as Record<string, jest.Mock>)[k](...a)),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "c1", name: "Mi Tienda" }, user: { id: "u1" } } }) }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["s1"], scopeKey: "k" }) }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/components/shalom/ShalomAgencyField", () => ({ ShalomAgencyField: () => <p>Lista de Shalom</p> }));
jest.mock("../AgenciaOlvaField", () => ({
  AgenciaOlvaField: ({ onElegir }: { onElegir: (a: { codigo: string; nombre: string }) => void }) => (
    <button type="button" onClick={() => onElegir({ codigo: "7", nombre: "Olva — ATE" })}>Agencia Olva Ate</button>
  ),
}));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const solicitud = (cambios = {}) => ({
  id: "x1", orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Shalom", status: "DESPACHADO", tipo: "clave", estado: "revision", causa: null,
  motivo: "No le abre", respuesta: null, datos: {}, tieneCaptura: false, mia: false, costoExtra: 0, conGuia: true, tracking: null,
  creadoNombre: "Vendedora", resueltoNombre: null, createdAt: "2026-12-24T15:00:00Z", resueltoEn: null, acciones: ["clave_cambiada", "no_procede"], ...cambios,
});
const mostrar = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  api.getSolicitudesResumen.mockResolvedValue({ porRevisar: 1, enProceso: 0, destinosNegocioMes: 0, costoExtraMes: null, puedeResolver: true });
  api.getSolicitudes.mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [] });
});

it("reglas: clave, ya salió y agencia escrita como texto", () => {
  expect(["4829", "1234", "4321", "1123", "123"].map(claveValida)).toEqual([true, false, false, false, false]);
  const base = { status: "PREPARADO", courier: "Shalom", shalomAgencyId: null, deliverySnapshot: { type: "AGENCY", agency: "Huancayo" } };
  expect(faltaElegirAgencia(base)).toBe("Huancayo");
  expect(faltaElegirAgencia({ ...base, shalomAgencyId: "12" })).toBeNull();
  expect(faltaElegirAgencia({ ...base, shalomAgencyId: undefined })).toBeNull();
  expect(yaSalio({ ...base, externalTrackingNumber: "123" })).toBe(true);
});

it("el administrador guarda la clave nueva solo si es válida", async () => {
  api.getSolicitudes.mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [solicitud()] });
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  const campo = await screen.findByLabelText("Clave nueva (4 dígitos)");
  await userEvent.type(campo, "1234");
  expect(screen.getByRole("button", { name: "Guardar clave nueva" })).toBeDisabled();
  await userEvent.clear(campo);
  await userEvent.type(campo, "4829");
  await userEvent.click(screen.getByRole("button", { name: "Guardar clave nueva" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "clave_cambiada", clave: "4829" }));
  expect(screen.queryByText("Costo extra")).not.toBeInTheDocument();
});

it("Ventas ve el estado, sin acciones; el reenvío pide el costo", async () => {
  api.getSolicitudes.mockResolvedValue({ puedeResolver: false, segundoContacto: null, items: [solicitud({ acciones: [] })] });
  const { unmount } = mostrar(<SolicitudesTab />);
  expect(await screen.findByText(/Enviado. Lo resuelve el administrador/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "No procede" })).not.toBeInTheDocument();
  unmount();
  api.getSolicitudes.mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [solicitud({ tipo: "destino", causa: "negocio", acciones: ["reenvio", "retorno", "dejar", "no_procede"] })] });
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  expect(await screen.findByRole("button", { name: "Pedí el reenvío" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Costo del reenvío (S/)"), "0");
  await userEvent.click(screen.getByRole("button", { name: "Pedí el reenvío" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "reenvio", costo: 0 }));
});

it("pide un segundo contacto de un pedido que ya salió", async () => {
  api.getSolicitudContexto.mockResolvedValue({
    orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Shalom", cerrado: false, alInstante: false, claveVigente: true, destino: null,
  });
  api.crearSolicitud.mockResolvedValue({ id: "x", estado: "revision" });
  const cerrar = jest.fn();
  mostrar(<NuevaSolicitudDialog orderId="o1" tipo="contacto" onClose={cerrar} />);
  await userEvent.type(await screen.findByLabelText("Nombre completo"), "Luis Paz");
  await userEvent.type(screen.getByLabelText("DNI"), "40000201");
  const enviar = screen.getByRole("button", { name: "Enviar al administrador" });
  expect(enviar).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Explica el caso"), "Viaja");
  await userEvent.click(enviar);
  await waitFor(() => expect(api.crearSolicitud).toHaveBeenCalledWith({ orderId: "o1", tipo: "contacto", contacto: { nombre: "Luis Paz", dni: "40000201" }, motivo: "Viaja" }));
  expect(cerrar).toHaveBeenCalled();
});

it("corrige al instante el destino de un pedido que todavía no sale, sin causa ni motivo", async () => {
  api.getSolicitudContexto.mockResolvedValue({
    orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Motorizado", cerrado: false, alInstante: true, claveVigente: false,
    destino: { type: "HOME", department: "Lima", province: "Lima", district: "Ate", address: "Calle 1", agency: null },
  });
  api.crearSolicitud.mockResolvedValue({ id: "x", estado: "resuelta" });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  const campo = await screen.findByLabelText("Dirección correcta");
  expect(campo).toHaveValue("Calle 1");
  expect(screen.getByRole("button", { name: "Guardar cambio" })).toBeDisabled();
  await userEvent.type(campo, "0");
  await userEvent.click(screen.getByRole("button", { name: "Guardar cambio" }));
  await waitFor(() => expect(api.crearSolicitud).toHaveBeenCalledWith({
    orderId: "o1", tipo: "destino", destino: { department: "Lima", province: "Lima", district: "Ate", address: "Calle 10" },
  }));
});

const conIndriver = {
  orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Indriver 1", cerrado: false, alInstante: true, claveVigente: false,
  destino: { type: "HOME", department: "Lima", province: "Lima", district: "Ate", address: "Calle 1", agency: null, reference: null, googleMapsUrl: null },
};

it("a agencia: elige Shalom u Olva, muestra cómo queda y avisa que cambia el courier", async () => {
  api.getSolicitudContexto.mockResolvedValue(conIndriver);
  api.crearSolicitud.mockResolvedValue({ id: "x", estado: "resuelta" });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  await userEvent.click(await screen.findByRole("button", { name: "Recoge en agencia" }));
  expect(screen.getByText("Lista de Shalom")).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Hoy va a" })).toHaveTextContent("Calle 1");
  await userEvent.click(screen.getByRole("button", { name: "Olva" }));
  await userEvent.click(screen.getByRole("button", { name: "Agencia Olva Ate" }));
  expect(screen.getByRole("group", { name: "Va a quedar" })).toHaveTextContent("Olva — ATE");
  expect(screen.getByText(/El courier del pedido pasa de/)).toHaveTextContent("Indriver 1 a Olva");
  await userEvent.click(screen.getByRole("button", { name: "Guardar cambio" }));
  await waitFor(() => expect(api.crearSolicitud).toHaveBeenCalledWith({
    orderId: "o1", tipo: "destino", destino: { department: "Lima", province: "Lima", district: "Ate", agency: "Olva — ATE", courier: "olva" },
  }));
});

it("con la agencia escrita como dirección se abre en la lista de ese courier", async () => {
  const con = (address: string, extra = {}) => ({ ...conIndriver, courier: "OTROS", destino: { ...conIndriver.destino, address }, ...extra });
  api.getSolicitudContexto.mockResolvedValue(con("AGENCIA SHALOM MAZUKO"));
  const { unmount } = mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText("Lista de Shalom")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "A domicilio" }));
  expect(screen.getByLabelText("Dirección correcta")).toHaveValue("AGENCIA SHALOM MAZUKO");
  unmount();
  api.getSolicitudContexto.mockResolvedValue(con("Olva Caraz"));
  const olva = mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByRole("button", { name: "Agencia Olva Ate" })).toBeInTheDocument();
  olva.unmount();
  // Ya salió con otro courier: queda como está.
  api.getSolicitudContexto.mockResolvedValue(con("Agencia Shalom Mazuko", { courier: "Indriver 1", alInstante: false }));
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByLabelText("Dirección correcta")).toBeInTheDocument();
});

it("a domicilio: guarda referencia y enlace de Google Maps con su punto, y rechaza un enlace incompleto", async () => {
  api.getSolicitudContexto.mockResolvedValue(conIndriver);
  api.crearSolicitud.mockResolvedValue({ id: "x", estado: "resuelta" });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  await userEvent.type(await screen.findByLabelText("Referencia (opcional)"), "Puerta azul");
  const mapa = screen.getByLabelText("Enlace de Google Maps (opcional)");
  await userEvent.type(mapa, "maps.app/x");
  expect(screen.getByRole("button", { name: "Guardar cambio" })).toBeDisabled();
  await userEvent.clear(mapa);
  await userEvent.type(mapa, "https://www.google.com/maps/@-12.05,-76.9,17z");
  await userEvent.click(screen.getByRole("button", { name: "Guardar cambio" }));
  await waitFor(() => expect(api.crearSolicitud).toHaveBeenCalledWith({
    orderId: "o1", tipo: "destino",
    destino: { department: "Lima", province: "Lima", district: "Ate", address: "Calle 1", reference: "Puerta azul",
      googleMapsUrl: "https://www.google.com/maps/@-12.05,-76.9,17z", latitude: -12.05, longitude: -76.9 },
  }));
});

it("Qué responder muestra el mensaje y los días en agencia", async () => {
  api.getQueResponder.mockResolvedValue({
    mensaje: "Hola Ana", aviso: null, situacion: "En agencia", telefono: "987654321",
    detalle: { destino: "Piura", courier: "Shalom", tracking: "1", diasEnAgencia: 1, limite: 30, segundoContacto: null },
  });
  mostrar(<QueResponderPanel orderId="o1" />);
  expect(await screen.findByText("Hola Ana")).toBeInTheDocument();
  expect(screen.getByText("1 día de 30")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Enviar por WhatsApp/ })).toBeEnabled();
});

it("un Entregado que el courier todavía tiene admite cambios; el recogido y el anulado, no", () => {
  expect(pedidoCerrado({ status: "ENTREGADO", shalomStatus: "EN_DESTINO" })).toBe(false);
  expect(pedidoCerrado({ status: "ENTREGADO", olvaStatus: "IN_TRANSIT" })).toBe(false);
  expect(pedidoCerrado({ status: "ENTREGADO", shalomStatus: "ENTREGADO" })).toBe(true);
  expect(pedidoCerrado({ status: "ENTREGADO" })).toBe(true);
  expect(pedidoCerrado({ status: "ANULADO", shalomStatus: "EN_DESTINO" })).toBe(true);
  expect(pedidoCerrado({ status: "DESPACHADO" })).toBe(false);
});

it("sin clave vigente no ofrece «Clave de Shalom errada»", async () => {
  const ctx = { orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Shalom", cerrado: false, alInstante: false, claveVigente: false, destino: null };
  api.getSolicitudContexto.mockResolvedValue(ctx);
  const { unmount } = mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText(/Segundo contacto/)).toBeInTheDocument();
  expect(screen.queryByText(/Clave de Shalom errada/)).not.toBeInTheDocument();
  unmount();
  api.getSolicitudContexto.mockResolvedValue({ ...ctx, claveVigente: true });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText(/Clave de Shalom errada/)).toBeInTheDocument();
});

it("al recibir el retorno se elige volver a enviar o anular", async () => {
  api.getSolicitudes.mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [solicitud({ tipo: "destino", estado: "retorno", acciones: ["recibido", "no_procede"] })] });
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await screen.findByRole("button", { name: "Ya lo recibí" }));
  expect(api.resolverSolicitud).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Volver a enviar" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "recibido", reenviar: true }));
});
