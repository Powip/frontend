"use client";

import { useRef, useState } from "react";
import { Archive, CheckCircle2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { apiErrorInfo } from "@/lib/catalog/catalogPayloads";
import { BULK_REMOVAL_CHUNK, bulkRemoval, type BulkRemovalAction, type BulkRemovalResult } from "@/services/productRemovalService";

const COPY = {
  delete: {
    title: "Eliminar",
    button: "Eliminar",
    done: "eliminado",
    icon: Trash2,
    text: "Se borran para siempre solo los que nunca se usaron. Los que tienen ventas, compras, stock u otros datos se quedan como están, y al terminar puedes archivarlos.",
    note: "Los que siguen publicados en Shopify no se borran allá: POWIP deja de traerlos, y solo vuelven si llega una venta suya.",
  },
  archive: {
    title: "Archivar",
    button: "Archivar",
    done: "archivado",
    icon: Archive,
    text: "Dejan de aparecer en Productos y al vender, y se conserva su historial. Puedes reactivarlos cuando quieras.",
    note: "Si alguno tiene stock, ese stock no cambia y lo verás en Inventario › Reportes › Alertas.",
  },
  restore: { title: "Reactivar", button: "Reactivar", done: "reactivado", icon: RotateCcw, text: "Vuelven a aparecer en Productos y al vender.", note: null },
} as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Qué impidió eliminar cada uno, resumido: «Pedidos o ventas» (12), «Tiene stock…» (3). */
export function reasonSummary(failed: BulkRemovalResult[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const result of failed) {
    const labels = result.reasons?.length ? result.reasons.map((reason) => reason.label) : [result.message ?? "No se pudo completar"];
    for (const label of new Set(labels)) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

/**
 * FEAT-46 T5 — archivar, reactivar o eliminar los productos elegidos. Va por tandas, con avance y «Detener»; al terminar
 * dice cuántos se hicieron y por qué los demás no, y ofrece archivar los que no se pudieron eliminar.
 */
export default function BulkRemovalDialog({
  action: initialAction,
  productIds,
  productName,
  onClose,
  onDone,
  run = bulkRemoval,
}: {
  action: BulkRemovalAction;
  productIds: string[];
  productName: Map<string, string>;
  onClose: () => void;
  /** Ids ya hechos (también si se detuvo a medias). */
  onDone: (ids: string[]) => void;
  run?: typeof bulkRemoval;
}) {
  // La selección cambia mientras se procesa (los hechos salen de ella): se trabaja sobre la inicial.
  const [ids, setIds] = useState(productIds);
  const [action, setAction] = useState(initialAction);
  const [phase, setPhase] = useState<"confirm" | "running" | "finished">("confirm");
  const [results, setResults] = useState<BulkRemovalResult[]>([]);
  const stopped = useRef(false);
  const copy = COPY[action];
  const Icon = copy.icon;
  const done = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  const withHistory = failed.filter((result) => result.reasons?.length);

  const start = async (nextAction = action, nextIds = ids) => {
    stopped.current = false;
    setAction(nextAction);
    setIds(nextIds);
    setResults([]);
    setPhase("running");
    const all: BulkRemovalResult[] = [];
    for (let i = 0; i < nextIds.length && !stopped.current; i += BULK_REMOVAL_CHUNK) {
      const chunk = nextIds.slice(i, i + BULK_REMOVAL_CHUNK);
      try {
        all.push(...(await run(chunk, nextAction)));
      } catch (error) {
        const { message } = apiErrorInfo(error, "No se pudo completar. Intenta de nuevo.");
        all.push(...chunk.map((id) => ({ id, ok: false, message })));
      }
      setResults([...all]);
    }
    setPhase("finished");
    onDone(all.filter((result) => result.ok).map((result) => result.id));
  };

  return (
    <Dialog open onOpenChange={(open) => (open || phase === "running" ? null : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {copy.title} {plural(ids.length, "producto")}
          </DialogTitle>
          <DialogDescription>
            {phase === "confirm" ? copy.text : phase === "running" ? "No cierres esta ventana hasta que termine." : "Listo. Este es el resultado."}
          </DialogDescription>
        </DialogHeader>

        {phase === "confirm" && copy.note ? <p className="rounded-lg border bg-muted/40 p-3 text-sm">{copy.note}</p> : null}

        {phase === "running" ? (
          <div role="status" className="space-y-2">
            <Progress value={(results.length / ids.length) * 100} aria-label="Avance" />
            <p className="text-sm text-muted-foreground">
              {results.length} de {ids.length} revisados
            </p>
          </div>
        ) : null}

        {phase === "finished" ? (
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              {plural(done.length, "producto")} {copy.done}
              {done.length === 1 ? "" : "s"}
              {results.length < ids.length ? ` · ${ids.length - results.length} sin revisar` : ""}
            </p>
            {failed.length ? (
              <div className="rounded-lg border p-3">
                <p className="font-medium">
                  {failed.length === 1 ? "1 no se cambió" : `${failed.length} no se cambiaron`}
                </p>
                <ul className="mt-2 space-y-1">
                  {reasonSummary(failed).map((reason) => (
                    <li key={reason.label} className="flex justify-between gap-3">
                      <span>{reason.label}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{plural(reason.count, "producto")}</span>
                    </li>
                  ))}
                </ul>
                <details className="mt-3">
                  <summary className="cursor-pointer text-muted-foreground">Ver cuáles</summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {failed.map((result) => (
                      <li key={result.id} className="truncate">{productName.get(result.id) ?? "Producto"}</li>
                    ))}
                  </ul>
                </details>
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          {phase === "running" ? (
            <Button variant="outline" onClick={() => { stopped.current = true; }}>
              Detener
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              {phase === "finished" ? "Cerrar" : "Cancelar"}
            </Button>
          )}
          {phase === "confirm" ? (
            <Button variant={action === "delete" ? "destructive" : "default"} onClick={() => void start()}>
              <Icon className="mr-2 h-4 w-4" />
              {copy.button} {plural(ids.length, "producto")}
            </Button>
          ) : null}
          {phase === "finished" && action === "delete" && withHistory.length ? (
            <Button onClick={() => void start("archive", withHistory.map((result) => result.id))}>
              <Archive className="mr-2 h-4 w-4" />
              Archivar {withHistory.length === 1 ? "ese producto" : `esos ${withHistory.length}`}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
