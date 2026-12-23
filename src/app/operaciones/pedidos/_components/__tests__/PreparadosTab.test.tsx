/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Tests: PreparadosTab — "Asignar a guía" y su revisión de elegibilidad.
 *
 * Bug corregido: un pedido PAGADO ("PENDIENTE + cobrado al 100%", todavía no
 * empacado por almacén) se trataba como si ya estuviera PREPARADO y podía
 * armarse guía directo desde /operaciones/pedidos — cobrar el 100% no es lo
 * mismo que preparar el pedido. Ahora PAGADO queda fuera de
 * `GUIDE_ELIGIBLE_STATUSES` (igual que PENDIENTE) y ni siquiera llega a esta
 * pestaña (se filtra en PedidosContent.tsx, ver PRE_FULFILLMENT_STATUSES).
 *
 * Estos tests verifican el comportamiento observable de la pestaña:
 *  - al seleccionar un pedido PREPARADO elegible, "Generar guía (1)" queda
 *    habilitado y al confirmarlo se pasa ese pedido a `onOpenCreateGuide`.
 *  - un pedido PENDIENTE o PAGADO (no elegibles) dejan el botón en "(0 de 1)"
 *    y muestran el aviso de "no se pueden incluir en una guía".
 *  - la elegibilidad sigue exigiendo entrega a DOMICILIO y ausencia de guía.
 *  - con selección, "Generar guía" nunca descarta pedidos en silencio: si hay
 *    bloqueados abre una revisión con el motivo de cada uno (retiro en
 *    tienda, guía existente, estado, tipo de entrega faltante), permite
 *    editar el tipo de entrega de los de retiro y solo genera para los
 *    elegibles de forma explícita.
 *  - al volver de editar (`guideReturn`) se restaura la selección y, solo si
 *    se guardó, se ofrece "Continuar con la
 *    generación" sin abrir la creación de guía por su cuenta.
 *
 * Work-arounds jsdom / mocks: se reemplazan las primitivas de UI (button,
 * table, checkbox, popover, calendar, select, tooltip), los helpers de export
 * (xlsx / file-saver), los iconos (lucide-react) y los componentes hijos
 * pesados (SalesTableFilters, BulkStatusSelect, SourceBadge) por stubs
 * mínimos. `applyFilters` / `emptySalesFilters` se mantienen reales.
 */

import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// ── Mocks de infraestructura ────────────────────────────────────────────────

jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(() => ({})),
    book_new: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  write: jest.fn(() => new ArrayBuffer(0)),
}));

jest.mock("file-saver", () => ({ saveAs: jest.fn() }));

jest.mock("date-fns/locale", () => ({ es: {} }));

jest.mock("lucide-react", () =>
  new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "__esModule") return true;
        return () => null;
      },
    },
  ),
);

jest.mock("next/image", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/shared/WhatsAppIcon", () => ({
  WhatsAppIcon: () => null,
}));

jest.mock("@/components/shared/SourceBadge", () => ({
  SourceBadge: () => null,
}));

jest.mock("@/components/ui/calendar", () => ({ Calendar: () => null }));

jest.mock("@/components/ui/pagination", () => ({ Pagination: () => null }));

// El contenido del Popover (calendario del mes + menú de columnas) no se
// renderiza — solo interesa el trigger.
jest.mock("@/components/ui/popover", () => {
  const R = require("react");
  const Pass = ({ children }: { children?: React.ReactNode }) =>
    R.createElement(R.Fragment, null, children);
  return {
    Popover: Pass,
    PopoverTrigger: Pass,
    PopoverContent: () => null,
  };
});

jest.mock("@/components/ui/tooltip", () => {
  const R = require("react");
  const Pass = ({ children }: { children?: React.ReactNode }) =>
    R.createElement(R.Fragment, null, children);
  return {
    Tooltip: Pass,
    TooltipTrigger: Pass,
    TooltipContent: Pass,
    TooltipProvider: Pass,
  };
});

jest.mock("@/components/ui/checkbox", () => {
  const R = require("react");
  const Checkbox = ({
    checked,
    onCheckedChange,
  }: {
    checked?: boolean;
    onCheckedChange?: (v: boolean) => void;
  }) =>
    R.createElement("input", {
      type: "checkbox",
      checked: !!checked,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        onCheckedChange?.(e.target.checked),
    });
  return { Checkbox };
});

jest.mock("@/components/ui/button", () => {
  const R = require("react");
  const Button = ({
    children,
    onClick,
    disabled,
    title,
    type,
    "aria-label": ariaLabel,
    asChild: _asChild,
    ...rest
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    title?: string;
    type?: "button" | "submit" | "reset";
    "aria-label"?: string;
    asChild?: boolean;
  }) =>
    R.createElement(
      "button",
      {
        // Lo que suma un disparador de Radix (ref, onPointerDown…): sin eso el menú no abre.
        ...rest,
        onClick,
        disabled: !!disabled,
        title,
        type: type ?? "button",
        "aria-label": ariaLabel,
      },
      children,
    );
  return { Button, buttonVariants: () => "" };
});

