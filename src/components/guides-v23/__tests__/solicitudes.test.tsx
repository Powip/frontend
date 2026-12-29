import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { NuevaSolicitudDialog } from "../NuevaSolicitudDialog";
import { QueResponderPanel } from "../QueResponderPanel";
import { claveValida, faltaElegirAgencia, leerCosto, mensajeCambio, pedidoCerrado, yaSalio } from "../solicitudes";
import { agenciaParaCliente, buscarAgencias, zonaDeAgencia } from "../agenciasShalom";
import { SolicitudesTab } from "../SolicitudesTab";

global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
const mockAgencias = jest.fn();
const agencia = (id: string, nombre: string) => {
  const [departamento, provincia, , api_name] = nombre.split(" / ");
  return { id_agencia: id, nombre_agencia: nombre, api_name, direccion: "", ter_aereo: 0, departamento, provincia };
};
const AGENCIAS = [
  agencia("11", "PIURA / PIURA / PIURA / PIURA CENTRO"),
  agencia("22", "AREQUIPA / AREQUIPA / AREQUIPA / AREQUIPA CERCADO"),
  agencia("33", "HUÁNUCO / LEONCIO PRADO / JOSE CRESPO Y CASTIL / AUCAYACU"),
  agencia("44", "TUMBES / CONTRALMIRANTE VILLA / ZORRITOS / ZORRITOS"),
];
const elegirAgencia = async (nombre: RegExp) => {
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Agencia correcta" })).toBeEnabled());
  await userEvent.click(screen.getByRole("combobox", { name: "Agencia correcta" }));
  await userEvent.click(await screen.findByText(nombre));
};
const api = {
  getSolicitudes: jest.fn(), getSolicitudesResumen: jest.fn(), resolverSolicitud: jest.fn(), crearSolicitud: jest.fn(),
  getSolicitudContexto: jest.fn(), getSolicitudClaves: jest.fn(), getQueResponder: jest.fn(),
};
jest.mock("@/services/solicitudesService", () => new Proxy({ __esModule: true }, {
  get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : (...a: unknown[]) => (api as unknown as Record<string, jest.Mock>)[k](...a)),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "c1", name: "Mi Tienda" }, user: { id: "u1" } }, hasPermission: () => false }) }));
jest.mock("@/services/cambiosService", () => ({
  ...jest.requireActual("@/services/cambiosService"),
  getCambios: jest.fn().mockResolvedValue({ items: [] }),
  getDevoluciones: jest.fn().mockResolvedValue({ items: [], total: 0, limites: { espera: 5, transito: 7, agencia: 3, repartidor: 1 }, atrasadas: { total: 0, provincia: 0, lima: 0 } }),
}));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["s1"], scopeKey: "k" }) }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/services/shalomService", () => ({ fetchShalomAgencyOptions: (...a: unknown[]) => mockAgencias(...a) }));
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
const mostrar = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>{ui}</QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  mockAgencias.mockResolvedValue(AGENCIAS);
  api.getSolicitudContexto.mockResolvedValue({ saldo: 0 });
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

const conItems = (items: unknown[], puedeResolver = true) => api.getSolicitudes.mockResolvedValue({ puedeResolver, segundoContacto: null, items });
const deDestino = (cambios = {}) => solicitud({
  tipo: "destino", causa: "negocio", tracking: "96118320", codigo: "K7RT", acciones: ["reenvio", "retorno", "dejar", "reenviado", "guardar", "no_procede"],
  datos: {
    antes: { department: "Piura", province: "Piura", district: "Piura", agency: "Shalom — Piura", agencyId: "11" },
    destino: { department: "Arequipa", province: "Arequipa", district: "Arequipa", agency: "Shalom — Arequipa", agencyId: "12", courier: "shalom" },
  },
  ...cambios,
});
const resolverBtn = () => screen.findByRole("button", { name: "Resolver ORD-1" });

it("clave: no se confirma sin una clave nueva válida, y queda en la cola si todavía no se hizo", async () => {
  conItems([solicitud({ tracking: "96118320", acciones: ["clave_cambiada", "guardar", "no_procede"] })]);
  api.resolverSolicitud.mockResolvedValue({ sinDeuda: true });
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  const campo = await screen.findByLabelText("Clave nueva (4 dígitos)");
  expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: /Ya se hizo/ }));
  const confirmar = screen.getByRole("button", { name: "Guardar y confirmar el cambio" });
  expect(confirmar).toBeDisabled();
  expect(screen.getByText("Registra la clave nueva.")).toBeInTheDocument();
  await userEvent.type(campo, "1234");
  expect(confirmar).toBeDisabled();
  await userEvent.clear(campo);
  await userEvent.type(campo, "4829");
  await userEvent.click(confirmar);
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "clave_cambiada", clave: "4829" }));
});

