/**
 * Tests: «Dar de baja», «Deshacer baja» y «Cortar ahora» del superadmin (FEAT-37 E3). Datos inventados.
 * D5-6: si la baja rige hoy y los días pagados que se pierden vienen de la vista previa del backend (mockeada).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AdminClient, VistaPreviaBaja } from "@/lib/superadmin/types";
import { cortarAhora, deshacerBaja, previsualizarBaja, programarBaja } from "@/services/superadminActions";
import { toast } from "sonner";
import { BajaDialog, CortarAhoraDialog, DeshacerBajaDialog, type EmpresaDelCorte } from "../_components/acciones/BajaDialog";

jest.mock("@/services/superadminActions", () => ({
  programarBaja: jest.fn(),
  deshacerBaja: jest.fn(),
  cortarAhora: jest.fn(),
  previsualizarBaja: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockBaja = programarBaja as jest.Mock;
const mockDeshacer = deshacerBaja as jest.Mock;
const mockCortar = cortarAhora as jest.Mock;
const mockPrevia = previsualizarBaja as jest.Mock;

/** Lo que respondería el backend (valores fijos): vigente, termina el 24-12 y le quedan 14 días. */
const previa = (over: Partial<VistaPreviaBaja> = {}): VistaPreviaBaja => ({
  endDate: "2026-12-24",
  immediate: false,
  lostDays: 14,
  durationDays: 30,
  ...over,
});

const client = (over: Partial<AdminClient> = {}): AdminClient => ({
  userId: "u1",
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Basic",
  gateway: "FLOW",
  startDate: "2026-11-25",
  endDate: "2026-12-24",
  autoRenewal: true,
  mrr: 99,
  planMrr: 99,
  addOnsMrr: 0,
  nextChargeDate: "2026-12-25",
  nextAmount: 99,
  pendingPlan: null,
  scheduled: null,
  addOns: [],
  extraRucs: [],
  firstPaymentAt: null,
  lastPaymentAt: null,
  lastPaymentAmount: null,
  paymentsCount: 1,
  totalPaid: 99,
  lastFailedAt: null,
  checkoutAttempts: 0,
  subscriptionId: "s1",
  flowCharging: null,
  durationDays: 30,
  acquisitionChannel: null,
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

const manual = (over: Partial<AdminClient> = {}) => client({ gateway: "MANUAL", autoRenewal: false, ...over });
const conBaja = (over: Partial<AdminClient> = {}) =>
  manual({ cancelRequestedAt: "2026-12-05T10:00:00", cancelReason: "Cierra el negocio", canUndoCancel: true, ...over });

const RESPUESTA = { subscription: { id: "s1" }, payment: null };
const RESPUESTA_CANCELADA = { subscription: { id: "s1", status: "CANCELED" }, payment: null };

const DEMO: EmpresaDelCorte = { id: "c1", name: "Empresa Demo", exempt: false, suspended: false };

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockBaja.mockReset();
  mockDeshacer.mockReset();
  mockCortar.mockReset();
  mockPrevia.mockReset();
  mockPrevia.mockResolvedValue(previa());
});

const envolver = (hijo: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{hijo}</QueryClientProvider>;

const pintarBaja = (c: AdminClient = client(), onClose = jest.fn()) => {
  render(envolver(<BajaDialog client={c} onClose={onClose} />));
  return onClose;
};
const pintarDeshacer = (c: AdminClient = conBaja(), onClose = jest.fn()) => {
  render(envolver(<DeshacerBajaDialog client={c} onClose={onClose} />));
  return onClose;
};
const pintarCortar = (c: AdminClient = client(), empresas: EmpresaDelCorte[] = [DEMO], onClose = jest.fn()) => {
  render(envolver(<CortarAhoraDialog client={c} empresas={empresas} onClose={onClose} />));
  return onClose;
};

const confirmar = (nombre = "Confirmar") => screen.getByRole("button", { name: nombre });
const noHayBoton = (nombre: string) => expect(screen.queryByRole("button", { name: nombre })).not.toBeInTheDocument();
const escribirMotivo = (texto = "Lo pidió el cliente") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: texto } });
const escribirNombre = (texto: string) => fireEvent.change(screen.getByLabelText("Nombre de la empresa"), { target: { value: texto } });

