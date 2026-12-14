"use client";

import { useMemo } from "react";
import { useActivacion, useAdminInsights, useServicios } from "@/hooks/useSuperadminData";
import { avisoActivacion } from "@/lib/superadmin/activacion";
import { avisoServicios } from "@/lib/superadmin/model";
import type { InsightsAlert } from "@/lib/superadmin/types";

/**
 * FEAT-37 T6-1 — La lista de «Qué atender hoy», en un solo lugar para el Resumen, el «Centro de Acción» del menú lateral
 * y la campana de la barra superior. Los avisos llegan armados en `alerts` de `admin/insights`; el navegador solo suma el
 * de servicios de Powip caídos (D5-4) y «N altas fuera de plazo» de la cola de Activación (T5-3). Ni servicios ni
 * Activación son fuentes críticas: si no llegan, su aviso simplemente no sale.
 *
 * Orden: servicios caídos, los rojos («bad») del backend, el de Activación (un «warn») y el resto del backend.
 * `cargando` es el de insights: mientras no llega, la lista todavía no está completa.
 * `incompleto` dice que la lista puede estar faltándole algo: insights caído, alguna de sus fuentes en ERROR, o servicios o
 * Activación caídos o sin responder todavía. Quien muestre «no hay nada para atender» tiene que mirarlo: una lista vacía e
 * incompleta no es un «todo bien».
 */
export function useAvisosPanel(): { avisos: InsightsAlert[]; cargando: boolean; incompleto: boolean } {
  const insights = useAdminInsights();
  const servicios = useServicios();
  const activacion = useActivacion();

  const avisos = useMemo(() => {
    const deServicios = avisoServicios(servicios.data?.servicios);
    const deInsights = insights.data?.alerts ?? [];
    // El de Activación (un «warn») va después de los rojos del backend, sin tocar el orden de los demás.
    const deActivacion = avisoActivacion(activacion.data);
    const corte = deInsights.reduce((ultimo, a, i) => (a.tone === "bad" ? i + 1 : ultimo), 0);
    return [
      ...(deServicios ? [deServicios] : []),
      ...deInsights.slice(0, corte),
      ...(deActivacion ? [deActivacion] : []),
      ...deInsights.slice(corte),
    ];
  }, [servicios.data, insights.data, activacion.data]);

  const incompleto =
    insights.isError ||
    Object.values(insights.data?.sources ?? {}).some((estado) => estado === "ERROR") ||
    servicios.isError ||
    servicios.data === undefined ||
    activacion.isError ||
    activacion.data === undefined;

  return { avisos, cargando: insights.isPending, incompleto };
}
