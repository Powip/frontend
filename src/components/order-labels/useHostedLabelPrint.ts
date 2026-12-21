"use client";

/**
 * Limpieza FEAT-40 (PR 2, Tarea 10) — lo que comparten las pantallas que ALOJAN el modal de etiquetas dentro de otro modal
 * (Atención al cliente y Detalle de guía) alrededor de `useOrderLabelPrint()`:
 *
 * - Rastrea el pedido de etiquetas abierto y su alcance `S` (la recarga del anfitrión con la que se abrió: la revisión del
 *   pedido en Atención al cliente, el `beginPrint` de la guía en Detalle de guía). `tracked()` los devuelve, o null sin modal.
 * - `open(request, scope?)` envuelve `request.onClose` para soltar lo rastreado solo si sigue siendo ESE pedido, y después
 *   llama al `onClose` original. Se rastrea después de abrir: abrir con otro pedido abierto avisa al `onClose` del anterior
 *   (m6(d)), y ese aviso no puede soltar el pedido nuevo.
 * - `close()` es estable: suelta lo rastreado y cierra (el `onClose` del pedido se llama una sola vez).
 * - P2(c): el modal de etiquetas no sobrevive a su anfitrión: cuando cambia alguna de `resetKeys` se llama a `close()`. Sin
 *   pedido abierto (incluido el primer montaje) no hace nada.
 *
 * Reabrir tras una recarga del anfitrión (en la pestaña de `labels.currentTab()`) se queda en cada pantalla: difiere entre ellas.
 */
import { useCallback, useEffect, useRef } from "react";
import type { OrderLabelPrintRequest } from "./types";
import { useOrderLabelPrint, type OrderLabelPrint } from "./useOrderLabelPrint";

/** El pedido de etiquetas que abrió el anfitrión y sigue abierto, con el alcance con el que se abrió. */
export interface TrackedLabelPrint<S> {
  request: OrderLabelPrintRequest;
  scope: S | null;
}

export interface HostedLabelPrint<S> {
  /** El de `useOrderLabelPrint()`: el anfitrión renderiza `labels.dialog` y lee `labels.currentTab()`. */
  labels: OrderLabelPrint;
  /** Abre el modal (reemplaza un pedido abierto) y rastrea el pedido con su alcance. */
  open: (request: OrderLabelPrintRequest, scope?: S | null) => void;
  /** Suelta lo rastreado y cierra. Estable. */
  close: () => void;
  /** El pedido abierto y su alcance (el mismo objeto hasta que se suelta); null sin modal. */
  tracked: () => TrackedLabelPrint<S> | null;
}

/** `resetKeys`: solo primitivos (el tipo lo exige; se comparan por su serialización); al cambiar alguno, el modal se cierra. */
export function useHostedLabelPrint<S>(resetKeys: readonly (string | number | boolean | null | undefined)[]): HostedLabelPrint<S> {
  const labels = useOrderLabelPrint();
  const { open: openLabels, close: closeLabels } = labels;
  const trackedRef = useRef<TrackedLabelPrint<S> | null>(null);

  const open = useCallback(
    (request: OrderLabelPrintRequest, scope: S | null = null) => {
      const entry: TrackedLabelPrint<S> = { request, scope };
      openLabels({
        ...request,
        onClose: () => {
          if (trackedRef.current === entry) trackedRef.current = null;
          request.onClose?.();
        },
      });
      trackedRef.current = entry;
    },
    [openLabels],
  );

  const close = useCallback(() => {
    trackedRef.current = null;
    closeLabels();
  }, [closeLabels]);

  const resetKey = JSON.stringify(resetKeys);
  useEffect(() => {
    close();
  }, [resetKey, close]);

  const tracked = useCallback(() => trackedRef.current, []);

  return { labels, open, close, tracked };
}
