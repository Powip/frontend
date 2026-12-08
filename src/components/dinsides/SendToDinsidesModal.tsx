"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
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

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: dinsidesGuideShipmentsKey(guideOrderIds) });
    onSuccess?.();
  };

  const loadError = account.error ?? districts.error ?? connection.error;
  const ready =
    connection.isFetched &&
    (!active || (account.isFetched && districts.isFetched && !shipments.isPending));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-4xl"
        // Un clic afuera no debe perder lo que se está llenando.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Registrar envíos en Dinsides</DialogTitle>
          <DialogDescription>
            {guide?.guideNumber ? `Guía ${guide.guideNumber} · ` : ""}
            {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}. Revisa y registra cada
            uno: al registrar, el número de Dinsides queda en la venta.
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

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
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
