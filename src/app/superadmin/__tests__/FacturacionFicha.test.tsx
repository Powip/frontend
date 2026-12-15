/**
 * Tests: «Facturación» y «Avisos de cobro» de la ficha (FEAT-37 T5-5). La tabla pinta lo que manda ms-subscription (estado
 * derivado con su color, montos con IGV, SUNAT «sin emitir»), Anular pide motivo y lleva requestId (un 409 se ve con su
 * texto), Registrar pago abre el diálogo de siempre, apagadas = una línea gris, y cada sección cae sola. T5-5b: «Emitir en
 * SUNAT» según el modo que trae la lectura y el estado SUNAT, con sus textos y motivos. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AdminClient } from "@/lib/superadmin/types";
import { anularFactura, emitirFactura, marcarAvisado } from "@/services/superadminCobranza";
import { AvisosFicha, FacturacionFicha } from "../_components/FacturacionFicha";
import { aviso, factura, facturasCliente, totales, uid } from "./fixtures/cobranza";

jest.mock("@/services/superadminCobranza", () => ({ anularFactura: jest.fn(), emitirFactura: jest.fn(), marcarAvisado: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
// El diálogo de pago tiene sus pruebas (RegistrarPagoDialog.test.tsx): acá, que se abre con la suscripción de la ficha.
jest.mock("../_components/acciones/RegistrarPagoDialog", () => ({
  RegistrarPagoDialog: ({ client }: { client: { subscriptionId: string } }) => <div role="dialog">{`Registrar pago de ${client.subscriptionId}`}</div>,
}));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const cargando = () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const caido = (error: unknown, refetch = jest.fn()) => ({ data: undefined, isPending: false, isError: true, isFetching: false, error, refetch });

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useFacturasCliente: () => mockHooks.facturas,
  useAvisosCliente: () => mockHooks.avisos,
}));

const mockAnular = anularFactura as jest.Mock;
const mockMarcar = marcarAvisado as jest.Mock;
const mockEmitir = emitirFactura as jest.Mock;

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-9000-${String(++uuids).padStart(12, "0")}`,
  });
});

const PENDIENTE = factura({ id: uid(1), number: "PW-000101" });
const VENCIDA = factura({
  id: uid(2),
  number: "PW-000102",
  state: "OVERDUE",
  stateText: "Vencida",
  daysOverdue: 3,
  periodStart: "2026-11-16",
  periodEnd: "2026-12-15",
  issuedOn: "2026-11-08",
  dueOn: "2026-11-15",
  total: 189,
  taxableBase: 160.17,
  igv: 28.83,
});
const PAGADA = factura({
  id: uid(3),
  number: "PW-000103",
  status: "PAID",
  state: "PAID",
  stateText: "Pagada",
  method: "YAPE",
  sunatStatus: "NOT_SENT",
  periodStart: "2026-10-16",
  periodEnd: "2026-11-15",
});
const ANULADA = factura({ id: uid(4), number: "PW-000104", status: "VOID", state: "VOID", stateText: "Anulada", voidReason: "Se extendió a mano" });
const DE_FLOW = factura({ id: uid(5), number: "PW-000105", gateway: "FLOW", status: "PAID", state: "PAID", stateText: "Pagada" });

const CLIENTE = { subscriptionId: uid(50), gateway: "MANUAL", userId: uid(60) } as unknown as AdminClient;

beforeEach(() => {
  [mockAnular, mockMarcar, mockEmitir, toast.success as jest.Mock].forEach((m) => m.mockReset());
  mockHooks.facturas = ok(facturasCliente([PENDIENTE, VENCIDA, PAGADA, ANULADA, DE_FLOW]));
  mockHooks.avisos = ok({ today: "2026-12-10", mode: "OFF", data: [] });
});

function pintar(pagable: AdminClient | null = CLIENTE) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <FacturacionFicha userId={uid(60)} pagable={pagable} />
        <AvisosFicha userId={uid(60)} nombre="Tienda Uno" />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return screen.getByRole("region", { name: "Facturación" });
}

const filaDe = (seccion: HTMLElement, numero: string) => within(seccion).getByText(numero).closest("tr") as HTMLElement;

describe("Facturación", () => {
  it("pinta número interno, período, emisión, vence, total, base, IGV, estado, medio y SUNAT", () => {
    const seccion = pintar();
    const tabla = within(seccion).getByRole("table", { name: "Facturas del cliente" });
    const encabezados = within(tabla).getAllByRole("columnheader").map((h) => h.textContent);
    expect(encabezados).toEqual(["N.°?", "Período", "Emisión", "Vence", "Total", "Base", "IGV", "Estado", "Medio", "SUNAT", "Acciones"]);

    const vencida = filaDe(seccion, "PW-000102");
    expect(vencida).toHaveTextContent("Plan");
    expect(vencida).toHaveTextContent("16-11-2026 al 15-12-2026");
    expect(vencida).toHaveTextContent("08-11-2026");
    expect(vencida).toHaveTextContent("15-11-2026");
    expect(vencida).toHaveTextContent("S/ 189.00");
    expect(vencida).toHaveTextContent("S/ 160.17");
    expect(vencida).toHaveTextContent("S/ 28.83");
    expect(vencida).toHaveTextContent("3 días de atraso");
    expect(vencida).toHaveTextContent("Manual");
    expect(vencida).toHaveTextContent("sin emitir");

    expect(filaDe(seccion, "PW-000103")).toHaveTextContent("Yape");
    expect(filaDe(seccion, "PW-000105")).toHaveTextContent("Flow");
    expect(filaDe(seccion, "PW-000104")).toHaveTextContent("Se extendió a mano");
    // La aclaración del número, visible debajo de la tabla y en el «?» del encabezado.
    expect(within(seccion).getByText(/N\.° PW-…: número interno, no es el comprobante SUNAT\. Montos con IGV incluido\./)).toBeInTheDocument();
    expect(within(seccion).getByRole("button", { name: "Qué significa N.°" })).toBeInTheDocument();
  });

  it("cada estado derivado lleva su texto y su color (el que manda el backend, no uno calculado)", () => {
    const seccion = pintar();
    const pastilla = (numero: string, texto: string) => within(filaDe(seccion, numero)).getByText(texto);
    expect(pastilla("PW-000101", "Pendiente")).toHaveClass("bg-pc-warn-soft");
    expect(pastilla("PW-000102", "Vencida")).toHaveClass("bg-pc-bad-soft");
    expect(pastilla("PW-000103", "Pagada")).toHaveClass("bg-pc-ok-soft");
    expect(pastilla("PW-000104", "Anulada")).toHaveClass("bg-[var(--sa-gray-soft,var(--pc-border-soft))]");
  });

  it("SUNAT: «sin emitir» con NOT_SENT o vacío; una emitida dice su estado y serie, y no se anula desde acá", () => {
    mockHooks.facturas = ok(
      facturasCliente([
        factura({ id: uid(1), number: "PW-000201", sunatStatus: "" }),
        factura({ id: uid(2), number: "PW-000202", sunatStatus: "NOT_SENT" }),
        factura({ id: uid(3), number: "PW-000203", sunatStatus: "ACCEPTED", sunatSeries: "F002", sunatNumber: "17" }),
      ]),
    );
    const seccion = pintar();
    expect(filaDe(seccion, "PW-000201")).toHaveTextContent("sin emitir");
    expect(filaDe(seccion, "PW-000202")).toHaveTextContent("sin emitir");
    const emitida = filaDe(seccion, "PW-000203");
    expect(emitida).toHaveTextContent("aceptada · F002-17");
    expect(within(emitida).queryByRole("button", { name: /Anular/ })).not.toBeInTheDocument();
  });

  it("«Anular» solo en las pendientes y vencidas", () => {
    const seccion = pintar();
    expect(within(filaDe(seccion, "PW-000101")).getByRole("button", { name: "Anular PW-000101" })).toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000102")).getByRole("button", { name: "Anular PW-000102" })).toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000103")).queryByRole("button", { name: /Anular/ })).not.toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000104")).queryByRole("button", { name: /Anular/ })).not.toBeInTheDocument();
  });

  it("Anular pide el motivo y manda requestId y motivo; cierra con el aviso", async () => {
    mockAnular.mockResolvedValue(factura({ status: "VOID", state: "VOID" }));
    const seccion = pintar();
    fireEvent.click(within(seccion).getByRole("button", { name: "Anular PW-000102" }));
    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("Plan · S/ 189.00")).toBeInTheDocument();
    const confirmar = within(dialogo).getByRole("button", { name: "Anular factura" });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText("Motivo"), { target: { value: "   " } });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText("Motivo"), { target: { value: "  Se cobró por fuera  " } });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(mockAnular).toHaveBeenCalledTimes(1));
    const [id, cuerpo] = mockAnular.mock.calls[0];
    expect(id).toBe(uid(2));
    expect(cuerpo).toEqual({ requestId: expect.stringMatching(/^00000000-0000-4000-9000-/), reason: "Se cobró por fuera" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Factura PW-000102 anulada");
  });

  it("Anular: un 409 se ve con el texto del backend y el diálogo sigue abierto con el mismo requestId", async () => {
    mockAnular.mockRejectedValueOnce(errorHttp(409, { code: "INVOICE_PAID", message: "Esa factura ya está pagada: no se anula desde acá." }));
    mockAnular.mockRejectedValueOnce(errorHttp(409, { code: "REQUEST_ID_REUSED", message: "Ese requestId ya se usó para anular otra factura." }));
    const seccion = pintar();
    fireEvent.click(within(seccion).getByRole("button", { name: "Anular PW-000101" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Motivo"), { target: { value: "Duplicada" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Anular factura" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Esa factura ya está pagada: no se anula desde acá.");
    // Un 409 no bloquea los campos: se puede reintentar; el requestId es el mismo.
    expect(within(dialogo).getByLabelText("Motivo")).toBeEnabled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Anular factura" }));
    expect(await within(dialogo).findByText("Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo")).toBeInTheDocument();
    expect(mockAnular.mock.calls[0][1].requestId).toBe(mockAnular.mock.calls[1][1].requestId);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Registrar pago» abre el diálogo de siempre, solo en las pendientes de la suscripción manual de la ficha", () => {
    mockHooks.facturas = ok(
      facturasCliente([
        PENDIENTE,
        VENCIDA,
        factura({ id: uid(6), number: "PW-000106", subscriptionId: uid(51) }),
        factura({ id: uid(7), number: "PW-000107", gateway: "FLOW" }),
        PAGADA,
      ]),
    );
    const seccion = pintar();
    expect(within(filaDe(seccion, "PW-000106")).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000107")).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000103")).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    fireEvent.click(within(filaDe(seccion, "PW-000102")).getByRole("button", { name: "Registrar pago de PW-000102" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(`Registrar pago de ${uid(50)}`);
  });

  it("sin una suscripción manual que pagar (Flow, baja programada), no ofrece «Registrar pago»", () => {
    const seccion = pintar(null);
    expect(within(seccion).queryByRole("button", { name: /Registrar pago/ })).not.toBeInTheDocument();
    expect(within(seccion).getAllByRole("button", { name: /Anular/ })).toHaveLength(2);
  });

  it("apagadas: una línea gris y nada más", () => {
    mockHooks.facturas = ok(facturasCliente([], { enabled: false, totals: totales({ receivable: 0, receivableCount: 0, overdue: 0, overdueCount: 0 }) }));
    const seccion = pintar();
    expect(within(seccion).getByText("Facturas apagadas (SAAS_INVOICES_ENABLED)")).toHaveClass("text-pc-text-soft");
    expect(within(seccion).queryByRole("table")).not.toBeInTheDocument();
    expect(within(seccion).queryByText(/por cobrar/)).not.toBeInTheDocument();
  });

  it("los totales del cliente van en el título; sin facturas lo dice", () => {
    const seccion = pintar();
    expect(within(seccion).getByText("por cobrar S/ 288.00 · vencido S/ 99.00")).toBeInTheDocument();
  });

  it("sin facturas, lo dice", () => {
    mockHooks.facturas = ok(facturasCliente([], { totals: totales({ receivable: 0, receivableCount: 0, overdue: 0, overdueCount: 0 }) }));
    const seccion = pintar();
    expect(within(seccion).getByText("Sin facturas.")).toBeInTheDocument();
  });

  it("pagina de a 10", () => {
    mockHooks.facturas = ok(facturasCliente(Array.from({ length: 12 }, (_, i) => factura({ id: uid(300 + i), number: `PW-0003${String(i).padStart(2, "0")}` }))));
    const seccion = pintar();
    expect(within(seccion).getAllByRole("row")).toHaveLength(11);
    expect(within(seccion).getByText(/de 12 facturas/)).toBeInTheDocument();
  });

  it("si la lectura cae: franja con Reintentar; el resto de la ficha sigue", () => {
    const refetch = jest.fn();
    mockHooks.facturas = caido(errorHttp(500, {}), refetch);
    const seccion = pintar();
    expect(within(seccion).getByRole("alert")).toHaveTextContent("No se pudo leer las facturas.");
    fireEvent.click(within(seccion).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Avisos de cobro" })).toBeInTheDocument();
  });

  it("mientras carga, lo dice", () => {
    mockHooks.facturas = cargando();
    const seccion = pintar();
    expect(within(seccion).getByText("Cargando facturas…")).toBeInTheDocument();
  });
});

describe("T5-5b: Emitir en SUNAT", () => {
  const PAGADA_SIN_EMITIR = factura({ id: uid(401), number: "PW-000401", status: "PAID", state: "PAID", stateText: "Pagada", sunatStatus: "NOT_SENT" });
  const PAGADA_RECHAZADA = factura({
    id: uid(402),
    number: "PW-000402",
    status: "PAID",
    state: "PAID",
    stateText: "Pagada",
    sunatStatus: "REJECTED",
    sunatRetryable: true,
    sunatError: "SUNAT_UNAVAILABLE: ms-sunat no respondió.",
  });
  const PAGADA_ENVIADA = factura({
    id: uid(403),
    number: "PW-000403",
    status: "PAID",
    state: "PAID",
    stateText: "Pagada",
    sunatStatus: "SENT",
    sunatSeries: "F002",
    sunatNumber: "00000017",
    sunatDocumentId: uid(803),
  });
  const PAGADA_SIN_DATOS = factura({
    id: uid(404),
    number: "PW-000404",
    status: "PAID",
    state: "PAID",
    stateText: "Pagada",
    sunatStatus: "MISSING_DATA",
    sunatError: "FALTA_DIRECCION: La empresa tiene RUC pero no dirección fiscal (billing_address).",
  });
  const PAGADA_ACEPTADA = factura({
    id: uid(405),
    number: "PW-000405",
    status: "PAID",
    state: "PAID",
    stateText: "Pagada",
    sunatStatus: "ACCEPTED",
    sunatSeries: "B002",
    sunatNumber: "00000003",
  });
  const TODAS = [PENDIENTE, PAGADA_SIN_EMITIR, PAGADA_RECHAZADA, PAGADA_ENVIADA, PAGADA_SIN_DATOS, PAGADA_ACEPTADA];
  const conModo = (sunatMode?: string) => {
    mockHooks.facturas = ok(facturasCliente(TODAS, sunatMode === undefined ? {} : { sunatMode }));
  };
  const botonEmitir = (seccion: HTMLElement, numero: string) =>
    within(filaDe(seccion, numero)).queryByRole("button", { name: `Emitir ${numero} en SUNAT` });

  it("los estados SUNAT nuevos con su texto y su motivo", () => {
    conModo("on");
    const seccion = pintar();
    expect(filaDe(seccion, "PW-000402")).toHaveTextContent("rechazada");
    expect(filaDe(seccion, "PW-000402")).toHaveTextContent("ms-sunat no respondió · se reintenta sola");
    expect(filaDe(seccion, "PW-000403")).toHaveTextContent("enviada, espera a SUNAT · F002-00000017");
    expect(filaDe(seccion, "PW-000404")).toHaveTextContent("faltan datos");
    expect(filaDe(seccion, "PW-000404")).toHaveTextContent("falta la dirección fiscal");
    expect(filaDe(seccion, "PW-000405")).toHaveTextContent("aceptada · B002-00000003");
  });

  it("sin el modo en la lectura (backend sin T5-5b) o en off: no se ofrece y no se dice nada del modo", () => {
    for (const modo of [undefined, "off"]) {
      conModo(modo);
      const { unmount } = render(
        <QueryClientProvider client={new QueryClient()}>
          <TooltipProvider>
            <FacturacionFicha userId={uid(60)} pagable={CLIENTE} />
          </TooltipProvider>
        </QueryClientProvider>,
      );
      const seccion = screen.getByRole("region", { name: "Facturación" });
      expect(within(seccion).queryByRole("button", { name: /en SUNAT/ })).not.toBeInTheDocument();
      expect(within(seccion).queryByText(/Emisión SUNAT/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("en on: en las pagadas no aceptadas (también la rechazada y la enviada); nunca en pendientes ni aceptadas", () => {
    conModo("on");
    const seccion = pintar();
    expect(within(seccion).getByText("Emisión SUNAT prendida.")).toBeInTheDocument();
    for (const numero of ["PW-000401", "PW-000402", "PW-000403", "PW-000404"]) {
      expect(botonEmitir(seccion, numero)).toHaveTextContent("Emitir en SUNAT");
    }
    expect(botonEmitir(seccion, "PW-000101")).not.toBeInTheDocument();
    expect(botonEmitir(seccion, "PW-000405")).not.toBeInTheDocument();
  });

  it("en dry-run: lo dice, el botón avisa que es prueba y lo que ya fue a ms-sunat no se toca", () => {
    conModo("dry-run");
    const seccion = pintar();
    expect(within(seccion).getByText(/Emisión SUNAT en prueba \(dry-run\)/)).toBeInTheDocument();
    expect(botonEmitir(seccion, "PW-000401")).toHaveTextContent("Emitir en SUNAT (prueba)");
    expect(botonEmitir(seccion, "PW-000404")).toBeInTheDocument();
    expect(botonEmitir(seccion, "PW-000402")).not.toBeInTheDocument();
    expect(botonEmitir(seccion, "PW-000403")).not.toBeInTheDocument();
  });

  it("emite con requestId, avisa cómo quedó y cierra", async () => {
    conModo("on");
    mockEmitir.mockResolvedValue({ ...PAGADA_SIN_EMITIR, sunatStatus: "ACCEPTED", sunatSeries: "F002", sunatNumber: "00000020" });
    const seccion = pintar();
    fireEvent.click(botonEmitir(seccion, "PW-000401") as HTMLElement);
    const dialogo = screen.getByRole("dialog");
    expect(dialogo).toHaveTextContent("Emitir PW-000401 en SUNAT");
    expect(dialogo).toHaveTextContent("Se emite el comprobante electrónico en SUNAT con la fecha de hoy");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Emitir en SUNAT" }));
    await waitFor(() => expect(mockEmitir).toHaveBeenCalledTimes(1));
    expect(mockEmitir).toHaveBeenCalledWith(uid(401), { requestId: expect.stringMatching(/^00000000-0000-4000-9000-/) });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Factura PW-000401: aceptada · F002-00000020");
  });

  it("una rechazada: el diálogo dice que sale con el número siguiente; una enviada, que se vuelve a consultar", () => {
    conModo("on");
    const seccion = pintar();
    fireEvent.click(botonEmitir(seccion, "PW-000402") as HTMLElement);
    expect(screen.getByRole("dialog")).toHaveTextContent("se emite un comprobante nuevo, con el número siguiente");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(botonEmitir(seccion, "PW-000403") as HTMLElement);
    expect(screen.getByRole("dialog")).toHaveTextContent("se vuelve a consultar en SUNAT");
  });

  it("en dry-run el diálogo dice que no se manda nada y confirma «Armar la prueba»", async () => {
    conModo("dry-run");
    mockEmitir.mockResolvedValue({ ...PAGADA_SIN_EMITIR, sunatStatus: "DRY_RUN" });
    const seccion = pintar();
    fireEvent.click(botonEmitir(seccion, "PW-000401") as HTMLElement);
    const dialogo = screen.getByRole("dialog");
    expect(dialogo).toHaveTextContent("No se manda nada a SUNAT");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Armar la prueba" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Factura PW-000401: comprobante de prueba armado (no se mandó a SUNAT)"));
  });

  it("un 409 se ve con el texto del backend y se reintenta con el mismo requestId", async () => {
    conModo("on");
    mockEmitir.mockRejectedValueOnce(errorHttp(409, { code: "INVOICE_BUSY", message: "La factura se está emitiendo en este momento. Probá en unos segundos." }));
    mockEmitir.mockRejectedValueOnce(errorHttp(409, { code: "SUNAT_MODE_OFF", message: "La emisión SUNAT está apagada (SAAS_INVOICE_SUNAT_MODE=off)." }));
    const seccion = pintar();
    fireEvent.click(botonEmitir(seccion, "PW-000401") as HTMLElement);
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Emitir en SUNAT" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("La factura se está emitiendo en este momento. Probá en unos segundos.");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Emitir en SUNAT" }));
    expect(await within(dialogo).findByText("La emisión SUNAT está apagada (SAAS_INVOICE_SUNAT_MODE=off).")).toBeInTheDocument();
    expect(mockEmitir.mock.calls[0][1].requestId).toBe(mockEmitir.mock.calls[1][1].requestId);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un 200 que no emitió (faltan datos): se ve como error con el motivo y queda solo «Cerrar»", async () => {
    conModo("on");
    mockEmitir.mockResolvedValue({ ...PAGADA_SIN_EMITIR, sunatStatus: "MISSING_DATA", sunatError: "SIN_EMPRESA: El dueño no tiene una empresa a la que emitir." });
    const seccion = pintar();
    fireEvent.click(botonEmitir(seccion, "PW-000401") as HTMLElement);
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Emitir en SUNAT" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent(
      "No se emitió: faltan datos (el dueño no tiene empresa). Corregí los datos del cliente y volvé a emitirla.",
    );
    expect(within(dialogo).queryByRole("button", { name: "Emitir en SUNAT" })).not.toBeInTheDocument();
    expect(within(dialogo).getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("Anular: una pendiente en prueba o con faltan datos se anula; una rechazada (pudo llegar a SUNAT), no", () => {
    mockHooks.facturas = ok(
      facturasCliente([
        factura({ id: uid(501), number: "PW-000501", sunatStatus: "DRY_RUN" }),
        factura({ id: uid(502), number: "PW-000502", sunatStatus: "MISSING_DATA" }),
        factura({ id: uid(503), number: "PW-000503", sunatStatus: "REJECTED" }),
      ]),
    );
    const seccion = pintar();
    expect(within(filaDe(seccion, "PW-000501")).getByRole("button", { name: "Anular PW-000501" })).toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000502")).getByRole("button", { name: "Anular PW-000502" })).toBeInTheDocument();
    expect(within(filaDe(seccion, "PW-000503")).queryByRole("button", { name: /Anular/ })).not.toBeInTheDocument();
  });
});

describe("Avisos de cobro", () => {
  const seccionAvisos = () => screen.getByRole("region", { name: "Avisos de cobro" });

  it("los avisos del ciclo: tipo, fin, monto, cómo sale, factura, estado y acciones; el modo en el título", () => {
    mockHooks.avisos = ok({
      today: "2026-12-10",
      mode: "OFF",
      data: [
        aviso({ id: uid(101) }),
        aviso({
          id: uid(102),
          kind: "MANUAL_D_MINUS_7",
          kindText: "7 días antes",
          status: "MARKED",
          statusText: "Avisado a mano",
          dueOn: "2026-12-06",
          marked: { at: "2026-12-06T15:00:00Z", byUserId: uid(900), channel: "WHATSAPP", note: "Dijo que paga el viernes" },
        }),
      ],
    });
    pintar();
    const avisos = seccionAvisos();
    expect(within(avisos).getByText("correos apagados")).toBeInTheDocument();
    const [primero, segundo] = within(avisos).getAllByRole("listitem");
    expect(primero).toHaveTextContent("3 días antes · vence en 3 días · S/ 99.00");
    expect(primero).toHaveTextContent("Del 10-12-2026 · Solo a mano · PW-000123");
    expect(within(primero).getByText("Pendiente")).toHaveClass("bg-pc-warn-soft");
    expect(within(primero).getByRole("link", { name: "Abrir WhatsApp con Tienda Uno" })).toBeInTheDocument();
    expect(within(primero).getByRole("button", { name: "Marcar avisado a Tienda Uno" })).toBeInTheDocument();
    expect(within(segundo).getByText("Avisado a mano")).toHaveClass("bg-pc-info-soft");
    expect(segundo).toHaveTextContent("WhatsApp · el 06-12 · Dijo que paga el viernes");
    expect(within(segundo).queryByRole("button", { name: /Marcar avisado/ })).not.toBeInTheDocument();
  });

  it("marcar avisado desde la ficha", async () => {
    mockHooks.avisos = ok({ today: "2026-12-10", mode: "OFF", data: [aviso({ id: uid(101) })] });
    mockMarcar.mockResolvedValue(aviso({ status: "MARKED" }));
    pintar();
    fireEvent.click(within(seccionAvisos()).getByRole("button", { name: "Marcar avisado a Tienda Uno" }));
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("radio", { name: "Llamada" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Marcar avisado" }));
    await waitFor(() => expect(mockMarcar).toHaveBeenCalledWith(uid(101), { requestId: expect.any(String), channel: "PHONE", note: null }));
  });

  it("sin avisos en el ciclo, lo dice", () => {
    pintar();
    expect(within(seccionAvisos()).getByText("Sin avisos en este ciclo.")).toBeInTheDocument();
  });

  it("si la lectura de avisos cae: franja con Reintentar", () => {
    const refetch = jest.fn();
    mockHooks.avisos = caido(errorHttp(503, {}), refetch);
    pintar();
    expect(within(seccionAvisos()).getByRole("alert")).toHaveTextContent("No se pudo leer los avisos de cobro.");
    fireEvent.click(within(seccionAvisos()).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    // Facturación sigue.
    expect(screen.getByRole("region", { name: "Facturación" })).toHaveTextContent("PW-000101");
  });
});
