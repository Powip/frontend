import axiosAuth from "@/lib/axiosAuth";
import type { AcquisitionChange, UnitEconomics, UnitEconomicsInputs, UnitEconomicsValues } from "@/lib/superadmin/types";

// FEAT-37 T4-1 — Unit Economics, supuestos del mes y canal de adquisición (solo superadmin). Las escrituras llevan un
// requestId: repetirlo devuelve lo ya guardado sin aplicar el cambio de nuevo.

const base = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin`;
const id = (valor: string) => encodeURIComponent(valor);

/** Sin `month` el backend responde con el mes en curso. */
export async function getUnitEconomics(month?: string): Promise<UnitEconomics> {
  const url = `${base()}/unit-economics`;
  const { data } = month ? await axiosAuth.get(url, { params: { month } }) : await axiosAuth.get(url);
  return data;
}

export async function getUnitEconomicsInputs(month: string): Promise<UnitEconomicsInputs> {
  const { data } = await axiosAuth.get(`${base()}/unit-economics/inputs/${id(month)}`);
  return data;
}

/**
 * Reemplaza los supuestos y la inversión del mes. Un campo en `null` (o un canal en `null` o ausente de `adSpend`)
 * es «no cargado»; un 0 es un 0.
 */
export async function guardarSupuestos(
  month: string,
  body: { requestId: string } & UnitEconomicsValues & { adSpend: Record<string, number | null> },
): Promise<UnitEconomicsInputs> {
  const { data } = await axiosAuth.put(`${base()}/unit-economics/inputs/${id(month)}`, body);
  return data;
}

/** `partnerCode` solo va con el canal de referidos; con otro canal, null. */
export async function cambiarCanal(
  userId: string,
  body: { requestId: string; channel: string; partnerCode: string | null },
): Promise<AcquisitionChange> {
  const { data } = await axiosAuth.put(`${base()}/clients/${id(userId)}/acquisition`, body);
  return data;
}
