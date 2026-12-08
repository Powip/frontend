"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getUsersMockupAccess } from "./usersMockupService";

/**
 * Las funciones nuevas del módulo solo se ven si ms-auth dice que esta cuenta está en la lista
 * de prueba (USERS_MOCKUP_ACCESS_EMAILS). Ante cualquier error se queda apagado.
 */
export function useUsersMockupAccess() {
  const { auth } = useAuth();
  const scope = `${auth?.user.id || ""}:${auth?.company?.id || ""}`;
  const [state, setState] = useState({ scope: "", enabled: false, loading: true });
  useEffect(() => {
    if (!auth?.user.id || !auth?.company?.id) {
      setState({ scope, enabled: false, loading: false });
      return;
    }
    const abort = new AbortController();
    setState({ scope, enabled: false, loading: true });
    getUsersMockupAccess(abort.signal)
      .then((enabled) => {
        if (!abort.signal.aborted) setState({ scope, enabled, loading: false });
      })
      .catch(() => {
        if (!abort.signal.aborted) setState({ scope, enabled: false, loading: false });
      });
    return () => abort.abort();
  }, [scope, auth?.user.id, auth?.company?.id]);
  return state.scope === scope ? state : { scope, enabled: false, loading: true };
}
