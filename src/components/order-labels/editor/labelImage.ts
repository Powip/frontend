/**
 * FEAT-40 F3 — prepara una imagen para la etiqueta antes de dejarla pendiente de subir: logos de tienda (ms-company)
 * y, desde F4, imágenes de campos propios (ms-courier). Solo PNG o JPG; si es más ancha que 600 px se redibuja a
 * 600 px en el mismo formato (no hace falta más para una etiqueta térmica); y tiene que pesar menos de 1 MB.
 * Los errores salen en castellano, nunca el texto del navegador (rulings R3 a y c).
 */

export const LABEL_IMAGE_MAX_WIDTH = 600;
/** El límite de ms-company y ms-courier: se acepta `size < 1 000 000`, el más estricto de los dos. */
export const LABEL_IMAGE_MAX_BYTES = 1_000_000;

const LABEL_IMAGE_TYPES = ["image/png", "image/jpeg"];
const JPEG_QUALITY = 0.9;

const WRONG_TYPE = "Sube una imagen PNG o JPG.";
const UNREADABLE = "No se pudo leer la imagen. Usa un PNG o JPG.";
const TOO_HEAVY = "La imagen pesa 1 MB o más. Usa una más liviana.";
const TOO_HEAVY_REDUCED = "La imagen pesa más de 1 MB aun reducida. Usa una más liviana.";

/** null si el tipo sirve; si no, el mensaje para el usuario. */
export function labelImageTypeProblem(file: Pick<File, "type">): string | null {
  return LABEL_IMAGE_TYPES.includes(file.type) ? null : WRONG_TYPE;
}

/** Achica sin deformar hasta `maxWidth` de ancho; nunca agranda. Píxeles enteros, ningún lado en cero. */
export function fitWithin(width: number, height: number, maxWidth: number): { width: number; height: number } {
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: Math.max(1, Math.round((height * maxWidth) / width)) };
}

/** Decodifica el archivo; cualquier falla del navegador (formato roto, sin `createImageBitmap`) → mensaje propio. */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    if (typeof createImageBitmap !== "function") throw new Error("createImageBitmap no disponible");
    return await createImageBitmap(file);
  } catch {
    throw new Error(UNREADABLE);
  }
}

/** Redibuja el bitmap a `fitWithin(…, 600)` en el formato del archivo. */
async function resize(bitmap: ImageBitmap, type: string): Promise<Blob> {
  const size = fitWithin(bitmap.width, bitmap.height, LABEL_IMAGE_MAX_WIDTH);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(UNREADABLE);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
  if (!blob) throw new Error(UNREADABLE);
  return blob;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error(UNREADABLE)));
    reader.onerror = () => reject(new Error(UNREADABLE));
    reader.readAsDataURL(blob);
  });
}

/**
 * La imagen lista para quedar pendiente hasta «Guardar cambios»: el archivo a subir (el mismo si ya mide hasta
 * 600 px de ancho) y su vista previa como data: URL. Rechaza con un `Error` cuyo `message` se muestra tal cual.
 */
export async function prepareLabelImage(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  const typeProblem = labelImageTypeProblem(file);
  if (typeProblem) throw new Error(typeProblem);

  const bitmap = await decode(file);
  let blob: Blob;
  let reduced = false;
  try {
    reduced = bitmap.width > LABEL_IMAGE_MAX_WIDTH;
    blob = reduced ? await resize(bitmap, file.type) : file;
  } finally {
    bitmap.close?.();
  }

  // < 1 000 000, el más estricto de los dos: ms-company exige size < 1 000 000; ms-courier acepta 1 000 000 exacto.
  // «aun reducida» solo si de verdad se redujo: si se devolvió el archivo tal cual, ese texto confundiría.
  if (blob.size >= LABEL_IMAGE_MAX_BYTES) throw new Error(reduced ? TOO_HEAVY_REDUCED : TOO_HEAVY);

  return { blob, previewUrl: await readAsDataUrl(blob) };
}
