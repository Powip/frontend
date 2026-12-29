"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { isPastDeliveryDate, limaDay, PAST_DELIVERY_DATE } from "@/components/mercourier/mercourierGuide";
import {
  cancelMercourierShipment,
  getMercourierLabel,
  getMercourierShipment,
  listMercourierShipments,
  normalizeMercourierTimeline,
  rescheduleMercourierShipment,
  toMercourierUiError,
  type MercourierShipmentData,
  type MercourierShipmentRow,
  type MercourierUiError,
} from "@/services/mercourierService";
import {
  Card,
  CardTitle,
  CostLines,
  ErrorNotice,
  formatDateTime,
  formatDay,
  FieldError,
  formatSoles,
  PAYMENT_MODE_LABELS,
  ShipmentStatusBadge,
} from "./mercourierUi";

// En celular cada pedido se ve como un bloque apilado; desde md es una fila normal de tabla.
const CELL = "block whitespace-normal break-words md:table-cell";

const PER_PAGE = 10;

// El rótulo trae su propio botón «Imprimir», que necesita scripts y aquí no funciona: se oculta esa barra.
const HIDE_LABEL_TOOLBAR = "<style>.bar{display:none!important}</style>";

interface Props {
  /** Cambia cuando se registra un pedido, para volver a cargar la lista. */
  reloadKey: number;
}

