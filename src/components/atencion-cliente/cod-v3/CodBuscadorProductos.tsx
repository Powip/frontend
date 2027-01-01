"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState } from "react";
import ProductSearchMatrix from "@/components/registrar-venta/ProductSearchMatrix";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import type { InventoryItemForSale } from "@/interfaces/IProduct";
import { agregarItemCod, type FichaCod, getProductosCod, type ProductoCod } from "@/services/codService";

const paraGrilla = (p: ProductoCod): InventoryItemForSale => ({
  inventoryItemId: p.variantId, variantId: p.variantId, productId: p.producto, productName: p.nombre, sku: p.sku ?? "", price: p.precio,
  availableStock: p.stock ?? 0, physicalStock: p.stock ?? 0, imageUrl: p.imagen, attributes: p.atributos ?? (p.variante ? { Variante: p.variante } : {}),
});
const sinPacks = () => [];

/** Agregar productos al lead con la misma grilla de color y talla de Registrar venta. Queda abierto para sumar varias variantes. */
export function CodBuscadorProductos({ ficha, acciones: { ocupado, accion } }: { ficha: FichaCod; acciones: AccionesFicha }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { const espera = setTimeout(() => setQ(texto.trim()), 300); return () => clearTimeout(espera); }, [texto]);
  const { data, isError, isFetching } = useQuery({
    queryKey: ["cod-productos", ficha.id, q], queryFn: ({ signal }) => getProductosCod(ficha.id, q, signal), enabled: abierto, staleTime: 60_000, retry: false,
  });
  const productos = useMemo(() => (data ?? []).map(paraGrilla), [data]);
  const enPedido = (variantId: string) => ficha.productos.reduce((suma, p) => suma + (p.variantId === variantId ? p.cantidad : 0), 0);
  const agregar = ({ variantId }: InventoryItemForSale) => {
    if (!ocupado) void accion(() => agregarItemCod(ficha.id, variantId, 1), "No se pudo agregar el producto.");
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: solo cierra la lista cuando el foco sale del buscador
    <div className="buscador" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}>
      <label htmlFor={id} className="sr-only">{`Agregar producto de ${ficha.tiendaNombre}`}</label>
      <input id={id} className="sel" type="search" autoComplete="off" placeholder={`＋ Agregar producto de ${ficha.tiendaNombre}: nombre o SKU…`} value={texto}
        onFocus={() => setAbierto(true)} onChange={(e) => { setTexto(e.target.value); setAbierto(true); }} />
      {abierto ? (
        // Con foco propio: tocar un espacio vacío de la grilla no la cierra.
        <div className="resultados" tabIndex={-1} aria-busy={ocupado}>
          {isError ? <p className="malo">No se pudo buscar. Intenta de nuevo.</p> : null}
          {!data && isFetching ? <p className="mut">Buscando…</p> : null}
          {data && !data.length ? <p className="mut">No hay productos con ese nombre.</p> : null}
          {data?.some((p) => p.stock === null) ? <p className="aviso xs">El pedido todavía no tiene almacén: no se puede ver el stock.</p> : null}
          {productos.length ? (
            <ProductSearchMatrix products={productos} query={q} loading={false} isAdmin={false} onAddVariant={agregar} qtyInCartByVariant={enPedido}
              modelQtyInCart={(nombre) => productos.reduce((suma, p) => suma + (p.productName === nombre ? enPedido(p.variantId) : 0), 0)} activePacksForProduct={sinPacks} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
