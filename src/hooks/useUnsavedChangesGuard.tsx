"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isSessionExpired } from "@/lib/sessionExpiry";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const DEFAULT_TITLE = "Tienes cambios sin guardar";
const DEFAULT_DESCRIPTION = "Si sales ahora, se pierden los cambios del contenido del producto.";
const DEFAULT_CANCEL = "Seguir editando";
const DEFAULT_CONFIRM = "Salir sin guardar";
const DESTRUCTIVE = "bg-destructive text-white hover:bg-destructive/90";
/** Si el popstate del `back()` que quita la centinela no llega en este tiempo, la acción que lo esperaba corre igual. */
const AFTER_SENTINEL_TIMEOUT_MS = 1000;

export interface UnsavedChangesGuardOptions {
  /** Textos del diálogo. Sin ellos, los de la ficha de producto (FEAT-32). */
  title?: string;
  description?: string;
  cancelLabel?: string;
  confirmLabel?: string;
  /** Color del botón que sale: rojo (por defecto) o el principal, como las demás confirmaciones de la pantalla. */
  confirmTone?: "destructive" | "primary";
  /**
   * Opcional: pregunta también con «atrás»/«adelante» del navegador. `fallbackHref` es a dónde ir al confirmar si no
   * hay una página anterior en la pestaña (se abrió directo en la pantalla).
   */
  guardHistory?: { fallbackHref: string };
  /** Opcional: pregunta también antes de «Cerrar sesión» (`confirmLeaveIfUnsaved`). */
  guardLogout?: boolean;
}

/** Lo que espera la confirmación: un link interno, el «atrás» del navegador o una acción (cerrar sesión). */
type PendingLeave =
  | { kind: "link"; href: string }
  | { kind: "history"; hasPrevious: boolean }
  | { kind: "action"; run: () => void };

/** La entrada centinela que está arriba del historial: la URL que protege y el largo del historial al ponerla. */
interface Sentinel {
  path: string;
  length: number;
}

/** Guardias que preguntan antes de cerrar sesión (las pantallas montadas con `guardLogout`); la última manda. */
const logoutGuards: Array<(proceed: () => void) => boolean> = [];

/**
 * Para «Cerrar sesión» (y cualquier salida que no es un link): si una pantalla montada con `guardLogout` tiene
 * cambios sin guardar, abre su diálogo y corre `proceed` solo si el usuario confirma. Si no, corre `proceed` en el acto.
 */
export function confirmLeaveIfUnsaved(proceed: () => void): void {
  for (let i = logoutGuards.length - 1; i >= 0; i -= 1) {
    if (logoutGuards[i](proceed)) return;
  }
  proceed();
}

const currentPath = () => `${window.location.pathname}${window.location.search}`;

/** Agrega una entrada con la misma URL (sin URL nueva: Next no navega) y devuelve cómo quedó el historial. */
function pushSentinel(): Sentinel {
  window.history.pushState({ powipUnsavedChanges: true }, "");
  return { path: currentPath(), length: window.history.length };
}

