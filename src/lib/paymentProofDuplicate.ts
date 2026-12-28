import axios from "axios";
import { useEffect, useState } from "react";
import axiosAuth from "@/lib/axiosAuth";
import { nroOperacionValido } from "@/lib/validarPagos";

/** Código que ms-ventas pone en el 409 cuando el Nº de operación o la captura ya se usó (Validar pagos v2.0, secciones 5 y 8; ver ms-ventas payment-proof-guard). */
export const PAYMENT_PROOF_DUPLICATE = "PAYMENT_PROOF_DUPLICATE";

/** Texto del 409 de comprobante repetido, o null si el error es otro. */
export function proofDuplicateMessage(error: unknown): string | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 409) return null;
  const data = error.response.data as { code?: string; message?: unknown } | undefined;
  if (data?.code !== PAYMENT_PROOF_DUPLICATE) return null;
  return typeof data.message === "string" && data.message ? data.message : "Este comprobante ya fue usado.";
}

export type OperationCheck =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ok"; message: string }
  /** Código corto (3 dígitos) que ya se usó: avisa, pero NO frena el registro. */
  | { state: "warning"; message: string }
  | { state: "duplicate"; message: string };

/** Convierte la respuesta de check-op: repetido bloquea, código corto repetido solo avisa. */
export function operationCheckResult(data: { available?: boolean; message?: string | null; warning?: string | null } | null | undefined): OperationCheck {
  if (data?.available === false) return { state: "duplicate", message: String(data.message ?? "Este Nº de operación ya fue usado.") };
  if (data?.warning) return { state: "warning", message: String(data.warning) };
  return { state: "ok", message: "✓ Nº de operación disponible" };
}

/**
 * Revisa en vivo (con pausa de 500 ms) si el Nº de operación ya existe en el negocio.
 * Solo avisa; el bloqueo real lo hace el servidor al registrar.
 */
export function useOperationCheck(
  paymentMethod: string,
  operation: string,
  excludePaymentId?: string,
): OperationCheck {
  const [result, setResult] = useState<OperationCheck>({ state: "idle" });
  const code = operation.trim();

  useEffect(() => {
    // Un código que no es válido (corto o solo ceros, como «000») no se consulta: la pantalla ya dice «Falta el Nº de operación».
    if (!paymentMethod || !nroOperacionValido(code)) {
      setResult({ state: "idle" });
      return;
    }
    let cancelled = false;
    setResult({ state: "checking" });
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosAuth.post(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/check-op`,
          { paymentMethod, externalReference: code, excludePaymentId },
        );
        if (cancelled) return;
        setResult(operationCheckResult(data));
      } catch {
        // Si la revisión falla, no se bloquea nada: el servidor decide al registrar.
        if (!cancelled) setResult({ state: "idle" });
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [paymentMethod, code, excludePaymentId]);

  return result;
}
