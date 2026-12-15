import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeliveryCodeRow } from "@/services/deliveryCodesService";
import { DeliveryCodesView } from "../DeliveryCodesView";

const listDeliveryCodes = vi.hoisted(() => vi.fn());

vi.mock("@/services/deliveryCodesService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/deliveryCodesService")>()),
  listDeliveryCodes,
}));
vi.mock("@/components/orders/OrderDetailModal", () => ({ OrderDetailButton: () => null }));

const row = (overrides: Partial<DeliveryCodeRow>): DeliveryCodeRow => ({
  orderId: "1",
  orderNumber: "ORD-1",
  orderStatus: "EN_ENVIO",
  customerName: "Ana",
  customerPhone: null,
  status: "ACTIVE",
  locked: false,
  failedAttempts: 0,
  releaseStatus: "NONE",
  releaseRequestedAt: null,
  releaseReason: null,
  validatedAt: null,
  releasedAt: null,
  sentAt: null,
  regeneratedCount: 0,
  linkLabel: null,
  driverName: null,
  linkOrderStatus: null,
  deliveredVia: null,
  courier: "Olva Courier",
  department: "La Libertad",
  province: "Trujillo",
  district: "Moche",
  total: 99.9,
  balance: 69.9,
  currency: "PEN",
  salesChannel: "WHATSAPP",
  saleDate: "2026-12-05",
  isShalom: false,
  ...overrides,
});

const renderView = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DeliveryCodesView companyId="company-1" />
    </QueryClientProvider>,
  );

describe("DeliveryCodesView", () => {
  beforeEach(() => {
    listDeliveryCodes.mockReset();
    listDeliveryCodes.mockResolvedValue({
      tab: "active",
      kpis: { active: 2, validatedToday: 0, requests: 0, locked: 0 },
      couriers: ["Olva Courier", "Shalom"],
      items: [
        row({}),
        row({ orderId: "2", orderNumber: "ORD-2", courier: "Shalom", isShalom: true }),
      ],
    });
  });

  it("muestra courier, destino, venta, saldo, canal y estado del pedido", async () => {
    renderView();
    const first = (await screen.findAllByTestId("delivery-code-row"))[0];
    for (const text of ["Olva Courier", "La Libertad", "Trujillo", "Moche", "WHATSAPP", "En envío", "05/12/2026"]) {
      expect(within(first).getByText(text)).toBeTruthy();
    }
    expect(first.textContent).toContain("99.90");
    expect(first.textContent).toContain("69.90");
  });

  it("un pedido Shalom no ofrece Regenerar", async () => {
    renderView();
    const [other, shalom] = await screen.findAllByTestId("delivery-code-row");
    expect(within(other).queryByRole("button", { name: /Regenerar/ })).toBeTruthy();
    expect(within(shalom).queryByRole("button", { name: /Regenerar/ })).toBeNull();
    expect(within(shalom).getByRole("button", { name: /Enviar al cliente/ })).toBeTruthy();
  });

  it("el rango de fechas se consulta al servidor y se puede limpiar", async () => {
    renderView();
    await screen.findAllByTestId("delivery-code-row");
    fireEvent.change(screen.getByLabelText("Venta desde"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Venta hasta"), { target: { value: "2026-12-06" } });
    await waitFor(() =>
      expect(listDeliveryCodes).toHaveBeenLastCalledWith("active", {
        courier: "",
        from: "2026-12-01",
        to: "2026-12-06",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Limpiar filtros/ }));
    expect((screen.getByLabelText("Venta desde") as HTMLInputElement).value).toBe("");
  });
});
