import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import type { OrderLabelPrintRequest } from "@/components/order-labels/types";
import GuideDetailsModal from "../GuideDetailsModal";

// FEAT-40 F5: el modal nuevo de etiquetas. Con `mockLabelsEnabled = false` (cada beforeEach) los tests de hoy cubren
// la ruta vieja sin cambios.
let mockLabelsEnabled = false;
let mockLabelsDialog: ReactNode = null;
/** La pestaña que muestra el modal de etiquetas (`currentTab()` del hook); null = sin modal. */
let mockLabelsTab: "picking" | "despacho" | null = null;
const mockOpenLabels = jest.fn();
const mockCloseLabels = jest.fn();
jest.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => ({ enabled: mockLabelsEnabled, open: mockOpenLabels, close: mockCloseLabels, dialog: mockLabelsDialog, currentTab: () => mockLabelsTab }),
}));
const lastLabelsRequest = () => mockOpenLabels.mock.calls.at(-1)![0] as OrderLabelPrintRequest;

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/shalom/SendToShalomModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("qrcode", () => ({ toDataURL: jest.fn().mockResolvedValue("data:image/png;base64,qr") }));
jest.mock("jsbarcode", () => jest.fn());

const guide = {
  id: "guide-1",
  companyId: "company-1",
  guideNumber: "GE-1",
  storeId: "store-1",
  courierName: "COURIER MIKE",
  orderIds: ["order-1", "order-2"],
  status: "APROBADA",
  created_at: "2026-12-07T12:00:00Z",
  updated_at: "2026-12-07T12:00:00Z",
};
const receipt = (id: string, orderNumber: string) => ({
  id,
  orderId: id,
  companyId: "company-1",
  orderNumber,
  status: "EN_ENVIO",
  createdAt: "2026-12-06T12:00:00Z",
  salesChannel: "WEB",
  deliveryType: "DOMICILIO",
  customer: { fullName: `Cliente ${orderNumber}`, phoneNumber: "999999999", address: "Jr Uno 1" },
  payments: [],
  items: [{ productName: "Panetón", sku: "P1", quantity: 2, unitPrice: 20, subtotal: 40, discountAmount: 0 }],
  totals: {
    productsTotal: 40, taxTotal: 0, shippingTotal: 10, discountTotal: 0,
    grandTotal: 50, totalPaid: 0, pendingAmount: 50,
  },
});

function setup() {
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("shipping-guides")) return { data: guide };
    const id = u.includes("order-2") ? "order-2" : "order-1";
    if (u.endsWith("/receipt")) return { data: receipt(id, id === "order-1" ? "ORD-1" : "ORD-2") };
    return { data: { id, storeId: "store-1", courier: null, status: "EN_ENVIO", callbackAt: null } };
  });
  return render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
}
function popup() {
  const html: string[] = [];
  const win = {
    document: {
      write: jest.fn((v: string) => html.push(v)),
      open: jest.fn(),
      close: jest.fn(),
      createElement: jest.fn(() => ({ textContent: "" })),
      head: { appendChild: jest.fn((node: { textContent: string }) => html.push(node.textContent)) },
      querySelectorAll: jest.fn(() => []),
    },
    onload: null as null | (() => void),
    focus: jest.fn(),
    print: jest.fn(),
    close: jest.fn(),
    closed: false,
  };
  const open = jest.spyOn(window, "open").mockReturnValue(win as unknown as Window);
  return { html, win, open };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLabelsEnabled = false;
  mockLabelsDialog = null;
  mockLabelsTab = null;
  jest.mocked(useAuth).mockReturnValue({
    auth: {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: "company-1", name: "AMA SAC", cuit: "20600000000", stores: [{ id: "store-1", name: "Central" }] },
    },
  } as unknown as ReturnType<typeof useAuth>);
});
afterEach(() => jest.restoreAllMocks());

const button = () => screen.findByRole("button", { name: "Imprimir etiquetas" });

test("el botón va justo antes de «Exportar Excel»", async () => {
  setup();
  const names = [...(await button()).parentElement!.querySelectorAll("button")].map((b) => b.textContent);
  expect(names.indexOf("Imprimir etiquetas")).toBe(names.indexOf("Exportar Excel") - 1);
});

