import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import type { FichaCod, PromoOfrecida } from "@/services/codService";
import { CodFicha } from "../CodFicha";
import { agenciasCercanas } from "../CodFichaEnvio";
import { contexto, COU_MO, COU_SH, couriers, ficha, NICOL, promoFicha } from "./fixtures";

/** Toda acción lleva un tiempo límite. */
const CON_LIMITE = expect.objectContaining({ timeout: expect.any(Number) });

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
let mockGuiasV23 = false;
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockGuiasV23 }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));

const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);
const patch = jest.mocked(axiosAuth.patch);
const del = jest.mocked(axiosAuth.delete);
let client: QueryClient;
let guardada: FichaCod | null;
const responder = (f: FichaCod | null) => { guardada = f; return Promise.resolve({ data: f }) as never; };
const variante = (id: string, v: string | null, nombre = "Casaca", precio = 150) => ({ variantId: id, nombre, variante: v, sku: id, precio, stock: 4 as number | null, imagen: null });
let catalogo: ReturnType<typeof variante>[] = [];
let tallas: ReturnType<typeof variante>[] = [];

let promos: PromoOfrecida[] = [];
function montar(inicial: FichaCod | null = ficha(), rol: "gestor" | "asesora" = "asesora") {
  guardada = inicial;
  get.mockImplementation((url: string) => {
    const data = url.endsWith("/variantes") ? tallas
      : url.endsWith("/productos") ? catalogo
      : url.endsWith("/promos") ? promos
      : url.endsWith("/couriers") ? couriers
      : url.endsWith("/agencias") ? [{ id: "12", nombre: "Wanchaq", direccion: "", departamento: "CUSCO", provincia: "CUSCO", distrito: "WANCHAQ" }, { id: "13", nombre: "Santiago", direccion: "", departamento: "CUSCO", provincia: "CUSCO", distrito: "SANTIAGO" }]
      : url.endsWith("/asesoras") ? [{ id: NICOL, nombre: "Nicol Vargas" }] : guardada;
    if (!data) return Promise.reject({ response: { status: 404, data: { message: "Lead no encontrado." } } }) as never;
    return Promise.resolve({ data }) as never;
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onCerrar = jest.fn();
  render(<QueryClientProvider client={client}><CodFicha contexto={contexto(rol)} id="lead-1" onCerrar={onCerrar} /></QueryClientProvider>);
  return { user: userEvent.setup(), onCerrar };
}
const celda = (id: string, color: string, talla: string, stock: number | null) => ({ ...variante(id, `${color} / ${talla}`, "Buzo", 40), producto: "buzo", atributos: { Color: color, Talla: talla }, stock });
const elegir = async (user: ReturnType<typeof userEvent.setup>, campo: string, opcion: string | RegExp) => {
  await user.click(await screen.findByLabelText(campo));
  await user.click(await within(await screen.findByRole("listbox")).findByRole("option", { name: opcion }));
};
const confirmar = () => screen.getByRole("button", { name: /Confirmar venta/ });

beforeEach(() => {
  jest.clearAllMocks(); promos = []; catalogo = [variante("med", null, "Medias", 20)]; tallas = [variante("v-m", "M"), variante("v-l", "L")];
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => "55555555-5555-4555-8555-555555555555" });
  post.mockImplementation(() => responder(guardada)); patch.mockImplementation(() => responder(guardada)); del.mockImplementation(() => responder(guardada));
});
afterEach(() => { client.clear(); mockGuiasV23 = false; });

