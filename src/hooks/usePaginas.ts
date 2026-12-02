import { useMemo, useState } from "react";

/**
 * Corta `filas` en páginas de `porPagina`. Vuelve a la primera cuando cambian las filas o su orden (un filtro, una
 * búsqueda, otra columna de orden); una recarga que trae las mismas filas no mueve la página. Sin `porPagina`
 * devuelve todo en una sola página.
 */
export function usePaginas<T>(filas: T[], porPagina: number | undefined, clave: (fila: T) => string) {
  const firma = useMemo(() => (porPagina ? filas.map(clave).join("\u0000") : ""), [filas, clave, porPagina]);
  const [estado, setEstado] = useState({ firma, pagina: 1 });
  const totalPaginas = porPagina ? Math.max(1, Math.ceil(filas.length / porPagina)) : 1;
  const pagina = estado.firma === firma ? Math.min(estado.pagina, totalPaginas) : 1;
  const visibles = porPagina ? filas.slice((pagina - 1) * porPagina, pagina * porPagina) : filas;
  const irA = (destino: number) => setEstado({ firma, pagina: Math.min(Math.max(1, destino), totalPaginas) });
  return { pagina, totalPaginas, visibles, irA };
}
