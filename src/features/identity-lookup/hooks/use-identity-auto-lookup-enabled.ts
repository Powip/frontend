import { createContext, useContext } from "react";
import { AuthContext } from "@/contexts/AuthContext";
import { isIdentityAutoLookupEnabled } from "../utils/identity-auto-lookup.util";

// Sin AuthProvider (tests, Storybook) o con AuthContext mockeado, la búsqueda
// automática queda apagada en vez de romper el formulario.
const NO_AUTH_CONTEXT = createContext(undefined) as unknown as typeof AuthContext;

/** ¿La empresa con sesión tiene encendida la búsqueda automática de DNI/RUC? */
export function useIdentityAutoLookupEnabled(): boolean {
  const ctx = useContext(AuthContext ?? NO_AUTH_CONTEXT);
  return isIdentityAutoLookupEnabled(ctx?.auth?.company?.id);
}
