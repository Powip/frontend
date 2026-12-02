"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, FileText, Loader2, MinusCircle, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GreModeBanner } from "@/components/gre/GreModeBanner";
import {
  getOrderForGreApi,
  issueDespatchAdviceApi,
  listDespatchAdvicesApi,
  refreshDespatchAdviceStatusApi,
  resolveUbigeoApi,
} from "@/features/sunat/despatch-advice/api/despatch-advice.api";
import { greKeys, useGreSettings } from "@/features/sunat/despatch-advice/hooks/use-despatch-advices";
import type { DespatchIdentityDocumentType } from "@/features/sunat/despatch-advice/types/despatch-advice.types";
import {
  applyGreBulkCommon,
  describeExisting,
  emptyGreBulkCommon,
  GRE_BULK_CONCURRENCY,
  type GreBulkCommon,
  type GreBulkPlan,
  type GreBulkPrepared,
  type GreBulkResult,
  greBulkAdviceStops,
  greBulkBlockReason,
  greBulkCommonProblems,
  greBulkResultFromAdvice,
  greBulkResultFromError,
  greBulkShouldStop,
  planGreBulkOrder,
  runGreBulkQueue,
} from "@/features/sunat/despatch-advice/utils/gre-bulk";
import {
  emptyGreForm,
  GRE_DOCUMENT_TYPE_LABEL,
  GRE_MODE,
  GRE_MODE_LABEL,
  greFormFromOrder,
  greFormToRequest,
  type GreOrderInput,
  isLiveDespatchAdvice,
} from "@/features/sunat/despatch-advice/utils/gre-form";
import { todayInPeru } from "@/lib/peruDate";
import { cn } from "@/lib/utils";
import { getWarehouseDetails, type WarehouseDetails } from "@/services/warehouseOpsService";

// GRE masivas desde «Detalles de Guía»: una guía de remisión remitente (motivo
// 01 · venta) por pedido seleccionado, con el mismo POST /despatch-advices de
// la emisión individual. Antes de emitir muestra cuántas se emitirán y cuáles
// se omiten y por qué; pide confirmación; emite de a GRE_BULK_CONCURRENCY y
// deja el resultado en cada fila. Nunca emite un pedido que ya tiene una guía
// viva: lo comprueba al preparar y otra vez justo antes de pedir número, así
// que reintentar es seguro.

export interface GreBulkOrderRef {
  id: string;
  orderNumber: string;
  status: string;
  customerName?: string | null;
  district?: string | null;
}

interface OrderForGre extends GreOrderInput {
  id: string;
  inventoryId?: string | null;
  status?: string | null;
}

type Phase = "loading" | "review" | "confirm" | "running" | "done";
type RowState = { kind: "queued" } | { kind: "running" } | { kind: "result"; result: GreBulkResult };

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const PREPARE_CONCURRENCY = 3;
const STATUS_POLL_ROUNDS = 5;

