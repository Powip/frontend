"use client";

/**
 * FEAT-40 F3 — pantalla «Etiquetas e impresión» (`/configuracion/etiquetas`, mockup `vEtq`).
 *
 * Junta los paneles del editor sobre el borrador de `useLabelEditor`: todo cambio (plantillas, medidas, logos) queda
 * pendiente hasta «Guardar cambios». Solo para administradores (`hasAdminAccess`) y con la bandera `enabled` de la
 * empresa (contratos §7, §9).
 *
 * Cabecera del mockup (`vEtq`, auditoría #4 y #5): miga «Configuración › Etiquetas e impresión» (Configuración es un
 * enlace a `/configuracion`), título con su bajada a la izquierda y, a la derecha, la barra «Cambios sin guardar» (solo
 * con cambios), «Restaurar predeterminado» y «Guardar cambios».
 *
 * Salir con cambios pide confirmación con el diálogo del mockup (`go`: «Tienes cambios sin guardar» / «Si sales ahora
 * se pierden los cambios de la plantilla.», «Cancelar» / «Confirmar»; auditoría #11 y #11b) desde cualquier enlace
 * interno (también la miga), el «atrás» del navegador, «Cerrar sesión» y al cerrar o recargar la pestaña
 * (`useUnsavedChangesGuard` con `guardHistory` y `guardLogout`).
 *
 * Mientras se guarda no se puede editar nada (columna de configuración, crear o eliminar variantes y «Restaurar
 * predeterminado»): el resultado del guardado reemplaza el borrador y pisaría lo que se cambiara entre medio. Elegir
 * otro courier sí se puede: no cambia el borrador. Por lo mismo, mientras se prepara un logo o se restaura una
 * plantilla no se puede guardar. Un logo que termina de prepararse después de cambiar de empresa o de salir de la
 * pantalla se descarta.
 *
 * F4 — Despacho por courier (mockup `despVariantPanel`): `CourierVariantPanel` elige General o un courier activo. Un
 * courier sin variante usa la General: no se muestran los paneles de configuración y la vista previa es la General
 * con ese courier. `?courier=<id>` abre Despacho con ese courier una sola vez, cuando el editor está listo. Un courier
 * elegido que no está en la lista (borrado, desactivado o de la empresa anterior) cuenta como General en todo. Solo
 * al editar la variante de un courier, `BlocksPanel` ofrece el candado de campos requeridos (`requiredBy`).
 *
 * F4 — Campos propios (`CustomFieldsPanel`, entre «Contenido» y «Reglas»): la imagen de un campo se prepara como un
 * logo (cuenta en las ediciones pendientes) y se aplica a la plantilla y al campo donde se eligió, solo si ese campo
 * sigue ahí y sigue siendo de imagen; si no, o si cambió la empresa o se salió de la pantalla, se descarta. La ayuda
 * de «Dato del pedido» usa el pedido que avisa la vista previa (`onSampleOrderChange`), guardado por empresa: el de
 * otra empresa no se muestra. Guardarlo no toca la empresa que recibe la vista previa (si no, volvería a avisar).
 *
 * F4 — Medidas de papel propias (`PaperSizeDialog`): «Otra medida» y el lápiz de cada medida abren el diálogo; una
 * medida nueva queda elegida en la plantilla que se está editando y todo queda en el borrador hasta «Guardar cambios».
 * «Eliminar medida» cierra el diálogo y pide confirmación con cuántas plantillas la usan (cuenta del momento de abrirla):
 * al confirmar, esas plantillas pasan a «10 × 15 cm». Una medida provisoria (aún no creada en el servidor) se edita y se
 * elimina igual: nunca se mandó, así que al guardar simplemente no se crea. Los diálogos de la medida (y la confirmación)
 * son de la empresa que se editaba: al cambiar de empresa se cierran. Al cerrarse, el foco vuelve al botón que abrió el
 * flujo (el lápiz de la medida o «Otra medida»); si ese lápiz ya no está (medida eliminada), a «Otra medida».
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2, Package, RotateCcw, Truck, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmDialog from "@/components/ventas-chat/ConfirmDialog";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { useUnsavedChangesGuard, type UnsavedChangesGuardOptions } from "@/hooks/useUnsavedChangesGuard";
import type { LabelCompanyContext, LabelRenderOrder } from "@/lib/order-labels/enrich";
import { sizeName } from "@/lib/order-labels/sizes";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { cn } from "@/lib/utils";
import type { LabelPaperSizeInput } from "@/services/orderLabelsService";
import { BlocksPanel } from "./BlocksPanel";
import { addPaperSize, makeVariant, removePaperSize, setVariant, templatesUsingSize, updateCustomField, updatePaperSize } from "./advancedEdits";
import { CourierVariantPanel, type CourierOption } from "./CourierVariantPanel";
import { CustomFieldsPanel } from "./CustomFieldsPanel";
import { templateOf, type EditorTab, type EditorTarget } from "./editorState";
import { HeaderPanel, isCommercialStore } from "./HeaderPanel";
import { prepareLabelImage } from "./labelImage";
import { LivePreview } from "./LivePreview";
import { PaperSizeDialog } from "./PaperSizeDialog";
import { PaperSizePanel } from "./PaperSizePanel";
import { RulesPanel } from "./RulesPanel";
import { useLabelEditor } from "./useLabelEditor";

const TITLE = "Etiquetas e impresión";
const DESCRIPTION = "Lo que configures aquí es exactamente lo que se imprime desde Pedidos y Guías & Courier.";
const NO_ACCESS = "No tienes permisos para acceder a esta configuración";
const CONFIG_HREF = "/configuracion";
/** Diálogo de salida del mockup (`go`), también con «atrás» y «Cerrar sesión». */
const LEAVE_GUARD: UnsavedChangesGuardOptions = {
  title: "Tienes cambios sin guardar",
  description: "Si sales ahora se pierden los cambios de la plantilla.",
  cancelLabel: "Cancelar",
  confirmLabel: "Confirmar",
  confirmTone: "primary",
  guardHistory: { fallbackHref: CONFIG_HREF },
  guardLogout: true,
};
const DISABLED = "Todavía no está disponible para tu empresa";
const LOAD_ERROR = "No se pudieron cargar las etiquetas.";
const UNREADABLE_IMAGE = "No se pudo leer la imagen. Usa un PNG o JPG.";
const USES_GENERAL = "Este courier usa la General: elige General o crea una variante";
const NO_COURIERS: CourierOption[] = [];
const SIZE_DIALOG_CLOSED = { open: false, sizeId: null };

