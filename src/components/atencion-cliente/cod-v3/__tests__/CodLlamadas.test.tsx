import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import type { LlamadaOps } from "@/services/codService";
import { CodV3View } from "../CodV3View";
import { contexto, lead, resumen, T1 } from "./fixtures";

/** Toda acción lleva un tiempo límite. */
const CON_LIMITE = expect.objectContaining({ timeout: expect.any(Number) });

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/crmSound", () => ({ playTone: jest.fn(() => true), unlockSound: jest.fn(async () => true) }));
const anular = jest.fn();
jest.mock("@/components/modals/CustomerServiceModal", () => ({
  __esModule: true,
  default: ({ open, orderId, renderGestion }: { open: boolean; orderId: string; renderGestion?: (a: { anular: () => void }) => ReactNode }) =>
    (open ? <div role="dialog" aria-label={`Pedido ${orderId}`}>{renderGestion?.({ anular })}</div> : null),
}));

const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);
let client: QueryClient;

const llamada = (extra: Partial<LlamadaOps> = {}): LlamadaOps => ({
  id: "ll-1", pedidoId: "ord-1", numero: "ORD-163700", tiendaId: T1, cliente: "Rosa Quispe", telefono: "953448082", motivo: "Dirección no ubicada",
  estado: "por_coordinar", intentos: 0, rellamadaAt: null, pidio: "Kevin", pedidoAt: new Date().toISOString(), resolvio: null, resueltoAt: null, ...extra,
});

function montar({ activa = true, rol = "asesora" as "asesora" | "gestor", items = [llamada()] } = {}) {
  get.mockImplementation((url: string, config?: { params?: { estado?: string } }) => Promise.resolve({
    data: url.endsWith("/llamadas-ops/activa") ? { activa }
      : url.endsWith("/llamadas-ops") ? {
        items: items.filter((x) => x.estado === (config?.params?.estado ?? "por_coordinar")),
        conteos: Object.fromEntries(["por_coordinar", "no_contesta", "reprogramado", "listo_ruta"].map((e) => [e, items.filter((x) => x.estado === e).length])),
      }
        : url.endsWith("/cod/leads") ? { items: [lead()], total: 1, pagina: 1, paginas: 1 } : resumen(rol),
  }) as never);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CodV3View contexto={contexto(rol)} /></QueryClientProvider>);
  return userEvent.setup();
}
const abrir = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole("button", { name: /Llamadas de Operaciones/ }));

beforeEach(() => { jest.clearAllMocks(); sessionStorage.clear(); post.mockResolvedValue({ data: {} } as never); });
afterEach(() => client.clear());

describe("Llamadas de Operaciones", () => {
  it("apagadas en Configuración, la pestaña no aparece ni se consulta la lista", async () => {
    montar({ activa: false });
    await screen.findByText("ORD-163800");
    expect(screen.queryByRole("button", { name: /Llamadas de Operaciones/ })).not.toBeInTheDocument();
    expect(get.mock.calls.some(([url]) => String(url).endsWith("/llamadas-ops"))).toBe(false);
  });

  it("muestra cuántas hay por coordinar, el motivo y quién la marcó", async () => {
    const user = montar();
    expect(await screen.findByRole("button", { name: "Llamadas de Operaciones 1" })).toBeInTheDocument();
    await abrir(user);
    expect(await screen.findByText("ORD-163700")).toBeInTheDocument();
    expect(screen.getByText("Dirección no ubicada")).toBeInTheDocument();
    expect(screen.getByText("Operaciones · Kevin")).toBeInTheDocument();
    expect(screen.getByText("Venta confirmada")).toBeInTheDocument();
  });

  it("desde la fila: listo para ruta, y avisa que vuelve a Operaciones", async () => {
    const user = montar();
    await abrir(user);
    post.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith("/resultado") ? llamada({ estado: "listo_ruta" }) : {} }) as never);
    await user.click(await screen.findByRole("button", { name: "Listo para ruta: ORD-163700" }));
    expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/llamadas-ops\/ll-1\/resultado$/), { resultado: "listo_ruta" }, CON_LIMITE);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("ORD-163700 vuelve a Operaciones para salir a ruta", { position: "bottom-center" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si otra persona ya la resolvió, dice quién", async () => {
    const user = montar();
    await abrir(user);
    post.mockImplementation((url: string) => (url.endsWith("/resultado")
      ? Promise.reject({ response: { status: 409, data: { message: "Nicol ya la devolvió a Operaciones." } } }) : Promise.resolve({ data: {} })) as never);
    await user.click(await screen.findByRole("button", { name: "No contesta: ORD-163700" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nicol ya la devolvió a Operaciones.", { position: "bottom-center" }));
  });

  it("en el detalle: no contesta suma el intento y agenda la rellamada", async () => {
    const user = montar();
    await abrir(user);
    await user.click(await screen.findByText("Dirección no ubicada"));
    const modal = await screen.findByRole("dialog", { name: "Pedido ord-1" });
    expect(within(modal).getByText("Intentos: 0/3")).toBeInTheDocument();
    post.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith("/resultado") ? llamada({ estado: "no_contesta", intentos: 1 }) : {} }) as never);
    await user.click(within(modal).getByRole("button", { name: /NO CONTESTA \(1\/3\)/ }));
    expect(await within(modal).findByText("Intentos: 1/3")).toBeInTheDocument();
    await user.click(within(modal).getByRole("button", { name: "Agendar" }));
    expect(toast.error).toHaveBeenCalledWith("Elige una fecha y hora que todavía no pasó", { position: "bottom-center" });
    fireEvent.change(within(modal).getByLabelText(/Programar rellamada/), { target: { value: "2099-01-05T10:30" } });
    await user.click(within(modal).getByRole("button", { name: "Agendar" }));
    expect(post).toHaveBeenLastCalledWith(expect.stringMatching(/\/ll-1\/resultado$/), { resultado: "reprogramado", rellamadaAt: "2099-01-05T15:30:00.000Z" }, CON_LIMITE);
  });

  it("solo el supervisor puede anular la venta", async () => {
    const user = montar();
    await abrir(user);
    await user.click(await screen.findByRole("button", { name: "Ver ORD-163700" }));
    expect(await screen.findByRole("button", { name: "Anular pedido" })).toBeDisabled();
    expect(screen.getByText("Solo el supervisor o el administrador anulan una venta ya confirmada.")).toBeInTheDocument();
  });
  it("el supervisor abre la anulación de siempre", async () => {
    const user = montar({ rol: "gestor" });
    await abrir(user);
    await user.click(await screen.findByRole("button", { name: "Ver ORD-163700" }));
    await user.click(await screen.findByRole("button", { name: "Anular pedido" }));
    expect(anular).toHaveBeenCalled();
  });

  it("las listas para ruta ya no tienen botones, y una lista vacía lo dice", async () => {
    const user = montar({ items: [llamada({ estado: "listo_ruta", resolvio: "Ana", resueltoAt: new Date().toISOString() })] });
    await abrir(user);
    expect(await screen.findByText("Nada en «Por coordinar».")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Listo para ruta/ }));
    expect(await screen.findByText("Devuelto a Operaciones")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /No contesta: / })).not.toBeInTheDocument();
  });
});
