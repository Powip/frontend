/**
 * FEAT-40 F5 — aviso de papel del modal «Vista previa de etiquetas» (design §11, decisión 6 del plan F5).
 *
 * La primera vez que una empresa abre el modal en este navegador se le avisa que las etiquetas ahora salen en el
 * papel del primer lote. «Entendido» lo guarda en `localStorage` por empresa. Si `localStorage` falla (bloqueado,
 * modo privado o sin lugar), el aviso se muestra igual y nada de esto lanza.
 */
const key = (companyId: string) => `powip.orderLabels.paperNoticeSeen.${companyId}`;

/** `true` si la empresa ya pulsó «Entendido» en este navegador; `false` también si `localStorage` falla. */
export function paperNoticeSeen(companyId: string): boolean {
  try {
    return window.localStorage.getItem(key(companyId)) === "1";
  } catch {
    return false;
  }
}

/** Guarda que la empresa ya vio el aviso. No lanza: si `localStorage` falla, no se guarda. */
export function markPaperNoticeSeen(companyId: string): void {
  try {
    window.localStorage.setItem(key(companyId), "1");
  } catch {
    // Sin localStorage el aviso vuelve a salir la próxima vez: no rompe nada.
  }
}
