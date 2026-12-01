const SHOPIFY_CDN = "cdn.shopify.com";

/**
 * URL de una miniatura de `size` píxeles. El CDN de Shopify entrega la foto ya reducida con `width`: sin él, una
 * miniatura de 40 px baja la foto original (hasta 5 MB). Se pide al doble para pantallas retina. El resto queda igual.
 */
export function thumbUrl(src: string, size: number): string {
  if (!src.startsWith(`https://${SHOPIFY_CDN}/`)) return src;
  const url = new URL(src);
  url.searchParams.set("width", String(Math.ceil(size * 2)));
  return url.toString();
}
