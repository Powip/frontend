"use client";

import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ScanBarcode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OPERATIONS_PEDIDOS_QUERY_KEY } from "@/hooks/useOperationsPedidos";
import { playErrorBeep } from "@/lib/errorBeep";
import type { WriteResult } from "@/lib/offlineQueue";
import {
  apiErrorMessage,
  apiErrorStatus,
  canConfirmWithoutScan,
  DISPATCH_PENDING_MESSAGE,
  mergePickingView,
  pickedLine,
  pickingCompleteErrorMessage,
  pickingProgress,
} from "@/lib/orderStock";
import {
  completePicking,
  confirmPickingLine,
  getPicking,
  scanPicking,
  type PickingCompletion,
  type PickingLine,
  type PickingView,
} from "@/services/orderStockService";

// FEAT-24 H2-F — picking de un pedido antes del despacho. El lector USB escribe
// el código y manda Enter: cada escaneo suma una unidad a la línea que
// corresponde. Si el código no es del pedido suena un error. «Completar»
// despacha el pedido (desde En envío) o deja el picking listo para despachar.
//
// FEAT-24 H6-D — el modo almacén (/almacen) usa este mismo panel en el celular:
// le pasa `actions` (las escrituras van por la cola sin conexión y pueden
// quedar «guardadas» para enviar después), `loadView` (la última copia sin
// señal), el escáner con cámara (`renderScanner`), tarjetas en vez de tabla y
// sonido/vibración (`onFeedback`). Sin esas props se comporta como siempre.

/** Escrituras del picking. Sin `actions`, van directo al servidor. */
export interface PickingActions {
  scan(code: string): Promise<WriteResult<PickingView>>;
  confirmLine(line: PickingLine): Promise<WriteResult<PickingView>>;
  complete(): Promise<WriteResult<PickingCompletion>>;
}

export type PickingFeedbackKind = "ok" | "error" | "queued";

interface Props {
  orderId: string;
  orderNumber: string;
  /** El pedido pasó a Despachado. */
  onDispatched?: () => void;
  actions?: PickingActions;
  /** Cómo leer el picking (por defecto, del servidor). */
  loadView?: () => Promise<PickingView>;
  /** «cards»: una tarjeta por línea (celular). */
  layout?: "table" | "cards";
  /** Reemplaza el campo de escaneo. */
  renderScanner?: (scan: (code: string) => void) => ReactNode;
  /** Sonido y vibración; sin esto, solo el pitido de error. */
  onFeedback?: (kind: PickingFeedbackKind) => void;
}

type Feedback = { kind: "error" | "ok" | "queued"; text: string };
type Outcome = { kind: "error" | "pending" | "info"; text: string };

const lineName = (line: PickingLine) => line.productName || line.sku || "Producto";

const unitLabel = (line: PickingLine) => (line.trackingMode === "IMEI" ? "IMEI" : "serie");

/** IMEI/serie que acaba de tomar el escaneo (comparando con la vista anterior). */
function newPickedCode(previous: PickingView | undefined, line: PickingLine): string | null {
  const before = new Set(previous?.lines.find((candidate) => candidate.itemId === line.itemId)?.pickedCodes ?? []);
  return (line.pickedCodes ?? []).find((code) => !before.has(code)) ?? null;
}

/**
 * Series/IMEI: la línea se toma escaneando el IMEI o la serie de cada equipo (el SKU no cuenta). Se listan los
 * reservados para el pedido con su check, para que el operador saque justo esos.
 */
