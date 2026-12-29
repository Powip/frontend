/**
 * FEAT-40 F3 — `LivePreview`: pedido de ejemplo (reales de la empresa o el ficticio ORD-158663), cálculo con espera,
 * indicador de si entra y «Imprimir prueba». Rulings R2 y m1–m3 de F3.
 */
import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { ORD_158663 } from "@/lib/order-labels/__tests__/fixtures";
import { labelDocument as labelDocumentFn } from "@/lib/order-labels/document";
import type { LabelCompanyContext, LabelRenderOrder } from "@/lib/order-labels/enrich";
import { createIframeMeasurer } from "@/lib/order-labels/measure";
import { paginateLabel as paginateLabelFn } from "@/lib/order-labels/paginator";
import { printLabelDocument as printLabelDocumentFn } from "@/lib/order-labels/print";
import type { LabelOrder } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { fetchLabelPayload as fetchLabelPayloadFn, fetchLabelSampleOrderIds as fetchLabelSampleOrderIdsFn } from "@/services/orderLabelsService";
import { LivePreview, type LivePreviewProps } from "../LivePreview";
import { FICTITIOUS_ORDER_ID, fictitiousSampleOrder } from "../sampleOrder";
import { labelTemplateFixture } from "./fixtures";

jest.mock("@/lib/order-labels/measure", () => ({ createIframeMeasurer: jest.fn() }));
jest.mock("@/lib/order-labels/paginator", () => ({ paginateLabel: jest.fn() }));
jest.mock("@/lib/order-labels/document", () => ({
  labelDocument: jest.fn((labels: string[]) => `<html>${labels.join("")}</html>`),
}));
jest.mock("@/lib/order-labels/print", () => ({ printLabelDocument: jest.fn() }));
jest.mock("@/lib/order-labels/sizes", () => ({
  ...jest.requireActual("@/lib/order-labels/sizes"),
  labelSize: () => ({ w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 }),
}));
jest.mock("@/lib/order-labels/enrich", () => ({
  enrichLabelOrder: (o: LabelOrder) => ({
    ...o,
    tienda: { nombre: "KUNCA", logo_url: null },
    empresa: { razon: "ACME", ruc: null, direccion: null, telefono: null, logo_url: null },
    qr_url: "q",
  }),
}));
jest.mock("@/services/orderLabelsService", () => ({ fetchLabelSampleOrderIds: jest.fn(), fetchLabelPayload: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

// Con el nombre original, así los tests del plan se leen tal cual (`paginateLabel.mockReturnValue(…)`).
const paginateLabel = jest.mocked(paginateLabelFn);
const labelDocument = jest.mocked(labelDocumentFn);
const printLabelDocument = jest.mocked(printLabelDocumentFn);
const fetchLabelSampleOrderIds = jest.mocked(fetchLabelSampleOrderIdsFn);
const fetchLabelPayload = jest.mocked(fetchLabelPayloadFn);
const paginateMock = paginateLabel;
const printMock = printLabelDocument;
const sampleIdsMock = fetchLabelSampleOrderIds;
const payloadMock = fetchLabelPayload;
const measurerMock = jest.mocked(createIframeMeasurer);

const LABEL = '<div class="lbl">1</div>';
const COMPANY: LabelCompanyContext = { name: "ACME", stores: [{ id: "s-kunca", name: "KUNCA", logo_url: null }] };
const ERROR_LEGEND = "No pudimos cargar tus pedidos; se muestra uno de ejemplo.";
const REAL_LEGEND = "Pedido real de tu empresa: imprimir la prueba no cambia su estado.";

/** El ficticio con otro id, número, cliente y `nItems` ítems. */
const order = (id: string, numero: string, cliente: string, nItems: number): LabelOrder => {
  const base = fictitiousSampleOrder(null);
  const items = Array.from({ length: nItems }, (_, i) => base.items[i % base.items.length]);
  return { ...base, id, numero, cliente: { ...base.cliente, nombre: cliente }, items, unidades: nItems };
};

/** La sesión (tokenStore) en la empresa `companyId`, como la publica AuthContext. */
const sessionOf = (companyId: string) => tokenStore.set("tok", JSON.stringify(["u-1", companyId]));

function renderPreview(props: Partial<LivePreviewProps> = {}, { strict = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const base: LivePreviewProps = {
    companyId: "c1",
    tipo: "picking",
    template: labelTemplateFixture("picking"),
    paperSizes: [],
    company: COMPANY,
    subtitle: "Picking · 10 × 15 cm",
    ...props,
  };
  const ui = (p: LivePreviewProps) => {
    const tree = (
      <QueryClientProvider client={client}>
        <LivePreview {...p} />
      </QueryClientProvider>
    );
    return strict ? <StrictMode>{tree}</StrictMode> : tree;
  };
  const view = render(ui(base));
  return { ...view, rerenderWith: (patch: Partial<LivePreviewProps>) => view.rerender(ui({ ...base, ...patch })) };
}

const printButton = () => screen.getByRole("button", { name: /Imprimir prueba/ });
/** «Imprimir prueba» se habilita con la primera paginación (m3). */
const readyPrintButton = async () => {
  const button = await screen.findByRole("button", { name: /Imprimir prueba/ });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
};
const lastPaginatedOrder = () => paginateMock.mock.calls.at(-1)?.[2] as LabelRenderOrder;

beforeEach(() => jest.clearAllMocks());
beforeEach(() => {
  // R2: el `it.each` del indicador cambia el valor con mockReturnValue, que clearAllMocks no deshace.
  paginateMock.mockImplementation(() => ({ pages: [LABEL], overflow: false }));
  measurerMock.mockImplementation(() => ({ overflows: jest.fn(() => false), dispose: jest.fn() }));
  printMock.mockResolvedValue(undefined);
  sampleIdsMock.mockResolvedValue([]);
  payloadMock.mockResolvedValue([]);
  sessionOf("c1");
});
afterEach(() => jest.useRealTimers());

describe("fictitiousSampleOrder", () => {
  it("copia el ORD-158663 del mockup sin tracking, oficina, código ni clave, a domicilio con referencia y entrega", () => {
    expect(fictitiousSampleOrder("s-kunca")).toEqual({
      ...ORD_158663,
      // Revisión final M2: a domicilio con referencia y entrega, para que esos interruptores cambien la vista previa.
      entrega: "20/11/26",
      modalidad: "domicilio",
      agencia: null,
      direccion: "Av. Caminos del Inca 1250, Dpto 302",
      distrito: "Santiago de Surco",
      provincia: "Lima",
      departamento: "Lima",
      referencia: "Frente al parque",
      id: FICTITIOUS_ORDER_ID,
      store_id: "s-kunca",
      cliente: { ...ORD_158663.cliente, telefono: "984111222" },
      courier_id: null,
      courier: "Shalom",
      almacen: "Almacén principal",
      tracking: null,
      oficina: null,
      codigo_envio: null,
      clave: null,
      clave_oculta: false,
      asesora: "María Pérez", // el modelo ficticio trae asesora para que el dato «Asesora» se vea en la vista previa
    });
  });

  it("lleva el courier recibido", () => {
    expect(fictitiousSampleOrder(null, { id: "c-olva", name: "Olva Courier" })).toMatchObject({ store_id: null, courier_id: "c-olva", courier: "Olva Courier" });
  });
});

it("sin pedidos usa el ficticio ORD-158663", async () => {
  sampleIdsMock.mockResolvedValue([]);
  renderPreview();
  expect(await screen.findByRole("option", { name: "ORD-158663 · Pedido de ejemplo" })).toBeInTheDocument();
  expect(screen.getByText("Pedido de ejemplo con datos ficticios")).toBeInTheDocument();
  await waitFor(() => expect(paginateLabel).toHaveBeenCalledWith("picking", expect.anything(), expect.objectContaining({ numero: "ORD-158663" }), expect.anything(), expect.anything()));
  expect(payloadMock).not.toHaveBeenCalled();
});

it("si falla la carga de pedidos, avisa y usa el ficticio", async () => {
  sampleIdsMock.mockRejectedValue(new Error("500"));
  renderPreview();
  expect(await screen.findByText(ERROR_LEGEND)).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "ORD-158663 · Pedido de ejemplo" })).toBeInTheDocument();
  await waitFor(() => expect(paginateLabel).toHaveBeenCalledWith("picking", expect.anything(), expect.objectContaining({ numero: "ORD-158663" }), expect.anything(), expect.anything()));
});

it("si fallan los datos de los pedidos, también usa el ficticio", async () => {
  sampleIdsMock.mockResolvedValue(["o1"]);
  payloadMock.mockRejectedValue(new Error("404"));
  renderPreview();
  expect(await screen.findByText(ERROR_LEGEND)).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "ORD-158663 · Pedido de ejemplo" })).toBeInTheDocument();
});

