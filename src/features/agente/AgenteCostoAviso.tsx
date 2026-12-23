"use client";
import { useQuery } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AGENTE_URL, getAgenteUso } from "./agenteApi";
import { formatearUsd } from "./conversacion";
import { useAgenteAcceso } from "./useAgenteAcceso";

/**
 * Aviso de costo del Agente de IA (Configuración y Usuarios y roles).
 * Solo se ve si el usuario tiene el agente; muestra el costo aproximado por pregunta y el uso del mes.
 */
export default function AgenteCostoAviso({ className = "" }: { className?: string }) {
  return AGENTE_URL ? <AvisoCosto className={className} /> : null;
}

function AvisoCosto({ className }: { className: string }) {
  const { auth } = useAuth();
  const { permitido } = useAgenteAcceso();
  const uso = useQuery({
    queryKey: ["agente-uso", auth?.user?.id ?? "", auth?.company?.id ?? ""],
    queryFn: getAgenteUso,
    enabled: permitido,
    retry: false,
    staleTime: 60_000,
  });
  if (!permitido) return null;
  const estimado = uso.data?.costoEstimadoUsd;
  return (
    <section
      aria-label="Costo de Pau, agente IA de Powip"
      data-testid="agente-costo-aviso"
      className={`flex gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm ${className}`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Bot className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 space-y-1">
        <p className="font-heading font-bold text-foreground">
          Pau, agente IA de Powip (piloto): tiene costo por uso
        </p>
        <p className="text-muted-foreground">
          Cada pregunta usa la IA de Anthropic. Costo aproximado:{" "}
          <strong className="text-foreground">{formatearUsd(estimado?.simple ?? 0.002)}</strong> por
          pregunta simple y{" "}
          <strong className="text-foreground">{formatearUsd(estimado?.compleja ?? 0.08)}</strong>{" "}
          por gestión de pedidos. Durante el piloto lo paga Powip.
        </p>
        <p className="text-xs text-muted-foreground">
          {uso.isLoading
            ? "Calculando el uso de este mes…"
            : uso.data
              ? `Este mes: ${uso.data.preguntasMes} ${uso.data.preguntasMes === 1 ? "pregunta" : "preguntas"} · ${formatearUsd(uso.data.costoMesUsd)}`
              : "No se pudo leer el uso de este mes."}
        </p>
      </div>
    </section>
  );
}
