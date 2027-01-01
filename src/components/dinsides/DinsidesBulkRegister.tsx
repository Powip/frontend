"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openPdf, todayLima } from "@/app/configuracion/integraciones/dinsides/_components/dinsidesUi";
import {
  FieldSelect,
  formatSoles,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  createDinsidesShipment,
  type DinsidesAccount,
  type DinsidesDistrict,
  type DinsidesPaymentMethod,
  type DinsidesService,
  type DinsidesShipmentData,
  type DinsidesShipmentRow,
  type DinsidesSize,
  dinsidesPrice,
  getDinsidesLabel,
  getDinsidesLabels,
  toDinsidesUiError,
  validateDinsidesShipment,
} from "@/services/dinsidesService";
import {
  BULK_PAYMENT_LABELS,
  type BulkField,
  type BulkResult,
  type BulkRow,
  type BulkShared,
  addressMissing,
  buildBulkInput,
  buildBulkRows,
  bulkIdempotencyKey,
  callWithRetry,
  commonErrorOf,
  editBulkRow,
  localProblems,
  resultFromError,
  runInBatches,
  summarize,
} from "./dinsidesBulk";
import {
  chargeDetail,
  chargeMismatch,
  chargeProblem,
  chargeTotals,
  collectedAmount,
  initialCharge,
  MAX_REASON,
  NO_RATE_MESSAGE,
  nothingToCollect,
  type ShippingPayer,
  shippingUnknown,
  withQuotedShipping,
} from "./dinsidesCharge";
import { isGenericLima, limaSuggestion, MAX_CONTENT } from "./dinsidesGuide";
import { downloadMergedLabels, type LabelFailure } from "./dinsidesLabels";
import {
  defaultPickup,
  firstShippingDay,
  isAgencyDistrict,
  pickupProblem,
  shiftLabel,
  shipmentNotices,
} from "./dinsidesRules";

interface Props {
  orders: OrderDetail[];
  account: DinsidesAccount;
  districts: DinsidesDistrict[];
  brand: string | null;
  /** Envíos de Dinsides que ya tienen las ventas de la guía. */
  shipments: Map<string, DinsidesShipmentRow> | undefined;
  /** Vuelve a leer los envíos de Dinsides (se usa justo antes de registrar, por si otra pestaña ya registró). */
  refetchShipments: () => Promise<Map<string, DinsidesShipmentRow> | undefined>;
  /** Algo cambió en Dinsides: refrescar la guía. */
  onChanged: () => void;
}

type Filter = "todos" | "error" | "listo" | "sinrevisar" | "registrado";
type Phase = "idle" | "revisando" | "registrando";

interface RunReport {
  registrados: number;
  yaEstaban: number;
  fallaron: { orderNumber: string; message: string }[];
  pendientes: number;
  pausado: boolean;
}

const REVIEW_POOL = { concurrency: 4, batchSize: 20, batchPauseMs: 300 };
// Registrar es más suave: de a 2, tandas de 10 y una pausa de 1 s (≈ 60 por minuto como máximo).
const CREATE_POOL = { concurrency: 2, batchSize: 10, batchPauseMs: 1000 };

/** Tras tantos rechazos seguidos por un dato común, se deja de preguntar por los demás pedidos: darían lo mismo. */
const COMMON_ERRORS_TO_STOP = 3;

/** Lo que Dinsides decidió sobre un envío aceptado: fecha, turno y avisos. */
const acceptedInfo = (shipment: DinsidesShipmentData) => ({
  notices: shipmentNotices(shipment),
  date: typeof shipment.fecha_envio === "string" ? shipment.fecha_envio.slice(0, 10) : null,
  shift: shiftLabel(shipment.turno),
});

const dayLabel = (day: string) => day.split("-").reverse().join("/");

const isLive = (row: DinsidesShipmentRow | undefined): row is DinsidesShipmentRow =>
  !!row && row.status !== "anulado";

