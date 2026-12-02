"use client";

import type { TariffVersion } from "../types";
import { chargesLine, dayLabel, limaToday, tariffLine } from "./format";

/** FEAT-39 — versiones de la tarifa: una tarifa no se edita ni se borra, se reemplaza desde una fecha. */
export default function CourierHistory({ history }: { history: TariffVersion[] }) {
  const today = limaToday();
  if (!history.length) return <p className="text-sm text-muted-foreground">Este courier todavía no tiene tarifa.</p>;
  return (
    <ul aria-label="Versiones de la tarifa" className="space-y-2">
      {history.map((version) => {
        const when = version.validTo
          ? `${dayLabel(version.validFrom)} al ${dayLabel(version.validTo)}`
          : `Desde el ${dayLabel(version.validFrom)} · ${version.validFrom > today ? "programada" : "vigente"}`;
        const charges = chargesLine(version);
        return (
          <li key={version.id} className="rounded-md border px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">{when}</span>
            <span className="block font-medium">{tariffLine(version)}</span>
            {charges && <span className="block text-xs text-muted-foreground">{charges}</span>}
          </li>
        );
      })}
    </ul>
  );
}
