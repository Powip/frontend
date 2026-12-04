import { fireEvent, render, screen } from "@testing-library/react";
import type { ShopifyClaimState } from "@/hooks/useShopifyBillingClaim";
import ShopifyBillingClaimNotice from "../ShopifyBillingClaimNotice";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const PRICING_URL = "https://admin.shopify.com/store/tienda-uno/charges/powip/pricing_plans";

function setup(state: ShopifyClaimState) {
  const onRetry = jest.fn();
  const view = render(<ShopifyBillingClaimNotice state={state} onRetry={onRetry} />);
  return { ...view, onRetry };
}

beforeEach(() => jest.clearAllMocks());

describe("ShopifyBillingClaimNotice", () => {
  it("checking: avisa que revisa el plan", () => {
    setup({ kind: "checking" });

    expect(screen.getByText("Revisando tu plan de Shopify…")).toBeInTheDocument();
  });

  it("needs_plan: enlace a pricingUrl con target _blank y rel noopener noreferrer", () => {
    setup({ kind: "needs_plan", pricingUrl: PRICING_URL });

    expect(
      screen.getByText(
        "Tu tienda todavía no tiene un plan de Powip. Elígelo en Shopify (tiene 14 días de prueba gratis) y vuelve a esta página.",
      ),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Elegir plan en Shopify" });
    expect(link).toHaveAttribute("href", PRICING_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("needs_plan sin pricingUrl: el texto y ningún enlace", () => {
    setup({ kind: "needs_plan", pricingUrl: null });

    expect(screen.getByText(/Tu tienda todavía no tiene un plan de Powip/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("activated: «Crear mi empresa» lleva a /new-company", () => {
    setup({ kind: "activated" });

    expect(
      screen.getByText("Listo: tu plan lo cobra Shopify. Ahora crea tu empresa en Powip para vincular la tienda."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear mi empresa" }));

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/new-company");
  });

  it("error: muestra el mensaje y «Reintentar» llama a onRetry", () => {
    const { onRetry } = setup({
      kind: "error",
      message: "No pudimos revisar tu plan de Shopify. Inténtalo de nuevo.",
      expired: false,
    });

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos revisar tu plan de Shopify. Inténtalo de nuevo.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("idle y not_required: no muestra nada", () => {
    const idle = setup({ kind: "idle" });
    expect(idle.container).toBeEmptyDOMElement();
    idle.unmount();

    const notRequired = setup({ kind: "not_required" });
    expect(notRequired.container).toBeEmptyDOMElement();
  });

  it("el código no aparece en pantalla", () => {
    const states: ShopifyClaimState[] = [
      { kind: "checking" },
      { kind: "needs_plan", pricingUrl: PRICING_URL },
      { kind: "activated" },
      { kind: "error", message: "No pudimos revisar tu plan de Shopify. Inténtalo de nuevo.", expired: false },
    ];
    for (const state of states) {
      const { container, unmount } = setup(state);
      expect(container.innerHTML).not.toContain(CODE);
      unmount();
    }
  });
});
