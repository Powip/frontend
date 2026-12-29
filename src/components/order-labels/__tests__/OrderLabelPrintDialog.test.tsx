/**
 * FEAT-40 F5 — modal «Vista previa de etiquetas» (`OrderLabelPrintDialog`, plan-F5 Tarea 2, rulings P2(b), P2(f) y P5):
 * vista previa e impresión por lote de papel, «Editar plantilla» y el aviso de papel. Sin ganchos (Tarea 3).
 */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { defaultTemplate, shalomVariant } from "@/lib/order-labels/__tests__/fixtures";
import type { BuiltLabelGroup } from "@/lib/order-labels/build";
import { labelDocument } from "@/lib/order-labels/document";
import { printLabelDocument } from "@/lib/order-labels/print";
import { labelSize } from "@/lib/order-labels/sizes";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { OrderLabelPrintDialog } from "../OrderLabelPrintDialog";
import { useBuiltLabels, type BuiltLabelsState } from "../useBuiltLabels";

const mockRetry = jest.fn();
/** Lo que devuelve `useBuiltLabels` por pestaña (sin fijar: cargando). */
const mockStates = new Map<LabelTipo, BuiltLabelsState>();
let mockRole = "ADMINISTRADOR";

jest.mock("../useBuiltLabels", () => ({
  useBuiltLabels: jest.fn((_orders: unknown, tipo: LabelTipo) => ({
    state: mockStates.get(tipo) ?? { status: "loading", done: 0, total: 0 },
    retry: mockRetry,
  })),
}));
jest.mock("@/lib/order-labels/print", () => ({ printLabelDocument: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/components/order-labels/LabelPreviewStage", () => ({
  LabelPreviewStage: ({ sheets }: { sheets: { caption: string | null }[] }) => (
    <div data-testid="stage">{sheets.map((s) => s.caption).join("|")}</div>
  ),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "u-1", role: mockRole }, company: { id: "co-1" } } }),
}));
// Un <a> simple; como el Link de Next, no deja que el navegador navegue (jsdom no navega).
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), info: jest.fn(), success: jest.fn() } }));

function group(key: string, name: string, orderIds: string[], labels: string[], template?: LabelTemplate, overflowOrderIds: string[] = []): BuiltLabelGroup {
  const t = template ?? defaultTemplate("picking", { size: key });
  return { key, name, template: t, size: labelSize(t, []), labels, orderIds, overflowOrderIds };
}
const ready = (tipo: LabelTipo, groups: BuiltLabelGroup[]) => mockStates.set(tipo, { status: "ready", groups });
const loading = (tipo: LabelTipo, done: number, total: number) => mockStates.set(tipo, { status: "loading", done, total });
const failed = (tipo: LabelTipo, message: string) => mockStates.set(tipo, { status: "error", message });
const groupsOf = (tipo: LabelTipo) => (mockStates.get(tipo) as { groups: BuiltLabelGroup[] }).groups;

const onClose = jest.fn();
const two = { orders: [{ id: "o-1", orderNumber: "ORD-1" }, { id: "o-2", orderNumber: "ORD-2" }] };
const withShouldPrint = expect.objectContaining({ shouldPrint: expect.any(Function) });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(printLabelDocument).mockResolvedValue(undefined);
  mockStates.clear();
  localStorage.clear();
  mockRole = "ADMINISTRADOR";
});
afterEach(() => jest.restoreAllMocks());

it("título, bajada del mockup y un botón cuando hay un solo tamaño", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1", "o-2"], ["<div class=\"lbl\">1</div>", "<div class=\"lbl\">2</div>", "<div class=\"lbl\">3</div>"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByRole("heading", { name: "Vista previa de etiquetas" })).toBeInTheDocument();
  expect(screen.getByText("2 pedido(s) · 3 etiqueta(s) de picking. Lo que ves aquí es exactamente lo que se imprime. Abrir o cerrar esta vista no cambia el estado de los pedidos.")).toBeInTheDocument();
  expect(screen.getByText("Tamaño: 10 × 15 cm")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  const g = groupsOf("picking")[0];
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(printLabelDocument).toHaveBeenCalledWith(labelDocument(g.labels, g.template, g.size, "Etiquetas picking - 10 × 15 cm"), withShouldPrint);
});

