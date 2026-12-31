/**
 * FEAT-40 F5 — ganchos de estado del modal «Vista previa de etiquetas» (plan-F5 Tarea 3; rulings P2(b), P2(f), P5;
 * preflight m4 y m6): solo al imprimir un lote de picking, cada pedido a lo sumo una vez por gancho y por apertura, y el
 * paso «¿Marcar como PREPARADO?».
 */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { defaultTemplate } from "@/lib/order-labels/__tests__/fixtures";
import type { BuiltLabelGroup } from "@/lib/order-labels/build";
import { printLabelDocument } from "@/lib/order-labels/print";
import { labelSize } from "@/lib/order-labels/sizes";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { OrderLabelPrintDialog } from "../OrderLabelPrintDialog";
import type { BuiltLabelsState } from "../useBuiltLabels";

const mockStates = new Map<LabelTipo, BuiltLabelsState>();

jest.mock("../useBuiltLabels", () => ({
  useBuiltLabels: jest.fn((_orders: unknown, tipo: LabelTipo) => ({
    state: mockStates.get(tipo) ?? { status: "loading", done: 0, total: 0 },
    retry: jest.fn(),
  })),
}));
jest.mock("@/lib/order-labels/print", () => ({ printLabelDocument: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/components/order-labels/LabelPreviewStage", () => ({
  LabelPreviewStage: ({ sheets }: { sheets: { caption: string | null }[] }) => (
    <div data-testid="stage">{sheets.map((s) => s.caption).join("|")}</div>
  ),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "u-1", role: "ADMINISTRADOR" }, company: { id: "co-1" } } }),
}));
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

function group(key: string, name: string, orderIds: string[], labels: string[], template?: LabelTemplate): BuiltLabelGroup {
  const t = template ?? defaultTemplate("picking", { size: key });
  return { key, name, template: t, size: labelSize(t, []), labels, orderIds, overflowOrderIds: [] };
}

