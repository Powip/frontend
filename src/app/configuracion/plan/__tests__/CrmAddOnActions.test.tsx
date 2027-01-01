import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { goToExternalPage } from "@/lib/browserNavigation";
import * as service from "@/services/crmBillingService";
import type { CrmBilling, CrmPurchase } from "@/types/crmBilling";
import { CrmAddOnActions } from "../CrmAddOnActions";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/lib/browserNavigation", () => ({ goToExternalPage: jest.fn() }));
jest.mock("@/services/crmBillingService", () => ({
  ...jest.requireActual("@/services/crmBillingService"),
  buyCrm: jest.fn(),
  changeCrm: jest.fn(),
  cancelCrm: jest.fn(),
}));

const options: CrmBilling["options"] = [
  { code: "crm", name: "CRM chat", description: null, monthlyAmount: 79, onSale: true },
  { code: "crm_pau", name: "CRM chat + Pau", description: null, monthlyAmount: 119, onSale: true },
];

const free: CrmBilling = {
  canBuy: true,
  blockedReason: null,
  currency: "PEN",
  options,
  access: null,
  renewal: null,
  upgradeAmount: null,
  purchases: [],
};

const renewingCrm: CrmBilling = {
  ...free,
  access: { code: "crm", until: "2027-01-10" },
  renewal: { purchaseId: "p1", code: "crm", monthlyAmount: 79, nextChargeDate: "2027-01-10" },
  upgradeAmount: 20,
};

const purchase = (over: Partial<CrmPurchase> = {}): CrmPurchase => ({
  id: "p1",
  code: "crm",
  kind: "BUY",
  amount: 79,
  monthlyAmount: 79,
  currency: "PEN",
  status: "PENDING",
  redirectUrl: "https://flow.test/pay?token=T",
  createdAt: "2026-12-17T10:00:00",
  paidAt: null,
  activeUntil: null,
  renewing: false,
  ...over,
});

function setup(code: "crm" | "crm_pau", crm: CrmBilling | null, isOwner = true) {
  const onChanged = jest.fn();
  render(<CrmAddOnActions code={code} crm={crm} isOwner={isOwner} onChanged={onChanged} />);
  return { onChanged };
}

describe("Venta del CRM en Plan y facturación", () => {
  afterEach(() => jest.clearAllMocks());

  it("con la venta apagada dice Próximamente y no ofrece comprar", () => {
    setup("crm", { ...free, canBuy: false, blockedReason: "NOT_ON_SALE", options: options.map((o) => ({ ...o, onSale: false })) });
    expect(screen.getByText("Próximamente")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("si no se pudo leer la venta también dice Próximamente", () => {
    setup("crm_pau", null);
    expect(screen.getByText("Próximamente")).toBeInTheDocument();
  });

  it("sin CRM: Comprar explica el cobro y manda a la página de pago de Flow", async () => {
    jest.mocked(service.buyCrm).mockResolvedValue(purchase());
      setup("crm", free);
      fireEvent.click(screen.getByRole("button", { name: "Comprar" }));
      expect(await screen.findByText(/Hoy pagas/)).toHaveTextContent("S/ 79.00");
      fireEvent.click(screen.getByRole("button", { name: "Pagar S/ 79.00 con Flow" }));
      await waitFor(() => expect(service.buyCrm).toHaveBeenCalledWith("crm"));
      await waitFor(() => expect(goToExternalPage).toHaveBeenCalledWith("https://flow.test/pay?token=T"));
  });

  it("con CRM chat activo: ese plan muestra «se renueva» y Dar de baja; el otro, Cambiar a este plan", () => {
    setup("crm", renewingCrm);
    expect(screen.getByText(/se renueva el/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Comprar" })).toBeNull();
  });

  it("nunca se ofrece Comprar con un plan activo: el otro plan es «Cambiar a este plan»", () => {
    setup("crm_pau", renewingCrm);
    expect(screen.getByRole("button", { name: "Cambiar a este plan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Comprar" })).toBeNull();
  });

  it("subir de plan cobra solo la diferencia y pasa por Flow", async () => {
    jest.mocked(service.changeCrm).mockResolvedValue(purchase({ code: "crm_pau", kind: "UPGRADE", amount: 20 }));
      setup("crm_pau", renewingCrm);
      fireEvent.click(screen.getByRole("button", { name: "Cambiar a este plan" }));
      expect(await screen.findByText(/la diferencia por los días que faltan/)).toHaveTextContent("S/ 20.00");
      fireEvent.click(screen.getByRole("button", { name: "Pagar S/ 20.00 con Flow" }));
      await waitFor(() => expect(service.changeCrm).toHaveBeenCalledWith("crm_pau"));
      await waitFor(() => expect(goToExternalPage).toHaveBeenCalledWith("https://flow.test/pay?token=T"));
  });

  it("bajar de plan no cobra y se confirma sin salir de la pantalla", async () => {
    jest.mocked(service.changeCrm).mockResolvedValue(purchase({ kind: "DOWNGRADE", amount: 0, redirectUrl: null }));
    const pau: CrmBilling = {
      ...renewingCrm,
      access: { code: "crm_pau", until: "2027-01-10" },
      renewal: { purchaseId: "p2", code: "crm_pau", monthlyAmount: 119, nextChargeDate: "2027-01-10" },
    };
    const { onChanged } = setup("crm", pau);
    fireEvent.click(screen.getByRole("button", { name: "Cambiar a este plan" }));
    expect(await screen.findByText(/Hoy no se cobra ni se devuelve nada/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar cambio" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(service.changeCrm).toHaveBeenCalledWith("crm");
  });

  it("Dar de baja avisa que sigue hasta el último día pagado", async () => {
    jest.mocked(service.cancelCrm).mockResolvedValue(purchase({ renewing: false }));
    const { onChanged } = setup("crm", renewingCrm);
    fireEvent.click(screen.getByRole("button", { name: "Dar de baja" }));
    expect(await screen.findByText(/No se te cobra más/)).toHaveTextContent("hasta el");
    fireEvent.click(screen.getAllByRole("button", { name: "Dar de baja" }).at(-1) as HTMLElement);
    await waitFor(() => expect(service.cancelCrm).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("sin cobro automático en Flow no hay botón de comprar: explica y lleva a pasarse a Flow", () => {
    setup("crm", { ...free, canBuy: false, blockedReason: "NO_FLOW_PLAN" });
    expect(screen.queryByRole("button", { name: "Comprar" })).toBeNull();
    expect(screen.getByTestId("crm-blocked-no-flow")).toHaveTextContent("Pasarme a Flow");
  });

  it("una cuenta exenta ve «Incluido en tu cuenta» y nada que pagar", () => {
    setup("crm_pau", { ...free, canBuy: false, blockedReason: "EXEMPT" });
    expect(screen.getByText("Incluido en tu cuenta")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("un administrador que no es el dueño puede comprar; otro rol ve el aviso", () => {
    setup("crm", { ...free, canBuy: false, blockedReason: "NOT_MANAGER" });
    expect(screen.getByTestId("crm-blocked-not-manager")).toBeInTheDocument();
  });
});
