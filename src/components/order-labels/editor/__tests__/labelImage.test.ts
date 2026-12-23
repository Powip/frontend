/**
 * FEAT-40 F3 — preparar una imagen para la etiqueta (logos de tienda; F4 la usa para campos propios):
 * solo PNG o JPG, a lo sumo 600 px de ancho y menos de 1 000 000 bytes (rulings R3 a y c).
 * `createImageBitmap` y el `canvas` no existen en jsdom: se simulan y se restauran después de cada test.
 */
import { LABEL_IMAGE_MAX_BYTES, LABEL_IMAGE_MAX_WIDTH, fitWithin, labelImageTypeProblem, prepareLabelImage } from "../labelImage";

const UNREADABLE = "No se pudo leer la imagen. Usa un PNG o JPG.";
const TOO_HEAVY = "La imagen pesa 1 MB o más. Usa una más liviana.";
const TOO_HEAVY_REDUCED = "La imagen pesa más de 1 MB aun reducida. Usa una más liviana.";

type Bitmap = { width: number; height: number; close: jest.Mock };
const globalWithBitmap = globalThis as unknown as { createImageBitmap?: (file: Blob) => Promise<Bitmap> };
const originalCreateImageBitmap = globalWithBitmap.createImageBitmap;

/** El navegador decodifica el archivo y dice que mide `width` × `height`. */
function decodesAs(width: number, height: number): { bitmap: Bitmap; createImageBitmap: jest.Mock } {
  const bitmap: Bitmap = { width, height, close: jest.fn() };
  const createImageBitmap = jest.fn().mockResolvedValue(bitmap);
  globalWithBitmap.createImageBitmap = createImageBitmap;
  return { bitmap, createImageBitmap };
}

const fileOf = (bytes: number, type = "image/png", name = "logo.png"): File => new File([new Uint8Array(bytes)], name, { type });

/** `canvas.toBlob` entrega `result` (o null) y `getContext` un contexto con `drawImage` simulado. */
function canvasYields(result: Blob | null) {
  const drawImage = jest.fn();
  const getContext = jest
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockImplementation(() => ({ drawImage }) as unknown as CanvasRenderingContext2D);
  const toBlob = jest
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
      callback(result);
    });
  return { drawImage, getContext, toBlob };
}

beforeEach(() => jest.clearAllMocks());

afterEach(() => {
  jest.restoreAllMocks();
  if (originalCreateImageBitmap) globalWithBitmap.createImageBitmap = originalCreateImageBitmap;
  else delete globalWithBitmap.createImageBitmap;
});

describe("labelImageTypeProblem", () => {
  it.each([
    ["image/png", null],
    ["image/jpeg", null],
    ["image/gif", "Sube una imagen PNG o JPG."],
    ["image/heic", "Sube una imagen PNG o JPG."],
    ["", "Sube una imagen PNG o JPG."],
  ])("%p → %p", (type, expected) => expect(labelImageTypeProblem({ type })).toBe(expected));
});

describe("fitWithin", () => {
  it("achica a 600 px de ancho sin deformar y no agranda", () => {
    expect(fitWithin(4000, 3000, 600)).toEqual({ width: 600, height: 450 });
    expect(fitWithin(300, 900, 600)).toEqual({ width: 300, height: 900 });
  });

  it("redondea a píxeles enteros y nunca deja un lado en cero", () => {
    expect(fitWithin(1000, 333, 600)).toEqual({ width: 600, height: 200 });
    expect(fitWithin(6000, 1, 600)).toEqual({ width: 600, height: 1 });
  });
});

describe("prepareLabelImage", () => {
  it("expone los límites del contrato", () => {
    expect(LABEL_IMAGE_MAX_WIDTH).toBe(600);
    expect(LABEL_IMAGE_MAX_BYTES).toBe(1_000_000);
  });

  it("rechaza un tipo que no es PNG ni JPG sin intentar leerlo", async () => {
    const { createImageBitmap } = decodesAs(100, 100);
    await expect(prepareLabelImage(fileOf(10, "image/gif", "logo.gif"))).rejects.toThrow("Sube una imagen PNG o JPG.");
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("una imagen de hasta 600 px de ancho pasa tal cual, con su vista previa en data: URL", async () => {
    const { bitmap, createImageBitmap } = decodesAs(600, 300);
    const file = fileOf(3, "image/png");
    const result = await prepareLabelImage(file);
    expect(createImageBitmap).toHaveBeenCalledWith(file);
    expect(result.blob).toBe(file);
    expect(result.previewUrl).toBe("data:image/png;base64,AAAA");
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("999 999 bytes pasa; 1 000 000 exactos se rechaza (< 1 000 000, el más estricto de ms-company y ms-courier)", async () => {
    decodesAs(400, 200);
    const justUnder = fileOf(999_999);
    await expect(prepareLabelImage(justUnder)).resolves.toMatchObject({ blob: justUnder });
    await expect(prepareLabelImage(fileOf(1_000_000))).rejects.toThrow(TOO_HEAVY);
  });

  it("si el navegador no puede decodificar el archivo, el error sale en castellano", async () => {
    const bitmapError = new DOMException("The source image could not be decoded.", "InvalidStateError");
    globalWithBitmap.createImageBitmap = jest.fn().mockRejectedValue(bitmapError);
    await expect(prepareLabelImage(fileOf(10))).rejects.toThrow(UNREADABLE);
  });

  it("sin createImageBitmap en el navegador también avisa en castellano", async () => {
    delete globalWithBitmap.createImageBitmap;
    await expect(prepareLabelImage(fileOf(10, "image/jpeg", "logo.jpg"))).rejects.toThrow(UNREADABLE);
  });

  it("más ancha que 600 px se redibuja a 600 px de ancho en el mismo formato, calidad 0,9", async () => {
    const { bitmap } = decodesAs(1200, 800);
    const resized = new Blob([new Uint8Array(3)], { type: "image/jpeg" });
    const { drawImage, toBlob } = canvasYields(resized);

    const result = await prepareLabelImage(fileOf(2_000_000, "image/jpeg", "logo.jpg"));

    expect(result.blob).toBe(resized);
    expect(result.previewUrl).toBe("data:image/jpeg;base64,AAAA");
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 600, 400);
    const canvas = toBlob.mock.contexts[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([600, 400]);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.9);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("reducida y todavía de 1 000 000 bytes o más se rechaza con el texto de «aun reducida»", async () => {
    decodesAs(1200, 800);
    canvasYields(new Blob([new Uint8Array(1_000_000)], { type: "image/png" }));
    await expect(prepareLabelImage(fileOf(3_000_000))).rejects.toThrow(TOO_HEAVY_REDUCED);
  });

  it("sin reducir (ya mide hasta 600 px) y de 1 000 000 bytes o más, el texto no dice «reducida»", async () => {
    decodesAs(600, 300);
    await expect(prepareLabelImage(fileOf(3_000_000))).rejects.toThrow(TOO_HEAVY);
  });

  it("si el canvas no entrega la imagen reducida, avisa en castellano y libera el bitmap", async () => {
    const { bitmap } = decodesAs(1200, 800);
    canvasYields(null);
    await expect(prepareLabelImage(fileOf(2_000_000))).rejects.toThrow(UNREADABLE);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("sin contexto 2D del canvas también avisa en castellano", async () => {
    decodesAs(1200, 800);
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
    await expect(prepareLabelImage(fileOf(2_000_000))).rejects.toThrow(UNREADABLE);
  });
});
