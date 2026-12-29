import type { ShippingQuote } from "@/features/shipping/types";
import type { FletePaga } from "./pagador";

/** FEAT-43 T2 (§10): «¿Quién paga el envío?» al registrar o confirmar una venta. */
export type EnvioModo = "gratis" | "cobrar" | "cliente";

export const ENVIO_OPCIONES: { modo: EnvioModo; label: string; hint: string }[] = [
  { modo: "gratis", label: "Envío gratis", hint: "Lo asume el negocio" },
  { modo: "cobrar", label: "Cobrar envío", hint: "Se suma a la venta" },
  { modo: "cliente", label: "Cliente paga al recibir", hint: "Se lo paga al courier" },
];

export const fletePagaDe = (modo: EnvioModo): FletePaga => (modo === "cliente" ? "cliente" : "negocio");

/** Cómo quedó guardado: sin pagador y con S/ 0.00 no se sabe si fue gratis. */
export function modoGuardado(fletePaga: FletePaga | null | undefined, envio: number): EnvioModo | null {
  if (fletePaga === "cliente") return "cliente";
  if (envio > 0) return "cobrar";
  return fletePaga === "negocio" ? "gratis" : null;
}

/** Lo que dice la regla del canal; «por coordinar» y «no envío» no definen quién paga. */
export function modoDeRegla(quote: ShippingQuote | null): EnvioModo | null {
  if (quote?.status !== "OK" || quote.charged == null) return null;
  if (quote.payer === "cliente") return "cliente";
  return quote.charged > 0 ? "cobrar" : "gratis";
}

/** Por qué no se puede guardar todavía; null = está bien. */
export function errorEnvio(input: { modo: EnvioModo | null; monto: number; enAgencia: boolean; aceptaCliente: boolean; courier: string | null }): string | null {
  const { modo, monto, enAgencia, aceptaCliente, courier } = input;
  if (!modo) return "Elige quién paga el envío";
  if (modo === "cliente" && !aceptaCliente) return `${courier || "Este courier"} no acepta que el cliente pague el envío`;
  if (modo === "cobrar" && !(monto > 0)) return "Escribe cuánto cobras de envío";
  if (modo === "cliente" && !enAgencia && !(monto > 0)) return "Escribe cuánto pagará el cliente por el envío";
  return null;
}
