"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { type FuenteHistorial, mezclarHistorial } from "@/lib/superadmin/historialCursor";
import type { AdminAction, AdminInsightsFicha, FiltroHistorial, ParamsClientes, ParamsUsuarios } from "@/lib/superadmin/types";
import {
  getClienteFicha,
  getClientesPagina,
  getHistorialSuscripciones,
  getHistorialUsuarios,
  getUsuariosPagina,
} from "@/services/superadminListas";
import { retrySuperadmin, useHabilitado } from "./useSuperadminData";

// FEAT-37 T5-7 — los listados que pagina el servidor. Las claves cuelgan de las de siempre (`["superadmin", "insights",
// …]`, `["superadmin", "users", …]`): las acciones invalidan `["superadmin"]` y la lista abierta se vuelve a pedir. Al
// cambiar de página o de filtro se ve la página anterior hasta que llega la nueva (`keepPreviousData`): la tabla no
// parpadea; quien la pinta la atenúa con `isPlaceholderData`.

const comun = { staleTime: 60_000, refetchOnWindowFocus: false, retry: retrySuperadmin } as const;

/** Una página de Clientes con sus filtros, búsqueda y orden. */
export function useClientesPagina(params: ParamsClientes) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "insights", "pagina", params],
    queryFn: () => getClientesPagina(params),
    enabled: habilitado,
    placeholderData: keepPreviousData,
    ...comun,
  });
}

/**
 * La ficha de un cliente por su clave. `conocida` es la misma fila sacada de la página de Clientes que ya está en la
 * pantalla: se muestra en el acto mientras llega la del servidor (la lista y la ficha comparten lo que ya se leyó).
 * null = ninguna ficha abierta.
 */
export function useClienteFicha(key: string | null, conocida?: AdminInsightsFicha) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "insights", "ficha", key],
    queryFn: () => getClienteFicha(key as string),
    enabled: habilitado && !!key,
    placeholderData: conocida,
    ...comun,
  });
}

/** Una página de Usuarios (ms-auth). Cuelga de `["superadmin", "users"]`: el alta de un usuario la refresca. */
export function useUsuariosPagina(params: ParamsUsuarios) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "users", "pagina", params],
    queryFn: () => getUsuariosPagina(params),
    enabled: habilitado,
    placeholderData: keepPreviousData,
    ...comun,
  });
}

/** Lo que se pide a cada fuente del historial por vez. */
export const LIMITE_HISTORIAL = 50;

const FALTA: Record<FuenteHistorial, string> = {
  suscripciones: "Falta el historial de suscripciones",
  usuarios: "Falta el historial de usuarios",
};
const SIN_MAS: Record<FuenteHistorial, string> = {
  suscripciones: "No se pudo traer más del historial de suscripciones",
  usuarios: "No se pudo traer más del historial de usuarios",
};

/**
 * El historial de la sección: las dos fuentes con su propio cursor, mezcladas por `createdAt desc, id desc`. Empieza con
 * la primera página de cada una (`before=` vacío, 50) y `cargarMas` pide la siguiente solo a la fuente que frena la
 * mezcla (ver `mezclarHistorial`). Si una fuente no responde se ve la otra con un `aviso`; si no responde ninguna, es un
 * error.
 */
export function useHistorial(filtro: FiltroHistorial) {
  const { habilitado } = useHabilitado();
  const opciones = (fuente: FuenteHistorial, pedir: typeof getHistorialSuscripciones) => ({
    queryKey: ["superadmin", "historial", fuente, filtro],
    queryFn: ({ pageParam }: { pageParam: string }) => pedir(filtro, pageParam, LIMITE_HISTORIAL),
    initialPageParam: "",
    getNextPageParam: (ultima: { nextCursor: string | null }) => ultima.nextCursor ?? undefined,
    enabled: habilitado,
    placeholderData: keepPreviousData,
    ...comun,
  });
  const suscripciones = useInfiniteQuery(opciones("suscripciones", getHistorialSuscripciones));
  const usuarios = useInfiniteQuery(opciones("usuarios", getHistorialUsuarios));

  const fuentes = [
    { fuente: "suscripciones" as const, q: suscripciones },
    { fuente: "usuarios" as const, q: usuarios },
  ];
  // Caída = sin nada que mostrar. Si falla la página siguiente, lo ya traído sigue y se avisa aparte.
  const caidas = fuentes.filter((f) => f.q.isError && !f.q.data);
  const todasCaidas = caidas.length === fuentes.length;
  const cargando = !todasCaidas && fuentes.some((f) => f.q.isPending);

  const datosSuscripciones = suscripciones.data;
  const datosUsuarios = usuarios.data;
  const masSuscripciones = suscripciones.hasNextPage;
  const masUsuarios = usuarios.hasNextPage;
  const mezcla = useMemo(() => {
    if (cargando || todasCaidas) return undefined;
    const paginas = [
      { fuente: "suscripciones" as const, datos: datosSuscripciones, hayMas: masSuscripciones },
      { fuente: "usuarios" as const, datos: datosUsuarios, hayMas: masUsuarios },
    ];
    return mezclarHistorial(
      paginas
        .filter((p) => p.datos)
        .map((p) => ({ fuente: p.fuente, acciones: p.datos!.pages.flatMap((pg) => pg.data), hayMas: p.hayMas })),
    );
  }, [cargando, todasCaidas, datosSuscripciones, datosUsuarios, masSuscripciones, masUsuarios]);

  const siguientes = mezcla?.siguientes ?? [];
  const sinMas = fuentes.filter((f) => f.q.isFetchNextPageError).map((f) => SIN_MAS[f.fuente]);

  return {
    data: mezcla?.visibles as AdminAction[] | undefined,
    isPending: mezcla === undefined && !todasCaidas,
    isError: todasCaidas,
    isFetching: fuentes.some((f) => f.q.isFetching),
    /** Se ve lo del filtro anterior mientras llega el nuevo. */
    isPlaceholderData: fuentes.some((f) => f.q.isPlaceholderData),
    error: todasCaidas ? caidas[0].q.error : null,
    /** Qué fuente falta cuando la otra sí llegó, o qué fuente no pudo traer más; null = nada que avisar. */
    aviso: [...(todasCaidas ? [] : caidas.map((f) => FALTA[f.fuente])), ...sinMas].join(" · ") || null,
    hayMas: siguientes.length > 0,
    cargandoMas: fuentes.some((f) => f.q.isFetchingNextPage),
    cargarMas: () =>
      Promise.all(fuentes.filter((f) => siguientes.includes(f.fuente)).map((f) => f.q.fetchNextPage())).then(() => undefined),
    refetch: () => Promise.all(fuentes.map((f) => f.q.refetch())).then(() => undefined),
  };
}
