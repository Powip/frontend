"use client";

import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { listWhatsAppCampaigns } from "@/features/whatsapp/api/campaigns.api";
import { getWhatsAppRules } from "@/features/whatsapp/api/rules.api";
import {
  createWhatsAppTemplate,
  EDITABLE_IN_META_STATUSES,
  listWhatsAppTemplates,
  syncWhatsAppTemplates,
  updateWhatsAppTemplate,
} from "@/features/whatsapp/api/templates.api";
import {
  listWhatsAppTemplateSampleOrders,
  type WhatsAppTemplateSampleOrder,
} from "@/features/whatsapp/api/template-catalog.api";
import { isWhatsAppContractAvailable } from "@/features/whatsapp/constants/whatsapp-contracts";
import {
  WHATSAPP_TEMPLATE_HEADER_TYPES,
  type WhatsAppTemplateUsage,
} from "@/features/whatsapp/enums/whatsapp.enums";
import { toCreateTemplatePayload } from "@/features/whatsapp/mappers/to-create-template-payload.mapper";
import { toWhatsAppTemplate } from "@/features/whatsapp/mappers/to-whatsapp-template.mapper";
import type { WhatsAppResourceState } from "@/features/whatsapp/models/resource-state.model";
import type { WhatsAppTemplate } from "@/features/whatsapp/models/template.model";
import type { TemplateEditorValues } from "@/features/whatsapp/schemas/template-editor.schema";
import {
  addUseById,
  addUseByName,
  crmObjectiveToUseGroup,
  emptyTemplateUseIndex,
  ruleKeyToUseGroup,
  type TemplateUseIndex,
} from "@/features/whatsapp/utils/template-use-groups";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { listBroadcasts, listFollowupRules } from "@/services/crmService";
import { TemplateEditorDialog, type TemplateEditorMode } from "./TemplateEditorDialog";
import { type TemplateApprovedNotice, TemplatesListView } from "./TemplatesListView";

interface TemplatesTabProps {
  canManage: boolean;
  businessName: string;
  onActivateRule?: (template: WhatsAppTemplate) => void;
}

type SyncNotice = { kind: "success" | "error"; text: string } | null;

export function buildApprovedNotice(
  template: WhatsAppTemplate | null,
  options: {
    canActivateRule: boolean;
    onActivateRule?: (template: WhatsAppTemplate) => void;
    onDismiss: () => void;
  },
): TemplateApprovedNotice | null {
  if (!template) return null;
  return {
    templateName: template.name,
    canActivateRule: options.canActivateRule && !!options.onActivateRule,
    onActivateRule: () => options.onActivateRule?.(template),
    onDismiss: options.onDismiss,
  };
}

/** Texto legible del error del backend (Nest/Zod devuelve message como texto o lista). */
function describeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined;
    const message = Array.isArray(data?.message) ? data?.message.join(" · ") : data?.message;
    if (message) return message;
    if (error.response?.status === 502) return "Meta no aceptó la plantilla. Revisa el texto y las variables.";
  }
  return error instanceof Error ? error.message : "Error desconocido";
}

/**
 * "Se usa en": la regla de la tienda que tiene asignada cada plantilla (templateId → clave de la regla).
 * Las claves de las reglas son los mismos valores que los usos de plantilla (C-16/D-49).
 * Si las reglas no cargan, la columna queda en "Sin asignar" sin romper la lista.
 */
async function loadUsageByTemplate(
  storeId: string | null,
): Promise<Map<string, WhatsAppTemplateUsage>> {
  const usage = new Map<string, WhatsAppTemplateUsage>();
  if (!storeId || !isWhatsAppContractAvailable("rules")) return usage;
  try {
    const response = (await getWhatsAppRules(storeId)) as unknown as {
      items?: Array<{ key: WhatsAppTemplateUsage; templateId: string | null }>;
    };
    for (const rule of response.items ?? []) {
      if (rule.templateId && !usage.has(rule.templateId)) usage.set(rule.templateId, rule.key);
    }
  } catch (error) {
    console.error("No se pudieron cargar las reglas para «Se usa en»:", error);
  }
  return usage;
}

