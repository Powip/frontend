import { MapsLink } from "@/components/shared/MapsLink";
import { cn } from "@/lib/utils";
import type { DestinoSolicitud } from "@/services/solicitudesService";

/** Un destino completo, para compararlo antes de guardar: courier, agencia o dirección, zona, referencia y mapa. */
export function DestinoVista({ titulo, destino, courier, nuevo = false }: {
  titulo: string; destino?: DestinoSolicitud | null; courier?: string | null; nuevo?: boolean;
}) {
  const zona = destino && [destino.district, destino.province, destino.department].filter((v, i, t) => v && t.indexOf(v) === i).join(", ");
  return (
    <div
      role="group"
      aria-label={titulo}
      className={cn(
        "min-w-0 rounded-lg px-4 py-3 text-sm",
        nuevo ? "border border-emerald-300 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10" : "bg-muted/60",
      )}
    >
      <p className="text-xs text-muted-foreground">{[titulo, courier].filter(Boolean).join(" · ")}</p>
      {destino ? (
        <>
          <p className="break-words font-bold">{destino.agency || destino.address || "Sin dirección"}</p>
          <p>{[destino.agency ? "Recoge en agencia" : "A domicilio", zona].filter(Boolean).join(" · ")}</p>
          {!destino.agency && destino.reference && <p className="break-words text-muted-foreground">Referencia: {destino.reference}</p>}
          {!destino.agency && destino.googleMapsUrl && (
            <MapsLink url={destino.googleMapsUrl} fallback="" className="text-primary underline underline-offset-2">Ver en Google Maps</MapsLink>
          )}
        </>
      ) : (
        <p className="font-bold">Sin destino</p>
      )}
    </div>
  );
}
