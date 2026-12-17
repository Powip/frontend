"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  assignWhatsAppNumber,
  connectAppOnlyWhatsAppNumber,
  listWhatsAppCoexistence,
  setPrimaryWhatsAppNumber,
  switchWhatsAppNumberToAppOnly,
  syncWhatsAppAppData,
} from "@/features/whatsapp/api/connection-ops.api";
import { getMyWhatsAppPermissions, grantedCodes } from "@/features/whatsapp/api/settings-ops.api";
import {
  WHATSAPP_CONNECTION_STATES,
  WHATSAPP_CONNECTION_TYPES,
  type WhatsAppConnectionState,
  type WhatsAppConnectionType,
} from "@/features/whatsapp/enums/whatsapp.enums";
import { useWhatsAppStoreAgents } from "@/features/whatsapp/hooks/use-whatsapp-store-agents";
import type {
  WhatsAppConnectionStatus,
} from "@/features/whatsapp/models/connection.model";
import { resolveEffectivePermissions } from "@/features/whatsapp/utils/whatsapp-permissions.util";
import {
  connectCustomWaba,
  disconnectWhatsAppAccount,
  getWhatsAppAccounts,
  getWhatsAppStatus,
  refreshWhatsAppAccount,
} from "@/services/whatsappService";
import { useViewedStore } from "../viewed-store-context";
import { getWhatsAppQrAccess } from "@/features/whatsapp/api/qr.api";
import { StoreNotificationNumberSection } from "../programacion/StoreNotificationNumberSection";
import { ConnectionView } from "./ConnectionView";
import type { ConnectionMutations } from "./connection-types";
import { OtherChannelsSection } from "./OtherChannelsSection";
import { useSignupMutations } from "./use-signup-mutations";

interface ConnectionTabProps {
  canManage: boolean;
}

import { WHATSAPP_PERMISSION_CODES } from "@/features/whatsapp/enums/whatsapp.enums";

const toDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
};

const KNOWN_STATES = new Set<string>(Object.values(WHATSAPP_CONNECTION_STATES));
const KNOWN_TYPES = new Set<string>(Object.values(WHATSAPP_CONNECTION_TYPES));

/** GET /wa/status → modelo de pantalla. Sin campo `state` la respuesta no es válida. */
function toConnectionStatus(raw: any, storeId: string): WhatsAppConnectionStatus | null {
  if (!raw || typeof raw.state !== "string") return null;
  return {
    storeId,
    connectionType: KNOWN_TYPES.has(raw.connectionType)
      ? (raw.connectionType as WhatsAppConnectionType)
      : null,
    state: KNOWN_STATES.has(raw.state) ? (raw.state as WhatsAppConnectionState) : null,
    contingencyActive: typeof raw.contingencyActive === "boolean" ? raw.contingencyActive : null,
    needsNumberChoice: raw.needsNumberChoice === true,
  };
}

function normalizeAccount(raw: any) {
  if (!raw) return raw;
  return {
    ...raw,
    messagesThisMonth: raw.messagesThisMonth ?? null,
    connectedAt: toDate(raw.connectedAt),
    lastSyncedAt: toDate(raw.lastSyncedAt),
    webhook: raw.webhook
      ? { ...raw.webhook, lastEventAt: toDate(raw.webhook.lastEventAt) }
      : raw.webhook,
    usageToday: raw.usageToday
      ? { ...raw.usageToday, resetsAt: toDate(raw.usageToday.resetsAt) }
      : raw.usageToday,
  };
}

