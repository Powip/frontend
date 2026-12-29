/**
 * FEAT-40 auditoría #49 — imagen de ejemplo «Frágil» para un campo propio de tipo Imagen (mockup `SAMPLE_IMG` y el botón
 * «Usar ejemplo “Frágil”» de `custRow`).
 *
 * El mockup la usa como SVG, pero ms-courier solo acepta PNG o JPG: aquí el SVG del mockup, tal cual, se dibuja sobre
 * blanco en un canvas de 600 × 160 px (el ancho máximo de `prepareLabelImage`, el doble del `viewBox`) y se entrega
 * como un archivo PNG. Así sigue el mismo camino que una imagen elegida: se prepara, queda pendiente y se sube al
 * guardar. Al dibujarlo se le agrega un tamaño explícito (`width`/`height`): sin él, algunos navegadores no pasan un SVG
 * al canvas.
 */
import { LABEL_IMAGE_MAX_WIDTH } from "./labelImage";

/** El sello del mockup (`SAMPLE_IMG`), tal cual. */
export const FRAGILE_SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 80"><rect x="4" y="4" width="292" height="72" rx="10" fill="none" stroke="#000" stroke-width="6"/><path d="M40 60V22M28 34l12-12 12 12M70 60V22M58 34l12-12 12 12" stroke="#000" stroke-width="6" fill="none" stroke-linecap="round"/><text x="190" y="54" font-family="Arial" font-weight="700" font-size="34" text-anchor="middle">FRÁGIL</text></svg>';

const WIDTH = LABEL_IMAGE_MAX_WIDTH;
const HEIGHT = (LABEL_IMAGE_MAX_WIDTH * 80) / 300;   // la proporción del `viewBox` (300 × 80)
const FILE_NAME = "fragil.png";
const FAILED = "No se pudo armar el ejemplo. Sube una imagen PNG o JPG.";

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(FAILED));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** El ejemplo «Frágil» como PNG, listo para `prepareLabelImage`. Rechaza con un `Error` cuyo `message` se muestra tal cual. */
export async function fragileSampleFile(): Promise<File> {
  try {
    const image = await loadSvg(FRAGILE_SAMPLE_SVG.replace("<svg ", `<svg width="${WIDTH}" height="${HEIGHT}" `));
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error(FAILED);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(image, 0, 0, WIDTH, HEIGHT);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error(FAILED);
    return new File([blob], FILE_NAME, { type: "image/png" });
  } catch {
    // También un canvas que el navegador bloquea al exportar (`SecurityError`): el mensaje es siempre el propio.
    throw new Error(FAILED);
  }
}
