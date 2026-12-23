"use client";

/**
 * FEAT-40 F3 — escenario de la vista previa de etiquetas (mockup `.pv-stage` + `placeScaled`). Lo usan el editor y, en
 * F5, el modal de impresión.
 *
 * Cada hoja es un iframe con el documento de `labelDocument` (el mismo que se imprime) dibujado a su tamaño real en
 * píxeles CSS y achicado o agrandado con `transform: scale(k)` hasta el ancho disponible (como mucho ×1,6). El
 * contenedor de cada hoja mide lo que se ve escalado, para que el escenario reparta bien el espacio.
 *
 * Papel de alto automático (ticket): hasta que el documento carga, la hoja es cuadrada; al cargar toma el alto del
 * contenido. Se mide el `body`: el `scrollHeight` del `html` nunca baja del alto del iframe, así que un ticket más
 * corto que ancho seguiría cuadrado.
 *
 * El iframe lleva `sandbox="allow-same-origin"`: sin scripts (el documento ya viene escapado; es defensa en
 * profundidad) y el padre puede leer su alto.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { cn } from "@/lib/utils";
import type { PreviewSheet } from "./previewSheets";

/** Píxeles CSS por milímetro (96 dpi). */
export const MM_TO_PX = 96 / 25.4;

/** Nunca se agranda más que esto, aunque sobre lugar (una etiqueta chica no se ve gigante). */
const MAX_SCALE = 1.6;
/** Lugar para la leyenda debajo de la hoja. */
const CAPTION_PX = 14;
/**
 * Lo que la caja no le deja a la hoja: relleno (18 + 18), borde (1 + 1) y la barra vertical (16). La barra se descuenta
 * siempre, aunque no esté: si dependiera de verla, la hoja cambiaría de tamaño cada vez que aparece o se va.
 */
const STAGE_CHROME_PX = 54;

/** Caja del escenario sin el alto máximo (mapa visual de F3, `.pv-stage`), con los dos tonos de los cuadros por modo. */
const STAGE_BASE_CLASS =
  "flex min-h-[420px] flex-col items-center gap-3.5 overflow-auto rounded-xl border p-[18px] [--stage-a:#EEF3F3] [--stage-b:#F7FAFA] dark:[--stage-a:#1B1F1F] dark:[--stage-b:#232828]";
/** Fondo a cuadros y caja del escenario del editor: con alto máximo fijo, el escenario scrollea solo. */
export const PREVIEW_STAGE_CLASS = `${STAGE_BASE_CLASS} max-h-[calc(100vh-230px)]`;
export const PREVIEW_STAGE_STYLE: CSSProperties = {
  background: "repeating-conic-gradient(var(--stage-a) 0% 25%, var(--stage-b) 0% 50%) 50% / 18px 18px",
};

export interface LabelPreviewStageProps {
  sheets: PreviewSheet[];
  sheetMm: { w: number; h: number | null };
  /** Ancho máximo de cada hoja; si la caja es más angosta, la hoja se achica para entrar. */
  maxWidthPx: number;
  /**
   * Reemplaza el alto máximo fijo del editor (y puede pisar otras clases de la caja). El modal de impresión (F5) la
   * usa para que scrollee el cuerpo del modal y no cada lote. Sin ella, `PREVIEW_STAGE_CLASS`.
   */
  className?: string;
}

interface SheetFrameProps {
  index: number;
  sheet: PreviewSheet;
  sheetMm: { w: number; h: number | null };
  maxWidthPx: number;
}

function SheetFrame({ index, sheet, sheetMm, maxWidthPx }: SheetFrameProps) {
  const [contentPx, setContentPx] = useState<number | null>(null);
  const widthPx = sheetMm.w * MM_TO_PX;
  // Alto automático: cuadrada hasta que el documento carga y se sabe cuánto mide.
  const heightPx = sheetMm.h !== null ? sheetMm.h * MM_TO_PX : (contentPx ?? widthPx);
  const k = Math.min(MAX_SCALE, maxWidthPx / widthPx);

  const measure = (event: SyntheticEvent<HTMLIFrameElement>) => {
    if (sheetMm.h !== null) return;
    const height = event.currentTarget.contentDocument?.body?.scrollHeight ?? 0;
    if (height > 0) setContentPx(height);
  };

  return (
    <div
      data-sheet={index + 1}
      className="relative flex-none"
      style={{
        width: `${Math.round(widthPx * k)}px`,
        height: `${Math.round(heightPx * k) + (sheet.caption ? CAPTION_PX : 0)}px`,
      }}
    >
      <iframe
        title={`Vista previa de etiqueta ${index + 1}`}
        srcDoc={sheet.html}
        sandbox="allow-same-origin"
        scrolling="no"
        tabIndex={-1}
        onLoad={measure}
        className="pointer-events-none absolute left-0 top-0 border-0 bg-white"
        style={{
          width: `${widthPx}px`,
          height: `${heightPx}px`,
          transform: `scale(${k})`,
          transformOrigin: "0 0",
          boxShadow: "0 4px 18px rgba(0,0,0,.14)",
        }}
      />
      {sheet.caption && (
        <div className="absolute bottom-0 left-0 whitespace-nowrap text-[11px] font-medium leading-[14px] text-muted-foreground">
          {sheet.caption}
        </div>
      )}
    </div>
  );
}

export function LabelPreviewStage({ sheets, sheetMm, maxWidthPx, className }: LabelPreviewStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  // 0 = sin medir (jsdom, o la caja todavía oculta): vale el máximo.
  const [boxPx, setBoxPx] = useState(0);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setBoxPx(stage.offsetWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const sheetMaxPx = boxPx > STAGE_CHROME_PX ? Math.min(maxWidthPx, boxPx - STAGE_CHROME_PX) : maxWidthPx;

  return (
    <div
      ref={stageRef}
      className={className === undefined ? PREVIEW_STAGE_CLASS : cn(STAGE_BASE_CLASS, className)}
      style={PREVIEW_STAGE_STYLE}
    >
      {sheets.map((sheet, index) => (
        <SheetFrame key={index} index={index} sheet={sheet} sheetMm={sheetMm} maxWidthPx={sheetMaxPx} />
      ))}
    </div>
  );
}