export function ConnectionTab({ canManage }: ConnectionTabProps) {
  const { auth, selectedStoreId } = useAuth();
  const token = auth?.accessToken || "";
  const queryClient = useQueryClient();
  const storesSource = auth?.company?.stores;

  const stores = useMemo(
    () => (storesSource ?? []).map((store) => ({ id: store.id, name: store.name })),
    [storesSource],
  );

  const [storeId, setStoreId] = useState<string | null>(null);
  const activeStoreId =
    storeId ?? stores.find((store) => store.id === selectedStoreId)?.id ?? stores[0]?.id ?? null;

  // La insignia de la cabecera sigue la tienda de este selector mientras la pestaña está abierta.
  const [, setViewedStoreId] = useViewedStore();
  useEffect(() => {
    setViewedStoreId(activeStoreId);
    return () => setViewedStoreId(null);
  }, [activeStoreId, setViewedStoreId]);

  // Estados dinámicos para alimentar la vista
  const [statusState, setStatusState] = useState<any>({ kind: "loading" });
  const [accountState, setAccountState] = useState<any>({ kind: "loading" });
  const [accountsState, setAccountsState] = useState<any>({ kind: "loading" });

  // Permisos reales del usuario (C-28 · /wa/permissions/me). Mientras cargan, se usa
  // el rol de la pantalla: quien puede gestionar ve la conexión (el backend también lo exige).
  const myPermissionsQuery = useQuery({
    queryKey: ["whatsapp", "permissions", "me"],
    queryFn: getMyWhatsAppPermissions,
  });
  const effectivePermissions = useMemo(() => {
    const granted = grantedCodes(myPermissionsQuery.data);
    if (granted) return resolveEffectivePermissions(granted);
    return resolveEffectivePermissions(canManage ? [WHATSAPP_PERMISSION_CODES.CONNECTION] : []);
  }, [canManage, myPermissionsQuery.data]);

  // «Conectar con QR» (no oficial): el servidor decide quién la ve (misma regla del CRM, sin correos).
  const qrAccessQuery = useQuery({
    queryKey: ["whatsapp", "qr", "access"],
    queryFn: getWhatsAppQrAccess,
    staleTime: 5 * 60_000,
  });

  const agents = useWhatsAppStoreAgents(activeStoreId, !!activeStoreId);
  // Coexistencia: números que siguen en la app del celular (historial una vez, en 24 h).
  const coexistenceQuery = useQuery({
    queryKey: ["whatsapp", "coexistence"],
    queryFn: listWhatsAppCoexistence,
    retry: false,
  });

  // Función para recargar la información de la tienda activa
  const loadConnectionData = async () => {
    if (!activeStoreId || !token) {
      setStatusState({ kind: "pending-integration" });
      setAccountState({ kind: "ready", data: null });
      setAccountsState({ kind: "ready", data: [] });
      return;
    }

    try {
      setStatusState({ kind: "loading" });
      setAccountState({ kind: "loading" });

      const statusRes = await getWhatsAppStatus(token, activeStoreId);
      const accountsRes = await getWhatsAppAccounts(token, activeStoreId);

      // Estado tal cual lo guarda POWIP; la calidad y el límite vienen en la cuenta (null si Meta no los dio).
      const connectionStatus = toConnectionStatus(statusRes, activeStoreId);
      setStatusState(
        connectionStatus
          ? { kind: "ready", data: connectionStatus }
          : { kind: "error", message: "No se pudo leer el estado de la conexión." },
      );

      const rawList: any[] = Array.isArray(accountsRes)
        ? accountsRes
        : ((accountsRes as any)?.items ?? []);
      const accountsArray = rawList.map(normalizeAccount);
      const currentAccount = accountsArray[0] ?? null;

      setAccountState({ kind: "ready", data: currentAccount });
      setAccountsState({ kind: "ready", data: accountsArray });
    } catch (error) {
      console.error("Error cargando datos de conexión:", error);
      // Un fallo no es «pendiente de integración»: se muestra el error y se puede reintentar.
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        setStatusState({ kind: "forbidden" });
        setAccountState({ kind: "forbidden" });
        setAccountsState({ kind: "forbidden" });
      } else {
        const message = "No se pudo cargar la conexión de WhatsApp. Intenta de nuevo.";
        setStatusState({ kind: "error", message });
        setAccountState({ kind: "error", message });
        setAccountsState({ kind: "error", message });
      }
    }
  };

  /** Recarga la tienda y también la insignia del encabezado tras un cambio en la conexión. */
  const reloadAfterChange = async () => {
    await loadConnectionData();
    await queryClient.invalidateQueries({ queryKey: ["whatsapp", "status"] });
    await queryClient.invalidateQueries({ queryKey: ["whatsapp", "coexistence"] });
  };

  useEffect(() => {
    loadConnectionData();
  }, [activeStoreId, token]);

  const currentAccountId = (): string | null =>
    accountState.kind === "ready" ? (accountState.data?.id ?? null) : null;

  // Mutaciones reales conectadas a los botones de la interfaz.
  // «Conectar con Facebook» es el mismo hook que usa CRM > Ajustes.
  const {
    signupAvailable,
    signupUnavailableReason,
    applyNumberRole,
    startSignup,
    selectSignupPhone,
  } = useSignupMutations({ onChanged: reloadAfterChange });

  const mutations: ConnectionMutations = {
    refresh: async (accountId) => {
      const id = accountId || currentAccountId();
      if (!id) return;
      await refreshWhatsAppAccount(token, id);
      await reloadAfterChange();
    },
    disconnect: async (accountId) => {
      const id = accountId || currentAccountId();
      if (!id) return;
      await disconnectWhatsAppAccount(token, id);
      await reloadAfterChange();
    },
    connectAppOnly: async ({ role, seller, ...input }) => {
      const saved = await connectAppOnlyWhatsAppNumber({
        ...input,
        ...(role === "seller" && seller
          ? { assignedUserId: seller.id, assignedUserName: seller.name }
          : {}),
      });
      // «Número principal de la tienda»: envía (a mano) los avisos de la tienda.
      if (role === "store") await setPrimaryWhatsAppNumber(saved.id);
      await reloadAfterChange();
      await queryClient.invalidateQueries({ queryKey: ["whatsapp", "assisted-queue"] });
    },
    switchToApp: async (accountId) => {
      await switchWhatsAppNumberToAppOnly(accountId);
      await reloadAfterChange();
      await queryClient.invalidateQueries({ queryKey: ["whatsapp", "assisted-queue"] });
    },
    assignNumber: async ({ accountId, userId, userName }) => {
      await assignWhatsAppNumber(accountId, { userId, userName });
      await reloadAfterChange();
    },
    setPrimary: async (accountId) => {
      await setPrimaryWhatsAppNumber(accountId);
      await reloadAfterChange();
    },
    syncAppData: async (accountId) => {
      await syncWhatsAppAppData(accountId);
      await queryClient.invalidateQueries({ queryKey: ["whatsapp", "coexistence"] });
    },
    connectManual: async ({
      role,
      seller,
      confirmNoCoexistence,
      confirmPhoneFromMeta,
      ...input
    }) => {
      const saved = await connectCustomWaba(token, {
        ...input,
        ...(role === "company" ? { asCompanyDefault: true } : {}),
        ...(confirmNoCoexistence ? { confirmNoCoexistence: true } : {}),
        ...(confirmPhoneFromMeta ? { confirmPhoneFromMeta: true } : {}),
      });
      await applyNumberRole(saved?.data?.id, { role, seller });
      await reloadAfterChange();
    },
    startSignup,
    selectSignupPhone,
  };

  const retryAll = () => {
    void loadConnectionData();
    void queryClient.invalidateQueries({ queryKey: ["whatsapp"] });
  };

  return (
    <ConnectionView
      otherChannels={<OtherChannelsSection />}
      renderNotificationNumber={(store) => (
        <StoreNotificationNumberSection
          key={`notice-number-${store.id}`}
          storeId={store.id}
          storeName={store.name}
          canManage={canManage}
          onSaved={() => void loadConnectionData()}
        />
      )}
      stores={stores}
      storeId={activeStoreId}
      onStoreChange={setStoreId}
      now={new Date()}
      canManage={canManage}
      effectivePermissions={effectivePermissions}
      status={statusState}
      account={accountState}
      accounts={accountsState}
      agents={agents}
      signupAvailable={signupAvailable}
      signupUnavailableReason={signupUnavailableReason}
      mutations={mutations}
      coexistence={coexistenceQuery.data ?? []}
      qrAllowed={qrAccessQuery.data === true}
      onRetry={retryAll}
    />
  );
}
