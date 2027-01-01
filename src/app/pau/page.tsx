"use client";

import { Suspense } from "react";
import { PauHub } from "@/features/agente/pau/PauHub";

export default function PauPage() {
  return (
    <Suspense>
      <PauHub />
    </Suspense>
  );
}
