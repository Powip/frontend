"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card,
  CardTitle,
  ErrorNotice,
  formatDateTime,
  formatDay,
  formatSoles,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  cancelDinsidesShipment,
  DINSIDES_CANCELLABLE,
  DINSIDES_PAYMENT_LABELS,
  DINSIDES_SERVICE_LABELS,
  type DinsidesCancellation,
  type DinsidesLabelKind,
  type DinsidesShipmentData,
  type DinsidesShipmentRow,
  type DinsidesUiError,
  getDinsidesCancellation,
  getDinsidesLabel,
  getDinsidesShipment,
  listDinsidesShipments,
  normalizeDinsidesTimeline,
  toDinsidesUiError,
} from "@/services/dinsidesService";
import { DinsidesStatusBadge, openPdf } from "./dinsidesUi";

// En celular cada envío se ve como un bloque apilado; desde md es una fila normal de tabla.
const CELL = "block whitespace-normal break-words md:table-cell";
const PER_PAGE = 10;

interface Props {
  /** Cambia cuando se registra un envío, para volver a cargar la lista. */
  reloadKey: number;
}

/** Envíos registrados en Dinsides: estado y línea de tiempo, etiqueta en PDF y anulación (avisa si tiene costo). */
export function DinsidesShipmentsTable({ reloadKey }: Props) {
  const [rows, setRows] = useState<DinsidesShipmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DinsidesUiError | null>(null);

  const [tracking, setTracking] = useState<{
    code: string;
    data: DinsidesShipmentData | null;
    error: DinsidesUiError | null;
  } | null>(null);
  const [label, setLabel] = useState<{
    code: string;
    busy: DinsidesLabelKind | null;
    error: DinsidesUiError | null;
    agency: boolean;
  } | null>(null);
  const [cancel, setCancel] = useState<{
    code: string;
    /** `null` = consultando a Dinsides. */
    check: DinsidesCancellation | null;
    note: string;
    busy: boolean;
    error: DinsidesUiError | null;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listDinsidesShipments({
        search: appliedSearch || undefined,
        page,
        perPage: PER_PAGE,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo cargar la lista de envíos."));
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey cambia al registrar un envío y obliga a recargar la lista
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const openTracking = async (code: string) => {
    setTracking({ code, data: null, error: null });
    try {
      const data = await getDinsidesShipment(code);
      setTracking({ code, data, error: null });
      void load(); // el estado pudo cambiar: refresca la fila
    } catch (err) {
      setTracking({
        code,
        data: null,
        error: toDinsidesUiError(err, "No se pudo consultar el envío."),
      });
    }
  };

  const downloadLabel = async (kind: DinsidesLabelKind, formato?: "a4_6" | "a4_9" | "ticket") => {
    if (!label || label.busy) return;
    setLabel({ ...label, busy: kind, error: null });
    try {
      const blob = await getDinsidesLabel(label.code, kind, formato);
      openPdf(blob, `dinsides-${label.code}-${kind}.pdf`);
      setLabel((current) => (current ? { ...current, busy: null } : current));
    } catch (err) {
      setLabel((current) =>
        current
          ? {
              ...current,
              busy: null,
              error: toDinsidesUiError(err, "No se pudo obtener la etiqueta."),
            }
          : current,
      );
    }
  };

  const openCancel = async (code: string) => {
    setCancel({ code, check: null, note: "", busy: false, error: null });
    // Si mientras tanto se cerró o se abrió otro envío, la respuesta vieja no se usa.
    const patch = (next: { check?: DinsidesCancellation; error?: DinsidesUiError }) =>
      setCancel((current) => (current?.code === code ? { ...current, ...next } : current));
    try {
      patch({ check: await getDinsidesCancellation(code) });
    } catch (err) {
      patch({ error: toDinsidesUiError(err, "No se pudo consultar si se puede anular.") });
    }
  };

  const check = cancel?.check ?? null;
  const noteOk =
    !check?.requiresNote || (cancel?.note.trim().length ?? 0) >= (check?.minNoteLength ?? 0);

  const confirmCancel = async () => {
    if (!cancel || cancel.busy || !check?.cancellable || !noteOk) return;
    setCancel({ ...cancel, busy: true, error: null });
    try {
      await cancelDinsidesShipment(cancel.code, check.requiresNote ? cancel.note : undefined);
      setCancel(null);
      void load();
    } catch (err) {
      setCancel({
        ...cancel,
        busy: false,
        error: toDinsidesUiError(err, "No se pudo anular el envío."),
      });
    }
  };

  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const detail = tracking?.data;
  const timeline = normalizeDinsidesTimeline(detail?.linea_de_tiempo);
  const shalom = detail?.agencia ?? null;

  return (
    <Card>
      <CardTitle
        title="Envíos registrados"
        hint="Aquí ves el estado de cada envío, descargas su etiqueta o lo anulas si aún no lo recogen."
      />

      <form
        className="mb-4 flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setAppliedSearch(search.trim());
        }}
      >
        <div className="w-full max-w-xs">
          <Label htmlFor="dins-search" className="sr-only">
            Buscar envío
          </Label>
          <Input
            id="dins-search"
            placeholder="Buscar por código, pedido o cliente"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>

      <ErrorNotice error={error} />

      {!error && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="hidden md:table-header-group">
              <TableRow>
                <TableHead>Código y pedido</TableHead>
                <TableHead>Cliente y destino</TableHead>
                <TableHead>Cobro al entregar</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-8 text-center text-sm text-gray-500 dark:text-slate-400"
                  >
                    Cargando envíos…
                  </TableCell>
                </TableRow>
              )}
              {!loading && rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-8 text-center text-sm text-gray-500 dark:text-slate-400"
                  >
                    {appliedSearch
                      ? "No hay envíos con esa búsqueda."
                      : "Aún no registras envíos con Dinsides."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row) => (
                <TableRow
                  key={row.trackingCode}
                  className="block py-2 md:table-row md:py-0"
                  data-testid={`dins-row-${row.trackingCode}`}
                >
                  <TableCell className={`${CELL} md:max-w-[220px]`}>
                    <span className="block font-semibold">{row.trackingCode}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      Pedido {row.externalReference ?? "—"} ·{" "}
                      {DINSIDES_SERVICE_LABELS[row.serviceType ?? ""] ?? row.serviceType ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className={`${CELL} md:max-w-[220px]`}>
                    <span className="block">{row.recipientName ?? "—"}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      {row.agencyNumber
                        ? `Agencia Shalom ${row.agencyNumber}`
                        : (row.recipientDistrict ?? "—")}
                    </span>
                  </TableCell>
                  <TableCell className={CELL}>
                    {row.paymentMethod && row.paymentMethod !== "no_cobrar"
                      ? `${formatSoles(row.collectAmount)} · ${DINSIDES_PAYMENT_LABELS[row.paymentMethod] ?? row.paymentMethod}`
                      : "No se cobra"}
                  </TableCell>
                  <TableCell className={CELL}>
                    <DinsidesStatusBadge status={row.status} />
                    {row.status === "anulado" && row.cancelReason && (
                      <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
                        {row.cancelReason}
                      </span>
                    )}
                    {row.saleVoided && (
                      <span
                        className="mt-1 block text-xs text-yellow-800 dark:text-yellow-300"
                        data-testid={`dins-sale-voided-${row.trackingCode}`}
                      >
                        La venta se anuló en Powip, pero este envío sigue vigente.
                        {DINSIDES_CANCELLABLE.has(row.status) &&
                          " Toca «Anular» para ver si tiene costo."}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className={CELL}>
                    <div className="flex flex-wrap justify-start gap-2 md:flex-nowrap md:justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openTracking(row.trackingCode)}
                      >
                        Seguimiento
                      </Button>
                      {row.status !== "anulado" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setLabel({
                              code: row.trackingCode,
                              busy: null,
                              error: null,
                              agency: !!row.agencyNumber,
                            })
                          }
                        >
                          Etiqueta
                        </Button>
                      )}
                      {DINSIDES_CANCELLABLE.has(row.status) && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => openCancel(row.trackingCode)}
                        >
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
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <span>
            Página {page} de {pages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}

      {/* Seguimiento */}
      <Dialog open={tracking !== null} onOpenChange={(open) => !open && setTracking(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Seguimiento de {tracking?.code}</DialogTitle>
            <DialogDescription>Estado del envío en Dinsides en este momento.</DialogDescription>
          </DialogHeader>
          <ErrorNotice error={tracking?.error ?? null} />
          {tracking && !tracking.data && !tracking.error && (
            <p className="text-sm text-gray-500 dark:text-slate-400">Consultando…</p>
          )}
          {detail && (
            <div className="space-y-4 text-sm" data-testid="dins-tracking">
              <div className="flex flex-wrap items-center gap-3">
                <DinsidesStatusBadge status={detail.estado} />
                {detail.servicio && (
                  <span className="text-gray-500 dark:text-slate-400">
                    {DINSIDES_SERVICE_LABELS[detail.servicio] ?? detail.servicio}
                  </span>
                )}
              </div>
              {detail.copiaLocal && (
                <p className="rounded-lg bg-yellow-50 px-3 py-2 text-xs text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-300">
                  Envío de prueba: Dinsides no da su detalle, se muestra lo último que Powip
                  recibió.
                </p>
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-gray-500 dark:text-slate-400">Recibe</dt>
                <dd>
                  {detail.destinatario?.nombre ?? "—"} · {detail.destinatario?.telefono ?? "—"}
                </dd>
                {!shalom && (
                  <>
                    <dt className="text-gray-500 dark:text-slate-400">Dirección</dt>
                    <dd>
                      {[detail.direccion?.linea, detail.direccion?.distrito]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </dd>
                  </>
                )}
                {shalom?.agencia_destino && (
                  <>
                    <dt className="text-gray-500 dark:text-slate-400">Agencia Shalom</dt>
                    <dd>
                      {[
                        shalom.agencia_destino.nombre,
                        shalom.agencia_destino.provincia,
                        shalom.agencia_destino.departamento,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </dd>
                    <dt className="text-gray-500 dark:text-slate-400">Guía de Shalom</dt>
                    <dd>
                      {shalom.guia?.numero
                        ? `${shalom.guia.serie ?? ""}-${shalom.guia.numero}`
                        : "Aún no emitida"}
                    </dd>
                  </>
                )}
                <dt className="text-gray-500 dark:text-slate-400">Fecha de envío</dt>
                <dd>{formatDay(detail.fecha_envio)}</dd>
              </dl>
              {timeline.length > 0 && (
                <div>
                  <p className="mb-2 font-semibold">Línea de tiempo</p>
                  <ol
                    className="space-y-2 border-l-2 border-primary/30 pl-4"
                    data-testid="dins-timeline"
                  >
                    {timeline.map((step, index) => (
                      <li key={`${step.status}-${step.at ?? index}`}>
                        <p className="font-medium">{step.label}</p>
                        <p className="text-xs text-gray-500 dark:text-slate-400">
                          {formatDateTime(step.at)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Etiqueta */}
      <Dialog
        open={label !== null}
        onOpenChange={(open) => !open && !label?.busy && setLabel(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Etiqueta de {label?.code}</DialogTitle>
            <DialogDescription>
              Se abre el PDF de Dinsides para imprimir y pegar en el paquete.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Button
              variant="outline"
              onClick={() => downloadLabel("label", "a4_6")}
              disabled={!!label?.busy}
              data-testid="dins-label-a4"
            >
              {label?.busy === "label" ? "Abriendo…" : "Etiqueta en hoja A4"}
            </Button>
            <Button
              variant="outline"
              onClick={() => downloadLabel("label", "ticket")}
              disabled={!!label?.busy}
            >
              Etiqueta para ticketera
            </Button>
            {label?.agency && (
              <>
                <Button
                  variant="outline"
                  onClick={() => downloadLabel("agency-label")}
                  disabled={!!label?.busy}
                >
                  {label?.busy === "agency-label" ? "Abriendo…" : "Rótulo de Shalom"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => downloadLabel("agency-ticket")}
                  disabled={!!label?.busy}
                >
                  {label?.busy === "agency-ticket" ? "Abriendo…" : "Ticket de Shalom"}
                </Button>
              </>
            )}
          </div>
          <ErrorNotice error={label?.error ?? null} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setLabel(null)} disabled={!!label?.busy}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Anular */}
      <Dialog
        open={cancel !== null}
        onOpenChange={(open) => !open && !cancel?.busy && setCancel(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Anular el envío {cancel?.code}</DialogTitle>
            <DialogDescription>
              Solo se puede anular mientras Dinsides no lo haya recogido.
            </DialogDescription>
          </DialogHeader>
          {!check && !cancel?.error && (
            <p className="text-sm text-gray-500 dark:text-slate-400">Consultando a Dinsides…</p>
          )}
          {check && !check.cancellable && (
            <p className="text-sm" data-testid="dins-cancel-blocked">
              Este envío ya no se puede anular. {check.reason}
            </p>
          )}
          {check?.cancellable && !check.charged && (
            <p
              className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              data-testid="dins-cancel-free"
            >
              Anularlo ahora no tiene costo.
            </p>
          )}
          {check?.cancellable && check.charged && (
            <p
              className="rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm text-yellow-900 dark:border-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-200"
              data-testid="dins-cancel-charged"
            >
              <b>Dinsides te va a cobrar este envío</b> aunque lo anules, porque ya tiene el
              paquete.
            </p>
          )}
          {check?.cancellable && check.requiresNote && (
            <div>
              <Label htmlFor="dins-cancel-note" className="mb-2 block">
                ¿Por qué lo anulas? (mínimo {check.minNoteLength} letras)
              </Label>
              <Input
                id="dins-cancel-note"
                maxLength={180}
                value={cancel?.note ?? ""}
                onChange={(e) => cancel && setCancel({ ...cancel, note: e.target.value })}
              />
            </div>
          )}
          <ErrorNotice error={cancel?.error ?? null} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancel(null)} disabled={cancel?.busy}>
              No anular
            </Button>
            <Button
              variant="destructive"
              onClick={confirmCancel}
              disabled={!check?.cancellable || !noteOk || cancel?.busy}
            >
              {cancel?.busy
                ? "Anulando…"
                : check?.charged && check.cancellable
                  ? "Anular y aceptar el cobro"
                  : "Anular envío"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
