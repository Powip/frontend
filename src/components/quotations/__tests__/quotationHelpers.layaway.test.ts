import { formatExpiry, quotationStatus, quotationTab } from "../quotationHelpers";

const past = new Date(Date.now() - 86_400_000).toISOString();
const future = new Date(Date.now() + 86_400_000).toISOString();
const layaway = (overrides = {}) => ({
  total: 300,
  paid: 100,
  inReview: 0,
  remaining: 200,
  fullyPaid: false,
  covered: false,
  minimum: null,
  dueAt: future,
  overdue: false,
  creditBalance: 0,
  ...overrides,
});

describe("quotationHelpers › pago por abonos", () => {
  it("un apartado con abonos va a «Apartados» aunque el link ya venció", () => {
    const quote = {
      status: "PREVENTA" as const,
      expiresAt: past,
      customerConfirmed: true,
      paymentType: "ABONOS" as const,
      layaway: layaway(),
    };
    expect(quotationStatus(quote)).toBe("PREVENTA");
    expect(quotationTab(quote)).toBe("APARTADOS");
    expect(formatExpiry(quote)).toMatch(/^Apartado hasta /);
  });

  it("vence por su plazo y, ya pagado al 100 %, pasa a «Por convertir»", () => {
    const base = {
      status: "PREVENTA" as const,
      expiresAt: future,
      customerConfirmed: true,
      paymentType: "ABONOS" as const,
    };
    expect(quotationTab({ ...base, layaway: layaway({ overdue: true }) })).toBe("VENCIDAS");
    expect(
      quotationTab({ ...base, layaway: layaway({ paid: 300, remaining: 0, fullyPaid: true }) }),
    ).toBe("POR_CONVERTIR");
  });

  it("sin abonos se comporta como cualquier cotización pendiente", () => {
    const quote = {
      status: "PREVENTA" as const,
      expiresAt: future,
      customerConfirmed: false,
      paymentType: "ABONOS" as const,
      layaway: layaway({ paid: 0, remaining: 300 }),
    };
    expect(quotationTab(quote)).toBe("PENDIENTES");
    expect(quotationTab({ ...quote, expiresAt: past })).toBe("VENCIDAS");
  });
});
