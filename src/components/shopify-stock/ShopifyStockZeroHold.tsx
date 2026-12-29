"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { formatDateTime } from "@/lib/shopifyStock";
import { acknowledgeShopifyStockZeros, type ShopifyStockShop } from "@/services/shopifyStockService";

// Fix 5.3 de «Powip manda» — cuando una corrida bajaría a 0 más productos de los que Powip publica solo,
// esos ceros quedan retenidos (el resto del stock sí se publica). Un administrador revisa el reporte y
// confirma: la próxima corrida (cada hora) los publica. La confirmación vale una vez y 24 horas.

interface Props {
  shop: ShopifyStockShop;
  isAdmin: boolean;
  onOpenReport: () => void;
  onConfirmed: () => void;
}

/** Igual que `STOCK_ZERO_ACK_HOURS` en ms-integrations: pasado este tiempo la confirmación ya no vale. */
export const STOCK_ZERO_ACK_HOURS = 24;

/** La confirmación sigue vigente (no venció) y cubre los `held` ceros retenidos. */
export function zeroAckActive(shop: ShopifyStockShop, held: number, now: number = Date.now()): boolean {
  if (!shop.stockZeroAckAt) return false;
  const at = new Date(shop.stockZeroAckAt).getTime();
  if (!Number.isFinite(at) || now - at > STOCK_ZERO_ACK_HOURS * 3_600_000) return false;
  return Number(shop.stockZeroAckCount ?? 0) >= held;
}

/** Ceros retenidos por la última corrida powip (no por un reporte a pedido, que nunca escribe). */
export function heldZeroOf(shop: ShopifyStockShop): number {
  const run = shop.zeroHoldRun;
  if (shop.stockMode !== "powip" || !run) return 0;
  const held = Number(run.heldZero ?? 0);
  return Number.isFinite(held) && held > 0 ? held : 0;
}

export default function ShopifyStockZeroHold({ shop, isAdmin, onOpenReport, onConfirmed }: Props) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const held = heldZeroOf(shop);
  if (held === 0 || !shop.zeroHoldRun) return null;

  // Una confirmación vencida (más de 24 h sin corrida que la use) ya no vale: se puede confirmar otra vez.
  const confirmed = zeroAckActive(shop, held);
  const runId = shop.zeroHoldRun.id;

  const confirm = async () => {
    setSaving(true);
    try {
      await acknowledgeShopifyStockZeros(shop.id, runId);
      toast.success(`Listo: los ${held} productos se ponen en 0 en Shopify en la próxima corrida (cada hora).`);
      setOpen(false);
      onConfirmed();
    } catch (error) {
      toast.error(warehouseErrorMessage(error, "No se pudo confirmar. Inténtalo de nuevo."));
      setOpen(false);
      onConfirmed();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="alert"
      data-testid={`shopify-stock-zero-hold-${shop.id}`}
      className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
    >
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {held === 1 ? "1 producto bajaría a 0 en Shopify" : `${held} productos bajarían a 0 en Shopify`}
      </p>
      <p>
        Son más de los que Powip pone en 0 sin preguntar, así que los dejamos como están en Shopify. El resto del stock sí
        se publicó. Revisa en el reporte que de verdad no tengas stock de esos productos.
      </p>
      {confirmed ? (
        <p className="font-medium">
          Confirmado {formatDateTime(shop.stockZeroAckAt ?? null)}: se ponen en 0 en la próxima corrida (cada hora).
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button size="sm" variant="outline" onClick={onOpenReport}>
          Ver reporte
        </Button>
        {isAdmin && !confirmed ? (
          <Button size="sm" className="bg-[#4C2FB5] text-white hover:bg-[#3E2694]" onClick={() => setOpen(true)}>
            Publicar los ceros
          </Button>
        ) : null}
        {!isAdmin && !confirmed ? (
          <span className="text-xs">Un administrador de la empresa tiene que confirmarlo.</span>
        ) : null}
      </div>

      <AlertDialog open={open} onOpenChange={(next) => (!saving ? setOpen(next) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Poner {held} productos en 0 en Shopify?</AlertDialogTitle>
            <AlertDialogDescription>
              En la próxima corrida (cada hora) Powip pondrá en 0 en {shop.shopUrl} los {held} productos del reporte: ya no
              se podrán comprar en Shopify hasta que cargues stock en Powip. Si aparecen más productos en 0 que estos,
              se vuelven a retener y te preguntamos otra vez.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <Button className="gap-2 bg-[#4C2FB5] text-white hover:bg-[#3E2694]" disabled={saving} onClick={() => void confirm()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Sí, publicar los ceros
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
