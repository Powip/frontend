import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OlvaResultsPanel } from "../components/OlvaResultsPanel";
import { buildBulkResult, buildOrderDetail } from "../test-utils/send-to-olva.fixtures";

vi.mock("@/features/olva/olva-shipment/services/olva-shipment.service", () => ({
  getOlvaShipment: vi.fn(),
  getOlvaShipmentLabel: vi.fn(),
  regenerateOlvaShipmentPaymentLink: vi.fn(),
  retryOlvaShipment: vi.fn(),
  discardOlvaShipment: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const order = buildOrderDetail();

function renderPanel(extra: { labelsEnabled?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={queryClient}>
      <OlvaResultsPanel
        results={buildBulkResult([{ key: order.id, status: "created" }]).results}
        ordersById={new Map([[order.id, order]])}
        retryableCount={0}
        isPrinting={false}
        isPrintingOlvaLabels={false}
        onRetry={vi.fn()}
        onClose={vi.fn()}
        onPrintLabels={vi.fn()}
        onPrintOlvaLabels={vi.fn()}
        onShareWhatsApp={vi.fn()}
        {...extra}
      />
    </QueryClientProvider>,
  );
}

describe("OlvaResultsPanel · botón de etiquetas (FEAT-40 F5, decisión 1)", () => {
  it("con el modal nuevo dice «Imprimir etiquetas de despacho»", () => {
    renderPanel({ labelsEnabled: true });

    expect(screen.getByRole("button", { name: "Imprimir etiquetas de despacho" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Imprimir etiquetas" })).not.toBeInTheDocument();
  });

  it("con la bandera apagada (ruta vieja) sigue diciendo «Imprimir etiquetas»", () => {
    renderPanel({ labelsEnabled: false });

    expect(screen.getByRole("button", { name: "Imprimir etiquetas" })).toBeEnabled();
  });

  it("sin la prop se comporta como con la bandera apagada", () => {
    renderPanel();

    expect(screen.getByRole("button", { name: "Imprimir etiquetas" })).toBeEnabled();
  });
});
