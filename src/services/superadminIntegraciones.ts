import axiosAuth from "@/lib/axiosAuth";
import type {
  ComisionesMp,
  ConvenioCourier,
  CourierIntegrado,
  LiquidacionCourier,
  LiquidacionGuardada,
  Periodo,
} from "@/lib/superadmin/integraciones";

// Superadmin > Ingresos por integraciones (ms-ventas). Solo el superadmin de plataforma; el resto recibe 403.

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS}/superadmin/integration-revenue`;

export interface ConvenioNuevo {
  courier: string;
  amountPerDelivery: number;
  startDate: string;
  active?: boolean;
  notes?: string;
}

export type CambioConvenio = Partial<Omit<ConvenioNuevo, "courier">>;

export async function getCouriersIntegrados(): Promise<CourierIntegrado[]> {
  const { data } = await axiosAuth.get(`${base()}/couriers`);
  return data;
}

export async function crearConvenio(body: ConvenioNuevo): Promise<ConvenioCourier> {
  const { data } = await axiosAuth.post(`${base()}/agreements`, body);
  return data;
}

export async function editarConvenio(id: string, body: CambioConvenio): Promise<ConvenioCourier> {
  const { data } = await axiosAuth.patch(`${base()}/agreements/${encodeURIComponent(id)}`, body);
  return data;
}

export async function getLiquidacionCourier(courier: string, periodo: Periodo): Promise<LiquidacionCourier> {
  const { data } = await axiosAuth.get(`${base()}/courier-settlement`, { params: { courier, ...periodo } });
  return data;
}

export async function getLiquidaciones(): Promise<LiquidacionGuardada[]> {
  const { data } = await axiosAuth.get(`${base()}/settlements`);
  return data;
}

export async function guardarLiquidacion(courier: string, periodo: Periodo): Promise<LiquidacionGuardada> {
  const { data } = await axiosAuth.post(`${base()}/settlements`, { courier, ...periodo });
  return data;
}

export async function recalcularLiquidacion(id: string): Promise<LiquidacionGuardada> {
  const { data } = await axiosAuth.patch(`${base()}/settlements/${encodeURIComponent(id)}/recalculate`);
  return data;
}

export async function liquidarLiquidacion(id: string): Promise<LiquidacionGuardada> {
  const { data } = await axiosAuth.patch(`${base()}/settlements/${encodeURIComponent(id)}/liquidate`);
  return data;
}

export async function eliminarLiquidacion(id: string): Promise<void> {
  await axiosAuth.delete(`${base()}/settlements/${encodeURIComponent(id)}`);
}

export async function getComisionesMp(periodo: Periodo): Promise<ComisionesMp> {
  const { data } = await axiosAuth.get(`${base()}/mercadopago-commissions`, { params: periodo });
  return data;
}
