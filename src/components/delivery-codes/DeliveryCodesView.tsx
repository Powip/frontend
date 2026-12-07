"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Info, Loader2, Lock, MessageCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { Badge } from "@/components/ui/badge";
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
  DELIVERY_CODE_MAX_ATTEMPTS,
  type DeliveryCodeRow,
  type DeliveryCodesTab,
  deliveryCodeCustomerMessage,
  deliveryCodeState,
  getDeliveryCodeCustomerLink,
  listDeliveryCodes,
  regenerateDeliveryCode,
  rejectDeliveryCodeRelease,
  revealDeliveryCode,
} from "@/services/deliveryCodesService";
import { deliveryLinkError, whatsappUrl } from "@/services/deliveryLinksService";
import { DELIVERY_POLL_OPTIONS } from "../delivery-links/delivery-polling";
import { LiberarCodigoDialog } from "./LiberarCodigoDialog";

const TABS: Array<{ value: DeliveryCodesTab; label: string }> = [
  { value: "active", label: "Activos" },
  { value: "validated", label: "Validados hoy" },
  { value: "requests", label: "Solicitudes" },
];

const time = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("es-PE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "–";

export const deliveryCodesQueryKey = (companyId: string, tab: DeliveryCodesTab) =>
  ["delivery-codes", companyId, tab] as const;

interface DeliveryCodesViewProps {
  companyId: string;
  initialTab?: DeliveryCodesTab;
}

type Shown = { orderNumber: string; code: string; regenerated: boolean };

export function DeliveryCodesView({ companyId, initialTab = "active" }: DeliveryCodesViewProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<DeliveryCodesTab>(initialTab);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [regenerating, setRegenerating] = useState<DeliveryCodeRow | null>(null);
  const [releasing, setReleasing] = useState<DeliveryCodeRow | null>(null);

  const query = useQuery({
    queryKey: deliveryCodesQueryKey(companyId, tab),
    queryFn: () => listDeliveryCodes(tab),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["delivery-codes", companyId] });
  const kpis = query.data?.kpis;
  const items = query.data?.items ?? [];

  const run = async <T,>(
    row: DeliveryCodeRow,
    action: () => Promise<T>,
    fallback: string,
  ): Promise<T | null> => {
    setBusyId(row.orderId);
    try {
      return await action();
    } catch (error) {
      toast.error(deliveryLinkError(error, fallback));
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const reveal = async (row: DeliveryCodeRow) => {
    const data = await run(row, () => revealDeliveryCode(row.orderId), "No se pudo ver el código.");
    if (data) setShown({ orderNumber: data.orderNumber, code: data.code, regenerated: false });
  };

  const regenerate = async (row: DeliveryCodeRow) => {
    const data = await run(
      row,
      () => regenerateDeliveryCode(row.orderId),
      "No se pudo regenerar el código.",
    );
    setRegenerating(null);
    if (!data) return;
    setShown({ orderNumber: data.orderNumber, code: data.code, regenerated: true });
    void refresh();
  };

  const reject = async (row: DeliveryCodeRow) => {
    const data = await run(
      row,
      () => rejectDeliveryCodeRelease(row.orderId),
      "No se pudo rechazar la solicitud.",
    );
    if (!data) return;
    toast.success(`Solicitud rechazada: ${row.orderNumber}`);
    void refresh();
  };

  const sendToCustomer = async (row: DeliveryCodeRow) => {
    // La ventana se abre antes del await para que el navegador no la bloquee.
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    const data = await run(
      row,
      () => getDeliveryCodeCustomerLink(row.orderId),
      "No se pudo obtener el link del cliente.",
    );
    if (!data) {
      popup?.close();
      return;
    }
    const target = whatsappUrl(
      data.phone,
      deliveryCodeCustomerMessage(data.customerName, data.orderNumber, data.url),
    );
    if (popup) popup.location.href = target;
    else window.location.href = target;
    void refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-lg border border-secondary/30 bg-secondary/10 p-4 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-secondary" />
        <p>
          Cada pedido en ruta tiene un código de 4 dígitos. El cliente lo ve en su link privado de
          rastreo y se lo dicta al repartidor al recibir. Con {DELIVERY_CODE_MAX_ATTEMPTS} errores
          el código se bloquea: solo tú lo liberas o lo regeneras.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Activos", value: kpis?.active, tone: "text-primary" },
          { label: "Validados hoy", value: kpis?.validatedToday, tone: "text-green-700" },
          { label: "Solicitudes", value: kpis?.requests, tone: "text-amber-700" },
          { label: "Bloqueados", value: kpis?.locked, tone: "text-red-700" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {kpi.label}
            </p>
            <p className={`mt-1 font-heading text-2xl font-bold ${kpi.tone}`}>{kpi.value ?? "–"}</p>
          </div>
        ))}
      </div>

      <div role="tablist" className="inline-flex rounded-lg bg-muted p-1">
        {TABS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${tab === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
          >
            {label}
            {value === "requests" && (kpis?.requests ?? 0) > 0 && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {kpis?.requests}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        {query.isPending ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando códigos…
          </div>
        ) : query.isError && !query.data ? (
          <div className="space-y-3 p-10 text-center text-sm">
            <p>{deliveryLinkError(query.error, "No se pudieron cargar los códigos.")}</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {tab === "active"
              ? "No hay pedidos en ruta con código."
              : tab === "validated"
                ? "Hoy todavía no se validó ningún código."
                : "No hay solicitudes de liberación."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Pedido</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Repartidor</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Intentos</th>
                <th className="px-4 py-3 font-medium">
                  {tab === "requests" ? "Pedido el" : "Validado"}
                </th>
                <th className="px-4 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const state = deliveryCodeState(row);
                const busy = busyId === row.orderId;
                const open = row.status === "ACTIVE";
                return (
                  <tr
                    key={row.orderId}
                    className="border-b last:border-0"
                    data-testid="delivery-code-row"
                  >
                    <td className="px-4 py-3 font-semibold">
                      <div className="flex items-center gap-2">
                        <span>{row.orderNumber}</span>
                        {/* Entrega validada (7-dic): el detalle del pedido en todas las pestañas. */}
                        <OrderDetailButton orderId={row.orderId} orderNumber={row.orderNumber} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p>{row.customerName ?? "–"}</p>
                      {row.sentAt && (
                        <p className="text-xs text-muted-foreground">
                          Link enviado {time(row.sentAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p>{row.driverName ?? "Sin link"}</p>
                      {row.linkLabel && (
                        <p className="text-xs text-muted-foreground">{row.linkLabel}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={state.badge}>
                        {row.locked && open && <Lock />}
                        {state.label}
                      </Badge>
                      {row.status === "RELEASED" && row.releaseReason && (
                        <p
                          className="mt-1 max-w-48 text-xs text-muted-foreground"
                          title={row.releaseReason}
                        >
                          {row.releaseReason}
                        </p>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 ${row.failedAttempts > 0 ? "font-semibold text-red-700" : ""}`}
                    >
                      {row.failedAttempts}/{DELIVERY_CODE_MAX_ATTEMPTS}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {time(
                        tab === "requests"
                          ? row.releaseRequestedAt
                          : (row.validatedAt ?? row.releasedAt),
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {open ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          {row.releaseStatus === "REQUESTED" && (
                            <>
                              <Button size="sm" onClick={() => setReleasing(row)} disabled={busy}>
                                <ShieldCheck /> Liberar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => reject(row)}
                                disabled={busy}
                              >
                                <X /> Rechazar
                              </Button>
                            </>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => reveal(row)}
                            disabled={busy}
                            aria-label={`Ver código de ${row.orderNumber}`}
                          >
                            <Eye /> Ver código
                          </Button>
                          {tab !== "requests" && (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => sendToCustomer(row)}
                                disabled={busy}
                              >
                                <MessageCircle /> Enviar al cliente
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setRegenerating(row)}
                                disabled={busy}
                              >
                                <RefreshCw /> Regenerar
                              </Button>
                              {row.releaseStatus !== "REQUESTED" && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setReleasing(row)}
                                  disabled={busy}
                                >
                                  <ShieldCheck /> Liberar
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      ) : (
                        <p className="text-right text-xs text-muted-foreground">
                          {row.deliveredVia === "OWNER_RELEASE"
                            ? "Entregado sin código"
                            : row.status === "VALIDATED"
                              ? "Entregado con código"
                              : "–"}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={Boolean(shown)} onOpenChange={(value) => !value && setShown(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-heading">
              {shown?.regenerated ? "Código nuevo" : "Código"} de {shown?.orderNumber}
            </DialogTitle>
            <DialogDescription>
              {shown?.regenerated
                ? "El código anterior ya no sirve. Reenvía el link al cliente para que vea el nuevo."
                : "Quedó registrado que lo viste. Díctalo solo si confirmaste con el cliente."}
            </DialogDescription>
          </DialogHeader>
          <p
            className="text-center font-heading text-5xl font-bold tracking-[0.4em] text-primary"
            data-testid="delivery-code-shown"
          >
            {shown?.code}
          </p>
          <DialogFooter>
            <Button onClick={() => setShown(null)}>Listo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(regenerating)}
        onOpenChange={(value) => !value && setRegenerating(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">
              Regenerar código de {regenerating?.orderNumber}
            </DialogTitle>
            <DialogDescription>
              Se crea un código nuevo y el anterior deja de servir. Los intentos vuelven a 0 y se
              quita el bloqueo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRegenerating(null)}>
              Volver
            </Button>
            <Button
              onClick={() => regenerating && regenerate(regenerating)}
              disabled={busyId === regenerating?.orderId}
            >
              {busyId === regenerating?.orderId && <Loader2 className="animate-spin" />}
              Regenerar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LiberarCodigoDialog
        row={releasing}
        onClose={() => setReleasing(null)}
        onReleased={() => void refresh()}
      />
    </div>
  );
}
