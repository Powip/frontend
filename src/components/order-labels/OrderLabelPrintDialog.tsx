"use client";

/**
 * FEAT-40 F5 — modal «Vista previa de etiquetas» (mockup `#ovPrint` + `renderPP`/`goEditFromPrint`/`printFromModal`,
 * contratos §8, plan-F5 Tarea 2). Montado = abierto: quien lo usa lo monta para abrirlo y lo desmonta en `onClose`.
 *
 * - Pestañas Picking y Despacho; cada una arma sus lotes con `useBuiltLabels` (un lote por papel). Lo que se ve es el
 *   documento que se imprime: las hojas salen de `previewSheets` (F3, que usa `labelDocument` de F2) y se dibujan con
 *   `LabelPreviewStage`. Cada lote se titula e imprime con `group.size` / `group.name`, nunca con `template.size`
 *   (puede ser el uuid de una medida borrada; nota de F2/T11).
 * - La vista previa muestra como mucho `PREVIEW_SHEET_LIMIT` hojas por lote (un lote de 100 pedidos no monta 100
 *   iframes); la impresión lleva todas.
 * - Un botón por lote. Mientras uno imprime, todos quedan deshabilitados (un clic = una impresión).
 * - No imprime fuera de su sesión (rulings P2(b) y P2(f)): `current()` (montado y `isCurrent` del anfitrión) se mira
 *   antes de imprimir y se pasa como `shouldPrint`, que `printLabelDocument` consulta justo antes de `print()`.
 * - «Editar plantilla» (solo administradores) cierra el modal y lleva al editor, en la pestaña actual y, en Despacho,
 *   con el courier de la plantilla del primer lote si es una variante (m8: regla del mockup, «primer pedido»).
 * - Aviso de papel (design §11): la primera vez que la empresa abre el modal en este navegador, hasta «Entendido».
 * - Abrir, cambiar de pestaña o cerrar no cambia el estado de ningún pedido. Los ganchos de estado llegan en la
 *   Tarea 3.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Info, Loader2, Package, Printer, Settings, Truck } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import type { BuiltLabelGroup } from "@/lib/order-labels/build";
import { labelDocument } from "@/lib/order-labels/document";
import { printLabelDocument } from "@/lib/order-labels/print";
import type { LabelTipo } from "@/lib/order-labels/types";
import { LabelPreviewStage } from "./LabelPreviewStage";
import { markPaperNoticeSeen, paperNoticeSeen } from "./paperNotice";
import { previewSheets } from "./previewSheets";
import type { OrderLabelPrintRequest, OrderLabelRef } from "./types";
import { useBuiltLabels } from "./useBuiltLabels";

/** Hojas que muestra la vista previa de cada lote (decisión 2 del plan F5). */
export const PREVIEW_SHEET_LIMIT = 12;

export interface OrderLabelPrintDialogProps extends OrderLabelPrintRequest {
  onClose: () => void;
}

/** Ancho de cada hoja en el escenario (mockup: `placeScaled(…, 330)`). */
const STAGE_MAX_WIDTH_PX = 330;
/** Sin el alto máximo del editor: scrollea el cuerpo del modal, no cada lote (mockup: `max-height:none;min-height:300px`). */
const STAGE_CLASS = "min-h-[300px]";
/** Hasta cuántas etiquetas reparte el paginador un pedido de picking (`MAX_PAGES` de `paginator.ts`). */
const PICKING_MAX_PAGES = 6;
const PRINT_ERROR = "No se pudo abrir la impresión.";
const EDITOR_PATH = "/configuracion/etiquetas";

/** Los ids pueden volver del servidor en minúsculas: se comparan sin distinguirlas (como `useBuiltLabels`). */
const idKey = (id: string) => id.trim().toLowerCase();

/** Título del documento (y de la ventana de impresión): el mismo en la vista previa y al imprimir. */
function documentTitle(tipo: LabelTipo, singleOrderNumber: string | null, group: BuiltLabelGroup): string {
  return singleOrderNumber !== null ? `Etiqueta ${tipo} - ${singleOrderNumber}` : `Etiquetas ${tipo} - ${group.name}`;
}

