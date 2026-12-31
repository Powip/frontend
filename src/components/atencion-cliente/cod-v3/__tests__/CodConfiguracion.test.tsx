import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { CodV3View } from "../CodV3View";
import { asesora, CONFIG, contexto, ficha, NICOL, promo, resumen, T1, T2 } from "./fixtures";

/** Toda acción lleva un tiempo límite. */
const CON_LIMITE = expect.objectContaining({ timeout: expect.any(Number) });

jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => false }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/crmSound", () => ({ playTone: jest.fn(() => true), unlockSound: jest.fn(async () => true) }));

const get = jest.mocked(axiosAuth.get), post = jest.mocked(axiosAuth.post), put = jest.mocked(axiosAuth.put), patch = jest.mocked(axiosAuth.patch), del = jest.mocked(axiosAuth.delete);
let client: QueryClient;
const correccion = { id: "lead-1", numero: "ORD-163800", externo: "#2001", canal: "shopify_cod", tiendaId: T1, llegoAt: new Date().toISOString(), cliente: { nombre: "Rosa Quispe", telefono: null }, problemas: ["Teléfono inválido", "Falta distrito"], asesora: null };

function montar(rol: "gestor" | "asesora" = "gestor", propias: string[] = [], correcciones: object[] = [correccion]) {
  get.mockImplementation((url: string, opciones?: { params?: { tienda?: string } }) => {
    const u = String(url);
    const data = u.endsWith("/cod/leads") ? { items: [], total: 0, pagina: 1, paginas: 1 }
      : u.endsWith("/cod/leads/lead-1") ? ficha() : /\/(promos|variantes|couriers|agencias)$/.test(u) && !u.endsWith("/cod/promos") ? []
      : u.endsWith("/cod/correcciones") ? { items: correcciones, total: correcciones.length, pagina: 1, paginas: 1 }
      : u.endsWith("/cod/config") ? { efectiva: CONFIG, propias: opciones?.params?.tienda ? propias : [] }
      : u.endsWith("/cod/asesoras") ? [asesora()]
      : u.endsWith("/promos/productos") ? [{ id: "prod-2", nombre: "Medias", precio: 20, variantes: [["m-1", "Negro", "S", 20], ["m-2", "Negro", "L", 22], ["m-3", "Rojo", "S", 20]].map(([id, Color, Talla, precio]) => ({ id, nombre: `${Color} / ${Talla}`, precio, sku: id, atributos: { Color, Talla }, imagen: null, stock: 4 })) }]
      : u.endsWith("/cod/promos") ? [promo()] : resumen(rol);
    return Promise.resolve({ data }) as never;
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CodV3View contexto={contexto(rol)} /></QueryClientProvider>);
  return { user: userEvent.setup() };
}
const abrir = async (user: ReturnType<typeof userEvent.setup>, seccion?: string) => {
  await user.click(screen.getByRole("button", { name: "Configuración" }));
  if (seccion) await user.click(screen.getByRole("button", { name: seccion }));
};

beforeEach(() => { jest.clearAllMocks(); sessionStorage.clear(); for (const m of [post, put, patch, del]) m.mockResolvedValue({ data: {} } as never); });
afterEach(() => client.clear());

describe("pestañas", () => {
  it("la asesora no ve Configuración; las Correcciones muestran cuántas hay", async () => {
    const { user } = montar("asesora");
    expect(screen.queryByRole("button", { name: "Configuración" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Correcciones 2" }));
    expect(await screen.findByText("ORD-163800")).toBeInTheDocument();
    expect(screen.getByText("Falta distrito")).toBeInTheDocument();
    expect(screen.getByText("sin teléfono")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Corregir ORD-163800" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("sin nada por corregir lo dice", async () => {
    const { user } = montar("asesora", [], []);
    await user.click(await screen.findByRole("button", { name: /Correcciones/ }));
    expect(await screen.findByText("No hay pedidos con datos por corregir. ✓")).toBeInTheDocument();
  });

  it("«Cambiar» el reparto lleva a su sección", async () => {
    const { user } = montar();
    await user.click(await screen.findByRole("button", { name: "Cambiar" }));
    expect(await screen.findByText("¿Cómo llegan los leads a las asesoras?")).toBeInTheDocument();
  });
});

describe("estados", () => {
  it("cambia nombre e interruptores, y el de sistema no se quita", async () => {
    const { user } = montar();
    await abrir(user);
    const nombre = await screen.findByLabelText("Nombre de Contactado");
    await user.clear(nombre); await user.type(nombre, "Conversado{Enter}");
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/estados\/e-co$/), { nombre: "Conversado" }, CON_LIMITE));
    await user.click(screen.getByRole("switch", { name: "Contactado cuenta como intento" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/e-co$/), { cuentaIntento: true }, CON_LIMITE));
    expect(screen.queryByRole("button", { name: "Quitar Por confirmar" })).not.toBeInTheDocument();
  });

  it("al quitar un estado se elige a dónde van sus leads", async () => {
    const { user } = montar();
    del.mockResolvedValue({ data: { movidos: 3 } } as never);
    await abrir(user);
    await user.click(await screen.findByRole("button", { name: "Quitar Contactado" }));
    const dialogo = await screen.findByRole("dialog");
    await user.selectOptions(within(dialogo).getByLabelText("Sus leads pasan a"), "e-ep");
    await user.click(within(dialogo).getByRole("button", { name: "Quitar estado" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/estados\/e-co$/), { data: { destinoId: "e-ep" }, timeout: expect.any(Number) }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Estado quitado · 3 leads pasaron a «Esperando pago»", { position: "bottom-center" }));
  });

  it("crea un estado", async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(await screen.findByRole("button", { name: "＋ Nuevo estado" }));
    await user.type(await screen.findByLabelText("Nombre"), "Pide descuento");
    await user.click(screen.getByRole("button", { name: "Crear estado" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/estados$/), expect.objectContaining({ nombre: "Pide descuento", tipo: "gestion" }), CON_LIMITE));
  });
});

describe("reglas", () => {
  it("cambia el modo de reparto y el tope de una asesora", async () => {
    const { user } = montar();
    await abrir(user, "Reparto de leads");
    await user.click(await screen.findByRole("radio", { name: /Bandeja común/ }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/config$/), { repartoModo: "bandeja" }, { params: {}, timeout: expect.any(Number) }));
    const tope = await screen.findByLabelText("Tope de Nicol Vargas");
    await user.clear(tope); await user.type(tope, "25"); await user.tab();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/cod/asesoras/${NICOL}$`)), { topeAbiertos: 25 }, CON_LIMITE));
  });

  it("un número fuera de rango no se guarda", async () => {
    const { user } = montar();
    await abrir(user, "Intentos y alertas");
    const intentos = await screen.findByLabelText("Intentos máximos");
    await user.clear(intentos); await user.type(intentos, "99"); await user.tab();
    expect(put).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Entre 1 y 20");
  });

  it("por tienda: guarda en la tienda y deja volver a la regla del negocio", async () => {
    const { user } = montar("gestor", ["adelantoMonto"]);
    await abrir(user, "Reglas para confirmar");
    await user.selectOptions(await screen.findByLabelText("Aplica a"), T2);
    await user.click(await screen.findByRole("switch", { name: "Referencia" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/config$/), { reqReferencia: true }, { params: { tienda: T2 }, timeout: expect.any(Number) }));
    await user.click(screen.getByRole("button", { name: "Volver a la regla del negocio" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/config$/), { adelantoMonto: null }, { params: { tienda: T2 }, timeout: expect.any(Number) }));
    expect(screen.queryByRole("switch", { name: /DNI/ })).not.toBeInTheDocument();
  });
});

describe("promos del día", () => {
  it("cambia el precio, la apaga y agrega otra", async () => {
    const { user } = montar();
    await abrir(user, "Promos del día (upsell)");
    expect(await screen.findByText("4 und")).toBeInTheDocument();
    const precio = screen.getByLabelText("Precio promo de Gorra Andina");
    await user.clear(precio); await user.type(precio, "25.5"); await user.tab();
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/promos\/pr-1$/), { precio: 25.5 }, CON_LIMITE));
    await user.click(screen.getByRole("switch", { name: "Gorra Andina activa" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/pr-1$/), { activa: false }, CON_LIMITE));
    await user.click(screen.getByRole("button", { name: "＋ Agregar promo" }));
    await user.click(await screen.findByRole("button", { name: /Medias/ }));
    const grilla = screen.getAllByRole("table").at(-1) as HTMLElement;
    expect(within(grilla).getByText("Rojo")).toBeInTheDocument();
    await user.click(within(within(grilla).getByText("Negro").closest("tr") as HTMLElement).getAllByRole("button")[1]);
    expect(screen.getByText("Medias · Negro / L")).toBeInTheDocument();
    expect(screen.getByText("normal S/ 22.00")).toBeInTheDocument();
    const nuevo = screen.getByLabelText("Precio promo");
    await user.clear(nuevo); await user.type(nuevo, "15");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/promos$/), { tiendaId: T1, productoId: "prod-2", variantId: "m-2", precio: 15 }, CON_LIMITE));
  });
});
