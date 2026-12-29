"use client";

/**
 * FEAT-40 F3 — «Vista previa en vivo» del editor de etiquetas (mockup `.pv-card` y `preview`).
 *
 * - Pedido de ejemplo: hasta 5 pedidos recientes de la empresa (`/labels/sample-orders` + `/labels/payload`); sin
 *   pedidos, o si no se pudieron cargar, el ficticio ORD-158663 con la primera tienda de `company.stores` (el editor
 *   pone primero las comerciales) y, en F4, el courier de la variante (`sampleCourier`). La consulta va por empresa y
 *   no pide nada si la sesión ya es de otra: un cambio de empresa nunca muestra los pedidos de la anterior.
 * - Cálculo: 150 ms después del último cambio de plantilla, medidas, pedido o empresa, con el paginador y el medidor de
 *   F2 (la misma paginación que se imprime). Si el cálculo lanza, no queda ninguna hoja, «Imprimir prueba» se
 *   deshabilita y el indicador avisa en ámbar; el siguiente cálculo bueno lo repone. El medidor se crea y se libera en el mismo efecto: con StrictMode se
 *   vuelve a crear en vez de quedar liberado.
 * - `onSampleOrderChange` avisa el pedido elegido una vez por pedido (efecto sobre el pedido memorizado), no en cada
 *   recálculo: si no, quien lo guarda en su estado entraría en un bucle.
 * - «Imprimir prueba» imprime el documento de lo que se ve; se habilita con la primera paginación. Si el editor se
 *   cierra o la sesión cambia de empresa mientras se esperan imágenes y letras, no abre el diálogo.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Printer } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { orderLabelsKeys } from "@/hooks/useOrderLabels";
import { labelDocument } from "@/lib/order-labels/document";
import { enrichLabelOrder, type LabelCompanyContext, type LabelRenderOrder } from "@/lib/order-labels/enrich";
import { createIframeMeasurer } from "@/lib/order-labels/measure";
import { paginateLabel } from "@/lib/order-labels/paginator";
import { printLabelDocument } from "@/lib/order-labels/print";
import { labelSize, type LabelSize } from "@/lib/order-labels/sizes";
import { isBlockTextSize, type LabelOrder, type LabelPaperSize, type LabelTemplate, type LabelTipo } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { cn } from "@/lib/utils";
import { fetchLabelPayload, fetchLabelSampleOrderIds } from "@/services/orderLabelsService";
import { LabelPreviewStage, PREVIEW_STAGE_CLASS, PREVIEW_STAGE_STYLE } from "../LabelPreviewStage";
import { previewSheets, type PreviewSheet } from "../previewSheets";
import { fictitiousSampleOrder, sampleOrderLabel } from "./sampleOrder";

export interface LivePreviewProps {
  companyId: string;
  tipo: LabelTipo;
  template: LabelTemplate;
  paperSizes: LabelPaperSize[];
  company: LabelCompanyContext;
  subtitle: string;
  sampleCourier?: { id: string; name: string } | null;
  onSampleOrderChange?(order: LabelRenderOrder | null): void;
}

const RECOMPUTE_DELAY_MS = 150;
const SAMPLE_ORDERS_STALE_MS = 5 * 60_000;
const STAGE_MAX_WIDTH_PX = 400;

const LEGEND_FICTITIOUS = "Pedido de ejemplo con datos ficticios";
const LEGEND_LOAD_ERROR = "No pudimos cargar tus pedidos; se muestra uno de ejemplo.";
const LEGEND_REAL = "Pedido real de tu empresa: imprimir la prueba no cambia su estado.";
const PRINT_ERROR = "No se pudo abrir la impresión.";
const PREVIEW_ERROR = "No se pudo armar la vista previa. Revisa el diseño o elige otro pedido.";

const SMALL_BUTTON =
  "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] border bg-background px-[11px] py-1.5 text-[12.5px] font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45";

/** Lo que se ve en el escenario y lo que imprime «Imprimir prueba»: todo sale del mismo cálculo. */
interface PreviewResult {
  companyId: string;
  numero: string;
  template: LabelTemplate;
  size: LabelSize;
  pages: string[];
  overflow: boolean;
  sheets: PreviewSheet[];
  sheetMm: { w: number; h: number | null };
}

