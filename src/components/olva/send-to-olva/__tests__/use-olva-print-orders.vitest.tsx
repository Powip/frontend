import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderLabelPrintRequest } from "@/components/order-labels/types";
import { useOlvaPrintOrders } from "../hooks/use-olva-print-orders";
import {
  buildGuide,
  buildOrderDetail,
  COMPANY_ID,
  GUIDE_ID,
} from "../test-utils/send-to-olva.fixtures";

const { axiosGet, printShippingGuide, auth, labels } = vi.hoisted(() => ({
  axiosGet: vi.fn(),
  printShippingGuide: vi.fn(),
  // FEAT-40 F5: the labels modal, the only way the dispatch labels are printed
  labels: { open: vi.fn(), close: vi.fn(), dialog: null as ReactNode },
  auth: {
    current: {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: "company-1", name: "Mi Empresa" },
    } as Record<string, unknown> | null,
  },
}));

vi.mock("axios", () => ({ default: { get: axiosGet } }));
// saleTrackingService pulls the authenticated client in; this suite never uses it
vi.mock("@/lib/axiosAuth", () => ({ default: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: auth.current }) }));
vi.mock("@/utils/printShippingGuide", () => ({ printShippingGuide }));
vi.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => labels,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const order = buildOrderDetail();

function renderPrint(overrides: Partial<Parameters<typeof useOlvaPrintOrders>[0]> = {}) {
  return renderHook(() =>
    useOlvaPrintOrders({
      open: true,
      companyId: COMPANY_ID,
      guideId: GUIDE_ID,
      guide: buildGuide(),
      orders: [order],
      ...overrides,
    }),
  );
}

describe("useOlvaPrintOrders", () => {
  beforeEach(() => {
    labels.dialog = null;
    auth.current = {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: COMPANY_ID, name: "Mi Empresa" },
    };
    axiosGet.mockResolvedValue({
      data: { orderId: order.id, companyId: COMPANY_ID, status: "CONFIRMED", items: [] },
    });
    printShippingGuide.mockResolvedValue(undefined);
  });

  it("prints the departure guide for the orders that went out", async () => {
    const { result } = renderPrint();

    await act(() => result.current.printGuide([order]));

    expect(printShippingGuide).toHaveBeenCalledWith(
      expect.objectContaining({ id: GUIDE_ID }),
      [order],
      expect.objectContaining({ id: COMPANY_ID }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.isPrinting).toBe(false);
  });

  it("does not print when the signed-in company is not the one that opened the modal", async () => {
    auth.current = { ...auth.current, company: { id: "another-company" } };

    const { result } = renderPrint();

    await act(() => result.current.printGuide([order]));

    expect(printShippingGuide).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.",
    );
  });

  it("needs the guide to print the departure guide", async () => {
    const { result } = renderPrint({ guide: null });

    await act(() => result.current.printGuide([order]));

    expect(printShippingGuide).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "No se pudo cargar la información de la guía para imprimir",
    );
  });

  it("warns when there is nothing to print", async () => {
    const { result } = renderPrint();

    await act(() => result.current.printLabels([]));

    expect(toast.warning).toHaveBeenCalledWith("No hay pedidos exitosos para imprimir");
    expect(axiosGet).not.toHaveBeenCalled();
  });
});

