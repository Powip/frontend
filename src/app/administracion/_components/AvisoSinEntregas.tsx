"use client";

import { useAdminPeriod } from "@/contexts/AdminPeriodContext";
import { useVentasServidor } from "../_lib/useResultados";
import { Aviso } from "./ui";

/**
 * Una línea arriba de cada página de Administración cuando el periodo no tiene ninguna entrega pero sí pedidos en
 * curso: Administración solo cuenta ventas entregadas, y una empresa que no marca «Entregado» ve todo en 0 (FEAT-34).
 * Usa la misma consulta (misma clave de React Query) que las páginas con resultados: en ellas no pide nada de más.
 */
export function AvisoSinEntregas({ className }: { className?: string }) {
  const { fromDate, toDate } = useAdminPeriod();
  const { data } = useVentasServidor(fromDate, toDate);
  const enCurso = data?.enCurso.pedidos ?? 0;
  if (!data || data.totales.pedidos > 0 || enCurso === 0) return null;
  return (
    <Aviso
      tono="info"
      className={className}
      titulo={`No hay pedidos marcados como entregados en este periodo (${enCurso} ${enCurso === 1 ? "pedido" : "pedidos"} en curso).`}
    />
  );
}
