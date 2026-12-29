/**
 * FEAT-40 F3 — `LabelPreviewStage`: cada hoja en un iframe escalado al ancho disponible (mockup `placeScaled`).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LabelPreviewStage, MM_TO_PX, PREVIEW_STAGE_CLASS } from "../LabelPreviewStage";

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

const sheetBox = (index = 0) => document.querySelectorAll("[data-sheet]")[index] as HTMLElement;

it("escala la hoja al ancho disponible y como máximo ×1.6", () => {
  const { container } = render(<LabelPreviewStage sheets={[{ html: "<html></html>", caption: "Etiqueta 1/2" }]} sheetMm={{ w: 100, h: 150 }} maxWidthPx={400} />);
  expect(screen.getByTitle("Vista previa de etiqueta 1")).toHaveAttribute("srcdoc", "<html></html>");
  expect((container.querySelector("[data-sheet]") as HTMLElement).style.width).toBe("400px");
  render(<LabelPreviewStage sheets={[{ html: "x", caption: null }]} sheetMm={{ w: 50, h: 80 }} maxWidthPx={400} />);
  expect((document.querySelectorAll("[data-sheet]")[1] as HTMLElement).style.width).toBe(`${Math.round(50 * MM_TO_PX * 1.6)}px`);
});

it("el alto es el de la hoja escalada, más 14 px si lleva leyenda", () => {
  render(<LabelPreviewStage sheets={[{ html: "a", caption: "Etiqueta 1/2" }, { html: "b", caption: "Etiqueta 2/2" }]} sheetMm={{ w: 100, h: 150 }} maxWidthPx={400} />);
  const k = 400 / (100 * MM_TO_PX);
  expect(sheetBox(0).style.height).toBe(`${Math.round(150 * MM_TO_PX * k) + 14}px`);
  expect(screen.getByText("Etiqueta 1/2")).toBeInTheDocument();
  expect(screen.getByText("Etiqueta 2/2")).toBeInTheDocument();
  expect(screen.getByTitle("Vista previa de etiqueta 2")).toHaveAttribute("srcdoc", "b");
});

it("sin leyenda no reserva lugar para ella", () => {
  render(<LabelPreviewStage sheets={[{ html: "a", caption: null }]} sheetMm={{ w: 50, h: 80 }} maxWidthPx={400} />);
  expect(sheetBox().style.height).toBe(`${Math.round(80 * MM_TO_PX * 1.6)}px`);
});

it("el iframe tiene el tamaño real del papel, escalado desde la esquina, sin scripts ni clics", () => {
  render(<LabelPreviewStage sheets={[{ html: "a", caption: null }]} sheetMm={{ w: 100, h: 150 }} maxWidthPx={400} />);
  const frame = screen.getByTitle("Vista previa de etiqueta 1") as HTMLIFrameElement;
  const k = 400 / (100 * MM_TO_PX);
  expect(frame).toHaveAttribute("sandbox", "allow-same-origin");
  expect(frame.style.width).toBe(`${100 * MM_TO_PX}px`);
  expect(frame.style.height).toBe(`${150 * MM_TO_PX}px`);
  expect(frame.style.transform).toBe(`scale(${k})`);
  expect(frame.style.transformOrigin).toBe("0 0");
  expect(frame).toHaveClass("pointer-events-none");
});

it("alto automático: cuadrada hasta que carga; después, el alto del documento", () => {
  render(<LabelPreviewStage sheets={[{ html: "<html></html>", caption: null }]} sheetMm={{ w: 72, h: null }} maxWidthPx={400} />);
  const widthPx = 72 * MM_TO_PX;
  const k = Math.min(1.6, 400 / widthPx);
  expect(sheetBox().style.height).toBe(`${Math.round(widthPx * k)}px`);

  const frame = screen.getByTitle("Vista previa de etiqueta 1") as HTMLIFrameElement;
  Object.defineProperty(frame.contentDocument!.body, "scrollHeight", { configurable: true, value: 500 });
  fireEvent.load(frame);
  expect(sheetBox().style.height).toBe(`${Math.round(500 * k)}px`);
  expect(frame.style.height).toBe("500px");
});

it("con alto fijo no mide el documento al cargar", () => {
  render(<LabelPreviewStage sheets={[{ html: "a", caption: null }]} sheetMm={{ w: 50, h: 80 }} maxWidthPx={400} />);
  const frame = screen.getByTitle("Vista previa de etiqueta 1") as HTMLIFrameElement;
  Object.defineProperty(frame.contentDocument!.body, "scrollHeight", { configurable: true, value: 999 });
  fireEvent.load(frame);
  expect(sheetBox().style.height).toBe(`${Math.round(80 * MM_TO_PX * 1.6)}px`);
});

it("className reemplaza el alto máximo fijo (modal de F5); sin ella queda el escenario de F3", () => {
  const props = { sheets: [{ html: "a", caption: null }], sheetMm: { w: 100, h: 150 }, maxWidthPx: 400 };
  const { container, rerender } = render(<LabelPreviewStage {...props} />);
  const stage = container.firstElementChild as HTMLElement;
  expect(stage.className).toBe(PREVIEW_STAGE_CLASS);
  rerender(<LabelPreviewStage {...props} className="min-h-[300px]" />);
  expect(stage).not.toHaveClass("max-h-[calc(100vh-230px)]");
  expect(stage).not.toHaveClass("min-h-[420px]");
  expect(stage).toHaveClass("min-h-[300px]", "flex", "flex-col", "items-center", "overflow-auto", "rounded-xl", "border");
});

describe("la hoja entra en la caja del escenario", () => {
  const props = { sheets: [{ html: "a", caption: null }], sheetMm: { w: 100, h: 150 }, maxWidthPx: 400 };
  let boxPx: number;
  let resized: () => void;
  const disconnect = jest.fn();
  const originalObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => boxPx);
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      unobserve() {}
      disconnect = disconnect;
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    globalThis.ResizeObserver = originalObserver;
  });

  it("si la caja es más angosta que el máximo, descuenta margen, borde y barra vertical (no aparece la horizontal)", () => {
    boxPx = 416; // la columna de 450 px del editor
    render(<LabelPreviewStage {...props} />);
    expect(sheetBox().style.width).toBe("362px");
  });

  it("si sobra lugar, no pasa del máximo", () => {
    boxPx = 700;
    render(<LabelPreviewStage {...props} />);
    expect(sheetBox().style.width).toBe("400px");
  });

  it("se ajusta cuando la caja cambia de ancho y deja de mirar al salir", () => {
    boxPx = 700;
    const { unmount } = render(<LabelPreviewStage {...props} />);
    boxPx = 328;
    act(() => resized());
    expect(sheetBox().style.width).toBe("274px");
    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