jest.mock("@/components/ui/table", () => {
  const R = require("react");
  const el =
    (tag: string) =>
    ({
      children,
      colSpan,
    }: {
      children?: React.ReactNode;
      colSpan?: number;
    }) =>
      R.createElement(tag, { colSpan }, children);
  return {
    Table: el("table"),
    TableHeader: el("thead"),
    TableBody: el("tbody"),
    TableRow: el("tr"),
    TableHead: el("th"),
    TableCell: el("td"),
  };
});

jest.mock("@/components/ui/select", () => {
  const R = require("react");
  const Pass = ({ children }: { children?: React.ReactNode }) =>
    R.createElement("div", null, children);
  return {
    Select: Pass,
    SelectTrigger: Pass,
    SelectContent: Pass,
    SelectGroup: Pass,
    SelectValue: () => null,
    SelectItem: () => null,
    SelectSeparator: () => null,
    SelectLabel: () => null,
    SelectScrollUpButton: () => null,
    SelectScrollDownButton: () => null,
  };
});

// Dialog de Radix → contenedor simple que solo se renderiza abierto.
jest.mock("@/components/ui/dialog", () => {
  const R = require("react");
  const Pass = ({ children }: { children?: React.ReactNode }) =>
    R.createElement("div", null, children);
  return {
    Dialog: ({ open, children }: { open: boolean; children?: React.ReactNode }) =>
      open ? R.createElement("div", { role: "dialog" }, children) : null,
    DialogContent: Pass,
    DialogHeader: Pass,
    DialogFooter: Pass,
    DialogTitle: ({ children }: { children?: React.ReactNode }) =>
      R.createElement("h2", null, children),
    DialogDescription: ({ children }: { children?: React.ReactNode }) =>
      R.createElement("p", null, children),
  };
});

jest.mock("@/components/ventas/BulkStatusSelect", () => ({
  BulkStatusSelect: () => null,
}));

// SalesTableFilters se stubea a null pero se conservan los helpers puros
// `applyFilters` y `emptySalesFilters` que la pestaña importa del mismo módulo.
jest.mock("@/components/ventas/SalesTableFilters", () => {
  const actual = jest.requireActual("@/components/ventas/SalesTableFilters");
  return { ...actual, SalesTableFilters: () => null };
});

jest.mock("sonner", () => ({ toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() } }));
jest.mock("@/components/atencion-cliente/cc-v2/CcShalomAgencyPicker", () => ({
  CcShalomAgencyPicker: ({ orderId, onSaved }: { orderId: string; onSaved: () => void }) => (
    <button type="button" data-testid={`picker-${orderId}`} onClick={onSaved}>
      elegir agencia
    </button>
  ),
}));
// Qué parte de la selección cumple los filtros lo decide el servidor; aquí no hay filtros activos.
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["store-a"], canFetch: true }) }));
jest.mock("@/hooks/useOperationsPedidos", () => ({
  ...jest.requireActual("@/hooks/useOperationsPedidos"),
  useVisibleSelection: () => ({ visibleIds: null, loading: false }),
}));

// ── Imports bajo prueba (después de los mocks) ──────────────────────────────