describe("ficha del lead", () => {
  it("muestra el pedido completo y qué falta para confirmar", async () => {
    montar(ficha({ checklist: { faltan: [{ seccion: "datos", etiqueta: "DNI" }, { seccion: "pago", etiqueta: "Adelanto de S/ 30.00" }], adelantoRequerido: 30, adelantoPagado: 0 } }));
    expect(await screen.findByRole("heading", { name: /ORD-163800 · Rosa Quispe/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Teléfono")).toHaveValue("953448082");
    expect(screen.getByText("Upsell", { selector: ".tag" })).toBeInTheDocument();
    expect(screen.getByText("Para confirmar falta:")).toBeInTheDocument();
    expect(screen.getByText("Adelanto de S/ 30.00", { selector: ".tag" })).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    expect(screen.queryByRole("button", { name: /sin adelanto/i })).not.toBeInTheDocument();
  });

  it("cambia el precio de una línea como en Registrar venta y muestra el PVP tachado", async () => {
    const { user } = montar();
    patch.mockImplementation(() => responder(ficha({ productos: ficha().productos.map((p) => (p.id === "it-1" ? { ...p, precio: 135, subtotal: 135 } : p)) })));
    await user.click(await screen.findByRole("button", { name: "Cambiar precio de Casaca" }));
    const editor = within(screen.getByRole("region", { name: "Precio de Casaca" }));
    await user.click(editor.getByRole("button", { name: "10%" }));
    await user.click(editor.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/lead-1\/precios$/), { modo: "porcentaje", valor: 10, itemId: "it-1" }, CON_LIMITE));
    expect(await screen.findByText("S/ 150.00", { selector: "s" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Precio de Casaca" })).not.toBeInTheDocument();
  });

  it("precio general: aplica a todos, aplica % y restaura el PVP", async () => {
    const { user } = montar();
    await user.type(await screen.findByLabelText(/para todos los productos/, { selector: "[placeholder='0.00']" }), "99,90");
    await user.click(screen.getByRole("button", { name: "Aplicar a todos" }));
    await waitFor(() => expect(patch).toHaveBeenLastCalledWith(expect.stringMatching(/precios$/), { modo: "precio", valor: 99.9 }, CON_LIMITE));
    const rebaja = screen.getByLabelText("% de descuento para todos los productos");
    await waitFor(() => expect(rebaja).toBeEnabled());
    await user.type(rebaja, "120");
    expect(screen.getByRole("button", { name: "Aplicar %" })).toBeDisabled();
    await user.clear(rebaja); await user.type(rebaja, "15{Enter}");
    await waitFor(() => expect(patch).toHaveBeenLastCalledWith(expect.stringMatching(/precios$/), { modo: "porcentaje", valor: 15 }, CON_LIMITE));
    await waitFor(() => expect(screen.getByRole("button", { name: "Restaurar PVP" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Restaurar PVP" }));
    await waitFor(() => expect(patch).toHaveBeenLastCalledWith(expect.stringMatching(/precios$/), { modo: "restaurar" }, CON_LIMITE));
  });

  it("sin permiso para editar no ofrece cambiar precios", async () => {
    montar(ficha({ puede: { ...ficha().puede, gestionar: false } }));
    await screen.findByText("Pedido original");
    expect(screen.queryByText("Precio general")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cambiar precio/ })).not.toBeInTheDocument();
  });

  it("guarda un dato al salir del campo y solo si cambió", async () => {
    const { user } = montar();
    const direccion = await screen.findByLabelText("Dirección");
    await user.click(direccion); await user.tab();
    expect(patch).not.toHaveBeenCalled();
    await user.clear(direccion); await user.type(direccion, "Calle Sol 5"); await user.tab();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/leads\/lead-1$/), { direccion: "Calle Sol 5" }, CON_LIMITE));
  });

  it("«Chosica» se elige y se guarda con ese nombre, igual que en Registrar venta", async () => {
    const { user } = montar(ficha({ cliente: { ...ficha().cliente, departamento: "Lima", provincia: "Lima", distrito: "San Juan De Lurigancho" } }));
    const distrito = await screen.findByLabelText("Distrito");
    await user.click(distrito); await user.type(distrito, "chosica");
    await user.click(screen.getByRole("option", { name: /^Chosica/ }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/lead-1$/), { distrito: "Chosica" }, CON_LIMITE));
  });

  it("un pedido que ya dice «CHOSICA» no se marca como distrito fuera de la lista", async () => {
    montar(ficha({ cliente: { ...ficha().cliente, departamento: "Lima", provincia: "Lima", distrito: "CHOSICA" } }));
    const distrito = await screen.findByLabelText("Distrito");
    expect(distrito).toHaveValue("Chosica");
    expect(distrito).toHaveAttribute("aria-invalid", "false");
  });

  it("busca el distrito sin importar tildes ni mayúsculas; lo que no está en la lista no se guarda", async () => {
    const { user } = montar();
    const distrito = await screen.findByLabelText("Distrito");
    await user.click(distrito); await user.type(distrito, "no existe"); await user.tab();
    expect(distrito).toHaveValue("Wanchaq");
    expect(patch).not.toHaveBeenCalled();
    await user.click(distrito); await user.type(distrito, "SANTIÁ");
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/lead-1$/), { distrito: "Santiago" }, CON_LIMITE));
  });

  it("corrige una ubicación que no existe: elige las tres, se guardan juntas y no confirma a medias", async () => {
    const { user } = montar(ficha({ cliente: { ...ficha().cliente, departamento: "Yauli", provincia: "Tambo", distrito: "Junin" } }));
    expect(await screen.findAllByText("No está en la lista: elígelo")).toHaveLength(3);
    await elegir(user, "Departamento", "Junin");
    expect(screen.getByLabelText("Provincia")).toHaveValue("");
    await elegir(user, "Provincia", "Huancayo");
    expect(patch).not.toHaveBeenCalled();
    await user.click(confirmar());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Revisa: Distrito", { position: "bottom-center" }));
    await elegir(user, "Distrito", "El Tambo");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/lead-1$/), { departamento: "Junin", provincia: "Huancayo", distrito: "El Tambo" }, CON_LIMITE));
  });

  it("Escape cierra la lista y no la ficha", async () => {
    const { user, onCerrar } = montar();
    await user.click(await screen.findByLabelText("Provincia"));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onCerrar).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onCerrar).toHaveBeenCalled();
  });

  it("un DNI mal escrito no se manda ni se pierde, y no deja confirmar", async () => {
    const { user } = montar();
    const dni = await screen.findByLabelText("DNI");
    await user.clear(dni); await user.type(dni, "123"); await user.tab();
    expect(screen.getByText("Ingresa 8 dígitos")).toBeInTheDocument();
    expect(patch).not.toHaveBeenCalled();
    await user.click(confirmar());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Revisa: DNI", { position: "bottom-center" }));
    expect(post).not.toHaveBeenCalled();
    expect(dni).toHaveValue("123");
  });

  it("acepta el celular pegado con 51 y espacios", async () => {
    const { user } = montar();
    const telefono = await screen.findByLabelText("Teléfono");
    await user.clear(telefono); await user.type(telefono, "+51 911 222 333"); await user.tab();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.any(String), { telefono: "911222333" }, CON_LIMITE));
  });

  it("confirma después de guardar lo que se estaba escribiendo", async () => {
    const orden: string[] = [];
    const { user, onCerrar } = montar();
    patch.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 30)); orden.push("guardar"); return { data: guardada } as never; });
    post.mockImplementation(async () => { orden.push("confirmar"); return { data: { numero: "ORD-163800", vendedor: "Anthuane Díaz", total: 189, upsell: 39 } } as never; });
    await user.type(await screen.findByLabelText(/Referencia/), "frente al parque");
    await user.click(confirmar());
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
    expect(orden).toEqual(["guardar", "confirmar"]);
    expect(post).toHaveBeenCalledWith(expect.stringMatching(/lead-1\/confirmar$/), { totalEsperado: 189 }, CON_LIMITE);
    expect(toast.success).toHaveBeenCalledWith("✓ ORD-163800 pasó a Comercial › Ventas · venta de Anthuane Díaz · upsell S/ 39.00", { position: "bottom-center" });
  });

  it("si no se pudo guardar un dato, no confirma con el dato anterior", async () => {
    const { user } = montar();
    patch.mockImplementation(() => Promise.reject({ response: { status: 409, data: { message: "Otra persona lo está editando." } } }) as never);
    await user.type(await screen.findByLabelText(/Referencia/), "frente al parque");
    await user.click(confirmar());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Revisa: Referencia", { position: "bottom-center" }));
    expect(toast.error).toHaveBeenCalledWith("Otra persona lo está editando.", { position: "bottom-center" });
    expect(post).not.toHaveBeenCalled();
  });

  it("cambia la variante y la cantidad, y agrega un producto buscándolo", async () => {
    const { user } = montar();
    await screen.findByRole("option", { name: "L" });
    await user.selectOptions(screen.getByLabelText("Variante de Casaca"), "v-l");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/items\/it-1$/), { variantId: "v-l" }, CON_LIMITE));
    await waitFor(() => expect(screen.getByRole("button", { name: "Una más de Gorra" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Una más de Gorra" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/items\/it-2$/), { cantidad: 2 }, CON_LIMITE));
    await user.type(screen.getByLabelText("Agregar producto de KUNCA"), "med");
    await user.click(await screen.findByRole("button", { name: /Medias/ }));
    await user.click(await screen.findByRole("button", { name: /^(?=.*med)(?!.*Medias)/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/items$/), { variantId: "med", cantidad: 1 }, CON_LIMITE));
  });

  it("el buscador muestra un producto por tarjeta y su grilla de color y talla", async () => {
    catalogo = [celda("n-m", "Negro", "M", 12), celda("n-l", "Negro", "L", 0), celda("v-m", "Verde", "M", 3), variante("med", null, "Medias", 20)];
    const { user } = montar();
    await user.click(await screen.findByLabelText("Agregar producto de KUNCA"));
    const tarjeta = await screen.findByRole("button", { name: /Buzo.*3 variantes.*15 u\..*S\/ 40\.00/ });
    const tabla = () => screen.queryByRole("columnheader", { name: /Color.*Talla/ })?.closest("table") ?? null;
    expect(tabla()).toBeNull();
    await user.click(tarjeta);
    const grilla = within(tabla()!);
    expect(grilla.getByRole("columnheader", { name: /Color.*Talla/ })).toBeInTheDocument();
    // La celda en venta muestra lo que ya tiene el pedido; sin stock se puede agregar igual.
    expect(grilla.getByRole("button", { name: /3 u\./ })).toHaveTextContent("1");
    await user.click(grilla.getByRole("button", { name: /bajo pedido/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/items$/), { variantId: "n-l", cantidad: 1 }, CON_LIMITE));
    // Queda abierta para seguir agregando.
    expect(tabla()).not.toBeNull();
    await user.click(screen.getByLabelText("Teléfono"));
    expect(tabla()).toBeNull();
  });

  it("la talla sin stock de una línea se puede elegir bajo pedido", async () => {
    tallas = [variante("v-m", "M"), { ...variante("v-l", "L"), stock: 0 }];
    const { user } = montar();
    const linea = await screen.findByLabelText("Variante de Casaca");
    await user.selectOptions(linea, await within(linea).findByRole("option", { name: "L · bajo pedido" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/items\/it-1$/), { variantId: "v-l" }, CON_LIMITE));
  });

  it("sin almacén en el pedido avisa que no se ve el stock", async () => {
    catalogo = [celda("n-m", "Negro", "M", null)];
    const { user } = montar();
    await user.click(await screen.findByLabelText("Agregar producto de KUNCA"));
    expect(await screen.findByText(/todavía no tiene almacén/)).toBeInTheDocument();
  });

  it("registra el pago con la captura pegada; al reintentar no lo duplica", async () => {
    const { user } = montar(ficha({ pagos: [], pagado: 0, checklist: { faltan: [{ seccion: "pago", etiqueta: "Adelanto de S/ 30.00" }], adelantoRequerido: 30, adelantoPagado: 0 } }));
    expect(await screen.findByLabelText("Monto")).toHaveValue(30);
    await user.type(screen.getByLabelText("N° de operación"), "889900");
    await user.click(screen.getByRole("button", { name: "Registrar pago" }));
    expect(await screen.findByText("Falta la captura del pago.")).toBeInTheDocument();
    const archivo = new File(["x"], "yape.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("dialog"), { clipboardData: { files: [archivo] } });
    expect(await screen.findByText("yape.png")).toBeInTheDocument();
    post.mockRejectedValueOnce({ message: "Network Error" });
    await user.click(screen.getByRole("button", { name: "Registrar pago" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Registrar pago" }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    const [uno, dos] = post.mock.calls.map(([, cuerpo]) => cuerpo as FormData);
    expect(uno.get("capturaId")).toBe(dos.get("capturaId"));
    expect(dos.get("monto")).toBe("30"); expect(dos.get("metodo")).toBe("YAPE"); expect(dos.get("operacion")).toBe("889900");
    expect(dos.get("file")).toBeInstanceOf(File);
    await waitFor(() => expect(screen.queryByText("yape.png")).not.toBeInTheDocument());
  });

  it("la captura del pago acepta arrastrar y soltar, y pegar con el cursor en la zona", async () => {
    montar(ficha({ pagos: [], pagado: 0, checklist: { faltan: [{ seccion: "pago", etiqueta: "Adelanto de S/ 30.00" }], adelantoRequerido: 30, adelantoPagado: 0 } }));
    const zona = await screen.findByTestId("cod-zona-captura");
    const arrastrada = new File(["x"], "arrastrada.png", { type: "image/png" });
    fireEvent.drop(zona, { dataTransfer: { files: [arrastrada], items: [] } });
    expect(await screen.findByText("arrastrada.png")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar comprobante" }));
    fireEvent.paste(within(zona).getByRole("textbox"), { clipboardData: { files: [new File(["x"], "pegada.png", { type: "image/png" })], items: [] } });
    expect(await screen.findByText("pegada.png")).toBeInTheDocument();
  });

  it("al cambiar de método manda un courier que sirva, y elige agencia", async () => {
    const { user } = montar();
    await elegir(user, "Agencia de destino", "Santiago");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { agenciaId: "13" }, CON_LIMITE));
    await user.selectOptions(screen.getByLabelText("Método de envío"), "domicilio");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { metodo: "domicilio", courierId: COU_MO }, CON_LIMITE));
    expect(COU_SH).not.toBe(COU_MO);
  });

  it("lo por validar cuenta como pagado y baja lo que cobra el courier", async () => {
    montar();
    const monto = async (rotulo: string) => (await screen.findByText(rotulo)).parentElement;
    expect(await monto("Pagado")).toHaveTextContent("S/ 30.00");
    expect(await monto("Pagado")).toHaveTextContent("S/ 30.00 por validar");
    expect(await monto("Cobra el courier al entregar")).toHaveTextContent("S/ 159.00");
  });

  it("en agencia sin courier propone Shalom y guarda los dos al elegir la agencia", async () => {
    const { user } = montar(ficha({ envio: { metodo: "agencia", courier: null, courierId: null, agencia: null, agenciaId: null, registro: null, fechaEntrega: null } }));
    await waitFor(() => expect(screen.getByLabelText("Courier")).toHaveValue("Shalom"));
    await elegir(user, "Agencia de destino", "Santiago");
    expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { courierId: COU_SH, agenciaId: "13" }, CON_LIMITE);
  });

  it("a domicilio, sin courier no marca error: lo elige Operaciones", async () => {
    montar(ficha({ envio: { metodo: "domicilio", courier: null, courierId: null, agencia: null, agenciaId: null, registro: null, fechaEntrega: null } }));
    const courier = await screen.findByLabelText("Courier");
    expect(courier).not.toHaveClass("err");
    expect(courier).toHaveAttribute("placeholder", "Lo elige Operaciones");
  });

  it("a domicilio muestra todos los couriers, y elegir Shalom pasa el envío a agencia", async () => {
    const { user } = montar(ficha({ envio: { metodo: "domicilio", courier: "Motorizado Lima", courierId: COU_MO, agencia: null, agenciaId: null, registro: null, fechaEntrega: null } }));
    await waitFor(() => expect(screen.getByLabelText("Courier")).toHaveValue("Motorizado Lima"));
    await user.click(screen.getByLabelText("Courier"));
    expect(within(await screen.findByRole("listbox")).getAllByRole("option")).toHaveLength(couriers.length);
    await user.click(screen.getByRole("option", { name: /Shalom/ }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { metodo: "agencia", courierId: COU_SH }, CON_LIMITE));
  });

  it("en agencia también se elige un courier sin catálogo", async () => {
    const { user } = montar();
    await elegir(user, "Courier", "Motorizado Lima");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { courierId: COU_MO }, CON_LIMITE));
  });

  it("agencias: con «Chosica» van primero las de Lurigancho", () => {
    const a = (id: string, distrito: string) => ({ id, nombre: id, direccion: "", departamento: "LIMA", provincia: "LIMA", distrito });
    expect(agenciasCercanas([a("sjl", "SAN JUAN DE LURIGANCHO"), a("chosica", "LURIGANCHO")], { departamento: "Lima", provincia: "Lima", distrito: "Chosica" }).map((o) => o.valor)).toEqual(["chosica", "sjl"]);
  });

  it("agencias: primero las del distrito, luego las de la provincia y al final el resto", () => {
    const a = (id: string, provincia: string, distrito: string) => ({ id, nombre: id, direccion: "", departamento: "CUSCO", provincia, distrito });
    expect(agenciasCercanas([a("otra", "URUBAMBA", "WANCHAQ"), a("prov", "CUSCO", "SANTIAGO"), a("dist", "CUSCO", "WANCHAQ")], { departamento: "Cusco", provincia: "Cusco", distrito: "Wanchaq" })
      .map((o) => [o.valor, o.grupo])).toEqual([["dist", "En Wanchaq"], ["prov", "En la provincia de Cusco"], ["otra", "En otras provincias de Cusco"]]);
  });

  it("dice el estado del pedido anterior en palabras", async () => {
    montar(ficha({ recurrente: { id: "o-9", numero: "ORD-1500", estado: "EN_ENVIO" } }));
    expect(await screen.findByText(/Este cliente ya compró/)).toHaveTextContent("ORD-1500 · En envío.");
  });

  it("registra un intento y agenda el estado que pide fecha", async () => {
    const { user } = montar();
    post.mockImplementation((url: string) => (url.endsWith("/leads/estado") ? Promise.resolve({ data: { cambiados: 1, cerrados: 0, errores: [] } }) : responder(guardada)) as never);
    await user.click(await screen.findByRole("button", { name: "Contactado" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/leads\/estado$/), { ids: ["lead-1"], estadoId: "e-co" }, CON_LIMITE));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reprogramado" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Reprogramado" }));
    await user.click(await screen.findByRole("button", { name: "Mañana 10 a. m." }));
    await user.click(screen.getByRole("button", { name: "Guardar «Reprogramado»" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/leads\/estado$/),
      { ids: ["lead-1"], estadoId: "e-re", venceAt: expect.stringMatching(/T15:00:00.000Z$/) }, CON_LIMITE));
  });

  it("agenda un seguimiento, guarda notas con Enter y cierra sin venta con motivo", async () => {
    const { user } = montar();
    await user.click(await screen.findByRole("button", { name: "💰 Espera pago" }));
    await user.click(screen.getByRole("button", { name: "En 1 h" }));
    await user.click(screen.getByRole("button", { name: "Agendar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/seguimiento$/), { tipo: "pago", venceAt: expect.any(String) }, CON_LIMITE));
    await user.type(screen.getByLabelText("Nota interna"), "llama su hija{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/notas$/), { texto: "llama su hija" }, CON_LIMITE));
    const cerrar = screen.getByRole("button", { name: "Cerrar sin venta" });
    expect(cerrar).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Motivo del cierre"), "e-an");
    await waitFor(() => expect(cerrar).toBeEnabled());
    post.mockResolvedValueOnce({ data: { cambiados: 1, cerrados: 1, errores: [] } } as never);
    await user.click(cerrar);
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/leads\/estado$/), { ids: ["lead-1"], estadoId: "e-an" }, CON_LIMITE));
  });

  it("el supervisor confirma sin adelanto con un motivo, solo si es lo único que falta", async () => {
    const { user } = montar(ficha({ checklist: { faltan: [{ seccion: "pago", etiqueta: "Adelanto de S/ 30.00" }], adelantoRequerido: 30, adelantoPagado: 0 }, puede: { gestionar: true, tomar: false, asignar: true, sinAdelanto: true, reabrir: false } }), "gestor");
    await user.click(await screen.findByRole("button", { name: "Confirmar sin adelanto…" }));
    const dialogo = await screen.findByRole("dialog", { name: "¿Confirmar sin adelanto?" });
    post.mockResolvedValueOnce({ data: { numero: "ORD-163800", vendedor: "A", total: 189, upsell: 0 } } as never);
    await user.click(within(dialogo).getByRole("button", { name: /Confirmar venta/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/confirmar$/), { totalEsperado: 189, sinAdelantoMotivo: "Cliente recurrente con buen historial" }, CON_LIMITE));
  });

  it("una venta confirmada se ve pero no se edita; un perdido se puede reabrir", async () => {
    montar(ficha({ abierto: false, tipo: "ganado", confirmadoPor: "Nicol Vargas", puede: { gestionar: false, tomar: false, asignar: false, sinAdelanto: false, reabrir: false } }));
    expect(await screen.findByText(/Venta confirmada por/)).toBeInTheDocument();
    expect(screen.getByLabelText("DNI")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Confirmar venta/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Registrar gestión")).not.toBeInTheDocument();
  });

  it("reabre un lead perdido", async () => {
    const { user } = montar(ficha({ abierto: false, tipo: "perdido", estado: { id: "e-an", nombre: "Duplicado", color: "#888888" }, puede: { gestionar: false, tomar: false, asignar: false, sinAdelanto: false, reabrir: true } }), "gestor");
    await user.click(await screen.findByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/reabrir$/), undefined, CON_LIMITE));
  });

  it("con Escape guarda lo escrito antes de cerrar", async () => {
    const { user, onCerrar } = montar();
    await user.type(await screen.findByLabelText(/Referencia/), "puerta azul");
    await user.keyboard("{Escape}");
    expect(onCerrar).toHaveBeenCalled();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.any(String), { referencia: "puerta azul" }, CON_LIMITE));
  });

  it("si la ficha no carga lo dice y deja reintentar", async () => {
    const { user } = montar(null);
    expect(await screen.findByText("Lead no encontrado.")).toBeInTheDocument();
    guardada = ficha();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByLabelText("DNI")).toBeInTheDocument();
  });
});

