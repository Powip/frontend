"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Loader2, Mail, MessageCircle, Printer, RefreshCw, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { errorTexto, Vacio } from "@/features/equipo/EquipoUi";
import type { Client } from "@/interfaces/ICliente";
import { createClient } from "@/services/clients.service";
import { type PosProductoConfig, type PosVenta, posApi } from "@/services/posService";
import { Campo, inputCls, POS_KEYS } from "../PosUi";
import { COMPROBANTES, fechaHora, metodoLabel, soles } from "../posCalc";
import {
  numeroTicket,
  puedeReintentar,
  requiereSunat,
  SIN_STOCK_SIN_COMPROBANTE,
} from "../emisionSunat";
import type { ItemCatalogo } from "./carrito";
import { nombreItem } from "./carrito";
import { avisarEmision, useEmisionSunat } from "./useEmisionSunat";

const numeroComprobante = (v: PosVenta) => numeroTicket(v).texto;

/** Ticket en texto: sirve para imprimir, WhatsApp y correo. */
export function textoTicket(v: PosVenta) {
  const l: string[] = [
    v.puntoVentaNombre ?? "Punto de venta",
    `${COMPROBANTES[v.comprobanteTipo]} ${numeroComprobante(v)}${numeroTicket(v).provisional ? " (provisional, pendiente de SUNAT)" : ""}`,
    `Orden: ${v.numero}${v.orderNumber ? ` (${v.orderNumber})` : ""}`,
    `Fecha: ${fechaHora(v.creadaEn)}`,
    `Vendedor: ${v.vendedorNombre}`,
  ];
  if (v.cliente?.razonSocial)
    l.push(`Cliente: ${v.cliente.razonSocial} · RUC ${v.cliente.ruc ?? ""}`);
  else if (v.cliente?.nombre)
    l.push(`Cliente: ${v.cliente.nombre}${v.cliente.documento ? ` · ${v.cliente.documento}` : ""}`);
  if (v.mesaNumero) l.push(`Mesa ${v.mesaNumero}`);
  l.push("--------------------------------");
  for (const i of v.items)
    l.push(
      `${i.cantidad} ${i.unidad ?? "x"} ${i.nombre}${i.placa ? ` · placa ${i.placa}` : ""}  ${i.tipo === "REGALO" ? "REGALO" : soles(i.precio * i.cantidad)}`,
    );
  l.push("--------------------------------");
  l.push(`Subtotal: ${soles(v.subtotal)}`);
  if (v.ahorroPacks > 0) l.push(`Ahorros (packs): -${soles(v.ahorroPacks)}`);
  if (v.descuento > 0) l.push(`Descuento: -${soles(v.descuento)}`);
  l.push(`Op. gravada: ${soles(v.gravada)}`);
  if (v.isc > 0) l.push(`ISC combustibles: ${soles(v.isc)}`);
  l.push(`IGV (18%): ${soles(v.igv)}`);
  l.push(`TOTAL: ${soles(v.total)}`);
  for (const p of v.pagos) l.push(`${metodoLabel(p.metodo)}: ${soles(p.monto)}`);
  if (v.vuelto > 0) l.push(`Vuelto: ${soles(v.vuelto)}`);
  if (v.propinaMonto > 0) l.push(`Propina: ${soles(v.propinaMonto)}`);
  if (v.esCredito)
    l.push(
      `Venta al crédito · adelanto ${soles(v.adelanto)} · saldo ${soles(v.total - v.adelanto)}`,
    );
  return l.join("\n");
}

function imprimir(texto: string) {
  const w = window.open("", "_blank", "width=380,height=640");
  if (!w) return toast.error("El navegador bloqueó la ventana de impresión.");
  const pre = w.document.createElement("pre");
  pre.style.cssText = "font:12px/1.4 monospace;white-space:pre-wrap;margin:8px";
  pre.textContent = texto;
  w.document.body.appendChild(pre);
  w.document.title = "Ticket";
  w.focus();
  w.print();
}

