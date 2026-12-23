"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { shouldDisplayNote } from "@/lib/logFilters";
import { historyActor, historyAuthor, isRawHistoryCode, type HistoryLogLike } from "@/lib/orderHistory";

interface LogEntry extends HistoryLogLike {
  id: string;
  timestamp: string;
}

const API = process.env.NEXT_PUBLIC_API_VENTAS;

/** Historial del pedido (mismo registro que «Ver comentarios») con caja para notas internas del equipo. */
export function CcMesaHistorial({ orderId }: { orderId: string }) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const logs = useQuery({
    queryKey: ["cc-mesa-log", orderId],
    queryFn: async () => (await axiosAuth.get<LogEntry[]>(`${API}/log-ventas/${orderId}`)).data,
    enabled: open,
  });
  const visibles = (logs.data ?? [])
    .filter((log) => !isRawHistoryCode(log) && (!log.isSystemGenerated || shouldDisplayNote(log.comentarios)))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const guardar = async () => {
    const texto = nota.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    try {
      await axiosAuth.post(`${API}/log-ventas`, {
        orderId,
        comentarios: texto,
        operacion: "COMMENT",
        userId: auth?.user?.id ?? null,
        userName: auth?.user?.email ?? null,
        data: {},
        isSystemGenerated: false,
      });
      setNota("");
      void queryClient.invalidateQueries({ queryKey: ["cc-mesa-log", orderId] });
    } catch {
      toast.error("No se pudo guardar el comentario");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <details className="rounded-lg border px-3 py-2" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer font-semibold">Historial</summary>
      <div className="mt-2 space-y-2">
        <Textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Escribe un comentario… (solo equipo)"
          rows={2}
          className="text-xs"
        />
        <Button size="sm" variant="outline" className="h-7" disabled={!nota.trim() || enviando} onClick={() => void guardar()}>
          Guardar comentario
        </Button>
        {logs.isLoading ? <p className="text-xs text-muted-foreground">Cargando…</p> : null}
        {logs.isError ? <p className="text-xs text-red-600">No se pudo cargar el historial.</p> : null}
        {open && logs.isSuccess && !visibles.length ? <p className="text-xs text-muted-foreground">Sin movimientos todavía.</p> : null}
        <ul className="max-h-56 space-y-1.5 overflow-y-auto">
          {visibles.map((log) => {
            const actor = historyActor(log);
            const autor = historyAuthor(log);
            return (
              <li key={log.id} className="border-l-2 border-border pl-2 text-xs">
                <span className="text-muted-foreground">
                  {new Date(log.timestamp).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {actor ? ` · ${actor}` : ""}
                  {autor ? ` · ${autor}` : ""}
                </span>
                <p className="break-words">{log.comentarios}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
