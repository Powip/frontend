import { createContext, useContext } from "react";
import { AuthContext } from "@/contexts/AuthContext";
import { isIdentityAutoLookupEnabled } from "../utils/identity-auto-lookup.util";

// Sin AuthProvider (tests, Storybook) o con AuthContext mockeado no hay empresa:
// vale lo que diga la variable (prendida salvo "off" o una lista de empresas).
const NO_AUTH_CONTEXT = createContext(undefined) as unknown as typeof AuthContext;

/** ¿La empresa con sesión tiene prendida la búsqueda automática de DNI/RUC? */
export function useIdentityAutoLookupEnabled(): boolean {
  const ctx = useContext(AuthContext ?? NO_AUTH_CONTEXT);
  return isIdentityAutoLookupEnabled(ctx?.auth?.company?.id);
}
