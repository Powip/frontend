"use client";

import * as React from "react";

// Solape entre columnas fijas vecinas. Con `border-collapse` el borde no viaja con la celda
// sticky y deja una rendija de 1px por la que se ve el contenido que pasa por debajo.
const SEAM = 1;

/**
 * Calcula el `left`/`right` de las columnas congeladas (`position: sticky`) con el ancho REAL
 * de cada columna, en vez de offsets fijos en clases (`left-28`, `right-[240px]`…).
 *
 * Con `table-layout: auto` un `w-28` es solo un mínimo: si el contenido es más ancho (un número de
 * pedido largo, un input, dos botones) la columna crece y el offset fijo de la siguiente queda
 * corto, así que al hacer scroll horizontal las columnas fijas se montan unas sobre otras y tapan
 * datos. Aquí se mide la fila de encabezado y se suman los anchos.
 *
 * Solo cuenta las celdas cuyo `position` calculado es `sticky`, así que respeta las variantes
 * responsivas (`2xl:sticky`): debajo de ese ancho la columna no se congela y no suma.
 * Las fijas pegadas al final de la fila van a la derecha; las demás fijas, a la izquierda (una
 * columna normal antes de ellas, como una casilla, se va con el scroll y no suma).
 */
export function syncStickyColumns(table: HTMLTableElement) {
  const head = table.tHead?.rows[0];
  if (!head) return;
  const heads = Array.from(head.cells);
  const sticky = heads.map((c) => getComputedStyle(c).position === "sticky");
  const last = sticky.lastIndexOf(false);

  const left = new Map<number, number>();
  const right = new Map<number, number>();
  if (last !== -1) {
    let acc = 0;
    for (let i = 0; i < last; i++) {
      if (!sticky[i]) continue;
      left.set(i, acc);
      acc += heads[i].getBoundingClientRect().width - SEAM;
    }
    acc = 0;
    for (let i = heads.length - 1; i > last; i--) {
      right.set(i, acc);
      acc += heads[i].getBoundingClientRect().width - SEAM;
    }
  }

  for (const row of Array.from(table.rows)) {
    // Filas con colSpan (cargando, vacío) no tienen las mismas columnas: no se tocan.
    if (row.cells.length !== heads.length) continue;
    Array.from(row.cells).forEach((cell, i) => {
      const l = left.get(i);
      const r = right.get(i);
      const nextLeft = l === undefined ? "" : `${l}px`;
      const nextRight = r === undefined ? "" : `${r}px`;
      if (cell.style.left !== nextLeft) cell.style.left = nextLeft;
      if (cell.style.right !== nextRight) cell.style.right = nextRight;
    });
  }
}

/** Mantiene sincronizados los offsets sticky de todas las tablas dentro de `ref`. */
export function useStickyColumns(ref: React.RefObject<HTMLElement | null>) {
  React.useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => root.querySelectorAll("table").forEach(syncStickyColumns));
    };
    root.querySelectorAll("table").forEach(syncStickyColumns);

    // Sin ResizeObserver (jsdom en tests, navegadores viejos) queda el cálculo inicial,
    // el de cada cambio de filas y el de `resize` de la ventana.
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    const observeHeads = () => {
      if (!resize) return;
      resize.disconnect();
      resize.observe(root);
      root.querySelectorAll("thead tr:first-child > *").forEach((c) => {
        resize.observe(c);
      });
    };
    observeHeads();
    // Filas nuevas (cambio de página, filtros) o columnas que aparecen/desaparecen.
    const mutations = new MutationObserver(() => {
      observeHeads();
      sync();
    });
    mutations.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [ref]);
}

/** Contenedor con scroll horizontal cuyas columnas sticky se calculan con su ancho real. */
export function StickyColumnsFrame({ className, children, ...props }: React.ComponentProps<"div">) {
  const ref = React.useRef<HTMLDivElement>(null);
  useStickyColumns(ref);
  return (
    <div ref={ref} className={className} {...props}>
      {children}
    </div>
  );
}