import { toast } from "sonner";
import { PreparadosTab } from "../PreparadosTab";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { emptyTabState, type OperationsTabData } from "../tabState";
import type { GuideReviewReturn } from "../guideReviewReturn";
import type { PedidosActions, Sale } from "../types";
import type { OrderStatus } from "@/interfaces/IOrder";
import { defaultTemplate, shalomVariant, templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import type { LabelTemplatesResponse } from "@/lib/order-labels/types";

// ── Fixtures ───────────────────────────────────────────────────────────────

function makeSale(overrides: Partial<Sale> = {}): Sale {
  const nowIso = new Date().toISOString();
  return {
    id: "sale-1",
    customerId: "cust-1",
    orderNumber: "ORD-0001",
    clientName: "Juan Pérez",
    phoneNumber: "999111222",
    date: "01/01/2026",
    total: 150,
    status: "PREPARADO" as OrderStatus,
    paymentMethod: "EFECTIVO",
    deliveryType: "DOMICILIO",
    salesRegion: "LIMA",
    district: "Miraflores",
    address: "Av. Test 123",
    advancePayment: 150,
    pendingPayment: 0,
    notes: "",
    guideNumber: null,
    hasPendingApprovalPayments: false,
    sellerName: "Vendedor 1",
    createdAt: nowIso,
    updatedAt: nowIso,
    callbackAt: null,
    items: [],
    ...overrides,
  };
}

function makeActions(overrides: Partial<PedidosActions> = {}): PedidosActions {
  return {
    can: jest.fn().mockReturnValue(true),
    apiCouriers: [],
    salesChannels: [],
    isBulkLoading: false,
    onOpenPayment: jest.fn(),
    onOpenGuide: jest.fn(),
    onReassignSeller: jest.fn(),
    onCancel: jest.fn(),
    onChangeStatus: jest.fn(),
    onMarkNoAnswer: jest.fn(),
    onBulkMarkNoAnswer: jest.fn(),
    onDeliveryReschedule: jest.fn(),
    onBulkDeliveryReschedule: jest.fn(),
    onOpenCreateGuide: jest.fn(),
    onOpenAddToGuide: jest.fn(),
    onAssignCourierBulk: jest.fn(),
    onBulkStatusChange: jest.fn(),
    onBulkWhatsApp: jest.fn(),
    onBulkPrint: jest.fn(),
    onCopySelected: jest.fn(),
    onExportExcel: jest.fn(),
    onWhatsApp: jest.fn(),
    onEdit: jest.fn(),
    onEditDeliveryType: jest.fn(),
    onSyncCourier: jest.fn(),
    onCourierReturn: jest.fn(),
    loadSalesByIds: jest.fn(),
    ...overrides,
  } as unknown as PedidosActions;
}

function makeData(sales: Sale[], overrides: Partial<OperationsTabData> = {}): OperationsTabData {
  return {
    sales,
    total: sales.length,
    totalPages: 1,
    loading: false,
    fetching: false,
    counts: {
      preparados: 32, preparadosContactados: 24, preparadosNoContactados: 8,
      enCamino: 0, despachados: 0, entregados: 0, anulados: 0, historial: 0, atencion: 0,
    },
    ...overrides,
  };
}

function renderTab(
  sales: Sale[],
  actions: PedidosActions = makeActions(),
  extra: {
    guideReturn?: GuideReviewReturn | null; onGuideReturnHandled?: () => void; onState?: jest.Mock; data?: Partial<OperationsTabData>; state?: ReturnType<typeof emptyTabState>;
    dispatchLabels?: { templates: LabelTemplatesResponse | null };
  } = {},
) {
  const onState = extra.onState ?? jest.fn();
  const state = extra.state ?? emptyTabState();
  const ui = (list: Sale[], assignedToGuide?: { ids: string[]; n: number } | null) => (
    <PreparadosTab
      data={makeData(list, extra.data)}
      state={state}
      query={{ tab: "preparados", page: 1, limit: 15, filters: state.filters }}
      onState={onState}
      actions={actions}
      guideReturn={extra.guideReturn}
      onGuideReturnHandled={extra.onGuideReturnHandled}
      assignedToGuide={assignedToGuide}
      dispatchLabels={extra.dispatchLabels ?? { templates: null }}
    />
  );
  const view = render(ui(sales), { wrapper: OrderDetailModalProvider });
  return { ...view, rerenderWith: (list: Sale[], assignedToGuide?: { ids: string[]; n: number } | null) => view.rerender(ui(list, assignedToGuide)), onState };
}

/** Selecciona el checkbox de la última fila de la tabla (los de fila van
 *  después del "seleccionar toda la página" de la cabecera). */
async function selectLastRow(user: ReturnType<typeof userEvent.setup>) {
  const checkboxes = screen.getAllByRole("checkbox");
  await user.click(checkboxes[checkboxes.length - 1]);
}

const bulkGuideButton = (label: string) => screen.getByRole("button", { name: new RegExp(`asignar a guía \\(${label}\\)`, "i") });

// ── Tests ──────────────────────────────────────────────────────────────────

describe("PreparadosTab — asignar a guía", () => {
  beforeEach(() => jest.clearAllMocks());

  it("un pedido PREPARADO a domicilio y sin guía, al seleccionarlo, habilita 'Asignar a guía (1)'", async () => {
    const user = userEvent.setup();
    renderTab([makeSale({ id: "sale-preparado-1", orderNumber: "ORD-PREPARADO-1", deliveryType: "DOMICILIO", guideNumber: null })]);

    expect(screen.getByText("ORD-PREPARADO-1")).toBeInTheDocument();
    await selectLastRow(user);

    expect(bulkGuideButton("1")).toBeEnabled();
    expect(screen.queryByText(/pedido\(s\) seleccionados no se pueden incluir en una guía/i)).not.toBeInTheDocument();
  });

  it("al pulsar 'Asignar a guía' pasa el pedido PREPARADO a onOpenCreateGuide", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "sale-preparado-1" })], actions);
    await selectLastRow(user);

    await user.click(bulkGuideButton("1"));

    expect(actions.onOpenCreateGuide).toHaveBeenCalledTimes(1);
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "sale-preparado-1", status: "PREPARADO" })]);
  });

  it("«Pedir llamada» sale en «Más acciones» solo si Gestión COD la tiene prendida", async () => {
    const user = userEvent.setup();
    const onPedirLlamada = jest.fn();
    const { unmount } = renderTab([makeSale()], makeActions({ onPedirLlamada }));
    await user.click(screen.getByRole("button", { name: /^Más acciones de/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Pedir llamada al cliente" }));
    expect(onPedirLlamada).toHaveBeenCalledWith(expect.objectContaining({ id: makeSale().id }));
    unmount();
    renderTab([makeSale()]);
    await user.click(screen.getByRole("button", { name: /^Más acciones de/ }));
    expect(await screen.findByRole("menuitem", { name: "Editar pedido" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Pedir llamada al cliente" })).not.toBeInTheDocument();
  });

  it("sin selección el botón masivo queda en (0) deshabilitado, y 'Asignar a guía de salida' solo avisa", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale()], actions);

    expect(bulkGuideButton("0")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /asignar a guía de salida/i }));
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/selecciona al menos un pedido/i));
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
  });

  it("'Imprimir etiquetas' es un botón visible de la barra: sin selección deshabilitado y con selección imprime ese pedido", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "sale-print-1", orderNumber: "ORD-PRINT-1" })], actions);

    const printButton = screen.getByRole("button", { name: /imprimir etiquetas/i });
    expect(printButton).toBeDisabled();

    await selectLastRow(user);
    expect(printButton).toBeEnabled();
    await user.click(printButton);

    expect(actions.onBulkPrint).toHaveBeenCalledWith([expect.objectContaining({ id: "sale-print-1" })]);
  });

  it("'Asignar guía' de una fila abre la creación de guía solo con ese pedido", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "a", orderNumber: "ORD-A" }), makeSale({ id: "b", orderNumber: "ORD-B" })], actions);

    await user.click(screen.getAllByRole("button", { name: /^asignar guía$/i })[1]);

    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "b" })]);
  });

  it("un pedido PENDIENTE seleccionado deja 'Asignar a guía (0 de 1)', muestra el aviso por estado y la revisión no ofrece generar", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "sale-pendiente-1", orderNumber: "ORD-PEND-1", status: "PENDIENTE", deliveryType: "DOMICILIO" })], actions);
    await selectLastRow(user);

    expect(screen.getByText(/pedido\(s\) seleccionados no se pueden incluir en una guía/i)).toBeInTheDocument();
    expect(screen.getByText(/1 por su estado actual/i)).toBeInTheDocument();

    await user.click(bulkGuideButton("0 de 1"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("ORD-PEND-1")).toBeInTheDocument();
    expect(within(dialog).getByText(/estado «.*» no permite generar guía/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/retiro en tienda/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /generar guía para/i })).not.toBeInTheDocument();
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
  });

  it("un pedido PAGADO seleccionado deja 'Asignar a guía (0 de 1)' y muestra el aviso de estado no elegible (cobrado no es preparado)", async () => {
    const user = userEvent.setup();
    renderTab([makeSale({ id: "sale-pagado-1", orderNumber: "ORD-PAGADO-1", status: "PAGADO", deliveryType: "DOMICILIO" })]);
    await selectLastRow(user);

    expect(bulkGuideButton("0 de 1")).toBeEnabled();
    expect(screen.getByText(/pedido\(s\) seleccionados no se pueden incluir en una guía/i)).toBeInTheDocument();
  });

  it("un pedido PREPARADO con retiro en tienda negocio: abre el modal de retiro y deriva la edición sin generar guía", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "sale-preparado-retiro", orderNumber: "ORD-RETIRO-1", deliveryType: "RETIRO TIENDA" })], actions);
    await selectLastRow(user);

    expect(screen.getByText(/1 configurado\(s\) como retiro en tienda negocio/i)).toBeInTheDocument();
    await user.click(bulkGuideButton("0 de 1"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Este pedido está configurado como retiro en tienda negocio" })).toBeInTheDocument();
    expect(within(dialog).getByText(/tipo de entrega actual/i)).toHaveTextContent("Retiro en tienda negocio");
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(within(dialog).getByText(/al guardar, volverás a preparados con tu selección/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Abrir venta para editar entrega" }));

    expect(actions.onEditDeliveryType).toHaveBeenCalledWith(
      expect.objectContaining({ id: "sale-preparado-retiro" }),
      expect.objectContaining({ selectedIds: ["sale-preparado-retiro"] }),
    );
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("'Asignar a guía de salida' de la cabecera abre el mismo modal de retiro y 'Cancelar' lo cierra sin editar ni generar", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ deliveryType: "RETIRO TIENDA" })], actions);
    await selectLastRow(user);
    await user.click(screen.getByRole("button", { name: /asignar a guía de salida/i }));

    expect(screen.getByRole("heading", { name: "Este pedido está configurado como retiro en tienda negocio" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.onEditDeliveryType).not.toHaveBeenCalled();
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
  });

  it("un pedido PREPARADO que ya tiene guía no es elegible y la revisión lo atribuye a la guía, no a retiro", async () => {
    const user = userEvent.setup();
    renderTab([makeSale({ id: "sale-conguia", orderNumber: "ORD-CONGUIA-1", deliveryType: "DOMICILIO", guideNumber: "GUIA-123" })]);
    await selectLastRow(user);
    await user.click(bulkGuideButton("0 de 1"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Ya tiene la guía GUIA-123")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /editar entrega/i })).not.toBeInTheDocument();
  });

  it("un pedido sin tipo de entrega se informa como tal, no como retiro en tienda negocio", async () => {
    const user = userEvent.setup();
    renderTab([makeSale({ orderNumber: "ORD-SINTIPO-1", deliveryType: "" })]);
    await selectLastRow(user);
    await user.click(bulkGuideButton("0 de 1"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("No tiene tipo de entrega configurado")).toBeInTheDocument();
    expect(within(dialog).queryByText(/retiro en tienda/i)).not.toBeInTheDocument();
  });

  it("Shalom con recojo en agencia y sin agencia: la fila dice «Agencia por confirmar», la revisión pide elegirla y al guardar recarga", async () => {
    const user = userEvent.setup();
    const actions = makeActions({ onAgencySaved: jest.fn() });
    renderTab([makeSale({ id: "sale-shalom", orderNumber: "ORD-SHALOM-1", deliveryType: "PUNTO_EXTERNO", courier: "Shalom", deliveryAgency: null })], actions);

    expect(screen.getByTestId("agencia-por-confirmar")).toHaveTextContent("Agencia por confirmar");
    await selectLastRow(user);
    await user.click(bulkGuideButton("0 de 1"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Falta confirmar la agencia de Shalom de destino")).toBeInTheDocument();
    await user.click(within(dialog).getByTestId("picker-sale-shalom"));
    expect(actions.onAgencySaved).toHaveBeenCalledTimes(1);
  });

  it("Shalom con agencia elegida u otro courier sin agencia: no se marcan «por confirmar»", () => {
    renderTab([
      makeSale({ id: "sale-a", orderNumber: "ORD-A", deliveryType: "PUNTO_EXTERNO", courier: "Shalom", deliveryAgency: "Shalom — LIMA - JESUS MARIA" }),
      makeSale({ id: "sale-b", orderNumber: "ORD-B", deliveryType: "PUNTO_EXTERNO", courier: "Olva Courier", deliveryAgency: null }),
    ]);

    expect(screen.queryByTestId("agencia-por-confirmar")).not.toBeInTheDocument();
  });

  it("selección mixta: lista los bloqueados con motivo, permite editar solo el de retiro y genera explícitamente para los elegibles", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([
      makeSale({ id: "s-ok", orderNumber: "ORD-OK" }),
      makeSale({ id: "s-retiro", orderNumber: "ORD-RETIRO", deliveryType: "RETIRO TIENDA" }),
      makeSale({ id: "s-guia", orderNumber: "ORD-GUIA", guideNumber: "GUIA-9" }),
    ], actions);
    await user.click(screen.getAllByRole("checkbox")[0]); // toda la página
    await user.click(bulkGuideButton("1 de 3"));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/1 de 3 pedidos pueden generar guía/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Configurado como retiro en tienda negocio")).toBeInTheDocument();
    expect(within(dialog).getByText("Ya tiene la guía GUIA-9")).toBeInTheDocument();
    const editButtons = within(dialog).getAllByRole("button", { name: /editar entrega/i });
    expect(editButtons).toHaveLength(1);
    expect(editButtons[0]).toHaveAccessibleName("Abrir venta para editar entrega de ORD-RETIRO");
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Generar guía para 1 pedido" }));

    expect(actions.onOpenCreateGuide).toHaveBeenCalledTimes(1);
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "s-ok" })]);
    expect(actions.onEditDeliveryType).not.toHaveBeenCalled();
  });

  it("selección mixta: editar un pedido de retiro deriva solo ese pedido y lleva la selección completa para restaurarla", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([
      makeSale({ id: "s-a", orderNumber: "ORD-A", deliveryType: "RETIRO TIENDA" }),
      makeSale({ id: "s-b", orderNumber: "ORD-B", deliveryType: "RETIRO TIENDA" }),
    ], actions);
    await user.click(screen.getAllByRole("checkbox")[0]);
    await user.click(bulkGuideButton("0 de 2"));
    await user.click(screen.getByRole("button", { name: "Abrir venta para editar entrega de ORD-B" }));

    expect(actions.onEditDeliveryType).toHaveBeenCalledTimes(1);
    expect(actions.onEditDeliveryType).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s-b" }),
      expect.objectContaining({ selectedIds: ["s-a", "s-b"] }),
    );
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
  });
});