it("un botón por lote con su cantidad de etiquetas e información de tamaños", () => {
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["a", "b"]), group("10x15", "10 × 15 cm", ["o-2"], ["c"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  expect(screen.getByRole("button", { name: "Imprimir lote 10 × 10 cm (2)" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Imprimir lote 10 × 15 cm (1)" })).toBeInTheDocument();
  expect(screen.getByText("Tamaño: 10 × 10 cm / 10 × 15 cm · un lote por tamaño de papel")).toBeInTheDocument();
  expect(screen.getByText("10 × 10 cm · 2 etiqueta(s)")).toBeInTheDocument();
  expect(screen.getByText("10 × 15 cm · 1 etiqueta(s)")).toBeInTheDocument();
});

it("cada lote se imprime con su papel y su nombre (group.size / group.name), no con template.size", async () => {
  // La plantilla apunta a una medida borrada: el lote ya viene resuelto a 10 × 15 por F2.
  const ghost = defaultTemplate("despacho", { size: "ps-borrada" });
  const deleted: BuiltLabelGroup = { ...group("10x15", "10 × 15 cm", ["o-1"], ["x"]), template: ghost };
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-2"], ["y"]), deleted]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir lote 10 × 15 cm (1)" }));
  expect(printLabelDocument).toHaveBeenCalledWith(labelDocument(["x"], ghost, deleted.size, "Etiquetas despacho - 10 × 15 cm"), withShouldPrint);
});

it("título del documento con un solo pedido", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog orders={[two.orders[0]]} initialTab="picking" onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  expect(jest.mocked(printLabelDocument).mock.calls[0][0]).toContain("<title>Etiqueta picking - ORD-1</title>");
});

it("pestañas: cambiar a Despacho pide ese tipo", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["y"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  expect(useBuiltLabels).toHaveBeenLastCalledWith(two.orders, "despacho");
  expect(screen.getByText(/etiqueta\(s\) de despacho/)).toBeInTheDocument();
});

it("avisa cada cambio de pestaña con onTabChange (el hook lo usa para saber la pestaña actual)", async () => {
  const onTabChange = jest.fn();
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["y"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} onTabChange={onTabChange} />);
  expect(onTabChange).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  expect(onTabChange).toHaveBeenLastCalledWith("despacho");
  await userEvent.click(screen.getByRole("tab", { name: "Picking" }));
  expect(onTabChange).toHaveBeenLastCalledWith("picking");
  // Radix avisa el mismo valor al apretar y al enfocar: repetirlo no cambia nada.
  expect(new Set(onTabChange.mock.calls.map(([tab]) => tab))).toEqual(new Set(["despacho", "picking"]));
});

it("aviso por lote cuando un pedido no entra; se puede imprimir igual", () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1", "o-2"], ["x", "y"], undefined, ["o-2"])]);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["x"], undefined, ["o-1"])]);
  const { rerender } = render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByRole("alert")).toHaveTextContent("ORD-2 no entra en 10 × 15 cm aunque se divida en 6 etiquetas. Se imprime cortado: desactiva campos o usa un papel más grande.");
  expect(screen.getByRole("button", { name: "Imprimir / Guardar PDF" })).toBeEnabled();
  rerender(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} key="d" />);
  expect(screen.getByRole("alert")).toHaveTextContent("ORD-1 no entra en una etiqueta de 10 × 10 cm. Se imprime cortado: desactiva campos o usa un papel más grande.");
});

it("aviso de pedido que no entra: con un bloque agrandado también sugiere bajar el «Tamaño del texto»; sin agrandar queda igual", () => {
  const base = group("10x10", "10 × 10 cm", ["o-1"], ["x"], undefined, ["o-1"]);
  const big = defaultTemplate("despacho", { size: "10x10" });
  big.config.blocks = big.config.blocks.map((b) => (b.id === "ident" ? { ...b, size: "xl" as const } : b));
  ready("despacho", [{ ...base, template: big }]);
  const { rerender } = render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  expect(screen.getByRole("alert")).toHaveTextContent("desactiva campos o usa un papel más grande. También puedes bajar el «Tamaño del texto» de algún bloque.");
  // el bloque agrandado está apagado: bajarlo no ayudaría
  const off = { ...big, config: { ...big.config, blocks: big.config.blocks.map((b) => (b.id === "ident" ? { ...b, on: false } : b)) } };
  ready("despacho", [{ ...base, template: off }]);
  rerender(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} key="off" />);
  expect(screen.getByRole("alert")).not.toHaveTextContent("Tamaño del texto");
});

it("vista previa limitada a 12 hojas por lote", () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], Array.from({ length: 30 }, (_, i) => `<div class="lbl">${i}</div>`))]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByTestId("stage").textContent!.split("|")).toHaveLength(12);
  expect(screen.getByText("Vista previa de las primeras 12 hojas de 30. Se imprimen todas.")).toBeInTheDocument();
});

