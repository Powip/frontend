"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getCourierCard,
  listDestinations,
  setDestinationAdjustment,
  shippingErrorMessage,
  syncCourierTariffs,
} from "../shippingService";
import type { ApiDestination, CourierCardDetail, DestinationStatus } from "../types";
import { selectClass } from "./fields";
import { soles } from "./format";

/**
 * FEAT-39 — destinos de un courier por API (Shalom por agencia, Olva por distrito): precio de la API, ajuste propio
 * («lo que de verdad te cobra») y estado. «Actualizar ahora» cotiza en segundo plano y se consulta hasta que termina.
 */
const POLL_MS = 4000;
const POLL_MAX = 75;
const STATUS_LABEL: Record<DestinationStatus, string> = { ACTIVA: "", NUEVA: "Nueva", NO_DISPONIBLE: "Ya no disponible" };

const destinationName = (d: ApiDestination) =>
  d.agencyName ?? ([d.district, d.province, d.department].filter(Boolean).join(", ") || d.destinationKey);

const syncedLabel = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" }) : "nunca";

export default function CourierApiDestinations({
  companyId,
  card,
  canManage,
  onCardChange,
}: {
  companyId: string;
  card: CourierCardDetail;
  canManage: boolean;
  onCardChange: (card: CourierCardDetail) => void;
}) {
  const provider = card.profile.integration === "OLVA" ? "Olva" : "Shalom";
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DestinationStatus | "">("");
  const [rows, setRows] = useState<ApiDestination[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(card.profile.lastSyncStatus === "EN_CURSO");
  const polls = useRef(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const data = await listDestinations(companyId, card.id, { q: query.trim() || undefined, status: status || undefined }, signal);
        setRows(data.destinations);
        setDrafts(Object.fromEntries(data.destinations.map((d) => [d.id, d.adjustmentCents == null ? "" : String(d.adjustmentCents / 100)])));
      } catch (err) {
        if (!signal?.aborted) setError(shippingErrorMessage(err, "No se pudieron cargar los destinos"));
      }
    },
    [companyId, card.id, query, status],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void load(controller.signal), query ? 300 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load, query]);

  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(async () => {
      polls.current += 1;
      try {
        const fresh = await getCourierCard(companyId, card.id);
        if (fresh.profile.lastSyncStatus !== "EN_CURSO" || polls.current >= POLL_MAX) {
          setPolling(false);
          onCardChange(fresh);
          void load();
        }
      } catch {
        if (polls.current >= POLL_MAX) setPolling(false);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [polling, companyId, card.id, onCardChange, load]);

  const sync = async () => {
    setError(null);
    try {
      await syncCourierTariffs(companyId, card.id);
      polls.current = 0;
      setPolling(true);
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo actualizar"));
    }
  };

  const saveAdjustment = async (row: ApiDestination) => {
    const raw = (drafts[row.id] ?? "").trim().replace(",", ".");
    const value = raw === "" ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0)) return setError("El ajuste tiene que ser un monto en soles");
    const current = row.adjustmentCents == null ? null : row.adjustmentCents / 100;
    if (value === current) return;
    setError(null);
    try {
      const saved = await setDestinationAdjustment(companyId, card.id, row.id, value);
      setRows((list) => list?.map((d) => (d.id === row.id ? { ...d, ...saved } : d)) ?? null);
    } catch (err) {
      setError(shippingErrorMessage(err));
      setDrafts((all) => ({ ...all, [row.id]: current == null ? "" : String(current) }));
    }
  };

  const { lastSyncAt, lastSyncStatus, lastSyncMessage } = card.profile;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
        <div>
          Origen: <b>API de {provider}</b> · última actualización {syncedLabel(lastSyncAt)}
          {lastSyncStatus && lastSyncStatus !== "OK" && lastSyncMessage && (
            <span className="block text-xs text-muted-foreground">{lastSyncMessage}</span>
          )}
        </div>
        {canManage && (
          <Button variant="outline" size="sm" onClick={() => void sync()} disabled={polling}>
            <RefreshCw className={`size-4 ${polling ? "animate-spin" : ""}`} aria-hidden />
            {polling ? "Actualizando…" : "Actualizar ahora"}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          aria-label="Buscar destino"
          placeholder={provider === "Shalom" ? "Buscar agencia o distrito" : "Buscar distrito"}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-xs"
        />
        <select
          aria-label="Estado del destino"
          className={`${selectClass} w-auto`}
          value={status}
          onChange={(event) => setStatus(event.target.value as DestinationStatus | "")}
        >
          <option value="">Todos</option>
          <option value="NUEVA">Nuevos</option>
          <option value="NO_DISPONIBLE">Ya no disponibles</option>
        </select>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {rows === null ? (
        <p className="text-sm text-muted-foreground">Cargando destinos…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          {query || status ? "Ningún destino coincide." : "Todavía no hay destinos cotizados: usa «Actualizar ahora»."}
        </p>
      ) : (
        <div className="max-h-[45vh] overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{provider === "Shalom" ? "Agencia" : "Distrito"}</th>
                <th className="px-3 py-2 text-right font-medium">Precio API</th>
                <th className="px-3 py-2 text-right font-medium">Ajuste (S/)</th>
                <th className="px-3 py-2 text-right font-medium">Te cobra</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const name = destinationName(d);
                return (
                  <tr key={d.id} className={`border-t ${d.status === "NO_DISPONIBLE" ? "opacity-60" : ""}`}>
                    <td className="px-3 py-1.5">
                      {name}
                      {d.agencyName && d.department && (
                        <span className="block text-xs text-muted-foreground">
                          {[d.district, d.province, d.department].filter(Boolean).join(", ")}
                        </span>
                      )}
                      {STATUS_LABEL[d.status] && (
                        <Badge variant={d.status === "NUEVA" ? "secondary" : "outline"} className="ml-1 text-[10px]">
                          {STATUS_LABEL[d.status]}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{d.apiCents == null ? "Sin precio" : soles(d.apiCents)}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Input
                        aria-label={`Ajuste de ${name} (S/)`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="—"
                        value={drafts[d.id] ?? ""}
                        disabled={!canManage || d.status === "NO_DISPONIBLE"}
                        onChange={(event) => setDrafts((all) => ({ ...all, [d.id]: event.target.value }))}
                        onBlur={() => void saveAdjustment(d)}
                        className="ml-auto h-8 w-24 text-right"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                      {d.finalCents == null ? "—" : soles(d.finalCents)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        El ajuste es lo que de verdad te cobra a ese destino (tarifa negociada) y se guarda al salir del campo. El descuento
        general se aplica cuando guardas la tarifa.
      </p>
    </div>
  );
}
