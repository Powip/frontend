/**
 * Refresco automático del módulo Repartidor: el repartidor confirma en el portal y el panel de Powip se pone al día
 * solo. Solo con la pestaña visible; el refresco de fondo no muestra spinner (isPending solo vale en la 1ª carga).
 */
export const DELIVERY_POLL_MS = 12_000;

export const DELIVERY_POLL_OPTIONS = {
  refetchInterval: DELIVERY_POLL_MS,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
} as const;