function sampleOrdersQuery(companyId: string) {
  return {
    queryKey: orderLabelsKeys.sampleOrders(companyId),
    // Los servicios toman la empresa de la sesión: si ya es otra que la de la clave, se corta sin pedir nada (lo que
    // llegara quedaría en la caché bajo la empresa anterior). Mismo criterio que el listado de plantillas de F2.
    queryFn: async (): Promise<LabelOrder[]> => {
      if (tokenStore.companyId() !== companyId) throw new Error("La sesión cambió de empresa");
      const ids = await fetchLabelSampleOrderIds();
      return ids.length ? fetchLabelPayload(ids) : [];
    },
    staleTime: SAMPLE_ORDERS_STALE_MS,
  };
}

function PreviewErrorIndicator() {
  return (
    <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-amber-600 dark:text-amber-400">
      <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
      {PREVIEW_ERROR}
    </span>
  );
}

function FitIndicator({ pages, overflow, enlarged = false }: { pages: number; overflow: boolean; enlarged?: boolean }) {
  const ok = !overflow && pages <= 1;
  const text = overflow
    ? `El contenido no entra. Desactiva campos o usa un tamaño mayor.${enlarged ? " También puedes bajar el «Tamaño del texto» de algún bloque." : ""}`
    : pages > 1
      ? `Este pedido ocupa ${pages} etiquetas (con continuación)`
      : "Entra en 1 etiqueta";
  const Icon = ok ? Check : AlertTriangle;
  return (
    <span className={cn("flex items-center gap-1.5 text-[12.5px] font-medium", ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {text}
    </span>
  );
}

export function LivePreview({
  companyId,
  tipo,
  template,
  paperSizes,
  company,
  subtitle,
  sampleCourier,
  onSampleOrderChange,
}: LivePreviewProps) {
  const query = useQuery(sampleOrdersQuery(companyId));
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const firstStoreId = company.stores?.[0]?.id ?? null;
  const courierId = sampleCourier?.id ?? null;
  const courierName = sampleCourier?.name ?? null;
  const fictitious = useMemo(
    () => fictitiousSampleOrder(firstStoreId, courierId !== null && courierName !== null ? { id: courierId, name: courierName } : null),
    [firstStoreId, courierId, courierName],
  );

  // Con datos, aunque una recarga posterior falle (React Query los conserva): no se vuelve al ficticio por eso.
  const realOrders = query.data ?? [];
  const usingReal = realOrders.length > 0;
  const options = usingReal ? realOrders : [fictitious];
  // Mientras carga no hay pedido elegido: no se calcula ni se imprime.
  const pedido = query.isPending ? null : (options.find((o) => o.id === selectedId) ?? options[0]);

  const order = useMemo(
    () => (pedido ? enrichLabelOrder(pedido, company, process.env.NEXT_PUBLIC_LANDING_URL ?? "") : null),
    [pedido, company],
  );

  // Un aviso por pedido: el efecto depende solo del pedido memorizado. La función se lee de un ref para que un
  // callback nuevo en cada render del padre no cuente como cambio. El null inicial no se avisa (no había pedido).
  const notifyRef = useRef(onSampleOrderChange);
  useEffect(() => {
    notifyRef.current = onSampleOrderChange;
  }, [onSampleOrderChange]);
  const notifiedRef = useRef<LabelRenderOrder | null>(null);
  useEffect(() => {
    if (notifiedRef.current === order) return;
    notifiedRef.current = order;
    notifyRef.current?.(order);
  }, [order]);

  // m1: crear y liberar en el mismo efecto. Si se creara en useRef/useMemo, StrictMode lo liberaría y no volvería a crearlo.
  const measurerRef = useRef<ReturnType<typeof createIframeMeasurer> | null>(null);
  useEffect(() => {
    const measurer = createIframeMeasurer();
    measurerRef.current = measurer;
    return () => {
      if (measurerRef.current === measurer) measurerRef.current = null;
      measurer.dispose();
    };
  }, []);

  const [result, setResult] = useState<PreviewResult | null>(null);
  const [failedCompanyId, setFailedCompanyId] = useState<string | null>(null);
  useEffect(() => {
    if (!order) return;
    const timer = setTimeout(() => {
      const measurer = measurerRef.current;
      if (!measurer) return;
      // Un diseño o un pedido que el motor no puede armar no debe romper la pantalla ni dejar la vista anterior (y
      // «Imprimir prueba») como si fuera la de ahora: se borra el resultado y se avisa.
      try {
        const size = labelSize(template, paperSizes);
        const { pages, overflow } = paginateLabel(tipo, template, order, size, measurer);
        const { sheets, sheetMm } = previewSheets(template, size, pages, `Vista previa · ${order.numero}`);
        setResult({ companyId, numero: order.numero, template, size, pages, overflow, sheets, sheetMm });
        setFailedCompanyId(null);
      } catch {
        setResult(null);
        setFailedCompanyId(companyId);
      }
    }, RECOMPUTE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [companyId, order, paperSizes, template, tipo]);

  // Lo calculado para otra empresa no se muestra ni se imprime (hasta el primer cálculo de la nueva).
  const shown = result !== null && result.companyId === companyId ? result : null;
  const failed = failedCompanyId === companyId;

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [printing, setPrinting] = useState(false);
  const printingRef = useRef(false);
  const printTest = async () => {
    if (!shown || printingRef.current) return;
    printingRef.current = true;
    setPrinting(true);
    try {
      const html = labelDocument(shown.pages, shown.template, shown.size, `Prueba · ${shown.numero}`);
      // Se consulta justo antes de abrir el diálogo, después de esperar imágenes y letras.
      await printLabelDocument(html, { shouldPrint: () => mountedRef.current && tokenStore.companyId() === companyId });
    } catch {
      if (mountedRef.current) toast.error(PRINT_ERROR);
    } finally {
      printingRef.current = false;
      if (mountedRef.current) setPrinting(false);
    }
  };

  const legend = query.isPending ? null : usingReal ? LEGEND_REAL : query.isError ? LEGEND_LOAD_ERROR : LEGEND_FICTITIOUS;

  return (
    <Card className="gap-0 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold">Vista previa en vivo</div>
          <div className="text-xs text-muted-foreground">{subtitle}</div>
        </div>
        <button type="button" onClick={printTest} disabled={!shown || printing} className={SMALL_BUTTON}>
          <Printer className="size-4" aria-hidden="true" />
          Imprimir prueba
        </button>
      </div>

      <div className="mb-2.5 flex items-center gap-2.5">
        {pedido ? (
          <select
            aria-label="Pedido para la vista previa"
            value={pedido.id}
            onChange={(event) => setSelectedId(event.target.value)}
            className="w-full rounded-[9px] border bg-background px-2.5 py-2 text-[13px]"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {sampleOrderLabel(o)}
              </option>
            ))}
          </select>
        ) : (
          <Skeleton className="h-[38px] w-full rounded-[9px]" />
        )}
      </div>

      {shown ? (
        <LabelPreviewStage sheets={shown.sheets} sheetMm={shown.sheetMm} maxWidthPx={STAGE_MAX_WIDTH_PX} />
      ) : (
        <div className={PREVIEW_STAGE_CLASS} style={PREVIEW_STAGE_STYLE}>
          <Skeleton className="h-[380px] w-[260px] rounded-none bg-white/70 dark:bg-white/20" />
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-3">
        <div aria-live="polite">
          {shown && <FitIndicator pages={shown.pages.length} overflow={shown.overflow} enlarged={shown.template.config.blocks.some((b) => isBlockTextSize(b.size))} />}
          {!shown && failed && <PreviewErrorIndicator />}
        </div>
        {legend && <span className="text-right text-[11.5px] text-muted-foreground">{legend}</span>}
      </div>
    </Card>
  );
}
