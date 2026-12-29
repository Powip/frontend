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
 * - Debajo de cada hoja, «i de N» (mockup L834): cuenta todas las hojas de la pestaña, de todos los lotes, aunque la
 *   vista previa de un lote esté recortada.
 * - Un botón por lote. Mientras uno imprime, todos quedan deshabilitados (un clic = una impresión), también «Marcar como
 *   PREPARADO»: la confirmación se abre sola al terminar de imprimir.
 * - No imprime fuera de su sesión (rulings P2(b) y P2(f)): `current()` (montado y `isCurrent` del anfitrión) se mira
 *   antes de imprimir y se pasa como `shouldPrint`, que `printLabelDocument` consulta justo antes de `print()`.
 * - «Editar plantilla» (solo administradores) cierra el modal y lleva al editor, en la pestaña actual y, en Despacho,
 *   con el courier de la plantilla del primer lote si es una variante (m8: regla del mockup, «primer pedido»). En
 *   Despacho queda deshabilitado hasta que los lotes estén listos: antes no se sabe si el primero usa una variante.
 * - Aviso de papel (design §11): la primera vez que la empresa abre el modal en este navegador, hasta «Entendido».
 * - Abrir, cambiar de pestaña o cerrar no cambia el estado de ningún pedido. Los ganchos de estado (plan-F5 Tarea 3,
 *   contratos §10) se llaman SOLO al imprimir un lote de picking; en Despacho solo se imprime. Cada pedido pasa por
 *   cada gancho a lo sumo una vez por apertura (los conjuntos viven en refs y mueren con el modal). Reciben los ids
 *   como los tiene la pantalla (`OrderLabelRef.id`), en el orden del lote:
 *   - `beforePrint` antes de imprimir, con los pedidos del lote que todavía no pasaron; `false` o un error → no se
 *     imprime y esos pedidos se pueden reintentar.
 *   - `afterPrint` después de imprimir, con los que todavía no pasaron.
 *   - `afterPrintConfirm`: después de imprimir se abre el paso «¿Marcar como PREPARADO?» con los impresos
 *     sin confirmar. «Sí» los confirma; si ya se imprimieron todos los
 *     lotes de picking cierra el modal, si no vuelve a la vista previa para el otro lote. «Volver» no cambia nada, y
 *     cerrar con impresos sin confirmar lo avisa. Mientras confirma no se puede cerrar ni volver.
 *   `current()` se vuelve a mirar después de cada espera (P2(f): una impresión cortada por `shouldPrint` también se
 *   cumple) y antes de `afterPrintConfirm` (P2(b)): si dio `false`, no se llama ningún gancho más. Si dio `false` con el
 *   modal todavía montado (al pulsar «Imprimir» o «Sí, marcar como PREPARADO», o después de una espera: `beforePrint`,
 *   aunque haya dado false, la impresión que cortó `shouldPrint` o que falló, `afterPrint`, o un `afterPrintConfirm` que
 *   falló), se avisa («Los pedidos cambiaron…») y se cierra por el camino normal, en vez de dejar un clic sin efecto o
 *   un paso salteado en silencio. Desmontado no se avisa nada. Cerrar así suelta el pedido del anfitrión: su reapertura
 *   al terminar la recarga ya no lo vuelve a abrir.
 *   Cerrar mientras `beforePrint` espera no imprime ni llama `afterPrint`, aunque la pantalla ya haya cambiado el
 *   estado (como F0; preflight m4, aceptado).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, Loader2, Package, Printer, Settings, Truck } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import type { BuiltLabelGroup } from "@/lib/order-labels/build";
import { labelDocument } from "@/lib/order-labels/document";
import { MAX_PAGES } from "@/lib/order-labels/paginator";
import { printLabelDocument } from "@/lib/order-labels/print";
import { idKey } from "@/lib/order-labels/resolve";
import { isBlockTextSize, type LabelTipo } from "@/lib/order-labels/types";
import { cn } from "@/lib/utils";
import { LabelPreviewStage } from "./LabelPreviewStage";
import { markPaperNoticeSeen, paperNoticeSeen } from "./paperNotice";
import { numberSheets, previewSheets } from "./previewSheets";
import type { OrderLabelPrintRequest, OrderLabelRef } from "./types";
import { useBuiltLabels } from "./useBuiltLabels";

/** Hojas que muestra la vista previa de cada lote (decisión 2 del plan F5). */
export const PREVIEW_SHEET_LIMIT = 12;

export interface OrderLabelPrintDialogProps extends OrderLabelPrintRequest {
  onClose: () => void;
  /** Cada vez que el usuario cambia de pestaña (`useOrderLabelPrint` la expone como `currentTab()`). */
  onTabChange?: (tab: LabelTipo) => void;
}

