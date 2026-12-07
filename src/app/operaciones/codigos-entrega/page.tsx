"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DeliveryCodesView } from "@/components/delivery-codes/DeliveryCodesView";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { useAuth } from "@/contexts/AuthContext";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";
import type { DeliveryCodesTab } from "@/services/deliveryCodesService";

const TABS: DeliveryCodesTab[] = ["active", "validated", "requests"];

/** Módulo Repartidor (item 140), parte 3. Solo el dueño del negocio; el servidor también lo valida. */
function CodigosEntregaContent() {
  const { auth } = useAuth();
  const params = useSearchParams();
  const companyId = auth?.company?.id;
  const requested = params.get("tab") as DeliveryCodesTab | null;
  const initialTab = requested && TABS.includes(requested) ? requested : "active";

  if (!companyId)
    return <p role="status">Selecciona una empresa para ver los códigos de entrega.</p>;
  if (!isCompanyOwnerAuth(auth))
    return (
      <p role="status" className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
        Solo el dueño del negocio ve los códigos de entrega.
      </p>
    );
  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-heading text-2xl font-bold">Códigos de entrega</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          El repartidor confirma cada entrega con el código del cliente. Aquí los ves, los reenvías
          y liberas las entregas sin código.
        </p>
      </header>
      <OrderDetailModalProvider isOperaciones showTracking>
        <DeliveryCodesView
          key={`${companyId}-${initialTab}`}
          companyId={companyId}
          initialTab={initialTab}
        />
      </OrderDetailModalProvider>
    </div>
  );
}

export default function CodigosEntregaPage() {
  return (
    <Suspense fallback={null}>
      <CodigosEntregaContent />
    </Suspense>
  );
}
