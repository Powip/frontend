import { act, render, screen } from "@testing-library/react";
import { fetchCrmPurchase } from "@/services/crmBillingService";
import { getCrmAccess } from "@/services/crmPlanService";
import type { CrmPurchase } from "@/types/crmBilling";
import CrmPagoClient from "../crm-pago/CrmPagoClient";

const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
jest.mock("@/services/crmBillingService", () => ({ fetchCrmPurchase: jest.fn() }));
jest.mock("@/services/crmPlanService", () => ({ getCrmAccess: jest.fn() }));

const purchase = (status: CrmPurchase["status"]): CrmPurchase => ({
  id: "p1",
  code: "crm_pau",
  kind: "BUY",
  amount: 119,
  monthlyAmount: 119,
  currency: "PEN",
  status,
  redirectUrl: null,
  createdAt: "2026-12-17T10:00:00",
  paidAt: status === "PAID" ? "2026-12-17T10:01:00" : null,
  activeUntil: status === "PAID" ? "2027-01-17" : null,
  renewing: status === "PAID",
});

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, "", "/configuracion/plan/crm-pago?purchase=p1&token=T");
});

describe("Vuelta de Flow tras pagar el CRM", () => {
  it("sin ?purchase= no hay nada que revisar", async () => {
    window.history.pushState({}, "", "/configuracion/plan/crm-pago");
    render(<CrmPagoClient />);
    expect(await screen.findByText("No encontramos el pago que quieres revisar.")).toBeInTheDocument();
  });

  it("pendiente: espera la confirmación de Flow y todavía no deja entrar", async () => {
    jest.mocked(fetchCrmPurchase).mockResolvedValue(purchase("PENDING"));
    render(<CrmPagoClient />);
    expect(await screen.findByText(/Estamos confirmando tu pago con Flow/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrar al CRM" })).toBeNull();
    expect(getCrmAccess).not.toHaveBeenCalled();
  });

  it("pagado y con acceso: aparece Entrar al CRM", async () => {
    jest.mocked(fetchCrmPurchase).mockResolvedValue(purchase("PAID"));
    jest.mocked(getCrmAccess).mockResolvedValue({
      allowed: true, level: "pau", crm: true, pau: true, until: "2027-01-17", source: "subscription", via: "FLOW",
    });
    render(<CrmPagoClient />);
    expect(await screen.findByText(/Pago confirmado: CRM chat \+ Pau/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Entrar al CRM" })).toBeInTheDocument();
  });

  it("pagado pero el acceso aún no se activó: dice que lo está activando", async () => {
    jest.mocked(fetchCrmPurchase).mockResolvedValue(purchase("PAID"));
    jest.mocked(getCrmAccess).mockResolvedValue({
      allowed: false, reason: "not_paid", level: null, crm: false, pau: false, until: null, source: "none",
    });
    render(<CrmPagoClient />);
    await flush();
    expect(await screen.findByText(/Activando tu acceso al CRM/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrar al CRM" })).toBeNull();
  });

  it("fallido: no se activó y no se cobró", async () => {
    jest.mocked(fetchCrmPurchase).mockResolvedValue(purchase("FAILED"));
    render(<CrmPagoClient />);
    expect(await screen.findByText(/No se te cobró/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrar al CRM" })).toBeNull();
  });
});
