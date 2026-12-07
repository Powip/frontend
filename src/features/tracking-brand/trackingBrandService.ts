import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

/** Marca del rastreo (ms-ventas `/tracking-brand`): aspecto de la página de seguimiento y dominio propio. */
export type TrackingBrandTheme = "dark" | "light";
export type TrackingDomainStatus = "PENDING" | "CONNECTED" | "ERROR";

export interface TrackingBrandAppearance {
  theme?: TrackingBrandTheme;
  color?: string | null;
  displayName?: string | null;
  logoUrl: string | null;
}

export interface TrackingDomainRecord {
  type: "CNAME";
  /** Lo que se escribe en «Nombre» / «Host» del proveedor de dominio (p. ej. `rastreo`). */
  name: string;
  value: string;
  zone: string;
  fullName: string;
}

export interface TrackingDomainVerification {
  type: string;
  domain: string;
  value: string;
}

export interface TrackingBrandDomain {
  name: string;
  status: TrackingDomainStatus;
  message: string | null;
  record: TrackingDomainRecord | null;
  verification: TrackingDomainVerification[];
  checkedAt: string | null;
}

export interface TrackingBrandView {
  appearance: TrackingBrandAppearance;
  domain: TrackingBrandDomain | null;
  /**
   * `simulado` = no se conecta a ningún hosting real (local y pruebas).
   * `apagado` = el hosting no está configurado: el dominio propio no se ofrece todavía.
   */
  domainMode: "vercel" | "simulado" | "apagado";
}

const BASE = `${GATEWAY.ventas}/tracking-brand`;

export async function getTrackingBrand(signal?: AbortSignal) {
  return (await axiosAuth.get<TrackingBrandView>(BASE, { signal })).data;
}

export async function saveTrackingBrandAppearance(input: {
  theme: TrackingBrandTheme;
  color: string;
  displayName: string;
}) {
  return (await axiosAuth.patch<TrackingBrandView>(BASE, input)).data;
}

export async function uploadTrackingBrandLogo(file: File) {
  const body = new FormData();
  body.append("file", file);
  return (await axiosAuth.post<TrackingBrandView>(`${BASE}/logo`, body)).data;
}

export async function removeTrackingBrandLogo() {
  return (await axiosAuth.delete<TrackingBrandView>(`${BASE}/logo`)).data;
}

export async function setTrackingBrandDomain(domain: string) {
  return (await axiosAuth.put<TrackingBrandView>(`${BASE}/domain`, { domain })).data;
}

export async function checkTrackingBrandDomain() {
  return (await axiosAuth.post<TrackingBrandView>(`${BASE}/domain/check`)).data;
}

export async function removeTrackingBrandDomain() {
  return (await axiosAuth.delete<TrackingBrandView>(`${BASE}/domain`)).data;
}

/** Mensaje del servidor (ya está en español y sin datos internos) o uno genérico. */
export function trackingBrandError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === "string" && message.trim()) return message;
    if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  }
  return fallback;
}
