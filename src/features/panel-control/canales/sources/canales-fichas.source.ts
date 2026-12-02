import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type { CanalConfig } from "@/interfaces/IOrder";
import type { PanelSource } from "../../shared/data/panel-source";
import { toCanalFicha } from "../mappers/to-canal-ficha.mapper";

/** Fichas de canal de la empresa (GET /config/canales). La usa también Administración (metas por canal, FEAT-34). */
export async function getCanalesFichas(empresaId: string) {
  const base = process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas;
  const { data } = await axiosAuth.get<CanalConfig[]>(`${base}/config/canales`, {
    params: { empresaId },
  });
  return data.map(toCanalFicha);
}

export const canalesFichasRealSource: PanelSource<"canales-fichas"> = {
  contractId: "canales-fichas",
  kind: "real",
  descripcion:
    "Configuración real de canales (ms-ventas). Solo nombre, activo y si requiere confirmación; el resto de la ficha está pendiente",
  // Con axiosAuth: /config/canales está detrás de JwtAuthGuard (sin token responde 401).
  fetch: ({ empresaId }) => getCanalesFichas(empresaId),
};
