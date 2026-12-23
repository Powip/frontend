"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  LayoutGrid,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  PiggyBank,
  Receipt,
  Send,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  type Abono,
  type AnticipoDetalle,
  anticipoError,
  aprobarAbono,
  type CierreTipo,
  comentarAnticipo,
  extenderAnticipo,
  getAnticipo,
  rechazarAbono,
} from "@/services/anticiposService";
import {
  ANTICIPOS_KEYS,
  Barra,
  btnDanger,
  btnOutline,
  btnPrimary,
  btnSm,
  btnSmPrimary,
  Caja,
  Cargando,
  Chip,
  fieldCls,
  Kv,
  Nota,
  useNombreUsuario,
} from "./AnticiposUi";
import {
  CHIP_ESTADO,
  FREC_LABEL,
  fecha,
  fechaHora,
  linkCliente,
  METODO_LABEL,
  MOTIVOS_RECHAZO,
  money,
  reglaTexto,
  TIPO_CHIP,
  TIPO_LABEL,
} from "./anticiposFormat";
import { CapturaMini } from "./DocsDialogs";

export type DetalleTab = "res" | "abo" | "his";

export interface DetalleAcciones {
  onEditar: (a: AnticipoDetalle) => void;
  onAbonar: (a: AnticipoDetalle) => void;
  onConvertir: (a: AnticipoDetalle) => void;
  onCancelar: (a: AnticipoDetalle, tipo?: CierreTipo) => void;
  onWhatsapp: (a: AnticipoDetalle, tipo: "PLAN" | "RECORDATORIO") => void;
  onEstadoCuenta: (a: AnticipoDetalle) => void;
  onComprobante: (a: AnticipoDetalle, abonoId: string) => void;
}

const HIST_TAG: Record<string, { t: string; c: string }> = {
  SISTEMA: { t: "Sistema", c: "bg-slate-100 text-slate-600" },
  ACTUALIZACION: { t: "Actualización", c: "bg-primary/10 text-primary" },
  CLIENTE: { t: "Cliente", c: "bg-emerald-50 text-emerald-700" },
  COMENTARIO: { t: "Comentario", c: "bg-amber-50 text-amber-700" },
};

