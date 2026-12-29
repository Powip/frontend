"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import type { MotivoRechazo, PagoFinanzas } from "@/services/validarPagosService";
import { MOTIVOS, motivoPreseleccionado, soles } from "@/lib/validarPagos";

export function ModalRechazo({ pago, abierto, ocupado, onCerrar, onConfirmar }: {
  pago: PagoFinanzas | null; abierto: boolean; ocupado: boolean; onCerrar: () => void;
  onConfirmar: (motivo: MotivoRechazo, nota: string) => void;
}) {
  const [motivo, setMotivo] = useState<MotivoRechazo>("NO_LLEGO");
  const [nota, setNota] = useState("");
  useEffect(() => {
    if (abierto && pago) { setMotivo(motivoPreseleccionado(pago)); setNota(""); }
  }, [abierto, pago]);
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md" data-testid="modal-rechazo">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Rechazar pago {pago ? soles(pago.monto) : ""}</DialogTitle>
          <DialogDescription>{pago?.orderNumber} · {pago?.cliente}. La vendedora recibe el aviso con el motivo.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2" role="radiogroup" aria-label="Motivo">
          {MOTIVOS.map((m) => (
            <label key={m.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${motivo === m.value ? "border-[#4C2FB5] bg-[#4C2FB5]/5" : ""}`}>
              <input type="radio" name="motivo" checked={motivo === m.value} onChange={() => setMotivo(m.value)} data-testid={`motivo-${m.value}`} />
              {m.label}
            </label>
          ))}
          <Textarea placeholder="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} rows={2} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
          <Button variant="destructive" disabled={ocupado} onClick={() => onConfirmar(motivo, nota)} data-testid="confirmar-rechazo">Rechazar pago</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ModalMonto({ pago, abierto, ocupado, guardar = "Guardar monto", onCerrar, onConfirmar }: {
  pago: Pick<PagoFinanzas, "monto"> | null; guardar?: string; abierto: boolean; ocupado: boolean; onCerrar: () => void;
  onConfirmar: (monto: number, nota: string) => void;
}) {
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  useEffect(() => {
    if (abierto && pago) { setMonto(String(pago.monto)); setNota(""); }
  }, [abierto, pago]);
  const n = Number(monto);
  const motivo = nota.trim();
  const valido = Number.isFinite(n) && n > 0 && motivo !== "";
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-sm" data-testid="modal-monto">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Corregir monto</DialogTitle>
          <DialogDescription>Declarado {pago ? soles(pago.monto) : ""}. Queda en el historial quién lo cambió.</DialogDescription>
        </DialogHeader>
        <Input type="number" min="0" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} data-testid="input-monto" />
        <label className="space-y-1 text-xs text-[#6B7280]">
          <span>Motivo <span className="text-red-600">*</span></span>
          <Textarea placeholder="Por qué cambia el monto" value={nota} maxLength={400} onChange={(e) => setNota(e.target.value)} rows={2} data-testid="motivo-monto" />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
          <Button disabled={!valido || ocupado} onClick={() => onConfirmar(n, motivo)} data-testid="confirmar-monto">{guardar}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ModalLote({ pagos, aviso, adminNombre, abierto, ocupado, onCerrar, onConfirmar }: {
  pagos: PagoFinanzas[]; aviso: number; adminNombre: string; abierto: boolean; ocupado: boolean;
  onCerrar: () => void; onConfirmar: () => void;
}) {
  const total = pagos.reduce((s, p) => s + p.monto, 0);
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-lg" data-testid="modal-lote">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Aprobar {pagos.length} pagos · {soles(total)}</DialogTitle>
          <DialogDescription>Solo entran los que coinciden en todo lo que se puede revisar.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
          {pagos.map((p) => (
            <li key={p.id} className="flex justify-between px-3 py-1.5">
              <span>{p.orderNumber} · {p.cliente}</span>
              <span className="font-medium">{soles(p.monto)}</span>
            </li>
          ))}
        </ul>
        {aviso > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">{aviso} pagos se quedan fuera: hay que revisarlos uno por uno.</p>}
        <p className="text-xs text-[#6B7280]">Queda registrado que lo aprobó {adminNombre} (Administrador). Tienes 6 s para deshacer.</p>
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
          <Button disabled={ocupado || pagos.length === 0} onClick={onConfirmar} data-testid="confirmar-lote">Aprobar {pagos.length} pagos</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Lightbox({ pagos, indice, setIndice, puedeValidar, onAprobarSiguiente, onCerrar }: {
  pagos: PagoFinanzas[]; indice: number; setIndice: (i: number) => void; puedeValidar: boolean;
  onAprobarSiguiente: (p: PagoFinanzas) => void; onCerrar: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [giro, setGiro] = useState(0);
  const p = pagos[indice];
  useEffect(() => { setZoom(1); setGiro(0); }, [indice]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowLeft" && indice > 0) setIndice(indice - 1);
      if (e.key === "ArrowRight" && indice < pagos.length - 1) setIndice(indice + 1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [indice, pagos.length, setIndice, onCerrar]);
  if (!p) return null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/85" data-testid="lightbox" role="dialog" aria-label="Vista ampliada">
      <div className="flex items-center gap-2 px-4 py-2 text-sm text-white">
        <span className="font-medium">{p.orderNumber} · {p.cliente} · {soles(p.monto)}</span>
        <span className="ml-auto flex items-center gap-1">
          <Button size="icon-sm" variant="secondary" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Acercar"><ZoomIn /></Button>
          <Button size="icon-sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Alejar"><ZoomOut /></Button>
          <Button size="icon-sm" variant="secondary" onClick={() => setGiro((g) => g + 90)} aria-label="Girar"><RotateCw /></Button>
          <Button size="icon-sm" variant="secondary" onClick={onCerrar} aria-label="Cerrar"><X /></Button>
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto">
        <Button size="icon" variant="secondary" className="absolute left-3" disabled={indice === 0} onClick={() => setIndice(indice - 1)} aria-label="Anterior"><ChevronLeft /></Button>
        {p.comprobanteUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.comprobanteUrl} alt="Comprobante ampliado" style={{ transform: `scale(${zoom}) rotate(${giro}deg)` }} className="max-h-full max-w-full object-contain transition-transform" />
        )}
        <Button size="icon" variant="secondary" className="absolute right-3" disabled={indice >= pagos.length - 1} onClick={() => setIndice(indice + 1)} aria-label="Siguiente"><ChevronRight /></Button>
      </div>
      <div className="flex justify-center gap-2 px-4 py-2">
        {puedeValidar && p.estado === "POR_VALIDAR" && !p.repetido && (
          <Button onClick={() => onAprobarSiguiente(p)} data-testid="lightbox-aprobar">Aprobar y siguiente</Button>
        )}
        <span className="self-center text-xs text-white/70">Esc cierra · ← → cambia</span>
      </div>
    </div>
  );
}
