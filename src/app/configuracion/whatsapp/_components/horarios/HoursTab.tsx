"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { FollowupLimitsCard } from "@/components/ventas-chat/AjustesCards";
import { useAuth } from "@/contexts/AuthContext";
import {
  getWhatsAppHours,
  updateWhatsAppHours,
  type WhatsAppHoursDto,
  type WhatsAppHoursInput,
  type WhatsAppHoursKind,
} from "@/features/whatsapp/api/hours.api";
import {
  readWhatsAppApiError,
  useWhatsAppSendingSettings,
} from "@/features/whatsapp/hooks/use-whatsapp-sending-settings";
import type { WhatsAppResourceState as ResourceState } from "@/features/whatsapp/models/resource-state.model";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { useCrmSettings } from "@/hooks/useCrmTeam";
import { SendingHoursSection } from "../programacion/SendingHoursSection";
import { HoursByTypeSection, type ReadOnlyHoursRow } from "./HoursByTypeSection";
import { HOURS_KIND_LABELS, summarizeDays, weekdaysToIso } from "./hours-rows";

interface HoursTabProps {
  canManage: boolean;
}

/** CRM v16 · cap. 20.7 «Horarios y límites»: los horarios de todos los mensajes juntos. */
export function HoursTab({ canManage }: HoursTabProps) {
  const { auth, selectedStoreId } = useAuth();
  const stores = auth?.company?.stores ?? [];
  const storeId = stores.find((store) => store.id === selectedStoreId)?.id ?? stores[0]?.id ?? null;
  const queryClient = useQueryClient();

  // Avisos de envío: el mismo C-18 que usaba «Programación».
  const { available: settingsAvailable, settings, saveSettings } = useWhatsAppSendingSettings(storeId);

  // Seguimientos de venta: ajustes del CRM, solo con Ventas por chat.
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const hasCrm = crmAccess.isSuccess && crmAccess.data?.allowed === true;
  const crmSettings = useCrmSettings(hasCrm);

  // Cobranza, postventa y difusiones: wa_hours.
  const hoursKey = useMemo(() => ["whatsapp", "hours", storeId] as const, [storeId]);
  const hoursQuery = useQuery({
    queryKey: hoursKey,
    queryFn: () => getWhatsAppHours(storeId as string),
    enabled: !!storeId,
  });
  const hours: ResourceState<WhatsAppHoursDto[]> = useMemo(() => {
    if (!storeId) return { kind: "pending-integration" };
    if (hoursQuery.data) return { kind: "ready", data: hoursQuery.data };
    if (hoursQuery.isError) return { kind: "error", message: "Intenta de nuevo en un momento." };
    return { kind: "loading" };
  }, [storeId, hoursQuery.data, hoursQuery.isError]);

  const saveHours = useCallback(
    async (kind: WhatsAppHoursKind, version: number, input: WhatsAppHoursInput) => {
      if (!storeId) return false;
      try {
        const saved = await updateWhatsAppHours(storeId, kind, version, input);
        queryClient.setQueryData<WhatsAppHoursDto[]>(hoursKey, (rows) =>
          rows?.map((row) => (row.kind === kind ? saved : row)),
        );
        toast.success(`Horario de ${HOURS_KIND_LABELS[kind].toLowerCase()} guardado`);
        return true;
      } catch (error) {
        const apiError = readWhatsAppApiError(error);
        if (apiError.code === "WA_VERSION_CONFLICT") {
          toast.error("Alguien más cambió este horario. Cargamos la versión actual.");
          await queryClient.invalidateQueries({ queryKey: hoursKey });
          return false;
        }
        const field = apiError.fields ? Object.values(apiError.fields)[0] : null;
        toast.error(field ?? apiError.message ?? "No se pudo guardar el horario. Intenta de nuevo.");
        return false;
      }
    },
    [queryClient, hoursKey, storeId],
  );

  const readOnlyRows: ReadOnlyHoursRow[] = [];
  if (settings.kind === "ready") {
    const s = settings.data;
    readOnlyRows.push({
      key: "notices",
      label: "Avisos de envío",
      days: summarizeDays(weekdaysToIso(s.schedule.days)),
      from: s.schedule.from,
      to: s.schedule.to,
      limit: `${s.maxPerOrderPerDay} por pedido al día`,
      editHint: "Se cambia abajo, en «Horario permitido».",
    });
  } else {
    readOnlyRows.push({
      key: "notices",
      label: "Avisos de envío",
      days: "—",
      from: "—",
      to: "—",
      limit: "—",
      editHint: settings.kind === "loading" ? "Cargando…" : "Se cambia abajo, en «Horario permitido».",
    });
  }
  if (hasCrm && crmSettings.data) {
    readOnlyRows.push({
      key: "followups",
      label: "Seguimientos de venta",
      days: "L–D",
      from: crmSettings.data.followupSendStart,
      to: crmSettings.data.followupSendEnd,
      limit: `${crmSettings.data.followupWeeklyMax} en 7 días (todas las reglas)`,
      editHint: canManage ? "Se cambia abajo, en «Límites»." : "Lo cambia un administrador.",
    });
  } else {
    readOnlyRows.push({
      key: "followups",
      label: "Seguimientos de venta",
      days: "—",
      from: "—",
      to: "—",
      limit: "—",
      editHint: hasCrm ? "Cargando…" : "Necesita Ventas por chat.",
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <HoursByTypeSection
        readOnlyRows={readOnlyRows}
        hours={hours}
        canManage={canManage}
        onSave={saveHours}
        onRetry={() => void hoursQuery.refetch()}
      />
      <SendingHoursSection
        settings={settings}
        canManage={canManage}
        canPersist={settingsAvailable}
        onSave={settingsAvailable ? saveSettings : undefined}
      />
      {hasCrm && canManage && crmSettings.data && (
        <div className="min-w-0">
          <p className="mt-0 mb-2 text-[13px] font-semibold text-wa-fg">Seguimientos de venta</p>
          <FollowupLimitsCard settings={crmSettings.data} />
        </div>
      )}
    </div>
  );
}
