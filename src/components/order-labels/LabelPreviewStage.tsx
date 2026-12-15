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
import { useState, type CSSProperties, type SyntheticEvent } from "react";
import type { PreviewSheet } from "./previewSheets";

/** Píxeles CSS por milímetro (96 dpi). */
export const MM_TO_PX = 96 / 25.4;

/** Nunca se agranda más que esto, aunque sobre lugar (una etiqueta chica no se ve gigante). */
const MAX_SCALE = 1.6;
/** Lugar para la leyenda debajo de la hoja. */
const CAPTION_PX = 14;

/** Fondo a cuadros y caja del escenario (mapa visual de F3, `.pv-stage`). */
export const PREVIEW_STAGE_CLASS =
  "flex min-h-[420px] max-h-[calc(100vh-230px)] flex-col items-center gap-3.5 overflow-auto rounded-xl border p-[18px]";
export const PREVIEW_STAGE_STYLE: CSSProperties = {
  background: "repeating-conic-gradient(#EEF3F3 0% 25%, #F7FAFA 0% 50%) 50% / 18px 18px",
};

export interface LabelPreviewStageProps {
  sheets: PreviewSheet[];
  sheetMm: { w: number; h: number | null };
  maxWidthPx: number;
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

export function LabelPreviewStage({ sheets, sheetMm, maxWidthPx }: LabelPreviewStageProps) {
  return (
    <div className={PREVIEW_STAGE_CLASS} style={PREVIEW_STAGE_STYLE}>
      {sheets.map((sheet, index) => (
        <SheetFrame key={index} index={index} sheet={sheet} sheetMm={sheetMm} maxWidthPx={maxWidthPx} />
      ))}
    </div>
  );
}
