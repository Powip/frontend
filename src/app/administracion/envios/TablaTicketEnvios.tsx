"use client";

import type { FilaTicketEnvios } from "@/interfaces/IAdministracion";
import { cn } from "@/lib/utils";
import { formatNumber, formatSolesDecimales, SIN_DATO } from "@/features/panel-control/shared/utils/format";

/**
 * FEAT-39 T4d (spec §6.11) — ticket promedio por zona: Lima y Callao / Provincia / Total. La usan Administración › Envíos
 * y el widget de envíos del Panel. «Cobras» solo cuenta entregados (los gratis en 0); «pagas» también los rechazados.
 */
const conSigno = (monto: number | null) =>
  monto === null ? SIN_DATO : `${monto > 0 ? "+" : ""}${formatSolesDecimales(monto)}`;

export function TablaTicketEnvios({ filas }: { filas: FilaTicketEnvios[] }) {
  return (
    <div className="min-w-0 overflow-auto rounded-xl border border-pc-border-soft">
      <table className="w-full border-collapse text-[12.5px]">
        <caption className="sr-only">Ticket promedio de envío por zona</caption>
        <thead>
          <tr className="bg-pc-surface-muted text-[11px] uppercase tracking-wide text-pc-text-muted">
            {["Zona", "Pedidos", "Cobras en promedio", "Pagas en promedio", "Te deja por pedido", "% con envío gratis", "Gratis asumido"].map(
              (h, i) => (
                <th key={h} scope="col" className={cn("whitespace-nowrap px-2.5 py-2 font-semibold", i === 0 ? "text-left" : "text-right")}>
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.zona} className={cn("border-t border-pc-border-soft", f.zona === "TOTAL" && "font-semibold")}>
              <th scope="row" className="px-2.5 py-2 text-left font-semibold">
                {f.etiqueta}
              </th>
              <td className="px-2.5 py-2 text-right">{formatNumber(f.pedidos)}</td>
              <td className="px-2.5 py-2 text-right">{formatSolesDecimales(f.cobrasPromedio)}</td>
              <td className="px-2.5 py-2 text-right">{formatSolesDecimales(f.pagasPromedio)}</td>
              <td
                className={cn(
                  "px-2.5 py-2 text-right",
                  f.teDejaPorPedido !== null && f.teDejaPorPedido > 0 && "text-pc-ok",
                  f.teDejaPorPedido !== null && f.teDejaPorPedido < 0 && "text-pc-bad",
                )}
              >
                {conSigno(f.teDejaPorPedido)}
              </td>
              <td className="px-2.5 py-2 text-right">{f.porcentajeGratis === null ? SIN_DATO : `${f.porcentajeGratis.toFixed(0)}%`}</td>
              <td className="px-2.5 py-2 text-right">{f.gratisAsumido === 0 ? SIN_DATO : formatSolesDecimales(f.gratisAsumido)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
