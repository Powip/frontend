import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import { LINK_CODE_STORAGE_KEY } from "@/lib/shopifyLinkCode";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import { claimShopifyBilling } from "@/services/shopifyService";
import OnboardingClient from "../OnboardingClient";

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const PRICING_URL = "https://admin.shopify.com/store/tienda-1/charges/powip/pricing_plans";
const PLAN_STEP_HEADING = "Elige tu plan y empieza hoy";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/services/onboardingService", () => ({
  fetchAddOns: jest.fn(),
  fetchPlans: jest.fn(),
  registerAccount: jest.fn(),
}));
jest.mock("@/services/shopifyService", () => ({ claimShopifyBilling: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const refreshSession = jest.fn();
const login = jest.fn();

function sessionOf(subscription: unknown = null) {
  return {
    auth: { accessToken: "fixture-token", user: { id: "fixture-user" }, subscription },
    login,
    refreshSession,
  } as unknown as ReturnType<typeof useAuth>;
}

function saveCode(code = CODE) {
  window.sessionStorage.setItem(LINK_CODE_STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() }));
}

const planStepHeading = () => screen.queryByRole("heading", { name: PLAN_STEP_HEADING, level: 2 });

beforeEach(() => {
  jest.resetAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/onboarding");
  jest.mocked(fetchPlans).mockResolvedValue([{ id: "basic", name: "Basic", price: 99, durationInDays: 30 }]);
  jest.mocked(fetchAddOns).mockResolvedValue([]);
  refreshSession.mockResolvedValue(true);
  jest.mocked(useAuth).mockReturnValue(sessionOf());
});

describe("alta desde la app de Shopify (paso del plan)", () => {
  it("con código guardado y plan de Shopify activo: no muestra el paso de planes y ofrece «Crear mi empresa»", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null });

    render(<OnboardingClient />);

    const createCompany = await screen.findByRole("button", { name: "Crear mi empresa" });
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
    expect(claimShopifyBilling).toHaveBeenCalledWith(CODE);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(planStepHeading()).not.toBeInTheDocument();

    fireEvent.click(createCompany);
    expect(push).toHaveBeenCalledWith("/new-company");
  });

  it("al renovarse la sesión tras activar, el aviso sigue y no se vuelve a reclamar", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null });
    const page = render(<OnboardingClient />);
    await screen.findByRole("button", { name: "Crear mi empresa" });

    // La sesión renovada trae el plan vigente y un objeto de sesión nuevo (mismo usuario, sin empresa).
    jest.mocked(useAuth).mockReturnValue(sessionOf({ id: "s1", status: "ACTIVE", gateway: "SHOPIFY" }));
    await act(async () => {
      page.rerender(<OnboardingClient />);
    });

    expect(screen.getByRole("button", { name: "Crear mi empresa" })).toBeInTheDocument();
    expect(planStepHeading()).not.toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("sin plan en Shopify: enlace a la página de planes y sin el paso de planes", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: false, pricingUrl: PRICING_URL });

    render(<OnboardingClient />);

    const link = await screen.findByRole("link", { name: "Elegir plan en Shopify" });
    expect(link).toHaveAttribute("href", PRICING_URL);
    expect(planStepHeading()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear mi empresa" })).not.toBeInTheDocument();
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it.each([
    ["revisando", () => jest.mocked(claimShopifyBilling).mockReturnValue(new Promise(() => {}))],
    [
      "sin plan en Shopify",
      () => jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: false, pricingUrl: PRICING_URL }),
    ],
    [
      "plan activo",
      () => jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null }),
    ],
    ["con un error", () => jest.mocked(claimShopifyBilling).mockRejectedValue({ response: { status: 503 } })],
  ])("%s: no muestra el plan de Flow en soles, ni en el subtítulo ni en el panel lateral", async (_label, arrange) => {
    // Llega con un plan elegido de antemano: sin el aviso se vería «Plan Basic — S/ 99/mes» arriba y al costado.
    saveCode();
    arrange();

    const { container } = render(<OnboardingClient planId="basic" planName="Basic" price={99} />);

    await waitFor(() => expect(claimShopifyBilling).toHaveBeenCalledTimes(1));
    // Espera a que el aviso ya no sea «revisando» (salvo en el caso que se queda revisando).
    await act(async () => {});
    expect(planStepHeading()).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent("S/");
    expect(screen.queryAllByText(/Plan Basic/)).toHaveLength(0);
  });

  it("sin el aviso (cobro apagado) el subtítulo y el panel siguen mostrando el plan, como hoy", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: false, active: false, pricingUrl: null });

    render(<OnboardingClient planId="basic" planName="Basic" price={99} />);

    await waitFor(() => expect(planStepHeading()).toBeInTheDocument());
    // Una vez en el subtítulo y otra en el panel lateral.
    expect(screen.getAllByText("Plan Basic — S/ 99/mes")).toHaveLength(2);
  });

  it("mientras revisa el plan no muestra el paso de planes", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockReturnValue(new Promise(() => {}));

    render(<OnboardingClient />);

    expect(await screen.findByText("Revisando tu plan de Shopify…")).toBeInTheDocument();
    expect(planStepHeading()).not.toBeInTheDocument();
  });

  it("cobro de Shopify apagado (required false): el paso de planes de hoy", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: false, active: false, pricingUrl: null });

    render(<OnboardingClient />);

    await waitFor(() => expect(planStepHeading()).toBeInTheDocument());
    expect(claimShopifyBilling).toHaveBeenCalledWith(CODE);
    expect(screen.queryByRole("button", { name: "Crear mi empresa" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Elegir plan en Shopify" })).not.toBeInTheDocument();
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("código vencido (410): borra el código y muestra el paso de planes", async () => {
    saveCode();
    jest.mocked(claimShopifyBilling).mockRejectedValue({ response: { status: 410 } });

    render(<OnboardingClient />);

    await waitFor(() => expect(planStepHeading()).toBeInTheDocument());
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
  });

  it("un error que no es de código vencido (503) deja reintentar y no muestra el paso de planes", async () => {
    saveCode();
    jest
      .mocked(claimShopifyBilling)
      .mockRejectedValueOnce({ response: { status: 503, data: { message: "No pudimos verificar tu plan." } } })
      .mockResolvedValue({ required: true, active: false, pricingUrl: PRICING_URL });

    render(<OnboardingClient />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos verificar tu plan.");
    expect(planStepHeading()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("link", { name: "Elegir plan en Shopify" })).toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(2);
  });

  it("sin código guardado: el paso de planes de hoy y no llama al reclamo", async () => {
    render(<OnboardingClient />);

    await waitFor(() => expect(planStepHeading()).toBeInTheDocument());
    expect(claimShopifyBilling).not.toHaveBeenCalled();
  });

  it("migración (isMigration): no llama al reclamo", async () => {
    saveCode();

    render(<OnboardingClient mode="migration" initialAuth={{ userId: "fixture-user" }} planId="basic" planName="Basic" price={99} />);

    await waitFor(() => expect(planStepHeading()).toBeInTheDocument());
    expect(claimShopifyBilling).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).not.toBeNull();
  });
});
