import axiosAuth from "@/lib/axiosAuth";

// FEAT-37 T4-2 — datos de la plataforma que no salen de ms-subscription. Los pide la ruta de servidor
// `/api/superadmin/plataforma` (la que guarda el token interno hacia ms-sunat), con el `Bearer` de la sesión.

export interface UsoAddOns {
  /** `ok: false` = ms-sunat no respondió: el uso de SUNAT se muestra «—», no 0. */
  sunat: { ok: boolean; from?: string; to?: string; rows?: { companyId: string; count: number }[] };
}

export async function getUsoAddOns(): Promise<UsoAddOns> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma?parte=uso-addons");
  return data;
}