test("sin pedidos marcados avisa y no abre ventana", async () => {
  setup();
  const { open } = popup();
  fireEvent.click(await button());
  expect(toast.warning).toHaveBeenCalledWith("Selecciona al menos un pedido para imprimir");
  expect(open).not.toHaveBeenCalled();
});

test("una etiqueta por pedido marcado, con courier de la guía y sin líneas de relleno en lo que falta", async () => {
  setup();
  const { html, win } = popup();
  await button();
  fireEvent.click(screen.getByText("Seleccionar todos").previousElementSibling!);
  fireEvent.click(await button());
  await waitFor(() => expect(win.onload).not.toBeNull());
  win.onload!();
  const out = html.join("");
  // FEAT-40 auditoría #78: lo que falta no se imprime (ni «Código: -», ni «Entrega: -», ni «Ref: -», ni «Tel/DNI: -»).
  expect(out).not.toContain('class="tracking-section"');
  expect(out).not.toMatch(/class="tracking-value">-</);
  expect(out).not.toMatch(/Entrega:|<b>Ref:<\/b>|<b>DNI:<\/b>|<b>-<\/b>/);
  expect(out).toContain("<b>Tel:</b> 999999999");
    expect(html[html.length - 1]).toContain("size: 100mm 150mm");
  expect(out.match(/class="label-page"/g)).toHaveLength(2);
  expect(out.match(/page-break-after: always/g)).toHaveLength(1);
  // FEAT-40 F0: el encabezado es la marca de la tienda del pedido, sin razón social ni RUC.
  expect(out.match(/<div class="company-name">Central<\/div>/g)).toHaveLength(2);
  expect(out).not.toContain("AMA SAC");
  expect(out).not.toContain("RUC ");
  for (const text of ["ORD-1", "ORD-2", "COURIER MIKE", "Almacén<br/><b>Central</b>"]) {
    expect(out).toContain(text);
  }
  expect(win.print).toHaveBeenCalledTimes(1);
});

