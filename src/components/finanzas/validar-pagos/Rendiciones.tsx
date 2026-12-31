"use client";

import { Check, Maximize2, Pencil, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { soles } from "@/lib/validarPagos";
import type { PorRendir, Rendicion } from "@/services/validarPagosService";

const PILDORA = "shrink-0 rounded-full bg-[#e3f1fd] px-2 text-[11px] text-[#1d5d92]";
const ruta = (r: Pick<Rendicion, "courierName" | "guideNumber" | "linkLabel">) =>
  `${r.courierName} · ${r.guideNumber ?? r.linkLabel}`;

export function FilaRendicion({
  rendicion: r,
  elegida,
  onElegir,
}: {
  rendicion: Rendicion;
  elegida: boolean;
  onElegir: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onElegir}
      data-testid="fila-rendicion"
      className={`flex w-full items-start gap-2 border-b px-3 py-2 text-left hover:bg-gray-50 ${elegida ? "bg-[#4C2FB5]/5 ring-1 ring-inset ring-[#4C2FB5]" : ""}`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-[#1F2937]">{r.driverName}</span>
          <span className={PILDORA}>Rendición</span>
        </span>
        <span className="block truncate text-xs text-[#6B7280]">{ruta(r)}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-[#1F2937]">{soles(r.amount)}</span>
    </button>
  );
}

/** Efectivo cobrado que todavía no trae comprobante: no hay nada que aprobar, solo se ve. */
export function PorRendirLista({ filas }: { filas: PorRendir[] }) {
  if (!filas.length) return null;
  return (
    <div className="border-b bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="por-rendir">
      <p className="font-semibold">Repartidores con efectivo por rendir</p>
      {filas.map((f) => (
        <p key={f.linkId} className="flex justify-between gap-2">
          <span className="min-w-0 truncate">
            {f.driverName} · {ruta(f)}
          </span>
          <span className="shrink-0 font-semibold">{soles(f.toRender)}</span>
        </p>
      ))}
    </div>
  );
}

export function DetalleRendicion({
  rendicion: r,
  puedeValidar,
  ocupado,
  onAprobar,
  onRechazar,
  onCorregir,
}: {
  rendicion: Rendicion;
  puedeValidar: boolean;
  ocupado: boolean;
  onAprobar: () => void;
  onRechazar: () => void;
  onCorregir: () => void;
}) {
  const falta = Math.round((r.expected - r.amount) * 100) / 100;
  const esPdf = /\.pdf(\?|$)/i.test(r.proofUrl);
  const datos: [string, string, boolean?][] = [
    ["Tipo", "Rendición de ruta"],
    ["Monto esperado", soles(r.expected)],
    ["Monto recibido", soles(r.amount), falta > 0],
    ["Método", r.method],
    ["Subido", new Date(r.createdAt).toLocaleString("es-PE", { timeZone: "America/Lima" })],
  ];
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="detalle-rendicion">
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-5 overflow-y-auto p-4 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
        <div>
          <div className="flex aspect-[3/4] max-h-[300px] items-center justify-center overflow-hidden rounded-xl border bg-gray-50">
            {esPdf ? (
              <span className="text-sm text-[#6B7280]">Comprobante en PDF</span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.proofUrl}
                alt="Comprobante del depósito"
                className="h-full w-full object-contain"
              />
            )}
          </div>
          <Button size="sm" variant="outline" className="mt-1" asChild>
            <a href={r.proofUrl} target="_blank" rel="noreferrer">
              <Maximize2 /> Ampliar
            </a>
          </Button>
        </div>
        <div className="text-sm text-[#1F2937]">
          <p className="font-[Montserrat] text-lg font-semibold">{r.driverName}</p>
          <p className="text-[#6B7280]">{ruta(r)}</p>
          <dl className="my-3 grid grid-cols-[130px_minmax(0,1fr)] gap-y-1.5">
            {datos.map(([titulo, valor, rojo]) => (
              <div key={titulo} className="contents">
                <dt className="text-[#6B7280]">{titulo}</dt>
                <dd className={`font-semibold ${rojo ? "text-red-700" : ""}`}>{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs">
            Cubre {r.orders.map((o) => `${o.orderNumber} (${soles(o.amount)})`).join(", ")}.{" "}
            {falta > 0 ? (
              <b className="text-red-700">
                Faltan {soles(falta)}: quedan como deuda del repartidor.
              </b>
            ) : (
              "Cuadra con lo que cobró."
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-white px-4 py-3">
        {puedeValidar ? (
          <>
            <Button variant="outline" size="sm" onClick={onCorregir} disabled={ocupado}>
              <Pencil /> Corregir monto
            </Button>
            <Button variant="destructive" size="sm" onClick={onRechazar} disabled={ocupado}>
              <X /> Rechazar
            </Button>
            <Button size="sm" onClick={onAprobar} disabled={ocupado}>
              <Check /> Aprobar {soles(r.amount)}
            </Button>
          </>
        ) : (
          <p className="text-xs text-[#6B7280]">No tienes permiso para esta acción.</p>
        )}
      </div>
    </div>
  );
}

export function ModalRechazoRendicion({
  rendicion,
  ocupado,
  onCerrar,
  onConfirmar,
}: {
  rendicion: Rendicion | null;
  ocupado: boolean;
  onCerrar: () => void;
  onConfirmar: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  useEffect(() => {
    if (rendicion) setMotivo("");
  }, [rendicion]);
  return (
    <Dialog open={!!rendicion} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">
            Rechazar rendición {rendicion ? soles(rendicion.amount) : ""}
          </DialogTitle>
          <DialogDescription>
            {rendicion?.driverName}. El monto vuelve a quedar por rendir.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Motivo del rechazo"
          placeholder="Por qué se rechaza"
          value={motivo}
          maxLength={300}
          onChange={(e) => setMotivo(e.target.value)}
          rows={2}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={ocupado || motivo.trim().length < 3}
            onClick={() => onConfirmar(motivo.trim())}
          >
            Rechazar rendición
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ModalQueCambio({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Qué cambió</DialogTitle>
          <DialogDescription className="sr-only">Novedades de Validar pagos</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>Entran los depósitos de los repartidores, con su foto.</li>
          <li>Entra el Yape o Plin que el cliente paga en la entrega.</li>
          <li>Validar un saldo habilita la clave de recojo de Shalom.</li>
          <li>Si corriges el monto, la diferencia sigue como saldo.</li>
        </ul>
        <DialogFooter>
          <Button onClick={onCerrar}>Entendido</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
