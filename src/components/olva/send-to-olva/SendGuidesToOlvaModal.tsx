"use client";

import { useMemo, useState } from "react";
import type { ShippingGuide } from "@/components/modals/GuideDetailsModal";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { OlvaAlreadyShippedNotice } from "./components/OlvaAlreadyShippedNotice";
import { OlvaBulkBody } from "./components/OlvaBulkBody";
import { useOlvaBulkActiveShipments } from "./hooks/use-olva-bulk-active-shipments";
import { useOlvaBulkOrders } from "./hooks/use-olva-bulk-orders";
import { isOlvaBulkEligibleOrder, toOlvaBulkGuideByOrder } from "./utils/olva-bulk-eligibility";
import { toOlvaCourierByOrder } from "./utils/olva-card-defaults";

interface SendGuidesToOlvaModalProps {
  open: boolean;
  /**
   * The guides as they were when the modal was opened (with only the orders to send). With `courierId`, the card of
   * that courier preloads the package and the origin (FEAT-39 T6); without it, the rows start as always.
   */
  guides: readonly (Pick<ShippingGuide, "id" | "orderIds"> &
    Partial<Pick<ShippingGuide, "courierId">>)[];
  companyId?: string;
  onClose: () => void;
  /** Called as soon as Olva registered something, so the list can refresh behind the modal. */
  onSuccess?: () => void;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Registers the orders of several guides in Olva. The container only decides what to show: it
 * reads the orders and their existing shipments, then hands over to `OlvaBulkBody`.
 */
export default function SendGuidesToOlvaModal({
  open,
  guides,
  companyId,
  onClose,
  onSuccess,
}: SendGuidesToOlvaModalProps) {
  const [isBusy, setIsBusy] = useState(false);
  const guideIdByOrder = useMemo(() => toOlvaBulkGuideByOrder(guides), [guides]);
  const courierIdByOrder = useMemo(
    () => toOlvaCourierByOrder(guides, guideIdByOrder),
    [guides, guideIdByOrder],
  );
  const orderIds = useMemo(() => [...guideIdByOrder.keys()], [guideIdByOrder]);
  const guideIds = useMemo(() => guides.map(({ id }) => id), [guides]);
  const orders = useOlvaBulkOrders({ open, companyId, orderIds });
  const { activeByOrder, isSettled } = useOlvaBulkActiveShipments(guideIds, open);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isBusy && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-5xl"
        // A stray click outside must not throw away a half-filled lot
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Registrar varias guías en Olva</DialogTitle>
          <DialogDescription>
            {plural(orderIds.length, "pedido", "pedidos")} de{" "}
            {plural(guides.length, "guía", "guías")}
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <Content
            orders={orders}
            isSettled={isSettled}
            activeByOrder={activeByOrder}
            guideIdByOrder={guideIdByOrder}
            courierIdByOrder={courierIdByOrder}
            companyId={companyId}
            onClose={onClose}
            onSuccess={onSuccess}
            onBusyChange={setIsBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface ContentProps {
  orders: ReturnType<typeof useOlvaBulkOrders>;
  isSettled: boolean;
  activeByOrder: ReturnType<typeof useOlvaBulkActiveShipments>["activeByOrder"];
  guideIdByOrder: ReadonlyMap<string, string>;
  courierIdByOrder: ReadonlyMap<string, string>;
  companyId?: string;
  onClose: () => void;
  onSuccess?: () => void;
  onBusyChange: (isBusy: boolean) => void;
}

function Content({
  orders,
  isSettled,
  activeByOrder,
  guideIdByOrder,
  courierIdByOrder,
  companyId,
  onClose,
  onSuccess,
  onBusyChange,
}: ContentProps) {
  // Latched: later refetches (they follow every registration) must not unmount the form or the
  // results, whatever they answer
  const [loaded, setLoaded] = useState<LoadedData | null>(null);

  if (!loaded && orders.data && isSettled) {
    setLoaded({ orders: orders.data, active: activeByOrder });
  }

  if (loaded) {
    return (
      <LoadedContent
        loaded={loaded}
        guideIdByOrder={guideIdByOrder}
        courierIdByOrder={courierIdByOrder}
        companyId={companyId}
        onClose={onClose}
        onSuccess={onSuccess}
        onBusyChange={onBusyChange}
      />
    );
  }

  if (orders.isError) {
    return (
      <div className="grid gap-4">
        <Alert variant="destructive">
          <AlertDescription>No se pudieron cargar los pedidos de las guías.</AlertDescription>
        </Alert>
        <Button type="button" className="justify-self-end" onClick={() => void orders.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }

  return <Skeleton className="h-64 w-full" />;
}

interface LoadedData {
  orders: NonNullable<ContentProps["orders"]["data"]>;
  active: ContentProps["activeByOrder"];
}

interface LoadedContentProps extends Omit<ContentProps, "orders" | "isSettled" | "activeByOrder"> {
  loaded: LoadedData;
}

function LoadedContent({
  loaded: { orders, active },
  guideIdByOrder,
  courierIdByOrder,
  companyId,
  onClose,
  onSuccess,
  onBusyChange,
}: LoadedContentProps) {
  const { sendable, left } = useMemo(() => {
    const pending = orders.filter((order) => !active.has(order.id));

    return {
      sendable: pending.filter(isOlvaBulkEligibleOrder),
      left: pending.filter((order) => !isOlvaBulkEligibleOrder(order)),
    };
  }, [orders, active]);

  return (
    <div className="grid gap-4">
      <OlvaAlreadyShippedNotice orders={orders} shipments={active} />
      {left.length > 0 ? (
        <Alert>
          <AlertDescription>
            No se incluyen por estar despachados, entregados o con guía del courier:{" "}
            {left.map((order) => order.orderNumber).join(", ")}.
          </AlertDescription>
        </Alert>
      ) : null}
      {sendable.length > 0 ? (
        <OlvaBulkBody
          orders={sendable}
          guideIdByOrder={guideIdByOrder}
          courierIdByOrder={courierIdByOrder}
          companyId={companyId}
          onClose={onClose}
          onSuccess={onSuccess}
          onBusyChange={onBusyChange}
        />
      ) : (
        <>
          <Alert>
            <AlertDescription>
              No hay pedidos por registrar en Olva en estas guías.
            </AlertDescription>
          </Alert>
          <Button type="button" className="justify-self-end" onClick={onClose}>
            Cerrar
          </Button>
        </>
      )}
    </div>
  );
}