describe("PreparadosTab — selección tras crear una guía", () => {
  beforeEach(() => jest.clearAllMocks());

  it("los pedidos que entraron a una guía salen de la selección: la guía siguiente no los arrastra (bug SACREDGAIABYORGANICA)", async () => {
    const user = userEvent.setup();
    const a = makeSale({ id: "s-a", orderNumber: "ORD-A" });
    const b = makeSale({ id: "s-b", orderNumber: "ORD-B" });
    const c = makeSale({ id: "s-c", orderNumber: "ORD-C" });
    const actions = makeActions();
    const { rerenderWith } = renderTab([a, b, c], actions);

    const boxes = screen.getAllByRole("checkbox"); // [cabecera, A, B, C]
    await user.click(boxes[1]);
    await user.click(boxes[2]);
    expect(bulkGuideButton("2")).toBeEnabled();

    // Se crea la guía con A y B: salen de la pestaña (ya no vienen en la página) y el padre avisa.
    rerenderWith([c], { ids: ["s-a", "s-b"], n: 1 });
    expect(screen.queryByRole("button", { name: /asignar a guía \(\d/i })).not.toBeEnabled?.();

    // Se marca otro pedido: la nueva guía debe llevar solo ese.
    await user.click(screen.getAllByRole("checkbox")[1]);
    await user.click(bulkGuideButton("1"));
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "s-c" })]);
    expect((actions.onOpenCreateGuide as jest.Mock).mock.calls[0][0]).toHaveLength(1);
  });
});

