import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { playTone, unlockSound } from "@/lib/crmSound";
import type { LeadCod, ResumenCod } from "@/services/codService";
import { CodV3View } from "../CodV3View";
import { contexto, ficha, lead, NICOL, resumen, T1 } from "./fixtures";

/** Toda acción lleva un tiempo límite. */
const CON_LIMITE = expect.objectContaining({ timeout: expect.any(Number) });

jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => false }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
const ABAJO = { position: "bottom-center" };
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/crmSound", () => ({ playTone: jest.fn(() => true), unlockSound: jest.fn(async () => true) }));

const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);
let client: QueryClient;

function montar(rol: "gestor" | "asesora", leads: LeadCod[] = [lead()], extra: Partial<ResumenCod> = {}) {
  get.mockImplementation((url: string) => Promise.resolve({
    data: /\/(variantes|couriers|agencias|asesoras)$/.test(url) ? [] : url.endsWith("/cod/correcciones") ? { items: [], total: 0, pagina: 1, paginas: 1 } : url.endsWith("/leads/lead-1") ? ficha() : url.endsWith("/cod/leads") ? { items: leads, total: leads.length, pagina: 1, paginas: 1 } : resumen(rol, extra),
  }) as never);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CodV3View contexto={contexto(rol)} /></QueryClientProvider>);
  return { user: userEvent.setup() };
}
/** Parámetros con los que se pidió la lista por última vez. */
const pedido = () => get.mock.calls.filter(([url]) => String(url).endsWith("/cod/leads")).at(-1)?.[1]?.params;

beforeEach(() => { jest.clearAllMocks(); sessionStorage.clear(); post.mockResolvedValue({ data: {} } as never); });
afterEach(() => client.clear());

