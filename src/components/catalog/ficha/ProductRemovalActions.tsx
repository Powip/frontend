"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BUSINESS_STOCK_KEY } from "@/lib/inventory/stockCache";
import { apiErrorInfo } from "@/lib/catalog/catalogPayloads";
import ProductRetirementPanel, { hasStockLeft, releasableOrders } from "@/components/catalog/ficha/ProductRetirementPanel";
import {
  checkProductRemoval,
  checkProductRetirement,
  deleteProduct,
  reasonsFromConflict,
  retireProduct,
  setProductArchived,
  type ProductRemovalCheck,
  type ProductRetirementCheck,
  type RemovalReason,
} from "@/services/productRemovalService";

type Step =
  | { kind: "checking" }
  | { kind: "ready"; check: ProductRemovalCheck; notice?: string; retirement?: ProductRetirementCheck | null; retirementFailed?: boolean }
  | { kind: "error"; message: string };

/** Lista de motivos que impiden borrar («Pedidos o ventas (3)»). */
export function RemovalReasons({ reasons }: { reasons: RemovalReason[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {reasons.map((reason) => (
        <li key={reason.key}>
          {reason.label} <span className="text-muted-foreground">({reason.count})</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Item 235 — «Eliminar producto» en la cabecera de la ficha. Antes de borrar pregunta al backend si el producto
 * tiene datos: sin ninguno se borra por completo (producto, variantes y su ítem de stock vacío); con ventas, compras,
 * stock, movimientos, unidades con serie o IMEI o historial de precios se ofrece archivarlo (queda Inactivo).
 * Si al producto con historial le queda stock, se ofrece darlo de baja y archivarlo de una vez: un pedido con pagos o en
 * camino lo impide, y los que no tienen pagos se liberan solo si el usuario lo confirma.
 * Un producto archivado muestra «Reactivar».
 */
export default function ProductRemovalActions({
  productId,
  productName,
  archived,
  variantCount,
}: {
  productId: string;
  productName: string;
  archived: boolean;
  variantCount: number;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "checking" });
  const [busy, setBusy] = useState<null | "delete" | "archive" | "restore" | "retire">(null);
  const [confirmed, setConfirmed] = useState(false);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["catalog-product"] });
    void queryClient.invalidateQueries({ queryKey: ["business-product-catalog"] });
    void queryClient.invalidateQueries({ queryKey: [BUSINESS_STOCK_KEY] });
  };

  // El stock es un agregado: si no se puede revisar, igual se puede archivar.
  const readRetirement = async () => {
    try {
      return { retirement: await checkProductRetirement(productId) };
    } catch {
      return { retirementFailed: true };
    }
  };

  const runCheck = async () => {
    setStep({ kind: "checking" });
    setConfirmed(false);
    try {
      const check = await checkProductRemoval(productId);
      setStep({ kind: "ready", check, ...(check.mode === "archive" ? await readRetirement() : {}) });
    } catch (error) {
      setStep({ kind: "error", message: apiErrorInfo(error, "No pudimos revisar el historial del producto.").message });
    }
  };

  const openDialog = () => {
    setOpen(true);
    void runCheck();
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await deleteProduct(productId);
      toast.success(`«${productName}» se eliminó.`);
      setOpen(false);
      refresh();
      router.push("/productos");
    } catch (error) {
      const reasons = reasonsFromConflict(error);
      // 409 sin motivos: otra persona usó el producto mientras se borraba; la base no cambió nada.
      if (reasons) {
        setStep({
          kind: "ready",
          check: { mode: "archive", reasons, archived },
          notice: reasons.length ? undefined : apiErrorInfo(error, "El producto cambió mientras lo eliminábamos. No se cambió nada.").message,
          ...(await readRetirement()),
        });
      }
      else toast.error(apiErrorInfo(error, "No se pudo eliminar el producto.").message);
    } finally {
      setBusy(null);
    }
  };

  const changeArchived = async (next: boolean) => {
    setBusy(next ? "archive" : "restore");
    try {
      await setProductArchived(productId, next);
      toast.success(next ? `«${productName}» quedó archivado.` : `«${productName}» está activo otra vez.`);
      setOpen(false);
      refresh();
    } catch (error) {
      toast.error(apiErrorInfo(error, next ? "No se pudo archivar el producto." : "No se pudo reactivar el producto.").message);
    } finally {
      setBusy(null);
    }
  };

  const retirement = step.kind === "ready" && step.check.mode === "archive" && hasStockLeft(step.retirement ?? null) ? step.retirement! : null;
  const toRelease = retirement ? releasableOrders(retirement) : [];
  // El motivo «stock» cuenta ítems, no unidades: con el detalle real a la vista, sobra.
  const reasons = step.kind === "ready" ? step.check.reasons.filter((reason) => !(retirement && reason.key === "stock")) : [];
  const isArchived = archived || (step.kind === "ready" && step.check.archived);

  const retire = async () => {
    setBusy("retire");
    try {
      const { pendingApproval } = await retireProduct(productId, toRelease.map((order) => order.orderId));
      if (pendingApproval) toast.info(`«${productName}» quedó archivado. Su stock sale cuando el Administrador apruebe el ajuste.`);
      else toast.success(`«${productName}» quedó archivado y sin stock.`);
      setOpen(false);
      refresh();
    } catch (error) {
      toast.error(apiErrorInfo(error, "No se pudo dar de baja el stock.").message);
      refresh();
      await runCheck();
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {archived ? (
        <Button variant="outline" disabled={busy !== null} onClick={() => void changeArchived(false)}>
          {busy === "restore" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          Reactivar
        </Button>
      ) : null}
      <Button variant="outline" className="text-red-700 hover:text-red-800" onClick={openDialog}>
        <Trash2 className="mr-2 h-4 w-4" />
        Eliminar producto
      </Button>
      <Dialog open={open} onOpenChange={(next) => (busy ? null : setOpen(next))}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Eliminar «{productName}»</DialogTitle>
            <DialogDescription>
              {step.kind === "checking" ? "Revisando si el producto tiene ventas, compras, stock u otros datos..." : null}
              {step.kind === "error" ? step.message : null}
              {step.kind === "ready" && step.check.mode === "delete"
                ? `No tiene ventas, compras, stock, movimientos ni otros datos. Se borrará por completo${variantCount > 1 ? ` con sus ${variantCount} variantes` : ""}. Esto no se puede deshacer.`
                : null}
              {step.kind === "ready" && step.check.mode === "archive"
                ? "No se puede eliminar porque tiene datos guardados. Borrarlo dejaría esos registros sin su producto."
                : null}
            </DialogDescription>
          </DialogHeader>
          {step.kind === "checking" ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Revisando...
            </p>
          ) : null}
          {step.kind === "ready" && step.check.mode === "delete" && step.check.externalSource === "shopify" ? (
            <p className="rounded-lg border bg-muted/40 p-3 text-sm">
              Sigue publicado en Shopify: allá no se borra nada. POWIP deja de traerlo, y solo vuelve al catálogo si llega una venta suya.
            </p>
          ) : null}
          {step.kind === "ready" && step.check.mode === "archive" ? (
            <div className="space-y-3">
              {step.notice ? (
                <p role="alert" className="text-sm">
                  {step.notice}
                </p>
              ) : null}
              {reasons.length ? (
                <div>
                  <p className="mb-1 text-sm font-medium">Tiene:</p>
                  <RemovalReasons reasons={reasons} />
                </div>
              ) : null}
              {retirement ? <ProductRetirementPanel check={retirement} confirmed={confirmed} onConfirm={setConfirmed} disabled={busy !== null} /> : null}
              {step.retirementFailed ? <p className="text-sm">No pudimos revisar el stock que le queda. Puedes archivarlo igual; su stock no cambia.</p> : null}
              <p className="text-sm text-muted-foreground">
                {isArchived
                  ? "Ya está archivado: no aparece al vender y su historial se conserva."
                  : "Archívalo: deja de aparecer en Productos, en Inventario y al vender, y se conserva su historial. Puedes reactivarlo cuando quieras."}
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={busy !== null} onClick={() => setOpen(false)}>
              {step.kind === "ready" && step.check.mode === "archive" && isArchived ? "Cerrar" : "Cancelar"}
            </Button>
            {step.kind === "error" ? (
              <Button variant="outline" onClick={() => void runCheck()}>
                Reintentar
              </Button>
            ) : null}
            {step.kind === "ready" && step.check.mode === "delete" ? (
              <Button variant="destructive" disabled={busy !== null} onClick={() => void remove()}>
                {busy === "delete" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                Eliminar para siempre
              </Button>
            ) : null}
            {step.kind === "ready" && step.check.mode === "archive" && !isArchived ? (
              <Button variant={retirement?.canRetire ? "outline" : "default"} disabled={busy !== null} onClick={() => void changeArchived(true)}>
                {busy === "archive" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}
                {retirement?.canRetire ? "Solo archivar" : "Archivar producto"}
              </Button>
            ) : null}
            {retirement?.canRetire ? (
              <Button variant="destructive" disabled={busy !== null || (toRelease.length > 0 && !confirmed)} onClick={() => void retire()}>
                {busy === "retire" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                {isArchived ? "Dar de baja el stock" : "Dar de baja el stock y archivar"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