it("lista los pedidos reales y cambia de pedido", async () => {
  sampleIdsMock.mockResolvedValue(["o1", "o2"]);
  payloadMock.mockResolvedValue([order("o1", "ORD-1", "Ana", 3), order("o2", "ORD-2", "Beto", 1)]);
  renderPreview();
  await userEvent.selectOptions(await screen.findByRole("combobox"), "o2");
  expect(screen.getByRole("option", { name: "ORD-2 · Beto · 1 ítem" })).toBeInTheDocument();
  await waitFor(() => expect(paginateLabel).toHaveBeenLastCalledWith("picking", expect.anything(), expect.objectContaining({ numero: "ORD-2" }), expect.anything(), expect.anything()));
  expect(screen.getByRole("option", { name: "ORD-1 · Ana · 3 ítems" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /Pedido de ejemplo/ })).not.toBeInTheDocument();
  expect(screen.getByText(REAL_LEGEND)).toBeInTheDocument();
  expect(payloadMock).toHaveBeenCalledWith(["o1", "o2"]);
});

it("mientras carga los pedidos muestra el esqueleto y no deja imprimir", () => {
  sampleIdsMock.mockReturnValue(new Promise(() => {}));
  const { container } = renderPreview();
  expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(printButton()).toBeDisabled();
  expect(paginateMock).not.toHaveBeenCalled();
});

