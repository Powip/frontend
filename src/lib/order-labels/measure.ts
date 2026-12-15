/**
 * FEAT-40 F2 — medidor de etiquetas en un iframe oculto (contratos §8, doc §7.8). Toca el DOM.
 *
 * El paginador pregunta «¿esta etiqueta desborda su papel?» muchas veces por pedido (≈100 en uno largo que no
 * entra), así que el medidor crea UN iframe y lo reutiliza: cada medición reemplaza el contenido del `body` y lee
 * el alto. `dispose()` lo saca de la página.
 *
 * Se mide igual que se imprime: documento en modo estándar (`<!DOCTYPE html>`) con el mismo `LABEL_CSS` que
 * `labelDocument`, y la etiqueta lleva en su propio `style` el ancho, alto, margen y letra de `labelSize`
 * (`renderLabel`), así que su caja no depende del iframe. El iframe es más ancho (300 mm) y alto (400 mm) que
 * cualquier papel para que nunca la achique. `visibility:hidden` lo oculta pero sigue habiendo layout.
 *
 * Lo único que entra al iframe es el HTML de `renderLabel` (ya escapado). Además, como defensa en profundidad, el
 * iframe nace con `sandbox="allow-same-origin"` (antes de insertarlo, así vale para el documento que se escribe):
 * el padre puede seguir escribiendo y midiendo, pero ni los `<script>` ni los handlers inline (`onerror`, …) se
 * ejecutan si algún dato llegara sin escapar.
 */
import { LABEL_CSS } from "./document";
import type { Measurer } from "./paginator";

const FRAME_STYLE = "position:fixed;left:-10000px;top:0;width:300mm;height:400mm;border:0;visibility:hidden";

const MEASURE_DOCUMENT = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${LABEL_CSS}</style></head><body></body></html>`;

/** Diferencia de redondeo (px) que no cuenta como desborde. */
const TOLERANCE = 1;

/** Escribe el documento de medición y devuelve su `body`. open/write/close: modo estándar y listo ya (con `srcdoc` la carga es asíncrona). */
function writeMeasureDocument(frame: HTMLIFrameElement): HTMLElement {
  const doc = frame.contentDocument;
  if (!doc) throw new Error("No se pudo preparar la medición de etiquetas");
  doc.open();
  doc.write(MEASURE_DOCUMENT);
  doc.close();
  if (!doc.body) throw new Error("No se pudo preparar la medición de etiquetas");
  return doc.body;
}

export function createIframeMeasurer(): Measurer & { dispose(): void } {
  const frame = document.createElement("iframe");
  frame.setAttribute("data-order-labels", "measure");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("tabindex", "-1");
  frame.style.cssText = FRAME_STYLE;
  document.body.appendChild(frame);

  let body: HTMLElement | null;
  try {
    body = writeMeasureDocument(frame);
  } catch (error) {
    frame.remove();
    throw error;
  }

  return {
    overflows(labelHtml: string): boolean {
      // Un iframe fuera de la página no tiene layout: todo mediría 0 y «entraría», y la etiqueta saldría cortada.
      if (!body || !frame.isConnected) throw new Error("El medidor de etiquetas ya se cerró");
      body.innerHTML = labelHtml;
      const label = body.firstElementChild as HTMLElement | null;
      if (!label) return false;
      // Un solo layout por medición: las dos lecturas van seguidas, sin cambios en medio.
      return label.scrollHeight > label.clientHeight + TOLERANCE;
    },
    dispose(): void {
      body = null;
      frame.remove();
    },
  };
}