/** Registro de todos los pedidos de una guía a la vez: revisar → registrar por tandas → resumen → etiquetas. */
export default function DinsidesBulkRegister({
  orders,
  account,
  districts,
  brand,
  shipments,
  refetchShipments,
  onChanged,
}: Props) {
  const brandInfo = account.brands.find((item) => item.alias === brand) ?? account.brands[0];
  const services = useMemo(
    () => account.services.filter((option) => option.value !== "agencia"),
    [account.services],
  );
  // Con la ventana abierta de un día para otro, «hoy» cambia.
  const [today, setToday] = useState(todayLima);
  useEffect(() => {
    const refresh = () => setToday(todayLima());
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const [shared, setShared] = useState<BulkShared>(() => ({
    servicio: (services.find((option) => option.value === "entrega")?.value ??
      services[0]?.value ??
      "entrega") as DinsidesService,
    tamano: (account.sizes.find((option) => option.value === "estandar")?.value ??
      account.sizes[0]?.value ??
      "estandar") as DinsidesSize,
    fechaEnvio: firstShippingDay(today),
    recojoDireccion: defaultPickup(brandInfo?.pickupAddresses ?? []),
    recojoTurno: "",
  }));
  const [rows, setRows] = useState<BulkRow[]>(() => buildBulkRows(orders, districts, services.map((option) => option.value)));
  const [results, setResults] = useState<Record<string, BulkResult | undefined>>({});
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [waitNote, setWaitNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [report, setReport] = useState<RunReport | null>(null);
  const [filter, setFilter] = useState<Filter>("todos");
  const [labelBusy, setLabelBusy] = useState<{ done: number; total: number } | null>(null);
  const [labelFailed, setLabelFailed] = useState<LabelFailure[]>([]);
  const [contentForAll, setContentForAll] = useState("");
  const [labelNote, setLabelNote] = useState<string | null>(null);

  const stopRef = useRef(false);
  /** Rechazos por un dato común en esta corrida. */
  const commonRef = useRef(0);
  const mountedRef = useRef(true);
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const shipmentsRef = useRef(shipments);
  shipmentsRef.current = shipments;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRef.current = true;
    };
  }, []);

  const patchResult = useCallback((orderId: string, result: BulkResult | undefined) => {
    if (!mountedRef.current) return;
    setResults((prev) => ({ ...prev, [orderId]: result }));
  }, []);
  const setBusy = useCallback((orderId: string, busy: boolean) => {
    if (!mountedRef.current) return;
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(orderId);
      else next.delete(orderId);
      return next;
    });
  }, []);

  /** Estado real de un pedido: envío ya vigente en Dinsides (aunque venga de otra sesión) o resultado de esta pantalla. */
  const resultOf = useCallback(
    (orderId: string): BulkResult | undefined => {
      const live = shipments?.get(orderId);
      const own = results[orderId];
      if (isLive(live))
        return {
          state: "registrado",
          trackingCode: live.trackingCode,
          already: own?.state === "registrado" ? own.already : true,
          ...(own?.state === "registrado"
            ? { notices: own.notices, date: own.date, shift: own.shift }
            : {}),
        };
      return own;
    },
    [shipments, results],
  );

  const effective = useMemo(() => {
    const map: Record<string, BulkResult | undefined> = {};
    for (const row of rows) map[row.orderId] = resultOf(row.orderId);
    return map;
  }, [rows, resultOf]);
  const summary = useMemo(() => summarize(rows, effective), [rows, effective]);
  const commonError = useMemo(() => commonErrorOf(Object.values(effective)), [effective]);

  const sharedProblems = useMemo(() => {
    const probe = localProblems(
      {
        orderId: "",
        orderNumber: "",
        ventaDistrito: "",
        nombre: "x",
        telefono: "900000000",
        distrito: districts.find((item) => item.hasCoverage)?.name ?? "",
        linea: "",
        contenido: "x",
        ...initialCharge(0),
        ventaLinea: "",
        ventaProvincia: "",
        autoAddress: false,
      },
      shared,
      districts,
      today,
    );
    return {
      fecha: probe.fecha,
      recojo:
        pickupProblem(brandInfo?.pickupAddresses ?? [], shared.recojoDireccion, shared.servicio) ??
        undefined,
    };
  }, [shared, districts, today, brandInfo]);
  const sharedMessage = sharedProblems.fecha ?? sharedProblems.recojo;
  const sharedOk = !sharedMessage;
  /** Marca en rojo el dato de arriba que falta o que Dinsides rechazó. */
  const sharedInvalid = (field: BulkField) =>
    !!sharedProblems[field as keyof typeof sharedProblems] || !!commonError?.fields[field];
  const sharedBorder = (field: BulkField) =>
    sharedInvalid(field) ? "border-red-400 dark:border-red-500" : "";
  const noteFailure = (result: BulkResult) => {
    if (result.common && ++commonRef.current >= COMMON_ERRORS_TO_STOP) stopRef.current = true;
  };
  const running = phase !== "idle";

  const changeShared = <K extends keyof BulkShared>(key: K, value: BulkShared[K]) => {
    setShared((prev) => ({ ...prev, [key]: value }));
    // Cambió algo que vale para todos: lo revisado antes ya no sirve.
    setResults((prev) => {
      const next: Record<string, BulkResult | undefined> = {};
      for (const [orderId, result] of Object.entries(prev))
        if (result?.state === "registrado") next[orderId] = result;
      return next;
    });
    setReport(null);
    setConfirming(false);
  };

  const editRow = useCallback(
    (orderId: string, patch: Partial<BulkRow>) => {
      setRows((prev) => prev.map((row) => (row.orderId === orderId ? editBulkRow(row, patch) : row)));
      // Lo corregido hay que revisarlo otra vez.
      patchResult(orderId, undefined);
      setConfirming(false);
    },
    [patchResult],
  );

  // La fecha que se quedó en ayer pasa sola a hoy.
  const changeSharedRef = useRef(changeShared);
  changeSharedRef.current = changeShared;
  useEffect(() => {
    if (!running && shared.fechaEnvio && shared.fechaEnvio < today)
      changeSharedRef.current("fechaEnvio", firstShippingDay(today));
  }, [running, shared.fechaEnvio, today]);

  const pendingPayer = (row: BulkRow) =>
    !row.pagaEnvio && resultOf(row.orderId)?.state !== "registrado";
  const setPayerForAll = (payer: ShippingPayer) => {
    for (const row of rows) if (pendingPayer(row)) editRow(row.orderId, { pagaEnvio: payer });
  };

  /** Mismo «qué lleva» en todos los pedidos que todavía no están en Dinsides. */
  const applyContentToAll = () => {
    const contenido = contentForAll.trim();
    if (!contenido) return;
    for (const row of rows)
      if (resultOf(row.orderId)?.state !== "registrado") editRow(row.orderId, { contenido });
  };

  const reviewOne = async (row: BulkRow) => {
    setBusy(row.orderId, true);
    try {
      const current = sharedRef.current;
      const problems = localProblems(row, current, districts, todayLima());
      if (Object.keys(problems).length) {
        patchResult(row.orderId, {
          state: "error",
          message: Object.values(problems).join(" "),
          fields: problems,
        });
        return;
      }
      const outcome = await callWithRetry(
        () => validateDinsidesShipment(buildBulkInput(row, current, brand)),
        {
          shouldStop: () => stopRef.current,
          onWait: (seconds) =>
            mountedRef.current &&
            setWaitNote(`Dinsides pidió esperar ${seconds} s. Seguimos solos…`),
        },
      );
      if (mountedRef.current) setWaitNote(null);
      if ("value" in outcome) {
        const price = dinsidesPrice(outcome.value.shipment);
        const quoted = withQuotedShipping(row, price);
        // La tarifa completa el envío que paga el cliente sin deshacer la revisión.
        if (quoted !== row && mountedRef.current)
          setRows((prev) =>
            prev.map((item) =>
              item.orderId === row.orderId ? withQuotedShipping(item, price) : item,
            ),
          );
        const problem = shippingUnknown(quoted) ? NO_RATE_MESSAGE : chargeProblem(quoted);
        if (problem) {
          patchResult(row.orderId, { state: "error", message: problem, fields: { monto: problem } });
          return;
        }
        patchResult(row.orderId, {
          state: "listo",
          price,
          ...acceptedInfo(outcome.value.shipment),
        });
      } else if (
        outcome.error.code === "already_registered" ||
        outcome.error.code === "order_has_tracking"
      ) {
        patchResult(row.orderId, {
          state: "registrado",
          already: true,
          trackingCode: outcome.error.existingTrackingCode ?? undefined,
        });
      } else {
        const failed = resultFromError(outcome.error, "error", row.distrito);
        noteFailure(failed);
        patchResult(row.orderId, failed);
      }
    } finally {
      setBusy(row.orderId, false);
    }
  };

  const reviewAll = async () => {
    if (running || !sharedOk) return;
    stopRef.current = false;
    commonRef.current = 0;
    setPhase("revisando");
    setReport(null);
    setConfirming(false);
    const todo = rowsRef.current.filter((row) => {
      const state = resultOf(row.orderId)?.state;
      return state !== "registrado" && state !== "listo";
    });
    let done = 0;
    setProgress({ done: 0, total: todo.length });
    try {
      await runInBatches(
        todo,
        async (row) => {
          await reviewOne(row);
          done++;
          if (mountedRef.current) setProgress({ done, total: todo.length });
        },
        { ...REVIEW_POOL, shouldStop: () => stopRef.current },
      );
    } finally {
      if (mountedRef.current) {
        setPhase("idle");
        setProgress(null);
        setWaitNote(null);
      }
    }
  };

  const registerOne = async (
    row: BulkRow,
    tally: { registrados: number; yaEstaban: number; fallaron: RunReport["fallaron"] },
  ) => {
    setBusy(row.orderId, true);
    try {
      const input = buildBulkInput(row, sharedRef.current, brand);
      const key = bulkIdempotencyKey(input);
      const outcome = await callWithRetry(() => createDinsidesShipment(input, key), {
        shouldStop: () => stopRef.current,
        onWait: (seconds) =>
          mountedRef.current &&
          setWaitNote(`Dinsides pidió esperar ${seconds} s. Seguimos solos, no cierres esta ventana…`),
      });
      if (mountedRef.current) setWaitNote(null);
      if ("value" in outcome) {
        const { shipment, replayed } = outcome.value;
        patchResult(row.orderId, {
          state: "registrado",
          trackingCode: shipment.codigo,
          already: replayed,
          ...acceptedInfo(shipment),
        });
        if (replayed) tally.yaEstaban++;
        else tally.registrados++;
        return;
      }
      const { error } = outcome;
      if (error.code === "already_registered" || error.code === "order_has_tracking") {
        patchResult(row.orderId, {
          state: "registrado",
          already: true,
          trackingCode: error.existingTrackingCode ?? undefined,
        });
        tally.yaEstaban++;
        return;
      }
      const failed = resultFromError(error, "fallo", row.distrito);
      noteFailure(failed);
      patchResult(row.orderId, failed);
      tally.fallaron.push({ orderNumber: row.orderNumber, message: failed.message ?? "Falló." });
    } finally {
      setBusy(row.orderId, false);
    }
  };

  const registerRows = async (targets: BulkRow[]) => {
    if (running || !targets.length) return;
    stopRef.current = false;
    commonRef.current = 0;
    setPhase("registrando");
    setReport(null);
    setConfirming(false);
    const tally: { registrados: number; yaEstaban: number; fallaron: RunReport["fallaron"] } = {
      registrados: 0,
      yaEstaban: 0,
      fallaron: [],
    };
    let done = 0;
    let attempted = 0;
    try {
      // Otra pestaña (o un intento anterior que se cortó) pudo registrar algunos: se leen de nuevo antes de crear.
      const fresh = (await refetchShipments()) ?? shipmentsRef.current;
      const todo = targets.filter((row) => !isLive(fresh?.get(row.orderId)));
      tally.yaEstaban += targets.length - todo.length;
      setProgress({ done: 0, total: todo.length });
      await runInBatches(
        todo,
        async (row) => {
          attempted++;
          await registerOne(row, tally);
          done++;
          if (mountedRef.current) setProgress({ done, total: todo.length });
        },
        { ...CREATE_POOL, shouldStop: () => stopRef.current },
      );
      if (mountedRef.current) {
        setReport({
          ...tally,
          pendientes: todo.length - attempted,
          pausado: stopRef.current && attempted < todo.length,
        });
        if (tally.fallaron.length) setFilter("error");
      }
    } catch (err) {
      if (mountedRef.current)
        setReport({
          ...tally,
          fallaron: [
            ...tally.fallaron,
            {
              orderNumber: "—",
              message: toDinsidesUiError(err, "No se pudo seguir registrando.").message,
            },
          ],
          pendientes: 0,
          pausado: false,
        });
    } finally {
      if (mountedRef.current) {
        setPhase("idle");
        setProgress(null);
        setWaitNote(null);
      }
      onChanged();
    }
  };

  const readyRows = rows.filter((row) => effective[row.orderId]?.state === "listo");
  // Dinsides puede mover la fecha (corte del turno, día no operativo): se confirma la real.
  const readyDates = [
    ...new Set(readyRows.map((row) => effective[row.orderId]?.date ?? shared.fechaEnvio)),
  ].sort();
  const totals = chargeTotals(readyRows, (row) => effective[row.orderId]?.price ?? null);
  const noPayerCount = rows.filter(pendingPayer).length;
  const failedRows = rows.filter((row) => effective[row.orderId]?.state === "fallo");
  const noAddressCount = rows.filter(
    (row) => effective[row.orderId]?.state !== "registrado" && addressMissing(row.linea),
  ).length;
  const autoAddressCount = rows.filter(
    (row) => effective[row.orderId]?.state !== "registrado" && row.autoAddress,
  ).length;

  const reviewOneRef = useRef(reviewOne);
  reviewOneRef.current = reviewOne;
  /** «No es el mismo»: vuelve a revisar el pedido aceptando el parecido; después se registra como los demás. */
  const allowDuplicate = useCallback(
    (orderId: string) => {
      const row = rowsRef.current.find((item) => item.orderId === orderId);
      if (!row) return;
      editRow(orderId, { permitirDuplicado: true });
      stopRef.current = false;
      void reviewOneRef.current({ ...row, permitirDuplicado: true });
    },
    [editRow],
  );

  const registeredCodes = rows
    .map((row) => effective[row.orderId])
    .filter((result) => result?.state === "registrado" && result.trackingCode)
    .map((result) => result?.trackingCode as string);

  const downloadAllLabels = async () => {
    if (labelBusy || !registeredCodes.length) return;
    setLabelFailed([]);
    setLabelNote(null);
    setLabelBusy({ done: 0, total: registeredCodes.length });
    try {
      const merged = await downloadMergedLabels(
        registeredCodes,
        (code) => getDinsidesLabel(code, "label", "a4_6"),
        (codes) => getDinsidesLabels(codes, "a4_6"),
        (done, total) => mountedRef.current && setLabelBusy({ done, total }),
      );
      if (!mountedRef.current) return;
      setLabelFailed(merged.failed);
      if (merged.blob) {
        openPdf(merged.blob, "etiquetas-dinsides.pdf");
        setLabelNote(
          `Listo: un solo PDF con ${merged.ok.length} ${merged.ok.length === 1 ? "etiqueta" : "etiquetas"}.`,
        );
      }
    } catch (err) {
      if (mountedRef.current)
        setLabelNote(toDinsidesUiError(err, "No se pudieron juntar las etiquetas.").message);
    } finally {
      if (mountedRef.current) setLabelBusy(null);
    }
  };

  const downloadOneLabel = useCallback(async (code: string) => {
    try {
      openPdf(await getDinsidesLabel(code, "label", "a4_6"), `dinsides-${code}.pdf`);
    } catch (err) {
      if (mountedRef.current)
        setLabelNote(
          `Etiqueta ${code}: ${toDinsidesUiError(err, "No se pudo obtener la etiqueta.").message}`,
        );
    }
  }, []);

  const visible = rows.filter((row) => {
    const state = effective[row.orderId]?.state;
    if (filter === "todos") return true;
    if (filter === "error") return state === "error" || state === "fallo";
    if (filter === "listo") return state === "listo";
    if (filter === "registrado") return state === "registrado";
    return !state;
  });

  const chip = (value: Filter, label: string, count: number) => (
    <button
      key={value}
      type="button"
      onClick={() => setFilter(value)}
      aria-pressed={filter === value}
      data-testid={`dins-bulk-filter-${value}`}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        filter === value
          ? "border-primary bg-primary/10 text-primary"
          : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700",
      )}
    >
      {label} ({count})
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="dins-bulk">
      {/* Datos para todos */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border p-3 lg:grid-cols-[9rem_1fr_8rem_8rem_12rem_8rem] dark:border-slate-700">
        <label className="text-xs font-medium" htmlFor="dins-bulk-date">
          Fecha de envío
          <Input
            id="dins-bulk-date"
            type="date"
            min={today}
            value={shared.fechaEnvio}
            disabled={running}
            className="mt-1 h-8"
            aria-invalid={sharedInvalid("fecha")}
            onChange={(e) => changeShared("fechaEnvio", e.target.value)}
          />
        </label>
        <div className="text-xs font-medium">
          <label htmlFor="dins-bulk-content">Poner lo mismo en «Qué lleva»</label>
          <div className="mt-1 flex gap-1">
            <Input
              id="dins-bulk-content"
              value={contentForAll}
              maxLength={MAX_CONTENT}
              placeholder="Opcional: ya van los productos"
              disabled={running}
              className="h-8 min-w-0"
              onChange={(e) => setContentForAll(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              className="h-8 shrink-0"
              disabled={running || !contentForAll.trim()}
              onClick={applyContentToAll}
              data-testid="dins-bulk-content-all"
            >
              Poner en todos
            </Button>
          </div>
        </div>
        <label className="text-xs font-medium" htmlFor="dins-bulk-service">
          Servicio
          <FieldSelect
            id="dins-bulk-service"
            value={shared.servicio}
            disabled={running}
            aria-invalid={sharedInvalid("servicio")}
            className={cn("mt-1 h-8 py-0", sharedBorder("servicio"))}
            onChange={(e) => changeShared("servicio", e.target.value as DinsidesService)}
          >
            {services.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </label>
        <label className="text-xs font-medium" htmlFor="dins-bulk-size">
          Tamaño
          <FieldSelect
            id="dins-bulk-size"
            value={shared.tamano}
            disabled={running}
            aria-invalid={sharedInvalid("tamano")}
            className={cn("mt-1 h-8 py-0", sharedBorder("tamano"))}
            onChange={(e) => changeShared("tamano", e.target.value as DinsidesSize)}
          >
            {account.sizes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </label>
        {brandInfo && brandInfo.pickupAddresses.length > 0 ? (
          <label className="text-xs font-medium" htmlFor="dins-bulk-pickup">
            Dónde recoge Dinsides
            <FieldSelect
              id="dins-bulk-pickup"
              value={shared.recojoDireccion}
              disabled={running}
              aria-invalid={sharedInvalid("recojo")}
              className={cn("mt-1 h-8 py-0", sharedBorder("recojo"))}
              onChange={(e) => changeShared("recojoDireccion", e.target.value)}
            >
              <option value="">La predeterminada</option>
              {brandInfo.pickupAddresses.map((address) => (
                <option key={address.alias} value={address.alias} disabled={!address.hasCoverage}>
                  {address.name}
                  {address.hasCoverage ? "" : " (sin cobertura)"}
                </option>
              ))}
            </FieldSelect>
          </label>
        ) : (
          <span />
        )}
        {brandInfo && brandInfo.shifts.length > 0 ? (
          <label className="text-xs font-medium" htmlFor="dins-bulk-shift">
            Turno de recojo
            <FieldSelect
              id="dins-bulk-shift"
              value={shared.recojoTurno}
              disabled={running}
              aria-invalid={sharedInvalid("turno")}
              className={cn("mt-1 h-8 py-0", sharedBorder("turno"))}
              onChange={(e) =>
                changeShared("recojoTurno", e.target.value as BulkShared["recojoTurno"])
              }
            >
              <option value="">El de Dinsides</option>
              {brandInfo.shifts.map((shift) => (
                <option key={shift.value} value={shift.value}>
                  {shift.label}
                </option>
              ))}
            </FieldSelect>
          </label>
        ) : (
          <span />
        )}
        {sharedMessage && (
          <p className="col-span-full text-xs text-red-600 dark:text-red-400" role="alert">
            {sharedMessage}
          </p>
        )}
      </div>

      {commonError && !running && (
        <div
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          role="alert"
          data-testid="dins-bulk-common-error"
        >
          <p className="font-semibold">Dinsides no acepta estos envíos por algo que vale para todos:</p>
          <p>{commonError.message}</p>
          <p className="mt-1 text-xs">
            {Object.keys(commonError.fields).length > 0
              ? "Corrige arriba el dato marcado en rojo y toca «Revisar todos» otra vez."
              : "No es un error de los pedidos. Cuando esté resuelto, toca «Revisar todos» otra vez."}
          </p>
        </div>
      )}

      {noAddressCount > 0 && (
        <p
          className="rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900 dark:border-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-200"
          data-testid="dins-bulk-no-address"
        >
          {noAddressCount === 1
            ? "1 pedido no tiene dirección completa."
            : `${noAddressCount} pedidos no tienen dirección completa.`}{" "}
          Dinsides no registra un envío sin dirección: escribe calle, número y una referencia (mínimo 10
          letras o números) en la columna «Dirección».
        </p>
      )}

      {autoAddressCount > 0 && (
        <p
          className="rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900 dark:border-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-200"
          data-testid="dins-bulk-auto-address"
        >
          {autoAddressCount === 1
            ? "1 pedido no tenía dirección en la venta:"
            : `${autoAddressCount} pedidos no tenían dirección en la venta:`}{" "}
          se completó con el distrito y Dinsides coordina la ubicación con el cliente. Si la tienes, escríbela en
          la columna «Dirección».
        </p>
      )}

      {noPayerCount > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs text-yellow-900 dark:border-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-200"
          data-testid="dins-bulk-payer-missing"
        >
          <span>
            {noPayerCount === 1
              ? "Falta elegir quién paga el envío en 1 pedido."
              : `Falta elegir quién paga el envío en ${noPayerCount} pedidos.`}{" "}
            Poner en {noPayerCount === 1 ? "ese" : "todos esos"}:
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={running}
            onClick={() => setPayerForAll("comprador")}
            data-testid="dins-bulk-payer-comprador"
          >
            Paga el cliente
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={running}
            onClick={() => setPayerForAll("tienda")}
            data-testid="dins-bulk-payer-tienda"
          >
            Paga el negocio
          </Button>
        </div>
      )}

      {/* Botones y avance */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={reviewAll}
          disabled={running || !sharedOk || summary.total === summary.registrados}
          data-testid="dins-bulk-review"
        >
          {phase === "revisando" ? "Revisando…" : "Revisar todos"}
        </Button>
        <Button
          size="sm"
          onClick={() => setConfirming(true)}
          disabled={running || !sharedOk || readyRows.length === 0}
          data-testid="dins-bulk-register"
        >
          Registrar todos{readyRows.length ? ` (${readyRows.length})` : ""}
        </Button>
        {running && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              stopRef.current = true;
            }}
            data-testid="dins-bulk-stop"
          >
            Pausar
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {registeredCodes.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={downloadAllLabels}
              disabled={!!labelBusy}
              data-testid="dins-bulk-labels"
            >
              {labelBusy
                ? `Juntando etiquetas ${labelBusy.done} de ${labelBusy.total}…`
                : `Descargar todas las etiquetas (${registeredCodes.length})`}
            </Button>
          )}
        </div>
      </div>

      {confirming && !running && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900 dark:border-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-200"
          data-testid="dins-bulk-confirm"
        >
          <span>
            Vas a registrar <b>{readyRows.length}</b> {readyRows.length === 1 ? "envío" : "envíos"}{" "}
            en Dinsides para el <b>{readyDates.map(dayLabel).join(" y el ")}</b>.
            {summary.sinRevisar + summary.conError > 0 &&
              ` Los otros ${summary.sinRevisar + summary.conError} no se registran: corrígelos y vuelve a revisarlos.`}
          </span>
          <div className="w-full space-y-1 text-xs" data-testid="dins-bulk-confirm-amounts">
            {totals.collect.length > 0 ? (
              <>
                <p>
                  Dinsides les cobra a <b>{totals.collect.length}</b>{" "}
                  {totals.collect.length === 1 ? "cliente" : "clientes"}:{" "}
                  <b>{formatSoles(totals.collectTotal)}</b>
                </p>
                <ul className="max-h-32 list-disc overflow-auto pl-5">
                  {totals.collect.map((row) => (
                    <li key={row.orderId}>
                      {row.orderNumber} · {row.nombre.trim()}: <b>{formatSoles(collectedAmount(row))}</b> (
                      {chargeDetail(row)})
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Dinsides no le cobra a ningún cliente.</p>
            )}
            {totals.shopPays.length > 0 && (
              <p>
                Tu negocio paga <b>{totals.shopPays.length}</b>{" "}
                {totals.shopPays.length === 1 ? "envío" : "envíos"}:{" "}
                <b>{formatSoles(totals.shopPaysTotal)}</b>
                {totals.shopPaysUnpriced ? " (falta el precio de alguno)" : ""} ·{" "}
                {totals.shopPays.map((row) => row.orderNumber).join(", ")}
              </p>
            )}
            {totals.withReason.length > 0 && (
              <p>
                Con un cobro distinto al que falta pagar:{" "}
                {totals.withReason.map((row) => `${row.orderNumber} («${row.motivo.trim()}»)`).join(", ")}
              </p>
            )}
          </div>
          <Button size="sm" onClick={() => registerRows(readyRows)} data-testid="dins-bulk-confirm-yes">
            Sí, registrar {readyRows.length}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Cancelar
          </Button>
        </div>
      )}

      {progress && (
        <div className="space-y-1" data-testid="dins-bulk-progress">
          <div className="flex justify-between text-xs">
            <span className="font-medium">
              {phase === "registrando" ? "Registrando" : "Revisando"} {progress.done} de{" "}
              {progress.total}
            </span>
            {waitNote && <span className="text-yellow-700 dark:text-yellow-300">{waitNote}</span>}
          </div>
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} />
        </div>
      )}

      {report && !running && (
        <div
          className={cn(
            "rounded-lg border px-3 py-2 text-sm",
            report.fallaron.length
              ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40"
              : "border-green-200 bg-green-50 dark:border-emerald-800 dark:bg-emerald-950/40",
          )}
          data-testid="dins-bulk-summary"
        >
          <p className="font-semibold">
            {report.pausado ? "Pausado. " : ""}
            Registrados: {report.registrados}
            {report.yaEstaban > 0 && ` · Ya estaban registrados: ${report.yaEstaban}`}
            {` · Con error: ${report.fallaron.length}`}
            {report.pendientes > 0 && ` · Sin intentar: ${report.pendientes}`}
          </p>
          {report.fallaron.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-red-700 dark:text-red-300">
              {report.fallaron.slice(0, 8).map((item) => (
                <li key={`${item.orderNumber}-${item.message}`}>
                  <b>{item.orderNumber}</b>: {item.message}
                </li>
              ))}
              {report.fallaron.length > 8 && <li>… y {report.fallaron.length - 8} más (míralos en la tabla)</li>}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {failedRows.length > 0 && (
              <Button
                size="sm"
                onClick={() => registerRows(failedRows)}
                data-testid="dins-bulk-retry"
              >
                Reintentar los que fallaron ({failedRows.length})
              </Button>
            )}
            {report.pausado && readyRows.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
                Seguir registrando ({readyRows.length})
              </Button>
            )}
          </div>
        </div>
      )}

      {(labelNote || labelFailed.length > 0) && (
        <div className="rounded-lg bg-primary/5 px-3 py-2 text-xs dark:bg-primary/15" data-testid="dins-bulk-label-note">
          {labelNote && <p>{labelNote}</p>}
          {labelFailed.length > 0 && (
            <p className="text-red-700 dark:text-red-300">
              No se pudo bajar la etiqueta de:{" "}
              {labelFailed.map((item) => `${item.trackingCode} (${item.message})`).join("; ")}. Usa el
              botón «Etiqueta» de cada fila.
            </p>
          )}
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        {chip("todos", "Todos", summary.total)}
        {chip("sinrevisar", "Sin revisar", summary.sinRevisar)}
        {chip("listo", "Listos", summary.listos)}
        {chip("error", "Con error", summary.conError)}
        {chip("registrado", "Registrados", summary.registrados)}
      </div>

      {/* Tabla */}
      <div className="min-h-[180px] flex-1 overflow-auto rounded-lg border dark:border-slate-700">
        <table className="w-full min-w-[1530px] table-fixed text-sm" data-testid="dins-bulk-table">
          <thead className="sticky top-0 z-10 bg-gray-50 text-left text-xs text-gray-500 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className="w-[88px] px-2 py-2 font-medium">Pedido</th>
              <th className="px-2 py-2 font-medium">Cliente</th>
              <th className="w-[112px] px-2 py-2 font-medium">Celular</th>
              <th className="w-[170px] px-2 py-2 font-medium">Distrito</th>
              <th className="w-[240px] px-2 py-2 font-medium">Dirección</th>
              <th className="w-[240px] px-2 py-2 font-medium">Qué lleva</th>
              <th className="w-[150px] px-2 py-2 font-medium">¿Quién paga el envío?</th>
              <th
                className="w-[210px] px-2 py-2 font-medium"
                title="Lo que Dinsides le cobra al cliente al entregar: lo que falta pagar del pedido y, si lo paga el cliente, el envío."
              >
                Cobro contra entrega
              </th>
              <th className="w-[170px] px-2 py-2 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <BulkTableRow
                key={row.orderId}
                row={row}
                result={effective[row.orderId]}
                busy={busyIds.has(row.orderId)}
                locked={running}
                districts={districts}
                paymentMethods={account.paymentMethods}
                onEdit={editRow}
                onLabel={downloadOneLabel}
                onAllowDuplicate={allowDuplicate}
              />
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-sm text-muted-foreground">
                  No hay pedidos en esta lista.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface RowProps {
  row: BulkRow;
  result: BulkResult | undefined;
  busy: boolean;
  locked: boolean;
  districts: DinsidesDistrict[];
  paymentMethods: DinsidesAccount["paymentMethods"];
  onEdit: (orderId: string, patch: Partial<BulkRow>) => void;
  onLabel: (trackingCode: string) => void;
  onAllowDuplicate: (orderId: string) => void;
}

const BulkTableRow = memo(function BulkTableRow({
  row,
  result,
  busy,
  locked,
  districts,
  paymentMethods,
  onEdit,
  onLabel,
  onAllowDuplicate,
}: RowProps) {
  const registered = result?.state === "registrado";
  const failed = result?.state === "error" || result?.state === "fallo";
  const fieldError = (field: BulkField) => (failed ? result?.fields?.[field] : undefined);
  const accepted = registered || result?.state === "listo";
  const disabled = registered || locked;
  const charges = row.metodoCobro !== "no_cobrar";
  const paid = nothingToCollect(row);
  // «Ya pagado» solo existe si no hay nada por cobrar; si lo hay, no cobrar pide el motivo.
  const payments = paid
    ? ["no_cobrar"]
    : [...paymentMethods.map((p) => p.value).filter((v) => v !== "no_cobrar"), "no_cobrar"];
  const needsReason = chargeMismatch(row);
  const lima = !row.distrito && isGenericLima(row.ventaDistrito) ? limaSuggestion(districts) : "";

  const invalid = (field: BulkField) => (fieldError(field) ? "border-red-400 dark:border-red-500" : "");

  return (
    <>
      <tr
        className={cn(
          "border-t align-top dark:border-slate-700",
          failed && "bg-red-50/60 dark:bg-red-950/20",
          registered && "bg-green-50/50 dark:bg-emerald-950/10",
        )}
        data-testid={`dins-bulk-row-${row.orderId}`}
        data-state={result?.state ?? "sin-revisar"}
      >
        <td className="px-2 py-1.5 text-xs font-semibold">
          {row.orderNumber}
          {row.observaciones && <span className="mt-0.5 block max-w-40 font-normal text-[#7a1fb5] dark:text-violet-300">{row.observaciones}</span>}
        </td>
        <td className="px-2 py-1">
          <Input
            aria-label={`Cliente del pedido ${row.orderNumber}`}
            value={row.nombre}
            maxLength={150}
            disabled={disabled}
            aria-invalid={!!fieldError("nombre")}
            className="h-8 px-2 text-xs"
            onChange={(e) => onEdit(row.orderId, { nombre: e.target.value })}
          />
        </td>
        <td className="px-2 py-1">
          <Input
            aria-label={`Celular del pedido ${row.orderNumber}`}
            inputMode="tel"
            value={row.telefono}
            maxLength={20}
            disabled={disabled}
            aria-invalid={!!fieldError("telefono")}
            className="h-8 px-2 text-xs"
            onChange={(e) => onEdit(row.orderId, { telefono: e.target.value })}
          />
        </td>
        <td className="px-2 py-1">
          <FieldSelect
            aria-label={`Distrito del pedido ${row.orderNumber}`}
            value={row.distrito}
            disabled={disabled}
            aria-invalid={!!fieldError("distrito")}
            className={cn("h-8 px-2 py-0 text-xs", invalid("distrito"))}
            onChange={(e) => onEdit(row.orderId, { distrito: e.target.value })}
          >
            <option value="">Elige un distrito</option>
            {districts.map((item) => (
              <option key={item.name} value={item.name} disabled={!item.hasCoverage}>
                {item.name}
                {item.hasCoverage ? "" : " (sin cobertura)"}
              </option>
            ))}
          </FieldSelect>
          {lima && !disabled && (
            <button
              type="button"
              className="mt-1 text-left text-[11px] font-semibold text-primary underline-offset-2 hover:underline"
              onClick={() => onEdit(row.orderId, { distrito: lima })}
              data-testid={`dins-bulk-lima-${row.orderId}`}
            >
              La venta dice «Lima». ¿Es {lima}?
            </button>
          )}
          {isAgencyDistrict(row.distrito) && (
            <Input
              aria-label={`Documento del pedido ${row.orderNumber}`}
              value={row.documento ?? ""}
              maxLength={20}
              placeholder="DNI de quien recibe"
              disabled={disabled}
              aria-invalid={!!fieldError("documento")}
              className={cn("mt-1 h-8 px-2 text-xs", invalid("documento"))}
              onChange={(e) => onEdit(row.orderId, { documento: e.target.value })}
            />
          )}
        </td>
        <td className="px-2 py-1">
          <Input
            aria-label={`Dirección del pedido ${row.orderNumber}`}
            value={row.linea}
            maxLength={250}
            placeholder="Calle, número y referencia"
            disabled={disabled}
            aria-invalid={!!fieldError("linea")}
            className={cn("h-8 px-2 text-xs", invalid("linea"))}
            onChange={(e) => onEdit(row.orderId, { linea: e.target.value })}
          />
          {row.autoAddress && (
            <p
              className="mt-0.5 text-[11px] leading-tight text-yellow-800 dark:text-yellow-300"
              data-testid={`dins-bulk-auto-${row.orderId}`}
            >
              La venta no tenía dirección: Dinsides coordina la ubicación con el cliente.
            </p>
          )}
        </td>
        <td className="px-2 py-1">
          <Input
            aria-label={`Qué lleva el pedido ${row.orderNumber}`}
            title={row.contenido}
            value={row.contenido}
            maxLength={MAX_CONTENT}
            placeholder="Ejemplo: 2 polos"
            disabled={disabled}
            aria-invalid={!!fieldError("contenido")}
            className={cn("h-8 px-2 text-xs", invalid("contenido"))}
            onChange={(e) => onEdit(row.orderId, { contenido: e.target.value })}
          />
        </td>
        <td className="px-2 py-1">
          <FieldSelect
            aria-label={`Quién paga el envío del pedido ${row.orderNumber}`}
            value={row.pagaEnvio}
            disabled={disabled}
            aria-invalid={!!fieldError("paga")}
            className={cn("h-8 px-2 py-0 text-xs", invalid("paga"))}
            onChange={(e) => onEdit(row.orderId, { pagaEnvio: e.target.value as ShippingPayer })}
          >
            <option value="">Elige</option>
            <option value="comprador">Cliente</option>
            <option value="tienda">Negocio</option>
          </FieldSelect>
          {row.pagaEnvio === "comprador" && row.envioEnVenta === 0 && (
            <Input
              aria-label={`Envío que paga el cliente del pedido ${row.orderNumber}`}
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              placeholder="Tarifa al revisar"
              value={row.envio}
              disabled={disabled}
              className="mt-1 h-8 px-2 text-xs"
              onChange={(e) => onEdit(row.orderId, { envio: e.target.value })}
            />
          )}
        </td>
        <td className="px-2 py-1">
          <div className="flex gap-1">
            <FieldSelect
              aria-label={`Cobro del pedido ${row.orderNumber}`}
              value={row.metodoCobro}
              disabled={disabled}
              className="h-8 w-[104px] shrink-0 px-2 py-0 text-xs"
              onChange={(e) =>
                onEdit(row.orderId, { metodoCobro: e.target.value as DinsidesPaymentMethod })
              }
            >
              {payments.map((value) => (
                <option key={value} value={value}>
                  {(paid ? "Ya pagado" : BULK_PAYMENT_LABELS[value]) ??
                    paymentMethods.find((p) => p.value === value)?.label ??
                    value}
                </option>
              ))}
            </FieldSelect>
            {charges && (
              <div className="w-[84px] shrink-0">
                <Input
                  aria-label={`Monto a cobrar del pedido ${row.orderNumber}`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="S/"
                  value={row.montoCobro}
                  disabled={disabled}
                  aria-invalid={!!fieldError("monto")}
                  className="h-8 px-2 text-xs"
                  onChange={(e) => onEdit(row.orderId, { montoCobro: e.target.value })}
                />
              </div>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-tight text-gray-500 dark:text-slate-400">
            {chargeDetail(row)}
          </p>
          {needsReason && (
            <Input
              aria-label={`Motivo del cobro del pedido ${row.orderNumber}`}
              value={row.motivo}
              maxLength={MAX_REASON}
              placeholder="¿Por qué se cobra distinto?"
              disabled={disabled}
              className={cn("mt-1 h-8 px-2 text-xs", invalid("monto"))}
              onChange={(e) => onEdit(row.orderId, { motivo: e.target.value })}
            />
          )}
        </td>
        <td className="px-2 py-1.5">
          <div className="flex flex-col items-start gap-1">
            {busy ? (
              <Badge variant="info">Procesando…</Badge>
            ) : registered ? (
              <>
                <Badge variant="success">{result?.already ? "Ya registrado" : "Registrado"}</Badge>
                {result?.trackingCode && (
                  <button
                    type="button"
                    className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
                    onClick={() => onLabel(result.trackingCode as string)}
                    title="Abrir la etiqueta en PDF"
                  >
                    {result.trackingCode} · Etiqueta
                  </button>
                )}
              </>
            ) : result?.state === "listo" ? (
              <Badge variant="success">
                Listo{result.price != null ? ` · ${formatSoles(result.price)}` : ""}
              </Badge>
            ) : result?.state === "fallo" ? (
              <Badge variant="error">No se registró</Badge>
            ) : result?.state === "error" ? (
              <Badge variant="error">Con error</Badge>
            ) : (
              <Badge variant="outline">Sin revisar</Badge>
            )}
            {accepted && result?.date && (
              <span className="text-[11px] text-gray-500 dark:text-slate-400">
                Sale el {dayLabel(result.date)}
                {result.shift ? ` ${result.shift}` : ""}
              </span>
            )}
            {accepted &&
              result?.notices?.map((notice) => (
                <span
                  key={notice}
                  className="text-[11px] leading-tight text-yellow-800 dark:text-yellow-300"
                  data-testid={`dins-bulk-notice-${row.orderId}`}
                >
                  {notice}
                </span>
              ))}
          </div>
        </td>
      </tr>
      {failed && result?.message && (
        <tr
          className="bg-red-50/60 dark:bg-red-950/20"
          data-testid={`dins-bulk-error-${row.orderId}`}
        >
          <td />
          <td colSpan={8} className="px-2 pb-2 text-xs text-red-700 dark:text-red-300" role="alert">
            {result.common ? "Mira el aviso rojo de arriba: es el mismo dato para todos." : result.message}
            {result.duplicate && (
              <span className="mt-1 block">
                {result.trackingCode ? `El otro envío es ${result.trackingCode}. ` : ""}
                <button
                  type="button"
                  className="font-semibold underline underline-offset-2 disabled:opacity-50"
                  disabled={locked || busy}
                  onClick={() => onAllowDuplicate(row.orderId)}
                  data-testid={`dins-bulk-duplicate-${row.orderId}`}
                >
                  No es el mismo, revisar y registrar igual
                </button>
              </span>
            )}
          </td>
        </tr>
      )}
    </>
  );
});