describe("Bandeja de la asesora", () => {
  it("muestra sus números, el lead con sus avisos y nada de supervisor", async () => {
    montar("asesora");
    expect(await screen.findByText("ORD-163800")).toBeInTheDocument();
    expect(screen.getByText("Mis ventas hoy")).toBeInTheDocument();
    expect(await screen.findByText("6 de 8 gestionados")).toBeInTheDocument();
    expect(screen.getByText("⚠ Faltan datos")).toHaveAttribute("title", "Falta: DNI");
    expect(screen.getByText("↺ Ya compró · ORD-1500")).toBeInTheDocument();
    expect(screen.getByText("upsell")).toBeInTheDocument();
    expect(screen.getByText("Pagó S/ 30.00")).toBeInTheDocument();
    expect(screen.getByText("1/3")).toBeInTheDocument();
    expect(screen.queryByText(/Bandeja de cada asesora/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sin asignar/ })).not.toBeInTheDocument();
    expect(pedido()).toMatchObject({ vista: "mios", estado: "abiertos", orden: "prioridad", pagina: 1 });
  });

  it("toma un lead disponible y avisa si otra asesora se adelantó", async () => {
    const { user } = montar("asesora", [lead({ asesora: null })], { vistas: { mios: 0, libres: 1, agenda: 0 } });
    post.mockImplementation((url: string) => (url.endsWith("/tomar")
      ? Promise.reject({ response: { status: 409, data: { message: "Otra asesora lo tomó." } } }) : Promise.resolve({ data: {} })) as never);
    await user.click(await screen.findByRole("button", { name: /Disponibles/ }));
    expect(pedido()).toMatchObject({ vista: "libres" });
    await user.click(await screen.findByRole("button", { name: "Tomar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Otra asesora lo tomó.", ABAJO));
    expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/leads\/lead-1\/tomar$/), undefined, CON_LIMITE);
  });

  it("filtra por estado, busca, y abre la ficha al tocar la fila", async () => {
    const { user } = montar("asesora");
    await user.click(await screen.findByRole("button", { name: /Contactado/ }));
    await waitFor(() => expect(pedido()).toMatchObject({ estado: "e-co" }));
    await user.type(screen.getByRole("searchbox"), "rosa");
    await waitFor(() => expect(pedido()).toMatchObject({ q: "rosa" }));
    await user.click(await screen.findByText("Rosa Quispe"));
    const cajon = await screen.findByRole("dialog", { name: "ORD-163800 · Rosa Quispe" });
    await user.click(within(cajon).getByRole("button", { name: "Cerrar la ficha" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("los leads de más de 30 días se ven aparte", async () => {
    const { user } = montar("asesora");
    await user.click(await screen.findByRole("button", { name: "Ver 40 de más de 30 días" }));
    await waitFor(() => expect(pedido()).toMatchObject({ anteriores: true }));
    expect(screen.getByRole("button", { name: "Volver a los recientes" })).toBeInTheDocument();
  });

  it("avisa cuánto falta para que se reasigne", async () => {
    montar("asesora", [lead({ reasignaAt: new Date(Date.now() + 8.5 * 60_000).toISOString() })]);
    expect(await screen.findByText("⏱ Sin gestionar · se reasigna en 9 min")).toHaveClass("rojo");
  });

  it("agrupa la agenda y muestra la nota", async () => {
    const seg = (min: number, nota: string) => ({ id: nota, tipo: "pago" as const, venceAt: new Date(Date.now() + min * 60_000).toISOString(), nota });
    const { user } = montar("asesora", [lead({ id: "a", seguimiento: seg(-20, "yapea al salir") }), lead({ id: "b", seguimiento: seg(60 * 48, "cobra el viernes") })]);
    await user.click(await screen.findByRole("button", { name: /Mi agenda/ }));
    expect(await screen.findByText("⏰ Vencidos · llámalos primero")).toBeInTheDocument();
    expect(screen.getByText("Mañana y después")).toBeInTheDocument();
    expect(screen.getByText("“yapea al salir”")).toBeInTheDocument();
  });

  it("si la lista falla lo dice y deja reintentar", async () => {
    montar("asesora");
    get.mockRejectedValue(new Error("red"));
    await waitFor(() => client.resetQueries());
    expect(await screen.findByText("No se pudieron cargar los leads.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("Bandeja del supervisor", () => {
  it("abre la bandeja de una asesora desde su tarjeta y vuelve al equipo", async () => {
    const { user } = montar("gestor");
    await user.click(await screen.findByRole("button", { name: /Nicol Vargas/ }));
    await waitFor(() => expect(pedido()).toMatchObject({ vista: "equipo", asesora: NICOL }));
    await user.click(screen.getByRole("button", { name: "Ver todo el equipo" }));
    // Lo que ya se vio hace un momento no se vuelve a pedir.
    await waitFor(() => expect(screen.getByLabelText("Asesora")).toHaveValue(""));
  });

  it("en «Sin asignar» muestra la fecha en que el lead entró a Powip, en hora de Lima", async () => {
    const { user } = montar("gestor", [lead({ asesora: null, ingresoAt: "2026-12-23T02:05:00.000Z" })]);
    await screen.findByText("ORD-163800");
    expect(screen.queryByRole("columnheader", { name: "Fecha" })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Sin asignar/ })[0]);
    expect(await screen.findByRole("columnheader", { name: "Fecha" })).toBeInTheDocument();
    expect(screen.getByText("22/12/2026")).toBeInTheDocument();
    expect(screen.getByText("21:05")).toBeInTheDocument();
  });

  it("asigna un lead desde la fila", async () => {
    const { user } = montar("gestor", [lead({ asesora: null })]);
    post.mockResolvedValue({ data: { asignados: 1, omitidos: 2 } } as never);
    await user.selectOptions(await screen.findByLabelText("Asignar ORD-163800"), NICOL);
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/leads\/asignar$/), { ids: ["lead-1"], asesoraId: NICOL }, CON_LIMITE));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("2 leads no se movieron: ya no están abiertos.", ABAJO));
  });

  it("cambia el estado en grupo; si pide fecha la exige, y muestra los que no se pudieron", async () => {
    const { user } = montar("gestor", [lead(), lead({ id: "lead-2", numero: "ORD-2" })]);
    post.mockImplementation((url: string) => Promise.resolve({
      data: url.endsWith("/estado") ? { cambiados: 1, cerrados: 0, errores: [{ id: "lead-2", numero: "ORD-2", motivo: "Ya se confirmó." }] } : {},
    }) as never);
    await user.click(await screen.findByLabelText("Seleccionar todos"));
    const barra = screen.getByRole("region", { name: "Acciones en grupo" });
    expect(within(barra).getByText("2")).toBeInTheDocument();
    expect(within(barra).queryByRole("option", { name: "Confirmado" })).not.toBeInTheDocument();
    await user.selectOptions(within(barra).getByLabelText("Estado"), "e-re");
    await user.click(within(barra).getByRole("button", { name: "Cambiar estado" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByRole("button", { name: "Guardar" })).toBeDisabled();
    await user.type(within(dialogo).getByLabelText("¿Cuándo volver a llamar?"), "2099-12-23T10:30");
    await user.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/leads\/estado$/),
      { ids: ["lead-1", "lead-2"], estadoId: "e-re", venceAt: "2099-12-23T15:30:00.000Z" }, CON_LIMITE));
    expect(toast.warning).toHaveBeenCalledWith("No se pudo con 1 lead", { ...ABAJO, description: "ORD-2: Ya se confirmó." });
  });

  it("filtra por tienda y limpia la selección al cambiar de filtro", async () => {
    const { user } = montar("gestor");
    await user.click(await screen.findByLabelText("Seleccionar ORD-163800"));
    await user.selectOptions(screen.getByLabelText("Tienda"), T1);
    await waitFor(() => expect(pedido()).toMatchObject({ tienda: T1 }));
    expect(screen.queryByRole("region", { name: "Acciones en grupo" })).not.toBeInTheDocument();
  });

  it("la presencia la marca quien atiende", async () => {
    montar("asesora");
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/presencia$/), {}, CON_LIMITE));
  });
});

