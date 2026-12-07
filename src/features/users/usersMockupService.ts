import axios from "axios";
import type { User } from "@/interfaces/IUser";
import axiosAuth from "@/lib/axiosAuth";
import type { PermissionGrant } from "./rolesService";

/**
 * Funciones nuevas del módulo Usuarios (mockup). ms-auth solo las responde a las cuentas de
 * USERS_MOCKUP_ACCESS_EMAILS; el resto recibe 403 FEATURE_NOT_ENABLED y ve la pantalla de siempre.
 */
const base = process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080";
const path = (value: string) => `${base}/api/v1/auth${value}`;

export const PAGE_SIZES = [50, 25, 10] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export type StatusFilter = "all" | "active" | "inactive";

export interface UsersPageQuery {
  page: number;
  pageSize: PageSize;
  q?: string;
  status?: StatusFilter;
  roleId?: string;
}
export interface UsersPageCounts {
  total: number;
  active: number;
  inactive: number;
  customRoles: number;
}
export interface UsersPage {
  items: User[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  counts: UsersPageCounts;
}
export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
export interface Invitation {
  id: string;
  email: string;
  name?: string | null;
  surname?: string | null;
  roleId: string;
  roleName?: string | null;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  acceptedAt?: string | null;
}
export interface InvitationInput {
  email: string;
  roleId: string;
  name: string;
  surname: string;
  companyName?: string;
}
export interface InvitationCheck {
  valid: boolean;
  code?: string | null;
  email?: string | null;
  name?: string | null;
  surname?: string | null;
  companyName?: string | null;
  roleName?: string | null;
}
export interface AcceptInvitationInput {
  token: string;
  password: string;
  name: string;
  surname: string;
  identityDocument: string;
  phoneNumber?: string;
}
export type PasswordResetMode = "LINK" | "TEMPORARY";

export async function getUsersMockupAccess(signal?: AbortSignal) {
  const { data } = await axiosAuth.get<{ enabled?: boolean }>(
    path("/company/users/mockup-access"),
    { signal },
  );
  return data.enabled === true;
}

export async function getUsersPage(query: UsersPageQuery, signal?: AbortSignal) {
  const params: Record<string, string | number> = { page: query.page, pageSize: query.pageSize };
  if (query.q?.trim()) params.q = query.q.trim();
  if (query.status && query.status !== "all") params.status = query.status;
  if (query.roleId) params.roleId = query.roleId;
  return (await axiosAuth.get<UsersPage>(path("/company/users/page"), { params, signal })).data;
}

export async function resetUserPassword(
  userId: string,
  mode: PasswordResetMode,
  temporaryPassword?: string,
) {
  const body = mode === "TEMPORARY" ? { mode, temporaryPassword } : { mode };
  return (
    await axiosAuth.post<{ message?: string }>(
      path(`/users/${encodeURIComponent(userId)}/password-reset`),
      body,
    )
  ).data;
}

export async function listInvitations(signal?: AbortSignal) {
  return (await axiosAuth.get<Invitation[]>(path("/invitations"), { signal })).data;
}
export async function createInvitation(input: InvitationInput) {
  return (await axiosAuth.post<Invitation>(path("/invitations"), input)).data;
}
export async function resendInvitation(id: string) {
  return (await axiosAuth.post<Invitation>(path(`/invitations/${encodeURIComponent(id)}/resend`)))
    .data;
}
export async function revokeInvitation(id: string) {
  return (await axiosAuth.delete<Invitation>(path(`/invitations/${encodeURIComponent(id)}`))).data;
}

/** Páginas públicas: sin sesión, por eso usan axios directo. */
export async function validateInvitation(token: string) {
  return (await axios.post<InvitationCheck>(path("/invitations/validate"), { token })).data;
}
export async function acceptInvitation(input: AcceptInvitationInput) {
  return (await axios.post<{ userId: string }>(path("/invitations/accept"), input)).data;
}

export function apiErrorCode(cause: unknown): string | undefined {
  if (!axios.isAxiosError(cause)) return undefined;
  const code = (cause.response?.data as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : undefined;
}

export const INVITATION_ERRORS: Record<string, string> = {
  TOKEN_INVALID: "El enlace de invitación no es válido. Pide a tu administrador uno nuevo.",
  TOKEN_USED: "Esta invitación ya se usó. Ingresa con tu correo y contraseña.",
  TOKEN_EXPIRED: "La invitación venció (dura 48 horas). Pide a tu administrador que la reenvíe.",
  INVITATION_PENDING: "Ese correo ya tiene una invitación pendiente. Puedes reenviarla.",
  PASSWORD_POLICY: "La contraseña debe tener al menos 8 caracteres.",
  IDENTITY_DOCUMENT_REQUIRED: "Ingresa tu documento de identidad.",
};

/** Tarjetas de rol del mockup. Marketing y Contact Center son plantillas (D16: los del sistema no se editan). */
export type RoleCardKey = "admin" | "ventas" | "ops" | "mkt" | "cc" | "custom";
export interface RoleCard {
  key: RoleCardKey;
  icon: string;
  label: string;
  hint: string;
  description: string;
  /** Rol del sistema al que apunta, por su nombre de asignación. */
  systemName?: string;
  /** Plantilla: se crea como rol personalizado con este nombre y estos permisos. */
  template?: { name: string; description: string; grants: PermissionGrant[] };
}
export const ROLE_CARDS: RoleCard[] = [
  {
    key: "admin",
    icon: "👑",
    label: "Administrador",
    hint: "Acceso total",
    description:
      "Acceso completo a todos los módulos del sistema. Solo para dueños y administradores del negocio.",
    systemName: "ADMINISTRADOR",
  },
  {
    key: "ventas",
    icon: "💬",
    label: "Ventas",
    hint: "Pedidos y clientes",
    description: "Acceso a pedidos, clientes, devoluciones, preparaciones y registro de ventas.",
    systemName: "VENTAS",
  },
  {
    key: "ops",
    icon: "🚛",
    label: "Operaciones",
    hint: "Guías y despacho",
    description: "Acceso a operaciones, guías de courier, despachos y historial de entregas.",
    systemName: "OPERACIONES",
  },
  {
    key: "mkt",
    icon: "📣",
    label: "Marketing",
    hint: "Productos y catálogo",
    description: "Acceso a productos, catálogo, stock, marcas, modelos y categorías.",
    template: {
      name: "Marketing",
      description: "Productos, categorías, modelos, marcas.",
      grants: [
        { permissionId: "dashboard", actions: ["read"] },
        { permissionId: "products", actions: ["admin"] },
        { permissionId: "inventory", actions: ["admin"] },
      ],
    },
  },
  {
    key: "cc",
    icon: "🎧",
    label: "Contact Center",
    hint: "Solo atención",
    description: "Acceso solo al módulo de Contact Center para atención al cliente.",
    template: {
      name: "Contact Center",
      description: "Solo acceso al módulo de atención al cliente.",
      grants: [
        { permissionId: "customer-service", actions: ["read"] },
        { permissionId: "abandoned", actions: ["read"] },
      ],
    },
  },
  {
    key: "custom",
    icon: "⚙️",
    label: "Personalizado",
    hint: "Define tú mismo",
    description:
      "Define exactamente a qué módulos y rutas tiene acceso este colaborador. Activa la matriz de permisos abajo.",
  },
];

export const ROLE_CHANGE_WARNING =
  "Cambiar el rol afecta los permisos de acceso del colaborador de forma inmediata.";
export const MIN_TEMPORARY_PASSWORD = 8;

/** Clave temporal: la regla de ms-auth (minúscula y número) con 8 caracteres como mínimo. */
export function isValidTemporaryPassword(value: string) {
  return value.length >= MIN_TEMPORARY_PASSWORD && /[a-z]/.test(value) && /\d/.test(value);
}