describe("FEAT-40 F5 · modal nuevo", () => {
  const RELOADED = "La guía se actualizó. Vuelve a abrir la vista previa para imprimir.";
  const SHIPPING = "Imprimir etiqueta de envío";
  // Tres pedidos para ver el orden de la pantalla; el courier de la guía va como pista (P6).
  const guide3 = { ...guide, courierId: "courier-mike", orderIds: ["order-1", "order-2", "order-3"] };
  const props = { open: true, guideId: "guide-1", onClose: jest.fn() };
  const sessionOf = (companyId: string, accessToken = "token") =>
    ({
      auth: {
        accessToken,
        user: { id: "user-1" },
        company: { id: companyId, name: "AMA SAC", cuit: "20600000000", stores: [{ id: "store-1", name: "Central" }] },
      },
    }) as unknown as ReturnType<typeof useAuth>;
  const hint = { courierId: "courier-mike", courier: "COURIER MIKE" };

  beforeEach(() => {
    mockLabelsEnabled = true;
    mockCloseLabels.mockReset();
  });

  async function openGuide(guideData: Record<string, unknown> = guide3) {
    jest.mocked(axios.get).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("shipping-guides")) return { data: guideData };
      const id = u.match(/order-\d/)![0];
      return { data: receipt(id, `ORD-${id.slice(-1)}`) };
    });
    const view = render(<GuideDetailsModal {...props} />);
    await screen.findByText(`ORD-${(guideData.orderIds as string[]).length}`);
    return view;
  }
  const selectOrder = (orderNumber: string) =>
    fireEvent.click(within(screen.getByText(orderNumber).closest(".gap-3") as HTMLElement).getByRole("checkbox"));
  /** Abre el modal de etiquetas en la pestaña pedida y devuelve su pedido. */
  async function openLabelsOn(tab: "picking" | "despacho") {
    const view = await openGuide();
    if (tab === "picking") {
      selectOrder("ORD-2");
      fireEvent.click(screen.getByRole("button", { name: "Imprimir etiquetas" }));
    } else {
      fireEvent.click(screen.getByRole("button", { name: SHIPPING }));
    }
    const req = lastLabelsRequest();
    expect(req.initialTab).toBe(tab);
    mockCloseLabels.mockClear();
    return { view, req };
  }
  /** Una recarga de la misma guía: el token se renueva (`readScope` lo incluye) y la guía se vuelve a leer. */
  async function renewToken(view: ReturnType<typeof render>) {
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-1", "token-2"));
    view.rerender(<GuideDetailsModal {...props} />);
    expect(screen.queryByText("ORD-3")).not.toBeInTheDocument();
    await screen.findByText("ORD-3");
  }
  const headerReads = () =>
    jest.mocked(axios.get).mock.calls.filter(([url]) => /\/order-header\/manual\/order-\d$/.test(String(url)));

  it("«Imprimir etiquetas»: Picking con los pedidos marcados en el orden de la pantalla, sin ganchos", async () => {
    const { open } = popup();
    await openGuide();
    selectOrder("ORD-3");
    selectOrder("ORD-1");
    fireEvent.click(screen.getByRole("button", { name: "Imprimir etiquetas" }));
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    const req = lastLabelsRequest();
    expect(req).toMatchObject({
      initialTab: "picking",
      orders: [
        { id: "order-1", orderNumber: "ORD-1", ...hint },
        { id: "order-3", orderNumber: "ORD-3", ...hint },
      ],
    });
    expect(req.orders).toHaveLength(2);
    expect([req.beforePrint, req.afterPrint, req.afterPrintConfirm]).toEqual([undefined, undefined, undefined]);
    // P2(d): el alcance de impresión de la guía (epoch + alcance).
    expect(req.isCurrent!()).toBe(true);
    // Ni la ruta vieja (ventana y lectura de cada pedido) ni cambios de estado.
    expect(open).not.toHaveBeenCalled();
    expect(headerReads()).toHaveLength(0);
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("rótulo: Despacho con todos los pedidos de la guía, sin ventana emergente", async () => {
    const { open } = popup();
    await openGuide();
    selectOrder("ORD-2");
    fireEvent.click(screen.getByRole("button", { name: /Imprimir etiqueta de (despacho|envío)/ }));
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    const req = lastLabelsRequest();
    expect(req.initialTab).toBe("despacho");
    expect(req.orders).toHaveLength(guide3.orderIds.length);
    expect(req).toMatchObject({
      orders: [
        { id: "order-1", orderNumber: "ORD-1", ...hint },
        { id: "order-2", orderNumber: "ORD-2", ...hint },
        { id: "order-3", orderNumber: "ORD-3", ...hint },
      ],
    });
    // Sin ganchos ni `isCurrent`: una recarga de la guía no lo deja sin imprimir.
    expect([req.isCurrent, req.beforePrint, req.afterPrint, req.afterPrintConfirm]).toEqual([undefined, undefined, undefined, undefined]);
    expect(open).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("sin selección sigue el aviso de hoy", async () => {
    const { open } = popup();
    await openGuide();
    fireEvent.click(screen.getByRole("button", { name: "Imprimir etiquetas" }));
    expect(toast.warning).toHaveBeenCalledWith("Selecciona al menos un pedido para imprimir");
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("P6: guía CREADA sin courierId → la pista lleva el nombre del courier y courierId null en cada pedido", async () => {
    await openGuide({ ...guide3, status: "CREADA", courierId: null });
    fireEvent.click(screen.getByRole("button", { name: SHIPPING }));
    expect(lastLabelsRequest().orders).toEqual([1, 2, 3].map((n) => ({
      id: `order-${n}`, orderNumber: `ORD-${n}`, courierId: null, courier: "COURIER MIKE",
    })));
    fireEvent.click(screen.getByText("Seleccionar todos").previousElementSibling!);
    fireEvent.click(screen.getByRole("button", { name: "Imprimir etiquetas" }));
    expect(lastLabelsRequest().orders.map((o) => [o.courierId, o.courier])).toEqual(
      [1, 2, 3].map(() => [null, "COURIER MIKE"]),
    );
  });

  it("bandera apagada: el rótulo abre la ventana de hoy y no el modal nuevo", async () => {
    mockLabelsEnabled = false;
    const { open } = popup();
    await openGuide();
    fireEvent.click(screen.getByRole("button", { name: SHIPPING }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(mockOpenLabels).not.toHaveBeenCalled();
  });

  it.each([
    ["cerrar el detalle de guía", "picking", { open: false }],
    ["cerrar el detalle de guía", "despacho", { open: false }],
    ["cambiar de guía", "picking", { guideId: "guide-2" }],
    ["cambiar de guía", "despacho", { guideId: "guide-2" }],
  ] as const)("%s con %s abierto → close una vez, sin aviso; un re-render sin cambios no lo cierra", async (_name, tab, change) => {
    const { view, req } = await openLabelsOn(tab);
    view.rerender(<GuideDetailsModal {...props} />);
    selectOrder("ORD-1");
    expect(mockCloseLabels).not.toHaveBeenCalled();
    jest.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
    view.rerender(<GuideDetailsModal {...props} {...change} />);
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    if (tab === "picking") expect(req.isCurrent!()).toBe(false);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("«Cerrar» del detalle de guía con Picking abierto → close, sin el aviso de recarga", async () => {
    await openLabelsOn("picking");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(mockCloseLabels).toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it.each(["picking", "despacho"] as const)("cambio de empresa con %s abierto → close una vez, sin aviso", async (tab) => {
    const { view, req } = await openLabelsOn(tab);
    if (tab === "picking") expect(req.isCurrent!()).toBe(true);
    jest.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-2"));
    view.rerender(<GuideDetailsModal {...props} />);
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    if (tab === "picking") expect(req.isCurrent!()).toBe(false);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("recarga de la misma guía con Picking abierto: lo vuelve a abrir en Picking con los mismos pedidos y un isCurrent nuevo, sin aviso", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "picking";
    // Como el hook real: `close` llama al `onClose` del pedido abierto (libera la operación).
    mockCloseLabels.mockImplementation(() => req.onClose?.());
    await renewToken(view);
    await waitFor(() => expect(mockOpenLabels).toHaveBeenCalledTimes(2));
    const fresh = lastLabelsRequest();
    // Armado como lo arma «Imprimir etiquetas»: los pedidos que tenía (la recarga limpia la selección), con la pista del
    // courier y el alcance de impresión de la guía recargada.
    expect(fresh).not.toBe(req);
    expect(fresh).toMatchObject({ initialTab: "picking", orders: [{ id: "order-2", orderNumber: "ORD-2", ...hint }] });
    expect(fresh.orders).toHaveLength(1);
    expect([fresh.beforePrint, fresh.afterPrint, fresh.afterPrintConfirm]).toEqual([undefined, undefined, undefined]);
    expect(req.isCurrent!()).toBe(false);
    expect(fresh.isCurrent!()).toBe(true);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
    // Una recarga más vuelve a abrirlo: la cuenta sigue con el pedido nuevo.
    mockCloseLabels.mockImplementation(() => fresh.onClose?.());
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-1", "token-3"));
    view.rerender(<GuideDetailsModal {...props} />);
    await screen.findByText("ORD-3");
    await waitFor(() => expect(mockOpenLabels).toHaveBeenCalledTimes(3));
    expect(fresh.isCurrent!()).toBe(false);
    expect(lastLabelsRequest().isCurrent!()).toBe(true);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("recarga de la misma guía con el modal de «Imprimir etiquetas» ya en la pestaña Despacho: lo vuelve a abrir en Despacho con un isCurrent nuevo, sin aviso", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "despacho";
    await renewToken(view);
    await waitFor(() => expect(mockOpenLabels).toHaveBeenCalledTimes(2));
    const fresh = lastLabelsRequest();
    expect(fresh).toMatchObject({ initialTab: "despacho", orders: [{ id: "order-2", orderNumber: "ORD-2", ...hint }] });
    expect(fresh.orders).toHaveLength(1);
    expect(req.isCurrent!()).toBe(false);
    expect(fresh.isCurrent!()).toBe(true);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("recarga en Despacho del modal de «Imprimir etiquetas» que ya no se puede armar → se cierra con el aviso de hoy", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "despacho";
    mockCloseLabels.mockImplementation(() => req.onClose?.());
    mockLabelsEnabled = false;
    await renewToken(view);
    await waitFor(() => expect(mockCloseLabels).toHaveBeenCalledTimes(1));
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it("recarga con Picking abierto y un pedido que ya no está en la guía: no se arma el mismo pedido → se cierra con el aviso de hoy", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "picking";
    mockCloseLabels.mockImplementation(() => req.onClose?.());
    const impl = jest.mocked(axios.get).getMockImplementation()!;
    jest.mocked(axios.get).mockImplementation(async (url, config) => {
      if (String(url).includes("shipping-guides")) return { data: { ...guide3, orderIds: ["order-1", "order-3"] } };
      return impl(url, config);
    });
    await renewToken(view);
    await waitFor(() => expect(mockCloseLabels).toHaveBeenCalledTimes(1));
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it("recarga con Picking abierto y la bandera ya apagada → se cierra con el aviso de hoy", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "picking";
    mockCloseLabels.mockImplementation(() => req.onClose?.());
    mockLabelsEnabled = false;
    await renewToken(view);
    await waitFor(() => expect(mockCloseLabels).toHaveBeenCalledTimes(1));
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it("recarga con Picking abierto que falla (la guía no cargó) → se cierra con el aviso de hoy, recién al fallar", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "picking";
    mockCloseLabels.mockImplementation(() => req.onClose?.());
    let fail!: (error: unknown) => void;
    jest.mocked(axios.get).mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-1", "token-2"));
    view.rerender(<GuideDetailsModal {...props} />);
    // Mientras recarga, el modal de etiquetas sigue abierto (se espera lo recargado).
    expect(mockCloseLabels).not.toHaveBeenCalled();
    await act(async () => fail(new Error("red")));
    expect(toast.error).toHaveBeenCalledWith("No se pudo cargar la información de la guía");
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it("si el modal de etiquetas se cierra con «Los pedidos cambiaron…» mientras la guía recarga, al terminar no se reabre ni avisa (sin bucle)", async () => {
    const { view, req } = await openLabelsOn("picking");
    mockLabelsTab = "picking";
    const impl = jest.mocked(axios.get).getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    jest.mocked(axios.get).mockImplementation((url, config) => gate.then(() => impl(url, config)));
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-1", "token-2"));
    view.rerender(<GuideDetailsModal {...props} />);
    await waitFor(() => expect(req.isCurrent!()).toBe(false));
    // Un clic en «Imprimir» en esa ventana: el modal avisa y se cierra por su camino normal (el hook llama a onClose).
    act(() => req.onClose!());
    await act(async () => release());
    await screen.findByText("ORD-3");
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("recarga de la misma guía con el rótulo abierto: no lo cierra ni avisa", async () => {
    const { view } = await openLabelsOn("despacho");
    await renewToken(view);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("recarga con el rótulo abierto y el usuario en Picking: tampoco lo cierra ni lo reabre (no tiene isCurrent)", async () => {
    const { view } = await openLabelsOn("despacho");
    mockLabelsTab = "picking";
    await renewToken(view);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("Picking ya cerrado por el usuario: una recarga después no vuelve a cerrar ni avisa", async () => {
    const { view, req } = await openLabelsOn("picking");
    act(() => req.onClose!());
    await renewToken(view);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("el modal de etiquetas va fuera del contenido: la recarga, el error y el cierre de la guía no lo desmontan", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockLabelsDialog = <div data-testid="labels-dialog" />;
    const view = await openGuide();
    const node = screen.getByTestId("labels-dialog");
    let fail!: (error: unknown) => void;
    jest.mocked(axios.get).mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    jest.mocked(useAuth).mockReturnValue(sessionOf("company-1", "token-2"));
    view.rerender(<GuideDetailsModal {...props} />);
    expect(screen.queryByText("ORD-3")).not.toBeInTheDocument();
    expect(screen.getByTestId("labels-dialog")).toBe(node);
    await act(async () => fail(new Error("red")));
    expect(toast.error).toHaveBeenCalledWith("No se pudo cargar la información de la guía");
    expect(screen.getByTestId("labels-dialog")).toBe(node);
    view.rerender(<GuideDetailsModal {...props} open={false} />);
    expect(screen.queryByText("Detalles de Guía")).not.toBeInTheDocument();
    expect(screen.getByTestId("labels-dialog")).toBe(node);
  });
});