it("la vista previa muestra las hojas paginadas", async () => {
  paginateMock.mockImplementation(() => ({ pages: ["<p>a</p>", "<p>b</p>"], overflow: false }));
  renderPreview();
  expect(await screen.findByTitle("Vista previa de etiqueta 2")).toHaveAttribute("srcdoc", "<html><p>b</p></html>");
  expect(screen.getByTitle("Vista previa de etiqueta 1")).toHaveAttribute("srcdoc", "<html><p>a</p></html>");
  expect(screen.getByText("Etiqueta 1/2")).toBeInTheDocument();
});

it("el ficticio usa la primera tienda de la sesión y el courier de la muestra", async () => {
  const onSampleOrderChange = jest.fn();
  const { rerenderWith } = renderPreview({ onSampleOrderChange, company: { ...COMPANY, stores: [{ id: "s-1", name: "UNO" }, { id: "s-2", name: "DOS" }] } });
  await waitFor(() => expect(paginateMock).toHaveBeenCalled());
  expect(lastPaginatedOrder()).toMatchObject({ store_id: "s-1", courier_id: null, courier: "Shalom" });

  const company = { ...COMPANY, stores: [] };
  rerenderWith({ onSampleOrderChange, company, sampleCourier: { id: "c-olva", name: "Olva Courier" } });
  await waitFor(() => expect(lastPaginatedOrder()).toMatchObject({ store_id: null, courier_id: "c-olva", courier: "Olva Courier" }));
  expect(onSampleOrderChange).toHaveBeenLastCalledWith(expect.objectContaining({ courier: "Olva Courier" }));
});

it.each([
  [{ pages: ["a"], overflow: false }, "Entra en 1 etiqueta"],
  [{ pages: ["a", "b"], overflow: false }, "Este pedido ocupa 2 etiquetas (con continuación)"],
  [{ pages: ["a"], overflow: true }, "El contenido no entra. Desactiva campos o usa un tamaño mayor."],
])("indicador %#", async (result, text) => { paginateLabel.mockReturnValue(result); renderPreview(); expect(await screen.findByText(text)).toBeInTheDocument(); });

it("el indicador es verde si entra y ámbar si no", async () => {
  const { rerenderWith } = renderPreview();
  expect(await screen.findByText("Entra en 1 etiqueta")).toHaveClass("text-emerald-600");
  paginateMock.mockImplementation(() => ({ pages: ["a", "b"], overflow: false }));
  rerenderWith({ template: labelTemplateFixture("picking", { size: "10x10" }) });
  expect(await screen.findByText("Este pedido ocupa 2 etiquetas (con continuación)")).toHaveClass("text-amber-600");
});

