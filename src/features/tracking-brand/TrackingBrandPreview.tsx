"use client";

import { initials, previewPalette, type TrackingLook } from "./trackingBrandLook";

/**
 * Vista previa de la página de seguimiento con la marca elegida. Datos de ejemplo: los textos de estado y pago
 * son los mismos para todas las empresas; solo cambian el fondo, el color, el logo y el nombre.
 */
export function TrackingBrandPreview({
  look,
  logoUrl,
  fallbackName,
}: {
  look: TrackingLook;
  logoUrl: string | null;
  fallbackName: string;
}) {
  const palette = previewPalette(look);
  const name = look.displayName.trim() || fallbackName || "Tu tienda";
  const steps = ["Pedido confirmado", "Preparando", "En camino", "Entregado"];
  const current = 2;
  return (
    <figure
      aria-label="Vista previa del rastreo"
      className="overflow-hidden rounded-2xl border shadow-sm"
      style={{ background: palette.background, color: palette.text }}
    >
      <div className="grid gap-3 p-4">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            // biome-ignore lint/performance/noImgElement: URL firmada externa, vista previa pequeña.
            <img
              src={logoUrl}
              alt={`Logo de ${name}`}
              className="h-10 w-10 rounded-lg object-contain"
              style={{ background: "#ffffff" }}
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-10 w-10 place-items-center rounded-lg text-sm font-bold"
              style={{ background: palette.accent, color: palette.onAccent }}
            >
              {initials(name)}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="text-xs" style={{ color: palette.muted }}>
              Seguimiento de pedido
            </p>
          </div>
        </div>
        <div
          className="grid gap-3 rounded-xl border p-3"
          style={{ background: palette.card, borderColor: palette.border }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs" style={{ color: palette.muted }}>
              Pedido ORD-0001
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-semibold"
              style={{ color: palette.accentText }}
            >
              En camino
            </span>
          </div>
          <ol className="grid gap-2">
            {steps.map((step, index) => (
              <li key={step} className="flex items-center gap-2 text-xs">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    background: index <= current ? palette.accent : "transparent",
                    border: `2px solid ${index <= current ? palette.accent : palette.border}`,
                  }}
                />
                <span style={{ color: index <= current ? palette.text : palette.muted }}>
                  {step}
                </span>
              </li>
            ))}
          </ol>
          <span
            className="rounded-lg px-3 py-2 text-center text-xs font-semibold"
            style={{ background: palette.accent, color: palette.onAccent }}
          >
            Pagar contraentrega
          </span>
        </div>
      </div>
      <figcaption className="sr-only">Ejemplo con datos ficticios.</figcaption>
    </figure>
  );
}