describe("PreparadosTab — vuelta desde la edición del tipo de entrega", () => {
  beforeEach(() => jest.clearAllMocks());

  it("al volver tras guardar con el pedido ya elegible ofrece 'Continuar con la generación' sin generar automáticamente", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    const onHandled = jest.fn();
    const sale = makeSale({ id: "s-editado", orderNumber: "ORD-EDITADO", deliveryType: "DOMICILIO" });
    renderTab([], actions, { guideReturn: { sales: [sale], updatedId: "s-editado" }, onGuideReturnHandled: onHandled });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "El pedido ya puede generar guía" })).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledTimes(1);
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
    expect(bulkGuideButton("1")).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Continuar con la generación" }));

    expect(actions.onOpenCreateGuide).toHaveBeenCalledTimes(1);
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "s-editado" })]);
  });

  it("al volver tras guardar si el pedido sigue en retiro no ofrece continuar", async () => {
    const sale = makeSale({ id: "s-sigue", orderNumber: "ORD-SIGUE", deliveryType: "RETIRO TIENDA" });
    renderTab([], makeActions(), { guideReturn: { sales: [sale], updatedId: "s-sigue" } });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "El pedido sigue configurado como retiro en tienda negocio" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /continuar con la generación/i })).not.toBeInTheDocument();
  });

  it("al volver tras guardar conserva la selección original (aunque no esté en la página) y recalcula la elegibilidad con los datos recargados", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    // Datos recargados: ORD-EDITADO ya es DOMICILIO; ORD-B sigue en retiro y no figura en la página visible.
    const editado = makeSale({ id: "s-ed", orderNumber: "ORD-EDITADO", deliveryType: "DOMICILIO" });
    const otro = makeSale({ id: "s-b", orderNumber: "ORD-B", deliveryType: "RETIRO TIENDA" });
    const noSeleccionado = makeSale({ id: "s-x", orderNumber: "ORD-X" });
    renderTab([noSeleccionado], actions, { guideReturn: { sales: [editado, otro], updatedId: "s-ed" } });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/1 de 2 pedidos pueden generar guía/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/se guardaron los cambios de/i)).toHaveTextContent("Se guardaron los cambios de ORD-EDITADO; ya puede generar guía.");
    expect(within(dialog).getByText("ORD-B")).toBeInTheDocument();
    expect(within(dialog).queryByText("ORD-X")).not.toBeInTheDocument();
    expect(bulkGuideButton("1 de 2")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Generar guía para 1 pedido" }));
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "s-ed", deliveryType: "DOMICILIO" })]);
  });

  it("al volver SIN guardar restaura la selección pero no reabre la revisión ni anuncia cambios", async () => {
    const actions = makeActions();
    const onHandled = jest.fn();
    const a = makeSale({ id: "s-a", orderNumber: "ORD-A", deliveryType: "RETIRO TIENDA" });
    const b = makeSale({ id: "s-b", orderNumber: "ORD-B" });
    renderTab([a, b], actions, { guideReturn: { sales: [a, b], updatedId: null }, onGuideReturnHandled: onHandled });

    expect(await screen.findByRole("button", { name: /asignar a guía \(1 de 2\)/i })).toBeInTheDocument();
    expect(onHandled).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/se guardaron los cambios/i)).not.toBeInTheDocument();
    expect(actions.onOpenCreateGuide).not.toHaveBeenCalled();
  });

  it("la revisión abierta se recalcula si llegan datos nuevos (no usa objetos viejos)", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    const viejo = makeSale({ id: "s-1", orderNumber: "ORD-1", deliveryType: "RETIRO TIENDA" });
    const { rerenderWith } = renderTab([viejo], actions);
    await selectLastRow(user);
    await user.click(bulkGuideButton("0 de 1"));
    expect(screen.getByRole("heading", { name: "Este pedido está configurado como retiro en tienda negocio" })).toBeInTheDocument();

    rerenderWith([{ ...viejo, deliveryType: "DOMICILIO" }]);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/1 de 1 pedido puede generar guía/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Generar guía para 1 pedido" }));
    expect(actions.onOpenCreateGuide).toHaveBeenCalledWith([expect.objectContaining({ id: "s-1", deliveryType: "DOMICILIO" })]);
  });
});

