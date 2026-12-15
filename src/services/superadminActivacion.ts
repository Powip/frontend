import axiosAuth from "@/lib/axiosAuth";
import type { AdminOnboarding, AdminOnboardingDetail, CambioActivacion, EstadoActivacion, PlatformAdmin } from "@/lib/superadmin/types";

// FEAT-37 T5-3 — Activación (solo superadmin). La cola, la ficha y las escrituras son de ms-subscription; la lista de
// superadmins para reasignar, de ms-auth. Todo con axiosAuth. Cada escritura lleva un requestId: repetirlo devuelve la
// ficha sin aplicar el cambio de nuevo.

const base = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin/onboarding`;
const auth = () => `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin`;
const id = (valor: string) => encodeURIComponent(valor);

/** La cola. Sin `estados`, la de siempre (PAYMENT a READY); con ellos, solo esos (por ejemplo, `["LEGACY"]`). */
export async function getActivacion(estados?: EstadoActivacion[] | null): Promise<AdminOnboarding> {
  const { data } = await axiosAuth.get(base(), { params: estados && estados.length > 0 ? { estado: estados.join(",") } : undefined });
  return data;
}

/** La activación de un dueño (404 `NOT_FOUND` si nadie lo conoce). */
export async function getActivacionDe(userId: string): Promise<AdminOnboardingDetail> {
  const { data } = await axiosAuth.get(`${base()}/${id(userId)}`);
  return data;
}

/** Responsable, capacitación o «no necesita integración». */
export async function cambiarActivacion(userId: string, body: CambioActivacion): Promise<AdminOnboardingDetail> {
  const { data } = await axiosAuth.patch(`${base()}/${id(userId)}`, body);
  return data;
}

/** Cierra la activación (administrativo: no toca el acceso). 409 `CHECKLIST_INCOMPLETE` con los pasos que faltan. */
export async function activar(userId: string, body: { requestId: string }): Promise<AdminOnboardingDetail> {
  const { data } = await axiosAuth.post(`${base()}/${id(userId)}/activate`, body);
  return data;
}

/** Saca al dueño de la cola con un motivo. 409 `ALREADY_ACTIVE` si ya se activó. */
export async function descartar(userId: string, body: { requestId: string; reason: string }): Promise<AdminOnboardingDetail> {
  const { data } = await axiosAuth.post(`${base()}/${id(userId)}/discard`, body);
  return data;
}

/** Los superadmins activos, para «Reasignar». */
export async function getPlatformAdmins(): Promise<PlatformAdmin[]> {
  const { data } = await axiosAuth.get(`${auth()}/platform-admins`);
  return data;
}
