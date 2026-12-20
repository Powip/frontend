"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Undo2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  type ReturnToPreparedPreview,
  type ReturnToPreparedResult,
  type ReturnToPreparedSale,
} from "./returnToPrepared";

type Phase = "checking" | "review" | "running" | "done";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * «Devolver a Preparado» en lote. Primero muestra qué pedidos se pueden y cuáles no (con el motivo), avisa aparte
 * de los que ya están en Shalom, y solo intenta los que se pueden. Al final lista el resultado de CADA pedido
 * seleccionado: devuelto, o el motivo en lenguaje simple por el que no.
 *
 * Los Despachados con el stock ya salido se consultan antes a ms-ventas (`preview`). Si alguno sigue vivo en Shalom,
 * se muestra el aviso fuerte con su OSE y flete y hay que marcar «Entiendo» antes de confirmar; el aviso se repite en
 * el resultado de ese pedido.
 */
export function ReturnToPreparedDialog({
  sales,
  onClose,
  release,
  onReleased,
  preview,
}: {
  sales: ReturnToPreparedSale[];
  onClose: () => void;
  /** Libera los pedidos elegibles y devuelve el resultado de cada uno. */
  release: (eligible: ReturnToPreparedSale[]) => Promise<ReturnToPreparedResult[]>;
  /** Se liberó al menos un pedido: la pantalla recarga la lista. */
  onReleased: () => void;
  /** Pregunta a ms-ventas si cada Despachado (stock salido) puede volver, sin cambiar nada. */
  preview?: (sales: ReturnToPreparedSale[]) => Promise<Record<string, ReturnToPreparedPreview>>;
}) {
  // Foto de la selección al abrir: la lista de fondo se recarga al terminar y no debe cambiar lo que se muestra.
  const [initial] = useState(() => splitReturnToPrepared(sales));
  const [eligible, setEligible] = useState<ReturnToPreparedSale[]>(initial.eligible);
  const [blocked, setBlocked] = useState(initial.blocked);
  const [warnings, setWarnings] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>(initial.toCheck.length > 0 ? "checking" : "review");
  const [results, setResults] = useState<ReturnToPreparedResult[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const inShalom = blocked.filter(({ sale }) => sale.status !== "DESPACHADO" && isRegisteredInShalomSale(sale));
  const warned = eligible.filter((sale) => warnings[sale.id]);
  const undoCount = eligible.filter((sale) => sale.status === "DESPACHADO").length;

  useEffect(() => {
    const toCheck = initial.toCheck;
    if (toCheck.length === 0) return;
    let alive = true;
    const unchecked = (reason: string) => toCheck.map((sale) => ({ sale, reason }));
    (preview ? preview(toCheck) : Promise.resolve(null))
      .then((answers) => {
        if (!alive) return;
        if (!answers) {
          setBlocked((prev) => [...prev, ...unchecked("No se pudo revisar si este pedido puede volver a Preparado.")]);
          return;
        }
        const ok: ReturnToPreparedSale[] = [];
        const no: { sale: ReturnToPreparedSale; reason: string }[] = [];
        const notes: Record<string, string> = {};
        for (const sale of toCheck) {
          const answer = answers[sale.id];
          if (answer?.allowed) {
            ok.push(sale);
            if (answer.warning) notes[sale.id] = answer.warning;
          } else no.push({ sale, reason: answer?.reason || "No se pudo revisar si este pedido puede volver a Preparado." });
        }
        setEligible((prev) => [...prev, ...ok]);
        setBlocked((prev) => [...prev, ...no]);
        setWarnings(notes);
      })
      .catch(() => alive && setBlocked((prev) => [...prev, ...unchecked("No se pudo revisar si este pedido puede volver a Preparado.")]))
      .finally(() => alive && setPhase("review"));
    return () => {
      alive = false;
    };
  }, [initial, preview]);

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
                {undoCount > 0 || phase === "checking"
                  ? " Los Despachados que Shalom aún no movió también vuelven: su stock regresa a reservado en el almacén."
                  : ""}
              </DialogDescription>
            </DialogHeader>

            {phase === "checking" && (
              <div className="flex items-center gap-2 rounded-lg border p-3 text-xs text-muted-foreground" data-testid="return-to-prepared-checking">
                <Loader2 className="h-4 w-4 animate-spin" />
                Revisando los pedidos Despachados con Shalom e inventario…
              </div>
            )}

            {warned.length > 0 && (
              <div
                className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200"
                data-testid="return-to-prepared-undo-warning"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <b>
                    {warned.length === 1
                      ? "1 pedido sigue vivo en Shalom. Shalom no lo anula solo."
                      : `${warned.length} pedidos siguen vivos en Shalom. Shalom no los anula solo.`}
                  </b>
                </div>
                <ul className="ml-6 list-disc space-y-1">
                  {warned.map((sale) => (
                    <li key={sale.id} data-testid={`return-undo-warning-${sale.id}`}>
                      <span className="font-semibold">{sale.orderNumber}:</span> {warnings[sale.id]}
                    </li>
                  ))}
                </ul>
                <label className="ml-6 flex cursor-pointer items-center gap-2 font-semibold">
                  <Checkbox
                    checked={acknowledged}
                    onCheckedChange={(value) => setAcknowledged(value === true)}
                    aria-label="Entiendo: anularé esas órdenes a mano en Shalom Pro"
                    disabled={phase === "running"}
                  />
                  Entiendo: anularé esas órdenes a mano en Shalom Pro.
                </label>
              </div>
            )}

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
              {eligible.length > 0 && phase !== "checking" && (
                <Button
                  onClick={() => void run()}
                  disabled={phase === "running" || (warned.length > 0 && !acknowledged)}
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
                      <li key={r.id} className="rounded-md border px-2.5 py-1.5" data-testid={`return-ok-${r.id}`}>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
                          <span className="font-semibold">{r.orderNumber}</span>
                          <span className="text-xs text-muted-foreground">
                            {eligible.find((sale) => sale.id === r.id)?.status === "DESPACHADO"
                              ? "Salió de su guía; el stock volvió a reservado"
                              : "Salió de su guía"}
                          </span>
                        </div>
                        {warnings[r.id] && (
                          <p
                            className="ml-6 mt-1 flex items-start gap-1 text-xs font-semibold text-red-700 dark:text-red-300"
                            data-testid={`return-ok-warning-${r.id}`}
                          >
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            {warnings[r.id]}
                          </p>
                        )}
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
