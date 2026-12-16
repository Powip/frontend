"use client";

import { useAuth } from "@/contexts/AuthContext";
import UpdateCostsView from "@/components/compras/UpdateCostsView";

// Compras › Actualizar costos.
export default function ActualizarCostosPage() {
  const { auth } = useAuth();
  return <UpdateCostsView key={`${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}`} />;
}
