import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { useAdvertisingSummaryV11 } from "@/hooks/useAdvertisingV11";
import axiosAuth from "@/lib/axiosAuth";
import { downloadWorkbook } from "@/lib/reports/excel";
import type { CierreCod, MovimientosCod } from "@/services/codService";
import { CodV3View } from "../CodV3View";
import { hoyLima, periodoDe } from "../codPeriodos";
import { asesora, cierre, contexto, ficha, movimientos, NICOL, resumen, T1, upsell } from "./fixtures";

/** Toda acción lleva un tiempo límite. */
const CON_LIMITE = expect.objectContaining({ timeout: expect.any(Number) });

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/crmSound", () => ({ playTone: jest.fn(() => true), unlockSound: jest.fn(async () => true) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { id: "u" }, company: { id: "c" } } }) }));
jest.mock("@/hooks/useAdvertisingV11", () => ({ useAdvertisingSummaryV11: jest.fn() }));
jest.mock("@/lib/reports/excel", () => ({ ...jest.requireActual("@/lib/reports/excel"), buildReportWorkbook: jest.fn(async (s) => s), downloadWorkbook: jest.fn(async () => undefined) }));

const get = jest.mocked(axiosAuth.get), post = jest.mocked(axiosAuth.post), ads = jest.mocked(useAdvertisingSummaryV11);
const hoy = hoyLima(new Date());
let client: QueryClient;
let datosCierre: CierreCod, datosMov: MovimientosCod, datosUpsell: ReturnType<typeof upsell>;

const cuenta = (provider: "meta" | "tiktok", spend: string | null, currency = "PEN") => ({ accountId: provider + currency, provider, spend, currency });
const publicidad = (byAccount: object[], extra: object = {}) =>
  ads.mockReturnValue({ data: { byAccount, currencies: [{ currency: "PEN", coverage: "complete" }] }, isError: false, isAccessDenied: false, refetch: jest.fn(), ...extra } as never);

async function montar(pestana: string, rol: "gestor" | "asesora" = "gestor") {
  get.mockImplementation((url: string) => {
    const u = String(url);
    const data = u.endsWith("/cod/movimientos") ? datosMov : u.endsWith("/movimientos/detalle") ? [] : u.endsWith("/cod/cierre") ? datosCierre : u.endsWith("/cod/upsell") ? datosUpsell
      : u.endsWith("/cod/leads") ? { items: [], total: 0, pagina: 1, paginas: 1 } : u.endsWith("/cod/leads/lead-1") ? ficha() : /\/(promos|variantes|couriers|agencias)$/.test(u) ? []
      : u.endsWith("/cod/asesoras") ? [asesora({ id: NICOL, nombre: "Nicol Vargas" })] : resumen(rol);
    return Promise.resolve({ data }) as never;
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CodV3View contexto={contexto(rol)} /></QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: pestana }));
  return user;
}
const pedidos = (fin: string) => get.mock.calls.filter(([u]) => String(u).endsWith(fin)).map(([, o]) => (o as { params: Record<string, unknown> }).params);

beforeEach(() => { jest.clearAllMocks(); sessionStorage.clear(); datosCierre = cierre(); datosMov = movimientos(); datosUpsell = upsell(); publicidad([]); });
afterEach(() => client.clear());

