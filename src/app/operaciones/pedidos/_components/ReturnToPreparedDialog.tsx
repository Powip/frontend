"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Undo2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  isRegisteredInShalomSale,
  splitReturnToPrepared,
  type ReturnToPreparedResult,
  type ReturnToPreparedSale,
} from "./returnToPrepared";

type Phase = "review" | "running" | "done";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * «Devolver a Preparado» en lote. Primero muestra qué pedidos se pueden y cuáles no (con el motivo), avisa aparte
 * de los que ya están en Shalom, y solo intenta los que se pueden. Al final lista el resultado de CADA pedido
 * seleccionado: devuelto, o el motivo en lenguaje simple por el que no.
 */
export function ReturnToPreparedDialog({
  sales,
  onClose,
  release,
  onReleased,
}: {
  sales: ReturnToPreparedSale[];
  onClose: () => void;
  /** Libera los pedidos elegibles y devuelve el resultado de cada uno. */
  release: (eligible: ReturnToPreparedSale[]) => Promise<ReturnToPreparedResult[]>;
  /** Se liberó al menos un pedido: la pantalla recarga la lista. */
  onReleased: () => void;
}) {
  // Foto de la selección al abrir: la lista de fondo se recarga al terminar y no debe cambiar lo que se muestra.
  const [{ eligible, blocked }] = useState(() => splitReturnToPrepared(sales));
  const [phase, setPhase] = useState<Phase>("review");
  const [results, setResults] = useState<ReturnToPreparedResult[]>([]);
  const inShalom = blocked.filter(({ sale }) => isRegisteredInShalomSale(sale));

  const run = async () => {
    setPhase("running");
    let done: ReturnToPreparedResult[];
    try {
      done = await release(eligible);
    } catch {
      done = eligible.map((sale) => ({
        id: sale.id,
        orderNumber: sale.orderNumber,
        ok: false,
        reason: "No se pudo completar. Vuelve a intentar.",
      }));
    }
    setResults(done);
    setPhase("done");
    if (done.some((r) => r.ok)) onReleased();
  };

  const okResults = results.filter((r) => r.ok);
  const failed: { id: string; orderNumber: string; reason: string }[] = [
    ...results.filter((r) => !r.ok),
    ...blocked.map(({ sale, reason }) => ({ id: sale.id, orderNumber: sale.orderNumber, reason })),
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && phase !== "running" && onClose()}>
      <DialogContent className="sm:max-w-xl" data-testid="return-to-prepared-dialog">
        {phase !== "done" ? (
          <>
            <DialogHeader>
              <DialogTitle>Devolver a Preparado</DialogTitle>
              <DialogDescription>
                Los pedidos salen de su guía y vuelven a Preparados para asignarlos a una guía nueva. Si la guía
                anterior se queda sin pedidos, se cancela. El stock sigue reservado.
              </DialogDescription>
            </DialogHeader>

            {inShalom.length > 0 && (
              <div
                className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                data-testid="return-to-prepared-shalom-warning"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <b>
                    {inShalom.length === 1
                      ? "1 pedido ya está en Shalom y no se moverá."
                      : `${inShalom.length} pedidos ya están en Shalom y no se moverán.`}
                  </b>{" "}
                  El envío ya existe en Shalom: si volviera a Preparado y se le hiciera otra guía, habría dos envíos y
                  se cobraría dos veces.
                </div>
              </div>
            )}

            <div className="max-h-[50vh] space-y-3 overflow-y-auto pr-1 text-sm">
              {eligible.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Se pueden devolver ({eligible.length})
                  </h3>
                  <ul className="space-y-1">
                    {eligible.map((sale) => (
                      <li key={sale.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                        <span className="font-semibold">{sale.orderNumber}</span>
                        <span className="text-xs text-muted-foreground">
                          {sale.guideNumber ? `Guía ${sale.guideNumber}` : "Con guía"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {blocked.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    No se pueden devolver ({blocked.length})
                  </h3>
                  <ul className="space-y-1">
                    {blocked.map(({ sale, reason }) => (
                      <li
                        key={sale.id}
                        className="rounded-md border border-red-200 bg-red-50/60 px-2.5 py-1.5 dark:border-red-500/30 dark:bg-red-500/5"
                        data-testid={`return-blocked-${sale.id}`}
                      >
                        <div className="flex items-center gap-2">
                          <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                          <span className="font-semibold">{sale.orderNumber}</span>
                        </div>
                        <p className="ml-6 text-xs text-muted-foreground">{reason}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={phase === "running"}>
                Cancelar
              </Button>
              {eligible.length > 0 && (
                <Button
                  onClick={() => void run()}
                  disabled={phase === "running"}
                  className="gap-1"
                >
                  {phase === "running" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
                  {phase === "running"
                    ? "Devolviendo…"
                    : `Devolver ${plural(eligible.length, "pedido", "pedidos")} a Preparado`}
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {okResults.length === 0
                  ? "No se devolvió ningún pedido"
                  : failed.length === 0
                    ? "Todos los pedidos volvieron a Preparado"
                    : `${plural(okResults.length, "pedido volvió", "pedidos volvieron")} a Preparado`}
              </DialogTitle>
              <DialogDescription>
                {okResults.length > 0
                  ? "Búscalos en Preparados para asignarles una guía nueva."
                  : "Revisa el motivo de cada pedido."}
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1 text-sm" data-testid="return-to-prepared-results">
              {okResults.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Devueltos a Preparado ({okResults.length})
                  </h3>
                  <ul className="space-y-1">
                    {okResults.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5" data-testid={`return-ok-${r.id}`}>
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
                        <span className="font-semibold">{r.orderNumber}</span>
                        <span className="text-xs text-muted-foreground">Salió de su guía</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {failed.length > 0 && (
                <section>
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    No se pudieron ({failed.length})
                  </h3>
                  <ul className="space-y-1">
                    {failed.map((r) => (
                      <li
                        key={r.id}
                        className="rounded-md border border-red-200 bg-red-50/60 px-2.5 py-1.5 dark:border-red-500/30 dark:bg-red-500/5"
                        data-testid={`return-failed-${r.id}`}
                      >
                        <div className="flex items-center gap-2">
                          <XCircle className="h-4 w-4 shrink-0 text-red-600" />
                          <span className="font-semibold">{r.orderNumber}</span>
                        </div>
                        <p className="ml-6 text-xs text-muted-foreground">{r.reason}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <DialogFooter>
              <Button onClick={onClose}>
                Entendido
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
