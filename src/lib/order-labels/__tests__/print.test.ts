import { printLabelDocument } from "@/lib/order-labels/print";

const DOC = '<!DOCTYPE html><html><head><title>t</title></head><body><div class="pg">ORD-1</div></body></html>';
const grabFrame = () => document.querySelector<HTMLIFrameElement>('iframe[data-order-labels="print"]')!;

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  document.querySelectorAll("iframe[data-order-labels]").forEach((frame) => frame.remove());
});

it("imprime el documento en un iframe oculto y lo quita después de imprimir", async () => {
  const done = printLabelDocument(DOC);
  const frame = grabFrame();
  const print = jest.spyOn(frame.contentWindow!, "print").mockImplementation(() => {});
  jest.spyOn(frame.contentWindow!, "focus").mockImplementation(() => {});
  await done;
  expect(print).toHaveBeenCalledTimes(1);
  expect(frame.contentDocument!.querySelector(".pg")!.textContent).toBe("ORD-1");
  const FrameEvent = (frame.contentWindow as Window & typeof globalThis).Event;
  frame.contentWindow!.dispatchEvent(new FrameEvent("afterprint"));
  expect(grabFrame()).toBeNull();
});
it("no espera más de 10 s por una imagen que no carga y limpia a los 60 s si no llega afterprint", async () => {
  jest.useFakeTimers();
  const done = printLabelDocument(DOC.replace("ORD-1", '<img src="https://cdn.test/no-carga.png">'));
  const print = jest.spyOn(grabFrame().contentWindow!, "print").mockImplementation(() => {});
  jest.spyOn(grabFrame().contentWindow!, "focus").mockImplementation(() => {});
  await jest.advanceTimersByTimeAsync(9_999);
  expect(print).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  await done;
  expect(print).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(59_999);
  expect(grabFrame()).not.toBeNull();
  await jest.advanceTimersByTimeAsync(1);
  expect(grabFrame()).toBeNull();
  jest.useRealTimers();
});

it("el iframe de impresión no se ve ni recibe foco con el teclado, y espera a que las imágenes carguen", async () => {
  jest.useFakeTimers();
  const done = printLabelDocument(DOC.replace("ORD-1", '<img src="https://cdn.test/logo.png">'));
  const frame = grabFrame();
  const { visibility, width, height, position } = frame.style;
  expect({ visibility, width, height, position }).toEqual({ visibility: "hidden", width: "0px", height: "0px", position: "absolute" });
  expect(frame.getAttribute("aria-hidden")).toBe("true");
  expect(frame.getAttribute("tabindex")).toBe("-1");
  const win = frame.contentWindow as Window & typeof globalThis;
  const print = jest.spyOn(win, "print").mockImplementation(() => {});
  jest.spyOn(win, "focus").mockImplementation(() => {});
  await jest.advanceTimersByTimeAsync(1_000);
  expect(print).not.toHaveBeenCalled(); // la imagen todavía no cargó
  frame.contentDocument!.querySelector("img")!.dispatchEvent(new win.Event("load"));
  await done;
  expect(print).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(1); // solo queda la limpieza de 60 s (la espera de 10 s se canceló)
  win.dispatchEvent(new win.Event("afterprint"));
  expect(grabFrame()).toBeNull();
  expect(jest.getTimerCount()).toBe(0); // afterprint cancela la limpieza de 60 s
});

it("si print() falla, quita el iframe y rechaza", async () => {
  const done = printLabelDocument(DOC);
  const win = grabFrame().contentWindow!;
  jest.spyOn(win, "focus").mockImplementation(() => {});
  jest.spyOn(win, "print").mockImplementation(() => { throw new Error("bloqueado"); });
  await expect(done).rejects.toThrow("bloqueado");
  expect(grabFrame()).toBeNull();
});

it("no imprime si el iframe se quitó mientras esperaba", async () => {
  const done = printLabelDocument(DOC);
  const frame = grabFrame();
  const print = jest.spyOn(frame.contentWindow!, "print").mockImplementation(() => {});
  frame.remove();
  await expect(done).rejects.toThrow("No se pudo preparar la impresión");
  expect(print).not.toHaveBeenCalled();
});

it("si el documento no se pudo escribir, no imprime y quita el iframe", async () => {
  const fakeWindow = { focus: jest.fn(), print: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() };
  const brokenDoc = { open: jest.fn(), write: jest.fn(() => { throw new Error("sin documento"); }), close: jest.fn(), images: [] };
  jest.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue(fakeWindow as unknown as Window);
  jest.spyOn(HTMLIFrameElement.prototype, "contentDocument", "get").mockReturnValue(brokenDoc as unknown as Document);
  await expect(printLabelDocument(DOC)).rejects.toThrow("sin documento");
  expect(fakeWindow.print).not.toHaveBeenCalled();
  expect(grabFrame()).toBeNull();
});

it("sin ventana del iframe rechaza sin dejar el iframe en la página", async () => {
  jest.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue(null);
  await expect(printLabelDocument(DOC)).rejects.toThrow("No se pudo preparar la impresión");
  expect(grabFrame()).toBeNull();
});
