import type { DespatchAdvice, GreSettings } from "../../types/despatch-advice.types";
import {
  applyGreBulkCommon,
  emptyGreBulkCommon,
  greBulkAdviceStops,
  greBulkBlockReason,
  greBulkCommonProblems,
  greBulkResultFromAdvice,
  greBulkResultFromError,
  greBulkShouldStop,
  planGreBulkOrder,
  runGreBulkQueue,
} from "../gre-bulk";
import { emptyGreForm, greFormFromOrder } from "../gre-form";

const TODAY = "2026-12-02";

const SETTINGS: GreSettings = {
  sunatConnection: "OTHER",
  enabledForCompany: true,
  profiles: [
    {
      sunatProfileId: "p-1",
      ruc: "20111111111",
      razonSocial: "ACME",
      isDefault: true,
      isActive: true,
      configured: true,
      clientId: "cid",
      series: "T001",
      nextCorrelative: 1,
      updatedAt: null,
    },
  ],
};

const form = (customer: Record<string, unknown> = {}) => {
  const built = greFormFromOrder(
    {
      orderNumber: "ORD-1",
      customer: {
        fullName: "Ana",
        documentType: "DNI",
        documentNumber: "45678912",
        address: "Av. Larco 123",
        ...customer,
      },
      items: [{ productName: "Polo", quantity: 1 }],
    },
    { ubigeo: "150101", address: "Jr. Puno 890", sunatEstablishmentCode: "0001" },
    TODAY,
  ).form;
  built.destination.ubigeo = "150122";
  return built;
};

const common = () => ({
  ...emptyGreBulkCommon(TODAY),
  sunatProfileId: "p-1",
  grossWeightKg: "2",
  carrier: { ruc: "20100070970", name: "Transportes", mtcRegistrationNumber: "" },
});

const context = { today: TODAY, issuerRuc: "20111111111", blockReason: null };

const advice = (overrides: Partial<DespatchAdvice>): DespatchAdvice =>
  ({ number: "T001-00000001", status: "SENT", ...overrides }) as DespatchAdvice;

const prepared = (overrides: Partial<Parameters<typeof planGreBulkOrder>[0]> = {}) => ({
  orderId: "o-1",
  orderNumber: "ORD-1",
  status: "PREPARADO",
  form: form(),
  existing: [],
  ...overrides,
});

describe("planGreBulkOrder", () => {
  it("un pedido completo con datos comunes válidos queda listo", () => {
    expect(planGreBulkOrder(prepared(), common(), context)).toEqual({ kind: "ready" });
  });

  it("omite el pedido que ya tiene una guía viva, pero no uno con solo rechazadas", () => {
    expect(
      planGreBulkOrder(prepared({ existing: [advice({ status: "ACCEPTED" })] }), common(), context),
    ).toMatchObject({
      kind: "skip",
      code: "EXISTING",
      reason: "Ya tiene la guía T001-00000001 (aceptada).",
    });
    expect(
      planGreBulkOrder(prepared({ existing: [advice({ status: "REJECTED" })] }), common(), context),
    ).toEqual({ kind: "ready" });
  });

  it("una guía dada de baja en SUNAT SOL no cuenta: el pedido puede llevar otra", () => {
    const voided = advice({ status: "ACCEPTED_WITH_OBSERVATION", voidedInSolAt: "2026-12-29T15:00:00Z" });
    expect(planGreBulkOrder(prepared({ existing: [voided] }), common(), context)).toEqual({ kind: "ready" });
    expect(
      planGreBulkOrder(prepared({ existing: [voided, advice({ number: "T001-00000002", status: "ACCEPTED" })] }), common(), context),
    ).toMatchObject({ code: "EXISTING", reason: "Ya tiene la guía T001-00000002 (aceptada)." });
  });

  it("omite pedidos en estados sin guía, sin datos o que no se pudieron leer", () => {
    expect(planGreBulkOrder(prepared({ status: "PENDIENTE" }), common(), context)).toMatchObject({
      code: "STATUS",
    });
    expect(planGreBulkOrder(prepared({ form: null }), common(), context)).toMatchObject({
      code: "LOAD_ERROR",
    });
    const missing = planGreBulkOrder(
      prepared({ form: form({ documentNumber: "", address: "" }) }),
      common(),
      context,
    );
    expect(missing).toMatchObject({ kind: "skip", code: "MISSING_DATA" });
    expect(missing.kind === "skip" && missing.reason).toMatch(/^Faltan datos: /);
  });

  it("el bloqueo de la empresa va antes que los datos que faltan", () => {
    const blocked = planGreBulkOrder(prepared({ form: form({ address: "" }) }), common(), {
      ...context,
      blockReason: "No habilitada.",
    });
    expect(blocked).toEqual({ kind: "skip", code: "BLOCKED", reason: "No habilitada." });
  });

  it("un peso propio inválido en la fila deja ese pedido sin emitir", () => {
    expect(planGreBulkOrder(prepared(), common(), context, "-1")).toMatchObject({
      code: "MISSING_DATA",
      reason: "Faltan datos: Peso bruto.",
    });
  });
});

