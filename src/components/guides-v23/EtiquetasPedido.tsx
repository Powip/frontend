import { useCambiosPedido } from "@/hooks/useCambios";
import { cn } from "@/lib/utils";
import { ExchangeOrderTag } from "@/components/orders/exchange/ExchangeOrderTag";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { etiquetaRetorno } from "./retornos/textos";
import { accionCambio, type PedidoConCambios, quePasoTexto, SOLUCIONES, TIPO_CAMBIO } from "./cambios";

const base = "inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold";

/**
 * FEAT-44 §4 — bajo el N° de orden: «Venta» y una etiqueta por cada faltante o cambio, con en qué va. El pedido
 * vinculado lleva solo la suya. Sin `cambios` (empresa sin v2.3) no se dibuja nada.
 */
export function EtiquetasPedido({ pedido, conProductos, onVer, className }: {
  pedido: PedidoConCambios;
  /** Operaciones: también qué lleva el vinculado. */
  conProductos?: boolean;
  onVer: (cambioId: string) => void;
  className?: string;
}) {
  const { cambios, parentOrderNumber } = pedido;
  if (!cambios) return null;
  const vinculado = cambios.some((c) => c.esVinculado);
  const retorno = pedido.retorno ? etiquetaRetorno(pedido.retorno) : null;
  return (
    <div className={cn("mt-0.5 flex flex-col items-start gap-0.5", className)} data-testid="etiquetas-pedido">
      {!vinculado && parentOrderNumber && <ExchangeOrderTag order={pedido} className="whitespace-normal" />}
      {!vinculado && !parentOrderNumber && <span className={cn(base, "bg-[#eef0f4] text-[#4b5563] dark:bg-muted dark:text-muted-foreground")}>Venta</span>}
      {retorno && <span className={cn(base, "whitespace-normal bg-[#fdf0dc] text-[#8a3f05] dark:bg-amber-500/20 dark:text-amber-200")}>{retorno}</span>}
      {cambios.map((c) => {
        const t = TIPO_CAMBIO[c.tipo];
        return (
          <div key={c.id} className="flex flex-col items-start whitespace-normal">
            <button
              type="button"
              title={`Ver ${c.codigo}`}
              onClick={(e) => { e.stopPropagation(); onVer(c.id); }}
              className={cn(base, "hover:underline", c.abierto || c.esVinculado ? t.clase : "bg-[#f1e6fb] text-[#7a1fb5] dark:bg-violet-500/20 dark:text-violet-200")}
            >
              {t.icono} {c.abierto || c.esVinculado ? t.nombre.toUpperCase() : t.tuvo}
            </button>
            {c.abierto && <span className="text-[11px] text-muted-foreground">{c.situacion}</span>}
            {c.esVinculado && <span className="text-[11px] text-muted-foreground">de {c.origen}</span>}
            {conProductos && c.esVinculado && c.entrega.length > 0 && <span className="text-[11px]">Entrega {c.entrega.join(", ")}</span>}
            {conProductos && c.esVinculado && !c.porAgencia && !!c.recoge?.length && <span className="text-[11px]">Recoge {c.recoge.join(", ")}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** En una guía: qué es el pedido vinculado, de qué pedido viene y, si hay recojo, qué se deja y qué se trae. */
export function MarcaVinculado({ cambios }: Pick<PedidoConCambios, "cambios">) {
  const c = cambios?.find((x) => x.esVinculado);
  if (!c) return null;
  return (
    <>
      <span className={cn(base, TIPO_CAMBIO[c.tipo].clase)}>{TIPO_CAMBIO[c.tipo].icono} {TIPO_CAMBIO[c.tipo].nombre.toUpperCase()} de {c.origen}</span>
      {!c.porAgencia && !!c.recoge?.length && (
        <span className="text-xs font-normal">{c.entrega.length > 0 && <>Entrega {c.entrega.join(", ")} · </>}Recoge {c.recoge.join(", ")}</span>
      )}
    </>
  );
}

/** «Faltante o cambio» o «Ver cambio» en el menú «Más acciones» de un pedido; nada si no corresponde. */
export function ItemCambio({ pedido, onCambio }: {
  pedido: PedidoConCambios & { id: string; status: string };
  onCambio?: (orderId: string, cambioId?: string) => void;
}) {
  const accion = onCambio ? accionCambio(pedido) : null;
  if (!accion) return null;
  return <DropdownMenuItem onSelect={() => onCambio?.(pedido.id, "id" in accion ? accion.id : undefined)}>{accion.texto}</DropdownMenuItem>;
}

/** Bajo los productos del detalle: qué pasó con cada uno y en qué caso se resolvió. */
export function CambiosDeProductos({ orderId }: { orderId: string }) {
  const { data } = useCambiosPedido(orderId);
  const lineas = data?.cambios.filter((c) => c.estado !== "anulado" && c.orderId === orderId).flatMap((c) => c.lineas.map((l) => ({ c, l }))) ?? [];
  if (!lineas.length) return null;
  return (
    <ul className="space-y-1 rounded-lg border px-4 py-3 text-sm" data-testid="cambios-de-productos">
      {lineas.map(({ c, l }) => (
        <li key={`${c.id}-${l.itemId}`}><b>{l.nombre}</b>: {quePasoTexto(l.quePaso)} ({l.cantidad}) → {SOLUCIONES[l.quePaso].find(([s]) => s === l.solucion)?.[1]} · {c.codigo}</li>
      ))}
    </ul>
  );
}