export function AnticipoDetailDialog({
  anticipoId,
  tabInicial = "res",
  onClose,
  acciones,
}: {
  anticipoId: string | null;
  tabInicial?: DetalleTab;
  onClose: () => void;
  acciones: DetalleAcciones;
}) {
  const qc = useQueryClient();
  const usuario = useNombreUsuario();
  const [tab, setTab] = useState<DetalleTab>(tabInicial);
  const [abiertoId, setAbiertoId] = useState(anticipoId);
  if (abiertoId !== anticipoId) {
    setAbiertoId(anticipoId);
    setTab(tabInicial);
  }
  const q = useQuery({
    queryKey: ANTICIPOS_KEYS.detalle(anticipoId),
    queryFn: () => getAnticipo(anticipoId ?? ""),
    enabled: !!anticipoId,
  });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [rechazando, setRechazando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_RECHAZO[0]);
  const [comentario, setComentario] = useState("");

  if (!anticipoId) return null;
  const a = q.data;

  function refrescar(d?: AnticipoDetalle) {
    if (d) qc.setQueryData(ANTICIPOS_KEYS.detalle(d.id), d);
    qc.invalidateQueries({ queryKey: ["anticipos", "lista"] });
    qc.invalidateQueries({ queryKey: ["anticipos", "finanzas"] });
    qc.invalidateQueries({ queryKey: ["anticipos", "acceso"] });
    if (!d) qc.invalidateQueries({ queryKey: ANTICIPOS_KEYS.detalle(anticipoId) });
  }
  async function correr<T>(clave: string, fn: () => Promise<T>, ok: (r: T) => void) {
    if (ocupado) return;
    setOcupado(clave);
    try {
      ok(await fn());
    } catch (e) {
      toast.error(anticipoError(e));
      refrescar();
    } finally {
      setOcupado(null);
    }
  }
  const aprobar = (ab: Abono) =>
    correr(
      `ap-${ab.id}`,
      () => aprobarAbono(anticipoId, ab.id, usuario),
      (r) => {
        refrescar(r.anticipo);
        const c = r.anticipo.abonos.find((x) => x.id === ab.id);
        toast.success(
          `Abono aprobado · ${c?.comprobante?.codigo ?? c?.constancia_codigo ?? "comprobante"} emitido`,
        );
      },
    );
  const rechazar = (ab: Abono) =>
    correr(
      `re-${ab.id}`,
      () => rechazarAbono(anticipoId, ab.id, motivo, usuario),
      (r) => {
        refrescar(r);
        setRechazando(null);
        toast.success("Abono rechazado. El cliente ve el motivo en su link");
      },
    );
  const extender = () =>
    correr(
      "ext",
      () => extenderAnticipo(anticipoId, usuario),
      (r) => {
        refrescar(r);
        toast.success("Plazo extendido");
      },
    );
  const comentar = () => {
    const t = comentario.trim();
    if (!t) return;
    correr(
      "com",
      () => comentarAnticipo(anticipoId, t, usuario),
      (r) => {
        refrescar(r);
        setComentario("");
      },
    );
  };
  const copiarLink = async () => {
    if (!a) return;
    try {
      await navigator.clipboard.writeText(linkCliente(a));
      toast.success("Link copiado");
    } catch {
      toast.error("No se pudo copiar el link");
    }
  };

  const viva = a?.estado === "ACTIVO";
  const ev = a?.estado_visible.codigo;
  const nPV = a?.abonos.filter((x) => x.estado === "POR_VALIDAR").length ?? 0;
  const rt = a ? reglaTexto(a.reglas) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-5xl">
        {!a ? (
          <div className="p-6">
            <DialogHeader>
              <DialogTitle>Anticipo</DialogTitle>
              <DialogDescription>Cargando detalle</DialogDescription>
            </DialogHeader>
            {q.error ? <Nota tone="danger">{anticipoError(q.error)}</Nota> : <Cargando />}
          </div>
        ) : (
          <>
            <div className="border-b px-6 pb-0 pt-5">
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
                  Anticipo {a.codigo} · {a.cliente.nombre.toUpperCase()}
                  <Chip className={CHIP_ESTADO[a.estado_visible.codigo]}>
                    {a.estado_visible.chip}
                  </Chip>
                </DialogTitle>
                <DialogDescription>
                  Vendedora: <b className="text-foreground">{a.vendedor.nombre || "—"}</b> ·{" "}
                  {TIPO_LABEL[a.tipo]} · {a.plan_texto}
                </DialogDescription>
              </DialogHeader>
              <div className="mt-3 flex gap-1" role="tablist">
                {(
                  [
                    ["res", <LayoutGrid key="i" className="h-4 w-4" />, "Resumen", 0],
                    ["abo", <Receipt key="i" className="h-4 w-4" />, "Abonos y comprobantes", nPV],
                    ["his", <Clock key="i" className="h-4 w-4" />, "Historial", 0],
                  ] as const
                ).map(([k, icono, label, n]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                    className={cn(
                      "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium",
                      tab === k
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {icono}
                    {label}
                    {n > 0 && (
                      <span className="rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold text-white">
                        {n}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {tab === "res" && (
                <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
                  <div className="min-w-0 space-y-4">
                    <Caja
                      titulo={
                        <span className="inline-flex items-center gap-2">
                          <PiggyBank className="h-4 w-4 text-primary" /> Avance
                        </span>
                      }
                    >
                      <div className="flex items-end justify-between">
                        <div>
                          <span className="text-xs text-muted-foreground">Abonado y validado</span>
                          <p
                            className={cn(
                              "font-montserrat text-3xl font-bold",
                              a.avance.completa ? "text-emerald-600" : "text-primary",
                            )}
                          >
                            {money(a.avance.abonado)}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-muted-foreground">Meta</span>
                          <p className="text-lg font-semibold">{money(a.avance.meta)}</p>
                        </div>
                      </div>
                      <Barra
                        className="mt-2 h-3"
                        pct={a.avance.pct}
                        tone={a.avance.completa ? "emerald" : "primary"}
                      />
                      <div className="mt-2 flex justify-between text-sm">
                        <span>{a.avance.pct}% completado</span>
                        <span>
                          {a.avance.completa ? (
                            <b className="text-emerald-600">Meta alcanzada</b>
                          ) : (
                            <>
                              Faltan <b>{money(a.avance.saldo)}</b>
                            </>
                          )}
                        </span>
                      </div>
                      {a.avance.por_validar > 0 && (
                        <Nota tone="warn" className="mt-3">
                          {money(a.avance.por_validar)} reportados por el cliente esperan
                          validación.{" "}
                          <button
                            type="button"
                            className="font-semibold underline"
                            onClick={() => setTab("abo")}
                          >
                            Validar ahora
                          </button>
                        </Nota>
                      )}
                      {ev === "VENCIDO" && viva && (
                        <Nota tone="danger" className="mt-3">
                          <b>Venció el plazo ({fecha(a.fecha_limite, true)}).</b> Tu regla:{" "}
                          {rt?.vence.replace("Si vence: ", "")}.
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className={btnSm}
                              onClick={extender}
                              disabled={!!ocupado}
                            >
                              Extender {a.reglas.ext_dias} días
                            </button>
                            {a.puede.cancelar && (
                              <>
                                <button
                                  type="button"
                                  className={btnSm}
                                  onClick={() => acciones.onCancelar(a, "SALDO")}
                                >
                                  Pasar a saldo a favor
                                </button>
                                <button
                                  type="button"
                                  className={btnSm}
                                  onClick={() => acciones.onCancelar(a, "TOTAL")}
                                >
                                  Devolver
                                </button>
                              </>
                            )}
                          </div>
                        </Nota>
                      )}
                      {ev === "EN_RIESGO" && (
                        <Nota tone="warn" className="mt-3">
                          Lleva {a.dias_sin_abono} días sin abonar.{" "}
                          <button
                            type="button"
                            className="font-semibold underline"
                            onClick={() => acciones.onWhatsapp(a, "RECORDATORIO")}
                          >
                            Enviar recordatorio por WhatsApp
                          </button>
                        </Nota>
                      )}
                      {a.devolucion_pendiente && (
                        <Nota tone="warn" className="mt-3">
                          Venció y la regla es devolver: quedó en la cola de devoluciones de
                          Finanzas.
                        </Nota>
                      )}
                    </Caja>

                    <Caja
                      titulo={
                        <span className="inline-flex items-center gap-2">
                          <Package className="h-4 w-4 text-primary" />{" "}
                          {a.tipo === "LIBRE" ? "Saldo libre" : "Productos"}
                        </span>
                      }
                      extra={<Chip className={TIPO_CHIP[a.tipo]}>{TIPO_LABEL[a.tipo]}</Chip>}
                    >
                      {a.tipo === "LIBRE" ? (
                        <div className="rounded-lg border p-3">
                          <p className="font-semibold">Meta libre de {money(a.avance.meta)}</p>
                          <p className="text-sm text-muted-foreground">
                            El cliente elige el producto al convertir. Lo abonado se aplica como
                            pago.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {a.lineas.map((l) => (
                            <div key={l.id} className="rounded-lg border p-3">
                              <div className="flex justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold">{l.nombre}</p>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {[l.variante_texto, l.sku].filter(Boolean).join(" · ")}
                                  </p>
                                </div>
                                <div className="shrink-0 text-right">
                                  <b>{money(l.subtotal)}</b>
                                  <p className="text-xs text-muted-foreground">
                                    {l.cantidad} × {money(l.precio_unitario)}
                                  </p>
                                </div>
                              </div>
                              {l.precio_catalogo_al_crear != null &&
                                Math.abs(l.precio_catalogo_al_crear - l.precio_unitario) >
                                  0.001 && (
                                  <p
                                    className={cn(
                                      "mt-1.5 text-xs",
                                      a.reglas.precio === "CONGELADO"
                                        ? "text-emerald-700"
                                        : "text-amber-700",
                                    )}
                                  >
                                    {a.reglas.precio === "CONGELADO"
                                      ? `Precio congelado · al crear el catálogo decía ${money(l.precio_catalogo_al_crear)}`
                                      : `Se cobrará el precio del día al convertir (catálogo al crear: ${money(l.precio_catalogo_al_crear)})`}
                                  </p>
                                )}
                              {l.llega_en && (
                                <p className="mt-1.5 text-xs text-amber-700">
                                  Preventa · llega aprox. {fecha(l.llega_en, true)}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {a.tipo === "PRODUCTO" && (
                        <p
                          className={cn(
                            "mt-2 text-xs",
                            a.stock_reservado ? "text-emerald-700" : "text-muted-foreground",
                          )}
                        >
                          {a.stock_reservado ? (
                            <>
                              <Check className="mr-1 inline h-3 w-3" />
                              Stock reservado en {a.almacen?.nombre || "el almacén"}
                            </>
                          ) : (
                            `Stock sin reservar · ${rt?.stock}`
                          )}
                        </p>
                      )}
                      {a.stock_aviso && (
                        <Nota tone="warn" className="mt-2">
                          {a.stock_aviso}
                        </Nota>
                      )}
                    </Caja>

                    {a.cronograma.length > 0 && (
                      <Caja
                        titulo={
                          <span className="inline-flex items-center gap-2">
                            <Clock className="h-4 w-4 text-primary" /> Cronograma ·{" "}
                            {FREC_LABEL[a.frecuencia]}
                          </span>
                        }
                      >
                        <table className="w-full text-sm">
                          <tbody>
                            {a.cronograma.map((c) => (
                              <tr key={c.numero} className="border-b last:border-b-0">
                                <td className="py-2">Abono {c.numero}</td>
                                <td className="py-2">{fecha(c.fecha, true)}</td>
                                <td className="py-2 text-right font-semibold tabular-nums">
                                  {money(c.monto)}
                                </td>
                                <td className="py-2 text-right">
                                  <Chip
                                    className={
                                      c.estado === "CUBIERTO"
                                        ? CHIP_ESTADO.CONVERTIDO
                                        : c.estado === "ATRASADO"
                                          ? CHIP_ESTADO.VENCIDO
                                          : c.estado === "PROXIMO"
                                            ? CHIP_ESTADO.AL_DIA
                                            : "bg-slate-100 text-slate-600 border-slate-200"
                                    }
                                  >
                                    {
                                      {
                                        CUBIERTO: "Cubierto",
                                        ATRASADO: "Atrasado",
                                        PROXIMO: "Próximo",
                                        PENDIENTE: "Pendiente",
                                      }[c.estado]
                                    }
                                  </Chip>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Fecha límite: <b>{fecha(a.fecha_limite, true)}</b>
                        </p>
                      </Caja>
                    )}
                  </div>

                  <div className="min-w-0 space-y-4">
                    <Caja
                      titulo={
                        <span className="inline-flex items-center gap-2">
                          <Users className="h-4 w-4 text-primary" /> Cliente
                        </span>
                      }
                      extra={
                        <span className="flex gap-1.5">
                          <IconBtn
                            title="WhatsApp"
                            tone="green"
                            onClick={() => acciones.onWhatsapp(a, "PLAN")}
                          >
                            <MessageCircle className="h-4 w-4" />
                          </IconBtn>
                          <IconBtn title="Copiar link" tone="primary" onClick={copiarLink}>
                            <Copy className="h-4 w-4" />
                          </IconBtn>
                          <IconBtn
                            title="Estado de cuenta"
                            tone="blue"
                            onClick={() => acciones.onEstadoCuenta(a)}
                          >
                            <FileText className="h-4 w-4" />
                          </IconBtn>
                        </span>
                      }
                    >
                      <div className="space-y-1.5">
                        <Kv k="Nombre" v={a.cliente.nombre} />
                        <Kv k="Teléfono" v={a.cliente.telefono} />
                        <Kv
                          k={a.cliente.tipo_comprobante === "FACTURA" ? "RUC" : "DNI"}
                          v={a.cliente.doc || "—"}
                        />
                        <Kv
                          k="Comprobantes"
                          v={
                            a.reglas.comprobante === "ELECTRONICO"
                              ? `${a.cliente.tipo_comprobante === "FACTURA" ? "Factura" : "Boleta"} de anticipo`
                              : "Constancia de abono"
                          }
                        />
                        <Kv
                          k="Link"
                          v={<span className="break-all text-xs">{linkCliente(a)}</span>}
                        />
                        {a.almacen?.nombre && <Kv k="Almacén" v={a.almacen.nombre} />}
                        <Kv k="Vendedora" v={a.vendedor.nombre || "—"} />
                        <Kv
                          k="Registrado por"
                          v={a.creado_por.nombre || a.vendedor.nombre || "—"}
                        />
                        <Kv k="Creado" v={fecha(a.created_at, true)} />
                      </div>
                      {a.entrega && (
                        <Nota tone="ok" className="mt-3">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <MapPin className="h-3.5 w-3.5" />
                            {a.compra_confirmada
                              ? "El cliente confirmó su compra desde el link"
                              : "Entrega"}
                          </span>
                          <br />
                          {a.entrega.tipo === "RECOJO"
                            ? "Recojo en tienda"
                            : [
                                a.entrega.direccion,
                                [a.entrega.distrito, a.entrega.departamento]
                                  .filter(Boolean)
                                  .join(" – "),
                              ]
                                .filter(Boolean)
                                .join(", ")}
                          {a.entrega.referencia ? ` · Ref: ${a.entrega.referencia}` : ""}
                          {a.entrega.nota ? (
                            <>
                              <br />
                              Nota: &quot;{a.entrega.nota}&quot;
                            </>
                          ) : null}
                        </Nota>
                      )}
                      {a.nota_interna && (
                        <Nota tone="info" className="mt-3">
                          <Pencil className="mr-1 inline h-3.5 w-3.5" />
                          Nota interna: {a.nota_interna}
                        </Nota>
                      )}
                    </Caja>

                    <Caja
                      titulo={
                        <span className="inline-flex items-center gap-2">
                          <SlidersHorizontal className="h-4 w-4 text-primary" /> Reglas de este
                          anticipo
                        </span>
                      }
                    >
                      <ul className="space-y-1.5 text-xs text-slate-600">
                        {a.tipo !== "LIBRE" && <li>• {rt?.precio}</li>}
                        {a.tipo === "PRODUCTO" && <li>• {rt?.stock}</li>}
                        <li>• {rt?.desiste}</li>
                        <li>• {rt?.vence}</li>
                        <li>• {rt?.comp}</li>
                      </ul>
                    </Caja>

                    {a.estado === "CANCELADO" && a.cierre && (
                      <Nota tone="danger">
                        <X className="mr-1 inline h-3.5 w-3.5" />
                        {a.cierre.tipo === "SALDO"
                          ? `Lo abonado (${money(a.cierre.detalle?.saldo_a_favor ?? a.avance.abonado)}) quedó como saldo a favor del cliente.`
                          : `Devuelto ${money(a.cierre.devuelto)}${a.cierre.retenido ? ` · penalidad retenida ${money(a.cierre.retenido)}` : ""}${a.cierre.detalle?.nota_credito ? ` · nota de crédito ${a.cierre.detalle.nota_credito}` : ""}`}
                        {a.cierre.detalle?.motivo ? ` · Motivo: ${a.cierre.detalle.motivo}` : ""}
                      </Nota>
                    )}
                    {a.estado === "CONVERTIDO" && a.orden && (
                      <Nota tone="ok">
                        <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                        Convertido en <b>{a.orden.numero}</b> · venta de{" "}
                        <b>{(a.vendedor_venta ?? a.vendedor).nombre || "—"}</b>. El comprobante
                        final descontó {money(a.conversion?.aplicado ?? a.avance.abonado)} de
                        anticipos.
                        {a.conversion?.saldo_cobrar
                          ? ` Saldo a cobrar ${money(a.conversion.saldo_cobrar)} (${a.conversion.tipo_pago}).`
                          : ""}
                        {a.conversion?.saldo_a_favor
                          ? ` Saldo a favor ${money(a.conversion.saldo_a_favor)}.`
                          : ""}
                      </Nota>
                    )}
                  </div>
                </div>
              )}

              {tab === "abo" && (
                <div className="space-y-3">
                  {viva && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        className={btnSmPrimary}
                        onClick={() => acciones.onAbonar(a)}
                      >
                        <Wallet className="h-4 w-4" /> Registrar abono
                      </button>
                    </div>
                  )}
                  {a.abonos.length === 0 && (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                      Aún no hay abonos.
                    </p>
                  )}
                  {[...a.abonos].reverse().map((ab) => (
                    <div
                      key={ab.id}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border p-3"
                      data-testid={`abono-${ab.estado}`}
                    >
                      {ab.captura_url ? (
                        <CapturaMini url={ab.captura_url} />
                      ) : (
                        <div className="flex h-16 w-14 flex-col items-center justify-center rounded-lg bg-muted text-[10px] text-muted-foreground">
                          <Receipt className="h-4 w-4" />
                          <b className="text-foreground">{money(ab.monto)}</b>
                          {METODO_LABEL[ab.metodo]}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <b>
                            {ab.numero_mostrado
                              ? `Abono N° ${ab.numero_mostrado}`
                              : "Abono reportado"}{" "}
                            · {money(ab.monto)}
                          </b>
                          <Chip
                            className={
                              ab.estado === "APROBADO"
                                ? CHIP_ESTADO.CONVERTIDO
                                : ab.estado === "RECHAZADO"
                                  ? CHIP_ESTADO.VENCIDO
                                  : CHIP_ESTADO.POR_VALIDAR
                            }
                          >
                            {ab.estado === "APROBADO"
                              ? "Aprobado"
                              : ab.estado === "RECHAZADO"
                                ? "Rechazado"
                                : "Por validar"}
                          </Chip>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {METODO_LABEL[ab.metodo]}
                          {ab.n_operacion ? ` · Op. ${ab.n_operacion}` : ""} ·{" "}
                          {fechaHora(ab.created_at)} ·{" "}
                          {ab.origen === "LINK_CLIENTE"
                            ? "Reportado por el cliente desde su link"
                            : `Registró ${ab.registrado_por_nombre || "—"}`}
                          {ab.aprobado_por_nombre && ab.origen === "LINK_CLIENTE"
                            ? ` · aprobó ${ab.aprobado_por_nombre}`
                            : ""}
                          {ab.rechazado_por_nombre ? ` · rechazó ${ab.rechazado_por_nombre}` : ""}
                        </p>
                        {(ab.comprobante || ab.constancia_codigo) && (
                          <button
                            type="button"
                            className="mt-1 text-left text-xs font-medium text-emerald-700 hover:underline"
                            onClick={() => acciones.onComprobante(a, ab.id)}
                          >
                            <Receipt className="mr-1 inline h-3 w-3" />
                            {ab.comprobante
                              ? `${ab.comprobante.tipo === "FACTURA" ? "Factura" : "Boleta"} de anticipo ${ab.comprobante.codigo} · SUNAT: ${ab.comprobante.sunat_estado}`
                              : `Constancia ${ab.constancia_codigo}`}{" "}
                            — ver / enviar
                          </button>
                        )}
                        {ab.motivo_rechazo && (
                          <p className="mt-1 text-xs text-red-600">Motivo: {ab.motivo_rechazo}</p>
                        )}
                        {rechazando === ab.id && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <select
                              className={`${fieldCls} max-w-64 py-1.5`}
                              value={motivo}
                              onChange={(e) => setMotivo(e.target.value)}
                              aria-label="Motivo de rechazo"
                            >
                              {MOTIVOS_RECHAZO.map((m) => (
                                <option key={m}>{m}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className={cn(btnDanger, "px-3 py-1.5 text-xs")}
                              disabled={!!ocupado}
                              onClick={() => rechazar(ab)}
                            >
                              {ocupado === `re-${ab.id}` && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}{" "}
                              Confirmar rechazo
                            </button>
                            <button
                              type="button"
                              className={btnSm}
                              onClick={() => setRechazando(null)}
                            >
                              Volver
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        {ab.estado === "POR_VALIDAR" && a.puede.validar && viva ? (
                          <>
                            <button
                              type="button"
                              className={cn(btnDanger, "px-3 py-1.5 text-xs")}
                              onClick={() => setRechazando(ab.id)}
                              disabled={!!ocupado}
                            >
                              Rechazar
                            </button>
                            <button
                              type="button"
                              className={btnSmPrimary}
                              onClick={() => aprobar(ab)}
                              disabled={!!ocupado}
                            >
                              {ocupado === `ap-${ab.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}{" "}
                              Aprobar
                            </button>
                          </>
                        ) : ab.estado === "POR_VALIDAR" && !a.puede.validar ? (
                          <span className="text-xs text-muted-foreground">
                            Lo valida un administrador
                          </span>
                        ) : ab.comprobante || ab.constancia_codigo ? (
                          <button
                            type="button"
                            className={btnSm}
                            onClick={() => acciones.onComprobante(a, ab.id)}
                          >
                            <Download className="h-3.5 w-3.5" /> Comprobante
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  <Nota tone="info">
                    Validar = confirmar que el dinero llegó a la cuenta de la tienda. Al aprobar se
                    emite el comprobante del abono y el cliente lo ve en su link.
                  </Nota>
                </div>
              )}

              {tab === "his" && (
                <div>
                  <ol className="space-y-2">
                    {[...a.historial].reverse().map((h) => {
                      const tag = HIST_TAG[h.tipo] ?? HIST_TAG.SISTEMA;
                      return (
                        <li
                          key={h.id}
                          className="rounded-lg border-l-4 border-l-primary/30 bg-muted/30 px-3 py-2"
                        >
                          <p className="text-[11px] text-muted-foreground">
                            <span
                              className={cn("mr-1.5 rounded px-1.5 py-0.5 font-semibold", tag.c)}
                            >
                              {tag.t}
                            </span>
                            {h.usuario_nombre || "Sistema"} · {fechaHora(h.created_at)}
                          </p>
                          <p className="mt-1 whitespace-pre-line text-sm">{h.texto}</p>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="mt-3 flex gap-2">
                    <input
                      className={fieldCls}
                      placeholder="Agregar comentario…"
                      value={comentario}
                      maxLength={1000}
                      onChange={(e) => setComentario(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && comentar()}
                      aria-label="Comentario"
                    />
                    <button
                      type="button"
                      className={btnOutline}
                      onClick={comentar}
                      disabled={!!ocupado || !comentario.trim()}
                    >
                      <Send className="h-4 w-4" /> Comentar
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t px-6 py-3">
              {viva ? (
                <>
                  {a.puede.cancelar && (
                    <button
                      type="button"
                      className={cn(btnDanger, "mr-auto")}
                      onClick={() => acciones.onCancelar(a)}
                    >
                      Cancelar / devolver
                    </button>
                  )}
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={() => acciones.onEstadoCuenta(a)}
                  >
                    <Download className="h-4 w-4" /> Estado de cuenta
                  </button>
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={() => acciones.onWhatsapp(a, "PLAN")}
                  >
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </button>
                  {a.puede.editar && (
                    <button
                      type="button"
                      className={btnOutline}
                      onClick={() => acciones.onEditar(a)}
                    >
                      <Pencil className="h-4 w-4" /> Editar
                    </button>
                  )}
                  <button type="button" className={btnOutline} onClick={() => acciones.onAbonar(a)}>
                    <Wallet className="h-4 w-4" /> Registrar abono
                  </button>
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={() => acciones.onConvertir(a)}
                  >
                    <ArrowRight className="h-4 w-4" /> Convertir a venta
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={btnOutline}
                    onClick={() => acciones.onEstadoCuenta(a)}
                  >
                    <Download className="h-4 w-4" /> Estado de cuenta
                  </button>
                  <button type="button" className={btnOutline} onClick={onClose}>
                    Cerrar
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function IconBtn({
  title,
  tone,
  onClick,
  children,
}: {
  title: string;
  tone: "green" | "primary" | "blue";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const t = {
    green: "bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
    primary: "bg-primary/10 text-primary hover:bg-primary/15",
    blue: "bg-sky-50 text-sky-700 hover:bg-sky-100",
  }[tone];
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn("inline-flex h-8 w-8 items-center justify-center rounded-lg", t)}
    >
      {children}
    </button>
  );
}