export function TicketDialog({
  venta: ventaProp,
  onClose,
}: {
  venta: PosVenta | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Venta con el resultado de SUNAT más reciente (el reintento la actualiza sin cerrar el ticket).
  const [actualizada, setActualizada] = useState<PosVenta | null>(null);
  const venta = actualizada && actualizada.id === ventaProp?.id ? actualizada : ventaProp;
  const emitirSunat = useEmisionSunat();
  const reintentar = useMutation({
    mutationFn: async () => {
      const base = venta as PosVenta;
      return avisarEmision(base, await emitirSunat(base));
    },
    onSuccess: setActualizada,
  });
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia con cada venta
  useEffect(() => {
    setAnulando(false);
    setMotivo("");
  }, [venta?.id]);
  const anular = useMutation({
    mutationFn: () => posApi.anularVenta(venta?.id as string, { motivo: motivo.trim() }),
    onSuccess: () => {
      toast.success("Venta anulada.");
      qc.invalidateQueries({ queryKey: ["pos"] });
      onClose();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo anular la venta.")),
  });
  if (!venta) return null;
  const texto = textoTicket(venta);
  const tel = (venta.cliente?.telefono ?? "").replace(/\D/g, "");
  const wa = `https://wa.me/${tel ? (tel.length === 9 ? `51${tel}` : tel) : ""}?text=${encodeURIComponent(texto)}`;
  const mail = `mailto:${venta.cliente?.email ?? ""}?subject=${encodeURIComponent(`Comprobante ${numeroComprobante(venta)}`)}&body=${encodeURIComponent(texto)}`;
  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-montserrat">
              {venta.estado === "ANULADA" ? "Venta anulada" : "Venta registrada"}
            </DialogTitle>
            <DialogDescription>
              Orden: <b>{venta.numero}</b>
              {venta.orderNumber ? ` · pedido ${venta.orderNumber}` : ""}
            </DialogDescription>
          </DialogHeader>
          {venta.diferenciaStock && (
            <p className="rounded-md border border-yellow-200 bg-yellow-50 p-2 text-xs text-yellow-800 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300">
              Venta autorizada sin stock: revisa el inventario de este punto de venta.
            </p>
          )}
          <pre
            data-testid="pos-ticket"
            className="whitespace-pre-wrap rounded-lg border bg-muted/40 p-3 font-mono text-xs text-foreground"
          >
            {texto}
          </pre>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" asChild>
              <a href={wa} target="_blank" rel="noreferrer">
                <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href={mail}>
                <Mail className="h-4 w-4" /> Enviar por email
              </a>
            </Button>
          </div>
          {requiereSunat(venta) && !venta.orderId && (
            <p
              data-testid="pos-sin-stock-sunat"
              className="rounded-md border border-yellow-200 bg-yellow-50 p-2 text-xs text-yellow-800 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300"
            >
              {SIN_STOCK_SIN_COMPROBANTE}
            </p>
          )}
          {puedeReintentar(venta) && (
            <div
              data-testid="pos-sunat-pendiente"
              className="space-y-2 rounded-md border border-yellow-200 bg-yellow-50 p-2 text-xs text-yellow-800 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300"
            >
              <p>
                {venta.sunatEstado === "RECHAZADO"
                  ? "SUNAT rechazó el comprobante."
                  : "Comprobante pendiente en SUNAT."}{" "}
                {venta.sunatError}
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={reintentar.isPending}
                onClick={() => reintentar.mutate()}
              >
                {reintentar.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}{" "}
                Reintentar SUNAT
              </Button>
            </div>
          )}
          {venta.estado === "EMITIDA" &&
            (anulando ? (
              <div className="space-y-2 rounded-lg border p-3">
                <Campo label="Motivo de la anulación">
                  <input
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    maxLength={250}
                    className={inputCls}
                  />
                </Campo>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={motivo.trim().length < 3 || anular.isPending}
                  onClick={() => anular.mutate()}
                >
                  {anular.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Ban className="h-4 w-4" />
                  )}{" "}
                  Anular venta
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAnulando(true)}
                className="text-left text-xs font-medium text-destructive hover:underline"
              >
                Anular esta venta
              </button>
            ))}
          <DialogFooter>
            <Button variant="outline" onClick={() => imprimir(texto)}>
              <Printer className="h-4 w-4" /> Imprimir ticket
            </Button>
            <Button onClick={onClose}>Nueva venta</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export interface DatosReceta {
  medico: string;
  cmp: string;
  receta: string;
}

export function RecetaDialog({
  producto,
  onClose,
  onOk,
}: {
  producto: ItemCatalogo | null;
  onClose: () => void;
  onOk: (r: DatosReceta) => void;
}) {
  const [r, setR] = useState<DatosReceta>({ medico: "", cmp: "", receta: "" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: se limpia con cada producto
  useEffect(() => setR({ medico: "", cmp: "", receta: "" }), [producto?.variantId]);
  const valido =
    r.medico.trim().length >= 2 && r.cmp.trim().length >= 2 && r.receta.trim().length >= 2;
  return (
    <Dialog open={!!producto} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Verificación de receta médica</DialogTitle>
          <DialogDescription>
            {producto ? `${nombreItem(producto)}. ` : ""}Este producto es de venta con receta. No se
            puede agregar a la venta sin verificarla.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Campo label="Nombre del médico">
            <input
              value={r.medico}
              onChange={(e) => setR({ ...r, medico: e.target.value })}
              maxLength={150}
              className={inputCls}
            />
          </Campo>
          <Campo label="N° de colegiatura (CMP)">
            <input
              value={r.cmp}
              onChange={(e) => setR({ ...r, cmp: e.target.value })}
              maxLength={30}
              className={inputCls}
            />
          </Campo>
          <Campo label="N° de receta / DNI del paciente">
            <input
              value={r.receta}
              onChange={(e) => setR({ ...r, receta: e.target.value })}
              maxLength={60}
              className={inputCls}
            />
          </Campo>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!valido}
            onClick={() =>
              onOk({ medico: r.medico.trim(), cmp: r.cmp.trim(), receta: r.receta.trim() })
            }
          >
            Receta verificada — agregar al carrito
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const TIPOS_DOC = [
  { id: "DNI", label: "DNI" },
  { id: "RUC", label: "RUC" },
  { id: "CARNET", label: "C.E." },
  { id: "", label: "Sin doc." },
];

export function ClienteNuevoDialog({
  open,
  onClose,
  onCreado,
}: {
  open: boolean;
  onClose: () => void;
  onCreado: (c: Client) => void;
}) {
  const { auth } = useAuth();
  const qc = useQueryClient();
  const vacio = { tipo: "DNI", numero: "", nombre: "", telefono: "", email: "", direccion: "" };
  const [f, setF] = useState(vacio);
  // biome-ignore lint/correctness/useExhaustiveDependencies: se limpia cada vez que se abre
  useEffect(() => {
    if (open) setF(vacio);
  }, [open]);
  const crear = useMutation({
    mutationFn: () =>
      createClient({
        companyId: auth?.company?.id as string,
        fullName: f.nombre.trim(),
        phoneNumber: f.telefono.trim(),
        ...(f.email.trim() ? { email: f.email.trim() } : {}),
        ...(f.tipo && f.numero.trim()
          ? { documentType: f.tipo, documentNumber: f.numero.trim() }
          : {}),
        clientType: "TRADICIONAL",
        // El cliente de Powip exige ubicación; en mostrador no se pide, así que va un valor neutro editable luego en Clientes.
        province: "Por definir",
        city: "Por definir",
        district: "Por definir",
        address: f.direccion.trim() || "Venta en tienda",
      }),
    onSuccess: (c) => {
      toast.success("Cliente guardado.");
      qc.invalidateQueries({ queryKey: ["pos", "clientes"] });
      onCreado(c);
      onClose();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar el cliente.")),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Nuevo cliente / socio</DialogTitle>
          <DialogDescription>
            Queda guardado en tus Clientes de Powip y se usa en esta venta.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Tipo de documento">
            <select
              value={f.tipo}
              onChange={(e) => setF({ ...f, tipo: e.target.value })}
              className={inputCls}
            >
              {TIPOS_DOC.map((t) => (
                <option key={t.label} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Número">
            <input
              value={f.numero}
              disabled={!f.tipo}
              onChange={(e) => setF({ ...f, numero: e.target.value })}
              maxLength={20}
              className={inputCls}
            />
          </Campo>
          <Campo label="Nombre o razón social" className="sm:col-span-2">
            <input
              value={f.nombre}
              onChange={(e) => setF({ ...f, nombre: e.target.value })}
              maxLength={150}
              className={inputCls}
            />
          </Campo>
          <Campo label="Teléfono">
            <input
              value={f.telefono}
              inputMode="tel"
              onChange={(e) => setF({ ...f, telefono: e.target.value })}
              maxLength={30}
              className={inputCls}
            />
          </Campo>
          <Campo label="Email (opcional)">
            <input
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              maxLength={150}
              className={inputCls}
            />
          </Campo>
          <Campo label="Dirección (opcional)" className="sm:col-span-2">
            <input
              value={f.direccion}
              onChange={(e) => setF({ ...f, direccion: e.target.value })}
              maxLength={150}
              className={inputCls}
            />
          </Campo>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={f.nombre.trim().length < 2 || f.telefono.trim().length < 6 || crear.isPending}
            onClick={() => crear.mutate()}
          >
            {crear.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}{" "}
            Guardar cliente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface AlertaPos {
  tipo: "Vencimiento" | "Stock mínimo" | "Tanque" | "Cuenta vencida";
  texto: string;
  grave: boolean;
}

/** Alertas del punto de venta: se calculan con el catálogo ya cargado y las cuentas por cobrar. */
export function useAlertas(
  filas: ItemCatalogo[],
  cfg: Map<string, PosProductoConfig>,
  ahora = Date.now(),
): AlertaPos[] {
  const cxc = useQuery({
    queryKey: POS_KEYS.cxc(undefined),
    queryFn: () => posApi.cxc(),
    staleTime: 60_000,
  });
  return useMemo(() => {
    const salida: AlertaPos[] = [];
    for (const i of filas) {
      const c = cfg.get(i.variantId);
      const stock = Number(i.availableStock) || 0;
      const nombre = nombreItem(i);
      if (c?.fechaVencimiento) {
        const dias = Math.ceil(
          (new Date(`${c.fechaVencimiento.slice(0, 10)}T00:00:00-05:00`).getTime() - ahora) /
            86_400_000,
        );
        if (dias <= 30)
          salida.push({
            tipo: "Vencimiento",
            grave: dias <= 0,
            texto: dias <= 0 ? `${nombre}: vencido.` : `${nombre}: vence en ${dias} día(s).`,
          });
      }
      if (c?.esCombustible && Number(c.capacidadTanque) > 0) {
        const pct = (stock / Number(c.capacidadTanque)) * 100;
        if (pct <= 20)
          salida.push({
            tipo: "Tanque",
            grave: pct <= 10,
            texto: `${nombre}: tanque al ${Math.max(0, Math.round(pct))} % (${stock} gal).`,
          });
        continue;
      }
      const minimo = Number(c?.stockMinimo ?? i.min_stock) || 0;
      if (minimo > 0 && stock <= minimo)
        salida.push({
          tipo: "Stock mínimo",
          grave: stock <= 0,
          texto: `${nombre}: quedan ${stock} (mínimo ${minimo}).`,
        });
    }
    for (const d of cxc.data ?? [])
      if (d.vencida && d.saldo > 0)
        salida.push({
          tipo: "Cuenta vencida",
          grave: true,
          texto: `${d.clienteNombre}: debe ${soles(d.saldo)} (${d.numeroVenta}).`,
        });
    return salida;
  }, [filas, cfg, cxc.data, ahora]);
}

export function AlertasDialog({
  open,
  onClose,
  alertas,
}: {
  open: boolean;
  onClose: () => void;
  alertas: AlertaPos[];
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Alertas</DialogTitle>
          <DialogDescription>
            Vencimientos próximos, stock mínimo, nivel de tanque y cuentas vencidas en tus puntos de
            venta.
          </DialogDescription>
        </DialogHeader>
        {alertas.length ? (
          <ul className="space-y-2">
            {alertas.map((a) => (
              <li key={`${a.tipo}-${a.texto}`} className="flex items-start gap-2 text-sm">
                <Badge variant={a.grave ? "error" : "warning"}>{a.tipo}</Badge>
                <span className="text-foreground">{a.texto}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Vacio texto="Sin alertas por ahora." />
        )}
      </DialogContent>
    </Dialog>
  );
}
