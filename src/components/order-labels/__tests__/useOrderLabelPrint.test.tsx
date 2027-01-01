/**
 * FEAT-40 F5 — `useOrderLabelPrint()`, el hook por pantalla (plan-F5 Tarea 3; rulings P2(a) y P5; preflight m6(d)).
 * El modal se mockea: acá solo importa cuándo se monta, con qué pedido y cuándo se llama `onClose`.
 */
import type { ReactElement, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen } from "@testing-library/react";
import { tokenStore } from "@/lib/tokenStore";
import { fetchLabelTemplates } from "@/services/orderLabelsService";
import type { OrderLabelPrintDialogProps } from "../OrderLabelPrintDialog";
import { useOrderLabelPrint } from "../useOrderLabelPrint";

let mockAuth: { user: { id: string } | null; company: { id: string } | null } | null = null;

jest.mock("@/services/orderLabelsService", () => ({ fetchLabelTemplates: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth }) }));
jest.mock("../OrderLabelPrintDialog", () => ({
  OrderLabelPrintDialog: ({ orders, onClose, onTabChange }: OrderLabelPrintDialogProps) => (
    <div>
      <span>{orders.map((o) => o.orderNumber).join(",")}</span>
      <button onClick={onClose}>cerrar</button>
      <button onClick={() => onTabChange?.("despacho")}>a despacho</button>
      <button onClick={() => onTabChange?.("picking")}>a picking</button>
    </div>
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { user: { id: "u-1" }, company: { id: "co-1" } };
});
afterEach(() => {
  jest.restoreAllMocks();
  tokenStore.set(null);
});

it("open monta el modal, close lo desmonta y llama onClose una vez", async () => {
  const onClose = jest.fn();
  const { result } = renderHook(() => useOrderLabelPrint());
  expect(result.current.dialog).toBeNull();
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", onClose }));
  render(<>{result.current.dialog}</>);
  // El modal se carga con `next/dynamic`: llega en una microtarea, no en el mismo render.
  expect(await screen.findByText("ORD-1")).toBeInTheDocument();
  act(() => result.current.close());
  act(() => result.current.close());
  expect(result.current.dialog).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("open() monta el modal aunque las plantillas no hayan llegado", () => {
  // Las plantillas no las pide el hook sino el modal: con la sesión de «co-1» y el pedido de plantillas colgado, abrir igual monta.
  tokenStore.set("tok", JSON.stringify(["u-1", "co-1"]));
  jest.mocked(fetchLabelTemplates).mockReturnValue(new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useOrderLabelPrint(), { wrapper });
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
  expect(result.current.dialog).not.toBeNull();
  expect(result.current).not.toHaveProperty("enabled");
  expect(fetchLabelTemplates).not.toHaveBeenCalled();
});

it("abrir de nuevo monta un modal nuevo (clave distinta)", () => {
  const { result } = renderHook(() => useOrderLabelPrint());
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
  const first = (result.current.dialog as ReactElement).key;
  act(() => result.current.open({ orders: [{ id: "o-2", orderNumber: "ORD-2" }], initialTab: "despacho" }));
  expect((result.current.dialog as ReactElement).key).not.toBe(first);
});

it("abrir otro pedido con uno abierto llama una vez al onClose del anterior y muestra el nuevo (m6(d))", () => {
  const first = jest.fn();
  const second = jest.fn();
  const { result } = renderHook(() => useOrderLabelPrint());
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", onClose: first }));
  act(() => result.current.open({ orders: [{ id: "o-2", orderNumber: "ORD-2" }], initialTab: "despacho", onClose: second }));
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).not.toHaveBeenCalled();
  expect((result.current.dialog as ReactElement<OrderLabelPrintDialogProps>).props.orders).toEqual([{ id: "o-2", orderNumber: "ORD-2" }]);
  act(() => result.current.close());
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
});

it("el «Cerrar» del modal pasa por close: lo desmonta y llama onClose una vez", async () => {
  const onClose = jest.fn();
  function Host() {
    const labels = useOrderLabelPrint();
    return (
      <>
        <button onClick={() => labels.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", onClose })}>abrir</button>
        {labels.dialog}
      </>
    );
  }
  render(<Host />);
  act(() => screen.getByRole("button", { name: "abrir" }).click());
  expect(await screen.findByText("ORD-1")).toBeInTheDocument();
  act(() => screen.getByRole("button", { name: "cerrar" }).click());
  expect(screen.queryByText("ORD-1")).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("close es estable entre renders", () => {
  const { result, rerender } = renderHook(() => useOrderLabelPrint());
  const close = result.current.close;
  const open = result.current.open;
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
  rerender();
  expect(result.current.close).toBe(close);
  expect(result.current.open).toBe(open);
});

it.each([
  ["cambia la empresa", () => { mockAuth = { user: { id: "u-1" }, company: { id: "co-2" } }; }],
  ["cambia el usuario", () => { mockAuth = { user: { id: "u-2" }, company: { id: "co-1" } }; }],
  ["se cierra la sesión", () => { mockAuth = null; }],
])("si %s con el modal abierto, se cierra solo y llama onClose una vez (P2(a))", (_label, change) => {
  const onClose = jest.fn();
  const { result, rerender } = renderHook(() => useOrderLabelPrint());
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", onClose }));
  expect(result.current.dialog).not.toBeNull();
  change();
  rerender();
  expect(result.current.dialog).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender();
  act(() => result.current.close());
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("con la misma sesión, volver a renderizar no cierra el modal", () => {
  const onClose = jest.fn();
  const { result, rerender } = renderHook(() => useOrderLabelPrint());
  act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", onClose }));
  mockAuth = { user: { id: "u-1" }, company: { id: "co-1" } };
  rerender();
  expect(result.current.dialog).not.toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});

describe("currentTab: la pestaña que muestra el modal abierto (para que una pantalla sepa si reabrir Picking al recargar)", () => {
  it("null sin modal; la inicial al abrir; sigue los cambios de pestaña del modal; null al cerrar", async () => {
    const { result } = renderHook(() => useOrderLabelPrint());
    expect(result.current.currentTab()).toBeNull();
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
    expect(result.current.currentTab()).toBe("picking");
    const view = render(<>{result.current.dialog}</>);
    // El modal llega con `next/dynamic`: se espera a que esté antes de apretar sus botones.
    const toDespacho = await screen.findByRole("button", { name: "a despacho" });
    act(() => toDespacho.click());
    expect(result.current.currentTab()).toBe("despacho");
    act(() => screen.getByRole("button", { name: "a picking" }).click());
    expect(result.current.currentTab()).toBe("picking");
    view.unmount();
    act(() => result.current.close());
    expect(result.current.currentTab()).toBeNull();
  });

  it("abrir otro pedido toma su pestaña inicial, aunque el anterior estuviera en otra", async () => {
    const { result } = renderHook(() => useOrderLabelPrint());
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
    const view = render(<>{result.current.dialog}</>);
    const toDespacho = await screen.findByRole("button", { name: "a despacho" });
    act(() => toDespacho.click());
    view.unmount();
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
    expect(result.current.currentTab()).toBe("picking");
  });

  it("el «Cerrar» del modal y un cambio de sesión también la dejan en null", async () => {
    const { result, rerender } = renderHook(() => useOrderLabelPrint());
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "despacho" }));
    const view = render(<>{result.current.dialog}</>);
    const close = await screen.findByRole("button", { name: "cerrar" });
    act(() => close.click());
    view.unmount();
    expect(result.current.currentTab()).toBeNull();
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
    mockAuth = { user: { id: "u-1" }, company: { id: "co-2" } };
    rerender();
    expect(result.current.currentTab()).toBeNull();
  });

  it("es estable entre renders", () => {
    const { result, rerender } = renderHook(() => useOrderLabelPrint());
    const currentTab = result.current.currentTab;
    act(() => result.current.open({ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking" }));
    rerender();
    expect(result.current.currentTab).toBe(currentTab);
  });
});
