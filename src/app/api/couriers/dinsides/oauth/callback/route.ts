import { proxyDinsidesCallback } from "@/lib/server/dinsidesOAuthProxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return proxyDinsidesCallback(request);
}
