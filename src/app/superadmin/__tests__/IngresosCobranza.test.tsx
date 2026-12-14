/**
 * Tests: Ingresos, facturas y cobranza (FEAT-37 T5-5). «Por cobrar» y «Vencido (facturas)» van junto al «En mora» de
 * siempre (que no cambia), la lista de vencidas de la red pagina en el backend y sale a Excel completa, y «Cobranza de hoy»
 * pinta cada estado, el modo de envío, el contacto faltante, «Abrir WhatsApp» (solo con teléfono y con el texto fijo, sin
 * datos de pago) y «Marcar avisado». Cada tarjeta cae sola. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { FiltroFacturas } from "@/lib/superadmin/types";
import { getTodasLasFacturas, marcarAvisado } from "@/services/superadminCobranza";
import { type ClienteDe, CobranzaDeHoy, FacturasRed } from "../_components/IngresosCobranza";
import { aviso, avisosDeHoy, factura, facturasRed, TEXTO_WHATSAPP, totales, uid } from "./fixtures/cobranza";

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/superadmin/ingresos",
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));
jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/services/superadminCobranza", () => ({ getTodasLasFacturas: jest.fn(), marcarAvisado: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const cargando = () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const caido = (error: unknown, refetch = jest.fn()) => ({ data: undefined, isPending: false, isError: true, isFetching: false, error, refetch });

const mockHooks: Record<string, unknown> = {};
const mockFiltro = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useFacturas: (filtro: FiltroFacturas) => {
    mockFiltro(filtro);
    return mockHooks.facturas;
  },
  useAvisosDeHoy: () => mockHooks.avisos,
}));

const mockTodas = getTodasLasFacturas as jest.Mock;
const mockMarcar = marcarAvisado as jest.Mock;
const mockExcel = descargarTabla as jest.Mock;

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-a000-${String(++uuids).padStart(12, "0")}`,
  });
});

const EMPRESA_UNO = uid(70);
const DUENO_UNO = uid(60);
const DUENO_SIN_EMPRESA = uid(61);
const clienteDe: ClienteDe = (userId, companyId) => {
  if (companyId === EMPRESA_UNO || userId === DUENO_UNO) return { nombre: "Tienda Uno", ficha: EMPRESA_UNO };
  return { nombre: "Ana Sin Empresa", ficha: userId ? `user:${userId}` : null };
};

const VENCIDA_1 = factura({ id: uid(1), number: "PW-000201", state: "OVERDUE", stateText: "Vencida", daysOverdue: 3, userId: DUENO_UNO, dueOn: "2026-12-07" });
const VENCIDA_2 = factura({
  id: uid(2),
  number: "PW-000202",
  state: "OVERDUE",
  stateText: "Vencida",
  daysOverdue: 1,
  userId: DUENO_SIN_EMPRESA,
  dueOn: "2026-12-09",
  total: 189,
  taxableBase: 160.17,
  igv: 28.83,
});

beforeEach(() => {
  [mockTodas, mockMarcar, mockFiltro, toast.success as jest.Mock, toast.error as jest.Mock].forEach((m) => m.mockReset());
  mockExcel.mockClear();
  mockHooks.facturas = ok(facturasRed([VENCIDA_1, VENCIDA_2]));
  mockHooks.avisos = ok(avisosDeHoy([aviso()]));
});

const envolver = (hijo: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TooltipProvider>{hijo}</TooltipProvider>
  </QueryClientProvider>
);

const pintarFacturas = () => render(envolver(<FacturasRed enMora={{ customers: 1, amount: 129 }} clienteDe={clienteDe} />));
const pintarCobranza = () => {
  render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
  return screen.getByRole("region", { name: "Cobranza de hoy" });
};

describe("Facturas SaaS en Ingresos", () => {
  it("«Por cobrar» y «Vencido (facturas)» van junto al «En mora» de siempre, con los totales de la red", () => {
    pintarFacturas();
    const enMora = screen.getByRole("region", { name: "En mora (hoy)" });
    const porCobrar = screen.getByRole("region", { name: "Por cobrar" });
    const vencido = screen.getByRole("region", { name: "Vencido (facturas)" });
    expect(enMora).toHaveTextContent("S/ 129.00");
    expect(enMora).toHaveTextContent("1 cliente");
    expect(porCobrar).toHaveTextContent("S/ 288.00");
    expect(porCobrar).toHaveTextContent("2 facturas pendientes");
    expect(vencido).toHaveTextContent("S/ 99.00");
    expect(vencido).toHaveTextContent("1 factura vencida");
    expect(enMora.compareDocumentPosition(porCobrar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(porCobrar.compareDocumentPosition(vencido) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // La lista pide las vencidas, de a 10, desde la primera página.
    expect(mockFiltro).toHaveBeenLastCalledWith({ status: "OVERDUE", page: 1, pageSize: 10 });
  });

  it("el «?» de cada uno explica la diferencia con «En mora»", async () => {
    pintarFacturas();
    fireEvent.focus(within(screen.getByRole("region", { name: "Vencido (facturas)" })).getByRole("button", { name: "Qué significa Vencido (facturas)" }));
    expect((await screen.findByRole("tooltip")).textContent).toContain("Puede no coincidir con «En mora»");
  });

  it("sin el overview, «En mora (hoy)» dice «—» y los de facturas siguen", () => {
    render(envolver(<FacturasRed clienteDe={clienteDe} />));
    expect(screen.getByRole("region", { name: "En mora (hoy)" })).toHaveTextContent("—");
    expect(screen.getByRole("region", { name: "Por cobrar" })).toHaveTextContent("S/ 288.00");
  });

  it("la lista de vencidas: cliente con enlace a su ficha, días de atraso y total", () => {
    pintarFacturas();
    const tabla = screen.getByRole("table", { name: "Facturas vencidas de la red" });
    const uno = within(tabla).getByRole("link", { name: "Tienda Uno" });
    expect(uno).toHaveAttribute("href", `/superadmin/clientes?ficha=${EMPRESA_UNO}`);
    expect(within(tabla).getByRole("link", { name: "Ana Sin Empresa" })).toHaveAttribute(
      "href",
      `/superadmin/clientes?ficha=${encodeURIComponent(`user:${DUENO_SIN_EMPRESA}`)}`,
    );
    const fila = uno.closest("tr") as HTMLElement;
    expect(fila).toHaveTextContent("PW-000201");
    expect(fila).toHaveTextContent("07-12-2026");
    expect(fila).toHaveTextContent("3 días");
    expect(fila).toHaveTextContent("S/ 99.00");
    expect((within(tabla).getByText("PW-000202").closest("tr") as HTMLElement)).toHaveTextContent("1 día");
  });

  it("pagina en el backend: el paginador pide la página siguiente", () => {
    mockHooks.facturas = ok(facturasRed([VENCIDA_1, VENCIDA_2], { meta: { page: 1, page_size: 10, total: 23 } }));
    pintarFacturas();
    expect(screen.getByText(/de 23 facturas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(mockFiltro).toHaveBeenLastCalledWith({ status: "OVERDUE", page: 2, pageSize: 10 });
  });

  it("Excel: lee todas las vencidas (no solo la página) y arma una fila por factura", async () => {
    mockTodas.mockResolvedValue([VENCIDA_1, VENCIDA_2]);
    pintarFacturas();
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    await waitFor(() => expect(mockExcel).toHaveBeenCalledTimes(1));
    expect(mockTodas).toHaveBeenCalledWith("OVERDUE");
    const { titulo, hoja, filas, filtros } = mockExcel.mock.calls[0][0];
    expect(titulo).toBe("Superadmin - Facturas vencidas");
    expect(hoja).toBe("Vencidas");
    expect(filtros).toContainEqual(["N.°", "Número interno, no es el comprobante SUNAT"]);
    expect(filas).toEqual([
      expect.objectContaining({ cliente: "Tienda Uno", numero: "PW-000201", concepto: "Plan", vencio: "2026-12-07", dias: 3, total: 99, base: 83.9, igv: 15.1 }),
      expect.objectContaining({ cliente: "Ana Sin Empresa", numero: "PW-000202", dias: 1, total: 189, base: 160.17, igv: 28.83 }),
    ]);
  });

  it("Excel: si falla la lectura, lo avisa", async () => {
    mockTodas.mockRejectedValue(errorHttp(500, {}));
    pintarFacturas();
    fireEvent.click(screen.getByRole("button", { name: "Excel" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo armar el Excel de las facturas vencidas"));
    expect(mockExcel).not.toHaveBeenCalled();
  });

  it("sin vencidas: lo dice y el Excel no se ofrece", () => {
    mockHooks.facturas = ok(facturasRed([], { totals: totales({ overdue: 0, overdueCount: 0 }) }));
    pintarFacturas();
    expect(screen.getByText("No hay facturas vencidas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excel" })).toBeDisabled();
  });

  it("apagadas: una línea gris en lugar de los indicadores y la lista", () => {
    mockHooks.facturas = ok(facturasRed([], { enabled: false, totals: totales({ receivable: 0, receivableCount: 0, overdue: 0, overdueCount: 0 }) }));
    pintarFacturas();
    expect(screen.getByText("Facturas apagadas (SAAS_INVOICES_ENABLED)")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Por cobrar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("si la lectura cae: franja con Reintentar (el resto de Ingresos no depende de esto)", () => {
    const refetch = jest.fn();
    mockHooks.facturas = caido(errorHttp(500, {}), refetch);
    pintarFacturas();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo leer las facturas SaaS.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("sin permiso: el aviso sin Reintentar", () => {
    mockHooks.facturas = caido(errorHttp(403, {}));
    pintarFacturas();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu cuenta no tiene permiso para ver las facturas SaaS.");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("mientras carga, los indicadores de facturas muestran su esqueleto", () => {
    mockHooks.facturas = cargando();
    pintarFacturas();
    expect(screen.getByRole("status", { name: "Cargando Por cobrar" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando Vencido (facturas)" })).toBeInTheDocument();
  });
});

describe("Cobranza de hoy", () => {
  const filaDe = (tarjeta: HTMLElement, nombre: string) => within(tarjeta).getByRole("link", { name: nombre }).closest("tr") as HTMLElement;

  it("cada aviso: cliente con enlace, plan, pasarela, vence/venció, monto, aviso, cómo sale y estado", () => {
    const tarjeta = pintarCobranza();
    const fila = filaDe(tarjeta, "Tienda Uno");
    expect(within(fila).getByRole("link", { name: "Tienda Uno" })).toHaveAttribute("href", `/superadmin/clientes?ficha=${EMPRESA_UNO}`);
    expect(fila).toHaveTextContent("Ana Prueba");
    expect(fila).toHaveTextContent("Basic");
    expect(fila).toHaveTextContent("Manual");
    expect(fila).toHaveTextContent("13-12-2026");
    expect(fila).toHaveTextContent("vence en 3 días");
    expect(fila).toHaveTextContent("S/ 99.00");
    expect(fila).toHaveTextContent("3 días antes");
    expect(fila).toHaveTextContent("Solo a mano");
    expect(within(fila).getByText("Pendiente")).toHaveClass("bg-pc-warn-soft");
    expect(tarjeta).toHaveTextContent("10-12-2026 · 1 aviso: 1 pendiente");
  });

  it("pinta cada estado con su texto, su color y su detalle", () => {
    mockHooks.avisos = ok(
      avisosDeHoy([
        aviso({ id: uid(101), companyName: "Tienda Pendiente" }),
        aviso({ id: uid(102), companyName: "Tienda Enviada", status: "SENT", statusText: "Enviado por correo", sentTo: "a•••@ejemplo.test", sentAt: "2026-12-10T15:00:05Z", delivery: "EMAIL_AUTO" }),
        aviso({ id: uid(103), companyName: "Tienda Fallida", status: "FAILED", statusText: "Falló el correo", attempts: 3, lastError: "EMAIL_FAILED" }),
        aviso({ id: uid(104), companyName: "Tienda Salteada", status: "SKIPPED", statusText: "No corresponde", skipReason: "CYCLE_CHANGED", skipText: "Ya pagó o se corrió el fin" }),
        aviso({
          id: uid(105),
          companyName: "Tienda Marcada",
          status: "MARKED",
          statusText: "Avisado a mano",
          marked: { at: "2026-12-10T16:00:00Z", byUserId: uid(900), channel: "PHONE", note: "Paga mañana" },
        }),
      ]),
    );
    const tarjeta = pintarCobranza();
    const estado = (nombre: string, texto: string) => within(filaDe(tarjeta, nombre)).getByText(texto);
    expect(estado("Tienda Pendiente", "Pendiente")).toHaveClass("bg-pc-warn-soft");
    expect(estado("Tienda Enviada", "Enviado por correo")).toHaveClass("bg-pc-ok-soft");
    expect(filaDe(tarjeta, "Tienda Enviada")).toHaveTextContent("a a•••@ejemplo.test el 10-12");
    expect(filaDe(tarjeta, "Tienda Enviada")).toHaveTextContent("Correo automático");
    expect(estado("Tienda Fallida", "Falló el correo")).toHaveClass("bg-pc-bad-soft");
    expect(filaDe(tarjeta, "Tienda Fallida")).toHaveTextContent("3 intentos · no salió el correo");
    expect(estado("Tienda Salteada", "No corresponde")).toHaveClass("bg-[var(--sa-gray-soft,var(--pc-border-soft))]");
    expect(filaDe(tarjeta, "Tienda Salteada")).toHaveTextContent("Ya pagó o se corrió el fin");
    expect(estado("Tienda Marcada", "Avisado a mano")).toHaveClass("bg-pc-info-soft");
    expect(filaDe(tarjeta, "Tienda Marcada")).toHaveTextContent("Llamada · el 10-12 · Paga mañana");
    // Ya marcado: no se ofrece marcar otra vez.
    expect(within(filaDe(tarjeta, "Tienda Marcada")).queryByRole("button", { name: /Marcar avisado/ })).not.toBeInTheDocument();
    expect(tarjeta).toHaveTextContent("5 avisos: 1 pendiente, 1 con falla, 1 avisado a mano, 1 enviado, 1 que no corresponde");
  });

  it("un pendiente que espera dice por qué (dry-run o un error de ms-auth)", () => {
    mockHooks.avisos = ok(
      avisosDeHoy([
        aviso({ id: uid(101), companyName: "Tienda Prueba", dryRunAt: "2026-12-10T15:00:00Z", delivery: "EMAIL_DRY_RUN" }),
        aviso({ id: uid(102), companyName: "Tienda Espera", lastError: "BILLING_EMAILS_DISABLED" }),
      ]),
    );
    const tarjeta = pintarCobranza();
    expect(filaDe(tarjeta, "Tienda Prueba")).toHaveTextContent("Se habría mandado el 10-12 (prueba)");
    expect(filaDe(tarjeta, "Tienda Prueba")).toHaveTextContent("Correo en prueba (no sale)");
    expect(filaDe(tarjeta, "Tienda Espera")).toHaveTextContent("Esperando: correos apagados en ms-auth");
  });

  it("modo apagado: «Correos apagados: la lista sirve para avisar a mano»", () => {
    const tarjeta = pintarCobranza();
    expect(within(tarjeta).getByText("Correos apagados: la lista sirve para avisar a mano.")).toBeInTheDocument();
    expect(within(tarjeta).queryByText(/Falta configurar el contacto/)).not.toBeInTheDocument();
  });

  it("modo prueba y modo prendido (con piloto o para todas) dicen cómo salen", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso()], { mode: "DRY_RUN", pilot: { all: false, companies: 1 } }));
    const { unmount } = render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
    expect(screen.getByText(/Correos en prueba \(dry-run\): no sale ninguno/)).toBeInTheDocument();
    unmount();
    mockHooks.avisos = ok(avisosDeHoy([aviso()], { mode: "ON", pilot: { all: false, companies: 2 } }));
    const segundo = render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
    expect(screen.getByText("Correos prendidos solo para 2 empresas del piloto: al resto se avisa a mano.")).toBeInTheDocument();
    segundo.unmount();
    mockHooks.avisos = ok(avisosDeHoy([aviso()], { mode: "ON", pilot: { all: true, companies: 0 } }));
    render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
    expect(screen.getByText("Correos prendidos para todas las empresas.")).toBeInTheDocument();
  });

  it("sin contacto de pago en ms-auth lo dice (por `contactConfigured` o por el error de un aviso)", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso({ lastError: "BILLING_CONTACT_NOT_CONFIGURED" })], { mode: "ON", pilot: { all: true, companies: 0 } }));
    const { unmount } = render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
    expect(screen.getByText(/Falta configurar el contacto de pago en ms-auth/)).toBeInTheDocument();
    expect(screen.getByText("Esperando: falta el contacto de pago en ms-auth")).toBeInTheDocument();
    unmount();
    mockHooks.avisos = ok(avisosDeHoy([aviso()], { contactConfigured: false }));
    render(envolver(<CobranzaDeHoy clienteDe={clienteDe} />));
    expect(screen.getByText(/Falta configurar el contacto de pago en ms-auth/)).toBeInTheDocument();
  });

  it("«Abrir WhatsApp»: número solo con dígitos, el texto fijo del backend (sin datos de pago) y rel seguro", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso({ phone: "+51 999-888-777", whatsappDigits: "51 999 888 777" })]));
    const tarjeta = pintarCobranza();
    const enlace = within(tarjeta).getByRole("link", { name: "Abrir WhatsApp con Tienda Uno" });
    const href = enlace.getAttribute("href") as string;
    expect(href).toBe(`https://wa.me/51999888777?text=${encodeURIComponent(TEXTO_WHATSAPP)}`);
    expect(enlace).toHaveAttribute("target", "_blank");
    expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
    const texto = new URL(href).searchParams.get("text") as string;
    expect(texto).toContain("responde a este mensaje");
    // Sin datos de pago: ni el párrafo «Cómo pagar» del correo ni números de cuenta o de Yape.
    expect(texto).not.toMatch(/Cómo pagar|dónde enviar el comprobante|cuenta|CCI/i);
    expect(texto.replace("S/ 99.00", "")).not.toMatch(/\d{6,}/);
  });

  it("sin teléfono no hay «Abrir WhatsApp» (sí «Marcar avisado»)", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso({ phone: null, whatsappDigits: null })]));
    const tarjeta = pintarCobranza();
    expect(within(tarjeta).queryByRole("link", { name: /Abrir WhatsApp/ })).not.toBeInTheDocument();
    expect(within(tarjeta).getByRole("button", { name: "Marcar avisado a Tienda Uno" })).toBeInTheDocument();
  });

  it("con un teléfono sin dígitos tampoco hay WhatsApp", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso({ phone: "sin número", whatsappDigits: null })]));
    const tarjeta = pintarCobranza();
    expect(within(tarjeta).queryByRole("link", { name: /Abrir WhatsApp/ })).not.toBeInTheDocument();
  });

  it("«Marcar avisado»: canal y nota, con requestId; cierra con el aviso", async () => {
    mockMarcar.mockResolvedValue(aviso({ status: "MARKED" }));
    const tarjeta = pintarCobranza();
    fireEvent.click(within(tarjeta).getByRole("button", { name: "Marcar avisado a Tienda Uno" }));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("Tienda Uno · 3 días antes")).toBeInTheDocument();
    expect(within(dialogo).getByRole("radio", { name: "WhatsApp" })).toBeChecked();
    fireEvent.change(within(dialogo).getByLabelText("Nota (opcional)"), { target: { value: "  Respondió que paga hoy  " } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Marcar avisado" }));
    await waitFor(() => expect(mockMarcar).toHaveBeenCalledTimes(1));
    expect(mockMarcar).toHaveBeenCalledWith(uid(100), {
      requestId: expect.stringMatching(/^00000000-0000-4000-a000-/),
      channel: "WHATSAPP",
      note: "Respondió que paga hoy",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Aviso marcado");
  });

  it("«Marcar avisado»: un 409 ALREADY_MARKED se ve con su texto", async () => {
    mockMarcar.mockRejectedValue(errorHttp(409, { code: "ALREADY_MARKED", message: "Ese recordatorio ya se marcó como avisado." }));
    const tarjeta = pintarCobranza();
    fireEvent.click(within(tarjeta).getByRole("button", { name: "Marcar avisado a Tienda Uno" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("radio", { name: "Otro" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Marcar avisado" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Ese recordatorio ya se marcó como avisado.");
    expect(mockMarcar.mock.calls[0][1]).toMatchObject({ channel: "OTHER", note: null });
  });

  it("una fuente del backend caída (empresas o cuentas) se avisa con su franja; la lista sigue", () => {
    mockHooks.avisos = ok(avisosDeHoy([aviso()], { sources: { companies: "ERROR", users: "ERROR" } }));
    const tarjeta = pintarCobranza();
    const alertas = within(tarjeta).getAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toEqual([
      expect.stringContaining("No se pudo leer las empresas: sin ellas no sale ningún correo y faltan nombres."),
      expect.stringContaining("No se pudo leer las cuentas: faltan nombres y teléfonos, y sin teléfono no hay WhatsApp."),
    ]);
    expect(within(tarjeta).getByRole("table", { name: "Cobranza de hoy" })).toBeInTheDocument();
  });

  it("si la lectura cae: franja con Reintentar", () => {
    const refetch = jest.fn();
    mockHooks.avisos = caido(errorHttp(500, {}), refetch);
    const tarjeta = pintarCobranza();
    expect(within(tarjeta).getByRole("alert")).toHaveTextContent("No se pudo leer la cobranza de hoy.");
    fireEvent.click(within(tarjeta).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("sin avisos hoy, lo dice", () => {
    mockHooks.avisos = ok(avisosDeHoy([]));
    const tarjeta = pintarCobranza();
    expect(within(tarjeta).getByText("Hoy no toca ningún aviso")).toBeInTheDocument();
    expect(tarjeta).toHaveTextContent("0 avisos");
  });
});
