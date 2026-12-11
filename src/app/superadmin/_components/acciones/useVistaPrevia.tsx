"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Nota } from "./ui";

// FEAT-37 D5-6 — vistas previas de los diálogos (regla de oro): los montos y las fechas de plata los calcula el backend
// mientras se tipea. El cuerpo se manda 400 ms después del último cambio (el primero, en el acto). Si falla, el diálogo
// deja confirmar igual: la acción lo calcula y revalida todo.

export const ESPERA_VISTA_PREVIA_MS = 400;

/** El valor después de `ms` sin cambios; el primero, en el acto. */
function useDebounced<T>(valor: T, ms: number): T {
  const [quieto, setQuieto] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setQuieto(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return quieto;
}

export interface VistaPrevia<T> {
  /** La última respuesta (puede ser de un cuerpo anterior mientras recalcula). */
  datos: T | null;
  /** La respuesta corresponde a lo que está escrito ahora: se puede mostrar y decidir con ella. */
  vigente: T | null;
  /** Esperando que se deje de tipear o la respuesta del backend. */
  calculando: boolean;
  /** No hubo respuesta para lo que está escrito: el diálogo confirma igual. */
  fallo: boolean;
  reintentar: () => void;
}

/**
 * `clave` identifica qué se previsualiza (la ruta y su suscripción); `cuerpo` es lo que se manda (null sin cuerpo). La
 * clave va fuera de `superadmin`: refrescar la ficha no la recalcula. Sin reintentos automáticos ni caché.
 */
export function useVistaPrevia<C, T>({
  clave,
  cuerpo,
  pedir,
  habilitada,
}: {
  clave: readonly unknown[];
  cuerpo: C;
  pedir: (cuerpo: C, signal: AbortSignal) => Promise<T>;
  habilitada: boolean;
}): VistaPrevia<T> {
  const texto = JSON.stringify(cuerpo ?? null);
  const quieto = useDebounced(texto, ESPERA_VISTA_PREVIA_MS);
  const q = useQuery({
    queryKey: ["vista-previa", ...clave, quieto],
    queryFn: ({ signal }) => pedir(JSON.parse(quieto) as C, signal),
    // Solo con el cuerpo ya quieto: si se habilita justo cuando cambia (por ejemplo, al elegir el plan), no se pide con
    // el cuerpo de antes.
    enabled: habilitada && quieto === texto,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pendiente = habilitada && (quieto !== texto || q.isFetching);
  const datos = habilitada ? (q.data ?? null) : null;
  return {
    datos,
    vigente: !pendiente && !q.isError && !q.isPlaceholderData ? datos : null,
    calculando: pendiente,
    fallo: habilitada && !pendiente && q.isError,
    reintentar: () => void q.refetch(),
  };
}

/** «Calculando…» mientras espera; si falló, que no hay vista previa (se confirma igual) y «Reintentar». */
export function EstadoVistaPrevia({ vista }: { vista: Pick<VistaPrevia<unknown>, "calculando" | "fallo" | "reintentar"> }) {
  if (vista.calculando) {
    return (
      <p role="status" className="text-[12px] text-pc-text-muted">
        Calculando…
      </p>
    );
  }
  if (!vista.fallo) return null;
  return (
    <div className="flex items-start gap-2">
      <Nota tono="warn">No hay vista previa: al confirmar, el backend calcula los montos y las fechas.</Nota>
      <button
        type="button"
        onClick={vista.reintentar}
        className="shrink-0 rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold"
      >
        Reintentar
      </button>
    </div>
  );
}
