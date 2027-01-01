"use client";

import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { getProductosNuevos, type ItemPedidoCambio, type ProductoNuevo } from "@/services/cambiosService";
import { nombreNuevo } from "./cambios";

/** FEAT-44 T3 — por qué se cambia: primero las otras tallas y colores del mismo producto; al buscar, cualquiera de la tienda. */
export function ProductoNuevoPicker({ orderId, item, cantidad, onElegir, titulo = "Producto nuevo", conPrecio = false }: {
  orderId: string; item: ItemPedidoCambio; cantidad: number; onElegir: (p: ProductoNuevo) => void; titulo?: string; /** Muestra también el precio de las otras tallas. */ conPrecio?: boolean;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(texto.trim().length >= 2 ? texto.trim() : ""), 300);
    return () => clearTimeout(t);
  }, [texto]);
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: [SOLICITUDES_KEY, "productos", orderId, item.id, q],
    queryFn: ({ signal }) => getProductosNuevos(orderId, { itemId: item.id, ...(q ? { q } : {}) }, signal),
    retry: false,
    staleTime: 30_000,
  });
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{titulo}</Label>
      <Input id={id} value={texto} maxLength={80} onChange={(e) => setTexto(e.target.value)} placeholder="Busca otro producto por nombre o SKU" autoComplete="off" />
      {isError ? (
        <p role="alert" className="text-sm text-destructive">No se pudieron leer los productos. <button type="button" className="underline" onClick={() => void refetch()}>Reintentar</button></p>
      ) : !data ? (
        <p role="status" className="text-xs text-muted-foreground">Buscando...</p>
      ) : !data.length ? (
        <p className="text-xs text-muted-foreground">{q ? "Sin resultados." : "No tiene otra talla ni color. Busca otro producto."}</p>
      ) : (
        <ul className="max-h-52 overflow-y-auto rounded-md border" aria-label="Productos para el cambio" aria-busy={isFetching}>
          {data.map((p) => {
            // Para compensar tiene que valer algo.
            const alcanza = (p.stock === null || p.stock >= cantidad) && (!conPrecio || p.precio > 0);
            return (
              <li key={p.variantId}>
                <button type="button" disabled={!alcanza} onClick={() => onElegir(p)}
                  className="flex w-full flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{nombreNuevo(p)}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.stock === null ? "stock sin confirmar" : p.stock <= 0 ? "sin stock" : `${p.stock} u.`}{(conPrecio || !p.mismoProducto) && ` · precio ${soles(p.precio)}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