describe("datos comunes", () => {
  it("applyGreBulkCommon usa el peso de la fila si lo tiene", () => {
    expect(applyGreBulkCommon(form(), common(), "3.5").grossWeightKg).toBe("3.5");
    expect(applyGreBulkCommon(form(), common(), " ").grossWeightKg).toBe("2");
  });

  it("greBulkCommonProblems solo mira lo común (transporte, peso, RUC), no lo del pedido", () => {
    const problems = greBulkCommonProblems(
      { ...common(), grossWeightKg: "", carrier: { ruc: "", name: "", mtcRegistrationNumber: "" } },
      context,
      emptyGreForm(TODAY),
    );
    expect(Object.keys(problems).sort()).toEqual(
      expect.arrayContaining(["grossWeightKg", "carrier.ruc", "carrier.name"]),
    );
    expect(
      Object.keys(problems).some((path) => /^(recipient|origin|destination|items)/.test(path)),
    ).toBe(false);
  });
});

describe("greBulkBlockReason", () => {
  it("respeta el bloqueo de la empresa y el estado del RUC elegido", () => {
    expect(greBulkBlockReason(SETTINGS, "p-1")).toBeNull();
    expect(greBulkBlockReason({ ...SETTINGS, sunatConnection: "NOT_CONFIGURED" }, "p-1")).toMatch(
      /Powip todavía no envía/,
    );
    const brake = {
      series: "T001",
      correlative: 3,
      sunatCode: "1033",
      sunatDescription: null,
      blockedAt: "2026-12-01T00:00:00Z",
    };
    expect(
      greBulkBlockReason(
        { ...SETTINGS, profiles: [{ ...SETTINGS.profiles[0], seriesBrake: brake }] },
        "p-1",
      ),
    ).toMatch(/serie T001 está frenada/);
  });
});

describe("resultado por fila", () => {
  it("SENT y ACCEPTED son emitidas; PENDING no; REJECTED es error sin reintento", () => {
    expect(greBulkResultFromAdvice(advice({ status: "SENT" }))).toMatchObject({
      outcome: "issued",
      retryable: false,
    });
    expect(greBulkResultFromAdvice(advice({ status: "ACCEPTED" }))).toMatchObject({
      outcome: "issued",
    });
    expect(greBulkResultFromAdvice(advice({ status: "PENDING", lastError: null }))).toMatchObject({
      outcome: "pending",
      retryable: false,
    });
    expect(
      greBulkResultFromAdvice(
        advice({ status: "REJECTED", sunatCode: "2554", sunatDescription: "x" }),
      ),
    ).toMatchObject({
      outcome: "error",
      retryable: false,
    });
  });

  it("un error de red es reintentable; los errores de configuración detienen el lote", () => {
    expect(greBulkResultFromError(new Error("Network Error"))).toMatchObject({
      outcome: "error",
      retryable: true,
    });
    const conflict = (code: string, status = 409) => ({ response: { status, data: { code } } });
    expect(greBulkShouldStop(conflict("GRE_SERIE_FRENADA"))).toBe(true);
    expect(greBulkShouldStop(conflict("GRE_NO_HABILITADA", 403))).toBe(true);
    expect(greBulkShouldStop(conflict("DESPATCH_ADVICE_INVALID", 400))).toBe(false);
    expect(greBulkShouldStop(new Error("Network Error"))).toBe(false);
  });

  it("un rechazo 1033 detiene el lote", () => {
    expect(greBulkAdviceStops(advice({ status: "REJECTED", sunatCode: "1033" }))).toBe(true);
    expect(greBulkAdviceStops(advice({ status: "REJECTED", sunatCode: "2554" }))).toBe(false);
    expect(greBulkAdviceStops(advice({ status: "SENT", sunatCode: "1033" }))).toBe(false);
  });
});

describe("runGreBulkQueue", () => {
  it("no pasa del límite de concurrencia y respeta el orden de inicio", async () => {
    let active = 0;
    let peak = 0;
    const started: number[] = [];
    await runGreBulkQueue([1, 2, 3, 4, 5], 2, async (n) => {
      started.push(n);
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
    });
    expect(peak).toBe(2);
    expect(started).toEqual([1, 2, 3, 4, 5]);
  });

  it("al detenerse devuelve los que no empezaron", async () => {
    let stop = false;
    const left = await runGreBulkQueue(
      [1, 2, 3, 4],
      1,
      async (n) => {
        if (n === 2) stop = true;
      },
      () => stop,
    );
    expect(left).toEqual([3, 4]);
  });
});
