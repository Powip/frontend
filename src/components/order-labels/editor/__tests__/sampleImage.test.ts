/**
 * FEAT-40 auditoría #49 — «Usar ejemplo “Frágil”» (mockup `SAMPLE_IMG`, L476 y L733): el SVG del mockup, tal cual, se
 * pasa a PNG en un canvas para que siga el mismo camino que una imagen elegida (ms-courier solo acepta PNG o JPG).
 * La imagen y el `canvas` no cargan en jsdom: se simulan y se restauran después de cada test.
 */
import { LABEL_IMAGE_MAX_WIDTH, labelImageTypeProblem } from "../labelImage";
import { FRAGILE_SAMPLE_SVG, fragileSampleFile } from "../sampleImage";

const MOCKUP_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 80"><rect x="4" y="4" width="292" height="72" rx="10" fill="none" stroke="#000" stroke-width="6"/><path d="M40 60V22M28 34l12-12 12 12M70 60V22M58 34l12-12 12 12" stroke="#000" stroke-width="6" fill="none" stroke-linecap="round"/><text x="190" y="54" font-family="Arial" font-weight="700" font-size="34" text-anchor="middle">FRÁGIL</text></svg>';
const FAILED = "No se pudo armar el ejemplo. Sube una imagen PNG o JPG.";

/** Una imagen falsa: al recibir `src` avisa `load` (o `error`), como el navegador. */
class FakeImage {
  static last: FakeImage | null = null;
  static fails = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private value = "";
  constructor() {
    FakeImage.last = this;
  }
  get src() {
    return this.value;
  }
  set src(value: string) {
    this.value = value;
    setTimeout(() => (FakeImage.fails ? this.onerror?.() : this.onload?.()), 0);
  }
}

const originalImage = window.Image;

/** `getContext` da un contexto falso (o null) y `toBlob` entrega `result`. */
function canvasYields(result: Blob | null, context: "ok" | "none" = "ok") {
  const calls: string[] = [];
  const ctx = {
    fillStyle: "",
    fillRect: jest.fn(() => calls.push(`fillRect:${ctx.fillStyle}`)),
    drawImage: jest.fn(() => calls.push("drawImage")),
  };
  const getContext = jest
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockImplementation(() => (context === "ok" ? (ctx as unknown as CanvasRenderingContext2D) : null));
  let size: { width: number; height: number } | null = null;
  const toBlob = jest
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
      size = { width: this.width, height: this.height };
      callback(result);
    });
  return { ctx, calls, getContext, toBlob, size: () => size };
}

beforeEach(() => {
  FakeImage.last = null;
  FakeImage.fails = false;
  window.Image = FakeImage as unknown as typeof Image;
});

afterEach(() => {
  jest.restoreAllMocks();
  window.Image = originalImage;
});

describe("FRAGILE_SAMPLE_SVG", () => {
  it("es el SVG del mockup, tal cual", () => {
    expect(FRAGILE_SAMPLE_SVG).toBe(MOCKUP_SVG);
  });
});

describe("fragileSampleFile", () => {
  it("dibuja el SVG del mockup sobre blanco en 600 × 160 y lo entrega como PNG", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    const { ctx, calls, toBlob, size } = canvasYields(png);

    const file = await fragileSampleFile();

    const src = FakeImage.last!.src;
    expect(src.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    const svg = decodeURIComponent(src.slice("data:image/svg+xml;charset=utf-8,".length));
    // El mismo dibujo, con un tamaño explícito para que todos los navegadores lo puedan pasar al canvas.
    expect(svg).toBe(MOCKUP_SVG.replace("<svg ", '<svg width="600" height="160" '));

    expect(size()).toEqual({ width: LABEL_IMAGE_MAX_WIDTH, height: 160 });
    expect(calls).toEqual(["fillRect:#ffffff", "drawImage"]);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 600, 160);
    expect(ctx.drawImage).toHaveBeenCalledWith(FakeImage.last, 0, 0, 600, 160);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");

    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("fragil.png");
    expect(file.type).toBe("image/png");
    expect(file.size).toBe(png.size);
    // Pasa la misma revisión que una imagen elegida.
    expect(labelImageTypeProblem(file)).toBeNull();
  });

  it("si el navegador no puede leer el SVG, avisa en castellano", async () => {
    FakeImage.fails = true;
    canvasYields(new Blob(["png"]));
    await expect(fragileSampleFile()).rejects.toThrow(FAILED);
  });

  it("sin contexto 2D, avisa", async () => {
    canvasYields(new Blob(["png"]), "none");
    await expect(fragileSampleFile()).rejects.toThrow(FAILED);
  });

  it("si el canvas no entrega el PNG (o lo bloquea), avisa", async () => {
    canvasYields(null);
    await expect(fragileSampleFile()).rejects.toThrow(FAILED);
    jest.restoreAllMocks();
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => ({ fillStyle: "", fillRect: jest.fn(), drawImage: jest.fn() }) as unknown as CanvasRenderingContext2D,
    );
    jest.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(() => {
      throw new DOMException("Tainted canvases may not be exported.", "SecurityError");
    });
    await expect(fragileSampleFile()).rejects.toThrow(FAILED);
  });
});
