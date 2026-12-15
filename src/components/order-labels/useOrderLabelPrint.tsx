"use client";

/**
 * FEAT-40 F5 — el hook de cada pantalla que imprime etiquetas (contratos §8, plan-F5 Tarea 3).
 *
 * - `enabled` copia `useOrderLabelsEnabled()`: con `false`, la pantalla imprime como hoy (ruta vieja).
 * - `open(request)` monta el modal con una clave nueva: cada apertura carga de cero (las plantillas frescas y los
 *   pedidos; `useBuiltLabels` carga una vez por montaje). Si ya había uno abierto, antes llama al `onClose` de ese
 *   (preflight m6(d)).
 * - `close()` desmonta el modal y llama al `onClose` del pedido una sola vez. Es estable (sirve en efectos).
 * - `dialog` se muestra mientras haya un pedido, sin mirar `enabled`: la carga fresca de plantillas puede apagar la
 *   bandera con el modal abierto y el modal sigue (preflight m3: se imprime igual).
 * - P2(a): guarda la empresa y el usuario de la sesión al abrir. Si cambian (o se cierra la sesión) con el modal
 *   abierto, deja de mostrarlo en ese mismo render y lo cierra (con su `onClose`).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOrderLabelsEnabled } from "@/hooks/useOrderLabels";
import { OrderLabelPrintDialog } from "./OrderLabelPrintDialog";
import type { OrderLabelPrintRequest } from "./types";

export interface OrderLabelPrint {
  /** = `useOrderLabelsEnabled()`. */
  enabled: boolean;
  /** Abre el modal; reemplaza un pedido abierto. */
  open: (request: OrderLabelPrintRequest) => void;
  /** Cierra y llama a `request.onClose` una vez. */
  close: () => void;
  /** La pantalla lo renderiza una vez. */
  dialog: ReactNode;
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
  const enabled = useOrderLabelsEnabled();
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? null;
  const userId = auth?.user?.id ?? null;

  const [opened, setOpened] = useState<Opened | null>(null);
  /** El pedido abierto, para que `close` sea estable y llame a su `onClose` una sola vez. */
  const requestRef = useRef<OrderLabelPrintRequest | null>(null);
  const seqRef = useRef(0);
  const sessionRef = useRef<Session>({ companyId, userId });
  useEffect(() => {
    sessionRef.current = { companyId, userId };
  });

  const close = useCallback(() => {
    const request = requestRef.current;
    if (!request) return;
    requestRef.current = null;
    setOpened(null);
    request.onClose?.();
  }, []);

  const open = useCallback((request: OrderLabelPrintRequest) => {
    const previous = requestRef.current;
    // Se suelta antes de avisar: si su `onClose` llama a `close()`, no lo llama dos veces.
    requestRef.current = null;
    previous?.onClose?.();
    requestRef.current = request;
    seqRef.current += 1;
    setOpened({ seq: seqRef.current, request, ...sessionRef.current });
  }, []);

  const session = { companyId, userId };
  const stale = opened !== null && !sameSession(opened, session);
  useEffect(() => {
    if (stale) close();
  }, [stale, close]);

  const dialog =
    opened && !stale ? <OrderLabelPrintDialog key={opened.seq} {...opened.request} onClose={close} /> : null;

  return { enabled, open, close, dialog };
}
