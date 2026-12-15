import { NextResponse } from "next/server";
import axios from "axios";
import { esUuid, leerComprobantesEmpresa, leerIntegracionesPorEmpresa, leerMonitor, leerServicios } from "@/lib/server/plataforma";
import { resolveSuperadminSession, SESION_NO_VALIDADA } from "@/lib/server/superadminSession";

/**
 * FEAT-37 — datos de la plataforma que el navegador no puede pedir: las rutas internas de los servicios solo aceptan
 * el token interno, que no sale del servidor. Cinco partes (`?parte=`):
 *
 * - `uso-addons` (T4-2): comprobantes emitidos por empresa en ms-sunat.
 * - `servicios` (plan 11): la salud de cada servicio y los problemas abiertos (SUNAT, Shalom, Olva, Flow y colas de stock).
 * - `monitor` (plan 18): volumen, uptime y estado de cada integración (ms-ventas y ms-integrations).
 * - `integraciones` (plan 18 F2): lo que cada empresa tiene conectado (ms-integrations), para Clientes y su ficha.
 * - `comprobantes` (T5-4): los comprobantes SUNAT de una empresa en 30 días (ms-sunat), para la ficha. Pide
 *   `&companyId=<uuid>`; otro valor responde 400 sin llamar a nadie.
 *
 * Como `shopify-health`, antes de usar el token se confirma con ms-auth que el JWT es de un superadmin
 * (`resolveSuperadminSession`). Si ms-auth no responde (503), no se llama a ninguna ruta interna. Si un backend no
 * responde, su bloque sale con error y el resto de la pantalla sigue (el valor se muestra «—»).
 */

const SUNAT_TIMEOUT_MS = 3000;
const CACHE_MS = 30_000;

type FilaEmitidos = { companyId: string; count: number };
type RespuestaSunat = { ok: true; from: string; to: string; rows: FilaEmitidos[] } | { ok: false };

// Caché en memoria del módulo: solo guarda respuestas buenas, 30 s. Varias pestañas del panel no le pegan a ms-sunat
// cada una; una falla no se guarda (el pedido siguiente vuelve a intentar).
let cache: { at: number; value: Extract<RespuestaSunat, { ok: true }> } | null = null;
let avisoVariablesFaltantes = false;

const SIN_DATO: RespuestaSunat = { ok: false };

async function leerEmitidos(): Promise<RespuestaSunat> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;

  const apiSunat = process.env.NEXT_PUBLIC_API_SUNAT;
  const token = process.env.INTERNAL_SERVICE_TOKEN;
  if (!apiSunat || !token) {
    if (!avisoVariablesFaltantes) {
      avisoVariablesFaltantes = true;
      console.error("superadmin/plataforma: falta NEXT_PUBLIC_API_SUNAT o INTERNAL_SERVICE_TOKEN; el uso de SUNAT no se muestra");
    }
    return SIN_DATO;
  }

  try {
    const res = await axios.get(`${apiSunat}/api/v1/internal/platform/emitted`, {
      headers: { "x-internal-token": token },
      timeout: SUNAT_TIMEOUT_MS,
    });
    const { from, to, rows } = res.data ?? {};
    if (!Array.isArray(rows)) {
      console.error("superadmin/plataforma: ms-sunat respondió sin filas");
      return SIN_DATO;
    }
    const value = { ok: true as const, from, to, rows: rows as FilaEmitidos[] };
    cache = { at: Date.now(), value };
    return value;
  } catch (err: any) {
    console.error("superadmin/plataforma: ms-sunat", err?.response?.status ?? err?.message);
    return SIN_DATO;
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return NextResponse.json({ error: "No authorization header" }, { status: 401 });
  }

  const session = await resolveSuperadminSession(authHeader);
  if (!session.ok) {
    const error =
      session.status === 401
        ? "Unauthorized"
        : session.status === 403
          ? "Forbidden: Superadmin access required"
          : SESION_NO_VALIDADA;
    return NextResponse.json({ error }, { status: session.status });
  }

  const params = new URL(request.url).searchParams;
  const parte = params.get("parte");
  if (parte === "uso-addons") return NextResponse.json({ sunat: await leerEmitidos() });
  if (parte === "servicios") return NextResponse.json(await leerServicios());
  if (parte === "monitor") return NextResponse.json(await leerMonitor());
  if (parte === "integraciones") return NextResponse.json(await leerIntegracionesPorEmpresa());
  if (parte === "comprobantes") {
    const companyId = params.get("companyId");
    if (!esUuid(companyId)) return NextResponse.json({ error: "companyId no válido" }, { status: 400 });
    return NextResponse.json(await leerComprobantesEmpresa(companyId));
  }
  return NextResponse.json({ error: "Parámetro parte no válido" }, { status: 400 });
}
