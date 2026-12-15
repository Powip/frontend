"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PosFrame, usePosAcceso } from "@/features/pos/PosUi";

/** Entrada del módulo: todos llegan al mostrador. Sin acceso, PosFrame muestra el aviso. */
export default function PuntoDeVentaPage() {
  const acceso = usePosAcceso();
  const router = useRouter();
  useEffect(() => {
    if (acceso.data) router.replace("/punto-de-venta/vender");
  }, [acceso.data, router]);
  if (acceso.isError) return <PosFrame titulo="Punto de Venta">{null}</PosFrame>;
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Abriendo Punto de Venta…
    </div>
  );
}
