import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { catalogRedirectTarget } from "@/features/live/liveLinks";
export const metadata = { title: "Catálogo | POWIP Link", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Punto 21 (antes FEAT-33 A12): el link de siempre `/catalogo/{tienda}` sigue abriendo pero pasa al formato único
 * `/live/{tienda}` (con `?a=CÓDIGO` si lo trae). Sin código se agrega `canal=link`: el cliente conserva su canal
 * POWIP Link y su precio normal, o sea que usar el link viejo nunca cambia lo que paga.
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = (await searchParams) ?? {};
  const host = ((await headers()).get("host") || "").split(":")[0].toLowerCase();
  const onStoreSubdomain =
    /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]\.powip\.lat$/.test(host) &&
    !["www", "app", "api", "admin"].includes(host.split(".")[0]);
  redirect(catalogRedirectTarget({ slug, query, onStoreSubdomain }));
}
