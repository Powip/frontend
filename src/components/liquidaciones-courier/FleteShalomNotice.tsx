"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { isSuperadmin } from "@/config/permissions.config";
import { OPS_PERMISSIONS, resolveOpsPermissions } from "@/config/operationsPermissions";
import { useAuth } from "@/contexts/AuthContext";
import { getFleteSinConfirmar } from "@/services/courierLiquidationsService";

// Caso Dealer — aviso en todas las pantallas para quien puede entrar a Liquidaciones: pedidos con guía abierta de
// Shalom donde el cliente paga el flete y la empresa aún no confirmó que así quedó en Shalom. Shalom no recibe ese
// dato, así que mientras no se confirme el flete se descuenta como costo del negocio. Se quita solo al llegar a 0.

export const FLETE_SHALOM_NOTICE_ROUTE = "/operaciones/liquidaciones?tab=flete";
export const fleteShalomNoticeKey = (companyId: string | undefined) => ["courier-liquidations", companyId, "flete-sin-confirmar"] as const;

export function fleteShalomNoticeText(pedidos: number): string {
  const cuantos = pedidos === 1 ? "1 pedido de Shalom espera" : `${pedidos} pedidos de Shalom esperan`;
  return `${cuantos} que confirmes que el cliente paga el flete. Shalom no recibe ese dato: mientras no lo confirmes, el flete se descuenta como costo de tu negocio.`;
}

export default function FleteShalomNotice() {
  const { auth, hasPermission } = useAuth();
  const companyId = auth?.company?.id;
  const role = auth?.user?.role;
  const permissions = auth?.user?.permissions;
  const platformAdmin = auth?.user?.platformAdmin;
  // Misma regla que la página de Liquidaciones: Finanzas o «Gestionar liquidaciones» de Operaciones.
  const opsLiquidations = useMemo(
    () =>
      resolveOpsPermissions(role, permissions, isSuperadmin({ platformAdmin })).permissions.has(OPS_PERMISSIONS.MANAGE_LIQUIDACIONES),
    [role, permissions, platformAdmin],
  );
  const allowed = Boolean(companyId) && (hasPermission("VIEW_FINANCES") || opsLiquidations);

  const query = useQuery({
    queryKey: fleteShalomNoticeKey(companyId),
    queryFn: ({ signal }) => getFleteSinConfirmar(companyId as string, signal),
    enabled: allowed,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const pedidos = query.data?.pedidos ?? 0;
  // Sin respuesta buena (403, caída) no se muestra nada; si falla un refresco, queda el último conteo bueno.
  if (!allowed || pedidos <= 0) return null;

  return (
    <div
      role="status"
      data-testid="flete-shalom-notice"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#fde68a] bg-[#fffbeb] px-4 py-2 text-sm text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-64">
        <span className="font-semibold">Falta confirmar en Shalom:</span> {fleteShalomNoticeText(pedidos)}
      </p>
      <Button asChild size="sm" className="ml-auto shrink-0">
        <Link href={FLETE_SHALOM_NOTICE_ROUTE}>Confirmar en Liquidaciones</Link>
      </Button>
    </div>
  );
}
