"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DinsidesShipmentForm } from "@/app/configuracion/integraciones/dinsides/_components/DinsidesShipmentForm";
import {
  DinsidesStatusBadge,
  openPdf,
} from "@/app/configuracion/integraciones/dinsides/_components/dinsidesUi";
import { ErrorNotice } from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import type { OrderDetail, ShippingGuide } from "@/components/modals/GuideDetailsModal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type DinsidesAccount,
  type DinsidesDistrict,
  type DinsidesShipmentRow,
  type DinsidesUiError,
  getDinsidesAccount,
  getDinsidesConnection,
  getDinsidesDistricts,
  getDinsidesLabel,
  toDinsidesUiError,
} from "@/services/dinsidesService";
import DinsidesBulkRegister from "./DinsidesBulkRegister";
import { useDinsidesGuideShipments } from "./DinsidesOrderShipmentCell";
import { buildDinsidesDraft, dinsidesGuideShipmentsKey } from "./dinsidesGuide";

export interface SendToDinsidesModalProps {
  open: boolean;
  onClose: () => void;
  orders: OrderDetail[];
  /** Todas las ventas de la guía (para leer sus envíos de Dinsides con una sola consulta). */
  guideOrderIds: string[];
  guide?: ShippingGuide | null;
  /** Se llama cuando algo cambió en Dinsides, para refrescar la guía detrás del modal. */
  onSuccess?: () => void;
}

/**
 * Registra en Dinsides los envíos de una guía, uno por uno: revisar (sin crear) → registrar. Mismo lugar y botón que
 * MERCourier. Cada envío queda enlazado a su venta: el número de Dinsides pasa a la venta y sus avisos la actualizan.
 */
