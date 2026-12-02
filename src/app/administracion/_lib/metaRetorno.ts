"use client";

import { useQuery } from "@tanstack/react-query";
import { getConfigMetas } from "@/features/panel-control/configuracion/api/config.api";
import { METAS_INDICADORES_ESPECIFICACION } from "@/features/panel-control/shared/config/panel-goals.defaults";
import type { MetaIndicador, MetasPanel } from "@/features/panel-control/shared/models/goal.model";
import { useAdminContexto } from "./useResultados";

const POR_DEFECTO: MetaIndicador = METAS_INDICADORES_ESPECIFICACION.retorno_publicidad;

/**
 * Meta de retorno de publicidad de la empresa: la que se carga en Panel de control › Configuración › Metas
 * (`retorno_publicidad`), una sola para las dos vistas (FEAT-34). Sin dato válido, la de siempre (4x, 20 %).
 */
export function metaRetornoDe(metas: MetasPanel | undefined): MetaIndicador {
  const guardada = metas?.indicadores?.retorno_publicidad;
  const valor = Number(guardada?.valor);
  if (!guardada || !Number.isFinite(valor) || valor <= 0) return POR_DEFECTO;
  const tolerancia = Number(guardada.tolerancia);
  return {
    ...POR_DEFECTO,
    valor,
    tolerancia: Number.isFinite(tolerancia) && tolerancia >= 0 && tolerancia < 1 ? tolerancia : POR_DEFECTO.tolerancia,
  };
}

/**
 * La meta de retorno del Panel. Mientras carga, sin empresa, o si el servidor la niega (solo el Dueño la lee), la de
 * siempre. La clave lleva la empresa: otra empresa en la misma sesión no ve la meta de la anterior.
 */
export function useMetaRetorno(): MetaIndicador {
  const { companyId } = useAdminContexto();
  const { data } = useQuery({
    queryKey: ["panel-config-metas", companyId],
    queryFn: () => getConfigMetas(),
    enabled: !!companyId,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return metaRetornoDe(data);
}