describe("PreparadosTab — diseño de la pestaña", () => {
  beforeEach(() => jest.clearAllMocks());

  it("muestra el encabezado con el total filtrado y los chips de subestado con sus contadores", () => {
    renderTab([makeSale()], makeActions(), { data: { total: 32 } });

    expect(screen.getByRole("heading", { name: "Preparados" })).toBeInTheDocument();
    expect(screen.getByTestId("tab-total-badge")).toHaveTextContent("32 pedidos");
    expect(screen.getByText(/pedidos listos para asignar a una guía de salida/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Todos (32)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Contactado (24)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No contactado (8)" })).toBeInTheDocument();
  });

  it("los chips piden el subestado al servidor (Contactado = LLAMADO, No contactado = PREPARADO)", async () => {
    const user = userEvent.setup();
    const { onState } = renderTab([makeSale()]);

    await user.click(screen.getByRole("button", { name: "No contactado (8)" }));
    expect(onState).toHaveBeenLastCalledWith({ sub: "no_contactado" });
    await user.click(screen.getByRole("button", { name: "Contactado (24)" }));
    expect(onState).toHaveBeenLastCalledWith({ sub: "contactado" });
    await user.click(screen.getByRole("button", { name: "Todos (32)" }));
    expect(onState).toHaveBeenLastCalledWith({ sub: undefined });
  });

  it("el subestado de cada fila sale del estado: LLAMADO = Contactado, PREPARADO = No contactado", () => {
    renderTab([
      makeSale({ id: "a", orderNumber: "ORD-A", status: "LLAMADO" }),
      makeSale({ id: "b", orderNumber: "ORD-B", status: "PREPARADO" }),
    ]);

    const rowOf = (orderNumber: string) => screen.getByText(orderNumber).closest("tr") as HTMLElement;
    expect(within(rowOf("ORD-A")).getByText("Contactado")).toBeInTheDocument();
    expect(within(rowOf("ORD-B")).getByText("No contactado")).toBeInTheDocument();
  });

  it("muestra tienda y almacén bajo el N° de orden, y no hay columnas de guía, courier ni días", () => {
    renderTab([makeSale({ storeName: "LIVII", stockStoreName: "Almacén Kunca COD" })]);

    expect(screen.getByText("LIVII · Almacén Kunca COD")).toBeInTheDocument();
    for (const header of ["N° Orden", "Fecha de Venta", "Cliente", "Distrito", "Courier de la venta", "Envío cobrado", "Total / Saldo", "Subestado", "Acciones"]) {
      expect(screen.getByRole("columnheader", { name: header })).toBeInTheDocument();
    }
    for (const header of ["Guía", "Courier", "Días"]) {
      expect(screen.queryByRole("columnheader", { name: header })).not.toBeInTheDocument();
    }
  });

  it("la paginación numerada pide la página elegida al servidor", async () => {
    const user = userEvent.setup();
    const { onState } = renderTab([makeSale()], makeActions(), { data: { total: 120, totalPages: 8 } });

    expect(screen.getByText(/mostrando 1 – 15 de 120 pedidos/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Página 3" }));
    expect(onState).toHaveBeenLastCalledWith({ page: 3 });
    await user.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(onState).toHaveBeenLastCalledWith({ page: 2 });
  });

  it("Exportar Excel exporta la selección si la hay y, si no, la página visible", async () => {
    const user = userEvent.setup();
    const actions = makeActions();
    renderTab([makeSale({ id: "a" }), makeSale({ id: "b", orderNumber: "ORD-B" })], actions);

    expect(screen.getByRole("button", { name: /exportar excel \(2\)/i })).toBeEnabled();
    await selectLastRow(user);
    await user.click(screen.getByRole("button", { name: /exportar excel \(1\)/i }));

    expect(actions.onExportExcel).toHaveBeenCalledWith([expect.objectContaining({ id: "b" })], "preparados", "");
  });

  it("muestra el estado de stock del pedido cuando el servidor lo manda (FEAT-24 H2-F)", () => {
    renderTab([makeSale({ id: "a", stockState: "sin_stock" }), makeSale({ id: "b", orderNumber: "ORD-B", stockState: null })]);

    expect(screen.getAllByTestId("stock-state-badge")).toHaveLength(1);
    expect(screen.getByText("Stock: Sin stock")).toBeInTheDocument();
  });

  it("no hay chips de courier: el courier es un desplegable y no existe el selector de tienda", () => {
    renderTab([makeSale()], makeActions({ apiCouriers: ["Shalom", "Olva Courier"] }));

    expect(screen.getByRole("combobox", { name: "Courier" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Todos los couriers" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /todas las tiendas/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /todas las tiendas/i })).not.toBeInTheDocument();
  });
});

// FEAT-39 T6 (6.9) — columnas del mockup `pedidos`: courier de la venta (con su agencia), envío cobrado (con la regla)
// y la zona debajo del distrito. Se mantienen las columnas de hoy (D-F).
describe("PreparadosTab — courier de la venta, envío cobrado y zona (6.9)", () => {
  const cell = (orderNumber: string, header: string) => {
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    const row = screen.getByText(orderNumber).closest("tr") as HTMLElement;
    return within(row).getAllByRole("cell")[headers.indexOf(header)];
  };

  it("courier con la agencia sin «Shalom — », envío con su regla y zona calculada", () => {
    renderTab([
      makeSale({
        id: "a", orderNumber: "ORD-A", district: "Chimbote", deliveryZone: "Provincia", courier: "Shalom",
        deliveryAgency: "Shalom — Chimbote Av. Pardo", shippingCharged: 10, shippingRule: "Tarifa fija del canal",
      }),
      makeSale({ id: "b", orderNumber: "ORD-B", district: "San Martín de Porres", deliveryZone: "Lima Metropolitana", courier: "Motorizado propio", shippingCharged: 0, shippingRule: "Envío gratis del canal" }),
      makeSale({ id: "c", orderNumber: "ORD-C", district: "Bellavista", deliveryZone: "Callao", courier: null, shippingCharged: 0, shippingRule: null }),
    ]);

    expect(cell("ORD-A", "Distrito")).toHaveTextContent("ChimboteProvincia");
    expect(cell("ORD-A", "Courier de la venta")).toHaveTextContent("ShalomAgencia Chimbote Av. Pardo");
    expect(cell("ORD-A", "Envío cobrado")).toHaveTextContent("S/ 10.00Tarifa fija del canal");
    expect(cell("ORD-B", "Distrito")).toHaveTextContent("San Martín de PorresLima Metropolitana");
    expect(cell("ORD-B", "Courier de la venta")).toHaveTextContent(/^Motorizado propio$/);
    expect(cell("ORD-B", "Envío cobrado")).toHaveTextContent("S/ 0.00Envío gratis del canal");
    expect(cell("ORD-C", "Distrito")).toHaveTextContent("BellavistaCallao");
    expect(cell("ORD-C", "Courier de la venta")).toHaveTextContent(/^—$/);
    expect(cell("ORD-C", "Envío cobrado")).toHaveTextContent(/^S\/ 0.00$/);
  });

  it("0 con una regla «por coordinar» se marca «Por coordinar»; con monto, la regla tal cual", () => {
    renderTab([
      makeSale({ id: "a", orderNumber: "ORD-A", shippingCharged: 0, shippingRule: "Sin regla: por coordinar" }),
      makeSale({ id: "b", orderNumber: "ORD-B", shippingCharged: 15, shippingRule: "Sin regla: por coordinar" }),
    ]);

    expect(within(cell("ORD-A", "Envío cobrado")).getByText("Por coordinar")).toHaveClass("text-amber-700");
    expect(cell("ORD-B", "Envío cobrado")).toHaveTextContent("S/ 15.00Sin regla: por coordinar");
  });

  it("sin zona calculada no la inventa", () => {
    renderTab([makeSale({ id: "a", orderNumber: "ORD-A", district: "Miraflores", city: "Lima", province: "Lima", deliveryZone: null })]);
    expect(cell("ORD-A", "Distrito")).toHaveTextContent(/^Miraflores$/);
  });
});

// FEAT-40 (auditoría #19, mockup L810–819): cada pedido por despachar muestra qué etiqueta de despacho le toca,
// resuelta igual que la impresión (`resolveTemplate`: id del courier, luego el nombre, luego General).
describe("PreparadosTab — FEAT-40 · columna «Etiqueta de despacho»", () => {
  const BASE_HEADERS = ["", "N° Orden", "Fecha de Venta", "Cliente", "Distrito", "Courier de la venta", "Envío cobrado", "Total / Saldo", "Subestado", "Acciones"];
  const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
  const cell = (orderNumber: string, header: string) => {
    const row = screen.getByText(orderNumber).closest("tr") as HTMLElement;
    return within(row).getAllByRole("cell")[headers().indexOf(header)];
  };
  const templates = templatesResponse({
    couriers: [{ id: "cour-shalom", name: "Shalom" }, { id: "cour-olva", name: "Olva Courier" }, { id: "cour-indriver", name: "Indriver 1" }],
    despacho: {
      general: defaultTemplate("despacho"),
      // La de un courier desactivado no vale (vuelve a la General), como al imprimir.
      variants: [shalomVariant(), shalomVariant({ id: "tpl-olva", courier_id: "cour-olva" }), shalomVariant({ id: "tpl-x", courier_id: "cour-inactivo" })],
    },
  });
  const sales = () => [
    makeSale({ id: "a", orderNumber: "ORD-A", courierId: "COUR-SHALOM", courier: "Otro nombre" }),
    makeSale({ id: "b", orderNumber: "ORD-B", courierId: null, courier: "olva" }),
    makeSale({ id: "c", orderNumber: "ORD-C", courierId: "cour-indriver", courier: "Indriver 1" }),
    makeSale({ id: "d", orderNumber: "ORD-D", courierId: null, courier: null }),
    makeSale({ id: "e", orderNumber: "ORD-E", courierId: "cour-inactivo", courier: "Shalom" }),
  ];

  beforeEach(() => jest.clearAllMocks());

  it("chip «General» o «Variante <courier>» por pedido, resuelto como la impresión", () => {
    renderTab(sales(), makeActions(), { dispatchLabels: { templates } });
    expect(headers()).toEqual([...BASE_HEADERS.slice(0, -1), "Etiqueta de despacho", "Acciones"]);
    // Con id manda el id (sin mirar el nombre); sin id, el nombre normalizado («olva» = «Olva Courier»).
    expect(cell("ORD-A", "Etiqueta de despacho")).toHaveTextContent(/^Variante Shalom$/);
    expect(cell("ORD-B", "Etiqueta de despacho")).toHaveTextContent(/^Variante Olva Courier$/);
    // Sin variante propia, sin courier o con un courier desactivado: la General.
    expect(cell("ORD-C", "Etiqueta de despacho")).toHaveTextContent(/^General$/);
    expect(cell("ORD-D", "Etiqueta de despacho")).toHaveTextContent(/^General$/);
    expect(cell("ORD-E", "Etiqueta de despacho")).toHaveTextContent(/^General$/);
  });

  it("si las plantillas todavía no cargaron o fallaron, «—»", () => {
    renderTab(sales().slice(0, 2), makeActions(), { dispatchLabels: { templates: null } });
    expect(headers()).toContain("Etiqueta de despacho");
    expect(cell("ORD-A", "Etiqueta de despacho")).toHaveTextContent(/^—$/);
    expect(cell("ORD-B", "Etiqueta de despacho")).toHaveTextContent(/^—$/);
  });

  it("sin pedidos, el aviso ocupa también la columna de la etiqueta de despacho (10 de base + 1)", () => {
    renderTab([], makeActions(), { dispatchLabels: { templates } });
    expect(screen.getByText("Sin pedidos preparados").closest("td")).toHaveAttribute("colspan", "11");
  });
});
