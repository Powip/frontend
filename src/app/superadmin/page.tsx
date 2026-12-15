"use client";

import { ResumenView } from "./_components/ResumenView";

// FEAT-37 — Resumen del superadmin. La guarda y el armazón (menú lateral y barra superior) viven en
// _components/armazon/ArmazonSuperadmin.tsx, que renderiza layout.tsx.
export default function SuperadminPage() {
  return <ResumenView />;
}
