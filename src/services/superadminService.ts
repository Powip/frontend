import axiosAuth from "@/lib/axiosAuth";
import type {
  AdminClients,
  AdminCohorts,
  AdminInsights,
  AdminOverview,
  AdminPayment,
  CompanyProfile,
  PlatformCod,
  PlatformFraud,
  PlatformUsage,
  UserSummary,
} from "@/lib/superadmin/types";
import { type Company, toCompany } from "@/services/companyService";

// FEAT-37 — lecturas del superadmin. Todas con axiosAuth (Bearer de la sesión y renovación ante un 401).

const subs = () => process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1";
const auth = () => process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080";
const ventas = () => process.env.NEXT_PUBLIC_API_VENTAS;

export async function getAdminOverview(): Promise<AdminOverview> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/overview`, { params: { months: 12 } });
  return data;
}

/** T5-2: cohortes por mes del primer pago de plan (n/N y MRR retenido), ya calculadas en ms-subscription. */
export async function getAdminCohorts(months = 12): Promise<AdminCohorts> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/cohorts`, { params: { months } });
  return data;
}

export async function getAdminClients(): Promise<AdminClients> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/clients`);
  return data;
}

/**
 * T5-1: Clientes, «Qué atender hoy», Oportunidades y la ficha ya calculados por ms-subscription (filas por empresa,
 * add-ons, señales, red, avisos y conteos). Solo superadmin.
 */
export async function getAdminInsights(): Promise<AdminInsights> {
  const { data } = await axiosAuth.get(`${subs()}/subscriptions/admin/insights`);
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

/** T5-6: el COD de toda la red (totales, por empresa y por courier), ya calculado por ms-ventas. Solo superadmin. */
export async function getPlatformCod(): Promise<PlatformCod> {
  const { data } = await axiosAuth.get(`${ventas()}/order-header/summary/platform/cod`);
  return data;
}

/** T5-6: las señales de riesgo de la red (una lista por regla, con su motivo), ya calculadas por ms-ventas. Solo superadmin. */
export async function getPlatformFraud(): Promise<PlatformFraud> {
  const { data } = await axiosAuth.get(`${ventas()}/order-header/summary/platform/fraud`);
  return data;
}

/**
 * T5-4: la operación de una empresa en 30 días (GMV, pedidos, tasas, COD, couriers, top SKU), ya calculada por ms-ventas.
 * Solo superadmin, con el JWT de la sesión como `summary/platform`.
 */
export async function getCompanyProfile(companyId: string, days = 30): Promise<CompanyProfile> {
  const { data } = await axiosAuth.get(`${ventas()}/order-header/summary/company/${encodeURIComponent(companyId)}/profile`, {
    params: { days },
  });
  return data;
}

/** Empresas con sus tiendas. Igual que getAllCompanies, pero con axiosAuth: con la sesión vencida renueva el token
 *  como los demás bloques, en vez de contestar 401 y mostrarse como «sin permiso». */
export async function getSuperadminCompanies(): Promise<Company[]> {
  const { data } = await axiosAuth.get(`${process.env.NEXT_PUBLIC_API_COMPANY}/company?includeStores=true`);
  return data.map(toCompany);
}