it("si el lead pasó a otra asesora con la ficha abierta, lo dice y deja de editar", async () => {
  montar();
  expect(await screen.findByLabelText("Teléfono")).toBeEnabled();
  get.mockImplementation(() => Promise.reject({ response: { status: 403, data: { message: "Lo está gestionando Nicol Vargas." } } }) as never);
  await act(() => client.invalidateQueries({ queryKey: ["cod", "ficha"] }));
  expect(await screen.findByText(/Este lead ya no está contigo. Lo está gestionando Nicol Vargas./)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Confirmar venta/ })).not.toBeInTheDocument();
});

describe("promo del día", () => {
  it("la agrega a precio promo, en una variante con stock", async () => {
    promos = [promoFicha()];
    const { user } = montar();
    expect(await screen.findByText(/ofrécela en la llamada/)).toBeInTheDocument();
    expect(screen.getByText("Va en el mismo envío")).toBeInTheDocument();
    expect(screen.getByText("S/ 218.00")).toBeInTheDocument();
    expect(screen.getByLabelText("Variante de la promo Gorra Andina")).toHaveValue("g-2");
    await user.click(screen.getByRole("button", { name: "＋ Agregar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/leads\/lead-1\/items$/), { variantId: "g-2", cantidad: 1, promoId: "pr-1" }, CON_LIMITE));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Promo agregada: +S/ 29.00 al ticket", { position: "bottom-center" }));
  });

  it("agregada o sin stock no se puede volver a agregar", async () => {
    promos = [promoFicha({ agregado: true }), promoFicha({ id: "pr-2", nombre: "Medias", variantes: [{ ...promoFicha().variantes[0], nombre: "Medias" }] })];
    montar();
    expect(await screen.findByText("✓ Agregado")).toBeInTheDocument();
    expect(screen.getByText("Sin stock")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "＋ Agregar" })).not.toBeInTheDocument();
  });

  it("sin promos lo dice", async () => {
    montar();
    expect(await screen.findByText(/KUNCA no tiene promos activas hoy/)).toBeInTheDocument();
  });
});

