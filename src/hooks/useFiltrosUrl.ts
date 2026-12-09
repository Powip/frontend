"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/** Lo que se espera después de la última tecla antes de tocar la URL. */
export const ESPERA_FILTRO_URL_MS = 300;

type Valores<K extends string> = Record<K, string>;

function leer<K extends string>(texto: string, claves: readonly K[]): Valores<K> {
  const buscados = new URLSearchParams(texto);
  return Object.fromEntries(claves.map((clave) => [clave, buscados.get(clave) ?? ""])) as Valores<K>;
}

interface Opciones<K extends string> {
  /** Claves que se escriben en la URL a los 300 ms de la última tecla (la búsqueda): el resto, en el acto. */
  conEspera?: readonly K[];
  esperaMs?: number;
  /** Ruta que se usa si Next no la entrega (solo pruebas). */
  ruta?: string;
}

/**
 * Filtros de una lista del superadmin que viven en la URL (`?filtro=…&q=…`) sin salir de la ruta.
 *
 * - Lo que se ve (`valores`) cambia en el acto, con el mismo clic o la misma tecla. La URL se actualiza con
 *   `router.replace`: de una vez para chips, selectores y casillas, y con una espera para la búsqueda (así no corre en
 *   cada tecla).
 * - Si la URL cambia por otro lado (atrás o adelante del navegador, o tocar la pestaña de la misma sección, que enlaza
 *   sin query), los valores la siguen. La URL que esta misma vista acaba de escribir no pisa lo que se siguió tecleando.
 * - Un enlace de otra pantalla (`?filtro=mora`) abre el filtro al montar.
 * - Al salir de la ruta se cancela la escritura pendiente: no vuelve a navegar a la lista.
 *
 * Para sumar un filtro, la clave va en `claves`, se lee en `valores.<clave>` y se cambia con `cambiar({ <clave>: valor })`
 * (`null` o `""` la quitan de la URL). Todo valor es un texto: la vista lo interpreta.
 */
export function useFiltrosUrl<K extends string>(claves: readonly K[], opciones: Opciones<K> = {}) {
  const { conEspera = [], esperaMs = ESPERA_FILTRO_URL_MS, ruta = "/" } = opciones;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? ruta;
  const query = params?.toString() ?? "";

  const [valores, setValores] = useState<Valores<K>>(() => leer(query, claves));
  // Lo último que la URL tuvo y lo último que esta vista escribió en ella, por clave.
  const visto = useRef<Valores<K>>(valores);
  const escrito = useRef<Valores<K>>(valores);
  // La URL completa que ya se mandó a `router.replace` y todavía no llegó: la siguiente escritura parte de ella.
  const enCamino = useRef<string | null>(null);
  const queryActual = useRef(query);
  const espera = useRef(new Map<K, ReturnType<typeof setTimeout>>());
  // Lo último que llegó por props: las listas de claves pueden pasarse en línea sin que nada se vuelva a armar.
  const config = useRef({ claves, conEspera, esperaMs });
  const destino = useRef({ router, pathname });

  useEffect(() => {
    queryActual.current = query;
    config.current = { claves, conEspera, esperaMs };
    destino.current = { router, pathname };
  });

  useEffect(() => {
    enCamino.current = null;
    const { claves: lista } = config.current;
    const actual = leer(query, lista);
    const externos: Partial<Valores<K>> = {};
    for (const clave of lista) {
      if (actual[clave] === visto.current[clave]) continue;
      visto.current = { ...visto.current, [clave]: actual[clave] };
      if (actual[clave] === escrito.current[clave]) continue;
      // Cambió por otro lado: la URL manda y cualquier escritura pendiente de esta clave ya no vale.
      externos[clave] = actual[clave];
      escrito.current = { ...escrito.current, [clave]: actual[clave] };
      const pendiente = espera.current.get(clave);
      if (pendiente) {
        clearTimeout(pendiente);
        espera.current.delete(clave);
      }
    }
    if (Object.keys(externos).length > 0) setValores((anterior) => ({ ...anterior, ...externos }));
  }, [query]);

  useEffect(() => {
    const pendientes = espera.current;
    return () => {
      for (const temporizador of pendientes.values()) clearTimeout(temporizador);
      pendientes.clear();
    };
  }, []);

  const escribir = useCallback((cambios: Partial<Valores<K>>) => {
    const base = enCamino.current ?? queryActual.current;
    const siguiente = new URLSearchParams(base);
    for (const [clave, valor] of Object.entries(cambios) as [K, string][]) {
      if (valor) siguiente.set(clave, valor);
      else siguiente.delete(clave);
      escrito.current = { ...escrito.current, [clave]: valor };
    }
    const nueva = siguiente.toString();
    if (nueva === base) return;
    enCamino.current = nueva;
    const { router: enrutador, pathname: ruta } = destino.current;
    enrutador.replace(nueva ? `${ruta}?${nueva}` : ruta, { scroll: false });
  }, []);

  const cambiar = useCallback(
    (cambios: Partial<Record<K, string | null>>) => {
      const normales: Partial<Valores<K>> = {};
      const ahora: Partial<Valores<K>> = {};
      for (const [clave, valor] of Object.entries(cambios) as [K, string | null | undefined][]) {
        const texto = valor ?? "";
        normales[clave] = texto;
        const pendiente = espera.current.get(clave);
        if (pendiente) {
          clearTimeout(pendiente);
          espera.current.delete(clave);
        }
        if (config.current.conEspera.includes(clave)) {
          espera.current.set(
            clave,
            setTimeout(() => {
              espera.current.delete(clave);
              escribir({ [clave]: texto } as Partial<Valores<K>>);
            }, config.current.esperaMs),
          );
        } else {
          ahora[clave] = texto;
        }
      }
      setValores((anterior) => ({ ...anterior, ...normales }));
      if (Object.keys(ahora).length > 0) escribir(ahora);
    },
    [escribir],
  );

  return { valores, cambiar };
}