function TrackedUnits({ line }: { line: PickingLine }) {
  if (!line.trackingMode) return null;
  const picked = new Set(line.pickedCodes ?? []);
  const label = unitLabel(line);
  return (
    <div className="mt-1 space-y-1" data-testid={`picking-units-${line.itemId}`}>
      {line.unitsMissing ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Falta elegir {line.unitsMissing} {label === "IMEI" ? "IMEI" : "serie(s)"} en el pedido: no se puede tomar todavía.
        </p>
      ) : null}
      {line.unitCodes?.length ? (
        <>
          <p className="text-xs text-muted-foreground">Escanea el {label} de cada equipo:</p>
          <ul className="space-y-0.5" aria-label={`${label} reservados de ${lineName(line)}`}>
            {line.unitCodes.map((code) => (
              <li key={code} className="flex items-center gap-1.5 text-xs">
                {picked.has(code) ? (
                  <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-300" aria-label="tomado" />
                ) : (
                  <span className="inline-block h-3.5 w-3.5 rounded-sm border border-muted-foreground/40" aria-label="por tomar" />
                )}
                <span className={`font-mono ${picked.has(code) ? "text-teal-700 dark:text-teal-300" : ""}`}>{code}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export default function PickingPanel({
  orderId,
  orderNumber,
  onDispatched,
  actions,
  loadView,
  layout = "table",
  renderScanner,
  onFeedback,
}: Props) {
  const queryClient = useQueryClient();
  const queryKey = ["order-picking", orderId];
  const inputRef = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [code, setCode] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirmForbidden, setConfirmForbidden] = useState(false);

  const viewQuery = useQuery({
    queryKey,
    queryFn: loadView ?? (() => getPicking(orderId)),
    retry: false,
    staleTime: 0,
    // Con `loadView` (modo almacén) se consulta aunque no haya señal: devuelve la última copia.
    ...(loadView ? { networkMode: "always" as const } : {}),
  });

  const run: PickingActions = actions ?? {
    scan: async (code) => ({ status: "done", result: await scanPicking(orderId, code) }),
    confirmLine: async (line) => ({ status: "done", result: await confirmPickingLine(orderId, line.itemId) }),
    complete: async () => ({ status: "done", result: await completePicking(orderId) }),
  };

  const signal = (kind: PickingFeedbackKind) => {
    if (onFeedback) onFeedback(kind);
    else if (kind === "error") playErrorBeep();
  };

  const refresh = () => void queryClient.invalidateQueries({ queryKey });

  const store = (next: PickingView) => {
    const previous = queryClient.getQueryData<PickingView>(queryKey);
    const merged = mergePickingView(previous, next);
    queryClient.setQueryData(queryKey, merged);
    return { previous, merged };
  };

  const focusScanner = () => inputRef.current?.focus();

  const scan = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    queue.current = queue.current.then(async () => {
      try {
        const written = await run.scan(clean);
        setOutcome(null);
        if (written.status === "queued") {
          setFeedback({ kind: "queued", text: written.message });
          signal("queued");
          return;
        }
        if (!written.result) {
          // Se aplicó pero sin la vista (se verificó tras un envío sin respuesta): se vuelve a leer.
          refresh();
          setFeedback({ kind: "ok", text: `Código ${clean} registrado` });
          signal("ok");
          return;
        }
        const { previous, merged } = store(written.result);
        const line = pickedLine(previous, merged);
        const unit = line?.trackingMode ? newPickedCode(previous, line) : null;
        setFeedback({
          kind: "ok",
          text: line
            ? `+1: ${lineName(line)}${unit ? ` · ${unitLabel(line) === "IMEI" ? "IMEI" : "Serie"} ${unit}` : ""} (${line.picked} de ${line.quantity})`
            : `Código ${clean} registrado`,
        });
        signal("ok");
      } catch (error) {
        signal("error");
        setFeedback({ kind: "error", text: apiErrorMessage(error, `No se pudo registrar el código ${clean}.`) });
      }
    });
  };

  const confirm = useMutation({
    mutationFn: (line: PickingLine) => run.confirmLine(line),
    onSuccess: (written, line) => {
      setOutcome(null);
      if (written.status === "queued") {
        setFeedback({ kind: "queued", text: written.message });
        signal("queued");
      } else {
        if (written.result) store(written.result);
        else refresh();
        setFeedback({ kind: "ok", text: `${lineName(line)}: confirmado sin escanear` });
      }
      focusScanner();
    },
    onError: (error) => {
      if (apiErrorStatus(error) === 403) setConfirmForbidden(true);
      setFeedback({ kind: "error", text: apiErrorMessage(error, "No se pudo confirmar la línea.") });
      focusScanner();
    },
  });

  const complete = useMutation({
    mutationFn: () => run.complete(),
    onSuccess: (written) => {
      if (written.status === "queued") {
        setOutcome({ kind: "pending", text: written.message });
        return;
      }
      const result = written.result;
      if (!result) {
        // Aplicado sin vista (p. ej. el despacho quedó pendiente en el servidor): se vuelve a leer.
        refresh();
        void queryClient.invalidateQueries({ queryKey: [OPERATIONS_PEDIDOS_QUERY_KEY] });
        const text = written.message ?? "Picking completo.";
        setOutcome({ kind: text === DISPATCH_PENDING_MESSAGE ? "pending" : "info", text });
        return;
      }
      store(result);
      void queryClient.invalidateQueries({ queryKey: [OPERATIONS_PEDIDOS_QUERY_KEY] });
      if (result.dispatched) {
        setOutcome(null);
        toast.success(`Pedido ${orderNumber} despachado`);
        onDispatched?.();
      } else {
        setOutcome({ kind: "info", text: result.message ?? "Picking completo." });
      }
    },
    onError: (error) => {
      const pending = apiErrorStatus(error) === 503;
      setOutcome({ kind: pending ? "pending" : "error", text: pending ? DISPATCH_PENDING_MESSAGE : pickingCompleteErrorMessage(error) });
      // Un 409 puede venir de líneas que cambiaron: se vuelve a leer el pedido.
      if (!pending) void queryClient.invalidateQueries({ queryKey });
    },
  });

  if (viewQuery.isPending) return <p className="text-sm text-muted-foreground">Cargando el pedido…</p>;
  if (viewQuery.isError)
    return (
      <div role="alert" className="rounded-md border border-destructive p-4 text-sm">
        No se pudo abrir el picking de {orderNumber}. {apiErrorMessage(viewQuery.error, "Inténtalo de nuevo.")}
        <Button variant="outline" size="sm" className="ml-3" onClick={() => void viewQuery.refetch()}>
          Reintentar
        </Button>
      </div>
    );

  const view = viewQuery.data;
  const progress = pickingProgress(view);
  const allowManual = canConfirmWithoutScan(view, confirmForbidden);

  return (
    <div className="space-y-4" data-testid="picking-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-mono text-lg font-semibold">{view.orderNumber || orderNumber}</h2>
        <span className="text-sm text-muted-foreground">
          {progress.done} de {progress.total} unidades tomadas
        </span>
      </div>

      {renderScanner ? (
        renderScanner(scan)
      ) : (
        <form
          className="space-y-1"
          onSubmit={(event) => {
            event.preventDefault();
            scan(code);
            setCode("");
          }}
        >
          <Label htmlFor={`picking-scan-${orderId}`} className="flex items-center gap-2">
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            Escanear código
          </Label>
          <Input
            id={`picking-scan-${orderId}`}
            ref={inputRef}
            autoFocus
            autoComplete="off"
            value={code}
            placeholder="Escanea el SKU, el código de barras o el IMEI/serie"
            onChange={(event) => setCode(event.target.value)}
          />
        </form>
      )}

      {feedback ? (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={
            feedback.kind === "error"
              ? "text-sm font-medium text-destructive"
              : feedback.kind === "queued"
                ? "text-sm text-amber-800 dark:text-amber-200"
                : "text-sm text-teal-700 dark:text-teal-300"
          }
        >
          {feedback.text}
        </p>
      ) : null}

      {layout === "cards" ? (
        <ul className="space-y-2" aria-label="Líneas del pedido">
          {view.lines.map((line) => (
            <li key={line.itemId} className="rounded-md border p-3" data-testid={`picking-line-${line.itemId}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{lineName(line)}</p>
                  {line.sku ? <p className="text-xs text-muted-foreground">SKU {line.sku}</p> : null}
                  {!line.linked ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300">Sin vincular al catálogo: no se puede escanear.</p>
                  ) : null}
                  <TrackedUnits line={line} />
                </div>
                <div className="shrink-0 text-right text-sm">
                  <p className="tabular-nums font-semibold">
                    {line.picked} de {line.quantity}
                  </p>
                  {line.pending > 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300">Faltan {line.pending}</p>
                  ) : (
                    <p className="text-xs text-teal-700 dark:text-teal-300">Listo</p>
                  )}
                </div>
              </div>
              {line.manual > 0 ? <p className="mt-1 text-xs text-muted-foreground">{line.manual} sin escanear</p> : null}
              {allowManual && line.pending > 0 && !line.trackingMode ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 w-full"
                  disabled={confirm.isPending}
                  aria-label={`Confirmar sin escanear ${lineName(line)}`}
                  onClick={() => confirm.mutate(line)}
                >
                  Confirmar sin escanear
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-2">Producto</th>
                <th className="px-4 py-2">Tomadas</th>
                <th className="px-4 py-2">Estado</th>
                <th className="px-4 py-2" aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {view.lines.map((line) => (
                <tr key={line.itemId} className="border-t align-top" data-testid={`picking-line-${line.itemId}`}>
                  <td className="px-4 py-3">
                    <span>{lineName(line)}</span>
                    {line.sku ? <span className="block text-xs text-muted-foreground">SKU {line.sku}</span> : null}
                    {!line.linked ? (
                      <span className="block text-xs text-amber-700 dark:text-amber-300">Sin vincular al catálogo: no se puede escanear.</span>
                    ) : null}
                    <TrackedUnits line={line} />
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {line.picked} de {line.quantity}
                    {line.manual > 0 ? <span className="block text-xs text-muted-foreground">{line.manual} sin escanear</span> : null}
                  </td>
                  <td className="px-4 py-3">
                    {line.pending > 0 ? (
                      <span className="text-amber-700 dark:text-amber-300">Faltan {line.pending}</span>
                    ) : (
                      <span className="text-teal-700 dark:text-teal-300">Listo</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {allowManual && line.pending > 0 && !line.trackingMode ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={confirm.isPending}
                        aria-label={`Confirmar sin escanear ${lineName(line)}`}
                        onClick={() => confirm.mutate(line)}
                      >
                        Confirmar sin escanear
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view.pickingRequired === true || confirmForbidden ? (
        <p className="text-xs text-muted-foreground">La empresa exige escanear cada producto.</p>
      ) : null}

      {outcome ? (
        <p
          role={outcome.kind === "error" ? "alert" : "status"}
          className={
            outcome.kind === "error"
              ? "rounded-md border border-destructive p-3 text-sm text-destructive"
              : "rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          }
        >
          {outcome.text}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button
          className={layout === "cards" ? "h-11 w-full" : undefined}
          disabled={complete.isPending || view.lines.length === 0}
          onClick={() => complete.mutate()}
        >
          {complete.isPending ? "Completando…" : "Completar"}
        </Button>
      </div>
    </div>
  );
}