/**
 * FEAT-32 M1 — no dejar salir de la ficha con cambios sin guardar (spec: barra «Cambios sin guardar» que
 * bloquea la salida). Cubre cerrar o recargar la pestaña del navegador (`beforeunload`) y los links internos
 * (captura del clic antes que el `Link` de Next): pregunta con un diálogo propio y, si confirma, navega.
 *
 * FEAT-40 (auditoría #11), opcional para no cambiar a quien no lo pide:
 * - `guardHistory`: con cambios, una entrada centinela (misma URL) queda arriba del historial. El «atrás» del
 *   navegador la saca y cae en la entrada de la pantalla: se repone en el acto y se abre el mismo diálogo. «Cancelar»
 *   se queda; «Confirmar» sale a la página anterior (`history.go(-2)`) o, si no la hay, a `fallbackHref`. Como la
 *   centinela reemplaza las páginas «adelante», el «adelante» no tiene a dónde ir mientras haya cambios. Sin cambios
 *   (se guardó) la centinela se quita con un `back()` propio, que no pregunta. Salir por un link con la centinela
 *   arriba la reemplaza (`router.replace`). Un salto de varias páginas a la vez desde el menú del botón «atrás» cae
 *   en otra URL: eso no se puede deshacer y no se pregunta.
 * - `guardLogout`: `confirmLeaveIfUnsaved` (el «Cerrar sesión» del Sidebar) abre el mismo diálogo. Con la centinela
 *   arriba, al confirmar primero se quita (`back()` propio) y la acción corre cuando el navegador termina, así no queda
 *   una entrada de más debajo de la página siguiente. Nunca se queda colgada: si ese popstate no llega en 1 s, o si la
 *   pantalla se desmonta antes, la acción corre igual; siempre una sola vez.
 *
 * Confirmar una salida apaga la guardia hasta que la pantalla se desmonta. Si no se desmonta, vuelve: tras un link o
 * una acción, cuando la pantalla se dibuja con otra URL (misma ruta con otra búsqueda); en cualquier caso, cuando vuelve
 * a haber cambios. Tras el «atrás» no se mira la URL: el navegador ya está en la otra página antes de desmontarse.
 */
