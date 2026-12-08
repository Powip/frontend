"use client";

import { DeliveryReviewView } from "@/components/delivery-review/DeliveryReviewView";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Entrega validada (7-dic): «¿La entrega está conforme?». Visible para todas las empresas; ms-ventas decide qué
 * cuentas pueden usar los endpoints.
 */
export default function EntregasPorValidarPage() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;

  if (!companyId) return <p role="status">Selecciona una empresa para ver las entregas.</p>;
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
        <DeliveryReviewView key={companyId} />
      </OrderDetailModalProvider>
    </div>
  );
}
