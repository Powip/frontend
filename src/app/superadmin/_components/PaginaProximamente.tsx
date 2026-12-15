"use client";

import type { ReactNode } from "react";
import { type ClaveSeccion, SECCIONES_SA } from "@/lib/superadmin/navegacion";
import { Proximamente } from "./ejemplo";

/**
 * FEAT-37 T6-1 — Página provisoria de una sección del menú que todavía no existe: la tarjeta «Próximamente» con el
 * nombre y la descripción que ya tiene en `SECCIONES_SA`. Lo que haga falta decir mientras tanto va en `children`
 * (debajo de la tarjeta). El título grande lo pone la barra superior del armazón.
 */
export function PaginaProximamente({ clave, children }: { clave: ClaveSeccion; children?: ReactNode }) {
  const seccion = SECCIONES_SA.find((s) => s.clave === clave);
  if (!seccion) return null;

  return (
    <div className="space-y-3.5">
      <Proximamente titulo={seccion.etiqueta} descripcion={seccion.subtitulo} />
      {children}
    </div>
  );
}