export function useUnsavedChangesGuard(dirty: boolean, options?: UnsavedChangesGuardOptions) {
  const router = useRouter();
  const [pending, setPending] = useState<PendingLeave | null>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const fallbackHref = options?.guardHistory?.fallbackHref ?? null;
  const guardHistory = fallbackHref !== null;
  const guardLogout = options?.guardLogout === true;
  const sentinelRef = useRef<Sentinel | null>(null);   // la centinela está arriba del historial
  const consumingRef = useRef(false);   // se pidió `back()` para quitar la centinela y falta su popstate
  const afterSentinelRef = useRef<(() => void) | null>(null);   // lo que corre cuando ese `back()` termina
  const afterTimerRef = useRef<number | null>(null);   // el respaldo por si ese popstate no llega
  const leavingRef = useRef(false);   // el usuario confirmó salir: nada más pregunta
  const leftFromRef = useRef<string | null>(null);   // la URL desde la que salió por un link o una acción
  const wasDirtyRef = useRef(dirty);

  // Una salida confirmada que no desmontó la pantalla: la guardia vuelve (ver arriba), con su centinela si hay
  // cambios. Corre en cada render: la URL puede cambiar sin que cambie `dirty`.
  useEffect(() => {
    const dirtyAgain = dirty && !wasDirtyRef.current;
    wasDirtyRef.current = dirty;
    if (!leavingRef.current) return;
    const moved = leftFromRef.current !== null && currentPath() !== leftFromRef.current;
    if (!dirtyAgain && !moved) return;
    leavingRef.current = false;
    leftFromRef.current = null;
    if (guardHistory && dirty && !sentinelRef.current && !consumingRef.current) sentinelRef.current = pushSentinel();
  });

  /** Corre una sola vez la acción que esperaba que se quitara la centinela (si sigue pendiente) y apaga el respaldo. */
  const runAfterSentinel = useCallback(() => {
    if (afterTimerRef.current !== null) {
      window.clearTimeout(afterTimerRef.current);
      afterTimerRef.current = null;
    }
    const after = afterSentinelRef.current;
    if (!after) return;
    afterSentinelRef.current = null;
    consumingRef.current = false;
    after();
  }, []);

  // Al desmontarse con una acción pendiente (cerrar sesión ya confirmado), corre ahora: nunca se pierde.
  useEffect(() => () => runAfterSentinel(), [runAfterSentinel]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Sin sesión ya no se puede guardar: no frenar el paso al login. Tampoco si ya confirmó salir.
      if (isSessionExpired() || leavingRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!dirtyRef.current || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPending({ kind: "link", href: `${url.pathname}${url.search}${url.hash}` });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // La centinela: se pone con el primer cambio y se quita al quedar sin cambios.
  useEffect(() => {
    if (!guardHistory || leavingRef.current) return;
    if (dirty) {
      if (!sentinelRef.current && !consumingRef.current) sentinelRef.current = pushSentinel();
    } else if (sentinelRef.current) {
      sentinelRef.current = null;
      consumingRef.current = true;
      window.history.back();
    }
  }, [dirty, guardHistory]);

  useEffect(() => {
    if (!guardHistory) return;
    const onPopState = () => {
      if (consumingRef.current) {
        // El `back()` propio que quitó la centinela: corre lo que esperaba (cerrar sesión) o, si mientras tanto volvió
        // a haber cambios, se repone.
        consumingRef.current = false;
        if (afterSentinelRef.current) runAfterSentinel();
        else if (dirtyRef.current && !leavingRef.current) sentinelRef.current = pushSentinel();
        return;
      }
      const sentinel = sentinelRef.current;
      if (!sentinel || leavingRef.current) return;
      sentinelRef.current = null;
      if (!dirtyRef.current || currentPath() !== sentinel.path) return;
      // Cayó en la entrada de la pantalla: la centinela vuelve arriba y se pregunta.
      sentinelRef.current = pushSentinel();
      // Arriba quedan la centinela y la pantalla: con dos entradas nada más, no hay página anterior.
      setPending({ kind: "history", hasPrevious: sentinel.length > 2 });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [guardHistory, runAfterSentinel]);

  useEffect(() => {
    if (!guardLogout) return;
    const guard = (proceed: () => void) => {
      if (!dirtyRef.current || leavingRef.current) return false;
      setPending({ kind: "action", run: proceed });
      return true;
    };
    logoutGuards.push(guard);
    return () => {
      const at = logoutGuards.indexOf(guard);
      if (at >= 0) logoutGuards.splice(at, 1);
    };
  }, [guardLogout]);

  const leave = useCallback(() => {
    const leaving = pending;
    setPending(null);
    if (!leaving) return;
    dirtyRef.current = false;
    leavingRef.current = true;
    // Tras el «atrás» la URL cambia antes de desmontarse: ahí no sirve para saber si la salida se fue.
    leftFromRef.current = leaving.kind === "history" ? null : currentPath();
    if (leaving.kind === "link") {
      // Con la centinela arriba, el link la reemplaza: «atrás» desde el destino vuelve a la pantalla una sola vez.
      if (sentinelRef.current) {
        sentinelRef.current = null;
        router.replace(leaving.href);
      } else {
        router.push(leaving.href);
      }
    } else if (leaving.kind === "history") {
      if (leaving.hasPrevious) {
        window.history.go(-2);
      } else if (fallbackHref !== null) {
        sentinelRef.current = null;
        router.replace(fallbackHref);
      }
    } else if (sentinelRef.current) {
      // Primero se quita la centinela; la acción corre con el popstate de ese `back()` o, si no llega, con el respaldo.
      sentinelRef.current = null;
      consumingRef.current = true;
      afterSentinelRef.current = leaving.run;
      afterTimerRef.current = window.setTimeout(runAfterSentinel, AFTER_SENTINEL_TIMEOUT_MS);
      window.history.back();
    } else {
      leaving.run();
    }
  }, [pending, router, fallbackHref, runAfterSentinel]);

  const tone = options?.confirmTone ?? "destructive";
  const dialog = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{options?.title ?? DEFAULT_TITLE}</AlertDialogTitle>
          <AlertDialogDescription>{options?.description ?? DEFAULT_DESCRIPTION}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{options?.cancelLabel ?? DEFAULT_CANCEL}</AlertDialogCancel>
          <AlertDialogAction className={tone === "destructive" ? DESTRUCTIVE : undefined} onClick={leave}>
            {options?.confirmLabel ?? DEFAULT_CONFIRM}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { dialog };
}
