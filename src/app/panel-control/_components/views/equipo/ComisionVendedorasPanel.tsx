"use client";

import { useEffect, useState } from "react";
import { getSellerSummary } from "@/api/Ventas";
import { SellerCommissionCard } from "@/components/dashboard/SellerCommissionCard";
import { useAuth } from "@/contexts/AuthContext";

interface SellerSummary {
  sellerId: string;
  sellerName: string;
  totalSales: number;
}

interface Props {
  desde: string;
  hasta: string;
}

/**
 * Comisión por vendedora dentro de Equipo → Vendedoras.
 * Ventas válidas = todas las del periodo menos las anuladas (y sin leads).
 * El porcentaje es opcional: sin porcentaje la tarjeta muestra «—».
 */
export function ComisionVendedorasPanel({ desde, hasta }: Props) {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const [sellers, setSellers] = useState<SellerSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!companyId) return;
    let cancelado = false;
    setLoading(true);
    getSellerSummary(companyId, desde, hasta)
      .then((rows: SellerSummary[]) => {
        if (!cancelado) setSellers((rows ?? []).filter((s) => s.sellerId !== "unassigned"));
      })
      .catch(() => {
        if (!cancelado) setSellers([]);
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, [companyId, desde, hasta]);

  return (
    <SellerCommissionCard sellers={sellers} fromDate={desde} toDate={hasta} loading={loading} />
  );
}