it("destino en Shalom: dice qué falta y guarda tracking, código, clave y costo juntos", async () => {
  conItems([deDestino()]);
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.click(await screen.findByRole("button", { name: /Ya se hizo/ }));
  expect(screen.getByText(/Falta el Nro tracking nuevo/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Nro tracking"), "97000001");
  expect(screen.getByText(/Falta el código nuevo/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Código"), "ab12");
  await userEvent.type(screen.getByLabelText("Clave nueva (4 dígitos)"), "8306");
  await userEvent.type(screen.getByLabelText("Costo extra (S/)"), "8,5");
  await userEvent.click(screen.getByRole("button", { name: "Guardar y confirmar el cambio" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "reenviado", costo: 8.5, tracking: "97000001", codigo: "AB12", clave: "8306" }));
});

it("destino en Shalom: «mantuvo los mismos» no pide la clave, y otra agencia sale de la lista sin la errada", async () => {
  conItems([deDestino()]);
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.click(await screen.findByRole("button", { name: "Shalom mantuvo los mismos" }));
  await userEvent.click(screen.getByRole("button", { name: "Elegir otra agencia" }));
  await userEvent.click(screen.getByRole("button", { name: /Ya se hizo/ }));
  expect(screen.getByText("Elige la agencia correcta.")).toBeInTheDocument();
  await elegirAgencia(/AREQUIPA CERCADO/);
  await userEvent.click(screen.getByRole("button", { name: "Guardar y confirmar el cambio" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", {
    accion: "reenviado", tracking: "96118320", codigo: "K7RT", mismos: true,
    destino: { department: "Arequipa", province: "Arequipa", district: "Arequipa", agency: "Shalom — AREQUIPA / AREQUIPA / AREQUIPA / AREQUIPA CERCADO", agencyId: "22", courier: "shalom" },
  }));
});

it("un retorno marcado por error se cambia por un reenvío, y lo guardado se puede borrar", async () => {
  conItems([{ ...deDestino(), estado: "retorno", acciones: ["recibido", "dejar", "reenviado", "guardar", "no_procede"], avance: { metodo: "retorna", tracking: "97", tieneClave: false } }]);
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.selectOptions(await screen.findByLabelText(/Cómo se corrige/), "reenvia");
  await userEvent.clear(screen.getByLabelText("Nro tracking"));
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", expect.objectContaining({ accion: "guardar", metodo: "reenvia", tracking: "", codigo: "" })));
});

it("destino: «lo recoge ahí» no pide datos nuevos; sin hacerse, guarda cómo se corrige", async () => {
  conItems([deDestino()]);
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.selectOptions(await screen.findByLabelText("Cómo se corrige en Shalom"), "recoge");
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "guardar", metodo: "recoge" }));
  await userEvent.click(await resolverBtn());
  await userEvent.selectOptions(await screen.findByLabelText("Cómo se corrige en Shalom"), "recoge");
  await userEvent.click(screen.getByRole("button", { name: /Ya se hizo/ }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar y confirmar el cambio" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "dejar" }));
});

it("«No procede» pide el motivo", async () => {
  conItems([deDestino()]);
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.click(await screen.findByRole("button", { name: "No procede" }));
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Motivo por el que no procede"), "Ya lo recogió");
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "no_procede", respuesta: "Ya lo recogió" }));
});

