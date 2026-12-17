"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import {
  getWhatsAppSettings,
  updateWhatsAppSettings,
  type WhatsAppSettingsDto,
} from "@/features/whatsapp/api/settings.api";
import { isWhatsAppContractAvailable } from "../constants/whatsapp-contracts";
import { toWhatsAppSendingSettings } from "../mappers/to-sending-settings.mapper";
import type { WhatsAppResourceState as ResourceState } from "../models/resource-state.model";
import type {
  WhatsAppSaveSettings,
  WhatsAppSendingSettings,
} from "../models/sending-settings.model";

interface WhatsAppApiError {
  code?: string;
  message?: string;
  details?: { fields?: Record<string, string> };
}

/** Lee el error con el formato de C-00.4. */
export function readWhatsAppApiError(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  const body = (isAxiosError(error) ? error.response?.data : null) as WhatsAppApiError | null;
  return {
    status,
    code: body?.code,
    message: body?.message,
    fields: body?.details?.fields ?? null,
  };
}

/**
 * C-18 · Ajustes de envío de la tienda (horario de avisos, datos faltantes…).
 * Lo usan «Programación de avisos» y «Horarios y límites»: comparten la misma caché.
 */
export function useWhatsAppSendingSettings(storeId: string | null) {
  const queryClient = useQueryClient();
  const available = isWhatsAppContractAvailable("settings");
  const settingsKey = useMemo(() => ["whatsapp", "settings", storeId] as const, [storeId]);

  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: () => getWhatsAppSettings(storeId as string),
    enabled: available && !!storeId,
  });

  const settings: ResourceState<WhatsAppSendingSettings> = useMemo(() => {
    if (!available || !storeId) return { kind: "pending-integration" };
    if (settingsQuery.data) {
      return { kind: "ready", data: toWhatsAppSendingSettings(settingsQuery.data) };
    }
    if (settingsQuery.isError) {
      return { kind: "error", message: "No se pudo cargar la configuración de envío." };
    }
    return { kind: "loading" };
  }, [available, storeId, settingsQuery.data, settingsQuery.isError]);

  const saveSettings: WhatsAppSaveSettings = useCallback(
    async (patch) => {
      const current = queryClient.getQueryData<WhatsAppSettingsDto>(settingsKey);
      if (!storeId || !current) {
        toast.error("La configuración todavía no se cargó. Intenta de nuevo.");
        return { ok: false, fieldErrors: null };
      }

      // Se mezcla con la respuesta completa: autoReply, bajas y números extranjeros se conservan.
      const { version, ...currentValues } = current;
      try {
        const saved = await updateWhatsAppSettings(storeId, version, {
          ...currentValues,
          ...patch,
        });
        queryClient.setQueryData(settingsKey, saved);
        toast.success("Configuración guardada");
        return { ok: true };
      } catch (error) {
        const apiError = readWhatsAppApiError(error);
        if (apiError.status === 409 && apiError.code === "WA_VERSION_CONFLICT") {
          toast.error(
            "Alguien más cambió esta configuración. Cargamos la versión actual; tus cambios siguen en el formulario.",
          );
          await queryClient.invalidateQueries({ queryKey: settingsKey });
          return { ok: false, fieldErrors: null };
        }
        if (apiError.status === 422 && apiError.code === "WA_VALIDATION") {
          toast.error("Revisa los campos marcados.");
          return { ok: false, fieldErrors: apiError.fields };
        }
        toast.error(apiError.message ?? "No se pudo guardar la configuración. Intenta de nuevo.");
        return { ok: false, fieldErrors: null };
      }
    },
    [queryClient, settingsKey, storeId],
  );

  return { available, settings, saveSettings };
}
