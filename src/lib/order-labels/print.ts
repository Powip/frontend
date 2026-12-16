/**
 * FEAT-40 F2 — imprime un documento de etiquetas (`labelDocument`) en un iframe oculto (contratos §8). Toca el DOM.
 *
 * - El documento se escribe con open/write/close: queda en modo estándar (`<!DOCTYPE html>`) y disponible ya
 *   (con `srcdoc` la carga sería asíncrona).
 * - Antes de imprimir espera las imágenes (cargadas o rotas) y las letras, como mucho 10 s: un logo que no carga
 *   no traba la impresión. Siempre cede al menos una vez antes de `print()`.
 * - El iframe se quita con `afterprint` o a los 60 s, lo que llegue primero. En Chrome y Firefox `print()` bloquea
 *   hasta que se cierra el diálogo, así que la promesa se cumple DESPUÉS de cerrarlo, tanto si se imprimió como si
 *   se canceló (el navegador no dice cuál de las dos). En Safari puede ser distinto. Con `shouldPrint` en `false`
 *   se cumple sin imprimir.
 * - `opts.shouldPrint` se consulta justo antes de `print()`, después de la espera: la pantalla que pidió imprimir
 *   pudo cerrarse o cambiar de sesión/empresa mientras tanto, y el diálogo no debe abrirse con datos de otra
 *   sesión. Si da `false`, no imprime, quita el iframe y se cumple; si lanza, no imprime, quita el iframe y
 *   rechaza con ese error (es un error de quien llama, no se esconde). Sin `opts`, imprime siempre.
 * - Si no hay ventana del iframe, o se quitó mientras esperaba, no imprime y rechaza; si `print()` falla, quita el
 *   iframe y rechaza con ese error.
 *
 * Lo único que entra al iframe es el documento de `labelDocument` (texto ya escapado). El iframe no lleva
 * `aria-hidden`: se le hace `focus()` antes de `print()` y Chrome avisa si el elemento enfocado está oculto para la
 * accesibilidad. Tampoco lleva `sandbox` (se decide en F5, con navegadores reales).
 *
 * A diferencia de la Fase 0 (`printOrderLabel`, ventana emergente que se cierra apenas vuelve `print()` y espera
 * el `load` sin tope), acá no se abre otra ventana: no la frena el bloqueador de ventanas emergentes.
 */

/** El mismo estilo que usa print-js: no se ve ni ocupa lugar, y el navegador lo sigue imprimiendo. */
const FRAME_STYLE = "visibility:hidden;height:0;width:0;position:absolute;border:0";

/** Tope de espera de imágenes y letras antes de imprimir. */
const READY_TIMEOUT_MS = 10_000;

/** Si el navegador no avisa `afterprint`, el iframe se quita igual a los 60 s. */
const CLEANUP_MS = 60_000;

const PREPARE_ERROR = "No se pudo preparar la impresión";

function imageSettled(img: HTMLImageElement): Promise<void> {
  if (img.complete) return Promise.resolve();
  return new Promise((resolve) => {
    img.addEventListener("load", () => resolve(), { once: true });
    img.addEventListener("error", () => resolve(), { once: true });
  });
}

/** Imágenes cargadas (o rotas) y letras listas, como mucho `READY_TIMEOUT_MS`. Siempre es asíncrona. */
async function contentReady(doc: Document): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, READY_TIMEOUT_MS);
  });
  // `document.fonts` no existe en todos los entornos (jsdom).
  const ready = Promise.all([...Array.from(doc.images, imageSettled), doc.fonts?.ready]);
  try {
    await Promise.race([ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function printLabelDocument(documentHtml: string, opts?: { shouldPrint?: () => boolean }): Promise<void> {
  const frame = document.createElement("iframe");
  frame.setAttribute("data-order-labels", "print");
  frame.setAttribute("tabindex", "-1");
  frame.style.cssText = FRAME_STYLE;
  document.body.appendChild(frame);

  let win: Window | null = null;
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  const remove = () => {
    clearTimeout(cleanupTimer);
    win?.removeEventListener("afterprint", remove);
    frame.remove();
  };

  try {
    const doc = frame.contentDocument;
    if (!frame.contentWindow || !doc) throw new Error(PREPARE_ERROR);
    doc.open();
    doc.write(documentHtml);
    doc.close();

    await contentReady(doc);

    // Antes de enganchar nada: si quien llama ya no quiere imprimir, no queda listener ni temporizador.
    if (opts?.shouldPrint && !opts.shouldPrint()) {
      remove();
      return;
    }
    // Quitado mientras esperaba (la pantalla se cerró): sin ventana no se imprime.
    win = frame.isConnected ? frame.contentWindow : null;
    if (!win) throw new Error(PREPARE_ERROR);
    // Después de escribir: `document.open()` borra los listeners de la ventana.
    win.addEventListener("afterprint", remove, { once: true });
    cleanupTimer = setTimeout(remove, CLEANUP_MS);
    win.focus();
    win.print();
  } catch (error) {
    remove();
    throw error;
  }
}
