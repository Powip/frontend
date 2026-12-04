/**
 * FEAT-39 T5 — «Liquidación correcta» en el front:
 * - KPIs «Costos courier (pendientes)» y «Neto por cobrar»; «según tarifa» / «faltan tarifas» bajo Costos.
 * - Modal: por pedido, cobrado al cliente, costo del courier (editable, con badge) y margen; «+1 intento» / «−1»;
 *   «Envío cobrado a clientes», «Margen envío», «Rinde todo el COD» / «Flete por pagar» y «Cómo cobra su tarifa».
 * - Costo, margen e historial solo con Finanzas o VIEW_SHIPPING_COSTS; un ms-courier anterior no rompe nada.
 */
import { randomUUID } from "node:crypto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { GuideLiquidation, LiquidationKpis } from "@/services/courierLiquidationsService";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { soles } from "../liquidationFormat";
import { detail, guide, order, overview } from "./fixtures";

const service = {
  getLiquidationOverview: jest.fn(),
  getLiquidationDetail: jest.fn(),
  setChargeType: jest.fn(),
  changeFailedAttempts: jest.fn(),
  setOrderCourierCost: jest.fn(),
};
jest.mock("@/services/courierLiquidationsService", () => {
  const actual = jest.requireActual("@/services/courierLiquidationsService");
  return {
    ...actual,
    getLiquidationOverview: (...args: unknown[]) => service.getLiquidationOverview(...args),
    getLiquidationDetail: (...args: unknown[]) => service.getLiquidationDetail(...args),
    setChargeType: (...args: unknown[]) => service.setChargeType(...args),
    changeFailedAttempts: (...args: unknown[]) => service.changeFailedAttempts(...args),
    setOrderCourierCost: (...args: unknown[]) => service.setOrderCourierCost(...args),
  };
});
const getShippingCostHistory = jest.fn();
jest.mock("@/api/Ventas", () => ({ getShippingCostHistory: (...args: unknown[]) => getShippingCostHistory(...args) }));
const listCompanyUsers = jest.fn();
jest.mock("@/services/userService", () => ({ listCompanyUsers: (...args: unknown[]) => listCompanyUsers(...args) }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1", name: "Octa", surname: "Admin" } } }),
}));
const downloadPdf = jest.fn();
jest.mock("@/hooks/usePdfDownload", () => ({
  usePdfDownload: () => (...args: unknown[]) => downloadPdf(...args),
  useReportAuthor: () => "Tester",
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
const toast = { success: jest.fn(), error: jest.fn() };
jest.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a) } }));

beforeAll(() => {
  // jsdom 20 no trae crypto.randomUUID (el modal lo usa para el requestId del pago).
  if (typeof globalThis.crypto.randomUUID !== "function") Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
  Element.prototype.scrollIntoView = jest.fn();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
});
beforeEach(() => {
  jest.clearAllMocks();
  downloadPdf.mockResolvedValue(undefined);
});

function renderView(permissions: { canSeeShippingCosts?: boolean; canEditShippingCosts?: boolean } = { canSeeShippingCosts: true, canEditShippingCosts: true }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<LiquidacionesCourierView companyId="company-1" {...permissions} />, { wrapper });
}

const T5_GUIDE: Partial<GuideLiquidation> = {
  codBruto: 234,
  codNeto: 234,
  costs: { entregas: 72, entregaReasignada: 0, fallos: 0, comision: 0, almacenaje: 0, retorno: 0, otros: 0, total: 72 },
  neto: 162,
  saldo: 162,
  costCollection: "DESCUENTA",
  codARendir: 162,
  fletePorPagar: null,
  envioCobradoClientes: 32,
  margenEnvio: -40,
  costsStatus: "tarifa",
  newRejectionRules: true,
  chargeTypeFromProfile: false,
};
const t5Orders = () => [
  order({ shippingCharged: 8, courierCost: 12, courierCostKind: "estimado", shippingMargin: -4, failedAttempts: 0, extraFailedAttempts: 0 }),
  order({
    orderId: "o2",
    orderNumber: "ORD-2",
    bucket: "fallido",
    status: "RECHAZADO",
    cobrar: 0,
    shippingCharged: 0,
    courierCost: null,
    courierCostKind: "sin_tarifa",
    shippingMargin: null,
    failedAttempts: 2,
    extraFailedAttempts: 1,
  }),
  order({ orderId: "o3", orderNumber: "ORD-3", shippingCharged: 10, courierCost: 9, courierCostKind: "real", shippingMargin: 1, failedAttempts: 0, extraFailedAttempts: 0 }),
];

