/**
 * FEAT-40 F3 — datos de prueba del editor de etiquetas. Solo tests: el frontend no guarda defaults.
 * Se arman sobre los de F2 (`defaultTemplate`, `templatesResponse`), que ya tienen los bloques,
 * campos y apagados por defecto de contratos §2 (y el polyfill de TextEncoder).
 */
import { defaultTemplate, templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import type { LabelPaperSize, LabelTemplate, LabelTemplatesResponse, LabelTipo } from "@/lib/order-labels/types";

/** Plantilla por defecto del tipo con id `t-<tipo>` (General en despacho, `is_default: true`). */
export const labelTemplateFixture = (tipo: LabelTipo, patch: Partial<LabelTemplate> = {}): LabelTemplate =>
  defaultTemplate(tipo, { id: `t-${tipo}`, ...patch });

/** Respuesta de `GET /label-templates` con los couriers `c-shalom` y `c-olva`; sin medidas propias salvo que se pasen. */
export const templatesResponseFixture = (
  patch: { variants?: LabelTemplate[]; paper_sizes?: LabelPaperSize[]; enabled?: boolean } = {},
): LabelTemplatesResponse =>
  templatesResponse({
    enabled: patch.enabled ?? true,
    picking: labelTemplateFixture("picking"),
    despacho: { general: labelTemplateFixture("despacho"), variants: patch.variants ?? [] },
    couriers: [{ id: "c-shalom", name: "Shalom" }, { id: "c-olva", name: "Olva Courier" }],
    paper_sizes: patch.paper_sizes ?? [],
  });
