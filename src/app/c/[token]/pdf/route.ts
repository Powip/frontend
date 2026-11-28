import { NextResponse } from "next/server";
import { GATEWAY } from "@/lib/gateway";
import { buildQuotationPdf } from "@/lib/quotations/quotationPdf";
import type { PublicQuotation } from "@/types/quotations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de la cotización para el cliente: mismo contenido que el link público /c/<token>. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(token))
    return NextResponse.json({ message: "Cotización no encontrada." }, { status: 404 });
  const base = (process.env.QUOTATIONS_PUBLIC_API || `${GATEWAY.ventas}/public/quotations`).replace(
    /\/$/,
    "",
  );
  let response: Response;
  try {
    response = await fetch(`${base}/${encodeURIComponent(token)}`, { cache: "no-store" });
  } catch {
    return NextResponse.json({ message: "No se pudo obtener la cotización." }, { status: 502 });
  }
  if (!response.ok)
    return NextResponse.json(
      {
        message:
          response.status === 404
            ? "Cotización no encontrada."
            : "No se pudo obtener la cotización.",
      },
      { status: response.status === 404 ? 404 : 502 },
    );
  const quote = (await response.json()) as PublicQuotation;
  const origin = new URL(request.url).origin;
  const bytes = await buildQuotationPdf(quote, `${origin}/c/${encodeURIComponent(token)}`);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="cotizacion-${quote.number.replace(/[^A-Za-z0-9_-]/g, "")}.pdf"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
