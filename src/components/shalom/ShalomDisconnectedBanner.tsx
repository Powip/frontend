"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasRouteAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { getShalomStatus } from "@/services/shalomService";

const RECONNECT_ROUTE = "/configuracion/integraciones/shalom";

/**
 * Aviso rojo cuando la empresa tiene Shalom configurado (`hasInstance`) y la sesión no está activa.
 * Usa la misma consulta que la pantalla de reconexión. Si la consulta falla no muestra nada.
 */
export function ShalomDisconnectedBanner() {
  const { auth } = useAuth();
  const token = auth?.accessToken;
  const companyId = auth?.company?.id;
  // Quien no puede abrir la pantalla de reconexión no ve el aviso.
  const canReconnect = hasRouteAccess(RECONNECT_ROUTE, auth?.user);
  const [disconnectedCompany, setDisconnectedCompany] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !companyId || !canReconnect) return;
    let cancelled = false;
    getShalomStatus(token, companyId)
      .then((status) => {
        if (!cancelled) setDisconnectedCompany(status.hasInstance && !status.isLoggedIn ? companyId : null);
      })
      .catch(() => {
        // Sin respuesta no se sabe el estado: no se avisa.
      });
    return () => {
      cancelled = true;
    };
  }, [token, companyId, canReconnect]);

  if (!canReconnect || !companyId || disconnectedCompany !== companyId) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-bold">Shalom desconectado</p>
          <p className="text-sm">No podrás registrar envíos en Shalom hasta que vuelvas a conectar tu cuenta.</p>
        </div>
      </div>
      <Button asChild size="sm">
        <Link href={RECONNECT_ROUTE}>Reconectar Shalom</Link>
      </Button>
    </div>
  );
}
