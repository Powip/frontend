/**
 * FEAT-40 F3 — estado del editor de etiquetas (design §12): todo cambio (plantillas, medidas, logos, imágenes) queda
 * en el borrador hasta «Guardar cambios».
 *
 * - Siembra `draft` y `saved` desde el listado de plantillas: la primera vez siempre; en cada recarga (foco de ventana,
 *   invalidación) solo si no hay cambios sin guardar, así una recarga no pisa el borrador.
 * - El borrador es de la empresa con la que se sembró: si la sesión pasa a otra, se descartan borrador, foto guardada,
 *   fallos y archivos preparados (aunque hubiera cambios) y se vuelve a sembrar con los datos de la nueva. Un guardado
 *   o unos defaults que llegan después del cambio no se aplican.
 * - «Guardar» corre una sola secuencia a la vez (`saveEditor`) con la API de la empresa sembrada.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useLabelTemplates } from "@/hooks/useOrderLabels";
import type { LabelTemplate, LabelTemplatesResponse } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { createLabelEditorApi, fetchLabelDefaults } from "@/services/orderLabelsService";
import { editorStateFrom, isDirty, withTemplate, type EditorState, type EditorTarget } from "./editorState";
import { saveEditor, type SaveFailure } from "./saveEditor";
import { restoredTemplate } from "./templateEdits";

export interface LabelEditor {
  status: "loading" | "error" | "disabled" | "ready";
  retry(): void;
  data: LabelTemplatesResponse | undefined;
  draft: EditorState | null;
  saved: EditorState | null;
  dirty: boolean;
  saving: boolean;
  failures: SaveFailure[];
  update(target: EditorTarget, edit: (t: LabelTemplate) => LabelTemplate): void;
  updateState(edit: (s: EditorState) => EditorState): void;   // medidas, variantes, logos
  stageFile(previewUrl: string, blob: Blob): void;             // archivo a subir al guardar
  restore(target: EditorTarget): Promise<void>;
  save(): Promise<void>;
}

/** Borrador, foto guardada y fallos del último guardado, junto con la empresa para la que se sembraron. */
interface Seeded {
  companyId: string;
  draft: EditorState;
  saved: EditorState;
  failures: SaveFailure[];
}

const NO_FAILURES: SaveFailure[] = [];
const TEMPLATES_PREFIX = ["order-labels", "templates"];   // todas las empresas: la clave de F2 termina en el id
const DEFAULTS_KEY = ["order-labels", "defaults"];         // los de POWIP, iguales para toda empresa (contratos §6.3)

const SAVED = "Plantillas guardadas. Se usan desde la próxima impresión.";
const PARTIAL = "No se guardó todo. Revisa el detalle arriba.";
const BROKEN = "No se pudieron guardar los cambios. Intenta de nuevo.";
const RESTORED = "Plantilla restaurada. Guarda para aplicarla.";
const DEFAULTS_FAILED = "No se pudo cargar el diseño predeterminado.";   // siempre este texto (rulings R2)

/** Tiendas cuyo logo guardado cambió con el guardado. */
const changedLogos = (before: Record<string, string | null>, after: Record<string, string | null>): string[] =>
  Object.keys(after).filter((storeId) => (before[storeId] ?? null) !== after[storeId]);

