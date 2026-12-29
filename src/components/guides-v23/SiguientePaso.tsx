import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Cambio } from "@/services/cambiosService";
import { type PasoCambio, siguientePaso } from "./cambios";
import type { PermisosCambio } from "./useAccionCambio";

export interface AbrirCaso { orderId: string; cambioId: string; paso?: PasoCambio }

/** El botón que hace avanzar un caso, igual en Solicitudes, en la bandeja y en Necesita atención. Nada si no le toca a esta persona. */
export function SiguientePaso({ c, permisos, onAbrir }: { c: Cambio; permisos: PermisosCambio; onAbrir: (a: AbrirCaso) => void }) {
  const s = siguientePaso(c);
  if (!s || !permisos[s.quien]) return null;
  const nombre = `${s.texto} ${c.codigo}`;
  return s.href
    ? <Button asChild size="sm"><Link href={s.href} aria-label={nombre}>{s.texto}</Link></Button>
    : <Button size="sm" aria-label={nombre} onClick={() => onAbrir({ orderId: c.orderId, cambioId: c.id, paso: s.paso })}>{s.texto}</Button>;
}