describe("BajaDialog", () => {
  it("bajaMuestraHastaCuandoYLoQueCorta: una manual sin nada más dice solo hasta cuándo", async () => {
    pintarBaja(manual());
    expect(await screen.findByText('Sigue con acceso hasta el 24-12-2026. Desde el día siguiente queda como "Se fue"')).toBeInTheDocument();
    expect(screen.queryByText(/Flow no le cobra más/)).not.toBeInTheDocument();
    expect(screen.queryByText(/RUC extra/)).not.toBeInTheDocument();
  });

  it("bajaMuestraHastaCuandoYLoQueCorta: con Flow suma «Flow no le cobra más»", async () => {
    pintarBaja(client());
    expect(mockPrevia).toHaveBeenCalledWith("s1", expect.anything());
    expect(await screen.findByText('Sigue con acceso hasta el 24-12-2026. Desde el día siguiente queda como "Se fue"')).toBeInTheDocument();
    expect(screen.getByText("Flow no le cobra más")).toBeInTheDocument();
  });

  it("bajaMuestraHastaCuandoYLoQueCorta: una manual con una Flow programada también suma «Flow no le cobra más»", async () => {
    pintarBaja(manual({ scheduled: { plan: "Medium", startDate: "2026-12-25", amount: 199 } }));
    expect(await screen.findByText("Flow no le cobra más")).toBeInTheDocument();
  });

  it("bajaMuestraHastaCuandoYLoQueCorta: con RUC extra suma cuántos dejan de renovarse (solo los que renuevan)", async () => {
    pintarBaja(
      client({
        extraRucs: [
          { activeUntil: "2026-12-24", amount: 20, renewing: true },
          { activeUntil: "2026-12-30", amount: 20, renewing: true },
          { activeUntil: "2026-12-20", amount: 20, renewing: false },
        ],
      }),
    );
    expect(await screen.findByText("Sus 2 RUC extra dejan de renovarse")).toBeInTheDocument();
  });

  describe("una suscripción que ya venció (el backend corta en el acto)", () => {
    // Sin días pagados (lo dice la vista previa: `immediate`) no hay nada que respetar: la baja rige hoy.
    const YA_VENCIO = 'Ya venció el 08-12-2026: la baja corre hoy. Queda como "Se fue"';
    beforeEach(() => mockPrevia.mockResolvedValue(previa({ endDate: "2026-12-08", immediate: true, lostDays: 0 })));

    it("bajaVencidaDiceQueCorreHoy: en mora, sin días pagados, no promete acceso", async () => {
      pintarBaja(manual({ state: "OVERDUE", endDate: "2026-12-08" }));
      expect(await screen.findByText(YA_VENCIO)).toBeInTheDocument();
      expect(screen.getByText("Da de baja Basic: no quedan días pagados.")).toBeInTheDocument();
      expect(screen.queryByText(/Sigue con acceso hasta/)).not.toBeInTheDocument();
    });

    it("bajaVencidaDiceQueCorreHoy: suma las líneas de Flow y de RUC extra como siempre", async () => {
      pintarBaja(
        client({
          state: "OVERDUE",
          endDate: "2026-12-08",
          extraRucs: [
            { activeUntil: "2026-12-30", amount: 20, renewing: true },
            { activeUntil: "2026-12-30", amount: 20, renewing: true },
          ],
        }),
      );
      expect(await screen.findByText(YA_VENCIO)).toBeInTheDocument();
      expect(screen.getByText("Flow no le cobra más")).toBeInTheDocument();
      expect(screen.getByText("Sus 2 RUC extra dejan de renovarse")).toBeInTheDocument();
    });

    it("bajaVencidaDiceQueCorreHoy: el aviso de éxito dice lo mismo (lo decide la respuesta: quedó CANCELED)", async () => {
      (toast.success as jest.Mock).mockClear();
      mockBaja.mockResolvedValue(RESPUESTA_CANCELADA);
      const onClose = pintarBaja(manual({ state: "OVERDUE", endDate: "2026-12-08" }));
      escribirMotivo();
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(toast.success).toHaveBeenCalledWith('Baja aplicada hoy: ya venció el 08-12-2026 y queda como "Se fue"');
    });

    it("con días pagados (aunque el último sea hoy) el backend dice que no es inmediata: rige hasta ese día", async () => {
      mockPrevia.mockResolvedValue(previa({ endDate: "2026-12-10", immediate: false, lostDays: 0 }));
      pintarBaja(manual({ endDate: "2026-12-10" }));
      expect(await screen.findByText('Sigue con acceso hasta el 10-12-2026. Desde el día siguiente queda como "Se fue"')).toBeInTheDocument();
      expect(screen.queryByText(/Ya venció/)).not.toBeInTheDocument();
    });

    it("sin vista previa no promete acceso ni dice que corre hoy: nombra el último día pagado y deja confirmar", async () => {
      mockPrevia.mockRejectedValue(new Error("Network Error"));
      mockBaja.mockResolvedValue(RESPUESTA);
      const onClose = pintarBaja(manual({ endDate: "2026-12-08" }));
      expect(await screen.findByText(/No hay vista previa/)).toBeInTheDocument();
      expect(screen.getByText('Último día pagado: 08-12-2026. Después queda como "Se fue"')).toBeInTheDocument();
      expect(screen.queryByText(/Sigue con acceso hasta/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Ya venció/)).not.toBeInTheDocument();
      escribirMotivo();
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it("mientras calcula dice «Calculando…»", async () => {
      mockPrevia.mockReturnValue(new Promise(() => {}));
      pintarBaja(manual());
      expect(await screen.findByText("Calculando…")).toBeInTheDocument();
      expect(screen.queryByText(/Sigue con acceso hasta/)).not.toBeInTheDocument();
    });

    it("una suscripción vigente conserva su aviso de éxito de siempre", async () => {
      (toast.success as jest.Mock).mockClear();
      mockBaja.mockResolvedValue(RESPUESTA);
      const onClose = pintarBaja(manual());
      escribirMotivo();
      fireEvent.click(confirmar());
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(toast.success).toHaveBeenCalledWith("Baja programada: sigue con acceso hasta el 24-12-2026");
    });
  });

  it("con un solo RUC extra lo dice en singular", async () => {
    pintarBaja(client({ extraRucs: [{ activeUntil: "2026-12-24", amount: 20, renewing: true }] }));
    expect(await screen.findByText("Su RUC extra deja de renovarse")).toBeInTheDocument();
  });

  it("pide motivo y manda el requestId y el motivo", async () => {
    mockBaja.mockResolvedValue(RESPUESTA);
    const onClose = pintarBaja();
    expect(confirmar()).toBeDisabled();
    escribirMotivo("   ");
    expect(confirmar()).toBeDisabled();
    escribirMotivo("Cierra el negocio");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockBaja).toHaveBeenCalledTimes(1);
    expect(mockBaja).toHaveBeenCalledWith("s1", { requestId: expect.any(String), reason: "Cierra el negocio" });
  });

  it("un error de red reintenta con el mismo requestId y los mismos datos, y bloquea el motivo", async () => {
    mockBaja.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
    const onClose = pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockBaja).toHaveBeenCalledTimes(2);
    expect(mockBaja.mock.calls[1][1]).toEqual(mockBaja.mock.calls[0][1]);
  });

  it("FLOW_CHARGING es un rechazo limpio: dice qué esperar, no bloquea y deja volver a intentar con el mismo requestId", async () => {
    mockBaja
      .mockRejectedValueOnce(errorHttp(409, { code: "FLOW_CHARGING", error: "cobrando", details: { subscriptionId: "s9", nextChargeDate: "2099-01-10" } }))
      .mockResolvedValueOnce(RESPUESTA);
    const onClose = pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("no se da de baja desde acá hasta resolverla");
    expect(screen.getByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeEnabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockBaja.mock.calls[1][1].requestId).toBe(mockBaja.mock.calls[0][1].requestId);
  });

  it("NO_END_DATE dice que no tiene fecha de fin y no bloquea", async () => {
    mockBaja.mockRejectedValue(errorHttp(409, { code: "NO_END_DATE", error: "sin fecha" }));
    pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("no tiene fecha de fin");
    expect(screen.getByLabelText("Motivo")).toBeEnabled();
  });

  it("FLOW_REVIEW_NEEDED muestra los ids de Flow (suscripción, programadas y RUC extra) y ya no ofrece confirmar", async () => {
    mockBaja.mockRejectedValue(
      errorHttp(409, {
        code: "FLOW_REVIEW_NEEDED",
        error: "revisar",
        details: {
          subscriptionId: "s1",
          subscriptionFlowId: "sub_flow_77",
          scheduledFlowIds: ["sub_prog_5"],
          extraRucs: [{ id: "r1", flowSubscriptionId: "sub_ruc_9" }],
        },
      }),
    );
    pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
    for (const id of ["sub_flow_77", "sub_prog_5", "sub_ruc_9"]) expect(screen.getByText(id)).toBeInTheDocument();
    noHayBoton("Confirmar");
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeEnabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    expect(mockBaja).toHaveBeenCalledTimes(1);
  });

  it("después de PENDING_INVOICE no vuelve a ofrecer confirmar", async () => {
    mockBaja.mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
    pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow tiene un cobro pendiente");
    noHayBoton("Confirmar");
  });

  it("mientras guarda bloquea el motivo", async () => {
    let resolver: (v: unknown) => void = () => {};
    mockBaja.mockReturnValue(new Promise((r) => (resolver = r)));
    const onClose = pintarBaja();
    escribirMotivo();
    fireEvent.click(confirmar());
    await waitFor(() => expect(screen.getByLabelText("Motivo")).toBeDisabled());
    resolver(RESPUESTA);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("DeshacerBajaDialog", () => {
  it("manda el requestId y el motivo, y cierra si no hay nada que avisar", async () => {
    mockDeshacer.mockResolvedValue({ subscription: { id: "s1" }, rucsNotRestored: 0, scheduledFlowsNotRestored: [] });
    const onClose = pintarDeshacer();
    expect(confirmar()).toBeDisabled();
    escribirMotivo("Se arrepintió");
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockDeshacer).toHaveBeenCalledWith("s1", { requestId: expect.any(String), reason: "Se arrepintió" });
  });

  it("con RUC extra que no vuelven deja el aviso a la vista y no cierra solo", async () => {
    mockDeshacer.mockResolvedValue({ subscription: { id: "s1" }, rucsNotRestored: 2, scheduledFlowsNotRestored: [] });
    const onClose = pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByText("2 RUC extra no vuelven: el cliente los compra de nuevo")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    noHayBoton("Confirmar");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("con Flow programadas que no vuelven también lo avisa (singular y plural)", async () => {
    mockDeshacer.mockResolvedValueOnce({
      subscription: { id: "s1" },
      rucsNotRestored: 1,
      scheduledFlowsNotRestored: [{ subscriptionId: "p1", startDate: "2026-12-30" }],
    });
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByText("1 RUC extra no vuelve: el cliente lo compra de nuevo")).toBeInTheDocument();
    expect(screen.getByText("1 suscripción programada de Flow no vuelve")).toBeInTheDocument();
  });

  it("varias Flow programadas, en plural", async () => {
    mockDeshacer.mockResolvedValueOnce({
      subscription: { id: "s1" },
      rucsNotRestored: 0,
      scheduledFlowsNotRestored: [
        { subscriptionId: "p1", startDate: "2026-12-30" },
        { subscriptionId: "p2", startDate: "2026-12-31" },
      ],
    });
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByText("2 suscripciones programadas de Flow no vuelven")).toBeInTheDocument();
    expect(screen.queryByText(/RUC extra/)).not.toBeInTheDocument();
  });

  it("si la respuesta no trae los campos nuevos los toma como cero y cierra", async () => {
    mockDeshacer.mockResolvedValue({ subscription: { id: "s1" } });
    const onClose = pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("FLOW_CANNOT_UNDO muestra el texto fijo", async () => {
    mockDeshacer.mockRejectedValue(errorHttp(409, { code: "FLOW_CANNOT_UNDO", error: "no" }));
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo",
    );
  });

  it("FLOW_REVIEW_NEEDED muestra los ids, bloquea el motivo y ya no ofrece confirmar", async () => {
    mockDeshacer.mockRejectedValue(
      errorHttp(409, { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", subscriptionFlowId: "sub_flow_77" } }),
    );
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
    expect(screen.getByText("sub_flow_77")).toBeInTheDocument();
    noHayBoton("Confirmar");
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    expect(mockDeshacer).toHaveBeenCalledTimes(1);
  });

  it("después de PENDING_INVOICE no vuelve a ofrecer confirmar y bloquea el motivo", async () => {
    mockDeshacer.mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
    pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow tiene un cobro pendiente");
    noHayBoton("Confirmar");
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
  });

  it("un error de red reintenta con el mismo requestId", async () => {
    mockDeshacer.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce({ subscription: { id: "s1" }, rucsNotRestored: 0, scheduledFlowsNotRestored: [] });
    const onClose = pintarDeshacer();
    escribirMotivo();
    fireEvent.click(confirmar());
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    fireEvent.click(confirmar());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockDeshacer.mock.calls[1][1]).toEqual(mockDeshacer.mock.calls[0][1]);
  });
});

describe("CortarAhoraDialog", () => {
  it("cortarSeHabilitaConElNombre: igual que el backend, sin distinguir mayúsculas y con los espacios colapsados", () => {
    pintarCortar();
    escribirMotivo();
    const cortar = confirmar("Cortar ahora");
    expect(cortar).toBeDisabled();
    escribirNombre("Empresa");
    expect(cortar).toBeDisabled();
    escribirNombre("empresa demo");
    expect(cortar).toBeEnabled();
    escribirNombre("  EMPRESA    DEMO  ");
    expect(cortar).toBeEnabled();
    // El espacio duro (NBSP) cuenta como espacio, igual que en el backend.
    escribirNombre("Empresa Demo");
    expect(cortar).toBeEnabled();
    escribirNombre("Empresa Demo 2");
    expect(cortar).toBeDisabled();
  });

  it("cortarSeHabilitaConElNombre: sin motivo no se habilita aunque el nombre coincida", () => {
    pintarCortar();
    escribirNombre("Empresa Demo");
    expect(confirmar("Cortar ahora")).toBeDisabled();
    escribirMotivo();
    expect(confirmar("Cortar ahora")).toBeEnabled();
  });

  it("«Cortar ahora» va en estilo peligro", () => {
    pintarCortar();
    expect(confirmar("Cortar ahora").className).toContain("bg-red-600");
  });

  it("manda requestId, motivo, empresa y el nombre tal como se escribió", async () => {
    mockCortar.mockResolvedValue(RESPUESTA);
    const onClose = pintarCortar();
    escribirMotivo("Contracargo");
    escribirNombre("  empresa   demo ");
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCortar).toHaveBeenCalledWith("s1", {
      requestId: expect.any(String),
      reason: "Contracargo",
      companyId: "c1",
      confirmation: "  empresa   demo ",
    });
  });

  it("cortarMuestraLosDiasPerdidos: los días que da el backend (lostDays)", async () => {
    pintarCortar();
    expect(
      await screen.findByText("Pierde el acceso hoy. Pierde 14 días pagados. Flow no le cobra más. No hay devolución"),
    ).toBeInTheDocument();
    expect(mockPrevia).toHaveBeenCalledWith("s1", expect.anything());
  });

  it("«Flow no le cobra más» solo con Flow: una manual sin Flow no lo dice", async () => {
    pintarCortar(manual());
    expect(await screen.findByText("Pierde el acceso hoy. Pierde 14 días pagados. No hay devolución")).toBeInTheDocument();
    expect(screen.queryByText(/Flow no le cobra más/)).not.toBeInTheDocument();
  });

  it("«Flow no le cobra más» también con una Flow programada (el corte la cancela), igual que la baja", async () => {
    pintarCortar(manual({ scheduled: { plan: "Medium", startDate: "2026-12-25", amount: 199 } }));
    expect(
      await screen.findByText("Pierde el acceso hoy. Pierde 14 días pagados. Flow no le cobra más. No hay devolución"),
    ).toBeInTheDocument();
  });

  it("cortarMuestraLosDiasPerdidos: 0 y un día, en singular", async () => {
    mockPrevia.mockResolvedValue(previa({ lostDays: 0 }));
    const { unmount } = render(envolver(<CortarAhoraDialog client={client()} empresas={[DEMO]} onClose={jest.fn()} />));
    expect(await screen.findByText(/Pierde 0 días pagados/)).toBeInTheDocument();
    unmount();
    mockPrevia.mockResolvedValue(previa({ lostDays: 1 }));
    pintarCortar(client());
    expect(await screen.findByText(/Pierde 1 día pagado\./)).toBeInTheDocument();
  });

  it("D5-6: en un plan anual también dice el número (lo calcula el backend)", async () => {
    mockPrevia.mockResolvedValue(previa({ endDate: "2027-08-01", lostDays: 234, durationDays: 365 }));
    pintarCortar(manual({ durationDays: 365, endDate: "2027-08-01" }));
    expect(await screen.findByText("Pierde el acceso hoy. Pierde 234 días pagados. No hay devolución")).toBeInTheDocument();
  });

  it("sin vista previa no inventa el número y deja cortar igual", async () => {
    mockPrevia.mockRejectedValue(new Error("Network Error"));
    mockCortar.mockResolvedValue(RESPUESTA);
    const onClose = pintarCortar(manual());
    expect(await screen.findByText(/No hay vista previa/)).toBeInTheDocument();
    expect(screen.getByText("Pierde el acceso hoy. Pierde los días que ya pagó. No hay devolución")).toBeInTheDocument();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("con una sola empresa no pide elegir y dice cuál es", () => {
    pintarCortar();
    expect(screen.queryByLabelText("Empresa")).not.toBeInTheDocument();
    expect(screen.getByText(/Empresa Demo/, { selector: "strong" })).toBeInTheDocument();
  });

  it("con varias empresas pide elegir primero y compara con el nombre de la elegida", () => {
    const otra: EmpresaDelCorte = { id: "c2", name: "Otra Tienda", exempt: false, suspended: false };
    pintarCortar(client(), [DEMO, otra]);
    escribirMotivo();
    const select = screen.getByLabelText("Empresa");
    expect(select).toHaveValue("");
    // Sin elegir no hay nombre que escribir ni se habilita nada.
    expect(screen.getByLabelText("Nombre de la empresa")).toBeDisabled();
    expect(confirmar("Cortar ahora")).toBeDisabled();
    fireEvent.change(select, { target: { value: "c2" } });
    escribirNombre("Empresa Demo");
    expect(confirmar("Cortar ahora")).toBeDisabled();
    escribirNombre("otra tienda");
    expect(confirmar("Cortar ahora")).toBeEnabled();
  });

  it("cambiar de empresa vacía lo escrito (no se corta con el nombre de otra)", () => {
    const otra: EmpresaDelCorte = { id: "c2", name: "Otra Tienda", exempt: false, suspended: false };
    pintarCortar(client(), [DEMO, otra]);
    fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: "c1" } });
    escribirNombre("Empresa Demo");
    fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: "c2" } });
    expect(screen.getByLabelText("Nombre de la empresa")).toHaveValue("");
  });

  it("con varias empresas manda el id de la elegida", async () => {
    mockCortar.mockResolvedValue(RESPUESTA);
    const otra: EmpresaDelCorte = { id: "c2", name: "Otra Tienda", exempt: false, suspended: false };
    const onClose = pintarCortar(client(), [DEMO, otra]);
    fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: "c2" } });
    escribirNombre("Otra Tienda");
    escribirMotivo();
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCortar.mock.calls[0][1]).toMatchObject({ companyId: "c2", confirmation: "Otra Tienda" });
  });

  it("avisa si la empresa está exenta: la exención sigue dando acceso", () => {
    pintarCortar(client(), [{ ...DEMO, exempt: true }]);
    expect(
      screen.getByText("Esta empresa está exenta: aunque cortes, sigue entrando hasta que se quite la exención"),
    ).toBeInTheDocument();
  });

  it("una empresa exenta pero suspendida no lleva el aviso (la suspensión ya la deja sin acceso)", () => {
    pintarCortar(client(), [{ ...DEMO, exempt: true, suspended: true }]);
    expect(screen.queryByText(/está exenta/)).not.toBeInTheDocument();
  });

  it("con varias empresas el aviso de exención sigue a la elegida", () => {
    const exenta: EmpresaDelCorte = { id: "c2", name: "Otra Tienda", exempt: true, suspended: false };
    pintarCortar(client(), [DEMO, exenta]);
    expect(screen.queryByText(/está exenta/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: "c2" } });
    expect(screen.getByText(/está exenta/)).toBeInTheDocument();
  });

  it("un error de red reintenta con el mismo requestId y los mismos datos, y bloquea nombre y motivo", async () => {
    mockCortar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(RESPUESTA);
    const onClose = pintarCortar();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Nombre de la empresa")).toBeDisabled();
    expect(screen.getByLabelText("Motivo")).toBeDisabled();
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockCortar.mock.calls[1][1]).toEqual(mockCortar.mock.calls[0][1]);
  });

  it("CONFIRMATION_MISMATCH y COMPANY_UNAVAILABLE no bloquean: se corrige o se reintenta", async () => {
    mockCortar
      .mockRejectedValueOnce(errorHttp(422, { code: "CONFIRMATION_MISMATCH", error: "no" }))
      .mockRejectedValueOnce(errorHttp(503, { code: "COMPANY_UNAVAILABLE", error: "caída" }))
      .mockResolvedValueOnce(RESPUESTA);
    const onClose = pintarCortar();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    expect(await screen.findByRole("alert")).toHaveTextContent("El nombre que escribiste no coincide");
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se pudo consultar la empresa"));
    expect(screen.getByRole("alert")).not.toHaveTextContent("No sabemos si se guardó");
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("FLOW_CHARGING y NO_END_DATE son rechazos limpios que no bloquean", async () => {
    mockCortar
      .mockRejectedValueOnce(errorHttp(409, { code: "FLOW_CHARGING", error: "cobrando", details: { subscriptionId: "s9", nextChargeDate: "2099-01-10" } }))
      .mockRejectedValueOnce(errorHttp(409, { code: "NO_END_DATE", error: "sin fecha" }));
    pintarCortar();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    expect(await screen.findByRole("alert")).toHaveTextContent("no se da de baja desde acá hasta resolverla");
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no tiene fecha de fin"));
    expect(screen.getByLabelText("Nombre de la empresa")).toBeEnabled();
  });

  it("FLOW_REVIEW_NEEDED muestra los ids y ya no ofrece cortar", async () => {
    mockCortar.mockRejectedValue(
      errorHttp(409, { code: "FLOW_REVIEW_NEEDED", error: "revisar", details: { subscriptionId: "s1", subscriptionFlowId: "sub_flow_77", scheduledFlowIds: [], extraRucs: [] } }),
    );
    pintarCortar();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Flow pudo haber aplicado el cambio");
    expect(screen.getByText("sub_flow_77")).toBeInTheDocument();
    noHayBoton("Cortar ahora");
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeEnabled();
    expect(mockCortar).toHaveBeenCalledTimes(1);
  });

  it("lo escrito no se registra en la consola", async () => {
    const espiar = ["log", "info", "warn", "error", "debug"].map((m) => jest.spyOn(console, m as "log").mockImplementation(() => {}));
    mockCortar.mockResolvedValue(RESPUESTA);
    const onClose = pintarCortar();
    escribirMotivo();
    escribirNombre("Empresa Demo");
    fireEvent.click(confirmar("Cortar ahora"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    for (const e of espiar) {
      expect(JSON.stringify(e.mock.calls)).not.toContain("Empresa Demo");
      e.mockRestore();
    }
  });
});
