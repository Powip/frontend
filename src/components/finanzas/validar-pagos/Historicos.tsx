"use client";

import { useState } from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PagoFinanzas } from "@/services/validarPagosService";
import { cuentaLabel, fechaLima, motivoLabel, ORIGEN_LABEL, sinComprobante, soles } from "@/lib/validarPagos";

export function TablaHistorica({ tipo, items, total, page, pageSize, isAdmin, puedeValidar, q, setQ, desde, hasta, setDesde, setHasta, exportando, setPage, onAbrir, onRevertir, onExportar }: {
  tipo: "APROBADO" | "RECHAZADO"; items: PagoFinanzas[]; total: number; page: number; pageSize: number;
  isAdmin: boolean; puedeValidar: boolean; q: string; setQ: (v: string) => void; setPage: (p: number) => void;
  desde: string; hasta: string; setDesde: (v: string) => void; setHasta: (v: string) => void; exportando: boolean;
  onAbrir: (p: PagoFinanzas) => void; onRevertir: (p: PagoFinanzas) => void; onExportar: () => void;
}) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const paginas = Math.max(1, Math.ceil(total / pageSize));
  const fechasAlReves = !!desde && !!hasta && desde > hasta;
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const copiar = async () => {
    const filas = items.filter((i) => sel.has(i.id)).map((i) => [i.orderNumber, i.cliente, i.monto, i.nroOperacion ?? ""].join("\t"));
    await navigator.clipboard.writeText(filas.join("\n"));
    toast.success(`${filas.length} copiados.`);
  };
  return (
    <div className="flex min-h-0 flex-col gap-2 lg:flex-1" data-testid={`tabla-${tipo.toLowerCase()}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-full sm:max-w-xs" placeholder="Buscar pedido, cliente o Nº de operación" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <label className="flex items-center gap-1.5 text-xs text-[#6B7280]">
          Desde
          <Input type="date" className="h-9 w-[10.5rem]" value={desde} max={hasta || undefined} data-testid="filtro-desde" onChange={(e) => { setDesde(e.target.value); setPage(1); }} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-[#6B7280]">
          Hasta
          <Input type="date" className="h-9 w-[10.5rem]" value={hasta} min={desde || undefined} data-testid="filtro-hasta" onChange={(e) => { setHasta(e.target.value); setPage(1); }} />
        </label>
        {(desde || hasta) && (
          <Button size="sm" variant="ghost" onClick={() => { setDesde(""); setHasta(""); setPage(1); }} data-testid="btn-limpiar-fechas">Limpiar fechas</Button>
        )}
        <span className="ml-auto flex flex-wrap gap-2">
          {tipo === "APROBADO" && <Button size="sm" variant="outline" disabled={sel.size === 0} onClick={copiar}><Copy /> Copiar seleccionados</Button>}
          <Button size="sm" variant="outline" onClick={onExportar} disabled={exportando} aria-busy={exportando} data-testid="btn-exportar">
            <Download /> {exportando ? "Preparando…" : "Exportar"}
          </Button>
        </span>
      </div>
      {fechasAlReves && <p className="text-xs text-red-600" data-testid="aviso-fechas">«Desde» es posterior a «Hasta»: no hay pagos en ese rango.</p>}
      <div className="max-h-[60vh] min-h-0 overflow-auto rounded-xl border bg-white lg:max-h-none lg:flex-1">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
            <tr>
              {tipo === "APROBADO" && <th className="w-8 px-3 py-2"></th>}
              <th className="px-3 py-2">Pedido</th>
              <th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Origen</th>
              <th className="px-3 py-2">Cuenta</th>
              <th className="px-3 py-2 text-right">Monto</th>
              <th className="px-3 py-2">{tipo === "APROBADO" ? "Validó" : "Motivo"}</th>
              <th className="px-3 py-2">Fecha</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-[#6B7280]">{tipo === "APROBADO" ? "Sin resultados" : "Sin rechazos"}</td></tr>
            )}
            {items.map((p) => (
              <tr key={p.id} className="cursor-pointer border-t hover:bg-gray-50" onClick={() => onAbrir(p)}>
                {tipo === "APROBADO" && (
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={sel.has(p.id)} onChange={() => alternar(p.id)} aria-label="Elegir" />
                  </td>
                )}
                <td className="px-3 py-2 font-medium">{p.orderNumber}{sinComprobante(p) && <span className="ml-2 rounded-full border border-amber-300 bg-amber-50 px-2 text-[11px] font-normal text-amber-800" data-testid="chip-sin-comprobante">Sin comprobante</span>}</td>
                <td className="px-3 py-2">{p.cliente}</td>
                <td className="px-3 py-2">{ORIGEN_LABEL[p.origen] ?? p.origen}</td>
                <td className="px-3 py-2 text-xs">{cuentaLabel(p)}</td>
                <td className="px-3 py-2 text-right font-semibold">{soles(p.monto)}</td>
                <td className="px-3 py-2 text-xs">
                  {tipo === "APROBADO" ? `${p.validadoPor ?? "—"}${p.enLote ? " · en lote" : ""}` : motivoLabel(p.motivoRechazo)}
                </td>
                <td className="px-3 py-2 text-xs text-[#6B7280]">{fechaLima(p.validadoEn ?? p.subidoEn)}</td>
                <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                  {tipo === "APROBADO" && isAdmin && !p.esLive && <Button size="sm" variant="outline" onClick={() => onRevertir(p)}>Revertir</Button>}
                  {tipo === "RECHAZADO" && puedeValidar && !p.esLive && <Button size="sm" variant="outline" onClick={() => onRevertir(p)} data-testid="btn-volver-revisar-fila">Volver a revisar</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-xs text-[#6B7280]">
        <span>{total} en total</span>
        <span className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          Página {page} de {paginas}
          <Button size="sm" variant="outline" disabled={page >= paginas} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </span>
      </div>
    </div>
  );
}
