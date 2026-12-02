import axiosAuth from "@/lib/axiosAuth";
import type { AdminClients, AdminOverview, AdminPayment, PlatformUsage, UserSummary } from "@/lib/superadmin/types";

// FEAT-37 — lecturas del superadmin. Todas con axiosAuth (Bearer de la sesión y renovación ante un 401).

const subs = () => process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1";
const auth = () => process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080";
const ventas = () => process.env.NEXT_PUBLIC_API_VENTAS;

export async function getAdminOverview(): Promise<AdminOverview> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/overview`, { params: { months: 12 } });
  return data;
}

export async function getAdminClients(): Promise<AdminClients> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/clients`);
  return data;
}

export async function getClientPayments(userId: string): Promise<AdminPayment[]> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/clients/${encodeURIComponent(userId)}/payments`);
  return data;
}

export async function getUsersSummary(): Promise<UserSummary[]> {
  const { data } = await axiosAuth.get(`${auth()}/api/v1/auth/users/summary`);
  return data;
}

export async function getPlatformUsage(): Promise<PlatformUsage> {
  const { data } = await axiosAuth.get(`${ventas()}/order-header/summary/platform`);
  return data;
}
