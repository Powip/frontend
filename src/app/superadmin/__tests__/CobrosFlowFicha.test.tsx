/**
 * Tests: «Cobros de Flow» y «No cobrar el próximo mes» (29-dic-2026). Pinta todas las suscripciones de Flow del dueño con
 * su próximo cobro, el botón de cada una, la pastilla «No se cobrará el dd-mm», «Deshacer» y el motivo cuando no se
 * puede. El diálogo muestra fecha y monto de la vista previa (de Flow), pide motivo, manda requestId y lee los 409 con el
 * texto del backend. Datos inventados; Flow y el backend, mockeados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { CobroFlow, VistaPreviaNoCobrar } from "@/lib/superadmin/types";
import { darDeBajaDuplicada, deshacerNoCobrar, noCobrarProximoMes, previsualizarNoCobrar } from "@/services/superadminActions";
import { CobrosFlowFicha, estadoNoCobrar, otrasQueCobran } from "../_components/CobrosFlowFicha";

jest.mock("@/services/superadminActions", () => ({
  noCobrarProximoMes: jest.fn(),
  deshacerNoCobrar: jest.fn(),
  previsualizarNoCobrar: jest.fn(),
  darDeBajaDuplicada: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const caido = (error: unknown) => ({ data: undefined, isPending: false, isError: true, isFetching: false, error, refetch: jest.fn() });
const mockHooks: Record<string, unknown> = {};
const mockPedido = jest.fn();
jest.mock("@/hooks/useSuperadminData", () => ({
  useCobrosFlow: (userId: string | null) => {
    mockPedido(userId);
    return mockHooks.cobros;
  },
}));

const mockMarcar = noCobrarProximoMes as jest.Mock;
const mockDeshacer = deshacerNoCobrar as jest.Mock;
const mockPrevia = previsualizarNoCobrar as jest.Mock;
const mockBaja = darDeBajaDuplicada as jest.Mock;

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

const cobro = (over: Partial<CobroFlow> = {}): CobroFlow => ({
  subscriptionId: "s1",
  flowSubscriptionId: "sus_demo00001",
  planName: "Basic",
  status: "ACTIVE",
  startDate: "2026-12-03",
  endDate: "2027-01-02",
  nextChargeDate: "2027-01-03",
  nextAmount: 99,
  autoRenewal: true,
  canceling: false,
  canSkip: true,
  blockedCode: null,
  blockedReason: null,
  skip: null,
  ...over,
});

const programado = (over: Partial<CobroFlow> = {}) =>
  cobro({
    canSkip: false,
    blockedCode: "CHARGE_ALREADY_SKIPPED",
    blockedReason: "Ya está marcado: no se cobrará el 03-01-2027.",
    skip: {
      id: "k1",
      status: "SCHEDULED",
      chargeDate: "2027-01-03",
      amount: 99,
      reason: "Lo pidió Joel",
      createdBy: "admin1",
      createdAt: "2026-12-29T17:00:00Z",
      newEndDate: null,
      note: null,
      canUndo: true,
    },
    ...over,
  });

const previa = (over: Partial<VistaPreviaNoCobrar> = {}): VistaPreviaNoCobrar => ({
  subscriptionId: "s1",
  flowSubscriptionId: "sus_demo00001",
  planName: "Basic",
  chargeDate: "2027-01-03",
  localChargeDate: "2027-01-03",
  dateMismatch: false,
  amount: 99,
  currency: "PEN",
  flowDiscount: false,
  ownCoupon: false,
  endDate: "2027-01-02",
  ...over,
});

beforeEach(() => {
  mockMarcar.mockReset();
  mockDeshacer.mockReset();
  mockPrevia.mockReset();
  mockBaja.mockReset();
  mockPedido.mockReset();
  (toast.success as jest.Mock).mockReset();
  mockPrevia.mockResolvedValue(previa());
});

const pintar = (lista: CobroFlow[]) => {
  mockHooks.cobros = ok({ userId: "u1", subscriptions: lista });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CobrosFlowFicha userId="u1" />
    </QueryClientProvider>,
  );
  return screen.getByRole("region", { name: "Cobros de Flow" });
};
const escribirMotivo = (texto = "Lo pidió Joel") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: texto } });

describe("CobrosFlowFicha", () => {
  it("muestra todas las suscripciones de Flow del dueño, cada una con su próximo cobro y su botón", () => {
    const bloque = pintar([
      cobro(),
      cobro({ subscriptionId: "s2", flowSubscriptionId: "sus_demo00002", nextChargeDate: "2027-01-27", endDate: "2027-01-26" }),
    ]);
    expect(mockPedido).toHaveBeenCalledWith("u1");
    const filas = within(bloque).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(within(filas[0]).getByText("sus_demo00001")).toBeInTheDocument();
    expect(within(filas[0]).getByText(/Próximo cobro: 03-01-2027 · S\/\s?99/)).toBeInTheDocument();
    expect(within(filas[1]).getByText(/Próximo cobro: 27-01-2027/)).toBeInTheDocument();
    expect(within(bloque).getAllByRole("button", { name: "No cobrar el próximo mes" })).toHaveLength(2);
  });

  it("sin suscripciones de Flow lo dice; si la lectura falla, cae sola", () => {
    pintar([]);
    expect(screen.getByText("No tiene suscripciones de Flow.")).toBeInTheDocument();
  });

  it("si la lectura falla muestra la franja de la fuente", () => {
    mockHooks.cobros = caido(errorHttp(500, {}));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CobrosFlowFicha userId="u1" />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("button", { name: "No cobrar el próximo mes" })).not.toBeInTheDocument();
  });

  it("con el mes marcado muestra «No se cobrará el dd-mm», el motivo y «Deshacer» en lugar del botón", () => {
    const bloque = pintar([programado()]);
    expect(within(bloque).getByText("No se cobrará el 03-01-2027")).toBeInTheDocument();
    expect(within(bloque).getByText("Motivo: Lo pidió Joel")).toBeInTheDocument();
    expect(within(bloque).getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "No cobrar el próximo mes" })).not.toBeInTheDocument();
  });

  it("cuando no se puede, dice por qué y no ofrece el botón", () => {
    const bloque = pintar([
      cobro({ canSkip: false, blockedCode: "SUBSCRIPTION_CANCELING", blockedReason: "Tiene la baja programada: Flow no le va a cobrar de nuevo." }),
    ]);
    expect(within(bloque).getByText("Tiene la baja programada: Flow no le va a cobrar de nuevo.")).toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "No cobrar el próximo mes" })).not.toBeInTheDocument();
  });

  it("el día del cobro, con el mes marcado, ya no ofrece deshacer", () => {
    const bloque = pintar([programado({ skip: { ...programado().skip!, canUndo: false } })]);
    expect(within(bloque).getByText("No se cobrará el 03-01-2027")).toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
    expect(within(bloque).getByText("Ya no se puede deshacer: Flow está por cobrar o cobrando.")).toBeInTheDocument();
  });

  it("estadoNoCobrar: aplicado, cobrado igual y sin confirmar se leen distinto; deshecho no pinta nada", () => {
    const base = programado().skip!;
    expect(estadoNoCobrar({ ...base, status: "APPLIED" })).toEqual({ tono: "ok", texto: "No se cobró el 03-01-2027" });
    expect(estadoNoCobrar({ ...base, status: "CHARGED" })).toEqual({ tono: "warn", texto: "Flow cobró igual el 03-01-2027" });
    expect(estadoNoCobrar({ ...base, status: "FAILED" })).toEqual({ tono: "warn", texto: "El 03-01-2027: revisar en Flow" });
    expect(estadoNoCobrar({ ...base, status: "UNDONE" })).toBeNull();
    expect(estadoNoCobrar(null)).toBeNull();
  });
});

describe("NoCobrarDialog", () => {
  const abrir = async () => {
    pintar([cobro()]);
    fireEvent.click(screen.getByRole("button", { name: "No cobrar el próximo mes" }));
    return screen.findByRole("dialog");
  };

  it("muestra la fecha y el monto que lee de Flow, qué pasa con el acceso y que no hay comprobante", async () => {
    const dialogo = await abrir();
    expect(mockPrevia).toHaveBeenCalledWith("s1", expect.anything());
    expect(await within(dialogo).findByText(/Flow no le cobra S\/\s?99\.00 el 03-01-2027/)).toBeInTheDocument();
    expect(within(dialogo).getByText("Sigue con acceso: el período avanza como si hubiera pagado")).toBeInTheDocument();
    expect(within(dialogo).getByText("No se emite comprobante, no va a SUNAT y no cuenta como ingreso")).toBeInTheDocument();
    expect(within(dialogo).getByText("El cobro del mes siguiente es normal")).toBeInTheDocument();
  });

  it("sin motivo no confirma; con motivo manda requestId y motivo y avisa la fecha", async () => {
    mockMarcar.mockResolvedValue(programado());
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    const boton = within(dialogo).getByRole("button", { name: "No cobrar" });
    expect(boton).toBeDisabled();
    escribirMotivo();
    fireEvent.click(boton);
    await waitFor(() => expect(mockMarcar).toHaveBeenCalledTimes(1));
    const [sub, body] = mockMarcar.mock.calls[0];
    expect(sub).toBe("s1");
    expect(body).toEqual({ requestId: expect.stringMatching(/^00000000-/), reason: "Lo pidió Joel" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Listo: no se cobrará el 03-01-2027"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("doble clic manda una sola vez", async () => {
    let soltar: (v: CobroFlow) => void = () => {};
    mockMarcar.mockReturnValue(new Promise<CobroFlow>((r) => (soltar = r)));
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    escribirMotivo();
    const boton = within(dialogo).getByRole("button", { name: "No cobrar" });
    fireEvent.click(boton);
    fireEvent.click(boton);
    soltar(programado());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(mockMarcar).toHaveBeenCalledTimes(1);
  });

  it("si ya está marcado (otro clic en otra pestaña) muestra el texto del backend", async () => {
    mockMarcar.mockRejectedValue(errorHttp(409, { code: "CHARGE_ALREADY_SKIPPED", error: "Ya está marcado: no se cobrará el 03-01-2027." }));
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "No cobrar" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Ya está marcado: no se cobrará el 03-01-2027.");
  });

  it("con la baja programada el 409 dice lo de esta acción, no el de la baja", async () => {
    mockMarcar.mockRejectedValue(
      errorHttp(409, { code: "SUBSCRIPTION_CANCELING", error: "Tiene la baja programada: Flow no le va a cobrar de nuevo." }),
    );
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "No cobrar" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Tiene la baja programada: Flow no le va a cobrar de nuevo.");
  });

  it("si Flow falló a mitad (FLOW_REVIEW_NEEDED) muestra el id para mirar en Flow y no ofrece confirmar de nuevo", async () => {
    mockMarcar.mockRejectedValue(
      errorHttp(409, {
        code: "FLOW_REVIEW_NEEDED",
        error: "Un intento anterior llamó a Flow y no terminó.",
        details: { subscriptionId: "s1", subscriptionFlowId: "sus_demo00001" },
      }),
    );
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "No cobrar" }));
    expect(await within(dialogo).findByText("Para mirar en Flow:")).toBeInTheDocument();
    expect(within(dialogo).getAllByText("sus_demo00001").length).toBeGreaterThan(0);
    expect(within(dialogo).queryByRole("button", { name: "No cobrar" })).not.toBeInTheDocument();
  });

  it("si Flow no confirmó el cupón muestra el texto del backend y no ofrece confirmar de nuevo", async () => {
    mockMarcar.mockRejectedValue(
      errorHttp(409, { code: "FLOW_SKIP_UNCONFIRMED", error: "Flow no confirmó el cupón. Cerrá este diálogo y revisá la suscripción en Flow." }),
    );
    const dialogo = await abrir();
    await within(dialogo).findByText(/Flow no le cobra/);
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "No cobrar" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Flow no confirmó el cupón. Cerrá este diálogo");
    expect(within(dialogo).queryByRole("button", { name: "No cobrar" })).not.toBeInTheDocument();
  });

  it("con otro descuento en Flow avisa y no deja confirmar", async () => {
    mockPrevia.mockResolvedValue(previa({ flowDiscount: true }));
    const dialogo = await abrir();
    expect(await within(dialogo).findByText(/Flow ya tiene otro descuento/)).toBeInTheDocument();
    escribirMotivo();
    expect(within(dialogo).getByRole("button", { name: "No cobrar" })).toBeDisabled();
  });

  it("si Flow dice otra fecha que la base, lo avisa y muestra la de Flow", async () => {
    mockPrevia.mockResolvedValue(previa({ chargeDate: "2027-01-04", dateMismatch: true }));
    const dialogo = await abrir();
    expect(await within(dialogo).findByText(/Flow no le cobra S\/\s?99\.00 el 04-01-2027/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/Flow dice que cobra el 04-01-2027; en Powip figura el 03-01-2027/)).toBeInTheDocument();
  });
});

describe("DeshacerNoCobrarDialog", () => {
  it("dice que Flow vuelve a cobrar, pide motivo y deshace", async () => {
    mockDeshacer.mockResolvedValue(cobro());
    pintar([programado()]);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/Flow vuelve a cobrar S\/\s?99\.00 el 03-01-2027\./)).toBeInTheDocument();
    const boton = within(dialogo).getByRole("button", { name: "Deshacer" });
    expect(boton).toBeDisabled();
    escribirMotivo("Se equivocó de cliente");
    fireEvent.click(boton);
    await waitFor(() => expect(mockDeshacer).toHaveBeenCalledWith("s1", { requestId: expect.any(String), reason: "Se equivocó de cliente" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Deshecho: Flow cobra normal"));
  });

  it("el día del cobro el backend lo rechaza con su texto", async () => {
    mockDeshacer.mockRejectedValue(errorHttp(409, { code: "SKIP_TOO_LATE", error: "Ya llegó el día del cobro (03-01-2027): no se puede deshacer." }));
    pintar([programado()]);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    const dialogo = await screen.findByRole("dialog");
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Deshacer" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Ya llegó el día del cobro (03-01-2027): no se puede deshacer.");
  });

  it("si Flow ya no tiene el cupón lo dice y no ofrece deshacer de nuevo", async () => {
    mockDeshacer.mockRejectedValue(
      errorHttp(409, { code: "SKIP_NOT_IN_FLOW", error: "Flow ya no tiene el cupón de este mes (se usó o lo quitaron)." }),
    );
    pintar([programado()]);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    const dialogo = await screen.findByRole("dialog");
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Deshacer" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("Flow ya no tiene el cupón de este mes");
    expect(within(dialogo).queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });
});

describe("Dar de baja solo esta (Flow duplicada)", () => {
  const segunda = (over: Partial<CobroFlow> = {}) =>
    cobro({ subscriptionId: "s2", flowSubscriptionId: "sus_demo00002", nextChargeDate: "2027-01-27", endDate: "2027-01-26", ...over });

  it("con una sola Flow que cobra no ofrece el botón", () => {
    const bloque = pintar([cobro()]);
    expect(within(bloque).queryByRole("button", { name: "Dar de baja solo esta" })).not.toBeInTheDocument();
  });

  it("con dos que cobran, cada fila tiene su botón; con la otra ya dada de baja o sin renovar, no", () => {
    const bloque = pintar([cobro(), segunda()]);
    expect(within(bloque).getAllByRole("button", { name: "Dar de baja solo esta" })).toHaveLength(2);
    expect(otrasQueCobran(cobro(), [cobro(), segunda({ canceling: true })])).toEqual([]);
    expect(otrasQueCobran(cobro(), [cobro(), segunda({ autoRenewal: false })])).toEqual([]);
    expect(otrasQueCobran(cobro(), [cobro(), segunda({ status: "CANCELED" })])).toEqual([]);
    expect(otrasQueCobran(cobro(), [cobro(), segunda({ flowSubscriptionId: "sus_demo00001" })])).toEqual([]);
    expect(otrasQueCobran(cobro({ canceling: true }), [cobro({ canceling: true }), segunda()])).toEqual([]);
  });

  it("la que ya tiene la baja programada lo muestra en la pastilla y no ofrece el botón", () => {
    const bloque = pintar([cobro(), segunda({ canceling: true, canSkip: false })]);
    const filas = within(bloque).getAllByRole("listitem");
    expect(within(filas[1]).getByText("Baja el 26-01-2027")).toBeInTheDocument();
    expect(within(bloque).queryByRole("button", { name: "Dar de baja solo esta" })).not.toBeInTheDocument();
  });

  it("el diálogo dice cuál se da de baja, cuál sigue cobrando y que no se deshace; manda requestId y motivo", async () => {
    mockBaja.mockResolvedValue({ subscription: {}, payment: null });
    const bloque = pintar([cobro(), segunda()]);
    const filas = within(bloque).getAllByRole("listitem");
    fireEvent.click(within(filas[1]).getByRole("button", { name: "Dar de baja solo esta" }));
    const dialogo = await screen.findByRole("dialog");
    expect(
      within(dialogo).getByText("Se da de baja: Basic · sus_demo00002. Flow no la vuelve a cobrar; lo ya pagado vale hasta el 26-01-2027"),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText("Sigue cobrando: Basic · sus_demo00001")).toBeInTheDocument();
    expect(within(dialogo).getByText("El acceso, el Courier y los RUC siguen con la que queda")).toBeInTheDocument();
    expect(within(dialogo).getByText("El cliente no queda como que se va")).toBeInTheDocument();
    expect(within(dialogo).getByText("No se puede deshacer: Flow no reactiva una suscripción cancelada.")).toBeInTheDocument();
    const boton = within(dialogo).getByRole("button", { name: "Dar de baja esta" });
    expect(boton).toBeDisabled();
    escribirMotivo("Suscripción duplicada");
    fireEvent.click(boton);
    await waitFor(() => expect(mockBaja).toHaveBeenCalledWith("s2", { requestId: expect.stringMatching(/^00000000-/), reason: "Suscripción duplicada" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Listo: sus_demo00002 no se vuelve a cobrar"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("si el backend dice que no hay otra Flow que cobre, muestra su texto", async () => {
    mockBaja.mockRejectedValue(
      errorHttp(409, { code: "NO_OTHER_FLOW", error: "No tiene otra suscripción de Flow que siga cobrando: esta no es un duplicado. Usá Dar de baja." }),
    );
    pintar([cobro(), segunda()]);
    fireEvent.click(screen.getAllByRole("button", { name: "Dar de baja solo esta" })[1]);
    const dialogo = await screen.findByRole("dialog");
    escribirMotivo();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Dar de baja esta" }));
    expect(await within(dialogo).findByRole("alert")).toHaveTextContent("esta no es un duplicado");
  });
});
