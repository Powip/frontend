"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { type PaymentProofPolicy, paymentProofPolicyService } from "@/services/paymentProofPolicyService";

const SIN_AJUSTE: PaymentProofPolicy = { exemptRoles: [], exempt: false, canEdit: false };
const VIGENCIA_MS = 60_000;

// Caché por empresa y usuario: varias pantallas lo piden a la vez y el ajuste cambia muy poco.
const cache = new Map<string, { at: number; policy: PaymentProofPolicy }>();
const enCurso = new Map<string, Promise<PaymentProofPolicy>>();
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function pedir(clave: string): Promise<PaymentProofPolicy> {
  const vigente = cache.get(clave);
  if (vigente && Date.now() - vigente.at < VIGENCIA_MS) return Promise.resolve(vigente.policy);
  let p = enCurso.get(clave);
  if (!p) {
    p = paymentProofPolicyService
      .get()
      .then((policy) => { cache.set(clave, { at: Date.now(), policy }); return policy; })
      .finally(() => enCurso.delete(clave));
    enCurso.set(clave, p);
  }
  return p;
}

/** Guarda lo que devolvió el servidor al cambiar el ajuste, para que todas las pantallas lo vean ya. */
export function setPaymentProofPolicyCache(clave: string, policy: Partial<PaymentProofPolicy>) {
  // Si la respuesta viene incompleta, se conserva lo que ya se sabía: guardar no debe quitar el botón al administrador.
  const previa = cache.get(clave)?.policy ?? SIN_AJUSTE;
  cache.set(clave, {
    at: Date.now(),
    policy: {
      exemptRoles: policy.exemptRoles ?? previa.exemptRoles,
      exempt: policy.exempt ?? previa.exempt,
      canEdit: policy.canEdit ?? previa.canEdit,
    },
  });
  avisar();
}

/**
 * Ajuste «comprobante por perfil» de la empresa. Si no carga o falla, se queda como hoy:
 * comprobante obligatorio (el servidor decide igual al registrar).
 */
export function usePaymentProofPolicy() {
  // useAuth lanza si no hay proveedor (pantallas sueltas, pruebas): ahí no se consulta y queda como hoy.
  // El hook se llama siempre, en el mismo orden; solo se atrapa el error que lanza por dentro.
  let auth: ReturnType<typeof useAuth>["auth"] | undefined;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    auth = useAuth().auth;
  } catch {
    auth = undefined;
  }
  const companyId = auth?.company?.id ?? "";
  const userId = auth?.user?.id ?? "";
  const clave = companyId && userId ? `${companyId}:${userId}` : "";
  const [, vuelta] = useState(0);

  useEffect(() => {
    const f = () => vuelta((n) => n + 1);
    oyentes.add(f);
    return () => { oyentes.delete(f); };
  }, []);

  useEffect(() => {
    if (!clave) return;
    let vivo = true;
    pedir(clave).then(() => vivo && vuelta((n) => n + 1)).catch(() => undefined);
    return () => { vivo = false; };
  }, [clave]);

  const refetch = useCallback(async () => { cache.delete(clave); if (clave) await pedir(clave).catch(() => undefined); avisar(); }, [clave]);
  const policy = (clave && cache.get(clave)?.policy) || SIN_AJUSTE;
  return { policy, exempt: policy.exempt, canEdit: policy.canEdit, loading: !!clave && !cache.has(clave), refetch, queryKey: clave };
}