/**
 * CRM v16 · 20.3: usos de cada plantilla para el filtro «por uso». Cada fuente que falla se
 * salta (la plantilla queda sin ese uso) sin romper la lista.
 */
export async function loadTemplateUseIndex(
  storeId: string | null,
  hasCrm: boolean,
): Promise<TemplateUseIndex> {
  const index = emptyTemplateUseIndex();
  const safe = async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (error) {
      console.error(`No se pudo leer ${label} para el filtro por uso:`, error);
      return null;
    }
  };
  const [rules, campaigns, followups, broadcasts] = await Promise.all([
    storeId && isWhatsAppContractAvailable("rules")
      ? safe("las reglas", async () => {
          const r = (await getWhatsAppRules(storeId)) as unknown as {
            items?: Array<{ key: string; templateId: string | null }>;
          };
          return r.items ?? [];
        })
      : null,
    storeId && isWhatsAppContractAvailable("campaigns")
      ? safe("los envíos programados", () => listWhatsAppCampaigns(storeId))
      : null,
    hasCrm ? safe("los seguimientos", listFollowupRules) : null,
    hasCrm ? safe("las difusiones", listBroadcasts) : null,
  ]);
  for (const rule of rules ?? []) {
    const group = ruleKeyToUseGroup(rule.key);
    if (rule.templateId && group) addUseById(index, rule.templateId, group);
  }
  for (const campaign of campaigns ?? []) addUseById(index, campaign.templateId, "difusiones");
  for (const rule of followups ?? []) {
    if (rule.templateName) addUseByName(index, rule.templateName, crmObjectiveToUseGroup(rule.objective));
  }
  for (const b of broadcasts ?? []) addUseByName(index, b.templateName, "difusiones");
  return index;
}

/**
 * «Guardar y reenviar a revisión»: si el editor abrió una plantilla que Meta deja editar
 * (aprobada, rechazada o pausada), se edita esa misma; si no, se crea una nueva.
 */
export function templateToEditInMeta(mode: TemplateEditorMode | undefined): WhatsAppTemplate | null {
  if (mode?.kind !== "edit") return null;
  return EDITABLE_IN_META_STATUSES.includes(mode.template.status) ? mode.template : null;
}

