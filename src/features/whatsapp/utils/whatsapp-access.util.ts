import { hasAdminAccess, isSuperadmin } from "@/config/permissions.config";

export interface WhatsAppAccess {
  canManageConfiguration: boolean;
  customerServiceRolesPending: true;
}

export function resolveWhatsAppAccess(user: {
  role?: string | null;
  platformAdmin?: boolean | null;
}): WhatsAppAccess {
  return {
    canManageConfiguration:
      isSuperadmin(user) || hasAdminAccess(user.role ?? undefined),
    customerServiceRolesPending: true,
  };
}
