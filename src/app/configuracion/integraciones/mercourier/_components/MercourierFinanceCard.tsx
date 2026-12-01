"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  downloadMercourierReceipt,
  getMercourierFinanceDay,
  getMercourierFinanceDays,
  getMercourierPayouts,
  toMercourierUiError,
  type MercourierFinanceDay,
  type MercourierFinanceDayDetail,
  type MercourierPayout,
  type MercourierUiError,
} from "@/services/mercourierService";
import { Card, CardTitle, ErrorNotice, formatDay, formatSoles, ShipmentStatusBadge } from "./mercourierUi";

/** MERCourier acepta como máximo 31 días por consulta. */
const MAX_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

const isoDate = (date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const shiftDays = (days: number): string => isoDate(new Date(Date.now() + days * DAY_MS));
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

const PAYMENT_STATUS: Record<string, { label: string; variant: "success" | "warning" | "info" | "tag" }> = {
  pagado: { label: "Pagado", variant: "success" },
  en_proceso: { label: "En proceso", variant: "info" },
  pendiente: { label: "Pendiente", variant: "warning" },
  en_revision: { label: "En revisión", variant: "warning" },
  sin_movimiento: { label: "Sin movimiento", variant: "tag" },
};

const PAYOUT_ACTIONS: Record<string, string> = {
  pagar_a_cliente: "MERCourier te depositó",
  marca_pago_a_merc: "Pagaste a MERCourier",
  marca_debe: "Deuda registrada",
};

const readable = (value: string | null): string => {
  if (!value) return "—";
  const words = value.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Dice quién le debe a quién. `CLIENTE_DEBE` = la tienda le debe a MERCourier. */
const balanceText = (day: Pick<MercourierFinanceDay, "balance" | "balanceType">): string => {
  const value = Math.abs(day.balance);
  if (value === 0) return "Sin saldo";
  const storeOwes = day.balanceType ? day.balanceType.toUpperCase() === "CLIENTE_DEBE" : day.balance < 0;
  return storeOwes ? `Debes ${formatSoles(value)}` : `A tu favor ${formatSoles(value)}`;
};

function Tile({ label, value, hint, testId }: { label: string; value: string; hint: string; testId: string }) {
  return (
    <div className="rounded-lg border px-4 py-3 dark:border-slate-700" data-testid={testId}>
      <p className="text-xs font-medium text-gray-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-semibold dark:text-slate-100">{value}</p>
      <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

/**
 * Finanzas de MERCourier, solo para ver: lo cobrado al entregar, lo que MERCourier descuenta por el servicio,
 * lo que ya depositó y el saldo. Powip no cambia nada en MERCourier desde aquí.
 */
export function MercourierFinanceCard() {
  const [from, setFrom] = useState(() => shiftDays(-23));
  const [to, setTo] = useState(() => shiftDays(7));
  const [days, setDays] = useState<MercourierFinanceDay[]>([]);
  const [payouts, setPayouts] = useState<MercourierPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<MercourierUiError | null>(null);
  const [payoutsError, setPayoutsError] = useState<MercourierUiError | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [detail, setDetail] = useState<MercourierFinanceDayDetail | null>(null);
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<MercourierUiError | null>(null);
  const requestId = useRef(0);
  const [receiptBusy, setReceiptBusy] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<MercourierUiError | null>(null);

  /** El comprobante se baja por Powip con la clave de la tienda; el navegador nunca la ve. */
  const downloadReceipt = async (payout: MercourierPayout) => {
    if (!payout.receiptUrl) return;
    setReceiptBusy(payout.id);
    setReceiptError(null);
    try {
      const { blob, fileName } = await downloadMercourierReceipt(payout.receiptUrl);
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (err) {
      setReceiptError(toMercourierUiError(err, "No se pudo descargar el comprobante. Vuelve a intentar."));
    } finally {
      setReceiptBusy(null);
    }
  };

  const load = useCallback(async (rangeFrom: string, rangeTo: string) => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    setPayoutsError(null);
    const [daysResult, payoutsResult] = await Promise.allSettled([
      getMercourierFinanceDays(rangeFrom, rangeTo),
      getMercourierPayouts({ from: rangeFrom, to: rangeTo, perPage: 50 }),
    ]);
    if (current !== requestId.current) return;
    if (daysResult.status === "fulfilled") setDays(daysResult.value);
    else {
      setDays([]);
      setError(toMercourierUiError(daysResult.reason, "No se pudo cargar la caja de MERCourier. Vuelve a intentar."));
    }
    if (payoutsResult.status === "fulfilled") setPayouts(payoutsResult.value.items);
    else {
      setPayouts([]);
      setPayoutsError(toMercourierUiError(payoutsResult.reason, "No se pudieron cargar las liquidaciones. Vuelve a intentar."));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(shiftDays(-23), shiftDays(7));
  }, [load]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!from || !to) return setRangeError("Elige las dos fechas.");
    if (to < from) return setRangeError("La fecha «Hasta» no puede ser anterior a «Desde».");
    if (daysBetween(from, to) > MAX_DAYS) return setRangeError(`Elige como máximo ${MAX_DAYS} días.`);
    setRangeError(null);
    void load(from, to);
  };

  const openDetail = async (date: string) => {
    setDetailDate(date);
    setDetail(null);
    setDetailError(null);
    try {
      setDetail(await getMercourierFinanceDay(date));
    } catch (err) {
      setDetailError(toMercourierUiError(err, "No se pudo cargar el detalle del día. Vuelve a intentar."));
    }
  };

  const sum = (pick: (day: MercourierFinanceDay) => number) => days.reduce((total, day) => total + pick(day), 0);
  const balance = sum((day) => (day.balanceType?.toUpperCase() === "CLIENTE_DEBE" ? -Math.abs(day.balance) : day.balance));

  return (
    <Card data-testid="merc-finance">
      <CardTitle
        title="Finanzas"
        hint="Lo que MERCourier cobró a tus clientes al entregar, lo que descuenta por el servicio y lo que ya te depositó. Solo para ver: aquí no se paga ni se cambia nada."
      />

      <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div>
          <Label htmlFor="merc-finance-from" className="mb-2 block">Desde</Label>
          <Input id="merc-finance-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="merc-finance-to" className="mb-2 block">Hasta</Label>
          <Input id="merc-finance-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={loading}>
          {loading ? "Cargando…" : "Ver fechas"}
        </Button>
      </form>
      {rangeError && <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">{rangeError}</p>}

      <div className="mt-4 space-y-4">
        <ErrorNotice error={error} />

        {!error && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile testId="merc-finance-collected" label="Cobrado al entregar" value={formatSoles(sum((day) => day.collectedTotal))} hint="Lo que pagaron tus clientes al recibir." />
              <Tile testId="merc-finance-cost" label="Descontado por el servicio" value={formatSoles(sum((day) => day.serviceCost + day.posCommission))} hint="Costo de los envíos y comisión de tarjeta. Incluye pedidos aún en camino." />
              <Tile testId="merc-finance-paid" label="Ya depositado a tu tienda" value={formatSoles(sum((day) => day.paidByMerc))} hint="Lo que MERCourier ya te pagó." />
              <Tile
                testId="merc-finance-balance"
                label="Saldo"
                value={balanceText({ balance, balanceType: null })}
                hint={balance < 0 ? "Lo que le debes a MERCourier." : "Lo que MERCourier te debe."}
              />
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Día</TableHead>
                    <TableHead>Pedidos</TableHead>
                    <TableHead>Cobrado al entregar</TableHead>
                    <TableHead>Descontado</TableHead>
                    <TableHead>Ya depositado</TableHead>
                    <TableHead>Saldo</TableHead>
                    <TableHead>Pago</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && days.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-gray-500 dark:text-slate-400">Cargando la caja…</TableCell>
                    </TableRow>
                  )}
                  {!loading && days.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-gray-500 dark:text-slate-400">No hay movimientos en estas fechas.</TableCell>
                    </TableRow>
                  )}
                  {days.map((day) => {
                    const status = PAYMENT_STATUS[day.paymentStatus ?? ""];
                    return (
                      <TableRow key={day.date}>
                        <TableCell className="font-semibold">{formatDay(day.date)}</TableCell>
                        <TableCell>
                          {day.orders.total}
                          <span className="text-xs text-gray-500 dark:text-slate-400"> · {day.orders.delivered} entregados</span>
                        </TableCell>
                        <TableCell>{formatSoles(day.collectedTotal)}</TableCell>
                        <TableCell>{formatSoles(day.serviceCost + day.posCommission)}</TableCell>
                        <TableCell>{formatSoles(day.paidByMerc)}</TableCell>
                        <TableCell>{balanceText(day)}</TableCell>
                        <TableCell>
                          <Badge variant={status?.variant ?? "tag"}>{status?.label ?? readable(day.paymentStatus)}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => void openDetail(day.date)}>Ver pedidos</Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        <div>
          <h3 className="mb-2 text-sm font-semibold dark:text-slate-100">Liquidaciones</h3>
          <p className="mb-3 text-sm text-gray-500 dark:text-slate-400">Depósitos de MERCourier a tu tienda y pagos tuyos a MERCourier.</p>
          <ErrorNotice error={payoutsError} />
          <ErrorNotice error={receiptError} />
          {!payoutsError && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Movimiento</TableHead>
                    <TableHead>Monto</TableHead>
                    <TableHead>Nota</TableHead>
                    <TableHead>Comprobante</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payouts.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-6 text-center text-sm text-gray-500 dark:text-slate-400">
                        {loading ? "Cargando liquidaciones…" : "Aún no hay liquidaciones en estas fechas."}
                      </TableCell>
                    </TableRow>
                  )}
                  {payouts.map((payout) => (
                    <TableRow key={payout.id}>
                      <TableCell>{formatDay(payout.date)}</TableCell>
                      <TableCell>{PAYOUT_ACTIONS[payout.action ?? ""] ?? readable(payout.action)}</TableCell>
                      <TableCell className="font-semibold">{formatSoles(payout.amount)}</TableCell>
                      <TableCell>{payout.note ?? "—"}</TableCell>
                      <TableCell>
                        {payout.receiptUrl ? (
                          <Button size="sm" variant="outline" onClick={() => downloadReceipt(payout)} disabled={receiptBusy !== null}>
                            {receiptBusy === payout.id ? "Descargando…" : "Descargar"}
                          </Button>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      <Dialog open={detailDate !== null} onOpenChange={(open) => !open && setDetailDate(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Pedidos del {formatDay(detailDate)}</DialogTitle>
            <DialogDescription>Lo cobrado y el costo del servicio de cada pedido de ese día.</DialogDescription>
          </DialogHeader>
          <ErrorNotice error={detailError} />
          {!detail && !detailError && <div className="h-20 animate-pulse rounded-lg bg-gray-100 dark:bg-slate-700" />}
          {detail && (
            <div className="max-h-[60vh] overflow-auto" data-testid="merc-finance-detail">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Guía</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Distrito</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Cobrado</TableHead>
                    <TableHead>Costo del servicio</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.shipments.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-6 text-center text-sm text-gray-500 dark:text-slate-400">Ese día no tiene pedidos.</TableCell>
                    </TableRow>
                  )}
                  {detail.shipments.map((row) => (
                    <TableRow key={row.trackingCode}>
                      <TableCell className="font-semibold">{row.trackingCode}</TableCell>
                      <TableCell>{row.recipientName ?? "—"}</TableCell>
                      <TableCell>{row.recipientDistrict ?? "—"}</TableCell>
                      <TableCell><ShipmentStatusBadge status={row.status} /></TableCell>
                      <TableCell>{formatSoles(row.collectedTotal)}</TableCell>
                      <TableCell>
                        {formatSoles(row.serviceCost)}
                        {row.costInProgress && <span className="text-xs text-gray-500 dark:text-slate-400"> · puede cambiar</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailDate(null)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