it("leyenda «i de N» bajo cada hoja (mockup L834), también con una sola hoja", () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByTestId("stage")).toHaveTextContent(/^1 de 1$/);
});

it("la leyenda cuenta todas las hojas de la pestaña, de todos los lotes (A4 cuenta hojas, no etiquetas)", async () => {
  const a4 = defaultTemplate("despacho", { size: "a4", a4_por_hoja: 4 });
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [
    group("10x10", "10 × 10 cm", ["o-1"], ["a", "b"]),
    group("a4:4", "A4 · 4 por hoja", ["o-2"], ["c", "d", "e", "f", "g"], a4),
  ]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  expect(screen.getAllByTestId("stage").map((s) => s.textContent)).toEqual(["1 de 4|2 de 4", "3 de 4|4 de 4"]);
  // Cambiar de pestaña cuenta solo las hojas de esa pestaña.
  await userEvent.click(screen.getByRole("tab", { name: "Picking" }));
  expect(screen.getAllByTestId("stage").map((s) => s.textContent)).toEqual(["1 de 1"]);
});

it("con un lote recortado, el lote siguiente sigue contando desde el total de hojas, no desde las que se ven", () => {
  const many = Array.from({ length: 14 }, (_, i) => `<i>${i}</i>`);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], many), group("10x15", "10 × 15 cm", ["o-2"], ["z"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  const [first, second] = screen.getAllByTestId("stage").map((s) => s.textContent!.split("|"));
  expect(first).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1} de 15`));
  expect(second).toEqual(["15 de 15"]);
});

it("el recorte cuenta hojas, no etiquetas: A4 · 4 por hoja con 30 etiquetas son 8 hojas y no se recorta", () => {
  const a4 = defaultTemplate("picking", { size: "a4", a4_por_hoja: 4 });
  ready("picking", [group("a4:4", "A4 · 4 por hoja", ["o-1"], Array.from({ length: 30 }, (_, i) => `<i>${i}</i>`), a4)]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByTestId("stage").textContent!.split("|")).toHaveLength(8);
  expect(screen.queryByText(/Vista previa de las primeras/)).toBeNull();
});

it("cargando y error con Reintentar", async () => {
  loading("picking", 20, 100);
  const { rerender } = render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByText("Generando etiquetas… 20 de 100")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Imprimir/ })).toBeNull();
  failed("picking", "No se pudieron cargar las etiquetas. Revisa tu conexión y reintenta.");
  rerender(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByText("No se pudieron cargar las etiquetas. Revisa tu conexión y reintenta.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Imprimir/ })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(mockRetry).toHaveBeenCalledTimes(1);
});

it("si el navegador no abre la impresión, lo dice y se puede volver a intentar", async () => {
  jest.mocked(printLabelDocument).mockRejectedValueOnce(new Error("x"));
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  expect(toast.error).toHaveBeenCalledWith("No se pudo abrir la impresión.");
  expect(screen.getByRole("button", { name: "Imprimir / Guardar PDF" })).toBeEnabled();
});

it("mientras imprime un lote, todos los botones de lote quedan deshabilitados (un clic = una impresión)", async () => {
  let resolve!: () => void;
  jest.mocked(printLabelDocument).mockReturnValueOnce(new Promise<void>((r) => { resolve = r; }));
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["a"]), group("10x15", "10 × 15 cm", ["o-2"], ["b"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  const first = screen.getByRole("button", { name: "Imprimir lote 10 × 10 cm (1)" });
  const second = screen.getByRole("button", { name: "Imprimir lote 10 × 15 cm (1)" });
  await userEvent.click(first);
  expect(first).toBeDisabled();
  expect(second).toBeDisabled();
  await userEvent.click(first);
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  expect(first).toBeEnabled();
  expect(second).toBeEnabled();
});

it("isCurrent false → no imprime picking ni despacho", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["y"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" isCurrent={() => false} onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  expect(printLabelDocument).not.toHaveBeenCalled();
  expect(toast.error).not.toHaveBeenCalled();
});

it("shouldPrint deja de valer al cerrar o si la sesión cambia, y un fallo posterior no avisa", async () => {
  let current = true;
  let reject!: (e: Error) => void;
  jest.mocked(printLabelDocument).mockReturnValueOnce(new Promise<void>((_, r) => { reject = r; }));
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  const { unmount } = render(<OrderLabelPrintDialog {...two} initialTab="picking" isCurrent={() => current} onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  const { shouldPrint } = jest.mocked(printLabelDocument).mock.calls[0][1]!;
  expect(shouldPrint!()).toBe(true);
  current = false;
  expect(shouldPrint!()).toBe(false);
  current = true;
  unmount();
  expect(shouldPrint!()).toBe(false);
  await act(async () => reject(new Error("x")));
  expect(toast.error).not.toHaveBeenCalled();
});

it("«Editar plantilla» solo para administradores, con la pestaña y el courier de la variante", async () => {
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["x"], shalomVariant())]);
  render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  const link = screen.getByRole("link", { name: "Editar plantilla" });
  expect(link).toHaveAttribute("href", "/configuracion/etiquetas?tab=despacho&courier=cour-shalom");
  await userEvent.click(link);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("«Editar plantilla»: la General de despacho va sin courier y picking va a su pestaña", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [group("10x15", "10 × 15 cm", ["o-1"], ["y"], defaultTemplate("despacho"))]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByRole("link", { name: "Editar plantilla" })).toHaveAttribute("href", "/configuracion/etiquetas?tab=picking");
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  expect(screen.getByRole("link", { name: "Editar plantilla" })).toHaveAttribute("href", "/configuracion/etiquetas?tab=despacho");
});

it("«Editar plantilla» en Despacho queda deshabilitado mientras se genera (no lleva a la General si el primero usa variante)", () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  loading("despacho", 0, 2);
  const { rerender } = render(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  expect(screen.queryByRole("link", { name: "Editar plantilla" })).toBeNull();
  expect(screen.getByRole("button", { name: "Editar plantilla" })).toBeDisabled();
  // Listo: el enlace lleva a la variante del primer lote.
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["y"], shalomVariant())]);
  rerender(<OrderLabelPrintDialog {...two} initialTab="despacho" onClose={onClose} />);
  expect(screen.getByRole("link", { name: "Editar plantilla" })).toHaveAttribute("href", "/configuracion/etiquetas?tab=despacho&courier=cour-shalom");
  expect(onClose).not.toHaveBeenCalled();
});

it("«Editar plantilla» en Despacho con error también queda deshabilitado; Picking cargando sigue habilitado", async () => {
  loading("picking", 0, 2);
  failed("despacho", "No se pudieron cargar las etiquetas. Revisa tu conexión y reintenta.");
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  // Picking tiene una sola plantilla: el enlace no depende de lo que se esté generando.
  expect(screen.getByRole("link", { name: "Editar plantilla" })).toHaveAttribute("href", "/configuracion/etiquetas?tab=picking");
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  expect(screen.queryByRole("link", { name: "Editar plantilla" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Editar plantilla" }));
  expect(onClose).not.toHaveBeenCalled();
});

it("sin rol de administrador no hay «Editar plantilla»", () => {
  mockRole = "VENDEDOR";
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.queryByRole("link", { name: "Editar plantilla" })).toBeNull();
});

it("aviso de papel la primera vez por empresa; «Entendido» lo guarda", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  const { unmount } = render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByRole("status")).toHaveTextContent("Las etiquetas ahora salen en 10 × 15 cm.");
  expect(screen.getByText("Las etiquetas ahora salen en 10 × 15 cm. Configura en tu impresora el mismo tamaño o cámbialo en Configuración → Etiquetas e impresión.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Entendido" }));
  expect(localStorage.getItem("powip.orderLabels.paperNoticeSeen.co-1")).toBe("1");
  expect(screen.queryByText(/Las etiquetas ahora salen en/)).toBeNull();
  unmount();
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.queryByText(/Las etiquetas ahora salen en/)).toBeNull();
});

it("el aviso de papel usa el primer lote de la pestaña", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  ready("despacho", [group("10x10", "10 × 10 cm", ["o-1"], ["y"]), group("10x15", "10 × 15 cm", ["o-2"], ["z"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  expect(screen.getByText(/^Las etiquetas ahora salen en 10 × 10 cm\./)).toBeInTheDocument();
});

it("localStorage que falla no rompe el modal", async () => {
  jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqueado"); });
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqueado"); });
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  expect(screen.getByText(/Las etiquetas ahora salen en 10 × 15 cm/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Entendido" }));
  expect(screen.queryByText(/Las etiquetas ahora salen en/)).toBeNull();
});

it("«Cerrar» llama a onClose", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("Escape también cierra, una sola vez", async () => {
  ready("picking", [group("10x15", "10 × 15 cm", ["o-1"], ["x"])]);
  render(<OrderLabelPrintDialog {...two} initialTab="picking" onClose={onClose} />);
  await userEvent.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(1);
});
