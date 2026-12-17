import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// FEAT-40 F3 — logo de cada tienda en ms-company (contratos.md §6.5). Mismo permiso que editar la tienda; la empresa
// la resuelve el servidor desde la tienda y la sesión. Los rechazos (403, 404, 413, 422) se propagan tal cual, con su
// estado HTTP, para que el editor los explique.

const companyBase = () => (process.env.NEXT_PUBLIC_API_COMPANY || GATEWAY.company).replace(/\/$/, "");

const logoUrl = (storeId: string) => `${companyBase()}/stores/${encodeURIComponent(storeId)}/logo`;

/**
 * Sube el logo (PNG o JPG, menos de 1 000 000 bytes) como multipart `file`. Lleva nombre `logo.png` / `logo.jpg` según
 * el tipo: ms-company guarda el objeto con el nombre del archivo y, sin él, lo deja como `<uuid>-blob` sin extensión.
 */
export async function uploadStoreLogo(storeId: string, file: Blob): Promise<{ logo_url: string }> {
  const form = new FormData();
  form.append("file", file, file.type === "image/png" ? "logo.png" : "logo.jpg");
  const { data } = await axiosAuth.post<{ logo_url?: string | null }>(logoUrl(storeId), form);
  if (typeof data?.logo_url !== "string" || !data.logo_url) throw new Error("El servidor no devolvió la URL del logo");
  return { logo_url: data.logo_url };
}

export async function deleteStoreLogo(storeId: string): Promise<void> {
  await axiosAuth.delete(logoUrl(storeId));
}
