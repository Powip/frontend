"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Pencil } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useRompeVistos } from "@/hooks/useCrmRompeVisto";
import { useByProduct } from "@/hooks/useCrmSaleProduct";
import { NATIVE_SELECT_CLASS } from "./format";

export type SeguimientosVista = "hoy" | "reglas" | "producto";

const BASE = "/comercial/ventas-chat";

/**
 * CRM v19 (cap. 41): mismo selector arriba de Rompe vistos y de Seguimientos (las dos siguen
 * en el menú): Rompe vistos de hoy · Reglas de seguimiento · Por producto.
 */
export function SeguimientosSelector({ current, onPick }: { current: SeguimientosVista; onPick?: (v: SeguimientosVista) => void }) {
  const rv = useRompeVistos("");
  const toSend = (rv.data?.kpis?.dueNow ?? 0) + (rv.data?.kpis?.late ?? 0);
  const items: Array<[SeguimientosVista, string, string]> = [
    ["hoy", "Rompe vistos de hoy", `${BASE}/rompe-vistos`],
    ["reglas", "Reglas de seguimiento", `${BASE}/seguimientos`],
    ["producto", "Por producto", `${BASE}/seguimientos?vista=producto`],
  ];
  return (
    <nav aria-label="Seguimientos" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border bg-muted/40 p-1" data-testid="seguimientos-selector">
      {items.map(([k, label, href]) => (
        <Link
          key={k}
          href={href}
          onClick={(e) => {
            // En la misma pantalla (Reglas ↔ Por producto) solo cambia la vista.
            if (onPick && k !== "hoy") {
              e.preventDefault();
              window.history.replaceState(null, "", href);
              onPick(k);
            }
          }}
          aria-current={current === k ? "page" : undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium",
            current === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-background hover:text-foreground",
          )}
        >
          {label}
          {k === "hoy" && toSend > 0 && (
            <span className={cn("rounded-full px-1.5 text-[11px]", current === k ? "bg-white/20" : "bg-primary/10 text-primary")}>{toSend}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Lee ?vista=producto en el cliente (sin useSearchParams, que exige Suspense en el build). */
export function useSeguimientosVista(): [SeguimientosVista, (v: SeguimientosVista) => void] {
  const [vista, setVista] = useState<SeguimientosVista>("reglas");
  useEffect(() => {
    setVista(new URLSearchParams(window.location.search).get("vista") === "producto" ? "producto" : "reglas");
  }, []);
  return [vista, setVista];
}

/** «Por producto»: productos activos con su rompe visto, secuencia y postventa. */
export function SeguimientosPorProducto() {
  const { stores } = useCrmMe();
  const [storeId, setStoreId] = useState<string | null>(null);
  useEffect(() => {
    if (!storeId && stores.length) setStoreId(stores[0].id);
  }, [stores, storeId]);
  const q = useByProduct(storeId);
  const rows = q.data ?? [];
  return (
    <section className="space-y-3" data-testid="seguimientos-por-producto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Seguimientos por producto</h2>
          <p className="text-sm text-muted-foreground">
            Rompe visto, secuencia y postventa de cada producto activo. Se editan en Productos en venta › Editar › Seguimiento.
          </p>
        </div>
        {stores.length > 1 && (
          <select aria-label="Tienda" className={cn(NATIVE_SELECT_CLASS, "w-full sm:w-64")} value={storeId ?? ""} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {q.isLoading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando productos…
        </p>
      ) : q.isError ? (
        <p className="text-sm text-destructive">{crmError(q.error).message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">La tienda no tiene productos activos en Productos en venta.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Producto</th>
                <th className="px-3 py-2 font-medium">Rompe visto</th>
                <th className="px-3 py-2 font-medium">Quién lo envía</th>
                <th className="px-3 py-2 font-medium">Secuencia</th>
                <th className="px-3 py-2 font-medium">Postventa · modo de uso</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.productId} data-testid="seg-producto-row">
                  <td className="px-3 py-2 font-medium">{r.name ?? "Producto"}</td>
                  <td className="px-3 py-2">
                    {r.rompeVisto.chips.length ? (
                      <span className="flex flex-wrap gap-1">
                        {r.rompeVisto.chips.map((c, i) => (
                          <Badge key={i} variant="secondary" className="font-normal">
                            {c}
                          </Badge>
                        ))}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{r.rompeVisto.active ? "Sin descuentos" : "Apagado"}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{r.rompeVisto.sender ?? "—"}</td>
                  <td className="px-3 py-2">{r.sequence}</td>
                  <td className="px-3 py-2">
                    {!r.postsale.on ? (
                      <span className="text-muted-foreground">Apagado</span>
                    ) : (
                      <Badge
                        variant="outline"
                        className={
                          r.postsale.status === "Listo"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                            : "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                        }
                      >
                        {r.postsale.status}
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`${BASE}/productos?${new URLSearchParams({ ...(storeId ? { tienda: storeId } : {}), editar: r.productId, tab: "rv" }).toString()}`}
                      >
                        <Pencil /> Editar
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