/** Aviso de un lote con pedidos que no entran en su papel: se imprimen igual, cortados. */
function overflowMessage(tipo: LabelTipo, group: BuiltLabelGroup, orders: OrderLabelRef[]): string {
  const numbers = new Map(orders.map((o) => [idKey(o.id), o.orderNumber]));
  const which = group.overflowOrderIds.map((id) => numbers.get(idKey(id)) ?? id).join(", ");
  const where =
    tipo === "picking"
      ? `no entra en ${group.name} aunque se divida en ${PICKING_MAX_PAGES} etiquetas`
      : `no entra en una etiqueta de ${group.name}`;
  return `${which} ${where}. Se imprime cortado: desactiva campos o usa un papel más grande.`;
}

function editTemplateHref(tipo: LabelTipo, groups: BuiltLabelGroup[] | null): string {
  const courierId = tipo === "despacho" ? (groups?.[0]?.template.courier_id ?? null) : null;
  return `${EDITOR_PATH}?tab=${tipo}${courierId ? `&courier=${encodeURIComponent(courierId)}` : ""}`;
}

export function OrderLabelPrintDialog(props: OrderLabelPrintDialogProps) {
  const { orders, initialTab, onClose } = props;
  const { auth } = useAuth();
  const canEditTemplates = hasAdminAccess(auth?.user?.role);
  const companyId = auth?.company?.id ?? null;

  const [tab, setTab] = useState<LabelTipo>(initialTab);
  const { state, retry } = useBuiltLabels(orders, tab);
  const groups = state.status === "ready" ? state.groups : null;

  // P2(b)/(f): el modal solo imprime mientras está montado y el anfitrión dice que sigue siendo su sesión.
  const mountedRef = useRef(false);
  const isCurrentRef = useRef(props.isCurrent);
  useEffect(() => {
    isCurrentRef.current = props.isCurrent;
  });
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const current = useCallback(() => mountedRef.current && (isCurrentRef.current?.() ?? true), []);

  /** En un ref además del estado: un segundo clic antes de que se pinte el botón deshabilitado tampoco imprime. */
  const printingRef = useRef(false);
  const [printing, setPrinting] = useState(false);

  // Sin `localStorage` (o si falla) cuenta como no visto: el aviso sale igual.
  const [noticeSeen, setNoticeSeen] = useState(() => companyId === null || paperNoticeSeen(companyId));

  const close = () => onClose();

  const singleOrderNumber = orders.length === 1 ? orders[0].orderNumber : null;
  const previews = useMemo(
    () =>
      (groups ?? []).map((group) => {
        const { sheets, sheetMm } = previewSheets(group.template, group.size, group.labels, documentTitle(tab, singleOrderNumber, group));
        // m14: se arman todas (es HTML, barato) y se recorta a las primeras; el aviso cuenta el total de hojas.
        return { group, sheets: sheets.slice(0, PREVIEW_SHEET_LIMIT), totalSheets: sheets.length, sheetMm };
      }),
    [groups, tab, singleOrderNumber],
  );

  const printGroup = async (group: BuiltLabelGroup) => {
    if (printingRef.current || !current()) return;
    printingRef.current = true;
    setPrinting(true);
    try {
      const html = labelDocument(group.labels, group.template, group.size, documentTitle(tab, singleOrderNumber, group));
      await printLabelDocument(html, { shouldPrint: current });
    } catch {
      // Cerrado o con otra sesión: no se avisa nada de una impresión que ya no es de esta pantalla.
      if (current()) toast.error(PRINT_ERROR);
    } finally {
      printingRef.current = false;
      if (mountedRef.current) setPrinting(false);
    }
  };

  const dismissNotice = () => {
    if (companyId !== null) markPaperNoticeSeen(companyId);
    setNoticeSeen(true);
  };

  const labelCount = groups?.reduce((n, g) => n + g.labels.length, 0) ?? null;
  const subtitle =
    `${orders.length} pedido(s) · ${labelCount !== null ? `${labelCount} etiqueta(s)` : "etiquetas"} de ${tab}. ` +
    "Lo que ves aquí es exactamente lo que se imprime. Abrir o cerrar esta vista no cambia el estado de los pedidos.";
  const sizeInfo =
    groups && groups.length > 0
      ? `Tamaño: ${groups.map((g) => g.name).join(" / ")}${groups.length > 1 ? " · un lote por tamaño de papel" : ""}`
      : "";
  const noticeSize = !noticeSeen && groups && groups.length > 0 ? groups[0].name : null;
  const multiple = previews.length > 1;

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Vista previa de etiquetas</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value === "picking" || value === "despacho") setTab(value);
          }}
          className="min-h-0 flex-1 gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="picking">
                <Package aria-hidden="true" />
                Picking
              </TabsTrigger>
              <TabsTrigger value="despacho">
                <Truck aria-hidden="true" />
                Despacho
              </TabsTrigger>
            </TabsList>
            {canEditTemplates && (
              <Button asChild variant="ghost" size="sm">
                <Link href={editTemplateHref(tab, groups)} onClick={close}>
                  <Settings aria-hidden="true" />
                  Editar plantilla
                </Link>
              </Button>
            )}
          </div>

          {noticeSize !== null && (
            <Alert role="status" className="border-sky-200 bg-sky-50 text-sky-900">
              <Info aria-hidden="true" />
              <AlertDescription className="text-sky-900">
                <p>{`Las etiquetas ahora salen en ${noticeSize}. Configura en tu impresora el mismo tamaño o cámbialo en Configuración → Etiquetas e impresión.`}</p>
                <Button variant="outline" size="sm" className="mt-1" onClick={dismissNotice}>
                  Entendido
                </Button>
              </AlertDescription>
            </Alert>
          )}

          <TabsContent value={tab} className="min-h-0 space-y-5 overflow-y-auto pr-1">
            {state.status === "loading" && (
              <div className="flex min-h-[300px] items-center justify-center gap-2 text-sm text-muted-foreground" aria-live="polite">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{`Generando etiquetas… ${state.done} de ${state.total}`}</span>
              </div>
            )}

            {state.status === "error" && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" />
                <AlertDescription>
                  <p>{state.message}</p>
                  <Button variant="outline" size="sm" className="mt-1" onClick={() => retry()}>
                    Reintentar
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {previews.map(({ group, sheets, totalSheets, sheetMm }) => (
              <section key={group.key} className="space-y-2.5">
                {multiple && <h3 className="text-sm font-semibold">{`${group.name} · ${group.labels.length} etiqueta(s)`}</h3>}
                {group.overflowOrderIds.length > 0 && (
                  <Alert className="border-amber-200 bg-amber-50 text-amber-800">
                    <AlertTriangle aria-hidden="true" />
                    <AlertDescription className="text-amber-800">{overflowMessage(tab, group, orders)}</AlertDescription>
                  </Alert>
                )}
                {totalSheets > sheets.length && (
                  <p className="text-[12.5px] text-muted-foreground">
                    {`Vista previa de las primeras ${sheets.length} hojas de ${totalSheets}. Se imprimen todas.`}
                  </p>
                )}
                <LabelPreviewStage sheets={sheets} sheetMm={sheetMm} maxWidthPx={STAGE_MAX_WIDTH_PX} className={STAGE_CLASS} />
              </section>
            ))}
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex-wrap sm:items-center sm:justify-between">
          <span className="text-[12.5px] text-muted-foreground">{sizeInfo}</span>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={close}>
              Cerrar
            </Button>
            {groups?.map((group) => (
              <Button key={group.key} disabled={printing} onClick={() => void printGroup(group)}>
                <Printer aria-hidden="true" />
                {groups.length > 1 ? `Imprimir lote ${group.name} (${group.labels.length})` : "Imprimir / Guardar PDF"}
              </Button>
            ))}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
