"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { EquipoFrame, useEquipoAcceso } from "@/features/equipo/EquipoUi";

/** Entrada del módulo: el administrador va a Cuotas; el resto a Mi rendimiento. */
export default function EquipoPage() {
  const acceso = useEquipoAcceso();
  const router = useRouter();
  useEffect(() => {
    if (acceso.data)
      router.replace(acceso.data.esAdmin ? "/equipo/cuotas" : "/equipo/mi-rendimiento");
  }, [acceso.data, router]);
  if (acceso.isError) return <EquipoFrame titulo="Equipo">{null}</EquipoFrame>;
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Abriendo Equipo…
    </div>
  );
}