describe("si no se puede armar la vista previa", () => {
  const PREVIEW_ERROR = "No se pudo armar la vista previa. Revisa el diseño o elige otro pedido.";

  it("sin hojas, con el aviso en ámbar y sin poder imprimir", async () => {
    paginateMock.mockImplementation(() => {
      throw new Error("boom");
    });
    renderPreview();
    const message = await screen.findByText(PREVIEW_ERROR);
    expect(message).toHaveClass("text-amber-600");
    expect(screen.queryByTitle("Vista previa de etiqueta 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Entra en 1 etiqueta")).not.toBeInTheDocument();
    expect(printButton()).toBeDisabled();
  });

  it("si ya había una vista previa, la borra; y al volver a calcular bien, vuelve todo", async () => {
    const { rerenderWith } = renderPreview();
    expect(await screen.findByTitle("Vista previa de etiqueta 1")).toBeInTheDocument();
    await readyPrintButton();

    paginateMock.mockImplementation(() => {
      throw new Error("boom");
    });
    rerenderWith({ template: labelTemplateFixture("picking", { size: "10x10" }) });
    expect(await screen.findByText(PREVIEW_ERROR)).toBeInTheDocument();
    expect(screen.queryByTitle("Vista previa de etiqueta 1")).not.toBeInTheDocument();
    expect(printButton()).toBeDisabled();

    paginateMock.mockImplementation(() => ({ pages: [LABEL], overflow: false }));
    rerenderWith({ template: labelTemplateFixture("picking", { size: "t80" }) });
    expect(await screen.findByText("Entra en 1 etiqueta")).toBeInTheDocument();
    expect(screen.queryByText(PREVIEW_ERROR)).not.toBeInTheDocument();
    await readyPrintButton();
  });
});

it("«Imprimir prueba» imprime el mismo documento", async () => {
  renderPreview();
  await userEvent.click(await readyPrintButton());
  expect(labelDocument).toHaveBeenLastCalledWith(["<div class=\"lbl\">1</div>"], expect.anything(), expect.anything(), "Prueba · ORD-158663");
  expect(printLabelDocument).toHaveBeenCalledWith("<html><div class=\"lbl\">1</div></html>", expect.objectContaining({ shouldPrint: expect.any(Function) }));
});

it("«Imprimir prueba» queda deshabilitado mientras imprime y vuelve al terminar", async () => {
  let finish!: () => void;
  printMock.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  renderPreview();
  const button = await readyPrintButton();
  await userEvent.click(button);
  expect(button).toBeDisabled();
  await userEvent.click(button);
  expect(printMock).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(button).toBeEnabled();
});

it("si no se puede imprimir, avisa", async () => {
  printMock.mockRejectedValue(new Error("sin ventana"));
  renderPreview();
  const button = await readyPrintButton();
  await userEvent.click(button);
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo abrir la impresión."));
  expect(button).toBeEnabled();
});

it("si se cierra el editor mientras espera imágenes y letras, no abre el diálogo de impresión", async () => {
  let finish!: () => void;
  printMock.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const { unmount } = renderPreview();
  await userEvent.click(await readyPrintButton());
  const shouldPrint = printMock.mock.calls[0][1]?.shouldPrint;
  expect(shouldPrint?.()).toBe(true);
  unmount();
  expect(shouldPrint?.()).toBe(false);
  await act(async () => finish());
  expect(toast.error).not.toHaveBeenCalled();
});

it("si la sesión cambia de empresa mientras espera, no abre el diálogo de impresión", async () => {
  printMock.mockImplementation(() => new Promise<void>(() => {}));
  renderPreview();
  await userEvent.click(await readyPrintButton());
  const shouldPrint = printMock.mock.calls[0][1]?.shouldPrint;
  sessionOf("c2");
  expect(shouldPrint?.()).toBe(false);
});

it("libera el medidor al desmontar", async () => {
  const { unmount } = renderPreview();
  await waitFor(() => expect(paginateMock).toHaveBeenCalled());
  const measurer = measurerMock.mock.results[0].value as { dispose: jest.Mock };
  expect(measurer.dispose).not.toHaveBeenCalled();
  unmount();
  expect(measurer.dispose).toHaveBeenCalledTimes(1);
});

it("con StrictMode vuelve a crear el medidor y mide con uno vivo (m1)", async () => {
  renderPreview({}, { strict: true });
  await waitFor(() => expect(paginateMock).toHaveBeenCalled());
  const used = paginateMock.mock.calls.at(-1)?.[4] as unknown as { dispose: jest.Mock };
  expect(measurerMock.mock.results.map((r) => r.value)).toContain(used);
  expect(used.dispose).not.toHaveBeenCalled();
});