export function TemplatesTab({ canManage, businessName, onActivateRule }: TemplatesTabProps) {
  const sessionCounter = useRef(0);
  const [editorSession, setEditorSession] = useState<{
    key: number;
    mode: TemplateEditorMode;
  } | null>(null);
  const [approvedTemplate, setApprovedTemplate] = useState<WhatsAppTemplate | null>(null);

  // Tienda activa de POWIP (igual que en Programación).
  const { auth, selectedStoreId } = useAuth();
  const stores = auth?.company?.stores ?? [];
  const storeId =
    stores.find((store) => store.id === selectedStoreId)?.id ?? stores[0]?.id ?? null;

  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const hasCrm = crmAccess.isSuccess && crmAccess.data?.allowed === true;
  const useIndex = useQuery({
    queryKey: ["whatsapp", "template-uses", storeId, hasCrm],
    queryFn: () => loadTemplateUseIndex(storeId, hasCrm),
    staleTime: 60_000,
  }).data;

  // C-14: pedidos reales para la vista previa del editor. Se piden al abrirlo.
  const [sampleOrders, setSampleOrders] = useState<WhatsAppTemplateSampleOrder[] | null>(null);
  const editorOpen = editorSession !== null;
  useEffect(() => {
    if (!editorOpen || !isWhatsAppContractAvailable("templateCatalog")) return;
    let cancelled = false;
    listWhatsAppTemplateSampleOrders(storeId).then(
      (orders) => !cancelled && setSampleOrders(orders),
      () => !cancelled && setSampleOrders(null),
    );
    return () => {
      cancelled = true;
    };
  }, [editorOpen, storeId]);

  const [templateState, setTemplateState] = useState<WhatsAppResourceState<WhatsAppTemplate[]>>({
    kind: "loading",
  });

  // Sincronización con Meta y avisos de la pestaña
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<SyncNotice>(null);

  const fetchTemplates = useCallback(async () => {
    try {
      setTemplateState({ kind: "loading" });
      const [templates, usageByTemplate] = await Promise.all([
        listWhatsAppTemplates(),
        loadUsageByTemplate(storeId),
      ]);
      // La API devuelve los componentes de Meta; el editor necesita el modelo (mensaje, encabezado, idioma).
      const withUsage: WhatsAppTemplate[] = templates.map((dto) => ({
        ...toWhatsAppTemplate(dto),
        usage: usageByTemplate.get(dto.id) ?? null,
      }));
      setTemplateState({ kind: "ready", data: withUsage });
    } catch (error) {
      console.error("Error al cargar plantillas:", error);
      setTemplateState({
        kind: "error",
        message: describeError(error),
      } as WhatsAppResourceState<WhatsAppTemplate[]>);
    }
  }, [storeId]);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const result = await syncWhatsAppTemplates();
      const changes = result.created + result.updated;
      setSyncNotice({
        kind: "success",
        text:
          changes === 0
            ? `Todo al día: tus ${result.total} plantillas ya coinciden con Meta.`
            : `Listo: ${result.created} nuevas y ${result.updated} actualizadas desde Meta (${result.total} en total).`,
      });
      await fetchTemplates();
    } catch (error) {
      console.error("Error al sincronizar plantillas:", error);
      setSyncNotice({
        kind: "error",
        text: "No se pudo actualizar desde Meta. Revisa que el número esté conectado e inténtalo de nuevo.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmitForReview = async (values: TemplateEditorValues) => {
    if (values.headerType === WHATSAPP_TEMPLATE_HEADER_TYPES.DOCUMENT) {
      window.alert(
        "El encabezado PDF todavía no se puede enviar desde POWIP. Elige otro encabezado o «Ninguno».",
      );
      return;
    }
    // Editar una plantilla que ya existe en Meta: se edita la misma (no se crea otra con el mismo nombre).
    const editing = templateToEditInMeta(editorSession?.mode);
    try {
      const payload = toCreateTemplatePayload(values);
      if (editing) {
        await updateWhatsAppTemplate(editing.id, payload);
      } else {
        await createWhatsAppTemplate(payload);
      }
      setEditorSession(null);
      setSyncNotice({
        kind: "success",
        text: editing
          ? `«${editing.name}» se guardó y volvió a revisión de Meta. Usa «Actualizar desde Meta» para ver si ya la aprobaron.`
          : `«${payload.name}» se envió a revisión de Meta. Usa «Actualizar desde Meta» para ver si ya la aprobaron.`,
      });
      fetchTemplates();
    } catch (error) {
      console.error("Error al enviar la plantilla:", error);
      // El editor queda abierto con lo que escribiste.
      window.alert(`No se pudo enviar a revisión: ${describeError(error)}`);
    }
  };

  const openEditor = (mode: TemplateEditorMode) => {
    sessionCounter.current += 1;
    setEditorSession({ key: sessionCounter.current, mode });
  };

  return (
    <>
      <div className="mb-3 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
          title="Trae las plantillas y sus estados desde tu cuenta de WhatsApp en Meta"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
            <path d="M3 21v-5h5" />
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          {syncing ? "Actualizando…" : "Actualizar desde Meta"}
        </button>
        {syncNotice && (
          <p
            role="status"
            className={`text-sm ${syncNotice.kind === "success" ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
          >
            {syncNotice.text}
          </p>
        )}
      </div>

      <TemplatesListView
        state={templateState}
        canManage={canManage}
        onCreate={() => openEditor({ kind: "new" })}
        onEdit={(template) => openEditor({ kind: "edit", template })}
        onDuplicate={(template) => openEditor({ kind: "duplicate", template })}
        onRetry={fetchTemplates}
        useIndex={useIndex}
        approvedNotice={buildApprovedNotice(approvedTemplate, {
          canActivateRule: canManage,
          onActivateRule,
          onDismiss: () => setApprovedTemplate(null),
        })}
      />
      {editorSession && (
        <TemplateEditorDialog
          key={editorSession.key}
          open
          mode={editorSession.mode}
          businessName={businessName}
          canManage={true}
          canPersist={true}
          onClose={() => setEditorSession(null)}
          onSubmitForReview={handleSubmitForReview}
          sampleOrders={sampleOrders}
        />
      )}
    </>
  );
}