/** Pedidos registrados en MERCourier: seguimiento, rótulo y anulación (solo mientras están pendientes). */
export function MercourierShipmentsTable({ reloadKey }: Props) {
  const [rows, setRows] = useState<MercourierShipmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<MercourierUiError | null>(null);

  const [tracking, setTracking] = useState<{ code: string; data: MercourierShipmentData | null; error: MercourierUiError | null } | null>(null);
  const [label, setLabel] = useState<{ code: string; html: string | null; error: MercourierUiError | null } | null>(null);
  const [cancel, setCancel] = useState<{ code: string; reason: string; busy: boolean; error: MercourierUiError | null } | null>(null);
  const [reprogram, setReprogram] = useState<{
    code: string;
    currentDate: string | null;
    date: string;
    busy: boolean;
    error: MercourierUiError | null;
    done: { newCode: string; date: string } | null;
  } | null>(null);
  const labelFrame = useRef<HTMLIFrameElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listMercourierShipments({ search: appliedSearch || undefined, page, perPage: PER_PAGE });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo cargar la lista de pedidos."));
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey cambia al registrar un pedido y obliga a recargar la lista
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const openTracking = async (code: string) => {
    setTracking({ code, data: null, error: null });
    try {
      const data = await getMercourierShipment(code);
      setTracking({ code, data, error: null });
      void load(); // el estado pudo cambiar: refresca la fila
    } catch (err) {
      setTracking({ code, data: null, error: toMercourierUiError(err, "No se pudo consultar el seguimiento.") });
    }
  };

  const openLabel = async (code: string) => {
    setLabel({ code, html: null, error: null });
    try {
      setLabel({ code, html: await getMercourierLabel(code), error: null });
    } catch (err) {
      setLabel({ code, html: null, error: toMercourierUiError(err, "No se pudo obtener el rótulo.") });
    }
  };

  const printLabel = () => {
    const frame = labelFrame.current?.contentWindow;
    if (!frame) return;
    frame.focus();
    frame.print();
  };

  const confirmCancel = async () => {
    if (!cancel || cancel.busy || !cancel.reason.trim()) return;
    setCancel({ ...cancel, busy: true, error: null });
    try {
      await cancelMercourierShipment(cancel.code, cancel.reason.trim());
      setCancel(null);
      void load();
    } catch (err) {
      setCancel({ ...cancel, busy: false, error: toMercourierUiError(err, "No se pudo anular el pedido.") });
    }
  };

  const reprogramDateProblem = reprogram
    ? reprogram.date && isPastDeliveryDate(reprogram.date)
      ? PAST_DELIVERY_DATE
      : reprogram.date && reprogram.date === reprogram.currentDate
        ? "El pedido ya está programado para esa fecha. Elige otra."
        : null
    : null;

  const confirmReprogram = async () => {
    if (!reprogram || reprogram.busy || !reprogram.date || reprogramDateProblem) return;
    setReprogram({ ...reprogram, busy: true, error: null });
    try {
      const result = await rescheduleMercourierShipment(reprogram.code, reprogram.date);
      setReprogram({ ...reprogram, busy: false, error: null, done: { newCode: result.shipment.tracking_code ?? "", date: reprogram.date } });
      void load();
    } catch (err) {
      setReprogram({ ...reprogram, busy: false, error: toMercourierUiError(err, "No se pudo reprogramar el pedido.") });
      void load(); // si se anuló pero no se registró el nuevo, la lista debe mostrarlo
    }
  };

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const detail = tracking?.data;
  const timeline = normalizeMercourierTimeline(detail?.timeline);

  return (
    <Card>
      <CardTitle title="Pedidos registrados" hint="Aquí ves el estado de cada pedido, imprimes su rótulo o lo anulas si aún no lo recogen." />

      <form
        className="mb-4 flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setAppliedSearch(search.trim());
        }}
      >
        <div className="w-full max-w-xs">
          <Label htmlFor="merc-search" className="sr-only">Buscar pedido</Label>
          <Input id="merc-search" placeholder="Buscar por guía, pedido o cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button type="submit" variant="outline">Buscar</Button>
      </form>

      <ErrorNotice error={error} />

      {!error && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="hidden md:table-header-group">
              <TableRow>
                <TableHead>Guía y pedido</TableHead>
                <TableHead>Cliente y distrito</TableHead>
                <TableHead>Cobro al entregar</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-gray-500 dark:text-slate-400">Cargando pedidos…</TableCell>
                </TableRow>
              )}
              {!loading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-gray-500 dark:text-slate-400">
                    {appliedSearch ? "No hay pedidos con esa búsqueda." : "Aún no registras pedidos con MERCourier."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row) => (
                <TableRow key={row.trackingCode} className="block py-2 md:table-row md:py-0">
                  <TableCell className={`${CELL} md:max-w-[220px]`}>
                    <span className="block font-semibold">{row.trackingCode}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400">Pedido {row.externalReference ?? "—"}</span>
                  </TableCell>
                  <TableCell className={`${CELL} md:max-w-[220px]`}>
                    <span className="block">{row.recipientName ?? "—"}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400">{row.recipientDistrict ?? "—"}</span>
                  </TableCell>
                  <TableCell className={CELL}>
                    {row.paymentMode && row.paymentMode !== "NO_COBRAR"
                      ? `${formatSoles(row.operationAmount)} · ${PAYMENT_MODE_LABELS[row.paymentMode] ?? row.paymentMode}`
                      : "No se cobra"}
                  </TableCell>
                  <TableCell className={CELL}><ShipmentStatusBadge status={row.status} label={row.statusLabel} /></TableCell>
                  <TableCell className={CELL}>
                    <div className="flex flex-wrap justify-start gap-2 md:flex-nowrap md:justify-end">
                      <Button size="sm" variant="outline" onClick={() => openTracking(row.trackingCode)}>Seguimiento</Button>
                      <Button size="sm" variant="outline" onClick={() => openLabel(row.trackingCode)}>Rótulo</Button>
                      {row.status === "PENDIENTE" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReprogram({ code: row.trackingCode, currentDate: row.scheduledDate?.slice(0, 10) ?? null, date: "", busy: false, error: null, done: null })}
                        >
                          Reprogramar
                        </Button>
                      )}
                      {row.status === "PENDIENTE" && (
                        <Button size="sm" variant="destructive" onClick={() => setCancel({ code: row.trackingCode, reason: "", busy: false, error: null })}>
                          Anular
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {total > PER_PAGE && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          <span>Página {page} de {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div>
      )}

      {/* Seguimiento */}
      <Dialog open={tracking !== null} onOpenChange={(open) => !open && setTracking(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Seguimiento de {tracking?.code}</DialogTitle>
            <DialogDescription>Estado del pedido en MERCourier en este momento.</DialogDescription>
          </DialogHeader>
          <ErrorNotice error={tracking?.error ?? null} />
          {tracking && !tracking.data && !tracking.error && <p className="text-sm text-gray-500 dark:text-slate-400">Consultando…</p>}
          {detail && (
            <div className="space-y-4 text-sm" data-testid="merc-tracking">
              <div className="flex flex-wrap items-center gap-3">
                <ShipmentStatusBadge status={detail.status} label={detail.status_label} />
                {detail.service_label && <span className="text-gray-500 dark:text-slate-400">{detail.service_label}</span>}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-gray-500 dark:text-slate-400">Recibe</dt>
                <dd>{detail.recipient?.name ?? "—"} · {detail.recipient?.phone ?? "—"}</dd>
                <dt className="text-gray-500 dark:text-slate-400">Dirección</dt>
                <dd>{[detail.recipient?.address, detail.recipient?.district].filter(Boolean).join(", ") || "—"}</dd>
                <dt className="text-gray-500 dark:text-slate-400">Fecha de entrega</dt>
                <dd>{formatDay(detail.scheduled_date)}</dd>
                <dt className="text-gray-500 dark:text-slate-400">Cobro al entregar</dt>
                <dd>
                  {detail.payment?.mode && detail.payment.mode !== "NO_COBRAR"
                    ? `${formatSoles(detail.payment.operation_amount)} · ${PAYMENT_MODE_LABELS[detail.payment.mode] ?? detail.payment.mode}`
                    : "No se cobra"}
                </dd>
                <CostLines payment={detail.payment} />
              </dl>
              {timeline.length > 0 && (
                <div>
                  <p className="mb-2 font-semibold">Movimientos</p>
                  <ol className="space-y-2 border-l-2 border-primary/30 pl-4">
                    {timeline.map((step, index) => (
                      <li key={`${step.label}-${step.at ?? index}`}>
                        <p className="font-medium">{step.label}</p>
                        <p className="text-xs text-gray-500 dark:text-slate-400">
                          {formatDateTime(step.at)}{step.note ? ` · ${step.note}` : ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {typeof detail.tracking_url === "string" && /^https:\/\//.test(detail.tracking_url) && (
                <a href={detail.tracking_url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
                  Abrir la página de seguimiento para el cliente
                </a>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Rótulo */}
      <Dialog open={label !== null} onOpenChange={(open) => !open && setLabel(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rótulo de {label?.code}</DialogTitle>
            <DialogDescription>Etiqueta de 50 × 75 mm para pegar en el paquete.</DialogDescription>
          </DialogHeader>
          <ErrorNotice error={label?.error ?? null} />
          {label && !label.html && !label.error && <p className="text-sm text-gray-500 dark:text-slate-400">Cargando rótulo…</p>}
          {label?.html && (
            // El rótulo es HTML de MERCourier: se muestra aislado y sin permiso para ejecutar scripts.
            <iframe
              ref={labelFrame}
              title={`Rótulo ${label.code}`}
              sandbox="allow-same-origin allow-modals"
              srcDoc={label.html + HIDE_LABEL_TOOLBAR}
              className="h-[420px] w-full rounded-lg border bg-white"
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLabel(null)}>Cerrar</Button>
            <Button onClick={printLabel} disabled={!label?.html}>Imprimir rótulo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reprogramar */}
      <Dialog open={reprogram !== null} onOpenChange={(open) => !open && !reprogram?.busy && setReprogram(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reprogramar el pedido {reprogram?.code}</DialogTitle>
            <DialogDescription>
              MERCourier no permite cambiar la fecha de un pedido. Powip anula este pedido (sin costo, mientras no lo recojan) y registra otro igual con la
              fecha que elijas. El número de guía cambia.
            </DialogDescription>
          </DialogHeader>
          {reprogram?.done ? (
            <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/50 dark:text-green-300">
              Listo. El pedido nuevo es <span className="font-semibold">{reprogram.done.newCode}</span>, con entrega el {formatDay(reprogram.done.date)}.
            </div>
          ) : (
            <div>
              <Label htmlFor="merc-reprogram-date" className="mb-2 block">Nueva fecha de entrega</Label>
              <Input
                id="merc-reprogram-date"
                type="date"
                className="md:max-w-xs"
                min={limaDay(new Date())}
                value={reprogram?.date ?? ""}
                onChange={(e) => reprogram && setReprogram({ ...reprogram, date: e.target.value })}
                aria-invalid={!!reprogramDateProblem}
              />
              {reprogram?.currentDate && <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Fecha actual: {formatDay(reprogram.currentDate)}. MERCourier no entrega los domingos.</p>}
              <FieldError messages={reprogramDateProblem ? [reprogramDateProblem] : undefined} />
            </div>
          )}
          <ErrorNotice error={reprogram?.error ?? null} />
          <DialogFooter>
            {reprogram?.done ? (
              <Button onClick={() => setReprogram(null)}>Cerrar</Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => setReprogram(null)} disabled={reprogram?.busy}>No reprogramar</Button>
                <Button onClick={confirmReprogram} disabled={!reprogram?.date || !!reprogramDateProblem || reprogram?.busy}>
                  {reprogram?.busy ? "Reprogramando…" : "Reprogramar pedido"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Anular */}
      <Dialog open={cancel !== null} onOpenChange={(open) => !open && !cancel?.busy && setCancel(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Anular el pedido {cancel?.code}</DialogTitle>
            <DialogDescription>Solo se puede anular mientras MERCourier no lo haya recogido. No tiene costo.</DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="merc-cancel-reason" className="mb-2 block">Motivo</Label>
            <Textarea
              id="merc-cancel-reason"
              maxLength={300}
              value={cancel?.reason ?? ""}
              onChange={(e) => cancel && setCancel({ ...cancel, reason: e.target.value })}
              placeholder="Ejemplo: el cliente canceló la compra"
            />
          </div>
          <ErrorNotice error={cancel?.error ?? null} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancel(null)} disabled={cancel?.busy}>No anular</Button>
            <Button variant="destructive" onClick={confirmCancel} disabled={!cancel?.reason.trim() || cancel?.busy}>
              {cancel?.busy ? "Anulando…" : "Anular pedido"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