it("avisa el pedido elegido una vez por pedido, no en cada recálculo", async () => {
  const onSampleOrderChange = jest.fn();
  const { rerenderWith } = renderPreview({ onSampleOrderChange });
  await waitFor(() => expect(onSampleOrderChange).toHaveBeenCalledTimes(1));
  expect(onSampleOrderChange).toHaveBeenCalledWith(expect.objectContaining({ numero: "ORD-158663" }));
  await waitFor(() => expect(paginateMock).toHaveBeenCalledTimes(1));

  // Otra plantilla y otra función de aviso (como un callback en línea del padre): recalcula, pero no vuelve a avisar.
  const otherCallback = jest.fn();
  rerenderWith({ onSampleOrderChange: otherCallback, template: labelTemplateFixture("picking", { size: "10x10" }) });
  await waitFor(() => expect(paginateMock).toHaveBeenCalledTimes(2));
  expect(onSampleOrderChange).toHaveBeenCalledTimes(1);
  expect(otherCallback).not.toHaveBeenCalled();
});

it("avisa de nuevo al elegir otro pedido", async () => {
  const onSampleOrderChange = jest.fn();
  sampleIdsMock.mockResolvedValue(["o1", "o2"]);
  payloadMock.mockResolvedValue([order("o1", "ORD-1", "Ana", 3), order("o2", "ORD-2", "Beto", 1)]);
  renderPreview({ onSampleOrderChange });
  await userEvent.selectOptions(await screen.findByRole("combobox"), "o2");
  await waitFor(() => expect(onSampleOrderChange).toHaveBeenCalledTimes(2));
  expect(onSampleOrderChange.mock.calls.map(([o]) => o?.numero)).toEqual(["ORD-1", "ORD-2"]);
});

it("espera 150 ms desde el último cambio y calcula una sola vez", async () => {
  jest.useFakeTimers();
  const { rerenderWith } = renderPreview();
  await screen.findByRole("option", { name: "ORD-158663 · Pedido de ejemplo" });
  await act(async () => { jest.advanceTimersByTime(150); });
  expect(paginateMock).toHaveBeenCalledTimes(1);

  const last = labelTemplateFixture("picking", { size: "t80" });
  rerenderWith({ template: labelTemplateFixture("picking", { size: "10x10" }) });
  act(() => { jest.advanceTimersByTime(100); });
  rerenderWith({ template: last });
  act(() => { jest.advanceTimersByTime(149); });
  expect(paginateMock).toHaveBeenCalledTimes(1);
  act(() => { jest.advanceTimersByTime(1); });
  expect(paginateMock).toHaveBeenCalledTimes(2);
  expect(paginateMock.mock.calls[1][1]).toBe(last);
});

it("al desmontar descarta el cálculo pendiente", async () => {
  jest.useFakeTimers();
  const { rerenderWith, unmount } = renderPreview();
  await screen.findByRole("option", { name: "ORD-158663 · Pedido de ejemplo" });
  await act(async () => { jest.advanceTimersByTime(150); });
  rerenderWith({ template: labelTemplateFixture("picking", { size: "10x10" }) });
  unmount();
  act(() => { jest.advanceTimersByTime(500); });
  expect(paginateMock).toHaveBeenCalledTimes(1);
});

it("con la sesión en otra empresa no pide los pedidos y usa el ficticio", async () => {
  sessionOf("c2");
  renderPreview({ companyId: "c1" });
  expect(await screen.findByText(ERROR_LEGEND)).toBeInTheDocument();
  expect(sampleIdsMock).not.toHaveBeenCalled();
  expect(payloadMock).not.toHaveBeenCalled();
});

it("al cambiar de empresa no muestra ni imprime los pedidos de la anterior", async () => {
  sampleIdsMock.mockResolvedValue(["o1"]);
  payloadMock.mockResolvedValue([order("o1", "ORD-1", "Ana", 3)]);
  const { rerenderWith } = renderPreview();
  expect(await screen.findByRole("option", { name: "ORD-1 · Ana · 3 ítems" })).toBeInTheDocument();
  await readyPrintButton();

  sessionOf("c2");
  sampleIdsMock.mockResolvedValue(["o9"]);
  payloadMock.mockResolvedValue([order("o9", "ORD-9", "Zoe", 1)]);
  rerenderWith({ companyId: "c2", company: { name: "OTRA", stores: [] } });
  expect(printButton()).toBeDisabled();
  expect(screen.queryByRole("option", { name: "ORD-1 · Ana · 3 ítems" })).not.toBeInTheDocument();
  expect(await screen.findByRole("option", { name: "ORD-9 · Zoe · 1 ítem" })).toBeInTheDocument();
  await waitFor(() => expect(lastPaginatedOrder()).toMatchObject({ numero: "ORD-9" }));
});