/** Ancho de cada hoja en el escenario (mockup: `placeScaled(…, 330)`). */
const STAGE_MAX_WIDTH_PX = 330;
/** Sin el alto máximo del editor: scrollea el cuerpo del modal, no cada lote (mockup: `max-height:none;min-height:300px`). */
const STAGE_CLASS = "min-h-[300px]";
const PRINT_ERROR = "No se pudo abrir la impresión.";
const CONFIRM_ERROR = "No se pudieron actualizar los estados. Reintenta.";
const CLOSED_UNCONFIRMED = "Vista previa cerrada. Los estados no fueron modificados.";
const STALE_ORDERS = "Los pedidos cambiaron. Vuelve a abrir la vista previa para imprimir.";
const EDITOR_PATH = "/configuracion/etiquetas";

/** Los ids de `ids` que no están en `done`, sin repetir y en el mismo orden. */
function notIn(ids: string[], done: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => {
    const key = idKey(id);
    if (done.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function addAll(set: Set<string>, ids: string[]) {
  for (const id of ids) set.add(idKey(id));
}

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
      ? `no entra en ${group.name} aunque se divida en ${MAX_PAGES} etiquetas`
      : `no entra en una etiqueta de ${group.name}`;
  // Si la plantilla de este grupo agranda el texto de algún bloque que se imprime, también se puede bajar ese tamaño.
  const enlarged = group.template.config.blocks.some((b) => b.on !== false && isBlockTextSize(b.size));
  const hint = enlarged ? ' También puedes bajar el «Tamaño del texto» de algún bloque.' : "";
  return `${which} ${where}. Se imprime cortado: desactiva campos o usa un papel más grande.${hint}`;
}

function editTemplateHref(tipo: LabelTipo, groups: BuiltLabelGroup[] | null): string {
  const courierId = tipo === "despacho" ? (groups?.[0]?.template.courier_id ?? null) : null;
  return `${EDITOR_PATH}?tab=${tipo}${courierId ? `&courier=${encodeURIComponent(courierId)}` : ""}`;
}

export function OrderLabelPrintDialog(props: OrderLabelPrintDialogProps) {
  const { orders, initialTab, onClose, onTabChange, beforePrint, afterPrint, afterPrintConfirm } = props;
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

  // Ganchos: por qué pedidos ya pasó cada uno en esta apertura (ids en minúsculas). Duran lo que dura el modal.
  const beforeDoneRef = useRef(new Set<string>());
  const afterDoneRef = useRef(new Set<string>());
  const confirmedRef = useRef(new Set<string>());
  /** Lotes de picking impresos (`group.key`) y todos los lotes de picking, para cerrar al confirmar el último. */
  const printedKeysRef = useRef(new Set<string>());
  const pickingKeysRef = useRef<string[]>([]);
  /** Impresos sin confirmar, como los tiene la pantalla y en el orden en que se imprimieron. */
  const [pendingConfirm, setPendingConfirm] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Como `printingRef`: dos clics en «Sí» antes de que se pinte el botón deshabilitado confirman una vez. */
  const confirmingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);

  // Sin `localStorage` (o si falla) cuenta como no visto: el aviso sale igual.
  const [noticeSeen, setNoticeSeen] = useState(() => companyId === null || paperNoticeSeen(companyId));

  const refsByKey = useMemo(() => new Map(orders.map((o) => [idKey(o.id), o])), [orders]);
  /** Los ids de un lote como los tiene la pantalla (el servidor puede devolverlos en minúsculas). */
  const screenIds = (group: BuiltLabelGroup) => group.orderIds.map((id) => refsByKey.get(idKey(id))?.id ?? id);

  // m6(c): mientras se confirma no se cierra (ni «Cerrar», ni la X, ni Escape, ni un clic afuera).
  const close = () => {
    if (confirmingRef.current) return;
    if (pendingConfirm.length > 0) toast.info(CLOSED_UNCONFIRMED);
    onClose();
  };

  // La pantalla ya no es la de esta vista previa (`isCurrent` dio false): un clic que no hiciera nada se vería roto, así
  // que se avisa y se cierra por el camino normal. Ya desmontado no hay nada que avisar.
  const closeStale = () => {
    if (!mountedRef.current) return;
    toast.info(STALE_ORDERS);
    close();
  };

  const singleOrderNumber = orders.length === 1 ? orders[0].orderNumber : null;
  const previews = useMemo(() => {
    const built = (groups ?? []).map((group) => ({
      group,
      ...previewSheets(group.template, group.size, group.labels, documentTitle(tab, singleOrderNumber, group)),
    }));
    // «i de N» sobre todas las hojas de la pestaña, antes de recortar: un lote recortado no corre la cuenta del siguiente.
    const numbered = numberSheets(built.map((b) => b.sheets));
    // m14: se arman todas (es HTML, barato) y se recorta a las primeras; el aviso cuenta el total de hojas.
    return built.map(({ group, sheetMm }, i) => ({
      group,
      sheets: numbered[i].slice(0, PREVIEW_SHEET_LIMIT),
      totalSheets: numbered[i].length,
      sheetMm,
    }));
  }, [groups, tab, singleOrderNumber]);

  const printGroup = async (group: BuiltLabelGroup) => {
    if (printingRef.current) return;
    if (!current()) {
      closeStale();
      return;
    }
    printingRef.current = true;
    setPrinting(true);
    // m6(a): pase lo que pase con los ganchos, el candado se suelta.
    try {
      const picking = tab === "picking";
      const ids = picking ? screenIds(group) : [];

      if (picking && beforePrint) {
        const pending = notIn(ids, beforeDoneRef.current);
        if (pending.length > 0) {
          let ok = false;
          try {
            ok = (await beforePrint(pending)) === true;
          } catch (error) {
            console.error("No se pudo preparar el cambio de estado antes de imprimir", error);
          }
          // Cerrado o con otra sesión mientras esperaba: no se imprime (m4). Montado y con la pantalla ya recargada, se
          // avisa y se cierra, también si `beforePrint` dio false por eso (p. ej. el comprobante: su PATCH se hizo y
          // devuelve false sin avisar). `false` con la pantalla vigente: la pantalla ya avisó.
          if (!ok) {
            if (!current()) closeStale();
            return;
          }
          if (!current()) {
            closeStale();
            return;
          }
          addAll(beforeDoneRef.current, pending);
        }
      }

      try {
        const html = labelDocument(group.labels, group.template, group.size, documentTitle(tab, singleOrderNumber, group));
        await printLabelDocument(html, { shouldPrint: current });
      } catch {
        // Con otra sesión no se avisa del error de una impresión que ya no es de esta pantalla, sino que los pedidos
        // cambiaron (cerrado: nada).
        if (current()) toast.error(PRINT_ERROR);
        else closeStale();
        return;
      }

      // P2(f): la promesa también se cumple si `shouldPrint` cortó la impresión; sin sesión, ningún gancho más.
      if (!current()) {
        closeStale();
        return;
      }
      if (!picking) return;
      printedKeysRef.current.add(group.key);
      pickingKeysRef.current = (groups ?? []).map((g) => g.key);

      if (afterPrint) {
        const pending = notIn(ids, afterDoneRef.current);
        if (pending.length > 0) {
          // Se marca antes de esperar: un segundo lote o una reimpresión no repite el PATCH aunque este falle.
          addAll(afterDoneRef.current, pending);
          try {
            await afterPrint(pending);
          } catch (error) {
            console.error("No se pudo actualizar el estado después de imprimir", error);
          }
          if (!current()) {
            closeStale();
            return;
          }
        }
      }

      if (afterPrintConfirm) {
        const toConfirm = notIn(ids, confirmedRef.current);
        if (toConfirm.length > 0) {
          setPendingConfirm((prev) => [...prev, ...notIn(toConfirm, new Set(prev.map(idKey)))]);
          setConfirmOpen(true);
        }
      }
    } finally {
      printingRef.current = false;
      if (mountedRef.current) setPrinting(false);
    }
  };

  const backToPreview = () => {
    if (confirmingRef.current) return;
    setConfirmOpen(false);
  };

  const confirmPrinted = async () => {
    if (confirmingRef.current || !afterPrintConfirm) return;
    // P2(b): con otra sesión no se cambia ningún estado.
    if (!current()) {
      closeStale();
      return;
    }
    const ids = pendingConfirm;
    if (ids.length === 0) return;
    confirmingRef.current = true;
    setConfirming(true);
    let ok = false;
    try {
      await afterPrintConfirm(ids);
      ok = true;
    } catch (error) {
      // m6(b): se queda en la confirmación, con el botón habilitado, para reintentar con los mismos pedidos.
      console.error("No se pudieron marcar los pedidos como PREPARADO", error);
      if (current()) toast.error(CONFIRM_ERROR);
    } finally {
      confirmingRef.current = false;
      if (mountedRef.current) setConfirming(false);
    }
    // Falló con otra sesión: no se pide reintentar algo que ya no es de esta pantalla; se avisa y se cierra.
    if (!ok && !current()) closeStale();
    if (!ok || !mountedRef.current) return;
    addAll(confirmedRef.current, ids);
    setPendingConfirm((prev) => notIn(prev, confirmedRef.current));
    const pickingKeys = pickingKeysRef.current;
    if (pickingKeys.length > 0 && pickingKeys.every((key) => printedKeysRef.current.has(key))) onClose();
    else setConfirmOpen(false);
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
  const confirmCount = pendingConfirm.length;

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className={cn("flex max-h-[90vh] flex-col", confirmOpen ? "sm:max-w-lg" : "sm:max-w-4xl")}>
        {confirmOpen ? (
          <DialogHeader>
            <DialogTitle>¿Marcar como PREPARADO?</DialogTitle>
            <DialogDescription>Confirma solo si las etiquetas se imprimieron o se guardaron como PDF.</DialogDescription>
          </DialogHeader>
        ) : (
          <DialogHeader>
            <DialogTitle>Vista previa de etiquetas</DialogTitle>
            <DialogDescription>{subtitle}</DialogDescription>
          </DialogHeader>
        )}

        {confirmOpen && (
          <section aria-label="Confirmar cambio de estado" className="space-y-3">
            <div className="rounded-md border p-3">
              <p className="mb-2 text-sm font-medium">
                {`${confirmCount} ${confirmCount === 1 ? "pedido cambiará" : "pedidos cambiarán"} a PREPARADO`}
              </p>
              <ul aria-label="Pedidos a actualizar" className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {pendingConfirm.map((id) => (
                  <li key={id} className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
                    {refsByKey.get(idKey(id))?.orderNumber ?? id}
                  </li>
                ))}
              </ul>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Si vuelves o cierras sin confirmar, ningún pedido cambia de estado.
            </p>
          </section>
        )}

        {/* Oculta (no desmontada) durante la confirmación: al volver no se recarga. */}
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (value !== "picking" && value !== "despacho") return;
            setTab(value);
            onTabChange?.(value);
          }}
          className={cn("min-h-0 flex-1 gap-3", confirmOpen && "hidden")}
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
            {canEditTemplates &&
              (tab === "despacho" && groups === null ? (
                // Mientras se genera (o si falló) no se sabe la plantilla del primer lote: no lleva a la General por error.
                <Button variant="ghost" size="sm" disabled>
                  <Settings aria-hidden="true" />
                  Editar plantilla
                </Button>
              ) : (
                <Button asChild variant="ghost" size="sm">
                  <Link href={editTemplateHref(tab, groups)} onClick={close} title="Abre Configuración → Etiquetas e impresión">
                    <Settings aria-hidden="true" />
                    Editar plantilla
                  </Link>
                </Button>
              ))}
          </div>

          {noticeSize !== null && (
            <Alert role="status" className="border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
              <Info aria-hidden="true" />
              <AlertDescription className="text-sky-900 dark:text-sky-200">
                <p>{`Las etiquetas ahora salen en ${noticeSize}. Configura en tu impresora el mismo tamaño o cámbialo en Configuración → Etiquetas e impresión.`}</p>
                <Button variant="outline" size="sm" className="mt-1 dark:border-sky-700 dark:text-sky-200" onClick={dismissNotice}>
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
                  <Alert className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                    <AlertTriangle aria-hidden="true" />
                    <AlertDescription className="text-amber-800 dark:text-amber-300">{overflowMessage(tab, group, orders)}</AlertDescription>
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

        {confirmOpen ? (
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={backToPreview} disabled={confirming}>
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
              Volver
            </Button>
            <Button onClick={() => void confirmPrinted()} disabled={confirming}>
              {confirming ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Actualizando...
                </>
              ) : (
                "Sí, marcar como PREPARADO"
              )}
            </Button>
          </DialogFooter>
        ) : (
          <DialogFooter className="flex-wrap sm:items-center sm:justify-between">
            <span className="text-[12.5px] text-muted-foreground">{sizeInfo}</span>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={close}>
                Cerrar
              </Button>
              {confirmCount > 0 && (
                <Button variant="secondary" disabled={printing} onClick={() => setConfirmOpen(true)}>
                  <CheckCircle2 aria-hidden="true" />
                  Marcar como PREPARADO
                </Button>
              )}
              {groups?.map((group) => (
                <Button key={group.key} disabled={printing} onClick={() => void printGroup(group)}>
                  <Printer aria-hidden="true" />
                  {groups.length > 1 ? `Imprimir lote ${group.name} (${group.labels.length})` : "Imprimir / Guardar PDF"}
                </Button>
              ))}
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