it("la fila cuenta lo que pagó aunque Finanzas no lo haya validado, y la carta «Sin asignar» sus vencidos", async () => {
  montar("gestor", [lead({ pagado: 0, porValidar: 30 })]);
  expect(await screen.findByText("Pagó S/ 30.00")).toHaveAttribute("title", "S/ 30.00 por validar");
  expect(screen.getByRole("button", { name: /Sin asignar 3 abiertos 1 vencidos/ })).toBeInTheDocument();
});

describe("sin cargar de más al servidor", () => {
  const veces = (fin: string) => get.mock.calls.filter(([url]) => String(url).endsWith(fin)).length;

  it("desde otra pestaña la lista descansa y los avisos siguen; al volver se actualiza", async () => {
    const { user } = montar("asesora");
    await screen.findByText("ORD-163800");
    await user.click(screen.getByRole("button", { name: /Correcciones/ }));
    const [listas, resumenes] = [veces("/cod/leads"), veces("/cod/resumen")];
    await act(() => client.invalidateQueries({ queryKey: ["cod"] }));
    expect(veces("/cod/leads")).toBe(listas);
    expect(veces("/cod/resumen")).toBe(resumenes + 1);
    await user.click(screen.getByRole("button", { name: "Bandeja" }));
    await waitFor(() => expect(veces("/cod/leads")).toBe(listas + 1));
  });

  it("una sola letra no busca", async () => {
    const { user } = montar("asesora");
    await screen.findByText("ORD-163800");
    await user.type(screen.getByRole("searchbox"), "r");
    await act(() => new Promise((listo) => setTimeout(listo, 600)));
    expect(pedido()?.q).toBeUndefined();
  });

  it("si los números dejan de llegar lo avisa, sin borrar lo que se ve", async () => {
    const { user } = montar("asesora");
    await screen.findByText("ORD-163800");
    get.mockRejectedValue({ response: { status: 503 } });
    await act(() => client.invalidateQueries({ queryKey: ["cod"] }));
    expect(await screen.findByText(/No se pudo actualizar/)).toBeInTheDocument();
    expect(screen.getByText("ORD-163800")).toBeInTheDocument();
    const antes = veces("/cod/resumen");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(veces("/cod/resumen")).toBe(antes + 1));
  });

  it("si a la empresa le apagan esta pantalla, vuelve a preguntar cuál le toca", async () => {
    montar("asesora");
    await screen.findByText("ORD-163800");
    const invalidar = jest.spyOn(client, "invalidateQueries");
    get.mockRejectedValue({ response: { status: 404 } });
    await act(() => client.refetchQueries({ queryKey: ["cod", "resumen"] }));
    await waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: ["cod-contexto"] }));
  });
});