describe("useOlvaPrintOrders · etiquetas de despacho (modal nuevo)", () => {
  const first = buildOrderDetail({ id: "o-1", orderNumber: "ORD-1" });
  const second = buildOrderDetail({ id: "o-2", orderNumber: "ORD-2" });
  const lastRequest = () => labels.open.mock.calls.at(-1)?.[0] as OrderLabelPrintRequest;
  const hostProps = (overrides: Partial<Parameters<typeof useOlvaPrintOrders>[0]> = {}) => ({
    open: true,
    companyId: COMPANY_ID,
    guideId: GUIDE_ID,
    guide: buildGuide(),
    orders: [first, second],
    ...overrides,
  });
  const renderHost = (props = hostProps()) =>
    renderHook((current: Parameters<typeof useOlvaPrintOrders>[0]) => useOlvaPrintOrders(current), {
      initialProps: props,
    });

  beforeEach(() => {
    labels.dialog = null;
    auth.current = {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: COMPANY_ID, name: "Mi Empresa" },
    };
  });

  it("imprime con el modal nuevo y no devuelve labelsEnabled", async () => {
    const { result } = renderHost();

    await act(() => result.current.printLabels([first, second]));

    expect(result.current).not.toHaveProperty("labelsEnabled");
    expect(labels.open).toHaveBeenCalledWith(expect.objectContaining({ initialTab: "despacho" }));
  });

  it("printLabels abre Despacho sin pedir recibos", async () => {
    const { result } = renderHost();

    await act(() => result.current.printLabels([first, second]));

    expect(labels.open).toHaveBeenCalledTimes(1);
    expect(lastRequest()).toMatchObject({
      initialTab: "despacho",
      orders: [
        { id: "o-1", orderNumber: "ORD-1" },
        { id: "o-2", orderNumber: "ORD-2" },
      ],
    });
    expect(axiosGet).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.isPrinting).toBe(false);
  });

  it("una guía: pasa el courier de la guía como pista de cada pedido (P6)", async () => {
    const { result } = renderHost(
      hostProps({ guide: buildGuide({ courierId: "courier-olva", courierName: "Olva Courier" }) }),
    );

    await act(() => result.current.printLabels([first, second]));

    expect(lastRequest()).toMatchObject({
      orders: [
        { id: "o-1", courierId: "courier-olva", courier: "Olva Courier" },
        { id: "o-2", courierId: "courier-olva", courier: "Olva Courier" },
      ],
    });
  });

  it("varias guías: pasa el courier de la guía de cada pedido y deja vacía la pista de los que no tienen", async () => {
    const { result } = renderHost(
      hostProps({
        guide: undefined,
        guideId: undefined,
        courierIdByOrder: new Map([["o-1", "courier-olva"]]),
      }),
    );

    await act(() => result.current.printLabels([first, second]));

    expect(lastRequest()).toMatchObject({
      orders: [
        { id: "o-1", courierId: "courier-olva", courier: null },
        { id: "o-2", courierId: null, courier: null },
      ],
    });
  });

  it("Despacho no lleva ganchos de estado ni isCurrent (la sesión la cubre el modal)", async () => {
    const { result } = renderHost();

    await act(() => result.current.printLabels([first]));

    for (const name of ["beforePrint", "afterPrint", "afterPrintConfirm", "isCurrent"]) {
      expect(lastRequest()).not.toHaveProperty(name);
    }
  });

  it("sin pedidos exitosos avisa como hoy y no abre el modal", async () => {
    const { result } = renderHost();

    await act(() => result.current.printLabels([]));

    expect(toast.warning).toHaveBeenCalledWith("No hay pedidos exitosos para imprimir");
    expect(labels.open).not.toHaveBeenCalled();
  });

  it("si la empresa de la sesión ya no es la de la apertura, avisa y no abre el modal", async () => {
    auth.current = { ...auth.current, company: { id: "another-company" } };
    const { result } = renderHost();

    await act(() => result.current.printLabels([first]));

    expect(toast.error).toHaveBeenCalledWith(
      "La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.",
    );
    expect(labels.open).not.toHaveBeenCalled();
  });

  it("un pedido de otra empresa frena igual y no abre el modal", async () => {
    const foreign = buildOrderDetail({
      id: "o-9",
      orderNumber: "ORD-9",
      companyId: "another-company",
    });
    const { result } = renderHost(hostProps({ orders: [first, foreign] }));

    await act(() => result.current.printLabels([first, foreign]));

    expect(toast.error).toHaveBeenCalledWith(
      "La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.",
    );
    expect(labels.open).not.toHaveBeenCalled();
  });

  it("devuelve el modal en labelsDialog para que el cuerpo lo monte", () => {
    labels.dialog = <div data-testid="labels-dialog" />;

    const { result } = renderHost();

    expect(result.current.labelsDialog).toBe(labels.dialog);
  });

  describe("el modal de etiquetas no sobrevive al anfitrión (P2(c))", () => {
    it("cerrar el anfitrión (open pasa a false) → close", () => {
      const { rerender } = renderHost();

      expect(labels.close).not.toHaveBeenCalled();

      rerender(hostProps({ open: false }));

      expect(labels.close).toHaveBeenCalledTimes(1);
    });

    it("desmontar el cuerpo (el modal de Olva se cierra y lo quita) → close", () => {
      const { unmount } = renderHost();

      unmount();

      expect(labels.close).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["la guía", () => hostProps({ guideId: "guide-2" })],
      ["la empresa del anfitrión", () => hostProps({ companyId: "company-2" })],
    ])("cambiar %s → close", (_name, changed) => {
      const { rerender } = renderHost();

      rerender(changed());

      expect(labels.close).toHaveBeenCalledTimes(1);
    });

    it("cambiar la empresa de la sesión → close", () => {
      const { rerender } = renderHost();

      auth.current = { ...auth.current, company: { id: "company-2", name: "Otra Empresa" } };
      rerender(hostProps());

      expect(labels.close).toHaveBeenCalledTimes(1);
    });

    it("cambiar el usuario de la sesión → close", () => {
      const { rerender } = renderHost();

      auth.current = { ...auth.current, user: { id: "user-2" } };
      rerender(hostProps());

      expect(labels.close).toHaveBeenCalledTimes(1);
    });

    it("una recarga de los pedidos o de la guía (misma guía) no lo cierra, ni un re-render", () => {
      const { rerender } = renderHost();

      rerender(hostProps());
      rerender(
        hostProps({
          orders: [{ ...first, status: "EN_ENVIO" }, second],
          guide: buildGuide({ status: "DESPACHADA" }),
        }),
      );

      expect(labels.close).not.toHaveBeenCalled();
    });
  });
});
