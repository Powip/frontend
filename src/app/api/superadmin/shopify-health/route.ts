import { NextResponse } from "next/server";
import axios from "axios";
import { resolveSuperadminSession, SESION_NO_VALIDADA } from "@/lib/server/superadminSession";

/**
 * FEAT-22 M3 — proxy a GET /shopify/health; el token interno no sale del servidor.
 *
 * Esta ruta usa un token de servicio que ve todas las empresas: antes de usarlo se
 * confirma con ms-auth que el JWT es válido y de un superadmin, con la misma
 * validación que el middleware (`resolveSuperadminSession`, FEAT-37 T3-1).
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return NextResponse.json({ error: "No authorization header" }, { status: 401 });
  }

  const apiIntegrations = process.env.NEXT_PUBLIC_API_INTEGRATIONS;
  const token = process.env.INTERNAL_SERVICE_TOKEN;
  if (!apiIntegrations || !token) {
    return NextResponse.json(
      { error: "Falta configurar NEXT_PUBLIC_API_INTEGRATIONS o INTERNAL_SERVICE_TOKEN" },
      { status: 500 },
    );
  }

  const session = await resolveSuperadminSession(authHeader);
  if (!session.ok) {
    const error =
      session.status === 401 ? "Unauthorized" : session.status === 403 ? "Forbidden: Superadmin access required" : SESION_NO_VALIDADA;
    return NextResponse.json({ error }, { status: session.status });
  }

  try {
    const res = await axios.get(`${apiIntegrations}/shopify/health`, {
      headers: { "x-internal-token": token },
      timeout: 10000,
    });
    return NextResponse.json(res.data);
  } catch (err: any) {
    console.error("shopify-health:", err?.response?.status ?? err?.message);
    return NextResponse.json({ error: "No se pudo consultar ms-integrations" }, { status: 502 });
  }
}
