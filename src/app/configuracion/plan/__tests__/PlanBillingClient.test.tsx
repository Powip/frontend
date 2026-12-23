import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import * as service from "@/services/planBillingService";
import type { PlanBilling } from "@/types/planBilling";
import PlanBillingClient from "../PlanBillingClient";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
// La tarjeta de Facturación SUNAT consulta el resumen de RUC extra con react-query; aquí no hay provider.
jest.mock("@/features/sunat/extra-ruc/hooks/use-extra-ruc-summary", () => ({
  useExtraRucSummary: () => ({ data: undefined }),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
// La venta del CRM tiene su propio servicio; aquí responde «apagada» (las tarjetas dicen Próximamente).
jest.mock("@/services/crmBillingService", () => ({
  ...jest.requireActual("@/services/crmBillingService"),
  fetchCrmBilling: jest.fn().mockRejectedValue(new Error("sin CRM")),
}));
jest.mock("@/services/onboardingService", () => ({
  fetchPlans: jest.fn().mockResolvedValue([
    { id: "p-basic", name: "Basic", price: 99, durationInDays: 30 },
    { id: "p-medium", name: "Medium", price: 189, durationInDays: 30 },
    { id: "p-scale", name: "Scale", price: 269, durationInDays: 30 },
    { id: "p-ent", name: "Enterprise", price: 500, durationInDays: 30 },
  ]),
  fetchAddOns: jest.fn().mockResolvedValue([
    { id: "a-courier", code: "courier", name: "Integración Courier", description: "x", amount: 30, currency: "PEN", active: true },
  ]),
}));
jest.mock("@/services/planBillingService", () => ({
  ...jest.requireActual("@/services/planBillingService"),
  fetchPlanBilling: jest.fn(),
  previewPlanChange: jest.fn(),
  changePlan: jest.fn(),
  undoPlanChange: jest.fn(),
  addAddOn: jest.fn(),
  removeAddOn: jest.fn(),
  cancelSubscription: jest.fn(),
}));

const basic = { id: "p-basic", name: "Basic", price: 99, durationInDays: 30 };
const medium = { id: "p-medium", name: "Medium", price: 189, durationInDays: 30 };

const base: PlanBilling = {
  mode: "FLOW_ACTIVE",
  isOwner: true,
  currency: "PEN",
  plan: basic,
  paidUntil: "2026-11-21",
  nextChargeDate: "2026-11-22",
  nextChargeTotal: 99,
  firstChargeDate: null,
  pendingPlan: null,
  addOns: [],
  payments: [],
  availablePlans: [medium],
  availableAddOns: [{ id: "a-sunat", code: "sunat", name: "SUNAT", description: null, amount: 29 }],
  shopify: null,
};

const shopifyBilling: PlanBilling = {
  ...base,
  mode: "SHOPIFY_ACTIVE",
  currency: "USD",
  plan: { id: "p-medium", name: "Medium", price: 55, durationInDays: 30 },
  paidUntil: "2026-12-30",
  nextChargeDate: "2026-12-30",
  nextChargeTotal: 55,
  availablePlans: [],
  availableAddOns: [],
  addOns: [{ id: "a-courier", code: "courier", name: "Integración Courier", amount: 0, endsOn: null }],
  shopify: {
    shopDomain: "tienda-1.myshopify.com",
    pricingUrl: "https://admin.shopify.com/store/tienda-1/charges/powip/pricing_plans",
    priceUsd: 55,
    inTrial: false,
  },
};

const asRole = (role: string) =>
  jest.mocked(useAuth).mockReturnValue({ auth: { user: { id: "u1", role } } } as unknown as ReturnType<typeof useAuth>);

describe("Plan y facturación", () => {
  beforeEach(() => {
    asRole("ADMINISTRADOR");
    jest.mocked(service.fetchPlanBilling).mockResolvedValue(base);
  });
  afterEach(() => jest.clearAllMocks());

  it("un usuario que no es administrador ve el aviso y no consulta nada", () => {
    asRole("USUARIO");
    render(<PlanBillingClient />);
    expect(screen.getByText("Solo el administrador de la cuenta puede ver el plan.")).toBeInTheDocument();
    expect(service.fetchPlanBilling).not.toHaveBeenCalled();
  });

  it("Flow al día: plan, próximo cobro en soles y las acciones", async () => {
    render(<PlanBillingClient />);
    expect((await screen.findAllByText("Plan Basic")).length).toBeGreaterThan(0);
    expect(screen.getByText(/Pagas con Flow/)).toBeInTheDocument();
    expect(screen.getAllByText(/S\/ 99\.00/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Cambiar plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Darse de baja" })).toBeInTheDocument();
  });

  it("subir de plan muestra el monto exacto del preview antes de confirmar", async () => {
    jest.mocked(service.previewPlanChange).mockResolvedValue({
      direction: "UP", balance: 45.5, currency: "PEN", startsOn: null, nextChargeTotal: 189,
    });
    jest.mocked(service.changePlan).mockResolvedValue({ ...base, plan: medium });
    render(<PlanBillingClient />);

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar plan" }));
    fireEvent.click(await screen.findByRole("button", { name: /Medium/ }));

    expect(await screen.findByText("S/ 45.50")).toBeInTheDocument();
    expect(service.changePlan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar cambio" }));
    await waitFor(() => expect(service.changePlan).toHaveBeenCalledWith("p-medium"));
  });

  it("bajar de plan avisa que hoy no se cobra y hasta cuándo sigue el plan actual", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...base, plan: medium, availablePlans: [basic] });
    jest.mocked(service.previewPlanChange).mockResolvedValue({
      direction: "DOWN", balance: null, currency: "PEN", startsOn: "2026-11-22", nextChargeTotal: 99,
    });
    render(<PlanBillingClient />);

    fireEvent.click(await screen.findByRole("button", { name: "Cambiar plan" }));
    fireEvent.click(await screen.findByRole("button", { name: /Basic/ }));

    expect(await screen.findByText(/Hoy no se cobra ni se devuelve nada/)).toBeInTheDocument();
    expect(screen.getByText(/Hasta ese día sigues con Medium/)).toBeInTheDocument();
  });

  it("con una bajada programada muestra el aviso y Deshacer la cancela", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({
      ...base, plan: medium, pendingPlan: { planId: "p-basic", name: "Basic", price: 99, startsOn: "2026-11-22" },
    });
    jest.mocked(service.undoPlanChange).mockResolvedValue({ ...base, plan: medium });
    render(<PlanBillingClient />);

    expect(await screen.findByText(/pasas a Basic/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(service.undoPlanChange).toHaveBeenCalled());
  });

  it("agregar un add-on dice que hoy no se cobra y cuánto pasa el próximo cobro", async () => {
    jest.mocked(service.addAddOn).mockResolvedValue(base);
    render(<PlanBillingClient />);

    fireEvent.click(await screen.findByRole("button", { name: "Agregar" }));
    expect(await screen.findByText(/Hoy no se cobra nada/)).toBeInTheDocument();
    expect(screen.getByText(/S\/ 128\.00/)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Agregar" }).at(-1) as HTMLElement);
    await waitFor(() => expect(service.addAddOn).toHaveBeenCalledWith("a-sunat"));
  });

  it("un add-on con baja programada dice hasta cuándo se tiene y se puede deshacer", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({
      ...base,
      addOns: [{ id: "a-sunat", code: "sunat", name: "SUNAT", amount: 29, endsOn: "2026-11-21" }],
      availableAddOns: [],
    });
    jest.mocked(service.addAddOn).mockResolvedValue(base);
    render(<PlanBillingClient />);

    expect(await screen.findByText(/Hasta el/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(service.addAddOn).toHaveBeenCalledWith("a-sunat"));
  });

  it("darse de baja pide confirmar con el texto del fin del período", async () => {
    jest.mocked(service.cancelSubscription).mockResolvedValue({ ...base, mode: "FLOW_CANCELING" });
    render(<PlanBillingClient />);

    fireEvent.click(await screen.findByRole("button", { name: "Darse de baja" }));
    expect(await screen.findByText(/No se te cobra más/)).toBeInTheDocument();
    expect(service.cancelSubscription).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar suscripción" }));
    await waitFor(() => expect(service.cancelSubscription).toHaveBeenCalled());
  });

  it("sin Flow: el dueño ve Pasarme a Flow; un administrador que no es dueño ve el texto", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...base, mode: "NO_FLOW", nextChargeDate: null });
    const { unmount } = render(<PlanBillingClient />);
    expect(await screen.findByRole("link", { name: "Pasarme a Flow" })).toHaveAttribute("href", "/pasate-a-flow");
    expect(screen.queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
    unmount();

    jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...base, mode: "NO_FLOW", isOwner: false });
    render(<PlanBillingClient />);
    expect(await screen.findByText("Lo tiene que hacer el dueño de la cuenta.")).toBeInTheDocument();
  });

  it("migración programada: primer cobro y sin 'Darse de baja'", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({
      ...base, mode: "FLOW_SCHEDULED", firstChargeDate: "2026-11-05", nextChargeDate: null,
    });
    render(<PlanBillingClient />);
    expect(await screen.findByText(/Tu primer cobro con Flow es el/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Darse de baja" })).not.toBeInTheDocument();
  });

  it("exenta: sin acciones de cobro", async () => {
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...base, mode: "EXEMPT" });
    render(<PlanBillingClient />);
    expect((await screen.findAllByText("Plan Basic")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Cambiar plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Darse de baja" })).not.toBeInTheDocument();
  });

  it("9: dos cobros del mismo día, monto y estado (el plan y un RUC extra) no repiten la key del historial", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const pago = { date: "2026-11-21T10:00:00", amount: 15, status: "PAID" as const };
      jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...base, payments: [pago, { ...pago }] });
      render(<PlanBillingClient />);
      expect(await screen.findByText("Historial de pagos")).toBeInTheDocument();
      expect(screen.getAllByText("Pagado")).toHaveLength(2);
      const repetidas = error.mock.calls.filter((llamada) => String(llamada[0]).includes("same key"));
      expect(repetidas).toHaveLength(0);
    } finally {
      error.mockRestore();
    }
  });

  it("si una operación falla muestra el mensaje por código y vuelve a leer el estado", async () => {
    const { toast } = jest.requireMock("sonner");
    jest.mocked(service.removeAddOn).mockRejectedValue({ isAxiosError: true, response: { data: { code: "FLOW_UNAVAILABLE" } } });
    jest.mocked(service.fetchPlanBilling).mockResolvedValue({
      ...base, addOns: [{ id: "a-sunat", code: "sunat", name: "SUNAT", amount: 29, endsOn: null }], availableAddOns: [],
    });
    render(<PlanBillingClient />);

    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quitar add-on" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(service.fetchPlanBilling).toHaveBeenCalledTimes(2);
  });

  describe("plan que cobra Shopify", () => {
    it.each(["SHOPIFY_ACTIVE", "SHOPIFY_CANCELING"] as const)(
      "modo %s: muestra la vista de Shopify y ni los botones de Flow, ni la lista de planes, ni los adicionales a la carta",
      async (mode) => {
        jest.mocked(service.fetchPlanBilling).mockResolvedValue({ ...shopifyBilling, mode });
        render(<PlanBillingClient />);

        expect(await screen.findByText("Lo cobra Shopify")).toBeInTheDocument();
        expect(screen.getByText("Plan Medium")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Cambiar plan en Shopify" })).toBeInTheDocument();

        // Nada que lleve a pagar con Flow ni a cambiar el plan desde Powip.
        expect(document.querySelector('a[href="/pasate-a-flow"]')).toBeNull();
        expect(document.body.textContent).not.toMatch(/Flow/);
        for (const name of ["Cambiar plan", "Darse de baja", "Agregar", "Quitar", "Deshacer"]) {
          expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
        }
        expect(screen.queryByRole("link", { name: /Pasarme a Flow|Registrar tarjeta o Yape/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Basic|Medium ·|Scale/ })).not.toBeInTheDocument();
        expect(screen.queryByText("Mi plan y add-ons")).not.toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Couriers" })).not.toBeInTheDocument();
      },
    );

    it("billingErrorMessage con code SHOPIFY_MANAGED: el texto de que lo cambia Shopify", () => {
      const err = { isAxiosError: true, response: { data: { code: "SHOPIFY_MANAGED" } } };
      expect(service.billingErrorMessage(err)).toBe("Tu plan lo cobra Shopify: los cambios se hacen desde Shopify.");
    });
  });

  describe("vista comercial (addons.html)", () => {
    it("muestra los add-ons con su info comercial y WhatsApp y Meta Ads desactivados", async () => {
      render(<PlanBillingClient />);
      expect(await screen.findByText("Mi plan y add-ons")).toBeInTheDocument();
      for (const name of ["Couriers", "Facturación SUNAT", "CRM chat", "POWIP Live", "POWIP Revendedores", "Punto de Venta"]) {
        expect(screen.getByRole("heading", { name })).toBeInTheDocument();
      }
      // El POS se cobra por punto de venta, como el mockup; el resto, por mes.
      const pos = screen.getByRole("heading", { name: "Punto de Venta" }).closest("div.rounded-xl");
      expect(pos).toHaveTextContent("S/ 49");
      expect(pos).toHaveTextContent("por punto de venta / mes");
      expect(pos).not.toHaveTextContent(/ilimitados/i);
      const whatsapp = screen.getByRole("heading", { name: "WhatsApp" }).closest("[aria-disabled]");
      const meta = screen.getByRole("heading", { name: "Meta Ads" }).closest("[aria-disabled]");
      expect(whatsapp).toHaveAttribute("aria-disabled", "true");
      expect(meta).toHaveAttribute("aria-disabled", "true");
      expect(whatsapp?.querySelector("button")).toBeNull();
    });

    it("Ver qué incluye abre el detalle con las ventajas y el retorno", async () => {
      render(<PlanBillingClient />);
      await screen.findByText("Mi plan y add-ons");
      fireEvent.click(screen.getAllByRole("button", { name: "Ver qué incluye" })[0]);
      expect(await screen.findByText(/Todos los couriers integrados/)).toBeInTheDocument();
      expect(screen.getByText("Se paga solo")).toBeInTheDocument();
    });

    it("muestra lo incluido en todos los planes y la nota de la pasarela", async () => {
      render(<PlanBillingClient />);
      expect(await screen.findByText("Incluido en todos los planes")).toBeInTheDocument();
      expect(screen.getByText("Gestión de almacenes")).toBeInTheDocument();
      expect(screen.getByText("POWIP Link")).toBeInTheDocument();
      expect(screen.getByText(/Cobra con Yape y Mercado Pago/)).toBeInTheDocument();
    });

    it("sin Flow: los planes del catálogo llevan a /pasate-a-flow y el add-on se activa ahí", async () => {
      jest.mocked(service.fetchPlanBilling).mockResolvedValue({
        ...base, mode: "NO_FLOW", nextChargeDate: null, availablePlans: [], availableAddOns: [],
      });
      render(<PlanBillingClient />);
      const medium = await screen.findByRole("link", { name: /Medium · S\/ 189/ });
      expect(medium).toHaveAttribute("href", "/pasate-a-flow");
      expect(screen.queryByRole("link", { name: /Enterprise/ })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Activar al pasarte a Flow" })).toHaveAttribute("href", "/pasate-a-flow");
      expect(screen.getByRole("link", { name: "Registrar tarjeta o Yape" })).toHaveAttribute("href", "/pasate-a-flow");
      expect(screen.getByRole("link", { name: "Pasarme a Flow" })).toHaveAttribute("href", "/pasate-a-flow");
    });

    it("Flow al día: elegir otro plan desde las tarjetas abre el cambio con el monto", async () => {
      jest.mocked(service.previewPlanChange).mockResolvedValue({
        direction: "UP", balance: 90, currency: "PEN", startsOn: null, nextChargeTotal: 189,
      });
      render(<PlanBillingClient />);
      fireEvent.click(await screen.findByRole("button", { name: /Medium · S\/ 189/ }));
      expect(await screen.findByText("S/ 90.00")).toBeInTheDocument();
      expect(service.previewPlanChange).toHaveBeenCalledWith("p-medium");
    });
  });
});
