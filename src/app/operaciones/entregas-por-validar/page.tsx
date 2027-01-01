"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DeliveryCodesView } from "@/components/delivery-codes/DeliveryCodesView";
import { DeliveryReviewView } from "@/components/delivery-review/DeliveryReviewView";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { canSeeDeliveryModule } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";
import type { DeliveryCodesTab } from "@/services/deliveryCodesService";

const CODE_TABS: DeliveryCodesTab[] = ["active", "validated", "requests"];

/**
 * Entrega validada (7-dic): «¿La entrega está conforme?». Visible para todas las empresas; ms-ventas decide qué
 * cuentas pueden usar los endpoints. «Códigos de entrega» es una pestaña que solo ve el dueño del negocio.
 */
function EntregasPorValidarContent() {
  const { auth } = useAuth();
  const params = useSearchParams();
  const companyId = auth?.company?.id;

  if (!companyId) return <p role="status">Selecciona una empresa para ver las entregas.</p>;
  const requested = params.get("tab") as DeliveryCodesTab | null;
  const codesTab = requested && CODE_TABS.includes(requested) ? requested : "active";
  const canSeeCodes = canSeeDeliveryModule(auth?.user?.email) && isCompanyOwnerAuth(auth);
  const initialView = params.get("vista") === "codigos" ? "codes" : "pending";
  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-heading text-2xl font-bold">Entregas por validar</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Lo que el repartidor marca como entregado queda aquí hasta que lo revises. Si está
          conforme, el pedido se cierra. Si no, se reabre y la evidencia queda guardada.
        </p>
      </header>
      <OrderDetailModalProvider isOperaciones showTracking>
        <DeliveryReviewView
          key={`${companyId}-${initialView}-${codesTab}`}
          initialView={initialView}
          codes={
            canSeeCodes ? (
              <DeliveryCodesView companyId={companyId} initialTab={codesTab} />
            ) : undefined
          }
        />
      </OrderDetailModalProvider>
    </div>
  );
}

export default function EntregasPorValidarPage() {
  return (
    <Suspense fallback={null}>
      <EntregasPorValidarContent />
    </Suspense>
  );
}
