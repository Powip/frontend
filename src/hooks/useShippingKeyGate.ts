"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";

type OrderWithKey = {
  id: string;
  shippingKey?: string | null;
  hasShippingKey?: boolean | null;
};

/**
 * Regla única de la clave de envío: solo el dueño de la cuenta (`company.user_id`) la ve sin aviso. Los demás ven el
 * candado `ShippingKeyPadlock`; al aceptar, el servidor registra la apertura, avisa al dueño y entrega la clave, que
 * queda recordada aquí (por pedido) mientras la pantalla siga abierta.
 */
export function useShippingKeyGate() {
  const { auth } = useAuth();
  const isOwner = isCompanyOwnerAuth(auth);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  /** Hay clave guardada y esta cuenta todavía no la abrió: se muestra el candado, nunca el valor. */
  const isPadlocked = useCallback(
    (order: OrderWithKey | null | undefined) =>
      !!order && !isOwner && revealed[order.id] === undefined && (!!order.hasShippingKey || !!order.shippingKey),
    [isOwner, revealed],
  );

  /** Clave abierta con el candado (undefined si aún no). */
  const revealedKeyOf = useCallback((orderId: string) => revealed[orderId], [revealed]);

  const markRevealed = useCallback((orderId: string, key: string) => {
    setRevealed((prev) => ({ ...prev, [orderId]: key }));
  }, []);

  return { isOwner, isPadlocked, revealedKeyOf, markRevealed };
}