const OUTCOME_CLASS: Record<GreBulkResult["outcome"] | "ready" | "skip", string> = {
  ready: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  issued: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  skip: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  skipped: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  error: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Lee cada pedido, sus guías, la ficha de su almacén y el ubigeo de llegada. */
async function prepareOrders(orders: GreBulkOrderRef[], today: string, signal: AbortSignal, onProgress: () => void): Promise<GreBulkPrepared[]> {
  const warehouses = new Map<string, Promise<WarehouseDetails | null>>();
  const warehouse = (inventoryId: string) => {
    let pending = warehouses.get(inventoryId);
    if (!pending) {
      pending = getWarehouseDetails(inventoryId, signal).catch(() => null);
      warehouses.set(inventoryId, pending);
    }
    return pending;
  };
  const prepared = new Map<string, GreBulkPrepared>();
  await runGreBulkQueue(
    orders,
    PREPARE_CONCURRENCY,
    async (ref) => {
      let entry: GreBulkPrepared = { orderId: ref.id, orderNumber: ref.orderNumber, status: ref.status, form: null, existing: [] };
      try {
        const [order, existing] = await Promise.all([
          getOrderForGreApi<OrderForGre>(ref.id, signal),
          listDespatchAdvicesApi({ externalReference: ref.orderNumber, pageSize: 10 }, signal),
        ]);
        const origin = order.inventoryId ? await warehouse(order.inventoryId) : null;
        const built = greFormFromOrder({ ...order, orderNumber: order.orderNumber || ref.orderNumber }, origin, today);
        const names = built.destinationNames;
        // Un distrito adivinado del texto de la dirección hay que confirmarlo a mano
        // (como en la emisión individual); en el lote no hay quién lo confirme.
        if (!names.fromText && (names.department || names.province || names.district)) {
          const resolution = await resolveUbigeoApi(names, signal).catch(() => null);
          if (resolution?.resolved && resolution.ubigeo) built.form.destination.ubigeo = resolution.ubigeo;
        }
        entry = { ...entry, status: ref.status || order.status || null, form: built.form, existing: existing.items };
      } catch {
        // La fila queda «No se pudo leer el pedido».
      }
      prepared.set(ref.id, entry);
      onProgress();
    },
    () => signal.aborted,
  );
  return orders.map((ref) => prepared.get(ref.id) ?? { orderId: ref.id, orderNumber: ref.orderNumber, status: ref.status, form: null, existing: [] });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Props {
  orders: GreBulkOrderRef[];
  guideNumber?: string | null;
  onClose: () => void;
  /** Espera entre consultas del estado en SUNAT (las pruebas usan 0). */
  pollMs?: number;
}

export default function GreBulkIssueDialog({ orders, guideNumber, onClose, pollMs = 4000 }: Props) {
  const queryClient = useQueryClient();
  const today = useMemo(() => todayInPeru(), []);
  const settingsQuery = useGreSettings();
  const settings = settingsQuery.data;

  const [phase, setPhase] = useState<Phase>("loading");
  const [loadedCount, setLoadedCount] = useState(0);
  const [prepared, setPrepared] = useState<GreBulkPrepared[]>([]);
  const [common, setCommon] = useState<GreBulkCommon>(() => emptyGreBulkCommon(today));
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [stopReason, setStopReason] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  /** Evita un segundo lote por doble clic: `disabled` llega tarde. */
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Los pedidos se leen una vez, al abrir.
  useEffect(() => {
    const controller = new AbortController();
    void prepareOrders(orders, today, controller.signal, () => setLoadedCount((count) => count + 1)).then((items) => {
      if (controller.signal.aborted) return;
      setPrepared(items);
      setPhase("review");
    });
    return () => controller.abort();
  }, [orders, today]);

  // RUC emisor por defecto: el predeterminado con credenciales, como en la emisión individual.
  useEffect(() => {
    if (!settings || common.sunatProfileId) return;
    const active = settings.profiles.filter((profile) => profile.isActive);
    const preferred =
      active.find((profile) => profile.isDefault && profile.configured) ??
      active.find((profile) => profile.configured) ??
      active.find((profile) => profile.isDefault) ??
      active[0];
    if (preferred) setCommon((value) => ({ ...value, sunatProfileId: preferred.sunatProfileId }));
  }, [settings, common.sunatProfileId]);

  const profile = settings?.profiles.find((item) => item.sunatProfileId === common.sunatProfileId) ?? null;
  const blockReason = settings ? greBulkBlockReason(settings, common.sunatProfileId) : null;
  const context = useMemo(() => ({ today, issuerRuc: profile?.ruc ?? null, blockReason }), [today, profile?.ruc, blockReason]);
  const commonProblems = useMemo(() => greBulkCommonProblems(common, context, emptyGreForm(today)), [common, context, today]);
  const plans = useMemo(() => {
    const map: Record<string, GreBulkPlan> = {};
    for (const item of prepared) map[item.orderId] = planGreBulkOrder(item, common, context, weights[item.orderId]);
    return map;
  }, [prepared, common, context, weights]);
  const ready = prepared.filter((item) => plans[item.orderId]?.kind === "ready");
  const skipped = prepared.length - ready.length;
  const visible = (path: string) => (showErrors ? commonProblems[path] : undefined);
  const commonOk = Object.keys(commonProblems).length === 0;

  const update = (patch: (value: GreBulkCommon) => GreBulkCommon) => setCommon((value) => patch(value));
  const setRow = useCallback((orderId: string, state: RowState) => {
    if (mountedRef.current) setRows((current) => ({ ...current, [orderId]: state }));
  }, []);

  /** Consulta el ticket de las guías enviadas hasta que SUNAT conteste (unas pocas veces). */
  const pollSent = useCallback(
    async (results: Map<string, GreBulkResult>) => {
      setPolling(true);
      for (let round = 0; round < STATUS_POLL_ROUNDS; round += 1) {
        const sent = [...results.entries()].filter(([, result]) => result.advice?.status === "SENT");
        if (sent.length === 0 || !mountedRef.current) break;
        await wait(pollMs);
        await runGreBulkQueue(sent, GRE_BULK_CONCURRENCY, async ([orderId, result]) => {
          try {
            const advice = await refreshDespatchAdviceStatusApi(result.advice?.id ?? "");
            const next = greBulkResultFromAdvice(advice);
            results.set(orderId, next);
            setRow(orderId, { kind: "result", result: next });
          } catch {
            // Se deja como enviada: el estado se consulta después desde Facturación.
          }
        });
      }
      if (mountedRef.current) setPolling(false);
      void queryClient.invalidateQueries({ queryKey: greKeys.all });
    },
    [pollMs, queryClient, setRow],
  );

  const run = async (targets: GreBulkPrepared[]) => {
    if (runningRef.current || targets.length === 0) return;
    runningRef.current = true;
    setPhase("running");
    setStopReason(null);
    setRows((current) => ({ ...current, ...Object.fromEntries(targets.map((item) => [item.orderId, { kind: "queued" } as RowState])) }));
    let stop: string | null = null;
    const results = new Map<string, GreBulkResult>();

    const leftover = await runGreBulkQueue(
      targets,
      GRE_BULK_CONCURRENCY,
      async (item) => {
        setRow(item.orderId, { kind: "running" });
        let result: GreBulkResult;
        try {
          // Otra vez justo antes de emitir: entre la revisión y ahora pudo emitirse en otra pestaña.
          const fresh = await listDespatchAdvicesApi({ externalReference: item.orderNumber, pageSize: 10 });
          if (fresh.items.some((advice) => isLiveDespatchAdvice(advice.status))) {
            result = { outcome: "skipped", label: "Omitida", detail: describeExisting(fresh.items), retryable: false };
          } else if (!item.form) {
            result = { outcome: "skipped", label: "Omitida", detail: "No se pudo leer el pedido.", retryable: false };
          } else {
            try {
              const advice = await issueDespatchAdviceApi(greFormToRequest(applyGreBulkCommon(item.form, common, weights[item.orderId])));
              result = greBulkResultFromAdvice(advice);
              if (greBulkAdviceStops(advice)) stop = result.detail ?? "La serie quedó frenada.";
            } catch (error) {
              result = greBulkResultFromError(error);
              if (greBulkShouldStop(error)) stop = result.detail ?? "No se puede seguir emitiendo.";
            }
          }
        } catch {
          result = {
            outcome: "error",
            label: "No se emitió",
            detail: "No se pudo comprobar si el pedido ya tiene guía: no se emitió para no duplicarla.",
            retryable: true,
          };
        }
        results.set(item.orderId, result);
        setRow(item.orderId, { kind: "result", result });
      },
      () => stop !== null,
    );

    for (const item of leftover) {
      setRow(item.orderId, { kind: "result", result: { outcome: "error", label: "No se emitió", detail: stop ?? undefined, retryable: true } });
    }
    if (mountedRef.current) {
      setStopReason(stop);
      setPhase("done");
    }
    runningRef.current = false;
    void queryClient.invalidateQueries({ queryKey: greKeys.all });
    void pollSent(results);
  };

  const askConfirm = () => {
    setShowErrors(true);
    if (!commonOk || blockReason || ready.length === 0) return;
    setPhase("confirm");
  };

  const retryable = prepared.filter((item) => {
    const row = rows[item.orderId];
    return row?.kind === "result" && row.result.retryable;
  });

  const counts = useMemo(() => {
    const value = { issued: 0, pending: 0, error: 0, skipped: 0 };
    for (const item of prepared) {
      const row = rows[item.orderId];
      if (row?.kind === "result") value[row.result.outcome] += 1;
      else if (plans[item.orderId]?.kind === "skip") value.skipped += 1;
    }
    return value;
  }, [prepared, rows, plans]);

  const busy = phase === "running";
  const editable = phase === "review";
  const done = Object.values(rows).filter((row) => row.kind === "result").length;
  const total = Object.keys(rows).length;

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="gre-bulk-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
            Guías de remisión masivas
          </DialogTitle>
          <DialogDescription>
            {guideNumber ? `Guía ${guideNumber} · ` : ""}
            {orders.length} {orders.length === 1 ? "pedido seleccionado" : "pedidos seleccionados"} · Motivo 01 · Venta. Una guía de remisión por pedido.
          </DialogDescription>
        </DialogHeader>

        {phase === "loading" ? (
          <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Revisando los pedidos… {loadedCount} de {orders.length}
          </p>
        ) : (
          <div className="space-y-4">
            <GreModeBanner settings={settings} sunatProfileId={common.sunatProfileId || undefined} />
            {settingsQuery.isError ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                No se pudo cargar la configuración de guías de remisión.
              </p>
            ) : null}

            {editable ? (
              <section className="space-y-3 rounded-xl border p-4" aria-label="Datos para todas las guías">
                <h3 className="text-sm font-semibold">Datos para todas las guías</h3>
                <Field id="gre-bulk-profile" label="RUC emisor" error={visible("sunatProfileId")}>
                  <select
                    id="gre-bulk-profile"
                    className={SELECT_CLASS}
                    value={common.sunatProfileId}
                    onChange={(event) => update((value) => ({ ...value, sunatProfileId: event.target.value }))}
                  >
                    <option value="">Elige el RUC</option>
                    {settings?.profiles
                      .filter((item) => item.isActive)
                      .map((item) => (
                        <option key={item.sunatProfileId} value={item.sunatProfileId}>
                          {item.razonSocial} · RUC {item.ruc}
                          {item.configured ? ` · serie ${item.series ?? "T001"}` : " · sin credenciales GRE"}
                        </option>
                      ))}
                  </select>
                </Field>

                <fieldset className="m-0 flex gap-2 border-0 p-0">
                  <legend className="sr-only">Modalidad de transporte</legend>
                  {([GRE_MODE.PUBLIC, GRE_MODE.PRIVATE] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={common.transportMode === mode}
                      onClick={() => update((value) => ({ ...value, transportMode: mode }))}
                      className={cn(
                        "flex-1 rounded-lg border px-3 py-2 text-center text-xs font-semibold",
                        common.transportMode === mode ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground",
                      )}
                    >
                      {mode} · {GRE_MODE_LABEL[mode]}
                    </button>
                  ))}
                </fieldset>

                {common.transportMode === GRE_MODE.PUBLIC ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field id="gre-bulk-carrier-ruc" label="RUC del transportista" error={visible("carrier.ruc")}>
                      <Input
                        id="gre-bulk-carrier-ruc"
                        inputMode="numeric"
                        maxLength={11}
                        placeholder="20xxxxxxxxx"
                        value={common.carrier.ruc}
                        onChange={(event) => update((value) => ({ ...value, carrier: { ...value.carrier, ruc: event.target.value } }))}
                      />
                    </Field>
                    <Field id="gre-bulk-carrier-name" label="Razón social del transportista" error={visible("carrier.name")}>
                      <Input
                        id="gre-bulk-carrier-name"
                        value={common.carrier.name}
                        onChange={(event) => update((value) => ({ ...value, carrier: { ...value.carrier, name: event.target.value } }))}
                      />
                    </Field>
                    <Field id="gre-bulk-carrier-mtc" label="Registro MTC (opcional)" error={visible("carrier.mtcRegistrationNumber")}>
                      <Input
                        id="gre-bulk-carrier-mtc"
                        value={common.carrier.mtcRegistrationNumber}
                        onChange={(event) => update((value) => ({ ...value, carrier: { ...value.carrier, mtcRegistrationNumber: event.target.value } }))}
                      />
                    </Field>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field id="gre-bulk-plate" label="Placa del vehículo" error={visible("vehicle.plate")}>
                      <Input id="gre-bulk-plate" placeholder="ABC123" value={common.vehicle.plate} onChange={(event) => update((value) => ({ ...value, vehicle: { plate: event.target.value } }))} />
                    </Field>
                    <Field id="gre-bulk-license" label="Licencia del conductor" error={visible("drivers.0.licenseNumber")}>
                      <Input
                        id="gre-bulk-license"
                        placeholder="Q12345678"
                        value={common.driver.licenseNumber}
                        onChange={(event) => update((value) => ({ ...value, driver: { ...value.driver, licenseNumber: event.target.value } }))}
                      />
                    </Field>
                    <Field id="gre-bulk-driver-type" label="Documento del conductor">
                      <select
                        id="gre-bulk-driver-type"
                        className={SELECT_CLASS}
                        value={common.driver.documentType}
                        onChange={(event) => update((value) => ({ ...value, driver: { ...value.driver, documentType: event.target.value as DespatchIdentityDocumentType } }))}
                      >
                        {(["1", "4", "7"] as const).map((type) => (
                          <option key={type} value={type}>
                            {GRE_DOCUMENT_TYPE_LABEL[type]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field id="gre-bulk-driver-number" label="Número de documento del conductor" error={visible("drivers.0.identityDocumentNumber")}>
                      <Input
                        id="gre-bulk-driver-number"
                        value={common.driver.documentNumber}
                        onChange={(event) => update((value) => ({ ...value, driver: { ...value.driver, documentNumber: event.target.value } }))}
                      />
                    </Field>
                    <Field id="gre-bulk-driver-first-name" label="Nombres del conductor" error={visible("drivers.0.firstName")}>
                      <Input
                        id="gre-bulk-driver-first-name"
                        value={common.driver.firstName}
                        onChange={(event) => update((value) => ({ ...value, driver: { ...value.driver, firstName: event.target.value } }))}
                      />
                    </Field>
                    <Field id="gre-bulk-driver-family-name" label="Apellidos del conductor" error={visible("drivers.0.familyName")}>
                      <Input
                        id="gre-bulk-driver-family-name"
                        value={common.driver.familyName}
                        onChange={(event) => update((value) => ({ ...value, driver: { ...value.driver, familyName: event.target.value } }))}
                      />
                    </Field>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    id="gre-bulk-start-date"
                    label={common.transportMode === GRE_MODE.PUBLIC ? "Fecha de entrega al transportista" : "Fecha de inicio del traslado"}
                    error={visible("transferStartDate")}
                  >
                    <Input
                      id="gre-bulk-start-date"
                      type="date"
                      min={today}
                      value={common.transferStartDate}
                      onChange={(event) => update((value) => ({ ...value, transferStartDate: event.target.value }))}
                    />
                  </Field>
                  <Field id="gre-bulk-weight" label="Peso bruto por pedido (kg)" error={visible("grossWeightKg")}>
                    <Input
                      id="gre-bulk-weight"
                      inputMode="decimal"
                      placeholder="0.000"
                      value={common.grossWeightKg}
                      onChange={(event) => update((value) => ({ ...value, grossWeightKg: event.target.value }))}
                    />
                  </Field>
                  <Field id="gre-bulk-packages" label="Bultos por pedido" error={visible("packageCount")}>
                    <Input
                      id="gre-bulk-packages"
                      inputMode="numeric"
                      value={common.packageCount}
                      onChange={(event) => update((value) => ({ ...value, packageCount: event.target.value }))}
                    />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">Si un pedido pesa distinto, escribe su peso en su fila.</p>
              </section>
            ) : null}

            {editable || phase === "confirm" ? (
              <p role="status" data-testid="gre-bulk-summary" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                Se {ready.length === 1 ? "emitirá" : "emitirán"} <strong>{ready.length}</strong> {ready.length === 1 ? "guía" : "guías"} de remisión.
                {skipped > 0 ? (
                  <>
                    {" "}
                    Se {skipped === 1 ? "omite" : "omiten"} <strong>{skipped}</strong>: el motivo está en cada fila.
                  </>
                ) : null}
              </p>
            ) : (
              <div className="space-y-2" role="status" data-testid="gre-bulk-progress">
                <p className="text-sm">
                  {busy ? `Emitiendo… ${done} de ${total}` : "Listo:"} {counts.issued} {counts.issued === 1 ? "emitida" : "emitidas"}
                  {counts.pending ? ` · ${counts.pending} pendiente${counts.pending === 1 ? "" : "s"} de envío` : ""}
                  {counts.error ? ` · ${counts.error} con error` : ""}
                  {counts.skipped ? ` · ${counts.skipped} ${counts.skipped === 1 ? "omitida" : "omitidas"}` : ""}.
                  {polling ? " Consultando la respuesta de SUNAT…" : ""}
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary transition-all" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
                </div>
                {stopReason ? (
                  <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    Se detuvo el lote: {stopReason}
                  </p>
                ) : null}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-medium">Pedido</th>
                    <th className="px-3 py-1.5 text-left font-medium">Peso (kg)</th>
                    <th className="px-3 py-1.5 text-left font-medium">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {prepared.map((item) => {
                    const ref = orders.find((order) => order.id === item.orderId);
                    const plan = plans[item.orderId];
                    const row = rows[item.orderId];
                    return (
                      <tr key={item.orderId} className="border-t align-top" data-testid={`gre-bulk-row-${item.orderNumber}`}>
                        <td className="px-3 py-2">
                          <p className="font-medium">{item.orderNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            {[ref?.customerName, ref?.district].filter(Boolean).join(" · ") || item.form?.recipient.name || "—"}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          {editable && item.form && plan?.kind !== "skip" ? (
                            <Input
                              aria-label={`Peso de ${item.orderNumber}`}
                              className="h-8 w-24"
                              inputMode="decimal"
                              placeholder={common.grossWeightKg || "0.000"}
                              value={weights[item.orderId] ?? ""}
                              onChange={(event) => setWeights((value) => ({ ...value, [item.orderId]: event.target.value }))}
                            />
                          ) : editable && weights[item.orderId] ? (
                            <Input
                              aria-label={`Peso de ${item.orderNumber}`}
                              className="h-8 w-24"
                              inputMode="decimal"
                              value={weights[item.orderId]}
                              onChange={(event) => setWeights((value) => ({ ...value, [item.orderId]: event.target.value }))}
                            />
                          ) : (
                            <span className="tabular-nums text-muted-foreground">{plan?.kind === "ready" || row ? weights[item.orderId] || common.grossWeightKg || "—" : "—"}</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <RowStatus plan={plan} row={row} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {showErrors && editable && !commonOk ? (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                Revisa los datos marcados antes de emitir: SUNAT rechazaría las guías y sus números quedarían usados.
              </p>
            ) : null}
            {blockReason && editable ? (
              <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                {blockReason}
              </p>
            ) : null}

            {phase === "confirm" ? (
              <div role="alertdialog" aria-label="Confirmar emisión" className="space-y-3 rounded-xl border border-primary/40 p-4">
                <p className="text-sm">
                  Vas a emitir <strong>{ready.length}</strong> {ready.length === 1 ? "guía" : "guías"} de remisión con {profile ? `${profile.razonSocial} · RUC ${profile.ruc}` : "el RUC elegido"}
                  {profile?.series ? `, serie ${profile.series}` : ""}. Cada guía toma un número de la serie y se envía apenas se emite: no se puede deshacer desde aquí.
                </p>
                <DialogFooter>
                  <Button type="button" variant="ghost" onClick={() => setPhase("review")}>
                    Volver
                  </Button>
                  <Button type="button" onClick={() => void run(ready)} data-testid="gre-bulk-confirm">
                    Sí, emitir {ready.length} {ready.length === 1 ? "guía" : "guías"}
                  </Button>
                </DialogFooter>
              </div>
            ) : null}

            {editable ? (
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={onClose}>
                  Cancelar
                </Button>
                <Button type="button" onClick={askConfirm} disabled={ready.length === 0 || Boolean(blockReason) || !settings} data-testid="gre-bulk-emit">
                  <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                  Emitir {ready.length} {ready.length === 1 ? "guía" : "guías"}
                </Button>
              </DialogFooter>
            ) : null}

            {phase === "running" || phase === "done" ? (
              <DialogFooter>
                {phase === "done" && retryable.length > 0 && !blockReason ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-primary bg-white text-primary hover:bg-primary/5 hover:text-primary"
                    onClick={() => void run(retryable)}
                    data-testid="gre-bulk-retry"
                  >
                    Reintentar las que fallaron ({retryable.length})
                  </Button>
                ) : null}
                <Button type="button" onClick={onClose} disabled={busy}>
                  {busy ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> Emitiendo…
                    </>
                  ) : (
                    "Cerrar"
                  )}
                </Button>
              </DialogFooter>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RowStatus({ plan, row }: { plan: GreBulkPlan | undefined; row: RowState | undefined }) {
  if (row?.kind === "queued")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" /> En cola
      </span>
    );
  if (row?.kind === "running")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-primary">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Emitiendo…
      </span>
    );
  if (row?.kind === "result") {
    const { result } = row;
    const Icon = result.outcome === "issued" ? CheckCircle2 : result.outcome === "skipped" ? MinusCircle : result.outcome === "pending" ? Clock : AlertTriangle;
    return (
      <div className="space-y-1">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", OUTCOME_CLASS[result.outcome])}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {result.label}
        </span>
        {result.detail ? <p className="text-xs text-muted-foreground">{result.detail}</p> : null}
      </div>
    );
  }
  if (!plan) return null;
  if (plan.kind === "ready")
    return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", OUTCOME_CLASS.ready)}>Se emitirá</span>;
  return (
    <div className="space-y-1">
      <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", OUTCOME_CLASS.skip)}>
        <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" /> Omitida
      </span>
      <p className="text-xs text-muted-foreground">{plan.reason}</p>
    </div>
  );
}

/**
 * Botón «GR masivos (n)» para la barra de selección de «Detalles de Guía». No
 * consulta nada hasta abrirse; la selección se congela al abrir el diálogo.
 */
export function GreBulkIssueButton({ orders, guideNumber }: { orders: GreBulkOrderRef[]; guideNumber?: string | null }) {
  const [snapshot, setSnapshot] = useState<GreBulkOrderRef[] | null>(null);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="border-primary bg-white text-primary hover:bg-primary/5 hover:text-primary"
        disabled={orders.length === 0}
        onClick={() => setSnapshot(orders)}
        data-testid="gre-bulk-open"
      >
        <FileText className="h-4 w-4 mr-2" aria-hidden="true" />
        GR masivos ({orders.length})
      </Button>
      {snapshot ? <GreBulkIssueDialog orders={snapshot} guideNumber={guideNumber} onClose={() => setSnapshot(null)} /> : null}
    </>
  );
}
