"use client";

/**
 * FEAT-40 F5 — el hook de cada pantalla que imprime etiquetas (contratos §8, plan-F5 Tarea 3).
 *
 * - `open(request)` monta el modal con una clave nueva: cada apertura carga de cero (las plantillas frescas y los
 *   pedidos; `useBuiltLabels` carga una vez por montaje). Si ya había uno abierto, antes llama al `onClose` de ese
 *   (preflight m6(d)).
 * - `close()` desmonta el modal y llama al `onClose` del pedido una sola vez. Es estable (sirve en efectos).
 * - `dialog` se muestra mientras haya un pedido: no espera a las plantillas (las pide el modal). Si no llegan, el modal
 *   muestra el error con «Reintentar».
 * - P2(a): guarda la empresa y el usuario de la sesión al abrir. Si cambian (o se cierra la sesión) con el modal
 *   abierto, deja de mostrarlo en ese mismo render y lo cierra (con su `onClose`).
 * - `currentTab()` dice qué pestaña muestra el modal abierto (la inicial al abrir; después, la que eligió el usuario) o
 *   null sin modal. Es estable: las pantallas la leen cuando recargan su pedido, para volver a abrir Picking con un
 *   pedido de impresión nuevo (auditoría #53) sin depender de la pestaña inicial.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/AuthContext";
import type { LabelTipo } from "@/lib/order-labels/types";
import type { OrderLabelPrintRequest } from "./types";

/**
 * El modal se carga aparte (code splitting): su código (armado, paginador, vista previa) no pesa en ninguna pantalla
 * anfitriona hasta que se abre una vista previa. Solo en el navegador (no tiene nada que renderizar en el servidor) y
 * sin indicador mientras baja: el modal muestra su propio «Generando etiquetas…» al montarse.
 */
const OrderLabelPrintDialog = dynamic(() => import("./OrderLabelPrintDialog").then((m) => m.OrderLabelPrintDialog), {
  ssr: false,
  loading: () => null,
});

export interface OrderLabelPrint {
  /** Abre el modal; reemplaza un pedido abierto. */
  open: (request: OrderLabelPrintRequest) => void;
  /** Cierra y llama a `request.onClose` una vez. */
  close: () => void;
  /** La pantalla lo renderiza una vez. */
  dialog: ReactNode;
  /** La pestaña que muestra el modal abierto; null si no hay uno. Estable. */
  currentTab: () => LabelTipo | null;
}

interface Session {
  companyId: string | null;
  userId: string | null;
}

interface Opened extends Session {
  seq: number;
  request: OrderLabelPrintRequest;
}

const sameSession = (a: Session, b: Session) => a.companyId === b.companyId && a.userId === b.userId;

export function useOrderLabelPrint(): OrderLabelPrint {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? null;
  const userId = auth?.user?.id ?? null;

  const [opened, setOpened] = useState<Opened | null>(null);
  /** El pedido abierto, para que `close` sea estable y llame a su `onClose` una sola vez. */
  const requestRef = useRef<OrderLabelPrintRequest | null>(null);
  const seqRef = useRef(0);
  /** La pestaña del modal abierto: la inicial al abrir y la que avisa el modal al cambiar. */
  const tabRef = useRef<LabelTipo | null>(null);
  const sessionRef = useRef<Session>({ companyId, userId });
  useEffect(() => {
    sessionRef.current = { companyId, userId };
  });

  // El código del modal se baja al montar la pantalla, sin abrirlo. Así viene del mismo deploy que la pantalla: si hubo
  // otro deploy antes de la primera impresión, el fragmento que pediría `dynamic` ya no existiría y la pantalla caería con
  // un ChunkLoadError. De paso, la primera apertura no espera la descarga. El mismo especificador que `dynamic` (mismo
  // fragmento). Si la descarga falla, no se avisa: `dynamic` vuelve a pedirlo al abrir.
  useEffect(() => {
    void import("./OrderLabelPrintDialog").catch(() => {});
  }, []);

  const close = useCallback(() => {
    const request = requestRef.current;
    if (!request) return;
    requestRef.current = null;
    tabRef.current = null;
    setOpened(null);
    request.onClose?.();
  }, []);

  const open = useCallback((request: OrderLabelPrintRequest) => {
    const previous = requestRef.current;
    // Se suelta antes de avisar: si su `onClose` llama a `close()`, no lo llama dos veces.
    requestRef.current = null;
    previous?.onClose?.();
    requestRef.current = request;
    tabRef.current = request.initialTab;
    seqRef.current += 1;
    setOpened({ seq: seqRef.current, request, ...sessionRef.current });
  }, []);

  const trackTab = useCallback((tab: LabelTipo) => {
    if (requestRef.current) tabRef.current = tab;
  }, []);
  const currentTab = useCallback(() => (requestRef.current ? tabRef.current : null), []);

  const session = { companyId, userId };
  const stale = opened !== null && !sameSession(opened, session);
  useEffect(() => {
    if (stale) close();
  }, [stale, close]);

  const dialog =
    opened && !stale ? (
      <OrderLabelPrintDialog key={opened.seq} {...opened.request} onClose={close} onTabChange={trackTab} />
    ) : null;

  return { open, close, dialog, currentTab };
}
