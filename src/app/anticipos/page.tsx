"use client";

import { Suspense } from "react";
import { AnticiposPage } from "@/features/anticipos/AnticiposPage";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Cargando anticipos…</p>}>
      <AnticiposPage />
    </Suspense>
  );
}
