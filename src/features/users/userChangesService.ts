import axiosAuth from "@/lib/axiosAuth";

const base = process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080";

export interface UserChange {
  id: string;
  companyId: string | null;
  actorId: string | null;
  actorEmail: string | null;
  targetUserId: string;
  targetEmail: string | null;
  action: "USER_CREATED" | "USER_UPDATED" | "ROLE_CHANGED" | "STATUS_CHANGED" | string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export interface UserChangePage {
  items: UserChange[];
  page: number;
  size: number;
  total: number;
}

/** Historial de cambios de usuarios del negocio. Solo responde con MANAGE_USERS (403 si no). */
export async function getUserChanges(
  params: { page?: number; size?: number; userId?: string } = {},
  signal?: AbortSignal,
): Promise<UserChangePage> {
  const { data } = await axiosAuth.get<UserChangePage>(`${base}/api/v1/auth/company/user-changes`, {
    params: { page: params.page ?? 0, size: params.size ?? 20, userId: params.userId },
    signal,
  });
  return data;
}
