import { useAuth } from "@/contexts/AuthContext";
import { useGuiasV23 } from "@/hooks/useGuiasV23";

/** FEAT-43 T3 (spec §17) — con la versión 2.3, el Excel de Guías, Rastreo y Liquidaciones es solo del administrador. */
export function useCanExportGuides(): boolean {
  const { auth } = useAuth();
  const v23 = useGuiasV23();
  return !v23 || auth?.user?.role?.toUpperCase() === "ADMINISTRADOR";
}
