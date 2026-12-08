import { NextResponse } from "next/server";
import axios from "axios";
import { resolveSuperadminSession } from "@/lib/server/superadminSession";

/**
 * FEAT-37 T4-2 — datos de la plataforma que el navegador no puede pedir: ms-sunat solo acepta el token interno,
 * que no sale del servidor. Por ahora una sola parte, `uso-addons` (comprobantes emitidos por empresa).
 *
 * Como `shopify-health`, antes de usar el token se confirma con ms-auth que el JWT es de un superadmin
 * (`resolveSuperadminSession`). Si ms-sunat no responde, la ruta contesta 200 con `sunat.ok false`: el bloque cae
 * solo y el resto de la pantalla sigue (el uso de SUNAT se muestra «—»).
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
      session.status === 401 ? "Unauthorized" : session.status === 403 ? "Forbidden: Superadmin access required" : "No se pudo verificar la sesión";
    return NextResponse.json({ error }, { status: session.status });
  }

  const parte = new URL(request.url).searchParams.get("parte");
  if (parte !== "uso-addons") {
    return NextResponse.json({ error: "Parámetro parte no válido" }, { status: 400 });
  }

  return NextResponse.json({ sunat: await leerEmitidos() });
}
