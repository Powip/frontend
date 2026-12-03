"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { fetchTrackingKeyViews, type TrackingKeyView } from "@/lib/shippingKeyAccess";
import { useShippingKeyGate } from "@/hooks/useShippingKeyGate";

export const TRACKING_KEY_VIEWS_NOTICE =
  "Cada fila es una apertura del link de rastreo del cliente que mostró la clave secreta. Si el navegador tenía sesión de Powip, se guarda la cuenta; si no, queda como anónimo.";

/**
 * Registro de visitas al link del cliente. Solo el dueño del negocio lo ve: para los demás no se pinta nada
 * (y el servidor responde 403 si alguien llama al endpoint directo).
 */
export function TrackingKeyViewsDialog({ orderId, orderNumber }: { orderId?: string; orderNumber?: string }) {
  const { isOwner } = useShippingKeyGate();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<TrackingKeyView[] | null>(null);
  const [error, setError] = useState(false);

  if (!isOwner) return null;

  const openDialog = async () => {
    setOpen(true);
    setRows(null);
    setError(false);
    try {
      setRows(await fetchTrackingKeyViews(orderId));
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <div className="mt-1 block">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 gap-1 px-1.5 text-[10px] leading-tight"
        title="Quién abrió el link de rastreo y vio la clave"
        onClick={openDialog}
      >
        <Eye className="h-3 w-3 shrink-0" />
        <span className="truncate">Visitas al link</span>
      </Button>
      </div>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="sm:max-w-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Visitas al link de rastreo{orderNumber ? ` · ${orderNumber}` : ""}</AlertDialogTitle>
            <AlertDialogDescription>{TRACKING_KEY_VIEWS_NOTICE}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-72 overflow-auto text-xs" data-testid="tracking-key-views">
            {error ? (
              <p className="text-destructive">No se pudo cargar el registro.</p>
            ) : rows === null ? (
              <p className="text-muted-foreground">Cargando…</p>
            ) : rows.length === 0 ? (
              <p className="text-muted-foreground">Nadie ha abierto el link con la clave.</p>
            ) : (
              <table className="w-full text-left">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Fecha</th>
                    <th className="py-1 pr-2 font-medium">Cuenta</th>
                    {!orderId && <th className="py-1 pr-2 font-medium">Pedido</th>}
                    <th className="py-1 pr-2 font-medium">IP</th>
                    <th className="py-1 font-medium">Navegador</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="py-1 pr-2 whitespace-nowrap">{new Date(r.createdAt).toLocaleString("es-PE")}</td>
                      <td className="py-1 pr-2">{r.userEmail ?? "Anónimo"}</td>
                      {!orderId && <td className="py-1 pr-2">{r.orderNumber}</td>}
                      <td className="py-1 pr-2">{r.ip ?? "—"}</td>
                      <td className="py-1 max-w-[16rem] truncate" title={r.userAgent ?? undefined}>{r.userAgent ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cerrar</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
