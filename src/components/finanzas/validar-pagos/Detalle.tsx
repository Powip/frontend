"use client";

import { Check, Download, Maximize2, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import type { Chequeo, PagoFinanzas } from "@/services/validarPagosService";
import { SIN_IA, buscaEn, cuentaLabel, fechaLima, haceX, motivoLabel, ORIGEN_LABEL, sinComprobante, soles } from "@/lib/validarPagos";

const ACCION_TEXTO: Record<string, string> = {
  REGISTRADO: "Registrado",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
  MONTO_CORREGIDO: "Monto corregido",
  REVERTIDO: "Revertido a por validar",
};

function Tarjeta({ titulo, estado, texto }: { titulo: string; estado: Chequeo; texto: string }) {
  const clase =
    estado === "OK"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : estado === "ROJO"
        ? "border-red-200 bg-red-50 text-red-800"
        : estado === "AMBAR"
          ? "border-amber-200 bg-amber-50 text-amber-800"
          : "border-gray-200 bg-gray-50 text-[#6B7280]";
  return (
    <div className={`min-w-0 rounded-lg border p-2 ${clase}`} data-testid={`chequeo-${titulo}`}>
      <p className="break-words text-[11px] font-semibold uppercase leading-tight tracking-wide">{titulo}</p>
      <p className="mt-0.5 break-words text-xs leading-snug">{texto}</p>
    </div>
  );
}

export interface DetalleProps {
  pago: PagoFinanzas;
  isAdmin: boolean;
  puedeValidar: boolean;
  ocupado: boolean;
  onAprobar: () => void;
  onRechazar: () => void;
  onCorregir: () => void;
  onAmpliar: () => void;
  onRevertir: () => void;
}

export function Detalle({ pago: p, isAdmin, puedeValidar, ocupado, onAprobar, onRechazar, onCorregir, onAmpliar, onRevertir }: DetalleProps) {
  const esPdf = !!p.comprobanteUrl && /\.pdf(\?|$)/i.test(p.comprobanteUrl);
  const pendiente = p.estado === "POR_VALIDAR";
  const guiasV23 = useGuiasV23();
  const busca = buscaEn(p);
  const distinto = Math.abs(p.monto - p.montoComprobante) > 0.009;
  const op = p.chequeos.nroOperacion;
  const cap = p.chequeos.captura;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="detalle-pago">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-[#C0DDDE]/30 px-3 py-2 text-xs text-[#1F2937]">
          <span className="font-semibold">{p.orderNumber ?? "Sin pedido"}</span>
          <span>{p.cliente}</span>
          <span className="text-[#6B7280]">{ORIGEN_LABEL[p.origen] ?? p.origen}</span>
          {p.vendedor && <span className="text-[#6B7280]">Vendedor: {p.vendedor}</span>}
          <span className="text-[#6B7280]">Subido {haceX(p.minutos)}{p.subidoPor ? ` por ${p.subidoPor}` : ""}</span>
        </div>

        {guiasV23 && p.delRepartidor && (
          <p className="rounded-lg bg-[#e3f1fd] px-3 py-2 text-xs text-[#1d5d92]" data-testid="pago-repartidor">
            <b>{p.metodo === "EFECTIVO" ? "Efectivo de la ruta" : "Yape/Plin en la entrega"}.</b>{" "}
            {pendiente && p.metodo !== "EFECTIVO" && "El repartidor subió esta foto. Al aprobar, el pago queda en el pedido."}
          </p>
        )}

        {sinComprobante(p) && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="banner-sin-comprobante">
            <p className="font-semibold">Sin comprobante</p>
            <p className="text-xs">Se registró sin captura. Revisa el Nº de operación contra el banco antes de aprobar.</p>
          </div>
        )}

        {p.repetido && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="banner-repetido">
            <p className="font-semibold">Comprobante repetido</p>
            <p className="text-xs">
              {p.duplicado
                ? `Ya se usó ${p.duplicado.by === "image" ? "esta misma captura" : "este Nº de operación"} en ${p.duplicado.orderNumber ?? "otro pedido"}${p.duplicado.customerName ? ` (${p.duplicado.customerName})` : ""}, ${soles(p.duplicado.amount)}${p.duplicado.approvedBy ? `, aprobado por ${p.duplicado.approvedBy}` : ""}. No se puede aprobar.`
                : "Ya se usó en otro pedido. No se puede aprobar."}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,160px)_minmax(0,1fr)]">
          <div>
            <div className="flex aspect-[3/4] max-h-[210px] items-center justify-center overflow-hidden rounded-xl border bg-gray-50">
              {p.comprobanteUrl ? (
                esPdf ? (
                  <a href={p.comprobanteUrl} target="_blank" rel="noreferrer" className="text-sm text-[#4C2FB5] underline">Abrir PDF</a>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.comprobanteUrl} alt="Comprobante del pago" className="h-full w-full cursor-zoom-in object-contain" onClick={onAmpliar} onError={(e) => { e.currentTarget.style.display = "none"; }} data-testid="comprobante-img" />
                )
              ) : (
                <span className="px-2 text-center text-xs text-[#6B7280]">Sin comprobante</span>
              )}
            </div>
            {p.comprobanteUrl && (
              <div className="mt-1 flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={onAmpliar} data-testid="btn-ampliar"><Maximize2 /> Ampliar</Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={p.comprobanteUrl} download target="_blank" rel="noreferrer"><Download /> Descargar</a>
                </Button>
              </div>
            )}
            {busca && <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800" data-testid="busca-en">{busca}</p>}
          </div>

          <div className="space-y-3">
            <table className="w-full text-sm" data-testid="declarado-vs-comprobante">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
                  <th className="py-1 font-medium"></th>
                  <th className="py-1 font-medium">Declarado</th>
                  <th className="py-1 font-medium">En el comprobante</th>
                </tr>
              </thead>
              <tbody className="text-[#1F2937]">
                <tr>
                  <td className="py-1 text-[#6B7280]">Monto</td>
                  <td className="py-1 font-semibold">{soles(p.monto)}</td>
                  <td className={`py-1 ${distinto ? "font-semibold text-red-700" : ""}`}>{soles(p.montoComprobante)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-[#6B7280]">Fecha y hora</td>
                  <td className="py-1">{fechaLima(p.fechaPago)}</td>
                  <td className="py-1 text-[#6B7280]">—</td>
                </tr>
                <tr>
                  <td className="py-1 text-[#6B7280]">Destino</td>
                  <td className="py-1">{cuentaLabel(p)}</td>
                  <td className="py-1 text-[#6B7280]">—</td>
                </tr>
                <tr>
                  <td className="py-1 text-[#6B7280]">Nº de operación</td>
                  <td className="py-1">{p.nroOperacion ?? "—"}</td>
                  <td className="py-1 text-[#6B7280]">—</td>
                </tr>
              </tbody>
            </table>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2" data-testid="chequeos">
              <Tarjeta titulo="Monto" estado={p.chequeos.monto} texto={SIN_IA} />
              <Tarjeta titulo="Fecha y hora" estado={p.chequeos.fecha} texto={SIN_IA} />
              <Tarjeta titulo="Destino" estado={p.chequeos.destino} texto={SIN_IA} />
              <Tarjeta titulo="Autenticidad" estado={p.chequeos.autenticidad} texto={SIN_IA} />
              <Tarjeta
                titulo="Nº de operación"
                estado={op}
                texto={op === "OK" ? "✓ No se usó antes" : op === "ROJO" ? "✕ Ya se usó en otro pago" : "– Sin número"}
              />
              <Tarjeta
                titulo="Captura repetida"
                estado={cap}
                texto={cap === "OK" ? "✓ Captura nueva" : cap === "ROJO" ? "✕ Esta captura ya se usó" : cap === "NO_COMPARADA" ? "– No se comparó" : "– Sin captura"}
              />
            </div>
          </div>
        </div>

        {p.voucher ? (
          <div className="rounded-lg border p-3 text-sm" data-testid="bloque-voucher">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Pedidos de este voucher · se aprueban o rechazan juntos
            </p>
            <ul className="divide-y text-[#1F2937]">
              {p.voucher.pedidos.map((o) => (
                <li key={o.pagoId} className="flex justify-between gap-2 py-1">
                  <span className="min-w-0 truncate"><span className="font-medium">{o.orderNumber}</span> · {o.cliente}</span>
                  <span className="shrink-0 font-semibold">{soles(o.monto)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
        <div className="rounded-lg border p-3 text-sm" data-testid="bloque-pedido">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Pedido</p>
          <div className="grid grid-cols-3 gap-2 text-[#1F2937]">
            <div><p className="text-xs text-[#6B7280]">Total</p><p className="font-semibold">{soles(p.pedido.total)}</p></div>
            <div><p className="text-xs text-[#6B7280]">Pagado validado</p><p className="font-semibold">{soles(p.pedido.pagadoValidado)}</p></div>
            <div><p className="text-xs text-[#6B7280]">Saldo si apruebas</p><p className="font-semibold">{soles(p.pedido.saldoSiApruebas)}</p></div>
          </div>
          {pendiente && p.pedido.saldoSiApruebas <= 0 && (
            <p className="mt-2 text-xs text-[#156588]">{guiasV23
              ? "🔑 Al aprobar, el saldo queda en cero y se habilita la clave de recojo. Si falta pagar el flete, primero se paga en Liquidaciones."
              : "🔑 Al aprobar se libera la clave de recojo y el pedido queda pagado completo."}</p>
          )}
        </div>
        )}

        {p.estado === "RECHAZADO" && p.motivoRechazo && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">Rechazado: {motivoLabel(p.motivoRechazo)}{p.nota ? ` · ${p.nota}` : ""}</p>
        )}

        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Historial</p>
          {p.historial && p.historial.length > 0 ? (
            <ul className="space-y-1 text-xs text-[#1F2937]" data-testid="historial">
              {p.historial.map((h, i) => (
                <li key={i}>
                  <span className="font-medium">{ACCION_TEXTO[h.accion] ?? h.accion}</span>
                  {h.usuario ? ` · ${h.usuario}` : ""} · <span className="text-[#6B7280]">{fechaLima(h.fecha)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#6B7280]">Sin movimientos todavía.</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t bg-white px-4 py-3">
        {pendiente && puedeValidar && (
          <>
            <span className="mr-auto hidden text-[11px] text-[#6B7280] 2xl:block">
              <kbd className="rounded border px-1">A</kbd> aprobar · <kbd className="rounded border px-1">R</kbd> rechazar · <kbd className="rounded border px-1">↑</kbd><kbd className="rounded border px-1">↓</kbd> moverse
            </span>
            {!p.repetido && !p.voucher && !p.esLive && (
              <Button variant="outline" size="sm" onClick={onCorregir} disabled={ocupado} data-testid="btn-corregir"><Pencil /> Corregir monto</Button>
            )}
            <Button variant="destructive" size="sm" onClick={onRechazar} disabled={ocupado} data-testid="btn-rechazar">
              <X /> {p.repetido ? "Rechazar · Comprobante repetido" : p.voucher ? "Rechazar voucher" : "Rechazar"}
            </Button>
            {!p.repetido && (
              <Button size="sm" onClick={onAprobar} disabled={ocupado} data-testid="btn-aprobar"><Check /> Aprobar {p.voucher ? "voucher " : ""}{soles(p.monto)}</Button>
            )}
          </>
        )}
        {pendiente && !puedeValidar && <p className="text-xs text-[#6B7280]">No tienes permiso para esta acción.</p>}
        {p.estado === "APROBADO" && isAdmin && !p.esLive && (
          <Button variant="outline" size="sm" onClick={onRevertir} disabled={ocupado} data-testid="btn-revertir">{p.voucher ? "Revertir voucher a por validar" : "Revertir a por validar"}</Button>
        )}
        {p.estado === "RECHAZADO" && puedeValidar && !p.esLive && (
          <Button variant="outline" size="sm" onClick={onRevertir} disabled={ocupado} data-testid="btn-volver-revisar">Volver a revisar</Button>
        )}
      </div>
    </div>
  );
}