async function openGuide(g: GuideLiquidation, orders = t5Orders(), permissions?: Parameters<typeof renderView>[0]) {
  service.getLiquidationOverview.mockResolvedValue(overview([g]));
  service.getLiquidationDetail.mockResolvedValue(detail(g, { orders }));
  const user = userEvent.setup();
  renderView(permissions);
  // Una guía cerrada se abre con «Ver»; el resto, con «$ Gestionar».
  await user.click(await screen.findByRole("button", { name: /Gestionar|^Ver$/ }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText(/Gestión de Cobro — GU-001/);
  return { user, dialog };
}
const rowOf = (dialog: HTMLElement, orderNumber: string) => within(dialog).getByRole("cell", { name: new RegExp(`^${orderNumber}`) }).closest("tr") as HTMLElement;

describe("Liquidaciones: KPIs y columna Costos", () => {
  const kpis = (over: Partial<LiquidationKpis>) => ({ ...overview([]).kpis, ...over });

  it("muestra «Costos courier (pendientes)» calculados con la tarifa y «Neto por cobrar»", async () => {
    service.getLiquidationOverview.mockResolvedValue({
      ...overview([guide(T5_GUIDE)]),
      kpis: kpis({ costosPendientes: { monto: 72, guias: 1, faltanTarifas: 0 }, netoPorCobrar: { monto: 162, guias: 1 } }),
    });
    renderView();
    const costs = (await screen.findByText("Costos courier (pendientes)")).parentElement as HTMLElement;
    expect(within(costs).getByText(soles(72))).toBeInTheDocument();
    expect(within(costs).getByText("calculados con la tarifa")).toBeInTheDocument();
    const net = screen.getByText("Neto por cobrar").parentElement as HTMLElement;
    expect(within(net).getByText(soles(162))).toBeInTheDocument();
    expect(within(net).getByText("1 guía")).toBeInTheDocument();
    expect(screen.getByText("según tarifa")).toBeInTheDocument();
  });

  it("con guías sin tarifa lo avisa en el KPI y bajo Costos", async () => {
    service.getLiquidationOverview.mockResolvedValue({
      ...overview([guide({ ...T5_GUIDE, costsStatus: "faltan" })]),
      kpis: kpis({ costosPendientes: { monto: 72, guias: 3, faltanTarifas: 2 }, netoPorCobrar: { monto: 0, guias: 0 } }),
    });
    renderView();
    expect(await screen.findByText("2 guías con faltantes")).toBeInTheDocument();
    expect(screen.getByText("faltan tarifas")).toBeInTheDocument();
  });

  it("un ms-courier anterior (sin los campos nuevos) se ve como hoy", async () => {
    service.getLiquidationOverview.mockResolvedValue(overview([guide()]));
    renderView();
    expect(await screen.findByText("GU-001")).toBeInTheDocument();
    expect(screen.queryByText("Costos courier (pendientes)")).not.toBeInTheDocument();
    expect(screen.queryByText("Neto por cobrar")).not.toBeInTheDocument();
    expect(screen.queryByText("según tarifa")).not.toBeInTheDocument();
    expect(screen.queryByText("faltan tarifas")).not.toBeInTheDocument();
  });
});

describe("Modal: envío por pedido", () => {
  it("muestra por cobrar, cobrado al cliente, costo con su badge y margen (rojo si es negativo)", async () => {
    const { dialog } = await openGuide(guide(T5_GUIDE));
    expect(within(dialog).getByRole("columnheader", { name: "Cobrado al cliente (envío)" })).toBeInTheDocument();
    const first = rowOf(dialog, "ORD-1");
    expect(within(first).getByText(soles(50))).toBeInTheDocument(); // por cobrar
    expect(within(first).getByText(soles(8))).toBeInTheDocument(); // envío cobrado
    expect(within(first).getByRole("textbox", { name: "Costo courier de ORD-1" })).toHaveValue("12.00");
    expect(within(first).getByText("estimado")).toBeInTheDocument();
    expect(within(first).getByText(`−${soles(4)}`)).toHaveClass("text-[#dc2626]");

    const rejected = rowOf(dialog, "ORD-2");
    expect(within(rejected).getByText("no cobró")).toBeInTheDocument();
    expect(within(rejected).getByText("(rechazó)")).toBeInTheDocument();
    expect(within(rejected).getByText("sin tarifa")).toBeInTheDocument();
    expect(within(rejected).getByText("2 intentos fallidos")).toBeInTheDocument();
    expect(within(rejected).getByRole("cell", { name: "—" })).toBeInTheDocument(); // margen sin costo
    expect(within(dialog).getByText(/Hay pedidos sin tarifa del courier/)).toBeInTheDocument();

    expect(within(rowOf(dialog, "ORD-3")).getByText("real")).toBeInTheDocument();
  });

  it("guarda el costo escrito (Enter), vacío vuelve al calculado y rechaza montos inválidos", async () => {
    const g = guide(T5_GUIDE);
    const saved = t5Orders();
    saved[0] = { ...saved[0], courierCost: 15.5, courierCostKind: "estimado", shippingMargin: -7.5 };
    service.setOrderCourierCost.mockResolvedValue(detail(g, { orders: saved }));
    const { user, dialog } = await openGuide(g);
    const input = within(dialog).getByRole("textbox", { name: "Costo courier de ORD-1" });

    await user.clear(input);
    await user.type(input, "15.5{Enter}");
    await waitFor(() => expect(service.setOrderCourierCost).toHaveBeenCalledWith("company-1", "g1", "o1", 15.5));
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Costo courier de ORD-1" })).toHaveValue("15.50"));

    for (const bad of ["-3", "1.234", "abc"]) {
      const field = within(dialog).getByRole("textbox", { name: "Costo courier de ORD-1" });
      await user.clear(field);
      await user.type(field, `${bad}{Enter}`);
      expect(toast.error).toHaveBeenLastCalledWith("El costo debe ser un monto de 0 o más, con hasta 2 decimales.");
      expect(field).toHaveValue("15.50");
    }
    expect(service.setOrderCourierCost).toHaveBeenCalledTimes(1);

    const field = within(dialog).getByRole("textbox", { name: "Costo courier de ORD-1" });
    await user.clear(field);
    await user.tab();
    await waitFor(() => expect(service.setOrderCourierCost).toHaveBeenLastCalledWith("company-1", "g1", "o1", null));
  });

  it("sin pedido sin tarifa no hay aviso; el que no tiene costo se puede escribir", async () => {
    const g = guide(T5_GUIDE);
    service.setOrderCourierCost.mockResolvedValue(detail(g, { orders: t5Orders() }));
    const { user, dialog } = await openGuide(g);
    const input = within(dialog).getByRole("textbox", { name: "Costo courier de ORD-2" });
    expect(input).toHaveValue("");
    await user.type(input, "0{Enter}");
    await waitFor(() => expect(service.setOrderCourierCost).toHaveBeenCalledWith("company-1", "g1", "o2", 0));
  });

  it("«+1 intento» y «−1» (solo los sumados a mano)", async () => {
    const g = guide(T5_GUIDE);
    service.changeFailedAttempts.mockResolvedValue(detail(g, { orders: t5Orders() }));
    const { user, dialog } = await openGuide(g);
    expect(within(dialog).getByRole("button", { name: "Quitar un intento fallido a ORD-1" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Sumar un intento fallido a ORD-1" }));
    await waitFor(() => expect(service.changeFailedAttempts).toHaveBeenCalledWith("company-1", "g1", "o1", 1));
    await user.click(within(dialog).getByRole("button", { name: "Quitar un intento fallido a ORD-2" }));
    await waitFor(() => expect(service.changeFailedAttempts).toHaveBeenLastCalledWith("company-1", "g1", "o2", -1));
  });

  it("guía liquidada: costo e intentos de solo lectura", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, status: "liquidado", saldo: 0, cobrado: 162 }));
    const first = rowOf(dialog, "ORD-1");
    expect(within(first).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(first).getByText(soles(12))).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Sumar un intento fallido/ })).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-2")).getByText("2 intentos fallidos")).toBeInTheDocument();
  });

  it("sin VIEW_SHIPPING_COSTS ni Finanzas no ve costo, margen ni historial", async () => {
    const { dialog } = await openGuide(guide(T5_GUIDE), t5Orders(), { canSeeShippingCosts: false, canEditShippingCosts: true });
    expect(within(dialog).getByRole("columnheader", { name: "Cobrado al cliente (envío)" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("columnheader", { name: "Costo courier" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("columnheader", { name: "Margen" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Historial del costo/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Margen envío")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Envío cobrado a clientes")).toBeInTheDocument();
    // Los intentos no son un costo: se siguen editando con el permiso de liquidaciones.
    expect(within(dialog).getByRole("button", { name: "Sumar un intento fallido a ORD-1" })).toBeInTheDocument();
  });

  it("sin el permiso de liquidaciones ve el costo pero no lo edita", async () => {
    const { dialog } = await openGuide(guide(T5_GUIDE), t5Orders(), { canSeeShippingCosts: true, canEditShippingCosts: false });
    expect(within(rowOf(dialog, "ORD-1")).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Sumar un intento fallido/ })).not.toBeInTheDocument();
  });

  it("historial del costo: quién y cuándo, con «un usuario» si no se sabe", async () => {
    getShippingCostHistory.mockResolvedValue([
      { field: "estimatedCost", oldValue: 8, newValue: 12, source: "MANUAL", actorId: "u2", origin: "LIQUIDACION", createdAt: "2026-12-04T15:30:00.000Z" },
      { field: "estimatedCost", oldValue: null, newValue: 8, source: "MANUAL", actorId: null, origin: "GUIA", createdAt: "2026-12-03T15:30:00.000Z" },
      { field: "realCost", oldValue: 12, newValue: 13, source: null, actorId: "u1", origin: "PAGO", createdAt: "2026-12-05T15:30:00.000Z" },
    ]);
    listCompanyUsers.mockResolvedValue([{ id: "u2", name: "Ana", surname: "Ruiz" }]);
    const { user, dialog } = await openGuide(guide(T5_GUIDE));
    await user.click(within(dialog).getByRole("button", { name: "Historial del costo de ORD-1" }));
    expect(getShippingCostHistory).toHaveBeenCalledWith("o1", expect.anything());
    expect(await screen.findByText("Ana Ruiz")).toBeInTheDocument();
    expect(screen.getByText(`Costo estimado: ${soles(8)} → ${soles(12)} · en Liquidaciones`)).toBeInTheDocument();
    expect(screen.getByText("un usuario")).toBeInTheDocument();
    expect(screen.getByText("Octa Admin")).toBeInTheDocument();
    expect(listCompanyUsers).toHaveBeenCalledWith("company-1", expect.anything());
  });

  it("historial vacío o con los usuarios sin leer", async () => {
    getShippingCostHistory.mockResolvedValueOnce([]);
    const { user, dialog } = await openGuide(guide(T5_GUIDE));
    await user.click(within(dialog).getByRole("button", { name: "Historial del costo de ORD-3" }));
    expect(await screen.findByText("Sin ediciones registradas.")).toBeInTheDocument();
    expect(listCompanyUsers).not.toHaveBeenCalled();
  });

  it("un ms-courier anterior no trae la tabla ni el selector de cobro", async () => {
    const { dialog } = await openGuide(guide(), [order(), order({ orderId: "o2", orderNumber: "ORD-2" })]);
    expect(within(dialog).queryByText("Envío por pedido")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("combobox", { name: "Cómo cobra su tarifa" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Envío cobrado a clientes")).not.toBeInTheDocument();
  });
});

describe("Modal: resumen y «Cómo cobra su tarifa»", () => {
  it("tipo A que descuenta: «Neto a cobrar», envío cobrado y margen", async () => {
    const { dialog } = await openGuide(guide(T5_GUIDE));
    expect(within(dialog).getByText(`Neto a cobrar: ${soles(162)}`)).toBeInTheDocument();
    const charged = within(dialog).getByText("Envío cobrado a clientes").parentElement as HTMLElement;
    expect(within(charged).getByText(soles(32))).toBeInTheDocument();
    const margin = within(dialog).getByText("Margen envío").parentElement as HTMLElement;
    expect(within(margin).getByText(`−${soles(40)}`)).toBeInTheDocument();
  });

  it("tipo A que la cobra aparte: rinde todo el COD y el negocio paga el flete", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, costCollection: "APARTE", codARendir: 234, fletePorPagar: 72 }));
    expect(within(dialog).getByText(`Rinde todo el COD: ${soles(234)}`)).toBeInTheDocument();
    expect(within(dialog).getByText(`Flete por pagar: ${soles(72)}`)).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Neto a cobrar:/)).not.toBeInTheDocument();
  });

  it("margen sin costo de algún pedido se ve «—»", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, margenEnvio: null }));
    const margin = within(dialog).getByText("Margen envío").parentElement as HTMLElement;
    expect(within(margin).getByText("—")).toBeInTheDocument();
  });

  it("en «Gestionar» se elige cómo cobra su tarifa (solo con tipo A)", async () => {
    const g = guide(T5_GUIDE);
    service.setChargeType.mockResolvedValue(detail({ ...g, costCollection: "APARTE", codARendir: 234, fletePorPagar: 72 }, { orders: t5Orders() }));
    const { user, dialog } = await openGuide(g);
    await user.click(within(dialog).getByRole("combobox", { name: "Cómo cobra su tarifa" }));
    await user.click(await screen.findByRole("option", { name: "La cobra aparte" }));
    await waitFor(() =>
      expect(service.setChargeType).toHaveBeenCalledWith("company-1", "g1", { chargeType: "A", codSubtype: "todo", costCollection: "APARTE" }),
    );
    expect(await within(dialog).findByText(`Flete por pagar: ${soles(72)}`)).toBeInTheDocument();
  });

  it("con tipo B no aparece el selector", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, chargeType: "B", costCollection: null, codARendir: null, neto: -72, saldo: -72 }));
    expect(within(dialog).queryByRole("combobox", { name: "Cómo cobra su tarifa" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Rinde todo el COD/)).not.toBeInTheDocument();
  });
});