export function useLabelEditor(): LabelEditor {
  const { auth, updateCompany } = useAuth();
  const company = auth?.company ?? null;
  const companyId = company?.id ?? null;
  const { data, dataUpdatedAt, isPending, isError, refetch } = useLabelTemplates();
  const queryClient = useQueryClient();

  const [seeded, setSeeded] = useState<Seeded | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);                       // candado de «Guardar» (dos clics en el mismo render)
  const filesRef = useRef(new Map<string, Blob>());      // data: URL de la vista previa → archivo a subir; no es estado
  const companyRef = useRef(company);                    // la empresa de la sesión, para después de un await
  const seededForRef = useRef<string | null>(null);      // empresa del borrador actual
  const generationRef = useRef(0);                       // sube cada vez que el borrador pasa a otra empresa

  useEffect(() => {
    companyRef.current = company;
  }, [company]);

  // Solo sobre la empresa y el listado: si las tiendas de la sesión cambian (p. ej. `updateCompany` tras guardar un
  // logo) no se vuelve a sembrar con un listado que todavía no trae lo guardado.
  useEffect(() => {
    if (seededForRef.current !== companyId) {
      seededForRef.current = companyId;
      generationRef.current += 1;
      filesRef.current = new Map();
      setSeeded(null);
    }
    if (!companyId || !data) return;
    const fresh = editorStateFrom(data, companyRef.current?.stores ?? []);
    setSeeded((prev) =>
      prev && prev.companyId === companyId && isDirty(prev.draft, prev.saved)
        ? prev
        : { companyId, draft: fresh, saved: fresh, failures: NO_FAILURES },
    );
  }, [companyId, data, dataUpdatedAt]);

  // Entre el cambio de empresa y el efecto que vuelve a sembrar, el borrador anterior no se muestra.
  const current = seeded && seeded.companyId === companyId ? seeded : null;
  const draft = current?.draft ?? null;
  const saved = current?.saved ?? null;
  const failures = current?.failures ?? NO_FAILURES;
  const dirty = useMemo(() => (draft && saved ? isDirty(draft, saved) : false), [draft, saved]);

  let status: LabelEditor["status"];
  if (!companyId || isPending) status = "loading";
  else if (isError && !data) status = "error";   // una recarga que falla conserva los datos: el editor sigue
  else if (!data) status = "loading";
  else if (data.enabled === false) status = "disabled";
  else status = draft ? "ready" : "loading";

  /** La sesión sigue en la empresa del borrador y el borrador no pasó a otra empresa entre medio. */
  const stillOn = useCallback(
    (seededFor: string, generation: number) =>
      generationRef.current === generation && tokenStore.companyId() === seededFor && companyRef.current?.id === seededFor,
    [],
  );

  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const updateState = useCallback((edit: (s: EditorState) => EditorState) => {
    setSeeded((prev) => {
      if (!prev) return prev;
      const next = edit(prev.draft);
      return next === prev.draft ? prev : { ...prev, draft: next };
    });
  }, []);

  const update = useCallback(
    (target: EditorTarget, edit: (t: LabelTemplate) => LabelTemplate) => updateState((s) => withTemplate(s, target, edit)),
    [updateState],
  );

  const stageFile = useCallback((previewUrl: string, blob: Blob) => {
    filesRef.current.set(previewUrl, blob);
  }, []);

  const restore = useCallback(
    async (target: EditorTarget) => {
      if (!current) return;
      const seededFor = current.companyId;
      const generation = generationRef.current;
      if (!stillOn(seededFor, generation)) return;
      let defaults: Awaited<ReturnType<typeof fetchLabelDefaults>>;
      try {
        defaults = await queryClient.fetchQuery({ queryKey: DEFAULTS_KEY, queryFn: () => fetchLabelDefaults(), staleTime: Infinity });
      } catch {
        if (stillOn(seededFor, generation)) toast.error(DEFAULTS_FAILED);
        return;
      }
      if (!stillOn(seededFor, generation)) return;
      const base = target.tab === "picking" ? defaults.picking : defaults.despacho;
      setSeeded((prev) =>
        prev && prev.companyId === seededFor
          ? { ...prev, draft: withTemplate(prev.draft, target, (t) => restoredTemplate(t, base)) }
          : prev,
      );
      toast.success(RESTORED);
    },
    [current, queryClient, stillOn],
  );

  const save = useCallback(async () => {
    if (!current || !dirty || savingRef.current) return;
    const seededFor = current.companyId;
    const generation = generationRef.current;
    if (!stillOn(seededFor, generation)) return;
    savingRef.current = true;
    setSaving(true);
    const stores = company?.stores ?? [];
    const couriers = data?.couriers ?? [];
    try {
      const result = await saveEditor(current.draft, current.saved, {
        api: createLabelEditorApi(seededFor),
        files: filesRef.current,
        storeName: (id) => stores.find((s) => s.id === id)?.name ?? "la tienda",
        courierName: (id) => couriers.find((c) => c.id === id)?.name ?? "un courier",
      });
      if (!stillOn(seededFor, generation)) return;   // la sesión ya es de otra empresa: nada de esto es suyo
      setSeeded((prev) =>
        prev && prev.companyId === seededFor
          ? { ...prev, draft: result.draft, saved: result.saved, failures: result.failures }
          : prev,
      );
      const logos = changedLogos(current.saved.logos, result.saved.logos);
      const latest = companyRef.current;
      if (logos.length > 0 && latest?.id === seededFor) {
        updateCompany({
          ...latest,
          stores: (latest.stores ?? []).map((s) => (logos.includes(s.id) ? { ...s, logo_url: result.saved.logos[s.id] } : s)),
        });
      }
      if (result.failures.length > 0) toast.error(PARTIAL);
      else toast.success(SAVED);
    } catch {
      if (stillOn(seededFor, generation)) toast.error(BROKEN);
    } finally {
      savingRef.current = false;
      setSaving(false);
      // También si se cortó o cambió la empresa: lo que alcanzó a guardarse deja viejo el listado en caché.
      void queryClient.invalidateQueries({ queryKey: TEMPLATES_PREFIX });
    }
  }, [current, dirty, company, data, queryClient, updateCompany, stillOn]);

  return { status, retry, data, draft, saved, dirty, saving, failures, update, updateState, stageFile, restore, save };
}
