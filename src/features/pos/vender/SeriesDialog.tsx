"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSaleUnits, trackingError } from "@/services/inventoryTrackingService";
import { inputCls } from "../PosUi";
import { type LineaCarrito, nombreSerie } from "../posCalc";

export interface UnidadElegida {
  id: string;
  code: string;
}

const POR_PAGINA = 20;
const normal = (s: string) => s.trim().toUpperCase();

/**
 * Elegir la serie o IMEI exacta de cada unidad de una línea del carrito.
 * Solo lista las unidades disponibles del almacén del punto de venta; las ya
 * vendidas no aparecen y el servidor rechaza la venta si otra caja la ganó antes.
 */
export function SeriesDialog({
  linea,
  inventoryId,
  usadas,
  onGuardar,
  onClose,
}: {
  linea: LineaCarrito | null;
  inventoryId: string;
  /** Series ya elegidas en otras líneas del carrito. */
  usadas: Set<string>;
  onGuardar: (unidades: UnidadElegida[]) => void;
  onClose: () => void;
}) {
  const [elegidas, setElegidas] = useState<UnidadElegida[]>([]);
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const abierta = !!linea;
  const tope = linea ? Math.max(0, Math.trunc(linea.qty)) : 0;
  const nombre = linea ? nombreSerie(linea) : "serie";

  // Al abrir: parte de lo que ya tenía la línea.
  useEffect(() => {
    if (!linea) return;
    setElegidas((linea.unitIds ?? []).map((id, k) => ({ id, code: linea.unitCodes?.[k] ?? id })));
    setTexto("");
    setQ("");
    setPage(1);
  }, [linea]);

  // Espera a que se deje de escribir (o de escanear) para buscar.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(texto.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [texto]);

  const consulta = useQuery({
    queryKey: ["pos", "series", linea?.variantId, inventoryId, q, page],
    queryFn: ({ signal }) =>
      getSaleUnits(
        {
          variantId: linea?.variantId as string,
          inventoryId,
          page,
          limit: POR_PAGINA,
          q: q || undefined,
        },
        signal,
      ),
    enabled: abierta && !!linea?.variantId && !!inventoryId,
    staleTime: 0,
  });

  const filas = useMemo(
    () => (consulta.data?.data ?? []).filter((u) => u.status === "AVAILABLE" && !usadas.has(u.id)),
    [consulta.data, usadas],
  );
  const paginas = Math.max(1, consulta.data?.meta.totalPages ?? 1);
  const elegida = (id: string) => elegidas.some((u) => u.id === id);
  const lleno = elegidas.length >= tope;

  const alternar = (u: UnidadElegida) =>
    setElegidas((a) =>
      a.some((x) => x.id === u.id)
        ? a.filter((x) => x.id !== u.id)
        : a.length >= tope
          ? a
          : [...a, { id: u.id, code: u.code }],
    );

  // Lector de código: Enter con el código exacto lo elige y deja la casilla lista para el siguiente.
  const alEnter = () => {
    const buscado = normal(texto);
    if (!buscado) return;
    const exacta = filas.find((u) => normal(u.normalizedCode ?? u.code) === buscado);
    if (exacta && !elegida(exacta.id) && !lleno) {
      alternar(exacta);
      setTexto("");
    }
  };

  const cargando = consulta.isFetching && !consulta.data;
  const error = consulta.isError
    ? trackingError(
        consulta.error,
        `No se pudieron consultar las ${nombre === "IMEI" ? "IMEI" : "series"} disponibles.`,
      )
    : "";

  return (
    <Dialog open={abierta} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Elegir {nombre}</DialogTitle>
          <DialogDescription>
            {linea?.nombre}. Elige una {nombre} por unidad: van{" "}
            <b data-testid="pos-series-cuenta">
              {elegidas.length} de {tope}
            </b>
            .
          </DialogDescription>
        </DialogHeader>

        {elegidas.length > 0 && (
          <ul aria-label={`${nombre} elegidas`} className="flex flex-wrap gap-1.5">
            {elegidas.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-1 rounded-full border border-[#4C2FB5]/30 bg-[#4C2FB5]/5 py-0.5 pr-1 pl-2.5 text-xs"
              >
                <code className="font-mono">{u.code}</code>
                <button
                  type="button"
                  aria-label={`Quitar ${nombre} ${u.code}`}
                  title={`Quitar ${nombre}`}
                  onClick={() => alternar(u)}
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-[#4C2FB5]/10 hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <input
          aria-label={`Buscar ${nombre}`}
          placeholder={`Buscar o escanear ${nombre}`}
          className={inputCls}
          value={texto}
          maxLength={100}
          autoFocus
          onChange={(ev) => setTexto(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              alEnter();
            }
          }}
        />

        <div className="min-h-24 space-y-1" data-testid="pos-series-lista">
          {cargando && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando{" "}
              {nombre === "IMEI" ? "IMEI" : "series"} disponibles…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {!cargando && !error && filas.length === 0 && (
            <p
              role="status"
              className="rounded-md border border-dashed p-3 text-sm text-muted-foreground"
            >
              {q
                ? `Ninguna ${nombre} disponible coincide con «${q}».`
                : `No hay ${nombre === "IMEI" ? "IMEI" : "series"} disponibles de este producto en el almacén. Recibe una compra con sus ${nombre === "IMEI" ? "IMEI" : "series"} o quita el producto.`}
            </p>
          )}
          {filas.map((u) => {
            const si = elegida(u.id);
            return (
              <button
                key={u.id}
                type="button"
                disabled={!si && lleno}
                aria-pressed={si}
                onClick={() => alternar(u)}
                className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  si
                    ? "border-[#4C2FB5] bg-[#4C2FB5]/5 font-medium"
                    : "hover:border-[#4C2FB5]/40 hover:bg-muted/50"
                }`}
              >
                <code className="font-mono">{u.code}</code>
                {si ? (
                  <span className="flex items-center gap-1 text-xs text-[#4C2FB5]">
                    <Check className="h-3.5 w-3.5" /> Elegida
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">Elegir</span>
                )}
              </button>
            );
          })}
          {lleno && filas.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Ya elegiste una {nombre} por cada unidad. Quita una para cambiarla o sube la cantidad.
            </p>
          )}
        </div>

        {paginas > 1 && (
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Anterior
            </Button>
            Página {page} de {paginas}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= paginas}
              onClick={() => setPage((p) => p + 1)}
            >
              Siguiente
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => {
              onGuardar(elegidas);
              onClose();
            }}
          >
            Listo ({elegidas.length} de {tope})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
