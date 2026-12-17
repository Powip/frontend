import { useSyncExternalStore } from "react";

/**
 * El chat de Pau vive en AppContainer y no se desmonta al navegar. La pantalla de Pau le presta un
 * hueco (ranura) para que se dibuje dentro de la página, y le manda pedidos («Hacerlo con Pau»).
 */
/** respuesta = guion fijo que se muestra sin llamar al servidor (funciona sin IA). */
export type Pedido = { texto: string; respuesta?: string };

let hueco: HTMLElement | null = null;
let pedido: Pedido | null = null;
const oyentes = new Set<() => void>();

const avisar = () => {
  for (const oyente of oyentes) oyente();
};
const suscribir = (oyente: () => void) => {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
};
const enServidor = () => null;

export function ponerRanura(elemento: HTMLElement | null): void {
  if (hueco === elemento) return;
  hueco = elemento;
  avisar();
}

export function pedirAPau(texto: string, respuesta?: string): void {
  pedido = { texto, respuesta };
  avisar();
}

/** Lo entrega una sola vez. */
export function tomarPedido(): Pedido | null {
  const actual = pedido;
  pedido = null;
  return actual;
}

export const useRanura = () => useSyncExternalStore(suscribir, () => hueco, enServidor);
export const usePedido = () => useSyncExternalStore(suscribir, () => pedido, enServidor);
