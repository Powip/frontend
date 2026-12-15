"use client";

import { createContext, useContext, useEffect } from "react";

/**
 * FEAT-37 T6-2a — El título propio de una página en la barra superior. Las secciones ponen el suyo (`seccionDe`); una
 * página que tiene algo mejor que decir (el Perfil 360 dice el nombre del negocio) lo pone con `useTituloPagina`.
 */

export interface TituloPropio {
  titulo: string;
  subtitulo: string;
}

/** Lo provee `ArmazonSuperadmin`. Fuera del armazón no hace nada, así una página se puede probar sola. */
export const TituloPaginaContext = createContext<(t: TituloPropio | null) => void>(() => {});

/**
 * Pone el título y el subtítulo de la página en la barra y los saca al desmontar o cuando cambian. Con `titulo` en `null`
 * (el dato todavía no llegó) no pone nada y la barra sigue con el de la sección.
 */
export function useTituloPagina(titulo: string | null, subtitulo: string) {
  const poner = useContext(TituloPaginaContext);
  useEffect(() => {
    if (titulo === null) return;
    poner({ titulo, subtitulo });
    return () => poner(null);
  }, [poner, titulo, subtitulo]);
}
