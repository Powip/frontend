/** «Shalom — AREQUIPA / ISLAY / MOLLENDO / MOLLENDO CO» → «Shalom MOLLENDO CO», para hablarle al cliente. */
export function agenciaParaCliente(nombre?: string | null): string {
  const corta = nombre?.split(" / ").pop()?.replace(/^\s*shalom\b[\s—–-]*/i, "").trim();
  return corta ? `Shalom ${corta}` : "Shalom";
}
