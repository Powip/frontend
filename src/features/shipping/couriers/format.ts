import type { TariffVersion } from "../types";

/** FEAT-39 — formato de la ficha del courier (montos en céntimos, días de Lima). */
export const soles = (cents: number) => `S/ ${(cents / 100).toFixed(2)}`;

/** Día de hoy en Lima (UTC-5 fijo, sin horario de verano), AAAA-MM-DD. */
export function limaToday(now = Date.now()): string {
  return new Date(now - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** AAAA-MM-DD → DD/MM/AAAA. */
export const dayLabel = (day: string) => day.split("-").reverse().join("/");

/** Una línea de lo que cobra una versión de tarifa (igual que la lista de ms-courier, sin el rango de la API). */
export function tariffLine(tariff: TariffVersion): string {
  const trip = tariff.perUnit === "TRIP" ? " por viaje" : "";
  switch (tariff.model) {
    case "API":
      return tariff.discountBp ? `Desde la API, ${tariff.discountBp / 100} % de descuento` : "Desde la API";
    case "VARIABLE":
      return "Monto variable por viaje (se reparte en la guía)";
    case "FLAT":
      return tariff.flatCents == null ? "Sin tarifa" : `Plana ${soles(tariff.flatCents)}${trip}`;
    case "REGION": {
      const parts = [
        tariff.limaCents != null && `Lima ${soles(tariff.limaCents)}`,
        tariff.callaoCents != null && `Callao ${soles(tariff.callaoCents)}`,
        tariff.provinceCents != null && `Provincia ${soles(tariff.provinceCents)}`,
      ].filter(Boolean);
      return parts.length ? `${parts.join(" · ")}${trip}` : "Sin tarifa";
    }
    case "ZONES": {
      const zones = tariff.zonePrices.map((price) => `${price.zoneName} ${soles(price.cents)}`).join(" · ");
      const outside = tariff.outsideMode === "AMOUNT" && tariff.outsideCents != null ? ` · fuera de zonas ${soles(tariff.outsideCents)}` : "";
      return `${zones || "Sin zonas"}${outside}${trip}`;
    }
  }
}

/** Cargos de una versión en una línea («Fallida S/ 5.00 · Recojo S/ 10.00»), o null si no tiene. */
export function chargesLine(tariff: TariffVersion): string | null {
  const parts = [
    tariff.codMode === "PCT" && tariff.codValue != null && `Comisión COD ${tariff.codValue / 100} %`,
    tariff.codMode === "FIXED" && tariff.codValue != null && `Comisión COD ${soles(tariff.codValue)}`,
    tariff.failedCents != null && `Fallida ${soles(tariff.failedCents)}`,
    tariff.returnCents != null && `Retorno ${soles(tariff.returnCents)}`,
    tariff.pickupCents != null && `Recojo ${soles(tariff.pickupCents)}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
