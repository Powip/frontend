"use client";

import { Store } from "lucide-react";
import {
  WHATSAPP_PERMISSION_CODES,
  type WhatsAppTab,
} from "@/features/whatsapp/enums/whatsapp.enums";
import type { WhatsAppResourceState as ResourceState } from "@/features/whatsapp/models/resource-state.model";
import type {
  WhatsAppAlertSettings,
  WhatsAppAuditFilters,
  WhatsAppAuditPage,
  WhatsAppEffectivePermissions,
  WhatsAppOptOutPage,
  WhatsAppPermissionSettings,
  WhatsAppProtectionSettings,
  WhatsAppRecentAlert,
} from "@/features/whatsapp/models/settings-tab.model";
import {
  combineBlockReasons,
  getPermissionBlockReason,
} from "@/features/whatsapp/utils/whatsapp-permissions.util";
import { AlertsSection } from "./AlertsSection";
import { AuditLogSection } from "./AuditLogSection";
import { ForeignNumbersSection } from "./ForeignNumbersSection";
import { OptOutsSection } from "./OptOutsSection";
import { PermissionsSection } from "./PermissionsSection";
import { SETTINGS_PENDING_REASON, type SettingsMutations } from "./settings-types";

export interface SettingsViewProps {
  stores: { id: string; name: string }[];
  storeContext: { id: string; name: string } | null;
  now: Date;
  canManage: boolean;
  effectivePermissions: WhatsAppEffectivePermissions;
  protection: ResourceState<WhatsAppProtectionSettings | null>;
  optOuts: ResourceState<WhatsAppOptOutPage>;
  optOutSearch: string;
  onOptOutSearchChange: (search: string) => void;
  onOptOutsPageChange?: (page: number) => void;
  alertSettings: ResourceState<WhatsAppAlertSettings | null>;
  recentAlerts: ResourceState<WhatsAppRecentAlert[]>;
  audit: ResourceState<WhatsAppAuditPage>;
  auditFilters: WhatsAppAuditFilters;
  onAuditFiltersChange: (filters: WhatsAppAuditFilters) => void;
  onAuditPageChange?: (page: number) => void;
  permissionMatrix: ResourceState<WhatsAppPermissionSettings>;
  mutations: SettingsMutations;
  onOpenTab: (tab: WhatsAppTab) => void;
  onRetry?: () => void;
  /** CRM v16 · 20.8: con Ventas por chat, explica qué cubre cada lista de bajas. */
  crmOptOutNote?: boolean;
}

export function SettingsView({
  stores,
  storeContext,
  now,
  canManage,
  effectivePermissions,
  protection,
  optOuts,
  optOutSearch,
  onOptOutSearchChange,
  onOptOutsPageChange,
  alertSettings,
  recentAlerts,
  audit,
  auditFilters,
  onAuditFiltersChange,
  onAuditPageChange,
  permissionMatrix,
  mutations,
  onOpenTab,
  onRetry,
  crmOptOutNote = false,
}: SettingsViewProps) {
  const pending = (handler: unknown) => (handler ? null : SETTINGS_PENDING_REASON);
  const optOutPermission = getPermissionBlockReason(
    effectivePermissions,
    WHATSAPP_PERMISSION_CODES.OPT_OUTS,
  );
  const storeKey = storeContext?.id ?? "sin-tienda";

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <p className="m-0 flex items-center gap-2 text-xs text-wa-muted">
        <Store className="size-4" aria-hidden="true" />
        {storeContext
          ? `Bajas automáticas, alertas y números extranjeros de la tienda ${storeContext.name}.`
          : "Elige una tienda en POWIP para ver su configuración."}
      </p>
      <OptOutsSection
        stores={stores}
        storeContext={storeContext}
        protection={protection}
        optOuts={optOuts}
        search={optOutSearch}
        onSearchChange={onOptOutSearchChange}
        onPageChange={onOptOutsPageChange}
        onRetry={onRetry}
        canEdit={canManage}
        protectionBlockedReason={combineBlockReasons(
          pending(mutations.saveProtection),
          optOutPermission,
        )}
        optOutsBlockedReason={combineBlockReasons(pending(mutations.addOptOut), optOutPermission)}
        reactivateBlockedReason={combineBlockReasons(
          pending(mutations.reactivateOptOut),
          optOutPermission,
        )}
        mutations={mutations}
        crmNote={crmOptOutNote}
      />
      <AlertsSection
        settings={alertSettings}
        recentAlerts={recentAlerts}
        storeKey={storeKey}
        now={now}
        canEdit={canManage}
        blockedReason={combineBlockReasons(
          pending(mutations.saveAlerts),
          getPermissionBlockReason(effectivePermissions, WHATSAPP_PERMISSION_CODES.RULES),
        )}
        onSave={mutations.saveAlerts}
        onRetry={onRetry}
        onOpenTab={onOpenTab}
      />
      <div className="grid grid-cols-1 items-start gap-5 min-[900px]:grid-cols-2">
        <ForeignNumbersSection
          protection={protection}
          storeKey={storeKey}
          canEdit={canManage}
          blockedReason={combineBlockReasons(
            pending(mutations.saveProtection),
            getPermissionBlockReason(effectivePermissions, WHATSAPP_PERMISSION_CODES.RULES),
          )}
          onSave={mutations.saveProtection}
          onRetry={onRetry}
        />
        <AuditLogSection
          audit={audit}
          filters={auditFilters}
          onFiltersChange={onAuditFiltersChange}
          onPageChange={onAuditPageChange}
          onRetry={onRetry}
          paginationBlockedReason={SETTINGS_PENDING_REASON}
        />
      </div>
      <PermissionsSection
        effective={effectivePermissions}
        matrix={permissionMatrix}
        canEdit={canManage}
        blockedReason={pending(mutations.savePermissions)}
        onSave={mutations.savePermissions}
        onRetry={onRetry}
      />
    </div>
  );
}
