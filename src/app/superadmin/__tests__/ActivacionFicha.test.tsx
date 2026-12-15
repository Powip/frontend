/**
 * Tests: bloque «Activación» de la ficha (FEAT-37 T5-3). Pinta los pasos que deduce ms-subscription y ofrece Tomar,
 * Reasignar, Marcar capacitación, «No necesita integración», Reenviar link, Activar (deshabilitado con el motivo; un 409
 * dice qué falta) y Descartar. Cada acción lleva su requestId. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { FilaActivacion, PlatformAdmin } from "@/lib/superadmin/types";
import { activar, cambiarActivacion, descartar } from "@/services/superadminActivacion";
import { invitar } from "@/services/superadminAlta";
import { ActivacionFicha } from "../_components/ActivacionFicha";
import { detalleActivacion, filaActivacion, paso, uid } from "./fixtures/activacion";

jest.mock("@/services/superadminActivacion", () => ({ cambiarActivacion: jest.fn(), activar: jest.fn(), descartar: jest.fn() }));
jest.mock("@/services/superadminAlta", () => ({ invitar: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const YO = uid(900);
const OTRA = uid(901);
const SIN_NOMBRE = uid(902);
const ADMINS: PlatformAdmin[] = [
  { id: YO, name: "Octa Prueba" },
  { id: OTRA, name: "Zoe Torres" },
  { id: SIN_NOMBRE, name: null },
];

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const caido = (error: unknown, refetch = jest.fn()) => ({ data: undefined, isPending: false, isError: true, isFetching: false, error, refetch });

const mockHooks: Record<string, unknown> = {};
const mockDetalle = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useActivacionDe: (userId: string | null) => {
    mockDetalle(userId);
    return mockHooks.detalle;
  },
  useHabilitado: () => ({ auth: { user: { id: YO } }, habilitado: true }),
  usePlatformAdmins: () => mockHooks.admins,
}));

const NOW = new Date("2026-12-10T15:00:00Z");
const mockCambiar = cambiarActivacion as jest.Mock;
const mockActivar = activar as jest.Mock;
const mockDescartar = descartar as jest.Mock;
const mockInvitar = invitar as jest.Mock;

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

const conFila = (over: Partial<FilaActivacion> = {}) => {
  mockHooks.detalle = ok(detalleActivacion(filaActivacion(over)));
};

beforeEach(() => {
  [mockCambiar, mockActivar, mockDescartar, mockInvitar, mockDetalle, toast.success as jest.Mock].forEach((m) => m.mockReset());
  mockHooks.admins = ok(ADMINS);
  conFila();
  mockCambiar.mockImplementation(async (userId: string) => detalleActivacion(filaActivacion({ userId })));
  mockActivar.mockImplementation(async () => detalleActivacion(filaActivacion({ state: "ACTIVE" })));
  mockDescartar.mockImplementation(async () => detalleActivacion(filaActivacion({ state: "DISCARDED" })));
  mockInvitar.mockResolvedValue({ sentTo: "ana@ejemplo.test", expiresAt: null });
});

function pintar() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ActivacionFicha userId={uid(1)} nombreEmpresa="Tienda Uno" now={NOW} />
    </QueryClientProvider>,
  );
  return screen.getByRole("region", { name: "Activación" });
}

const pulsar = (nombre: string | RegExp, dentro: HTMLElement = document.body) =>
  act(async () => {
    fireEvent.click(within(dentro).getByRole("button", { name: nombre }));
  });
const dialogo = () => screen.getByRole("dialog");

describe("lo que se ve", () => {
  it("pide la activación del dueño y pinta estado, días, pasos, alertas y responsable", () => {
    const bloque = pintar();
    expect(mockDetalle).toHaveBeenCalledWith(uid(1));
    expect(within(bloque).getByText("Capacitación", { selector: "span.rounded-full" })).toBeInTheDocument();
    expect(within(bloque).getByText("9 días · entró el 01-12-2026")).toBeInTheDocument();
    const pasos = within(within(bloque).getByRole("list", { name: "Pasos de la activación" })).getAllByRole("listitem");
    expect(pasos.map((p) => p.textContent)).toEqual([
      "✓Pago: pagó el 01-12",
      "✓Cuenta: entró el 02-12",
      "✓Integración: Shopify",
      "○Capacitación: sin capacitación",
    ]);
    expect(within(bloque).getByRole("img", { name: "Pago: Hecho" })).toBeInTheDocument();
    expect(within(bloque).getByRole("img", { name: "Capacitación: Falta" })).toBeInTheDocument();
    expect(within(bloque).getByRole("list", { name: "Alertas de la activación" })).toHaveTextContent("sin capacitación a los 9 días del pago");
    expect(within(bloque).getByText("nadie")).toBeInTheDocument();
  });

  it("los textos intermedios llegan tal cual: cortesía, link vencido y sin datos", () => {
    conFila({
      state: "ACCOUNT",
      steps: {
        payment: paso("DONE", "COURTESY", "cortesía hasta 15-12", "2026-12-15"),
        account: paso("PENDING", "LINK_EXPIRED", "link vencido el 05-12", "2026-12-05"),
        integration: paso("NO_DATA", "NO_DATA", "sin datos de integraciones"),
        training: paso("PENDING", "PENDING", "sin capacitación"),
      },
      missing: ["ACCOUNT", "INTEGRATION", "TRAINING"],
    });
    const bloque = pintar();
    expect(within(bloque).getByText("cortesía hasta 15-12")).toBeInTheDocument();
    expect(within(bloque).getByText("link vencido el 05-12")).toBeInTheDocument();
    expect(within(bloque).getByRole("img", { name: "Integración: Sin datos" })).toBeInTheDocument();
  });

  it("una fuente caída se avisa con Reintentar", () => {
    const refetch = jest.fn();
    mockHooks.detalle = { ...ok(detalleActivacion(filaActivacion(), { sources: { integrations: "ERROR", sunat: "ERROR" } })), refetch };
    const bloque = pintar();
    expect(within(bloque).getByRole("alert")).toHaveTextContent(
      "No se pudo leer integraciones, comprobantes de SUNAT: esos pasos dicen «sin datos».",
    );
    fireEvent.click(within(bloque).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("con el responsable, quién y desde cuándo; lo guardado a mano dice quién lo hizo", () => {
    conFila({
      responsible: { userId: OTRA, name: "Zoe Torres", since: "2026-12-04T15:00:00Z" },
      training: { date: "2026-12-08", byName: "Zoe Torres", note: "por Meet", recordedAt: "2026-12-08T16:00:00Z" },
      integrationWaiver: { at: "2026-12-05T15:00:00Z", byName: "Zoe Torres", reason: "vende solo por WhatsApp" },
    });
    const bloque = pintar();
    expect(within(bloque).getByText("Zoe Torres")).toBeInTheDocument();
    expect(within(bloque).getByText(/desde el 04-12-2026/)).toBeInTheDocument();
    expect(within(bloque).getByText("Capacitación del 08-12-2026 · Zoe Torres · por Meet")).toBeInTheDocument();
    expect(within(bloque).getByText("No necesita integración: vende solo por WhatsApp · Zoe Torres")).toBeInTheDocument();
  });

  it("mientras carga lo dice; un 404 NOT_FOUND dice que no está; otra falla deja reintentar", () => {
    mockHooks.detalle = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ActivacionFicha userId={uid(1)} />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    unmount();

    mockHooks.detalle = caido(errorHttp(404, { status: 404, code: "NOT_FOUND", error: "No existe" }));
    const bloque = pintar();
    expect(within(bloque).getByText("Este dueño no está en la Activación.")).toBeInTheDocument();
  });

  it("una falla que no es NOT_FOUND muestra la franja con Reintentar", () => {
    const refetch = jest.fn();
    mockHooks.detalle = caido(errorHttp(503, {}), refetch);
    const bloque = pintar();
    expect(within(bloque).getByRole("alert")).toHaveTextContent("No se pudo leer la activación.");
    fireEvent.click(within(bloque).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it.each([
    ["ACTIVE", { activated: { at: "2026-12-09T15:00:00Z", byName: "Zoe Torres", reason: null } }, "Activada el 09-12-2026 por Zoe Torres"],
    ["DISCARDED", { discarded: { at: "2026-12-09T15:00:00Z", byName: "Zoe Torres", reason: "no contesta" } }, "Descartada el 09-12-2026 por Zoe Torres: no contesta"],
    ["LEGACY", {}, "Ya pagaba y tenía empresa antes del 01-12-2026: no entra a la cola de Activación."],
  ] as const)("una activación cerrada (%s) no ofrece acciones y dice por qué", (state, over, texto) => {
    conFila({ state, alerts: [], ...over });
    const bloque = pintar();
    expect(within(bloque).getByText(texto)).toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "Activar" })).not.toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "Descartar" })).not.toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "Tomar" })).not.toBeInTheDocument();
  });
});

describe("Activar", () => {
  it("con pasos sin hacer está deshabilitado y dice el motivo", () => {
    conFila({ missing: ["INTEGRATION", "TRAINING"] });
    const bloque = pintar();
    expect(within(bloque).getByRole("button", { name: "Activar" })).toBeDisabled();
    expect(within(bloque).getByText("Para activar falta: Integración y Capacitación.")).toBeInTheDocument();
  });

  it("lista para activar: confirma, avisa que no cambia el acceso y manda su requestId", async () => {
    conFila({ state: "READY", missing: [], alerts: [] });
    const bloque = pintar();
    expect(within(bloque).getByText(/Lista para activar\. Activar no cambia el acceso/)).toBeInTheDocument();
    await pulsar("Activar", bloque);
    expect(within(dialogo()).getByText("No cambia el acceso: el acceso lo sigue decidiendo el pago.")).toBeInTheDocument();
    await pulsar("Activar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockActivar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String) });
    expect(toast.success).toHaveBeenCalledWith("Activación cerrada");
  });

  it("un 409 CHECKLIST_INCOMPLETE muestra los pasos que faltan y no cierra", async () => {
    conFila({ state: "READY", missing: [], alerts: [] });
    mockActivar.mockRejectedValueOnce(
      errorHttp(409, {
        status: 409,
        code: "CHECKLIST_INCOMPLETE",
        error: "Faltan pasos para activar: TRAINING.",
        details: { missing: ["TRAINING"], steps: {} },
      }),
    );
    const bloque = pintar();
    await pulsar("Activar", bloque);
    await pulsar("Activar", dialogo());
    expect(await within(dialogo()).findByRole("alert")).toHaveTextContent("No se activó: falta Capacitación.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("el reintento usa el mismo requestId; abrir de nuevo, uno nuevo", async () => {
    conFila({ state: "READY", missing: [], alerts: [] });
    mockActivar.mockRejectedValueOnce(new Error("Network Error"));
    const bloque = pintar();
    await pulsar("Activar", bloque);
    await pulsar("Activar", dialogo());
    await within(dialogo()).findByRole("alert");
    await pulsar("Activar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const [primera, segunda] = mockActivar.mock.calls;
    expect(segunda[1].requestId).toBe(primera[1].requestId);
    await pulsar("Activar", bloque);
    await pulsar("Activar", dialogo());
    await waitFor(() => expect(mockActivar).toHaveBeenCalledTimes(3));
    expect(mockActivar.mock.calls[2][1].requestId).not.toBe(primera[1].requestId);
  });
});

describe("responsable", () => {
  it("Tomar me pone como responsable con mi id", async () => {
    const bloque = pintar();
    await pulsar("Tomar", bloque);
    expect(within(dialogo()).getByText("Quedás como responsable de la activación de Tienda Uno.")).toBeInTheDocument();
    await pulsar("Tomar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockCambiar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), responsible: { userId: YO } });
  });

  it("si ya soy el responsable no se ofrece Tomar", () => {
    conFila({ responsible: { userId: YO, name: "Octa Prueba", since: null } });
    const bloque = pintar();
    expect(within(bloque).queryByRole("button", { name: "Tomar" })).not.toBeInTheDocument();
    expect(within(bloque).getByRole("button", { name: "Reasignar" })).toBeInTheDocument();
  });

  it("Reasignar manda el id y el nombre del superadmin elegido; una cuenta sin nombre no se elige", async () => {
    const bloque = pintar();
    await pulsar("Reasignar", bloque);
    const select = within(dialogo()).getByLabelText("Responsable");
    expect(within(select).getByRole("option", { name: /sin nombre/ })).toBeDisabled();
    expect(within(select).queryByRole("option", { name: "Sin responsable" })).not.toBeInTheDocument();
    expect(within(dialogo()).getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(select, { target: { value: OTRA } });
    await pulsar("Confirmar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockCambiar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), responsible: { userId: OTRA, name: "Zoe Torres" } });
  });

  it("con responsable se puede dejar sin responsable", async () => {
    conFila({ responsible: { userId: OTRA, name: "Zoe Torres", since: null } });
    const bloque = pintar();
    await pulsar("Reasignar", bloque);
    fireEvent.change(within(dialogo()).getByLabelText("Responsable"), { target: { value: "__ninguno__" } });
    await pulsar("Confirmar", dialogo());
    await waitFor(() => expect(mockCambiar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), responsible: { userId: null } }));
  });

  it("si la lista de superadmins no llega lo dice", async () => {
    mockHooks.admins = caido(errorHttp(503, {}));
    const bloque = pintar();
    await pulsar("Reasignar", bloque);
    expect(within(dialogo()).getByText("No se pudo leer la lista de superadmins. Cerrá y probá de nuevo.")).toBeInTheDocument();
  });
});

describe("capacitación e integración", () => {
  it("Marcar capacitación manda la fecha (hoy por defecto) y la nota", async () => {
    const bloque = pintar();
    await pulsar("Marcar capacitación", bloque);
    expect(within(dialogo()).getByLabelText("Fecha")).toHaveValue("2026-12-10");
    fireEvent.change(within(dialogo()).getByLabelText("Fecha"), { target: { value: "2026-12-08" } });
    fireEvent.change(within(dialogo()).getByLabelText("Nota (opcional)"), { target: { value: "  por Meet " } });
    await pulsar("Confirmar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockCambiar).toHaveBeenCalledWith(uid(1), {
      requestId: expect.any(String),
      training: { done: true, date: "2026-12-08", note: "por Meet" },
    });
  });

  it("una fecha futura o de hace más de 60 días no deja confirmar", async () => {
    const bloque = pintar();
    await pulsar("Marcar capacitación", bloque);
    fireEvent.change(within(dialogo()).getByLabelText("Fecha"), { target: { value: "2026-12-11" } });
    expect(within(dialogo()).getByRole("button", { name: "Confirmar" })).toBeDisabled();
    expect(within(dialogo()).getByText("La fecha no puede ser futura ni de hace más de 60 días.")).toBeInTheDocument();
    fireEvent.change(within(dialogo()).getByLabelText("Fecha"), { target: { value: "2026-10-10" } });
    expect(within(dialogo()).getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  it("un 422 TRAINING_DATE_OUT_OF_RANGE se muestra con su texto", async () => {
    mockCambiar.mockRejectedValueOnce(errorHttp(422, { status: 422, code: "TRAINING_DATE_OUT_OF_RANGE", error: "x" }));
    const bloque = pintar();
    await pulsar("Marcar capacitación", bloque);
    await pulsar("Confirmar", dialogo());
    expect(await within(dialogo()).findByRole("alert")).toHaveTextContent("La fecha de la capacitación no puede ser futura");
  });

  it("con la capacitación hecha se ofrece desmarcarla", async () => {
    conFila({ training: { date: "2026-12-08", byName: "Zoe Torres", note: null, recordedAt: null } });
    const bloque = pintar();
    expect(within(bloque).queryByRole("button", { name: "Marcar capacitación" })).not.toBeInTheDocument();
    await pulsar("Desmarcar capacitación", bloque);
    await pulsar("Desmarcar", dialogo());
    await waitFor(() => expect(mockCambiar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), training: { done: false } }));
  });

  it("«No necesita integración» pide el motivo; con la integración hecha no se ofrece", async () => {
    conFila({
      state: "INTEGRATION",
      steps: { ...filaActivacion().steps, integration: paso("PENDING", "NONE", "sin integraciones") },
      missing: ["INTEGRATION", "TRAINING"],
    });
    const bloque = pintar();
    await pulsar("No necesita integración", bloque);
    expect(within(dialogo()).getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(within(dialogo()).getByLabelText("Motivo"), { target: { value: "vende solo por WhatsApp" } });
    await pulsar("Confirmar", dialogo());
    await waitFor(() =>
      expect(mockCambiar).toHaveBeenCalledWith(uid(1), {
        requestId: expect.any(String),
        integrationWaiver: { waived: true, reason: "vende solo por WhatsApp" },
      }),
    );
  });

  it("con la integración conectada no hay «No necesita integración»; con la marca, se ofrece quitarla", async () => {
    const vista = pintar();
    expect(within(vista).queryByRole("button", { name: "No necesita integración" })).not.toBeInTheDocument();
  });

  it("con la marca puesta se puede quitar", async () => {
    conFila({
      steps: { ...filaActivacion().steps, integration: paso("DONE", "WAIVED", "no necesita: vende por WhatsApp") },
      integrationWaiver: { at: "2026-12-05T15:00:00Z", byName: "Zoe Torres", reason: "vende por WhatsApp" },
    });
    const bloque = pintar();
    await pulsar("Quitar «no necesita integración»", bloque);
    expect(within(dialogo()).getByText("Motivo de hoy: vende por WhatsApp")).toBeInTheDocument();
    await pulsar("Quitar", dialogo());
    await waitFor(() =>
      expect(mockCambiar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), integrationWaiver: { waived: false } }),
    );
  });
});

describe("Reenviar link y Descartar", () => {
  it("con el link vencido se ofrece reenviarlo (la acción de siempre de ms-auth)", async () => {
    conFila({
      state: "ACCOUNT",
      steps: { ...filaActivacion().steps, account: paso("PENDING", "LINK_EXPIRED", "link vencido el 05-12", "2026-12-05") },
      missing: ["ACCOUNT", "TRAINING"],
    });
    const bloque = pintar();
    await pulsar("Reenviar link", bloque);
    expect(within(dialogo()).getByText("Se manda a ana@ejemplo.test.")).toBeInTheDocument();
    await pulsar("Reenviar", dialogo());
    await waitFor(() => expect(mockInvitar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String) }));
  });

  it("si ya entró no se ofrece Reenviar link", () => {
    const bloque = pintar();
    expect(within(bloque).queryByRole("button", { name: "Reenviar link" })).not.toBeInTheDocument();
  });

  it("Descartar pide el motivo y lo manda", async () => {
    const bloque = pintar();
    await pulsar("Descartar", bloque);
    expect(within(dialogo()).getByText("No cambia el acceso. Si paga más adelante, vuelve sola a la cola.")).toBeInTheDocument();
    expect(within(dialogo()).getByRole("button", { name: "Descartar" })).toBeDisabled();
    fireEvent.change(within(dialogo()).getByLabelText("Motivo"), { target: { value: "no contesta" } });
    await pulsar("Descartar", dialogo());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockDescartar).toHaveBeenCalledWith(uid(1), { requestId: expect.any(String), reason: "no contesta" });
  });

  it("un 409 ALREADY_ACTIVE dice que ya está activada", async () => {
    mockDescartar.mockRejectedValueOnce(errorHttp(409, { status: 409, code: "ALREADY_ACTIVE", error: "x" }));
    const bloque = pintar();
    await pulsar("Descartar", bloque);
    fireEvent.change(within(dialogo()).getByLabelText("Motivo"), { target: { value: "no contesta" } });
    await pulsar("Descartar", dialogo());
    expect(await within(dialogo()).findByRole("alert")).toHaveTextContent("Ya está activada: no se puede descartar.");
  });

  it("un registrado sin pagar viejo también tiene acciones (tomarlo lo trae a la cola)", () => {
    conFila({ state: "OLD_UNPAID", alerts: [] });
    const bloque = pintar();
    expect(within(bloque).getByRole("button", { name: "Tomar" })).toBeInTheDocument();
    expect(within(bloque).getByRole("button", { name: "Descartar" })).toBeInTheDocument();
  });
});
