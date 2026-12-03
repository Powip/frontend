"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getConfigMetas } from "@/features/panel-control/configuracion/api/config.api";
import { METAS_INDICADORES_ESPECIFICACION } from "@/features/panel-control/shared/config/panel-goals.defaults";
import type { MetaIndicador, MetasPanel } from "@/features/panel-control/shared/models/goal.model";
import { resolvePanelRole } from "@/features/panel-control/shared/utils/resolve-panel-role";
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
 * Las metas de Panel de control › Configuración › Metas (FEAT-34: una sola fuente para las dos vistas). Solo el Dueño
 * las lee: a los demás roles no se les piden (el servidor respondería 403 en cada pantalla). La clave lleva la empresa
 * y es la misma que invalida el Panel al guardar.
 */
export function useMetasDelPanel() {
  const { companyId } = useAdminContexto();
  const { auth } = useAuth();
  const user = auth?.user;
  const esDueno = useMemo(() => {
    const rol = resolvePanelRole({ platformAdmin: user?.platformAdmin, role: user?.role, permissions: user?.permissions });
    return rol.status === "resuelto" && rol.role === "dueno";
  }, [user?.platformAdmin, user?.role, user?.permissions]);
  return useQuery({
    queryKey: ["panel-config-metas", companyId],
    queryFn: () => getConfigMetas(),
    enabled: !!companyId && esDueno,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * La meta de retorno del Panel. Mientras carga, sin empresa, sin permiso o si el servidor la niega, la de siempre.
 */
export function useMetaRetorno(): MetaIndicador {
  const { data } = useMetasDelPanel();
  return metaRetornoDe(data);
}
