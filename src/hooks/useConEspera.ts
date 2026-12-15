import { useEffect, useState } from "react";

/**
 * El valor de `valor` recién cuando dejó de cambiar `ms` milisegundos (la búsqueda que va al servidor: no un pedido por
 * tecla). Arranca con el valor de entrada, sin esperar: una búsqueda que llega en la URL se pide en el acto.
 */
export function useConEspera<T>(valor: T, ms: number): T {
  const [quieto, setQuieto] = useState(valor);
  useEffect(() => {
    if (Object.is(valor, quieto)) return;
    const temporizador = setTimeout(() => setQuieto(valor), ms);
    return () => clearTimeout(temporizador);
  }, [valor, quieto, ms]);
  return quieto;
}
