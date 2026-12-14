"use client";

import Link from "next/link";
import { PaginaProximamente } from "../_components/PaginaProximamente";

// FEAT-37 T6-1 — Página provisoria: la sección del menú todavía no está construida. La operación de la red de hoy
// (servicios, estado de las conexiones) vive en Integraciones.
export default function SuperadminOperacionPage() {
  return (
    <PaginaProximamente clave="operacion">
      <p className="text-center text-[13px] text-pc-text-muted">
        Mientras tanto, la operación de la red está en{" "}
        <Link href="/superadmin/integraciones" className="font-semibold text-pc-primary hover:underline">
          Integraciones
        </Link>
        .
      </p>
    </PaginaProximamente>
  );
}
