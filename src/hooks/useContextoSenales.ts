"use client";

import { useMemo } from "react";
import { filasAddOns } from "@/lib/superadmin/addons";
import type { ContextoSenales } from "@/lib/superadmin/senales";
import { useAdminOverview, usePlanes, usePlatformUsage, useSunatUsage, useUsersSummary } from "./useSuperadminData";

/**
 * Plan 13 R1: lo que las señales de riesgo y de oportunidad necesitan además de la fila del cliente: el catálogo de
 * add-ons, el uso, los comprobantes de SUNAT y los precios de los planes. Cada fuente falla sola: la regla que dependa
 * de una que no llegó queda «sin datos» (o «cargando» mientras se pide) y no cuenta. Clientes, Resumen y Oportunidades
 * lo usan igual, para que el chip, el filtro y el aviso den el mismo número.
 */
export function useContextoSenales(): ContextoSenales {
  const overview = useAdminOverview();
  const usage = usePlatformUsage();
  const sunat = useSunatUsage();
  const users = useUsersSummary();
  const planes = usePlanes();

  const catalogo = overview.data?.addOnCatalog;
  const hayOverview = !!overview.data;
  const datosDeUso = usage.data ?? null;
  const datosDeSunat = sunat.data?.sunat ?? null;
  const datosDePlanes = planes.data ?? null;
  const usuariosCargando = users.isPending;
  // Cada bloque se espera solo mientras no haya fallado, y cada regla mira el que de verdad usa: las guías y los pedidos
  // salen del uso de la red; los comprobantes, de SUNAT. Si uno falla, lo suyo dice «sin datos» aunque el otro siga cargando.
  const usoCargando = usage.isPending && !usage.isError;
  const sunatCargando = sunat.isPending && !sunat.isError;
  const addOnsCargando = overview.isPending;
  const preciosCargando = planes.isPending;

  return useMemo(
    () => ({
      // Un servidor viejo sin `addOnCatalog` deja el catálogo vacío: cada add-on queda «Próximamente», no rota.
      filasAddOns: hayOverview ? filasAddOns(catalogo ?? []) : null,
      usage: datosDeUso,
      sunat: datosDeSunat,
      planes: datosDePlanes,
      cargando: { usuarios: usuariosCargando, uso: usoCargando, sunat: sunatCargando, addons: addOnsCargando, precios: preciosCargando },
    }),
    [
      hayOverview,
      catalogo,
      datosDeUso,
      datosDeSunat,
      datosDePlanes,
      usuariosCargando,
      usoCargando,
      sunatCargando,
      addOnsCargando,
      preciosCargando,
    ],
  );
}
