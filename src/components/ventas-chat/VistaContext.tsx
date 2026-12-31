"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getViewPrefs, saveViewPrefs } from "@/services/crmViewPrefs";

/** Evento de ventana que avisa a la barra lateral (fuera de este layout) del cambio de vista. */
export const CRM_VIEW_EVENT = "crm-view-mode";
/** Lugar en la franja de arriba del CRM donde la Bandeja pone «En vivo» (no ocupa otra fila). */
export const CRM_TOP_STATUS_ID = "crm-top-status";
const STORAGE_KEY = "crm_mode";
const DETAIL_KEY = "crm_day_detail";
/** CRM v19 (5.2): sobre este ancho, sin vista elegida, se abre la vista enfocada. */
export const FOCUS_DEFAULT_MIN_WIDTH = 900;
/** CRM v19: bajo este ancho, dentro de Ventas por chat, el lateral de Powip va en íconos también en vista completa. */
export const CRM_WIDE_MIN_WIDTH = 1440;

function readStored(): "focus" | "full" | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "focus" || v === "full" ? v : null;
  } catch {
    return null;
  }
}

/** Lee la vista guardada en este navegador. Sin almacenamiento, vista completa. */
export function readCrmFocused(): boolean {
  return readStored() === "focus";
}

/**
 * CRM v19 (5.2): la vista elegida por la persona (guardada en ms-crm) manda; si no hay,
 * la de este navegador; si nunca eligió, enfocada en pantallas de más de 900 px.
 */
export function initialFocused(server: "focus" | "full" | null, stored: "focus" | "full" | null, width: number): boolean {
  const chosen = server ?? stored;
  return chosen ? chosen === "focus" : width > FOCUS_DEFAULT_MIN_WIDTH;
}

interface VistaValue {
  /** Vista enfocada (mockup 152): barra lateral con íconos, sin título ni indicadores. */
  focused: boolean;
  setFocused: (focused: boolean) => void;
  /** CRM v19 (5.3): «Ver detalle» de la franja «Ventas de hoy» (tarjetas completas). */
  detail: boolean;
  setDetail: (detail: boolean) => void;
}

const VistaContext = createContext<VistaValue>({ focused: false, setFocused: () => {}, detail: false, setDetail: () => {} });

export function VistaProvider({ children }: { children: ReactNode }) {
  const [focused, setState] = useState(false);
  const [detail, setDetailState] = useState(false);
  useEffect(() => {
    let alive = true;
    const stored = readStored();
    setState(initialFocused(null, stored, window.innerWidth));
    try {
      setDetailState(localStorage.getItem(DETAIL_KEY) === "1");
    } catch {}
    // La preferencia vive por persona en ms-crm; si falla, queda la del navegador.
    getViewPrefs()
      .then((p) => {
        if (!alive || !p) return;
        if (p.view) setState(p.view === "focus");
        else if (stored) void saveViewPrefs({ view: stored }).catch(() => {});
        if (typeof p.detail === "boolean") setDetailState(p.detail);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const setFocused = useCallback((next: boolean) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "focus" : "full");
    } catch {}
    void saveViewPrefs({ view: next ? "focus" : "full" }).catch(() => {});
    window.dispatchEvent(new CustomEvent(CRM_VIEW_EVENT, { detail: { focused: next, inCrm: true } }));
  }, []);
  const setDetail = useCallback((next: boolean) => {
    setDetailState(next);
    try {
      localStorage.setItem(DETAIL_KEY, next ? "1" : "0");
    } catch {}
    void saveViewPrefs({ detail: next }).catch(() => {});
  }, []);
  // Al salir de Ventas por chat la barra lateral vuelve a su tamaño normal.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(CRM_VIEW_EVENT, { detail: { focused, inCrm: true } }));
  }, [focused]);
  useEffect(
    () => () => {
      window.dispatchEvent(new CustomEvent(CRM_VIEW_EVENT, { detail: { focused: false, inCrm: false } }));
    },
    [],
  );
  return <VistaContext.Provider value={{ focused, setFocused, detail, setDetail }}>{children}</VistaContext.Provider>;
}

export function useVista() {
  return useContext(VistaContext);
}

/** CRM v19 (Revisión 3): true si la ventana mide menos de CRM_WIDE_MIN_WIDTH (sin matchMedia, como en pruebas: false). */
export function useCrmNarrowWindow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(`(max-width: ${CRM_WIDE_MIN_WIDTH - 1}px)`);
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return narrow;
}