const STALE = "Los pedidos cambiaron. Vuelve a abrir la vista previa para imprimir.";
const onClose = jest.fn();
const three = [{ id: "o-1", orderNumber: "ORD-1" }, { id: "o-2", orderNumber: "ORD-2" }, { id: "o-3", orderNumber: "ORD-3" }];
const lote1 = () => screen.getByRole("button", { name: "Imprimir lote 10 × 10 cm (2)" });
const lote2 = () => screen.getByRole("button", { name: "Imprimir lote 10 × 15 cm (1)" });
const confirmButton = () => screen.getByRole("button", { name: "Sí, marcar como PREPARADO" });
const confirmHeading = () => screen.queryByRole("heading", { name: "¿Marcar como PREPARADO?" });
/** Una promesa que el test resuelve a mano. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(printLabelDocument).mockResolvedValue(undefined);
  mockStates.clear();
  localStorage.clear();
  // Picking: dos lotes (10 × 10 con o-1 y o-2, 10 × 15 con o-3). Despacho: un lote con los tres.
  mockStates.set("picking", {
    status: "ready",
    groups: [group("10x10", "10 × 10 cm", ["o-1", "o-2"], ["a", "b"]), group("10x15", "10 × 15 cm", ["o-3"], ["c"])],
  });
  mockStates.set("despacho", {
    status: "ready",
    groups: [group("10x15", "10 × 15 cm", ["o-1", "o-2", "o-3"], ["x", "y", "z"], defaultTemplate("despacho"))],
  });
});
afterEach(() => jest.restoreAllMocks());

it("afterPrint después de imprimir, una vez por pedido", async () => {
  const afterPrint = jest.fn();
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(afterPrint).toHaveBeenCalledWith(["o-1", "o-2"]);
  expect(jest.mocked(printLabelDocument).mock.invocationCallOrder[0]).toBeLessThan(afterPrint.mock.invocationCallOrder[0]);
  await userEvent.click(lote1());
  await userEvent.click(lote2());
  expect(afterPrint.mock.calls).toEqual([[["o-1", "o-2"]], [["o-3"]]]);
});

it("beforePrint false no imprime y se puede reintentar; true imprime y no se repite", async () => {
  const beforePrint = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" beforePrint={beforePrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(printLabelDocument).not.toHaveBeenCalled();
  await userEvent.click(lote1());
  await userEvent.click(lote1());
  expect(beforePrint.mock.calls).toEqual([[["o-1", "o-2"]], [["o-1", "o-2"]]]);
  expect(printLabelDocument).toHaveBeenCalledTimes(2);
});

it("beforePrint que lanza: no imprime, el botón vuelve a habilitarse y se puede reintentar", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const beforePrint = jest.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(true);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" beforePrint={beforePrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(printLabelDocument).not.toHaveBeenCalled();
  expect(lote1()).toBeEnabled();
  await userEvent.click(lote1());
  expect(beforePrint.mock.calls).toEqual([[["o-1", "o-2"]], [["o-1", "o-2"]]]);
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
});

it("doble clic: una impresión y un PATCH", async () => {
  let release!: () => void;
  jest.mocked(printLabelDocument).mockReturnValueOnce(new Promise<void>((r) => { release = r; }));
  const afterPrint = jest.fn();
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(lote1()).toBeDisabled();
  await userEvent.click(lote1());
  await act(async () => release());
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(afterPrint).toHaveBeenCalledTimes(1);
  // Candado por ref (T2 → T3): dos clics en el mismo turno, antes de que React pinte el botón deshabilitado.
  const second = deferred();
  jest.mocked(printLabelDocument).mockReturnValueOnce(second.promise);
  const button = lote2();
  act(() => {
    button.click();
    button.click();
  });
  await act(async () => second.resolve());
  expect(printLabelDocument).toHaveBeenCalledTimes(2);
  expect(afterPrint.mock.calls).toEqual([[["o-1", "o-2"]], [["o-3"]]]);
});

it("afterPrint que lanza: el botón vuelve a habilitarse y no se repite el gancho", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const afterPrint = jest.fn().mockRejectedValue(new Error("x"));
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(lote1()).toBeEnabled();
  await userEvent.click(lote1());
  expect(printLabelDocument).toHaveBeenCalledTimes(2);
  expect(afterPrint).toHaveBeenCalledTimes(1);
});

it("isCurrent false: ningún gancho (y beforePrint pendiente no imprime)", async () => {
  const afterPrint = jest.fn(); const beforePrint = jest.fn().mockResolvedValue(true);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => false} beforePrint={beforePrint} afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(beforePrint).not.toHaveBeenCalled();
  expect(afterPrint).not.toHaveBeenCalled();
  expect(printLabelDocument).not.toHaveBeenCalled();
});

it("isCurrent false con ganchos: no imprime picking ni despacho y no llama ningún gancho", async () => {
  const hooks = { beforePrint: jest.fn().mockResolvedValue(true), afterPrint: jest.fn(), afterPrintConfirm: jest.fn() };
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => false} {...hooks} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(lote2());
  await userEvent.click(screen.getByRole("tab", { name: "Despacho" }));
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  expect(printLabelDocument).not.toHaveBeenCalled();
  for (const h of Object.values(hooks)) expect(h).not.toHaveBeenCalled();
  expect(confirmHeading()).toBeNull();
});

it("si el pedido deja de ser vigente tras beforePrint, cierra con aviso", async () => {
  let current = true;
  const ok = deferred<boolean>();
  const afterPrint = jest.fn();
  const afterPrintConfirm = jest.fn();
  render(
    <OrderLabelPrintDialog
      orders={three}
      initialTab="picking"
      isCurrent={() => current}
      beforePrint={() => ok.promise}
      afterPrint={afterPrint}
      afterPrintConfirm={afterPrintConfirm}
      onClose={onClose}
    />,
  );
  await userEvent.click(lote1());
  current = false;
  await act(async () => ok.resolve(true));
  expect(printLabelDocument).not.toHaveBeenCalled();
  expect(afterPrint).not.toHaveBeenCalled();
  expect(confirmHeading()).toBeNull();
  // Montado: no se queda callado (auditoría, ronda de ajustes).
  expect(toast.info).toHaveBeenCalledTimes(1);
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("la sesión cambia mientras imprime (P2(f)): sin afterPrint ni paso de confirmación", async () => {
  let current = true;
  const printed = deferred();
  jest.mocked(printLabelDocument).mockReturnValueOnce(printed.promise);
  const afterPrint = jest.fn();
  const afterPrintConfirm = jest.fn();
  render(
    <OrderLabelPrintDialog
      orders={three}
      initialTab="picking"
      isCurrent={() => current}
      afterPrint={afterPrint}
      afterPrintConfirm={afterPrintConfirm}
      onClose={onClose}
    />,
  );
  await userEvent.click(lote1());
  current = false;
  await act(async () => printed.resolve());
  expect(afterPrint).not.toHaveBeenCalled();
  expect(confirmHeading()).toBeNull();
  expect(screen.queryByRole("button", { name: "Marcar como PREPARADO" })).toBeNull();
  expect(afterPrintConfirm).not.toHaveBeenCalled();
  // La pantalla recargó con la impresión en curso y el modal sigue montado: avisa y cierra, sin afterPrint.
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("despacho, abrir y cerrar no llaman ningún gancho", async () => {
  const hooks = { beforePrint: jest.fn().mockResolvedValue(true), afterPrint: jest.fn(), afterPrintConfirm: jest.fn() };
  render(<OrderLabelPrintDialog orders={three} initialTab="despacho" {...hooks} onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  for (const h of Object.values(hooks)) expect(h).not.toHaveBeenCalled();
  expect(toast.info).not.toHaveBeenCalled();
});

it("cerrar mientras beforePrint espera: no imprime ni llama afterPrint", async () => {
  let ok!: (v: boolean) => void;
  const afterPrint = jest.fn();
  const { unmount } = render(<OrderLabelPrintDialog orders={three} initialTab="picking" beforePrint={() => new Promise((r) => { ok = r; })} afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  unmount();
  await act(async () => ok(true));
  expect(printLabelDocument).not.toHaveBeenCalled();
  expect(afterPrint).not.toHaveBeenCalled();
});

it("confirmación: solo los del lote impreso; sigue abierto para el otro lote", async () => {
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(screen.getByRole("heading", { name: "¿Marcar como PREPARADO?" })).toBeInTheDocument();
  expect(screen.getByText("Confirma solo si las etiquetas se imprimieron o se guardaron como PDF.")).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Pedidos a actualizar" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["ORD-1", "ORD-2"]);
  await userEvent.click(screen.getByRole("button", { name: "Sí, marcar como PREPARADO" }));
  expect(afterPrintConfirm).toHaveBeenCalledWith(["o-1", "o-2"]);
  expect(onClose).not.toHaveBeenCalled();
  await userEvent.click(lote2());
  await userEvent.click(screen.getByRole("button", { name: "Sí, marcar como PREPARADO" }));
  expect(afterPrintConfirm).toHaveBeenLastCalledWith(["o-3"]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("«Volver» no cambia nada; cerrar con impresos sin confirmar avisa", async () => {
  const afterPrintConfirm = jest.fn();
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  expect(screen.getByRole("button", { name: "Marcar como PREPARADO" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  expect(afterPrintConfirm).not.toHaveBeenCalled();
  expect(toast.info).toHaveBeenCalledWith("Vista previa cerrada. Los estados no fueron modificados.");
});

it("«Marcar como PREPARADO» reabre la confirmación con los pedidos impresos sin confirmar", async () => {
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  await userEvent.click(lote2());
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  await userEvent.click(screen.getByRole("button", { name: "Marcar como PREPARADO" }));
  expect(screen.getByText("3 pedidos cambiarán a PREPARADO")).toBeInTheDocument();
  await userEvent.click(confirmButton());
  expect(afterPrintConfirm).toHaveBeenCalledTimes(1);
  expect(afterPrintConfirm).toHaveBeenCalledWith(["o-1", "o-2", "o-3"]);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(toast.info).not.toHaveBeenCalled();
});

it("un lote ya confirmado que se vuelve a imprimir no repite la confirmación", async () => {
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(confirmButton());
  await userEvent.click(lote1());
  expect(printLabelDocument).toHaveBeenCalledTimes(2);
  expect(confirmHeading()).toBeNull();
  expect(screen.queryByRole("button", { name: "Marcar como PREPARADO" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  expect(afterPrintConfirm).toHaveBeenCalledTimes(1);
  expect(toast.info).not.toHaveBeenCalled();
});

it("afterPrintConfirm que falla: avisa, sigue en la confirmación y se puede reintentar con los mismos pedidos", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const afterPrintConfirm = jest.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(confirmButton());
  expect(toast.error).toHaveBeenCalledWith("No se pudieron actualizar los estados. Reintenta.");
  expect(confirmHeading()).toBeInTheDocument();
  expect(confirmButton()).toBeEnabled();
  await userEvent.click(confirmButton());
  expect(afterPrintConfirm.mock.calls).toEqual([[["o-1", "o-2"]], [["o-1", "o-2"]]]);
  expect(confirmHeading()).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});

it("mientras confirma no se puede cerrar (Escape, X), ni volver, ni confirmar dos veces", async () => {
  const done = deferred();
  const afterPrintConfirm = jest.fn().mockReturnValue(done.promise);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  const button = confirmButton();
  act(() => {
    button.click();
    button.click();
  });
  expect(screen.getByRole("button", { name: "Actualizando..." })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Volver" })).toBeDisabled();
  await userEvent.keyboard("{Escape}");
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).not.toHaveBeenCalled();
  expect(toast.info).not.toHaveBeenCalled();
  await act(async () => done.resolve());
  expect(afterPrintConfirm).toHaveBeenCalledTimes(1);
  expect(confirmHeading()).toBeNull();
});

it("la sesión cambia en la confirmación (P2(b)): «Sí» no llama afterPrintConfirm", async () => {
  let current = true;
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  current = false;
  await userEvent.click(confirmButton());
  expect(afterPrintConfirm).not.toHaveBeenCalled();
  // Antes el clic no hacía nada y no avisaba; ahora cierra y dice por qué (ver el test de «los pedidos cambiaron»).
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("«Marcar como PREPARADO» no se puede pulsar mientras un lote imprime", async () => {
  const printed = deferred();
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  jest.mocked(printLabelDocument).mockReturnValueOnce(printed.promise);
  await userEvent.click(lote2());
  const mark = screen.getByRole("button", { name: "Marcar como PREPARADO" });
  expect(mark).toBeDisabled();
  await userEvent.click(mark);
  expect(confirmHeading()).toBeNull();
  await act(async () => printed.resolve());
  // Al terminar de imprimir se abre la confirmación con los dos lotes pendientes.
  expect(confirmHeading()).toBeInTheDocument();
});

it("«Marcar como PREPARADO» vuelve a poder pulsarse si la impresión falla", async () => {
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  jest.mocked(printLabelDocument).mockRejectedValueOnce(new Error("x"));
  await userEvent.click(lote2());
  expect(screen.getByRole("button", { name: "Marcar como PREPARADO" })).toBeEnabled();
});

it("«Imprimir» con otra sesión de impresión: no imprime ni llama ganchos, avisa y cierra", async () => {
  const hooks = { beforePrint: jest.fn().mockResolvedValue(true), afterPrint: jest.fn(), afterPrintConfirm: jest.fn() };
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => false} {...hooks} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(printLabelDocument).not.toHaveBeenCalled();
  for (const h of Object.values(hooks)) expect(h).not.toHaveBeenCalled();
  expect(confirmHeading()).toBeNull();
  expect(lote1()).toBeEnabled();                 // el candado no queda puesto
});

it("«Imprimir» de despacho con otra sesión de impresión también avisa y cierra", async () => {
  render(<OrderLabelPrintDialog orders={three} initialTab="despacho" isCurrent={() => false} onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(printLabelDocument).not.toHaveBeenCalled();
});

it("la sesión cambia después de abrir y antes del clic: avisa y cierra; con la sesión vigente no avisa", async () => {
  let current = true;
  const afterPrint = jest.fn();
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} afterPrint={afterPrint} onClose={onClose} />);
  await userEvent.click(lote1());
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(toast.info).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  current = false;
  await userEvent.click(lote2());
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(afterPrint).toHaveBeenCalledTimes(1);
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("«Sí, marcar como PREPARADO» con otra sesión de impresión: no llama afterPrintConfirm, avisa y cierra (los estados no cambian)", async () => {
  let current = true;
  const afterPrintConfirm = jest.fn().mockResolvedValue(undefined);
  render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
  await userEvent.click(lote1());
  current = false;
  await userEvent.click(confirmButton());
  expect(afterPrintConfirm).not.toHaveBeenCalled();
  expect(toast.info).toHaveBeenCalledWith(STALE);
  expect(toast.info).toHaveBeenCalledWith("Vista previa cerrada. Los estados no fueron modificados.");
  expect(onClose).toHaveBeenCalledTimes(1);
});

// Llega a la guarda de `closeStale` (`mountedRef` en false): sin ella avisaría y cerraría un modal que ya no existe.
it("con el modal ya desmontado, la impresión que termina con la pantalla recargada no avisa ni cierra", async () => {
  let current = true;
  const printed = deferred();
  jest.mocked(printLabelDocument).mockReturnValueOnce(printed.promise);
  const { unmount } = render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} onClose={onClose} />);
  await userEvent.click(lote1());
  current = false;
  unmount();
  await act(async () => printed.resolve());
  expect(toast.info).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

// Auditoría (ronda de ajustes): con el modal montado, que la pantalla recargue (`isCurrent` false) durante una espera no
// deja un clic sin efecto ni un paso salteado en silencio: se avisa «Los pedidos cambiaron…» y se cierra (`closeStale`).
// Desmontado, nada (lo cubre «con el modal ya desmontado…»).
describe("la pantalla recarga durante una espera, con el modal montado", () => {
  it.each(["picking", "despacho"] as const)("shouldPrint corta la impresión (%s): avisa y cierra, sin ganchos", async (tab) => {
    let current = true;
    jest.mocked(printLabelDocument).mockImplementationOnce(async (_html, opts) => {
      current = false; // la pantalla recargó mientras se preparaba el documento
      if (opts?.shouldPrint && !opts.shouldPrint()) return; // como el real: no imprime y se cumple
      throw new Error("no debería imprimir");
    });
    const hooks = { afterPrint: jest.fn(), afterPrintConfirm: jest.fn() };
    render(<OrderLabelPrintDialog orders={three} initialTab={tab} isCurrent={() => current} {...hooks} onClose={onClose} />);
    await userEvent.click(tab === "picking" ? lote1() : screen.getByRole("button", { name: "Imprimir / Guardar PDF" }));
    expect(toast.info).toHaveBeenCalledWith(STALE);
    expect(toast.error).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(hooks.afterPrint).not.toHaveBeenCalled();
    expect(confirmHeading()).toBeNull();
  });

  it("afterPrint termina con la pantalla ya recargada: sin «¿Marcar como PREPARADO?», avisa y cierra", async () => {
    let current = true;
    const afterPrint = jest.fn(async () => {
      current = false;
    });
    const afterPrintConfirm = jest.fn();
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} afterPrint={afterPrint} afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
    await userEvent.click(lote1());
    expect(afterPrint).toHaveBeenCalledTimes(1);
    expect(confirmHeading()).toBeNull();
    expect(afterPrintConfirm).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(STALE);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("la impresión falla con la pantalla ya recargada: el aviso es el de los pedidos que cambiaron, no el de imprimir", async () => {
    let current = true;
    jest.mocked(printLabelDocument).mockImplementationOnce(async () => {
      current = false;
      throw new Error("x");
    });
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} onClose={onClose} />);
    await userEvent.click(lote1());
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(STALE);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("«Sí, marcar como PREPARADO» falla con la pantalla ya recargada: avisa y cierra en vez de pedir reintentar", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    let current = true;
    const afterPrintConfirm = jest.fn(async () => {
      current = false;
      throw new Error("x");
    });
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} afterPrintConfirm={afterPrintConfirm} onClose={onClose} />);
    await userEvent.click(lote1());
    await userEvent.click(confirmButton());
    expect(afterPrintConfirm).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(STALE);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("beforePrint da false porque la pantalla recargó después de su PATCH: no imprime, avisa y cierra", async () => {
    let current = true;
    const beforePrint = jest.fn(async () => {
      current = false; // como orderReceiptModal: el PATCH se hizo, `isCurrent` cambió y devuelve false sin avisar
      return false;
    });
    const afterPrint = jest.fn();
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => current} beforePrint={beforePrint} afterPrint={afterPrint} onClose={onClose} />);
    await userEvent.click(lote1());
    expect(beforePrint).toHaveBeenCalledTimes(1);
    expect(printLabelDocument).not.toHaveBeenCalled();
    expect(afterPrint).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(STALE);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("beforePrint da false con la pantalla vigente: el modal no avisa ni cierra (la pantalla ya avisó)", async () => {
    const beforePrint = jest.fn().mockResolvedValue(false);
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => true} beforePrint={beforePrint} onClose={onClose} />);
    await userEvent.click(lote1());
    expect(printLabelDocument).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(lote1()).toBeEnabled();
  });

  it("con la pantalla vigente nada de esto avisa ni cierra", async () => {
    const afterPrint = jest.fn();
    render(<OrderLabelPrintDialog orders={three} initialTab="picking" isCurrent={() => true} afterPrint={afterPrint} onClose={onClose} />);
    await userEvent.click(lote1());
    expect(afterPrint).toHaveBeenCalledTimes(1);
    expect(toast.info).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
