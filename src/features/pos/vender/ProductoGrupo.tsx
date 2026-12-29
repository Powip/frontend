"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { PosProductoConfig } from "@/services/posService";
import { cn } from "@/lib/utils";
import { soles } from "../posCalc";
import { type GrupoProducto, type ItemCatalogo, nombreItem, nombreVariante } from "./carrito";

interface Props {
  grupo: GrupoProducto;
  cfg: Map<string, PosProductoConfig>;
  /** Fuerza el despliegue (p. ej. cuando la búsqueda deja pocos productos). */
  abierto?: boolean;
  onElegir: (i: ItemCatalogo) => void;
}

const rango = (g: GrupoProducto) =>
  g.precioMin === g.precioMax
    ? soles(g.precioMin)
    : `${soles(g.precioMin)} – ${soles(g.precioMax)}`;

const Stock = ({ n, receta }: { n: number; receta?: boolean }) => (
  <span
    className={cn(
      "text-[11px]",
      n > 0 ? "text-muted-foreground" : "font-semibold text-destructive",
    )}
  >
    Stock: {n}
    {receta ? " · Con receta" : ""}
  </span>
);

const Miniatura = ({ g }: { g: GrupoProducto }) =>
  g.imageUrl ? (
    // biome-ignore lint/performance/noImgElement: miniatura externa del catálogo
    <img
      src={g.imageUrl}
      alt=""
      loading="lazy"
      className="mb-2 h-20 w-full rounded-md object-cover"
    />
  ) : (
    <div className="mb-2 flex h-20 w-full items-center justify-center rounded-md bg-muted font-montserrat text-2xl font-bold text-muted-foreground">
      {g.productName.charAt(0).toUpperCase()}
    </div>
  );

/**
 * Una tarjeta por producto. Con una sola variante agrega directo; con varias se despliega
 * la lista de variantes (nombre, precio y stock) para escoger.
 */
export function ProductoGrupo({ grupo, cfg, abierto, onElegir }: Props) {
  const [manual, setManual] = useState(false);
  const unica = grupo.variantes.length === 1 ? grupo.variantes[0] : null;

  if (unica) {
    const c = cfg.get(unica.variantId);
    return (
      <button
        type="button"
        data-testid="pos-producto"
        onClick={() => onElegir(unica)}
        className="flex flex-col rounded-lg border p-2 text-left transition-colors hover:border-primary hover:bg-primary/5"
      >
        <Miniatura g={grupo} />
        <span className="line-clamp-2 text-xs font-medium text-foreground">
          {nombreItem(unica)}
        </span>
        <span className="mt-1 text-sm font-bold text-primary">
          {soles(unica.price)}
          {c?.pesable ? ` / ${c.unidadMedida || "kg"}` : ""}
        </span>
        <Stock n={Number(unica.availableStock) || 0} receta={c?.requiereReceta} />
      </button>
    );
  }

  const abre = abierto || manual;
  return (
    <div
      data-testid="pos-producto-grupo"
      className={cn(
        "flex flex-col rounded-lg border p-2 text-left",
        abre ? "col-span-full border-primary" : "hover:border-primary hover:bg-primary/5",
      )}
    >
      <button
        type="button"
        data-testid="pos-producto"
        aria-expanded={abre}
        onClick={() => setManual(!abre)}
        className={cn("text-left", abre ? "flex items-center gap-3" : "flex flex-col")}
      >
        {abre ? (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted font-montserrat text-lg font-bold text-muted-foreground">
            {grupo.imageUrl ? (
              // biome-ignore lint/performance/noImgElement: miniatura externa del catálogo
              <img src={grupo.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              grupo.productName.charAt(0).toUpperCase()
            )}
          </div>
        ) : (
          <Miniatura g={grupo} />
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-xs font-medium text-foreground">
            {grupo.productName}
          </span>
          <span className="mt-1 block text-sm font-bold text-primary">{rango(grupo)}</span>
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            {grupo.variantes.length} variantes
            <ChevronDown className={cn("h-3 w-3 transition-transform", abre && "rotate-180")} />
          </span>
        </span>
      </button>
      {abre && (
        <ul className="mt-2 divide-y rounded-md border" data-testid="pos-variantes">
          {grupo.variantes.map((v) => {
            const stock = Number(v.availableStock) || 0;
            const c = cfg.get(v.variantId);
            return (
              <li key={v.inventoryItemId}>
                <button
                  type="button"
                  data-testid="pos-variante"
                  onClick={() => onElegir(v)}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-primary/5"
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {nombreVariante(v)}
                  </span>
                  <span className="font-bold text-primary">
                    {soles(v.price)}
                    {c?.pesable ? ` / ${c.unidadMedida || "kg"}` : ""}
                  </span>
                  <span
                    data-testid="pos-variante-stock"
                    className={cn(
                      "w-24 text-right text-xs",
                      stock > 0 ? "text-muted-foreground" : "font-semibold text-destructive",
                    )}
                  >
                    Stock: {stock}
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