describe("quién paga el envío (FEAT-43)", () => {
  const conEnvio = (envio: Partial<FichaCod["envio"]>, monto = 0) => ficha({ envio: { ...ficha().envio, ...envio }, montos: { original: 150, upsell: 39, envio: monto, total: 189 + monto } });
  it("solo aparece en las empresas con la versión nueva", async () => {
    montar();
    expect(await screen.findByLabelText("Método de envío")).toBeInTheDocument();
    expect(screen.queryByText("¿Quién paga el envío?")).not.toBeInTheDocument();
  });
  it("en agencia, «Cliente paga» deja el envío en 0; «Cobrar» espera el monto", async () => {
    mockGuiasV23 = true;
    const { user } = montar(conEnvio({ fletePaga: null, llego: { paga: null, monto: 0 } }));
    await user.click(await screen.findByRole("radio", { name: /Cliente paga al recibir/ }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { fletePaga: "cliente", envioCobrado: 0 }, CON_LIMITE));
    patch.mockClear();
    await waitFor(() => expect(screen.getByRole("radio", { name: /Cobrar envío/ })).toBeEnabled());
    await user.click(screen.getByRole("radio", { name: /Cobrar envío/ }));
    expect(patch).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Envío cobrado (S/)"), "12,5");
    await user.tab();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { fletePaga: "negocio", envioCobrado: 12.5 }, CON_LIMITE));
  });
  it("a domicilio, «Cliente paga» se guarda sin monto y el monto se puede escribir después", async () => {
    mockGuiasV23 = true;
    const { user } = montar(conEnvio({ metodo: "domicilio", fletePaga: null, llego: { paga: null, monto: 0 } }));
    await user.click(await screen.findByRole("radio", { name: /Cliente paga al recibir/ }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { fletePaga: "cliente", envioCobrado: 0 }, CON_LIMITE));
  });
  it("si se cambió, pide avisar al cliente y permite volver a como llegó", async () => {
    mockGuiasV23 = true;
    const { user } = montar(conEnvio({ fletePaga: "cliente", llego: { paga: null, monto: 10 } }));
    expect(await screen.findByText("Avisa al cliente.")).toBeInTheDocument();
    expect(screen.getByText(/Así llegó el pedido: cobrar envío S\/ 10/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Volver a como llegó" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/envio$/), { fletePaga: null, envioCobrado: 10 }, CON_LIMITE));
  });
});
