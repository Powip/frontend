"use client";

import { type ReactNode, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { waSelectTrigger } from "@/components/whatsapp/ui/wa-classes";
import {
  WHATSAPP_CONNECTION_TYPES,
  WHATSAPP_PERMISSION_CODES,
  type WhatsAppConnectionType,
} from "@/features/whatsapp/enums/whatsapp.enums";
import type {
  WhatsAppAccount,
  WhatsAppAssistedQueue,
  WhatsAppCoexistenceState,
  WhatsAppConnectionStatus,
  WhatsAppContingencySettings,
  WhatsAppPricing,
  WhatsAppTestRun,
  WhatsAppUsageSummary,
} from "@/features/whatsapp/models/connection.model";
import type { WhatsAppAgentOption } from "@/features/whatsapp/models/conversation.model";
import type { WhatsAppResourceState as ResourceState } from "@/features/whatsapp/models/resource-state.model";
import type { WhatsAppEffectivePermissions } from "@/features/whatsapp/models/settings-tab.model";
import type { WhatsAppTemplate } from "@/features/whatsapp/models/template.model";
import {
  combineBlockReasons,
  getPermissionBlockReason,
} from "@/features/whatsapp/utils/whatsapp-permissions.util";
import { cn } from "@/lib/utils";
import { AppOnlyNumberDialog } from "./AppOnlyNumberDialog";
import { QrConnectDialog } from "./QrConnectDialog";
import { QrSessionsSection } from "./QrSessionsSection";
import { AssistedQueueSection } from "./AssistedQueueSection";
import { ChangeConnectionTypeDialog, changeWarnings } from "./ChangeConnectionTypeDialog";
import { ConnectionTypeSection } from "./ConnectionTypeSection";
import { ConnectNumberDialog, type SignupPhase } from "./ConnectNumberDialog";
import {
  CONNECTION_PENDING_REASON,
  type ConnectionMutations,
  SIGNUP_UNAVAILABLE_REASON,
} from "./connection-types";
import { ManualNumberDialog } from "./ManualNumberDialog";
import { StoreNumbersSection } from "./StoreNumbersSection";
import { type AddNumberMode, StoreWhatsAppNumbersSection } from "./StoreWhatsAppNumbersSection";

const ADD_MODE_BY_TYPE: Record<WhatsAppConnectionType, AddNumberMode> = {
  [WHATSAPP_CONNECTION_TYPES.API]: "api",
  [WHATSAPP_CONNECTION_TYPES.COEXISTENCE]: "coex",
  [WHATSAPP_CONNECTION_TYPES.APP_MANUAL]: "app",
  [WHATSAPP_CONNECTION_TYPES.QR]: "qr",
};

export interface ConnectionViewProps {
  stores: { id: string; name: string }[];
  storeId: string | null;
  onStoreChange: (storeId: string) => void;
  now: Date;
  canManage: boolean;
  effectivePermissions: WhatsAppEffectivePermissions;
  status: ResourceState<WhatsAppConnectionStatus>;
  account: ResourceState<WhatsAppAccount | null>;
  accounts: ResourceState<WhatsAppAccount[]>;
  agents: ResourceState<WhatsAppAgentOption[]>;
  /** Bandeja de envío asistido: se pinta al final si la tienda tiene un número «Solo app» o avisos en cola. */
  assistedQueue?: ResourceState<WhatsAppAssistedQueue>;
  /**
   * Ya no se pintan: el mockup v16_3 no trae Número conectado, mensaje de prueba, contingencia
   * ni costo. Siguen en el contrato para poder volver a ubicarlos.
   */
  templates?: ResourceState<WhatsAppTemplate[]>;
  testRun?: WhatsAppTestRun | null;
  contingency?: ResourceState<WhatsAppContingencySettings | null>;
  pricing?: ResourceState<WhatsAppPricing>;
  usage?: ResourceState<WhatsAppUsageSummary>;
  signupAvailable: boolean;
  /** Qué falta para habilitar «Conectar con Facebook» (por defecto, el texto genérico). */
  signupUnavailableReason?: string;
  mutations: ConnectionMutations;
  /** Números conectados con coexistencia (siguen en la app del celular). */
  coexistence?: WhatsAppCoexistenceState[];
  initialSignup?: { storeId: string; phase: SignupPhase } | null;
  /** El servidor permite «Conectar con QR» (no oficial) a este usuario. */
  qrAllowed?: boolean;
  onRetry?: () => void;
  /** Selector «Número para los avisos» de una tienda sin número propio (lo pone la pestaña). */
  renderNotificationNumber?: (store: { id: string; name: string }) => ReactNode;
  /** CRM v16 · 20.2: Instagram, Messenger y TikTok (lo pone la pestaña). */
  otherChannels?: ReactNode;
}

export function ConnectionView({
  renderNotificationNumber,
  otherChannels,
  stores,
  storeId,
  onStoreChange,
  now,
  effectivePermissions,
  status,
  accounts,
  agents,
  assistedQueue,
  signupAvailable,
  signupUnavailableReason,
  mutations,
  coexistence = [],
  initialSignup = null,
  qrAllowed = false,
  onRetry,
}: ConnectionViewProps) {
  const [signup, setSignup] = useState<{
    storeId: string;
    phase?: SignupPhase;
    mode?: AddNumberMode;
  } | null>(initialSignup);
  // Cambio de modo (con número ya conectado) pedido desde las tarjetas «Tipo de conexión».
  const [change, setChange] = useState<{ storeId: string; target: WhatsAppConnectionType } | null>(
    null,
  );
  const [reconnect, setReconnect] = useState<{
    storeId: string;
    mode: "api" | "coex";
    phone: string;
    isCompanyDefault: boolean;
  } | null>(null);
  const [typeNotice, setTypeNotice] = useState<{ storeId: string; text: string } | null>(null);
  const store = stores.find((item) => item.id === storeId) ?? null;
  const connectionPermission = getPermissionBlockReason(
    effectivePermissions,
    WHATSAPP_PERMISSION_CODES.CONNECTION,
  );
  const pending = (handler: unknown) => (handler ? null : CONNECTION_PENDING_REASON);
  if (stores.length === 0 || !store) {
    return (
      <StoreNumbersSection
        stores={stores}
        accounts={accounts}
        selectedStoreId={null}
        onSelectStore={onStoreChange}
        onConnect={(id) => setSignup({ storeId: id })}
      />
    );
  }

  const signupStore = signup ? stores.find((item) => item.id === signup.storeId) : null;
  // El principal es el que envía los avisos de la tienda.
  const principal =
    accounts.kind === "ready"
      ? (accounts.data.find((item) => item.isPrimary ?? item.role === "principal") ??
        accounts.data[0])
      : undefined;
  const storeSendsByApi =
    !!principal && principal.connectionType !== WHATSAPP_CONNECTION_TYPES.APP_MANUAL;

  const numbers = accounts.kind === "ready" ? accounts.data : [];
  // Bandeja de envío asistido: no está en el mockup, pero no se pierde. Aparece al final cuando
  // la tienda tiene un número «Solo app» o ya hay avisos en la cola (contingencia).
  const appOnlyPhone =
    principal?.connectionType === WHATSAPP_CONNECTION_TYPES.APP_MANUAL
      ? (principal.phone ?? null)
      : null;
  const showAssistedQueue =
    !!assistedQueue &&
    (numbers.some((item) => item.connectionType === WHATSAPP_CONNECTION_TYPES.APP_MANUAL) ||
      (assistedQueue.kind === "ready" &&
        (assistedQueue.data.items.length > 0 || (assistedQueue.data.pendingTotal ?? 0) > 0)));
  const changeCandidates =
    change?.storeId === store.id
      ? numbers.filter((item) => item.connectionType !== change.target)
      : [];
  const openReconnect = (item: WhatsAppAccount, target: WhatsAppConnectionType) => {
    setChange(null);
    if (!item.phone?.startsWith("+")) {
      setTypeNotice({
        storeId: store.id,
        text: "Powip no tiene el teléfono de este número. Desconéctalo y vuelve a conectarlo.",
      });
      return;
    }
    setReconnect({
      storeId: store.id,
      mode: target === WHATSAPP_CONNECTION_TYPES.COEXISTENCE ? "coex" : "api",
      phone: item.phone,
      isCompanyDefault: !!item.isCompanyDefault,
    });
  };
  const requestChange = (target: WhatsAppConnectionType) => {
    setChange(null);
    // Sin números la tarjeta es la que conecta: mismo paso que su botón de «Números de <tienda>».
    if (numbers.length === 0) {
      setTypeNotice(null);
      setSignup({ storeId: store.id, mode: ADD_MODE_BY_TYPE[target] });
      return;
    }
    if (numbers.every((item) => item.connectionType === target)) {
      setTypeNotice({
        storeId: store.id,
        text:
          numbers.length === 1
            ? "El número ya está conectado así."
            : "Todos los números ya están conectados así.",
      });
      return;
    }
    setTypeNotice(null);
    // Un solo número y nada que perder: directo a la ventana de Meta, sin aviso vacío.
    if (numbers.length === 1 && !changeWarnings(numbers[0].connectionType, target).length) {
      openReconnect(numbers[0], target);
      return;
    }
    setChange({ storeId: store.id, target });
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="text-[13px] font-medium text-wa-muted">Tienda</span>
          <Select
            value={store.id}
            onValueChange={(value) => {
              if (value && value !== store.id) onStoreChange(value);
            }}
          >
            <SelectTrigger
              className={cn(waSelectTrigger, "w-auto min-w-40 py-[7px]")}
              aria-label="Tienda"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {stores.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {renderNotificationNumber?.(store)}

      <StoreWhatsAppNumbersSection
        key={`numbers-${store.id}`}
        storeName={store.name}
        accounts={accounts}
        agents={agents}
        coexistence={coexistence}
        now={now}
        blockedReason={connectionPermission}
        mutations={mutations}
        onAdd={(mode) => setSignup({ storeId: store.id, mode })}
        qrAllowed={qrAllowed}
      />

      {qrAllowed && (
        <QrSessionsSection
          key={`qr-${store.id}`}
          storeId={store.id}
          storeName={store.name}
          onScan={() => setSignup({ storeId: store.id, mode: "qr" })}
        />
      )}

      <ConnectionTypeSection
        key={`type-${store.id}`}
        storeName={store.name}
        status={status}
        onSelect={accounts.kind === "ready" ? requestChange : undefined}
        blockedReason={connectionPermission}
        notice={typeNotice?.storeId === store.id ? typeNotice.text : null}
      />

      <StoreNumbersSection
        stores={stores}
        accounts={accounts}
        selectedStoreId={store.id}
        onSelectStore={onStoreChange}
        onConnect={(id) => setSignup({ storeId: id })}
        extra={otherChannels}
      />

      {showAssistedQueue && assistedQueue && (
        <AssistedQueueSection
          key={`assisted-${store.id}`}
          queue={assistedQueue}
          contingencyActive={null}
          blockedReason={combineBlockReasons(
            pending(mutations.markAssistedSent),
            getPermissionBlockReason(effectivePermissions, WHATSAPP_PERMISSION_CODES.REPLY),
          )}
          mutations={mutations}
          appOnlyPhone={appOnlyPhone}
          onRetry={onRetry}
        />
      )}

      {change && changeCandidates.length > 0 && (
        <ChangeConnectionTypeDialog
          storeName={store.name}
          target={change.target}
          candidates={changeCandidates}
          askWhich={numbers.length > 1}
          switchToApp={mutations.switchToApp}
          onReconnect={(item) => openReconnect(item, change.target)}
          onClose={() => setChange(null)}
        />
      )}
      {reconnect?.storeId === store.id && (
        <ConnectNumberDialog
          storeId={store.id}
          storeName={store.name}
          mode={reconnect.mode}
          reconnect={reconnect}
          blockedReason={combineBlockReasons(
            signupAvailable ? null : (signupUnavailableReason ?? SIGNUP_UNAVAILABLE_REASON),
            pending(mutations.startSignup),
            connectionPermission,
          )}
          startSignup={signupAvailable ? mutations.startSignup : undefined}
          selectSignupPhone={signupAvailable ? mutations.selectSignupPhone : undefined}
          onClose={() => setReconnect(null)}
        />
      )}
      {signup && signupStore && signup.mode === "app" && (
        <AppOnlyNumberDialog
          storeId={signupStore.id}
          storeName={signupStore.name}
          connectAppOnly={mutations.connectAppOnly}
          agents={agents.kind === "ready" ? agents.data : []}
          storeSendsByApi={storeSendsByApi}
          onClose={() => setSignup(null)}
        />
      )}
      {signup && signupStore && signup.mode === "manual" && (
        <ManualNumberDialog
          storeId={signupStore.id}
          storeName={signupStore.name}
          connectManual={mutations.connectManual}
          agents={agents.kind === "ready" ? agents.data : []}
          onClose={() => setSignup(null)}
        />
      )}
      {signup && signupStore && signup.mode === "qr" && (
        <QrConnectDialog
          storeId={signupStore.id}
          storeName={signupStore.name}
          agents={agents.kind === "ready" ? agents.data : []}
          onConnected={onRetry}
          onClose={() => setSignup(null)}
        />
      )}
      {signup &&
        signupStore &&
        signup.mode !== "manual" &&
        signup.mode !== "app" &&
        signup.mode !== "qr" && (
        <ConnectNumberDialog
          storeId={signupStore.id}
          storeName={signupStore.name}
          // «Conectar número» sin modo: la persona elige dedicado o el que ya usa en el celular.
          mode={signup.mode === "coex" || signup.mode === "api" ? signup.mode : "choose"}
          blockedReason={combineBlockReasons(
            signupAvailable ? null : (signupUnavailableReason ?? SIGNUP_UNAVAILABLE_REASON),
            pending(mutations.startSignup),
            connectionPermission,
          )}
          startSignup={signupAvailable ? mutations.startSignup : undefined}
          selectSignupPhone={signupAvailable ? mutations.selectSignupPhone : undefined}
          initialPhase={signup.phase}
          agents={agents.kind === "ready" ? agents.data : []}
          onChooseQr={
            qrAllowed ? () => setSignup({ storeId: signupStore.id, mode: "qr" }) : undefined
          }
          onClose={() => setSignup(null)}
        />
      )}
    </div>
  );
}
