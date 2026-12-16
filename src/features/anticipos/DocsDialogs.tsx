"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, MessageCircle } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type AnticipoItem,
  anticipoError,
  type ComprobanteDoc,
  type EstadoCuentaDoc,
  getComprobante,
  getEstadoCuenta,
  registrarWhatsapp,
  type TipoMensaje,
} from "@/services/anticiposService";
import {
  Barra,
  btnOutline,
  btnPrimary,
  Cargando,
  fieldCls,
  Nota,
  useNombreUsuario,
} from "./AnticiposUi";
import { fecha, fechaHora, METODO_LABEL, money, reglaDesisteCorta, waUrl } from "./anticiposFormat";
import {
  codigoComprobante,
  pdfComprobante,
  pdfEstadoCuenta,
  tituloComprobante,
} from "./anticiposPdf";

// ---------- Enviar por WhatsApp (wa.me) ----------

export interface WhatsappPedido {
  anticipo: AnticipoItem;
  tipo: TipoMensaje;
  texto: string;
}

export function WhatsappDialog({
  pedido,
  onClose,
}: {
  pedido: WhatsappPedido | null;
  onClose: () => void;
}) {
  const [texto, setTexto] = useState("");
  const usuario = useNombreUsuario();
  useEffect(() => setTexto(pedido?.texto ?? ""), [pedido]);
  if (!pedido) return null;
  const href = waUrl(pedido.anticipo.cliente.telefono, texto);
  const titulos: Record<TipoMensaje, string> = {
    PLAN: "Enviar anticipo por WhatsApp",
    COMPROBANTE: "Enviar comprobante por WhatsApp",
    RECORDATORIO: "Enviar recordatorio por WhatsApp",
    ESTADO_CUENTA: "Enviar estado de cuenta por WhatsApp",
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{titulos[pedido.tipo]}</DialogTitle>
          <DialogDescription>
            Para {pedido.anticipo.cliente.nombre} · {pedido.anticipo.cliente.telefono}
          </DialogDescription>
        </DialogHeader>
        <textarea
          className={`${fieldCls} min-h-56 font-sans`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Mensaje"
        />
        <p className="text-xs text-muted-foreground">
          Se abre WhatsApp con el mensaje. Con WhatsApp API (Hito 1) el comprobante PDF va adjunto.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose}>
            Cancelar
          </button>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={btnPrimary}
            data-testid="abrir-whatsapp"
            onClick={() => {
              registrarWhatsapp(pedido.anticipo.id, pedido.tipo, usuario).catch(() => undefined);
              onClose();
            }}
          >
            <MessageCircle className="h-4 w-4" /> Abrir WhatsApp
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Comprobante / constancia de un abono ----------

export function ComprobanteVista({ doc }: { doc: ComprobanteDoc }) {
  const pct =
    doc.avance.meta > 0
      ? Math.min(100, Math.round((doc.avance.abonado / doc.avance.meta) * 100))
      : 0;
  const metodo = METODO_LABEL[doc.abono.metodo as keyof typeof METODO_LABEL] || doc.abono.metodo;
  return (
    <div className="space-y-4 rounded-xl border bg-white p-5 text-sm text-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{doc.emisor.razon_social || doc.tienda}</p>
          {doc.emisor.ruc && <p className="text-xs text-slate-500">RUC {doc.emisor.ruc}</p>}
          {doc.tienda && <p className="text-xs text-slate-500">Tienda: {doc.tienda}</p>}
        </div>
        <div className="rounded-lg border-2 border-primary px-4 py-2 text-center">
          <p className="text-[11px] font-bold uppercase text-primary">{tituloComprobante(doc)}</p>
          <p className="font-mono text-base font-bold" data-testid="codigo-comprobante">
            {codigoComprobante(doc)}
          </p>
          <p className="text-[10px] text-slate-500">Anticipo · Tipo de operación: venta interna</p>
        </div>
      </div>
      <div className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <p>
          <span className="text-slate-500">Cliente:</span> {doc.cliente.nombre}
        </p>
        <p>
          <span className="text-slate-500">
            {doc.cliente.tipo_comprobante === "FACTURA" ? "RUC" : "DNI"}:
          </span>{" "}
          {doc.cliente.doc || "—"}
        </p>
        <p>
          <span className="text-slate-500">Fecha de emisión:</span> {fechaHora(doc.abono.fecha)}
        </p>
        <p>
          <span className="text-slate-500">Anticipo:</span> {doc.anticipo.codigo}
        </p>
        <p>
          <span className="text-slate-500">Atendido por:</span> {doc.atendido_por || "—"}
        </p>
      </div>
      <table className="w-full text-xs">
        <thead className="bg-primary/5 text-left">
          <tr>
            <th className="p-2">Descripción</th>
            <th className="p-2 text-right">Importe</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b">
            <td className="p-2">
              {doc.comprobante?.descripcion ||
                (doc.anticipo.tipo === "LIBRE"
                  ? `Anticipo N° ${doc.abono.numero ?? "—"} a cuenta de compra futura`
                  : `Anticipo N° ${doc.abono.numero ?? "—"} para: ${doc.anticipo.producto}`)}
              <span className="block text-slate-500">
                {metodo}
                {doc.abono.n_operacion ? ` · Op. ${doc.abono.n_operacion}` : ""}
              </span>
            </td>
            <td className="p-2 text-right font-medium">{money(doc.abono.monto)}</td>
          </tr>
        </tbody>
      </table>
      <div className="ml-auto w-full max-w-60 space-y-1 text-xs">
        {doc.comprobante ? (
          <>
            <Row k="Op. gravada" v={money(doc.comprobante.valor_venta)} />
            <Row k="IGV 18%" v={money(doc.comprobante.igv)} />
            <Row k="Total" v={money(doc.comprobante.total)} bold />
          </>
        ) : (
          <Row k="Monto abonado" v={money(doc.abono.monto)} bold />
        )}
      </div>
      <div className="rounded-lg border p-3">
        <div className="mb-1 flex justify-between text-xs font-semibold">
          <span>Tu avance</span>
          <span>{pct}%</span>
        </div>
        <Barra pct={pct} />
        <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-slate-600">
          <span>Total abonado {money(doc.avance.abonado)}</span>
          <span>Meta {money(doc.avance.meta)}</span>
          <span>Saldo {money(doc.avance.saldo)}</span>
        </div>
      </div>
      <p className="break-all text-[11px] text-slate-500">{doc.link}</p>
      <p className="text-[11px] text-slate-500">
        {doc.comprobante
          ? `Representación impresa del comprobante electrónico de anticipo. Estado SUNAT: ${doc.comprobante.sunat_estado}. Al convertir en venta, el comprobante final descuenta este anticipo.`
          : "Constancia de abono (documento no tributario). El comprobante electrónico se emite al convertir en venta."}
      </p>
    </div>
  );
}
function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

export function ComprobanteDialog({
  anticipo,
  abonoId,
  onClose,
  onWhatsapp,
}: {
  anticipo: AnticipoItem | null;
  abonoId: string | null;
  onClose: () => void;
  onWhatsapp?: (doc: ComprobanteDoc) => void;
}) {
  const q = useQuery({
    queryKey: ["anticipos", "comprobante", anticipo?.id, abonoId],
    queryFn: () => getComprobante(anticipo?.id ?? "", abonoId ?? ""),
    enabled: !!anticipo && !!abonoId,
  });
  if (!anticipo || !abonoId) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Comprobante del abono</DialogTitle>
          <DialogDescription>
            {anticipo.codigo} · {anticipo.cliente.nombre}
          </DialogDescription>
        </DialogHeader>
        {q.isLoading ? (
          <Cargando />
        ) : q.error ? (
          <Nota tone="danger">{anticipoError(q.error)}</Nota>
        ) : q.data ? (
          <ComprobanteVista doc={q.data} />
        ) : null}
        {q.data && (
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className={btnOutline}
              onClick={() =>
                pdfComprobante(q.data as ComprobanteDoc).catch((e) => toast.error(anticipoError(e)))
              }
            >
              <Download className="h-4 w-4" /> Descargar PDF
            </button>
            {onWhatsapp && (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => onWhatsapp(q.data as ComprobanteDoc)}
              >
                <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
              </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- Estado de cuenta ----------

export function EstadoCuentaDialog({
  anticipoId,
  onClose,
  onWhatsapp,
}: {
  anticipoId: string | null;
  onClose: () => void;
  onWhatsapp?: (a: AnticipoItem & { link?: string }) => void;
}) {
  const q = useQuery({
    queryKey: ["anticipos", "estado-cuenta", anticipoId],
    queryFn: () => getEstadoCuenta(anticipoId ?? ""),
    enabled: !!anticipoId,
  });
  if (!anticipoId) return null;
  const a = q.data?.anticipo;
  const aprobados = a?.abonos.filter((x) => x.estado === "APROBADO") ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Estado de cuenta</DialogTitle>
          {q.data && a && (
            <DialogDescription>
              {q.data.emisor.razon_social}
              {q.data.emisor.ruc ? ` · RUC ${q.data.emisor.ruc}` : ""} · {a.codigo} ·{" "}
              {fecha(q.data.generado_en, true)}
            </DialogDescription>
          )}
        </DialogHeader>
        {q.isLoading ? (
          <Cargando />
        ) : q.error ? (
          <Nota tone="danger">{anticipoError(q.error)}</Nota>
        ) : a ? (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Cliente</p>
                <p className="font-medium">{a.cliente.nombre}</p>
                <p className="text-xs text-muted-foreground">{a.cliente.telefono}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Plan</p>
                <p className="font-medium">{a.plan_texto}</p>
                <p className="text-xs text-muted-foreground">{a.producto_resumen}</p>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left text-muted-foreground">
                <tr>
                  <th className="p-2">N°</th>
                  <th className="p-2">Fecha</th>
                  <th className="p-2">Método</th>
                  <th className="p-2">Comprobante</th>
                  <th className="p-2 text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {aprobados.map((ab) => (
                  <tr key={ab.id} className="border-t">
                    <td className="p-2">{ab.numero_mostrado}</td>
                    <td className="p-2">{fecha(ab.aprobado_en || ab.created_at, true)}</td>
                    <td className="p-2">{METODO_LABEL[ab.metodo] || ab.metodo}</td>
                    <td className="p-2 font-mono">
                      {ab.comprobante?.codigo || ab.constancia_codigo || "—"}
                    </td>
                    <td className="p-2 text-right font-medium">{money(ab.monto)}</td>
                  </tr>
                ))}
                {!aprobados.length && (
                  <tr>
                    <td colSpan={5} className="p-3 text-center text-muted-foreground">
                      Todavía no hay abonos aprobados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="ml-auto w-full max-w-64 space-y-1 text-sm">
              <Row k="Meta" v={money(a.avance.meta)} />
              <Row k="Total abonado" v={money(a.avance.abonado)} bold />
              <Row k="Saldo" v={money(a.avance.saldo)} bold />
            </div>
            <p className="text-xs text-muted-foreground">
              Fecha límite: {fecha(a.fecha_limite, true)} · {reglaDesisteCorta(a.reglas)}.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <a href={a.link} target="_blank" rel="noopener noreferrer" className={btnOutline}>
                <ExternalLink className="h-4 w-4" /> Ver link del cliente
              </a>
              <button
                type="button"
                className={btnOutline}
                onClick={() =>
                  pdfEstadoCuenta(q.data as EstadoCuentaDoc).catch((e) =>
                    toast.error(anticipoError(e)),
                  )
                }
              >
                <Download className="h-4 w-4" /> Descargar PDF
              </button>
              {onWhatsapp && (
                <button type="button" className={btnPrimary} onClick={() => onWhatsapp(a)}>
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </button>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Miniatura de la captura de un abono (se abre en otra pestaña). */
export function CapturaMini({ url }: { url: string | null }) {
  if (!url)
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted text-[10px] text-muted-foreground">
        Sin foto
      </div>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="block h-12 w-12 shrink-0 overflow-hidden rounded-lg border"
      title="Ver captura"
    >
      <Image
        src={url}
        alt="Captura del pago"
        width={48}
        height={48}
        unoptimized
        className="h-full w-full object-cover"
      />
    </a>
  );
}