export default function SendToDinsidesModal({
  open,
  onClose,
  orders,
  guideOrderIds,
  guide,
  onSuccess,
}: SendToDinsidesModalProps) {
  const connection = useQuery({
    queryKey: ["dinsides", "connection"],
    queryFn: getDinsidesConnection,
    enabled: open,
    retry: false,
  });
  const active = connection.data?.connected === true && connection.data.status === "activa";
  const account = useQuery({
    queryKey: ["dinsides", "account"],
    queryFn: getDinsidesAccount,
    enabled: open && active,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const districts = useQuery({
    queryKey: ["dinsides", "districts"],
    queryFn: getDinsidesDistricts,
    enabled: open && active,
    staleTime: 30 * 60_000,
    retry: false,
  });
  const shipments = useDinsidesGuideShipments(guideOrderIds, open && active);
  const queryClient = useQueryClient();
  // Con varios pedidos se abre «Todos a la vez»; con uno solo, el formulario de siempre.
  const [mode, setMode] = useState<"todos" | "uno">(orders.length > 1 ? "todos" : "uno");
  const bulk = mode === "todos";

  // Al registrar, la guía de atrás se vuelve a leer y eso vuelve a montar este diálogo (se perdería el avance y el
  // resumen). Con «Todos a la vez» se avisa a la guía al cerrar; uno por uno avisa al instante, como siempre.
  const dirtyRef = useRef(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: dinsidesGuideShipmentsKey(guideOrderIds) });
    if (bulk) dirtyRef.current = true;
    else onSuccess?.();
  };
  const close = () => {
    if (dirtyRef.current) {
      dirtyRef.current = false;
      onSuccess?.();
    }
    onClose();
  };

  const refetchShipments = async () => (await shipments.refetch()).data;

  const loadError = account.error ?? districts.error ?? connection.error;
  const ready =
    connection.isFetched &&
    (!active || (account.isFetched && districts.isFetched && !shipments.isPending));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        className={cn(
          "max-h-[92vh] sm:max-w-4xl",
          bulk ? "flex flex-col gap-3 overflow-hidden sm:max-w-6xl" : "overflow-y-auto",
        )}
        // Un clic afuera no debe perder lo que se está llenando.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Registrar envíos en Dinsides</DialogTitle>
          <DialogDescription>
            {guide?.guideNumber ? `Guía ${guide.guideNumber} · ` : ""}
            {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}.{" "}
            {bulk
              ? "Revisa todos, corrige los que tengan error y regístralos juntos."
              : "Revisa y registra cada uno."}{" "}
            Al registrar, el número de Dinsides queda en la venta.
          </DialogDescription>
        </DialogHeader>

        {loadError && (
          <ErrorNotice
            error={toDinsidesUiError(loadError, "No se pudo leer la cuenta de Dinsides.")}
          />
        )}
        {!ready ? (
          <Skeleton className="h-64 w-full" />
        ) : !active ? (
          <p className="rounded-lg bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-300">
            La cuenta de Dinsides no está conectada. Conéctala en{" "}
            <Link href="/configuracion/integraciones/dinsides" className="font-semibold underline">
              Integraciones › Dinsides
            </Link>
            .
          </p>
        ) : account.data && districts.data && bulk ? (
          <DinsidesBulkRegister
            orders={orders}
            account={account.data}
            districts={districts.data}
            brand={connection.data?.selectedBrand ?? null}
            shipments={shipments.data}
            refetchShipments={refetchShipments}
            onChanged={refresh}
          />
        ) : account.data && districts.data ? (
          <div className="space-y-4">
            {orders.map((order) => (
              <DinsidesOrderRow
                key={order.id}
                order={order}
                account={account.data}
                districts={districts.data}
                brand={connection.data?.selectedBrand ?? null}
                existing={shipments.data?.get(order.id) ?? null}
                onChanged={refresh}
              />
            ))}
          </div>
        ) : null}

        <DialogFooter className="sm:justify-between">
          {ready && active && orders.length > 1 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMode(bulk ? "uno" : "todos")}
              data-testid="dins-mode-toggle"
            >
              {bulk ? "Ver uno por uno (agencia Shalom u otros casos)" : "Registrar todos a la vez"}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="outline" onClick={close}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface RowProps {
  order: OrderDetail;
  account: DinsidesAccount;
  districts: DinsidesDistrict[];
  brand: string | null;
  existing: DinsidesShipmentRow | null;
  onChanged: () => void;
}

function DinsidesOrderRow({ order, account, districts, brand, existing, onChanged }: RowProps) {
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelError, setLabelError] = useState<DinsidesUiError | null>(null);
  const live = existing && existing.status !== "anulado";

  const downloadLabel = async (code: string) => {
    setLabelBusy(true);
    setLabelError(null);
    try {
      openPdf(await getDinsidesLabel(code, "label", "a4_6"), `dinsides-${code}.pdf`);
    } catch (err) {
      setLabelError(toDinsidesUiError(err, "No se pudo obtener la etiqueta."));
    } finally {
      setLabelBusy(false);
    }
  };

  return (
    <section
      className="rounded-xl border p-4 dark:border-slate-700"
      data-testid={`dins-guide-order-${order.id}`}
    >
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Pedido {order.orderNumber}</p>
          <p className="text-xs text-muted-foreground">
            {order.customer?.fullName ?? "Sin cliente"}
            {order.customer?.district ? ` · ${order.customer.district}` : ""}
          </p>
        </div>
        {existing && (
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold">{existing.trackingCode}</span>
            <DinsidesStatusBadge status={existing.status} />
          </div>
        )}
      </header>

      {live ? (
        <div className="space-y-2">
          <ErrorNotice error={labelError} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadLabel(existing.trackingCode)}
            disabled={labelBusy}
          >
            {labelBusy ? "Descargando…" : "Etiqueta en PDF"}
          </Button>
        </div>
      ) : (
        <DinsidesShipmentForm
          bare
          account={account}
          districts={districts}
          brand={brand}
          draft={buildDinsidesDraft(order, districts)}
          onCreated={onChanged}
        />
      )}
    </section>
  );
}