describe("ajustes al contrato de ms-courier (04-12)", () => {
  it("en una guía anterior a la fecha de corte no se cargan intentos (ms-courier daría 409)", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, newRejectionRules: false }));
    expect(within(dialog).queryByRole("button", { name: /Sumar un intento fallido/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Quitar un intento fallido/ })).not.toBeInTheDocument();
    expect(within(rowOf(dialog, "ORD-2")).getByText("2 intentos fallidos")).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: "Costo courier de ORD-1" })).toBeInTheDocument();
  });

  it("sin el dato de la fecha de corte tampoco se ofrecen", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, newRejectionRules: undefined }));
    expect(within(dialog).queryByRole("button", { name: /Sumar un intento fallido/ })).not.toBeInTheDocument();
  });

  it("los intentos solo se cargan en pedidos que salieron con la guía", async () => {
    const orders = [...t5Orders(), order({ orderId: "o4", orderNumber: "ORD-4", bucket: "anulado", shippingCharged: 0, courierCost: 0, courierCostKind: "estimado", shippingMargin: 0, failedAttempts: 0, extraFailedAttempts: 0 })];
    const { dialog } = await openGuide(guide(T5_GUIDE), orders);
    expect(within(dialog).getByRole("button", { name: "Sumar un intento fallido a ORD-1" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Sumar un intento fallido a ORD-4" })).not.toBeInTheDocument();
  });

  it("si el tipo por defecto sale de la ficha, «Gestionar» lo dice", async () => {
    const { dialog } = await openGuide(guide({ ...T5_GUIDE, chargeTypeSource: "default", chargeTypeFromProfile: true }));
    expect(within(dialog).getByText("(por defecto, de la ficha del courier)")).toBeInTheDocument();
    expect(within(dialog).queryByText("(por defecto de la guía)")).not.toBeInTheDocument();
  });

  it("el retorno estimado se marca «(estimado)» en el pedido y en su detalle", async () => {
    const orders = [
      order({ bucket: "retorno", status: "RECHAZADO", cobrar: 0, returnCost: 8, returnCostEstimated: true, shippingCharged: 0, courierCost: 20, courierCostKind: "estimado", shippingMargin: -20, failedAttempts: 1, extraFailedAttempts: 0 }),
    ];
    const { user, dialog } = await openGuide(guide(T5_GUIDE), orders);
    expect(within(dialog).getByText((_, el) => el?.tagName === "P" && el.textContent === `⚠ Retorno ${soles(8)} (estimado)`)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Ver pedido ORD-1" }));
    const summary = within(dialog).getByRole("region", { name: "Detalle del pedido ORD-1" });
    expect(within(summary).getByText(`${soles(8)} (estimado)`)).toBeInTheDocument();
  });

  it("cambiar a tipo B no manda «cómo cobra su tarifa»", async () => {
    const g = guide(T5_GUIDE);
    service.setChargeType.mockResolvedValue(detail({ ...g, chargeType: "B", costCollection: null }, { orders: t5Orders() }));
    const { user, dialog } = await openGuide(g);
    await user.click(within(dialog).getByRole("button", { name: /Tipo B — Cliente al negocio/ }));
    await waitFor(() => expect(service.setChargeType).toHaveBeenCalledWith("company-1", "g1", { chargeType: "B" }));
  });

  it("tipo C: «Flete (pagado al registrar)» sin tratarlo como deuda", async () => {
    const c = guide({ ...T5_GUIDE, chargeType: "C", status: "sin_cod", costCollection: null, codARendir: null, fletePorPagar: 72, neto: 0, saldo: 0 });
    const { dialog } = await openGuide(c);
    expect(within(dialog).getByText(`Flete (pagado al registrar): ${soles(72)}`)).toBeInTheDocument();
    expect(within(dialog).getByText("FLETE (PAGADO AL REGISTRAR)")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Flete por pagar/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Flete a pagar/)).not.toBeInTheDocument();
  });
});

describe("exportar el estado de cuenta", () => {
  const pedidosHead = () => (downloadPdf.mock.calls[0][0] as { tables: Array<{ title: string; head: string[] }> }).tables.find((t) => t.title === "Pedidos")!.head;

  it("con permiso, el PDF lleva costo courier y margen por pedido", async () => {
    const { user, dialog } = await openGuide(guide(T5_GUIDE));
    await user.click(within(dialog).getByRole("button", { name: "Exportar PDF" }));
    expect(pedidosHead()).toEqual(expect.arrayContaining(["Cobrado al cliente (envío)", "Costo courier", "Margen"]));
  });

  it("sin permiso, no", async () => {
    const { user, dialog } = await openGuide(guide(T5_GUIDE), t5Orders(), { canSeeShippingCosts: false, canEditShippingCosts: true });
    await user.click(within(dialog).getByRole("button", { name: "Exportar PDF" }));
    expect(pedidosHead()).not.toContain("Costo courier");
    expect(pedidosHead()).not.toContain("Margen");
  });
});
