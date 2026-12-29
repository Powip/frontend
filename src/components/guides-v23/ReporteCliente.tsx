import type { Cambio } from "@/services/cambiosService";
import { quePasoTexto } from "./cambios";

/** Lo que contó el cliente en su link, tal cual. */
export function ReporteCliente({ c }: { c: Pick<Cambio, "reporte"> }) {
  if (!c.reporte) return null;
  const { nombre, quePaso, comentario } = c.reporte;
  return (
    <div className="space-y-1 text-sm" data-testid="reporte-cliente">
      <p>El cliente reportó en su link: <b>{nombre}</b>, {quePasoTexto(quePaso).toLowerCase()}.</p>
      {comentario && <p className="whitespace-pre-wrap break-words text-muted-foreground">«{comentario}»</p>}
    </div>
  );
}