describe("Movimientos", () => {
  it("muestra los números, el embudo y las tablas del periodo", async () => {
    await montar("Movimientos");
    expect(await screen.findByText("S/ 1,200.00", { selector: ".v" })).toBeInTheDocument();
    expect(screen.getByText("8 pedidos confirmados en el periodo")).toBeInTheDocument();
    expect(screen.getByText("6 leads abiertos hoy · no es venta")).toBeInTheDocument();
    expect(screen.getByText("Conversión final (ingresados → entregados): 15%")).toBeInTheDocument();
    expect(screen.getByText("✓ Cuadra con ingresados")).toBeInTheDocument();
    expect(screen.getByText("Zona crítica: 3 leads de 3+ días")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: /Por asesora/ })).getByText("Anthuane Díaz")).toBeInTheDocument();
    expect(pedidos("/cod/movimientos")[0]).toEqual({ desde: hoy, hasta: hoy });
  });
  it("avisa si la distribución no cuadra", async () => {
    datosMov = movimientos({ distribucion: { entrada: 1, gestion: 1, ganado: 1, perdido: 1 } });
    await montar("Movimientos");
    expect(await screen.findByText("No cuadra")).toBeInTheDocument();
  });
  it("cambia de periodo y de tienda", async () => {
    const user = await montar("Movimientos");
    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    await user.selectOptions(screen.getByLabelText("Tienda"), T1);
    await waitFor(() => expect(pedidos("/cod/movimientos").at(-1)).toEqual({ ...periodoDe("mesant", hoy), tienda: T1 }));
  });
  it("un rango imposible se explica y no se consulta", async () => {
    const user = await montar("Movimientos");
    await user.click(screen.getByRole("button", { name: "Rango" }));
    const antes = pedidos("/cod/movimientos").length;
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2020-01-01" } });
    expect(await screen.findByText("Elige un rango de hasta 92 días.")).toBeInTheDocument();
    expect(pedidos("/cod/movimientos")).toHaveLength(antes);
  });
  it("lleva a la bandeja con los más antiguos primero", async () => {
    const user = await montar("Movimientos");
    await user.click(await screen.findByRole("button", { name: "Verlos en la bandeja →" }));
    await waitFor(() => expect(pedidos("/cod/leads").at(-1)).toMatchObject({ vista: "equipo", estado: "abiertos", orden: "antiguos" }));
    expect(screen.getByRole("button", { name: "Bandeja" })).toHaveAttribute("aria-current", "page");
  });
  it("descarga el Excel con el detalle del mismo periodo", async () => {
    const user = await montar("Movimientos");
    await screen.findByText("✓ Cuadra con ingresados");
    await user.click(screen.getByRole("button", { name: "⤓ Excel" }));
    await waitFor(() => expect(downloadWorkbook).toHaveBeenCalled());
    expect(pedidos("/movimientos/detalle")).toEqual([{ desde: hoy, hasta: hoy }]);
  });
  it("si falla, se puede reintentar", async () => {
    const user = await montar("Bandeja");
    get.mockRejectedValue(new Error("x"));
    await user.click(screen.getByRole("button", { name: "Movimientos" }));
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("Cierre del día", () => {
  it("resume el día y calcula la rentabilidad con la publicidad conectada", async () => {
    publicidad([cuenta("meta", "100.50")]);
    await montar("Cierre del día");
    expect(await screen.findByText("¿Cómo están hoy los 10 leads que ingresaron?")).toBeInTheDocument();
    expect(screen.getByText("S/ 600.00 · 60%")).toBeInTheDocument();
    expect(screen.getByText("S/ 499.50 · 50%")).toBeInTheDocument();
    expect(screen.getByText("S/ 16.75")).toBeInTheDocument();
    const fila = screen.getByRole("row", { name: /Gorra/ });
    expect(within(fila).getAllByText("—")).toHaveLength(3);
    expect(within(fila).getAllByText("·").length).toBeGreaterThan(0);
  });
  it("con productos sin costo no inventa un margen", async () => {
    datosCierre = cierre({ costo: null, ventasSinCosto: 1 });
    await montar("Cierre del día");
    expect(await screen.findByText(/POWIP no inventa un margen con costos vacíos/)).toBeInTheDocument();
    expect(screen.queryByText("S/ 600.00 · 60%")).not.toBeInTheDocument();
  });
  it("sin acceso a Finanzas no hay costos, publicidad ni rentabilidad", async () => {
    datosCierre = cierre({ verCostos: false, costo: null, productos: cierre().productos.map((p) => ({ ...p, costo: null })) });
    await montar("Cierre del día");
    await screen.findByText("Rendimiento por producto");
    expect(screen.queryByText("Rentabilidad del periodo")).not.toBeInTheDocument();
    expect(screen.queryByText("Gasto de publicidad")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Costo" })).not.toBeInTheDocument();
    expect(ads.mock.calls.every(([identidad]) => identidad.enabled === false)).toBe(true);
  });
  it("lo gastado en otra moneda no se suma y no se muestra un margen neto falso", async () => {
    publicidad([cuenta("meta", "50", "USD")]);
    await montar("Cierre del día");
    expect(await screen.findByText(/USD 50.00/)).toBeInTheDocument();
    expect(screen.getByText("✓ Margen neto").parentElement).toHaveTextContent("—");
  });
  it("guarda la foto con el monto manual y el automático", async () => {
    publicidad([cuenta("meta", "100")]);
    post.mockResolvedValue({ data: {} } as never);
    const user = await montar("Cierre del día");
    await user.type(await screen.findByLabelText("Google Ads: monto manual en soles"), "30");
    await user.click(screen.getByRole("button", { name: "Guardar cierre" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/cod\/cierre$/), {
      desde: hoy, hasta: hoy, publicidad: [{ plataforma: "meta", monto: 100, manual: false }, { plataforma: "google", monto: 30, manual: true }],
    }, CON_LIMITE));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Cierre guardado."), { position: "bottom-center" });
  });
  it("si no se pudo leer la publicidad, no guarda un cierre con S/ 0", async () => {
    publicidad([], { data: undefined, isError: true });
    await montar("Cierre del día");
    expect(await screen.findByText(/No se pudo leer el gasto de publicidad/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cierre" })).toBeDisabled();
  });
  it("con un cierre guardado muestra qué cambió desde entonces", async () => {
    datosCierre = cierre({ guardado: { por: "Anthuane Díaz", at: "2026-12-22T23:30:00.000Z", ingresados: 10, ventas: 5, facturacion: 850, publicidad: [{ plataforma: "google", monto: 30, manual: true }], regularizacion: null } });
    await montar("Cierre del día");
    expect(await screen.findByText(/Cierre guardado por Anthuane Díaz/)).toBeInTheDocument();
    expect(screen.getByText(/Al guardar: 10 leads · 5 ventas · S\/ 850.00/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Actualizar cierre" })).toBeEnabled();
    expect(screen.getByLabelText("Google Ads: monto manual en soles")).toHaveValue(30);
  });
  it("un día vacío se puede regularizar a mano", async () => {
    datosCierre = cierre({ ingresados: 0, ventas: 0, facturacion: 0, estados: [], productos: [] });
    post.mockResolvedValue({ data: {} } as never);
    const user = await montar("Cierre del día");
    await user.click(await screen.findByRole("button", { name: "＋ Regularizar datos de este día" }));
    await user.type(screen.getByLabelText("Leads"), "4");
    await user.type(screen.getByLabelText("Ventas confirmadas"), "2");
    await user.type(screen.getByLabelText("Facturación (S/)"), "150.5");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ regularizacion: { leads: 4, ventas: 2, facturacion: 150.5 } }), CON_LIMITE));
  });
  it("la asesora mira el cierre pero no lo guarda", async () => {
    await montar("Cierre del día", "asesora");
    await screen.findByText("Rendimiento por producto");
    expect(screen.queryByRole("button", { name: "Guardar cierre" })).not.toBeInTheDocument();
  });
});

describe("Upsell", () => {
  it("abre con el mes, filtra por asesora y abre la ficha", async () => {
    const user = await montar("Upsell");
    expect(await screen.findByText("3 unidades")).toBeInTheDocument();
    expect(screen.getByText("de 8 confirmados · 25%")).toBeInTheDocument();
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(pedidos("/cod/upsell")[0]).toEqual(periodoDe("mes", hoy));
    await screen.findByRole("option", { name: "Nicol Vargas" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Asesora" }), NICOL);
    await waitFor(() => expect(pedidos("/cod/upsell").at(-1)).toEqual({ ...periodoDe("mes", hoy), asesora: NICOL }));
    await user.click(screen.getByRole("button", { name: "ORD-163800" }));
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).endsWith("/cod/leads/lead-1"))).toBe(true));
  });
  it("sin upsell sugiere ver el mes", async () => {
    datosUpsell = upsell({ detalle: [], productos: [], ranking: [] });
    const user = await montar("Upsell");
    await user.click(screen.getByRole("button", { name: "Hoy" }));
    expect(await screen.findByText(/No hubo upsell en este periodo. Prueba «Este mes»./)).toBeInTheDocument();
  });
  it("la asesora no ve el filtro de otras", async () => {
    await montar("Upsell", "asesora");
    await screen.findByText("3 unidades");
    expect(screen.queryByLabelText("Asesora")).not.toBeInTheDocument();
    expect(get.mock.calls.some(([u]) => String(u).endsWith("/cod/asesoras"))).toBe(false);
  });
});
