import { redirect } from "next/navigation";

/** «Códigos de entrega» es una pestaña de «Entregas por validar» (FEAT-43 T5). Los avisos viejos traen `?tab=`. */
export default async function CodigosEntregaPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const params = new URLSearchParams({ vista: "codigos" });
  if (typeof tab === "string") params.set("tab", tab);
  redirect(`/operaciones/entregas-por-validar?${params}`);
}
