import { render, screen } from "@testing-library/react";
import { formatLimaDate } from "@/lib/flowMigration";
import type { PlanBilling } from "@/types/planBilling";
import ShopifyBillingView from "../ShopifyBillingView";

jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));

const PRICING_URL = "https://admin.shopify.com/store/tienda-1/charges/powip/pricing_plans";
const medium = { id: "p-medium", name: "Medium", price: 55, durationInDays: 30 };

const base: PlanBilling = {
  mode: "SHOPIFY_ACTIVE",
  isOwner: true,
  currency: "USD",
  plan: medium,
  paidUntil: "2026-12-30",
  nextChargeDate: "2026-12-30",
  nextChargeTotal: 55,
  firstChargeDate: null,
  pendingPlan: null,
  addOns: [],
  payments: [],
  availablePlans: [],
  availableAddOns: [],
  shopify: { shopDomain: "tienda-1.myshopify.com", pricingUrl: PRICING_URL, priceUsd: 55, inTrial: false },
};

const day = (iso: string) => formatLimaDate(iso);

describe("ShopifyBillingView", () => {
  it("SHOPIFY_ACTIVE: lo cobra Shopify, el plan, el precio en USD, el próximo cobro y el enlace para cambiar", () => {
    render(<ShopifyBillingView billing={base} />);

    expect(screen.getByText("Lo cobra Shopify")).toBeInTheDocument();
    expect(screen.getByText("Plan Medium")).toBeInTheDocument();
    expect(screen.getByText("US$ 55.00")).toBeInTheDocument();
    expect(screen.getByText("/ mes")).toBeInTheDocument();
    expect(screen.getByText(`Próximo cobro: ${day("2026-12-30")} · US$ 55.00, en tu factura de Shopify.`)).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "Cambiar plan en Shopify" });
    expect(link).toHaveAttribute("href", PRICING_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByText("Cambia tu plan desde la app de Powip en Shopify.")).not.toBeInTheDocument();
  });

  it("no muestra montos en soles ni nada de Flow", () => {
    render(<ShopifyBillingView billing={{ ...base, addOns: [{ id: "a1", code: "sunat", name: "SUNAT", amount: 0, endsOn: null }] }} />);
    expect(document.body.textContent).not.toMatch(/S\/|Flow/);
    expect(document.querySelector('a[href="/pasate-a-flow"]')).toBeNull();
  });

  it("en prueba: dice hasta cuándo es gratis y no habla de próximo cobro", () => {
    render(<ShopifyBillingView billing={{ ...base, shopify: { ...base.shopify!, inTrial: true } }} />);
    expect(screen.getByText(`Prueba gratis hasta el ${day("2026-12-30")}.`)).toBeInTheDocument();
    expect(screen.queryByText(/Próximo cobro/)).not.toBeInTheDocument();
  });

  it("SHOPIFY_CANCELING: dice cuándo termina el plan, sin ofrecer otro cobro, y deja volver a elegir plan en Shopify", () => {
    render(
      <ShopifyBillingView
        billing={{ ...base, mode: "SHOPIFY_CANCELING", nextChargeDate: null, nextChargeTotal: null }}
      />,
    );
    expect(screen.getByText(`Tu plan termina el ${day("2026-12-30")}.`)).toBeInTheDocument();
    expect(screen.queryByText(/Próximo cobro/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Prueba gratis/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Flow/);
    expect(screen.getByRole("link", { name: "Cambiar plan en Shopify" })).toHaveAttribute("href", PRICING_URL);
  });

  it("pricingUrl null: sin el enlace y con el texto alternativo", () => {
    render(<ShopifyBillingView billing={{ ...base, shopify: { ...base.shopify!, pricingUrl: null } }} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Cambia tu plan desde la app de Powip en Shopify.")).toBeInTheDocument();
  });

  it("anual: el precio va por año", () => {
    render(
      <ShopifyBillingView
        billing={{
          ...base,
          plan: { ...medium, price: 399, durationInDays: 365 },
          nextChargeTotal: 399,
          shopify: { ...base.shopify!, priceUsd: 399 },
        }}
      />,
    );
    expect(screen.getByText("US$ 399.00")).toBeInTheDocument();
    expect(screen.getByText("/ año")).toBeInTheDocument();
    expect(screen.queryByText("/ mes")).not.toBeInTheDocument();
  });

  it("cambio programado: el aviso con la fecha, el plan y el monto en USD", () => {
    render(
      <ShopifyBillingView
        billing={{ ...base, pendingPlan: { planId: "p-scale", name: "Scale", price: 79, startsOn: "2026-12-30" } }}
      />,
    );
    expect(screen.getByText(`El ${day("2026-12-30")} pasas a Scale (US$ 79.00).`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument();
  });

  it("lista lo incluido por nombre y no muestra la línea si no hay adicionales", () => {
    const { unmount } = render(
      <ShopifyBillingView
        billing={{
          ...base,
          addOns: [
            { id: "a1", code: "courier", name: "Integración Courier", amount: 0, endsOn: null },
            { id: "a2", code: "sunat", name: "SUNAT", amount: 0, endsOn: null },
          ],
        }}
      />,
    );
    expect(screen.getByText("Incluye: Integración Courier, SUNAT")).toBeInTheDocument();
    unmount();

    render(<ShopifyBillingView billing={base} />);
    expect(screen.queryByText(/Incluye:/)).not.toBeInTheDocument();
  });

  it("los pagos van con fecha y monto en USD", () => {
    render(
      <ShopifyBillingView
        billing={{
          ...base,
          payments: [
            { date: "2026-11-30", amount: 55, status: "PAID" },
            { date: "2026-10-31", amount: 29, status: "FAILED" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Historial de pagos")).toBeInTheDocument();
    expect(screen.getByText(day("2026-11-30"))).toBeInTheDocument();
    expect(screen.getByText("Pagado")).toBeInTheDocument();
    expect(screen.getByText("US$ 29.00")).toBeInTheDocument();
    expect(screen.getByText("Rechazado")).toBeInTheDocument();
  });

  it("dos pagos con la misma fecha, monto y estado se muestran los dos, sin claves repetidas", () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ShopifyBillingView
          billing={{
            ...base,
            payments: [
              { date: "2026-11-30", amount: 55, status: "PAID" },
              { date: "2026-11-30", amount: 55, status: "PAID" },
            ],
          }}
        />,
      );

      expect(screen.getAllByRole("listitem")).toHaveLength(2);
      expect(screen.getAllByText("Pagado")).toHaveLength(2);
      // React avisa por consola cuando dos elementos de una lista comparten la clave.
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("sin pagos no muestra el historial", () => {
    render(<ShopifyBillingView billing={base} />);
    expect(screen.queryByText("Historial de pagos")).not.toBeInTheDocument();
  });
});