/** Lo que abrió el flujo de una medida: el lápiz de esa medida (`edit`) o «Otra medida» (`new`). */
type SizeOpener = { kind: "new" } | { kind: "edit"; sizeId: string };

const TABS: { tab: EditorTab; label: string; Icon: LucideIcon }[] = [
  { tab: "picking", label: "Etiqueta de picking", Icon: Package },
  { tab: "despacho", label: "Etiqueta de despacho", Icon: Truck },
];

const LAYOUT = "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,450px)]";

/** `?tab=picking|despacho`; otro valor o ninguno → picking. */
const tabFromUrl = (value: string | null): EditorTab => (value === "despacho" ? "despacho" : "picking");

const targetOf = (tab: EditorTab, courierId: string | null): EditorTarget =>
  tab === "picking" ? { tab: "picking" } : { tab: "despacho", courierId };

const restoreWhat = (target: EditorTarget, courierName: (id: string) => string): string => {
  if (target.tab === "picking") return "la etiqueta de picking";
  return target.courierId === null ? "la plantilla General de despacho" : `la variante de ${courierName(target.courierId)}`;
};

export function OrderLabelsEditor() {
  const { auth } = useAuth();
  const router = useRouter();
  const editor = useLabelEditor();
  const { status, data, draft, saved, dirty, saving, failures, update, updateState, stageFile, restore, save, retry } = editor;
  const { dialog: leaveDialog } = useUnsavedChangesGuard(dirty, LEAVE_GUARD);

  const user = auth?.user ?? null;
  const allowed = !!user && hasAdminAccess(user.role);
  const company = auth?.company ?? null;
  const companyId = company?.id ?? null;

  const [tab, setTab] = useState<EditorTab>("picking");
  const [courierId, setCourierId] = useState<string | null>(null);   // Despacho: null = General
  const [restoreTarget, setRestoreTarget] = useState<EditorTarget | null>(null);
  // Diálogo de medida: `sizeId` null = medida nueva. Al cerrar solo cambia `open`, así el diálogo no cambia de título al desaparecer.
  const [sizeDialog, setSizeDialog] = useState<{ open: boolean; sizeId: string | null }>(SIZE_DIALOG_CLOSED);
  // Confirmación de borrado: la cuenta de plantillas se toma al abrirla.
  const [sizeToDelete, setSizeToDelete] = useState<{ open: boolean; id: string; nombre: string; count: number } | null>(null);
  const [pendingEdits, setPendingEdits] = useState(0);   // logos e imágenes preparándose y restauraciones en curso
  // El pedido de la vista previa, con la empresa para la que se avisó.
  const [sample, setSample] = useState<{ companyId: string; order: LabelRenderOrder | null } | null>(null);
  // Los diálogos de medida son de la empresa que se editaba: con otra, se cierran (ajuste durante el render, sin un
  // cuadro con la empresa vieja). Solo ellos; lo demás del editor lo recarga `useLabelEditor`.
  const [sizeFlowCompanyId, setSizeFlowCompanyId] = useState(companyId);
  if (sizeFlowCompanyId !== companyId) {
    setSizeFlowCompanyId(companyId);
    setSizeDialog(SIZE_DIALOG_CLOSED);
    setSizeToDelete(null);
  }

  const redirectedRef = useRef(false);
  const requestedCourierRef = useRef<string | null>(null);   // `?courier=` hasta que el editor esté listo
  const mountedRef = useRef(true);
  const companyIdRef = useRef(companyId);
  const draftRef = useRef(draft);   // el borrador del último render, para una imagen que termina de prepararse después
  const sizeOpenerRef = useRef<SizeOpener | null>(null);   // qué botón abrió el flujo de la medida (para devolverle el foco)
  const sizeFlowOpenRef = useRef(false);   // hay un diálogo de la medida abierto: Radix cierra uno y abre el otro

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    companyIdRef.current = companyId;
  }, [companyId]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const sizeFlowOpen = sizeDialog.open || (sizeToDelete?.open ?? false);
  useEffect(() => {
    sizeFlowOpenRef.current = sizeFlowOpen;
  }, [sizeFlowOpen]);

  // Una vez al montar, como Gestión de Tiendas. `?courier=` se aplica cuando el editor está listo (efecto siguiente).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTab(tabFromUrl(params.get("tab")));
    requestedCourierRef.current = params.get("courier") || null;
  }, []);

  const couriers = data?.couriers ?? NO_COURIERS;

  // Una sola vez: con un courier activo de la empresa, Despacho con ese courier (aunque `?tab=` diga otra cosa); si
  // no está, se ignora.
  useEffect(() => {
    const requested = requestedCourierRef.current;
    if (status !== "ready" || requested === null) return;
    requestedCourierRef.current = null;
    if (!couriers.some((c) => c.id === requested)) return;
    setTab("despacho");
    setCourierId(requested);
  }, [status, couriers]);

  useEffect(() => {
    if (!user || allowed || redirectedRef.current) return;
    redirectedRef.current = true;
    toast.error(NO_ACCESS);
    router.push("/dashboard");
  }, [user, allowed, router]);

  // La selección efectiva: un courier que ya no está en la lista cuenta como General.
  const selected = courierId === null ? null : (couriers.find((c) => c.id === courierId) ?? null);
  const selectedId = selected?.id ?? null;
  const selectedName = selected?.name ?? null;
  const target = useMemo(() => targetOf(tab, selectedId), [tab, selectedId]);
  // Mismo objeto mientras sea el mismo courier (una recarga del listado trae objetos nuevos). En picking, ninguno.
  const sampleCourier = useMemo<CourierOption | null>(
    () => (tab === "despacho" && selectedId !== null && selectedName !== null ? { id: selectedId, name: selectedName } : null),
    [tab, selectedId, selectedName],
  );
  const courierName = useCallback((id: string) => couriers.find((c) => c.id === id)?.name ?? "un courier", [couriers]);

  // La vista previa recalcula cuando cambia la identidad de `company`: solo con otra sesión o con otros logos.
  const logos = draft?.logos;
  // Las tiendas comerciales van primero: la vista previa arma el pedido ficticio con la primera. Después van la legada
  // (la sucursal principal, que «Logos por tienda» también lista) y las desactivadas, porque un pedido real puede ser
  // de una de ellas. El renderer busca las tiendas por id, así que el orden no le importa.
  const labelCompany = useMemo<LabelCompanyContext | null>(() => {
    if (!company) return null;
    const stores = company.stores ?? [];
    const ordered = [...stores.filter(isCommercialStore), ...stores.filter((s) => !isCommercialStore(s))];
    return {
      name: company.name,
      cuit: company.cuit ?? null,
      billingAddress: company.billingAddress ?? null,
      phone: company.phone ?? null,
      logoUrl: company.logoUrl ?? null,
      stores: ordered.map((s) => ({ id: s.id, name: s.name, logo_url: logos?.[s.id] ?? null })),
    };
  }, [company, logos]);

  const onChange = useCallback((edit: (t: LabelTemplate) => LabelTemplate) => update(target, edit), [update, target]);

  /** Lleva la cuenta de una edición asíncrona: mientras corre, «Guardar cambios» espera. */
  const track = useCallback((work: Promise<unknown>) => {
    setPendingEdits((n) => n + 1);
    void work.finally(() => {
      if (mountedRef.current) setPendingEdits((n) => n - 1);
    });
  }, []);

  const pickLogo = useCallback(
    (storeId: string, file: File) => {
      const pickedFor = companyIdRef.current;
      const storeName = company?.stores?.find((s) => s.id === storeId)?.name ?? "la tienda";
      // Si la pantalla se cerró o la sesión pasó a otra empresa, el logo ya no es de este borrador.
      const stillHere = () => mountedRef.current && companyIdRef.current === pickedFor;
      track(
        prepareLabelImage(file).then(
          ({ blob, previewUrl }) => {
            if (!stillHere()) return;
            stageFile(previewUrl, blob);
            updateState((s) => ({ ...s, logos: { ...s.logos, [storeId]: previewUrl } }));
            toast.success(`Logo de ${storeName} listo. Guarda para aplicarlo.`);
          },
          (error: unknown) => {
            if (stillHere()) toast.error(error instanceof Error && error.message ? error.message : UNREADABLE_IMAGE);
          },
        ),
      );
    },
    [company, track, stageFile, updateState],
  );

  /**
   * Imagen de un campo propio: va a la plantilla (`target` del momento de elegir) y al campo `index`, solo si al
   * terminar ese campo sigue ahí y sigue siendo de imagen. Si no, se descarta sin aviso: aplicarla pondría la imagen
   * en otro campo o en otra plantilla. El ejemplo «Frágil» llega como la promesa del PNG que se está armando y sigue
   * el mismo camino (preparación, pendiente hasta guardar); mientras se arma, también cuenta como edición pendiente.
   */
  const pickImage = useCallback(
    (index: number, file: File | Promise<File>) => {
      const pickedFor = companyIdRef.current;
      const pickedTarget = target;
      const stillHere = () => mountedRef.current && companyIdRef.current === pickedFor;
      const isImageField = (t: LabelTemplate | null) => t?.config.custom?.[index]?.type === "img";
      // Un archivo elegido se prepara en el acto; el ejemplo, cuando termina de armarse.
      const prepared = file instanceof Promise ? file.then(prepareLabelImage) : prepareLabelImage(file);
      track(
        prepared.then(
          ({ blob, previewUrl }) => {
            const current = draftRef.current;
            if (!stillHere() || !current || !isImageField(templateOf(current, pickedTarget))) return;
            stageFile(previewUrl, blob);
            update(pickedTarget, (t) => (isImageField(t) ? updateCustomField(t, index, { img_url: previewUrl }) : t));
          },
          (error: unknown) => {
            if (stillHere()) toast.error(error instanceof Error && error.message ? error.message : UNREADABLE_IMAGE);
          },
        ),
      );
    },
    [target, track, stageFile, update],
  );

  // Estable por empresa: la vista previa lo llama una vez por pedido. Guardar el pedido aquí no cambia `labelCompany`.
  const onSampleOrderChange = useCallback(
    (order: LabelRenderOrder | null) => {
      if (companyId) setSample({ companyId, order });
    },
    [companyId],
  );
  const sampleOrder = sample !== null && sample.companyId === companyId ? sample.order : null;

  const removeLogo = useCallback(
    (storeId: string) => updateState((s) => ({ ...s, logos: { ...s.logos, [storeId]: null } })),
    [updateState],
  );

  const createVariant = useCallback(
    (id: string) => {
      // Si ya tiene variante (doble clic), no se pisa con otra copia de la General.
      updateState((s) => (Object.prototype.hasOwnProperty.call(s.variants, id) ? s : setVariant(s, id, makeVariant(s.general, id))));
      toast.success(`Variante creada para ${courierName(id)}. Ajústala y guarda.`);
    },
    [updateState, courierName],
  );

  const deleteVariant = useCallback(
    (id: string) => {
      updateState((s) => setVariant(s, id, null));
      toast.success(`${courierName(id)} ahora usa la plantilla General`);
    },
    [updateState, courierName],
  );

  const openNewSize = () => {
    sizeOpenerRef.current = { kind: "new" };
    setSizeDialog({ open: true, sizeId: null });
  };
  const openEditSize = (sizeId: string) => {
    sizeOpenerRef.current = { kind: "edit", sizeId };
    setSizeDialog({ open: true, sizeId });
  };
  const closeSizeDialog = () => setSizeDialog((d) => ({ ...d, open: false }));

  /**
   * Al cerrarse el diálogo de la medida o la confirmación de borrado, el foco vuelve al botón que abrió el flujo (Radix
   * no lo hace: los diálogos no tienen un `Trigger`). Sin ese lápiz (la medida se eliminó) va a «Otra medida»; sin ninguno
   * de los dos, queda lo de Radix. Con «Eliminar medida» un diálogo se cierra mientras abre el otro: ahí no se toca.
   */
  const focusSizeOpener = (event: Event) => {
    if (sizeFlowOpenRef.current) return;
    const opener = sizeOpenerRef.current;
    sizeOpenerRef.current = null;
    const buttons = Array.from(document.querySelectorAll<HTMLElement>("[data-size-edit], [data-size-create]"));
    const pencil = opener?.kind === "edit" ? buttons.find((b) => b.dataset.sizeEdit === opener.sizeId) : undefined;
    const target = pencil ?? buttons.find((b) => b.dataset.sizeCreate !== undefined);
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  const saveSize = (input: LabelPaperSizeInput) => {
    const sizeId = sizeDialog.sizeId;
    closeSizeDialog();
    if (sizeId === null) {
      updateState((s) => addPaperSize(s, input, target).state);
    } else {
      // Sin cambios (o la medida ya no está): no hay nada que guardar, así que tampoco se avisa.
      if (!draft || updatePaperSize(draft, sizeId, input) === draft) return;
      updateState((s) => updatePaperSize(s, sizeId, input));
    }
    toast.success(`Medida “${input.nombre}” lista. Guarda para aplicarla.`);
  };

  const askDeleteSize = () => {
    const own = draft?.paperSizes.find((p) => p.id === sizeDialog.sizeId);
    closeSizeDialog();
    if (!draft || !own) return;
    setSizeToDelete({ open: true, id: own.id, nombre: own.nombre, count: templatesUsingSize(draft, own.id) });
  };

  const confirmDeleteSize = () => {
    if (!sizeToDelete) return;
    const { id } = sizeToDelete;
    setSizeToDelete({ ...sizeToDelete, open: false });
    updateState((s) => removePaperSize(s, id));
    toast.success("Medida eliminada. Guarda para aplicarla.");
  };

  const confirmRestore = () => {
    if (!restoreTarget) return;
    setRestoreTarget(null);
    // El courier dejó de estar mientras se confirmaba: su variante ya no es la que se ve.
    if (restoreTarget.tab === "despacho" && restoreTarget.courierId !== null && !couriers.some((c) => c.id === restoreTarget.courierId)) return;
    track(restore(restoreTarget));
  };

  if (!user || !allowed) return null;

  const ready = status === "ready" && draft && saved && company && labelCompany;
  // `null` = el courier elegido no tiene variante y usa la General.
  const template = draft ? templateOf(draft, target) : null;
  const usingGeneral = draft !== null && template === null;
  // Los candados de «requerido» son solo de la variante de un courier (con la General o picking el backend da 400).
  // `selectedName` ya es null con la General y con un courier que no está en la lista; `template` es null sin variante.
  const requiredBy = tab === "despacho" && template !== null ? selectedName : null;

  // `.savebar` del mockup.
  const saveBar = ready && (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      {dirty && (
        <span className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-amber-600 dark:text-amber-400">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          Cambios sin guardar
        </span>
      )}
      <Button
        variant="outline"
        disabled={saving || usingGeneral}
        title={usingGeneral ? USES_GENERAL : undefined}
        // El botón deshabilitado no recibe el puntero (`Button`): sin esto, el `title` no se vería.
        className={cn(usingGeneral && "disabled:pointer-events-auto disabled:cursor-not-allowed")}
        onClick={() => setRestoreTarget(target)}
      >
        <RotateCcw aria-hidden="true" />
        Restaurar predeterminado
      </Button>
      <Button disabled={!dirty || saving || pendingEdits > 0} onClick={() => void save()}>
        {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
        {saving ? "Guardando…" : "Guardar cambios"}
      </Button>
    </div>
  );

  let body: ReactNode;
  if (status === "disabled") {
    body = <p className="text-center text-sm text-muted-foreground">{DISABLED}</p>;
  } else if (status === "error") {
    body = (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-muted-foreground">{LOAD_ERROR}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          Reintentar
        </Button>
      </div>
    );
  } else if (!ready) {
    body = (
      <div className={LAYOUT} aria-busy="true">
        <div className="space-y-4">
          <Skeleton className="h-10 w-80 max-w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  } else {
    // Un courier sin variante se ve con la General.
    const previewTemplate = template ?? draft.general;
    const size = sizeName(previewTemplate.size, draft.paperSizes);
    let subtitle: string;
    if (tab === "picking") subtitle = `Picking · ${size}`;
    else if (selectedName === null) subtitle = `Despacho · General · ${size}`;
    else subtitle = `Despacho · ${selectedName}${usingGeneral ? " (usa General)" : ""} · ${size}`;
    const panelId = `etiquetas-panel-${tab}`;

    body = (
      <>
        {/* Con todo guardado (p. ej. el usuario revirtió lo que falló) el aviso ya no aplica. */}
        {failures.length > 0 && dirty && (
          <Alert variant="destructive" className="mb-4">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>No se guardó todo</AlertTitle>
            <AlertDescription>
              {failures.map((f, i) => (
                <p key={`${f.step}-${f.what}-${i}`}>{`${f.what}: ${f.message}`}</p>
              ))}
              <p>Corrige y vuelve a tocar «Guardar cambios»; lo que ya se guardó no se repite.</p>
            </AlertDescription>
          </Alert>
        )}

        <div role="tablist" aria-label={TITLE} className="mb-4 inline-flex gap-1.5 rounded-xl border bg-background p-1.5">
          {TABS.map(({ tab: value, label, Icon }) => {
            const selected = tab === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                id={`etiquetas-tab-${value}`}
                aria-selected={selected}
                aria-controls={selected ? panelId : undefined}
                onClick={() => setTab(value)}
                className={cn(
                  "flex items-center gap-2 rounded-[9px] px-4 py-2 text-sm font-medium",
                  selected ? "bg-primary text-white" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={panelId} aria-labelledby={`etiquetas-tab-${tab}`} className={LAYOUT}>
          <div className="min-w-0">
            {/* Fuera del fieldset: elegir courier sigue permitido mientras se guarda; crear y eliminar, no. */}
            {tab === "despacho" && (
              <CourierVariantPanel
                couriers={couriers}
                variants={draft.variants}
                selected={selectedId}
                onSelect={setCourierId}
                onCreate={createVariant}
                onDelete={deleteVariant}
                editsDisabled={saving}
              />
            )}
            <fieldset disabled={saving} className="m-0 min-w-0 border-0 p-0">
              {template && (
                <>
                  <PaperSizePanel
                    tipo={tab}
                    template={template}
                    paperSizes={draft.paperSizes}
                    onChange={onChange}
                    onCreateSize={openNewSize}
                    onEditSize={openEditSize}
                  />
                  <HeaderPanel
                    template={template}
                    onChange={onChange}
                    companyName={company.name}
                    companyLogoUrl={company.logoUrl ?? null}
                    stores={company.stores ?? []}
                    logos={draft.logos}
                    savedLogos={saved.logos}
                    onPickLogo={pickLogo}
                    onRemoveLogo={removeLogo}
                  />
                  <BlocksPanel tipo={tab} template={template} onChange={onChange} requiredBy={requiredBy} />
                  <CustomFieldsPanel template={template} onChange={onChange} sampleOrder={sampleOrder} onPickImage={pickImage} />
                  <RulesPanel template={template} onChange={onChange} />
                </>
              )}
            </fieldset>
          </div>

          <div className="lg:sticky lg:top-4">
            <LivePreview
              companyId={company.id}
              tipo={tab}
              template={previewTemplate}
              paperSizes={draft.paperSizes}
              company={labelCompany}
              subtitle={subtitle}
              sampleCourier={sampleCourier}
              onSampleOrderChange={onSampleOrderChange}
            />
          </div>
        </div>

        <ConfirmDialog
          open={restoreTarget !== null}
          title="Restaurar predeterminado"
          description={`Se restablece ${restoreWhat(restoreTarget ?? target, courierName)} al diseño estándar de POWIP. Los logos de tus tiendas no cambian.`}
          confirmLabel="Confirmar"
          onConfirm={confirmRestore}
          onCancel={() => setRestoreTarget(null)}
        />

        <PaperSizeDialog
          open={sizeDialog.open}
          size={draft.paperSizes.find((p) => p.id === sizeDialog.sizeId) ?? null}
          onSave={saveSize}
          onDelete={askDeleteSize}
          onClose={closeSizeDialog}
          onCloseAutoFocus={focusSizeOpener}
        />

        <ConfirmDialog
          open={sizeToDelete?.open ?? false}
          title={`Eliminar medida “${sizeToDelete?.nombre ?? ""}”`}
          description={
            sizeToDelete && sizeToDelete.count > 0
              ? `La usan ${sizeToDelete.count} plantilla(s): pasarán a 10 × 15 cm.`
              : "Ninguna plantilla la usa."
          }
          confirmLabel="Confirmar"
          onConfirm={confirmDeleteSize}
          onCancel={() => setSizeToDelete((d) => (d ? { ...d, open: false } : d))}
          onCloseAutoFocus={focusSizeOpener}
        />
      </>
    );
  }

  return (
    <main className="flex-1 p-4 md:p-8">
      {/* `.crumb` del mockup: el enlace pasa por la guardia de cambios sin guardar como cualquier otro. */}
      <nav aria-label="Ruta" className="mb-2.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Link href={CONFIG_HREF} className="text-primary hover:underline">
          Configuración
        </Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{TITLE}</span>
      </nav>
      {/* `.mod-head`: título y bajada a la izquierda; la barra de guardado a la derecha. */}
      <div data-mod-head className="mb-[18px] flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <h1 className="mb-1 text-[26px] font-bold tracking-[-0.2px]">{TITLE}</h1>
          <p className="m-0 text-sm text-muted-foreground">{DESCRIPTION}</p>
        </div>
        {saveBar}
      </div>
      {body}
      {leaveDialog}
    </main>
  );
}
