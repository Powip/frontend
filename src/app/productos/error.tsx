"use client";

import { RouteErrorFallback } from "@/components/shared/RouteErrorFallback";

/** La vista baja sus partes por separado: si una ya no existe (hubo un despliegue), reintentar no alcanza y se recarga. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteErrorFallback error={error} reset={error.name === "ChunkLoadError" ? () => window.location.reload() : reset} section="Productos" />;
}
