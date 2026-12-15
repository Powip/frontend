"use client";

import { useLayoutEffect } from "react";

/**
 * FEAT-37 T6: la paleta y la fuente del superadmin se ponen en `document.body`, no en un div del armazón.
 * Los diálogos, cajones, tooltips y menús de Radix se dibujan en un portal que cuelga de `body`, fuera del
 * armazón: con la clase en `body` también heredan los colores del mockup. Al salir del superadmin
 * (desmontar el armazón) las clases se van y el resto de la app vuelve a su aspecto.
 * Es `useLayoutEffect` para que las clases estén puestas antes del primer pintado: con `useEffect` el armazón se
 * dibujaba un cuadro sin el tema.
 */
export function useTemaEnBody(claseFuente: string): void {
  useLayoutEffect(() => {
    const clases = ["sa-tema", ...claseFuente.split(/\s+/)].filter(Boolean);
    document.body.classList.add(...clases);
    return () => document.body.classList.remove(...clases);
  }, [claseFuente]);
}
