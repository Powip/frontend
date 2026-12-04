"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useOperationsRole, OPS_PERMISSIONS } from "@/contexts/OperationsRoleContext";
import { LiquidacionesCourierView } from "@/components/liquidaciones-courier/LiquidacionesCourierView";

export default function LiquidacionesPage() {
  const { auth, hasPermission } = useAuth();
  const { can } = useOperationsRole();
  const companyId = auth?.company?.id;
  const finance = hasPermission("VIEW_FINANCES");
  const manageLiquidations = finance || can(OPS_PERMISSIONS.MANAGE_LIQUIDACIONES);
  // FEAT-39 T5: costo del courier, margen e historial por pedido, con Finanzas o VIEW_SHIPPING_COSTS (como en ms-courier).
  const canSeeShippingCosts = finance || hasPermission("VIEW_SHIPPING_COSTS");
  if (!manageLiquidations)
    return (
      <div className="rounded-xl border p-10 text-center">
        <h1 className="text-xl font-semibold">No tienes acceso a Liquidaciones</h1>
        <p className="mt-2 text-muted-foreground">
          Necesitas el permiso de Finanzas o «Gestionar liquidaciones» de Operaciones para ver y registrar liquidaciones.
        </p>
      </div>
    );
  if (!companyId) return <p role="status">Selecciona una empresa para consultar sus liquidaciones.</p>;
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Liquidaciones COD por courier</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Liquidación neta por guía: lo que el courier cobró menos sus costos (entregas, fallos, retornos, comisión y cargos). Saldo
          positivo, el courier rinde; negativo, el negocio le paga el flete.
        </p>
      </header>
      <LiquidacionesCourierView
        key={companyId}
        companyId={companyId}
        canSeeShippingCosts={canSeeShippingCosts}
        canEditShippingCosts={manageLiquidations}
      />
    </div>
  );
}