it("Ventas ve la cola sin poder resolver", async () => {
  conItems([deDestino({ acciones: [] })], false);
  mostrar(<SolicitudesTab />);
  expect(await screen.findByText("Lo resuelve el administrador.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Resolver ORD-1" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ver detalle de ORD-1" }));
  expect(await screen.findByText(/Te avisamos en la campana/)).toBeInTheDocument();
  expect(screen.queryByText("¿Ya se hizo el cambio?")).not.toBeInTheDocument();
});

const hecha = () => solicitud({
  estado: "resuelta", respuesta: "Clave cambiada", tracking: "96118320", acciones: ["reabrir"], resueltoNombre: "Admin", resueltoEn: "2026-12-25T15:00:00Z",
  cambio: { antes: { agencia: "Piura", tracking: "96118320", codigo: "K7RT", tieneClave: true }, ahora: { agencia: "Piura", tracking: "96118320", codigo: "K7RT", tieneClave: true } },
});
it("Hechas: las claves se abren aparte, el mensaje la lleva si no debe, y puede volver a la cola", async () => {
  conItems([hecha()]);
  api.getSolicitudClaves.mockResolvedValue({ antes: "1739", ahora: "8306", sinDeuda: true });
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await screen.findByRole("button", { name: "Hechas (1)" }));
  await userEvent.click(screen.getByRole("button", { name: "Ver detalle de ORD-1" }));
  expect(await screen.findByText(/Toca «Ver claves»/)).toBeInTheDocument();
  expect(screen.queryByText(/8306/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Ver claves" }));
  expect(await screen.findByText(/Tu nueva clave de recojo es 8306/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Volver a la cola" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "reabrir" }));
});

it("con saldo, el mensaje no lleva la clave aunque se haya abierto", async () => {
  conItems([hecha()]);
  api.getSolicitudContexto.mockResolvedValue({ saldo: 55 });
  api.getSolicitudClaves.mockResolvedValue({ antes: "1739", ahora: "8306", sinDeuda: false });
  mostrar(<SolicitudesTab />);
  await userEvent.click(await screen.findByRole("button", { name: "Hechas (1)" }));
  await userEvent.click(screen.getByRole("button", { name: "Ver detalle de ORD-1" }));
  await userEvent.click(await screen.findByRole("button", { name: "Ver claves" }));
  expect(await screen.findByText("8306")).toBeInTheDocument();
  expect(screen.getByText(/apenas validemos tu saldo de S\/ 55/)).not.toHaveTextContent("8306");
  expect(mensajeCambio(hecha() as never, null, null)).toContain("apenas validemos tu pago");
});

it("costo: vacío vale, con letras no", () => {
  expect(["", "8", "8,50", "x", "8.555"].map(leerCosto)).toEqual([undefined, 8, 8.5, null, null]);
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
  const enviar = screen.getByRole("button", { name: "Enviar solicitud" });
  expect(enviar).toBeEnabled();
  await userEvent.type(screen.getByLabelText("Explica el caso (opcional)"), "Viaja");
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
  expect(screen.getByText("Agencia correcta")).toBeInTheDocument();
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
  expect(await screen.findByText("Agencia correcta")).toBeInTheDocument();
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

const ctxShalom = {
  orderId: "o1", orderNumber: "ORD-1", cliente: "Ana", courier: "Shalom", cerrado: false, alInstante: false, claveVigente: true, puedeResolver: true, abiertas: [], saldo: 0,
  envio: { tracking: "96118320", codigo: "K7RT", estado: "EN_DESTINO" }, destino: null,
};
it("la clave siempre se ofrece y, si no aplica, dice por qué", async () => {
  api.getSolicitudContexto.mockResolvedValue({ ...ctxShalom, claveVigente: false, alInstante: true });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  await userEvent.click(await screen.findByRole("button", { name: /Clave errada o bloqueada/ }));
  expect(screen.getByText(/Todavía no tiene clave: se crea al registrar/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Enviar solicitud" })).not.toBeInTheDocument();
});

it("el administrador que ya cambió la clave la registra y confirma en un paso", async () => {
  api.getSolicitudContexto.mockResolvedValue(ctxShalom);
  api.crearSolicitud.mockResolvedValue({ id: "x1", estado: "resuelta", sinDeuda: true });
  conItems([hecha()]);
  mostrar(<NuevaSolicitudDialog orderId="o1" tipo="clave" onClose={jest.fn()} />);
  await userEvent.click(await screen.findByRole("button", { name: /Clave bloqueada/ }));
  await userEvent.click(screen.getByRole("button", { name: /Ya la cambié/ }));
  await userEvent.type(screen.getByLabelText("Clave nueva (4 dígitos)"), "8306");
  await userEvent.click(screen.getByRole("button", { name: "Guardar y confirmar el cambio" }));
  await waitFor(() => expect(api.crearSolicitud).toHaveBeenCalledWith({ orderId: "o1", tipo: "clave", problema: "bloqueada", clave: "8306" }));
  expect(await screen.findByText(/Cambio de clave confirmado/)).toBeInTheDocument();
  expect(await screen.findByText(/Tu nueva clave de recojo es 8306/)).toBeInTheDocument();
});

it("Ventas no ve «ya la cambié», y una repetida abre la que está en curso", async () => {
  api.getSolicitudContexto.mockResolvedValue({ ...ctxShalom, puedeResolver: false });
  const { unmount } = mostrar(<NuevaSolicitudDialog orderId="o1" tipo="clave" onClose={jest.fn()} />);
  expect(await screen.findByText("¿Qué pasa con la clave?")).toBeInTheDocument();
  expect(screen.queryByText(/Ya cambiaste la clave/)).not.toBeInTheDocument();
  unmount();
  api.getSolicitudContexto.mockResolvedValue({ ...ctxShalom, abiertas: [{ id: "x1", tipo: "clave" }] });
  conItems([solicitud({ acciones: ["clave_cambiada", "guardar", "no_procede"] })]);
  mostrar(<NuevaSolicitudDialog orderId="o1" tipo="clave" onClose={jest.fn()} />);
  await userEvent.click(await screen.findByRole("button", { name: "Abrir esa solicitud" }));
  expect(await screen.findByText("¿Ya se hizo el cambio?")).toBeInTheDocument();
});

it("un pedido de Shalom que ya salió elige solo de la lista, sin la agencia errada", async () => {
  api.getSolicitudContexto.mockResolvedValue({ ...ctxShalom, destino: { type: "AGENCY", department: "Piura", province: "Piura", district: "Piura", agency: "Piura", agencyId: "11" } });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText("Guía 96118320 · código K7RT · En destino")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Otra agencia" })).not.toBeInTheDocument();
  expect(screen.getByText("Busca y elige la agencia correcta.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Agencia correcta" })).toBeEnabled());
  await userEvent.click(screen.getByRole("combobox", { name: "Agencia correcta" }));
  expect(screen.queryByText(/PIURA CENTRO/)).not.toBeInTheDocument();
  await userEvent.type(screen.getByPlaceholderText(/Agencia, distrito/), "huanuco");
  await userEvent.click(await screen.findByText(/AUCAYACU/));
  expect(screen.getByRole("group", { name: "Debe ir a" })).toHaveTextContent("Jose Crespo Y Castillo, Leoncio Prado");
  expect(screen.getByText("Indica qué pasó.")).toBeInTheDocument();
});

it("si la lista de Shalom no carga, se reintenta: no se escribe a mano", async () => {
  mockAgencias.mockRejectedValue(new Error("502"));
  api.getSolicitudContexto.mockResolvedValue({ ...ctxShalom, destino: { type: "AGENCY", department: "Piura", province: "Piura", district: "Piura", agency: "Piura", agencyId: "11" } });
  mostrar(<NuevaSolicitudDialog orderId="o1" onClose={jest.fn()} />);
  expect(await screen.findByText("No se pudo cargar la lista de agencias de Shalom.", {}, { timeout: 4000 })).toBeInTheDocument();
  expect(screen.queryByLabelText("Agencia correcta")).not.toBeInTheDocument();
  mockAgencias.mockResolvedValue(AGENCIAS);
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Agencia correcta" })).toBeEnabled());
});

it("agencias: busca sin tildes por zona, llena el distrito y nombra corto para el cliente", () => {
  expect(buscarAgencias(AGENCIAS, "arequípa cercado").map((a) => a.id_agencia)).toEqual(["22"]);
  expect(zonaDeAgencia(AGENCIAS[1])).toEqual({ department: "Arequipa", province: "Arequipa", district: "Arequipa" });
  expect(zonaDeAgencia(agencia("5", "LIMA / LIMA / ATE-VITARTE / SANTA CLARA")).district).toBe("Ate");
  expect(zonaDeAgencia(agencia("6", "PIURA / PIURA / 26 DE OCTUBRE / PARQUE")).district).toBe("");
  expect(zonaDeAgencia(AGENCIAS[3]).province).toMatch(/^Contralmirante Villar/i);
  expect(agenciaParaCliente("Shalom — AREQUIPA / ISLAY / MOLLENDO / MOLLENDO CO")).toBe("Shalom MOLLENDO CO");
  expect(agenciaParaCliente("Shalom Mazuko")).toBe("Shalom Mazuko");
});

it("al recibir el retorno se elige volver a enviar o anular", async () => {
  api.getSolicitudes.mockResolvedValue({ puedeResolver: true, segundoContacto: null, items: [solicitud({ tipo: "destino", estado: "retorno", acciones: ["recibido", "no_procede"] })] });
  api.resolverSolicitud.mockResolvedValue({});
  mostrar(<SolicitudesTab />);
  await userEvent.click(await resolverBtn());
  await userEvent.click(await screen.findByRole("button", { name: /Ya se hizo/ }));
  await userEvent.click(screen.getByRole("button", { name: "Guardar y confirmar el cambio" }));
  expect(api.resolverSolicitud).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("button", { name: "Volver a enviar" }));
  await waitFor(() => expect(api.resolverSolicitud).toHaveBeenCalledWith("x1", { accion: "recibido", reenviar: true }));
});

it("si el cliente lo recoge donde está, no dice que el destino cambió", async () => {
  conItems([deDestino({ estado: "resuelta", respuesta: "Sin cambios: el cliente lo recoge donde está.", acciones: [], resueltoNombre: "Admin", resueltoEn: "2026-12-25T15:00:00Z" })]);
  mostrar(<SolicitudesTab />);
  await userEvent.click(await screen.findByRole("button", { name: "Hechas (1)" }));
  await userEvent.click(await screen.findByRole("button", { name: /^Ver detalle/ }));
  expect(await screen.findByText(/Resuelto sin cambios/)).toBeInTheDocument();
  expect(screen.queryByText(/Cambio de destino confirmado/)).not.toBeInTheDocument();
});