describe("avisos", () => {
  const suena = (id: string, cliente: string, extra = {}) => ({ id, cliente, tipo: "tarde" as const, venceAt: "2026-12-22T15:00:00.000Z", asesora: "Nicol Vargas", ...extra });
  const avisos = (extra: Partial<ResumenCod["avisos"]>) => ({ avisos: { sonar: [], sinAsignar: 0, pagosVencidos: 0, pagoVenceH: 48, ...extra } });

  it("a la hora acordada suena una sola vez y deja abrir la ficha", async () => {
    montar("asesora", [lead()], avisos({ sonar: [suena("lead-1", "Luis Soto")] }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
    const [texto, opciones] = jest.mocked(toast.info).mock.calls[0];
    expect(texto).toBe("🔔 📞 Luis — es la hora acordada");
    // Arriba a la derecha tapaba la asesora y la ✕ de la ficha.
    expect(opciones).toMatchObject({ ...ABAJO, closeButton: true });
    expect(playTone).toHaveBeenCalledTimes(1);
    const accion = opciones?.action as unknown as { onClick: () => void };
    act(() => accion.onClick());
    expect(await screen.findByRole("dialog", { name: /ORD-163800/ })).toBeInTheDocument();
    await act(() => client.invalidateQueries({ queryKey: ["cod", "resumen"] }));
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it("si reprograman el mismo lead, vuelve a sonar a la nueva hora", async () => {
    sessionStorage.setItem("cod-avisos", JSON.stringify(["lead-1|2026-12-22T14:00:00.000Z"]));
    montar("asesora", [lead()], avisos({ sonar: [suena("lead-1", "Luis Soto")] }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
  });

  it("varios a la vez salen en un solo aviso; a la supervisora le dice que nadie los atendió", async () => {
    montar("gestor", [lead()], avisos({ sonar: [suena("a", "Luis Soto"), suena("b", "Ana Paz", { tipo: "pago" })] }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
    expect(jest.mocked(toast.info).mock.calls[0][0]).toBe("🔔 📞 Luis (Nicol), 💰 Ana (Nicol) — siguen sin atender");
  });

  it("pide el permiso de sonido con el primer clic", async () => {
    const { user } = montar("asesora");
    await user.click(await screen.findByText("Mis ventas hoy"));
    expect(unlockSound).toHaveBeenCalled();
  });

  it("avisa de los leads sin asesora y de los pagos que no llegan, y lleva a verlos", async () => {
    const { user } = montar("gestor", [lead()], avisos({ sinAsignar: 3, pagosVencidos: 2 }));
    expect(await screen.findByText(/3 leads llevan más de 15 min sin asesora/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver sin asignar" }));
    await waitFor(() => expect(pedido()).toMatchObject({ vista: "libres" }));
    expect(screen.getByText(/2 leads esperan el pago hace más de 48 h/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ver esperando pago" }));
    await waitFor(() => expect(pedido()).toMatchObject({ vista: "equipo", estado: "e-ep" }));
  });
});
