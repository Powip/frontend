import { useCallback, useLayoutEffect, useRef } from "react";

interface Candidate {
  id: string;
  index: number;
  offset: number;
}

/**
 * Mantiene quieta la lista cuando se reordena (un chat sube por un mensaje nuevo): si la persona está
 * mirando más abajo, la fila que veía se queda donde estaba. Arriba del todo no hace nada.
 * Cada fila debe tener `data-anchor-id` y el contenedor ser `relative` (para medir con offsetTop).
 */
export function useKeepScrollAnchor<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  const seen = useRef<Candidate[]>([]);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (el.scrollTop <= 0) {
      seen.current = [];
      return;
    }
    const rows = Array.from(el.querySelectorAll<HTMLElement>("[data-anchor-id]"));
    const out: Candidate[] = [];
    rows.forEach((row, index) => {
      if (row.offsetTop + row.offsetHeight > el.scrollTop && row.offsetTop < el.scrollTop + el.clientHeight) {
        out.push({ id: row.dataset.anchorId ?? "", index, offset: row.offsetTop - el.scrollTop });
      }
    });
    seen.current = out;
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.scrollTop > 0 && seen.current.length > 0) {
      const rows = Array.from(el.querySelectorAll<HTMLElement>("[data-anchor-id]"));
      // Una fila que subió de lugar (la del mensaje nuevo) no sirve de ancla: se toma la primera que no subió.
      const anchor = seen.current.find((c) => {
        const now = rows.findIndex((r) => r.dataset.anchorId === c.id);
        return now >= c.index;
      });
      const row = anchor && rows.find((r) => r.dataset.anchorId === anchor.id);
      if (anchor && row) {
        const target = row.offsetTop - anchor.offset;
        if (Math.abs(el.scrollTop - target) > 1) el.scrollTop = target;
      }
    }
    measure();
  }, [order, measure]);

  return { ref, onScroll: measure };
}
