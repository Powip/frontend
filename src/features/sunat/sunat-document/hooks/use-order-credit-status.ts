"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchAllSunatDocuments } from "../utils/fetch-all-sunat-documents";
import { type OrderCreditStatus, orderCreditStatus } from "../utils/order-credit-status";

/**
 * Comprobante y nota de crédito de un pedido, con la misma consulta en caché que Facturación.
 * `null` = todavía no se sabe (cargando o sin respuesta): quien lo usa pregunta a la persona.
 */
export function useOrderCreditStatus(enabled: boolean): (orderId: string) => OrderCreditStatus | null {
  const { auth } = useAuth();
  const { data } = useQuery({
    queryKey: ["business-tax-documents", auth?.company?.id, auth?.user?.id],
    enabled: enabled && !!auth?.company?.id,
    queryFn: ({ signal }) => fetchAllSunatDocuments(signal),
    retry: false,
  });
  return useCallback((orderId) => (data ? orderCreditStatus(data, orderId) : null), [data]);
}
