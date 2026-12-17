"use client";

import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  Gift,
  Loader2,
  MessageCircle,
  PiggyBank,
  Receipt,
  RefreshCw,
  Send,
  ShoppingBag,
  Truck,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import PublicQuotationTrackingDetails from "@/components/quotations/PublicQuotationTrackingDetails";
import QuotationLocationFields from "@/components/quotations/QuotationLocationFields";
import {
  isCompleteQuotationLocation,
  type QuotationLocation,
} from "@/components/quotations/quotationLocations";
import { cn } from "@/lib/utils";
import {
  type AnticipoPublico,
  anticipoError,
  confirmarCompraPublica,
  type DestinoCobro,
  getAnticipoPublico,
  getComprobantePublico,
  reportarAbonoPublico,
} from "@/services/anticiposService";
import type { PublicOrderTracking } from "@/types/quotations";
import { fecha, money, nuevaClave, round2, TIPO_CHIP, TIPO_LABEL, waUrl } from "./anticiposFormat";
import { pdfComprobante } from "./anticiposPdf";

// Link público del cliente (/a/:token). Sin sesión: el token es la llave.
// Etapas: ABONANDO → META → CONFIRMADA → CONVERTIDO, o CERRADO si se canceló.

type MetodoLink = "YAPE" | "PLIN" | "TRANSFERENCIA";
const METODO_TXT: Record<MetodoLink, string> = {
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
};
const MAX_CAPTURA = 5 * 1024 * 1024;

const primary =
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const field =
  "mt-1.5 block w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

function Tarjeta({
  icon,
  titulo,
  extra,
  children,
  testid,
}: {
  icon?: ReactNode;
  titulo?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  testid?: string;
}) {
  return (
    <section className="mt-4 rounded-2xl border border-slate-200 bg-white" data-testid={testid}>
      {titulo && (
        <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-[15px] font-bold text-slate-800">
          <span className="text-primary">{icon}</span>
          {titulo}
          {extra && <span className="ml-auto text-[13px] font-medium text-slate-500">{extra}</span>}
        </h2>
      )}
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

function copiar(texto: string, aviso: string) {
  void navigator.clipboard?.writeText(texto).then(
    () => toast.success(aviso),
    () => toast.error("No se pudo copiar. Selecciona el texto y cópialo."),
  );
}

function Copiable({ valor, aviso, grande }: { valor: string; aviso: string; grande?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          "select-all break-all font-mono font-semibold text-slate-900",
          grande ? "text-lg" : "text-sm",
        )}
      >
        {valor}
      </span>
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        onClick={() => copiar(valor, aviso)}
      >
        <Copy size={13} /> Copiar
      </button>
    </div>
  );
}

function Destino({ d }: { d: DestinoCobro }) {
  const esYape = d.method === "YAPE_QR";
  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
      data-testid="destino-cobro"
    >
      <div className="text-xs text-slate-500">
        {d.label || (esYape ? "Yape / Plin" : d.bank || "Transferencia")}
      </div>
      {esYape ? (
        d.phone && <Copiable valor={d.phone} aviso="Número copiado" grande />
      ) : (
        <div className="space-y-1">
          {d.bank && <div className="text-xs text-slate-500">{d.bank}</div>}
          {d.accountNumber && <Copiable valor={d.accountNumber} aviso="Cuenta copiada" grande />}
          {d.cci && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              CCI <Copiable valor={d.cci} aviso="CCI copiado" />
            </div>
          )}
        </div>
      )}
      {d.holder && <div className="mt-1 text-[13px] text-slate-700">{d.holder}</div>}
    </div>
  );
}

function Pasos({ etapa }: { etapa: AnticipoPublico["etapa"] }) {
  const orden = ["ABONANDO", "META", "CONFIRMADA", "CONVERTIDO"] as const;
  const actual = orden.indexOf(etapa as (typeof orden)[number]);
  const labels = ["Abonando", "Meta completa", "Compra confirmada", "En camino"];
  return (
    <ol
      className="mt-4 grid grid-cols-4 gap-1 text-center text-[11.5px] font-medium text-slate-500"
      data-testid="pasos"
    >
      {labels.map((l, i) => {
        const done = i < actual;
        const cur = i === actual;
        return (
          <li key={l} className="flex flex-col items-center gap-1.5">
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border-2",
                done && "border-emerald-500 bg-emerald-500 text-white",
                cur && "border-primary bg-primary/10 text-primary",
                !done && !cur && "border-slate-200 bg-white",
              )}
            >
              {done ? (
                <Check size={15} />
              ) : cur ? (
                <span className="h-2 w-2 rounded-full bg-primary" />
              ) : null}
            </span>
            <span className={cn(cur && "font-semibold text-primary", done && "text-emerald-700")}>
              {l}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const CUOTA_CHIP: Record<string, [string, string]> = {
  CUBIERTO: ["Cubierto", "bg-emerald-50 text-emerald-700"],
  ATRASADO: ["Pendiente", "bg-red-50 text-red-700"],
  PROXIMO: ["Próximo", "bg-primary/10 text-primary"],
  PENDIENTE: ["Próximo", "bg-slate-100 text-slate-600"],
};

/** Evita que «S/» quede en una línea y el número en otra (celulares angostos). */
const sinCortarMonto = (s: string) => s.replaceAll("S/ ", "S/\u00a0");

export function PublicAnticipoPage({ token }: { token: string }) {
  const [data, setData] = useState<AnticipoPublico | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const d = await getAnticipoPublico(token, signal);
        setData(d);
        setError("");
      } catch (e) {
        if (signal?.aborted) return;
        setError(anticipoError(e));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void cargar(ctrl.signal);
    return () => ctrl.abort();
  }, [cargar]);

  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 bg-slate-50 text-slate-500">
        <Loader2 className="animate-spin" /> Cargando tu anticipo…
      </div>
    );
  if (!data)
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div
          className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center"
          data-testid="link-error"
        >
          <AlertCircle className="mx-auto mb-4 text-amber-500" size={36} />
          <h1 className="text-xl font-bold">No encontramos este anticipo</h1>
          <p role="alert" className="my-4 text-sm text-slate-500">
            {error || "Revisa el enlace que te compartió la tienda."}
          </p>
          <button
            type="button"
            className={secondary}
            onClick={() => {
              setLoading(true);
              void cargar();
            }}
          >
            <RefreshCw size={16} /> Volver a intentar
          </button>
        </div>
      </div>
    );

  return <Vista a={data} token={token} onCambio={setData} recargar={() => cargar()} />;
}

function Vista({
  a,
  token,
  onCambio,
  recargar,
}: {
  a: AnticipoPublico;
  token: string;
  onCambio: (d: AnticipoPublico) => void;
  recargar: () => Promise<void>;
}) {
  const [bajando, setBajando] = useState<string | null>(null);
  const abonoVisible = a.abonos.filter((x) => x.estado !== "RECHAZADO");
  const hero: Record<AnticipoPublico["etapa"], [ReactNode, string, string, string]> = {
    ABONANDO: [
      <PiggyBank key="i" size={26} />,
      "Tu anticipo",
      `Llevas ${money(a.abonado)} de ${money(a.meta)}`,
      a.por_validar > 0
        ? "Estamos validando tu último abono."
        : "Abona cuando puedas y descarga tu comprobante.",
    ],
    META: [
      <Gift key="i" size={26} />,
      "¡Completaste tu meta! 🎉",
      `Ya pagaste ${money(a.abonado)}`,
      "Confirma tu compra y dinos dónde te lo entregamos.",
    ],
    CONFIRMADA: [
      <CheckCircle2 key="i" size={26} />,
      "¡Compra confirmada!",
      "La tienda está preparando tu pedido",
      "Te avisaremos cuando salga.",
    ],
    CONVERTIDO: [
      <Truck key="i" size={26} />,
      `Tu pedido está en preparación${a.orden ? ` · ${a.orden.numero}` : ""}`,
      "Pagado con tus anticipos",
      "Este mismo link te muestra el seguimiento.",
    ],
    CERRADO: [
      <X key="i" size={26} />,
      "Anticipo cerrado",
      a.cierre?.tipo === "SALDO"
        ? `Tienes ${money(a.cierre.saldo_a_favor ?? a.abonado)} de saldo a favor`
        : `Devolvimos ${money(a.cierre?.devuelto ?? 0)}`,
      "Cualquier duda escríbenos por WhatsApp.",
    ],
  };
  const [icono, pre, titulo, sub] = hero[a.etapa];
  const venta = a.cliente.tipo_comprobante === "FACTURA" ? "factura" : "boleta";

  async function bajarComprobante(abonoId: string) {
    setBajando(abonoId);
    try {
      await pdfComprobante(await getComprobantePublico(token, abonoId));
    } catch (e) {
      toast.error(anticipoError(e));
    } finally {
      setBajando(null);
    }
  }

  const tracking = a.orden?.seguimiento as PublicOrderTracking | null | undefined;

  return (
    <div
      className="min-h-screen bg-[#f5f4fb] px-4 py-6 text-slate-800 sm:py-10"
      data-testid="link-cliente"
      data-etapa={a.etapa}
    >
      <div className="mx-auto max-w-[560px]">
        <header className="mb-4 flex items-center justify-between">
          <div className="text-lg font-bold text-slate-900">{a.tienda || a.negocio}</div>
          <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
            {a.codigo}
          </span>
        </header>

        <section
          className="rounded-3xl bg-gradient-to-br from-primary to-[#3a2391] p-6 text-white shadow-lg shadow-primary/20"
          data-testid="link-hero"
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            {icono}
          </div>
          <small className="text-sm opacity-85">{pre}</small>
          <h1 className="mt-1 text-2xl font-bold leading-tight">{sinCortarMonto(titulo)}</h1>
          <p className="mt-1 text-sm opacity-90">{sub}</p>
          <div className="mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            {a.cliente.nombre}
          </div>
          {a.etapa === "ABONANDO" && (
            <div className="mt-5">
              <div className="h-3 overflow-hidden rounded-full bg-white/20">
                <i
                  className="block h-full rounded-full bg-white"
                  style={{ width: `${Math.min(100, a.pct)}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between gap-2 text-[13px] opacity-90">
                <span>{a.pct}%</span>
                <span>
                  Te faltan {money(a.saldo)} · hasta {fecha(a.fecha_limite, true)}
                </span>
              </div>
            </div>
          )}
        </section>

        {a.etapa !== "CERRADO" && <Pasos etapa={a.etapa} />}

        <Tarjeta
          icon={<ShoppingBag size={17} />}
          titulo={a.tipo === "LIBRE" ? "Tu saldo para comprar" : "Lo que estás separando"}
          extra={
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
                TIPO_CHIP[a.tipo],
              )}
            >
              {TIPO_LABEL[a.tipo]}
            </span>
          }
          testid="link-productos"
        >
          {a.tipo === "LIBRE" ? (
            <div className="flex items-start justify-between gap-3">
              <div>
                <b>Meta libre</b>
                <div className="text-[13px] text-slate-500">
                  Eliges tu producto cuando completes o cuando quieras canjear.
                </div>
              </div>
              <b className="whitespace-nowrap">{money(a.meta)}</b>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {a.productos.map((p, i) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: las líneas del link no traen id propio
                  key={`${p.nombre}-${i}`}
                  className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  {p.imagen_url ? (
                    // biome-ignore lint/performance/noImgElement: imagen externa del catálogo, sin dominio fijo para next/image
                    <img
                      src={p.imagen_url}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
                      loading="lazy"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                      <ShoppingBag size={18} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <b className="block truncate">{p.nombre}</b>
                    <div className="text-[13px] text-slate-500">
                      {[p.variante, `${p.cantidad} und`].filter(Boolean).join(" · ")}
                    </div>
                    {a.tipo === "PREVENTA" && p.llega_en && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-amber-700">
                        <Truck size={13} /> Llega aprox. el {fecha(p.llega_en, true)}
                      </div>
                    )}
                  </div>
                  <b className="shrink-0">{money(round2(p.cantidad * p.precio))}</b>
                </li>
              ))}
            </ul>
          )}
          {a.tipo === "PREVENTA" && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-800">
              <Truck size={16} className="mt-0.5 shrink-0" /> Preventa: te avisamos por WhatsApp
              cuando llegue.
            </p>
          )}
        </Tarjeta>

        {a.etapa === "ABONANDO" && (
          <AbonarCard a={a} token={token} recargar={recargar} venta={venta} />
        )}
        {a.etapa === "META" && <ConfirmarCard a={a} token={token} onCambio={onCambio} />}
        {a.etapa === "CONFIRMADA" && a.entrega && (
          <Tarjeta icon={<CheckCircle2 size={17} />} titulo="Tu entrega" testid="link-entrega">
            <p className="text-sm">
              {a.entrega.tipo === "RECOJO"
                ? "Recojo en tienda"
                : [
                    a.entrega.direccion,
                    a.entrega.distrito,
                    a.entrega.provincia,
                    a.entrega.departamento,
                  ]
                    .filter(Boolean)
                    .join(", ")}
            </p>
            {a.entrega.nota && (
              <p className="mt-1 text-[13px] text-slate-500">Nota: {a.entrega.nota}</p>
            )}
          </Tarjeta>
        )}
        {a.etapa === "CONVERTIDO" &&
          (tracking ? (
            <PublicQuotationTrackingDetails tracking={tracking} />
          ) : (
            <Tarjeta icon={<Truck size={17} />} titulo="Seguimiento" testid="link-seguimiento">
              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                    <Check size={14} />
                  </span>
                  Pedido recibido{a.orden ? ` · ${a.orden.numero}` : ""}
                </li>
                <li className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <Clock3 size={14} />
                  </span>
                  En preparación
                </li>
                <li className="flex items-center gap-2 text-slate-400">
                  <span className="h-6 w-6 rounded-full border-2 border-slate-200" /> En camino
                </li>
                <li className="flex items-center gap-2 text-slate-400">
                  <span className="h-6 w-6 rounded-full border-2 border-slate-200" /> Entregado
                </li>
              </ul>
            </Tarjeta>
          ))}

        <Tarjeta
          icon={<Receipt size={17} />}
          titulo="Tus abonos y comprobantes"
          extra={`${money(a.abonado)} abonado`}
          testid="link-abonos"
        >
          {a.abonos.length ? (
            <ul className="divide-y divide-slate-100">
              {[...a.abonos].reverse().map((ab) => (
                <li
                  key={ab.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  data-testid="link-abono"
                >
                  <div className="min-w-0">
                    <b className="text-sm">
                      {ab.numero ? `Abono N° ${ab.numero}` : "Abono"} · {money(ab.monto)}
                    </b>
                    <div className="text-[13px] text-slate-500">
                      {fecha(ab.fecha, true)} ·{" "}
                      {METODO_TXT[ab.metodo as MetodoLink] ??
                        ab.metodo.replace(/_/g, " ").toLowerCase()}
                    </div>
                    {ab.estado === "POR_VALIDAR" && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-medium text-amber-700">
                        <Clock3 size={12} /> La tienda está validando tu pago
                      </span>
                    )}
                    {ab.estado === "RECHAZADO" && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-medium text-red-600">
                        <X size={12} /> No aprobado
                        {ab.motivo_rechazo ? `: ${ab.motivo_rechazo}` : ""}. Vuelve a enviarlo.
                      </span>
                    )}
                  </div>
                  {ab.estado === "APROBADO" && (
                    <button
                      type="button"
                      className={cn(secondary, "shrink-0 text-xs")}
                      disabled={bajando === ab.id}
                      onClick={() => bajarComprobante(ab.id)}
                      data-testid="link-descargar"
                    >
                      {bajando === ab.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Download size={14} />
                      )}
                      {ab.comprobante || "Comprobante"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Aún no tienes abonos.</p>
          )}
          {abonoVisible.length > 0 && a.etapa === "ABONANDO" && (
            <p className="mt-3 text-xs text-slate-500">
              Cuando la tienda valide tu pago, aquí mismo descargas tu comprobante.
            </p>
          )}
        </Tarjeta>

        {a.etapa === "ABONANDO" && a.cronograma.length > 0 && (
          <Tarjeta icon={<Clock3 size={17} />} titulo="Tu plan sugerido" testid="link-plan">
            {a.plan && <p className="mb-2 text-[13px] text-slate-500">{a.plan}</p>}
            <ul className="divide-y divide-slate-100">
              {a.cronograma.map((q) => {
                const [t, c] = CUOTA_CHIP[q.estado] ?? CUOTA_CHIP.PENDIENTE;
                return (
                  <li
                    key={q.numero}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <div>
                      <b>Abono {q.numero}</b>
                      <div className="text-[13px] text-slate-500">{fecha(q.fecha, true)}</div>
                    </div>
                    <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", c)}>
                      {t} · {money(q.monto)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Puedes abonar más o antes. Mínimo {money(a.abono_min)} por abono.
            </p>
          </Tarjeta>
        )}

        {a.condiciones.length > 0 && (
          <Tarjeta
            icon={<AlertTriangle size={17} />}
            titulo="Condiciones"
            testid="link-condiciones"
          >
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-slate-600">
              {a.condiciones.map((c) => (
                <li key={c}>{c}</li>
              ))}
              <li>Fecha límite: {fecha(a.fecha_limite, true)}.</li>
            </ul>
          </Tarjeta>
        )}

        {a.vendedora?.nombre && (
          <Tarjeta testid="link-vendedora">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {a.vendedora.nombre
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((x) => x[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <small className="text-slate-500">Te atiende</small>
                <div className="truncate font-semibold">{a.vendedora.nombre}</div>
              </div>
              {a.vendedora.whatsapp && (
                <a
                  className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1fb857]"
                  href={waUrl(
                    a.vendedora.whatsapp,
                    `Hola, te escribo por mi anticipo ${a.codigo}.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="link-wa-vendedora"
                >
                  <MessageCircle size={15} /> Escribirle
                </a>
              )}
            </div>
          </Tarjeta>
        )}

        <footer className="mt-6 text-center text-xs text-slate-400">
          {[a.negocio, a.ruc ? `RUC ${a.ruc}` : null, "Hecho con POWIP"]
            .filter(Boolean)
            .join(" · ")}
        </footer>
      </div>
    </div>
  );
}

function AbonarCard({
  a,
  token,
  recargar,
  venta,
}: {
  a: AnticipoPublico;
  token: string;
  recargar: () => Promise<void>;
  venta: string;
}) {
  const sugeridos = [
    ...new Set(
      [
        Math.min(a.saldo, a.abono_min),
        Math.min(a.saldo, a.cuota_sugerida || a.proxima_cuota?.monto || 0),
        a.saldo,
      ].map(round2),
    ),
  ].filter((x) => x > 0);
  const [monto, setMonto] = useState<number>(() =>
    round2(Math.min(a.saldo, a.proxima_cuota?.monto || a.cuota_sugerida || a.saldo)),
  );
  const yape = a.destinos.filter((d) => d.method === "YAPE_QR");
  const banco = a.destinos.filter((d) => d.method !== "YAPE_QR");
  const metodos: MetodoLink[] = [
    ...(yape.length ? (["YAPE", "PLIN"] as const) : []),
    ...(banco.length ? (["TRANSFERENCIA"] as const) : []),
  ];
  const [metodo, setMetodo] = useState<MetodoLink>(metodos[0] ?? "YAPE");
  const [file, setFile] = useState<File | null>(null);
  const [op, setOp] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const clave = useRef(nuevaClave());
  const inputRef = useRef<HTMLInputElement>(null);

  function validar(): string {
    if (!(monto > 0)) return "Ingresa el monto";
    if (monto > a.saldo + 0.001) return `Tu saldo pendiente es ${money(a.saldo)}`;
    if (monto + 0.001 < a.abono_min && Math.abs(monto - a.saldo) > 0.001)
      return `El abono mínimo es ${money(a.abono_min)}`;
    if (!file) return "Sube la captura de tu pago";
    if (file.size > MAX_CAPTURA) return "La captura pesa más de 5 MB";
    return "";
  }

  async function enviar() {
    const e = validar();
    setErr(e);
    if (e || !file) return;
    setBusy(true);
    try {
      await reportarAbonoPublico(token, {
        monto: round2(monto),
        metodo,
        n_operacion: op.trim() || undefined,
        idempotency_key: clave.current,
        file,
      });
      clave.current = nuevaClave();
      setFile(null);
      setOp("");
      if (inputRef.current) inputRef.current.value = "";
      toast.success("¡Listo! La tienda validará tu pago");
      await recargar();
    } catch (x) {
      setErr(anticipoError(x));
    } finally {
      setBusy(false);
    }
  }

  const destinos = metodo === "TRANSFERENCIA" ? banco : yape;
  return (
    <Tarjeta icon={<Wallet size={17} />} titulo="Abonar ahora" testid="link-abonar">
      {!a.destinos.length ? (
        <p className="text-sm text-slate-600">
          La tienda aún no configuró sus datos de pago. Escríbele por WhatsApp antes de pagar.
        </p>
      ) : (
        <>
          <p className="block text-sm font-semibold">¿Cuánto vas a abonar?</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {sugeridos.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setMonto(v)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-sm font-semibold",
                  monto === v
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                {money(v)}
                {v === round2(a.saldo) && (
                  <small className="ml-1 font-normal opacity-75">completar</small>
                )}
              </button>
            ))}
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              aria-label="Monto a abonar"
              className={cn(field, "mt-0 w-32")}
              value={Number.isFinite(monto) ? monto : ""}
              onChange={(e) => setMonto(Number(e.target.value))}
              data-testid="link-monto"
            />
          </div>

          {metodos.length > 1 && (
            <div
              className="mt-4 grid grid-flow-col gap-1 rounded-xl bg-slate-100 p-1"
              role="tablist"
            >
              {metodos.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={metodo === m}
                  onClick={() => setMetodo(m)}
                  className={cn(
                    "rounded-lg py-2 text-sm font-semibold",
                    metodo === m ? "bg-white text-primary shadow-sm" : "text-slate-600",
                  )}
                  data-testid={`link-metodo-${m}`}
                >
                  {METODO_TXT[m]}
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 space-y-2">
            {destinos.map((d) => (
              <Destino key={d.id} d={d} />
            ))}
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label
              className={cn(
                "flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-3 text-sm font-medium",
                file
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50",
              )}
            >
              <Upload size={16} />
              <span className="truncate">
                {file ? `${file.name} ✓` : "Sube la captura de tu pago *"}
              </span>
              <input
                ref={inputRef}
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                data-testid="link-captura"
              />
            </label>
            <input
              className={cn(field, "mt-0")}
              placeholder="N° de operación"
              maxLength={40}
              value={op}
              onChange={(e) => setOp(e.target.value)}
              data-testid="link-op"
            />
          </div>

          {err && (
            <p
              role="alert"
              className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"
              data-testid="link-error-abono"
            >
              {err}
            </p>
          )}
          <button
            type="button"
            className={cn(primary, "mt-4")}
            disabled={busy}
            onClick={enviar}
            data-testid="link-enviar-abono"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            Ya pagué {money(monto || 0)} · enviar comprobante
          </button>
          <p className="mt-3 text-center text-xs text-slate-500">
            Cuando la tienda valide tu pago, aquí mismo descargas tu comprobante de abono ({venta}{" "}
            de anticipo si la tienda emite electrónico).
          </p>
        </>
      )}
    </Tarjeta>
  );
}

function ConfirmarCard({
  a,
  token,
  onCambio,
}: {
  a: AnticipoPublico;
  token: string;
  onCambio: (d: AnticipoPublico) => void;
}) {
  const [tipo, setTipo] = useState<"DELIVERY" | "RECOJO">("DELIVERY");
  const [dir, setDir] = useState("");
  const [loc, setLoc] = useState<QuotationLocation>({ department: "", province: "", district: "" });
  const [ref, setRef] = useState("");
  const [nota, setNota] = useState("");
  const [doc, setDoc] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirmar() {
    if (tipo === "DELIVERY" && (!dir.trim() || !isCompleteQuotationLocation(loc))) {
      setErr("Completa tu dirección, departamento, provincia y distrito");
      return;
    }
    const d = doc.replace(/\D/g, "");
    if (d && d.length !== 8 && d.length !== 11) {
      setErr("El DNI tiene 8 dígitos y el RUC 11");
      return;
    }
    setErr("");
    setBusy(true);
    try {
      const r = await confirmarCompraPublica(token, {
        entrega:
          tipo === "RECOJO"
            ? { tipo, nota: nota.trim() || null }
            : {
                tipo,
                direccion: dir.trim(),
                departamento: loc.department,
                provincia: loc.province,
                distrito: loc.district,
                referencia: ref.trim() || null,
                nota: nota.trim() || null,
              },
        doc: d || undefined,
      });
      onCambio(r);
      toast.success("Compra confirmada. La tienda la convierte en pedido");
    } catch (x) {
      setErr(anticipoError(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Tarjeta icon={<CheckCircle2 size={17} />} titulo="Confirma tu compra" testid="link-confirmar">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {(
          [
            ["DELIVERY", "Envío a domicilio"],
            ["RECOJO", "Recojo en tienda"],
          ] as const
        ).map(([k, t]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTipo(k)}
            className={cn(
              "rounded-lg py-2 text-sm font-semibold",
              tipo === k ? "bg-white text-primary shadow-sm" : "text-slate-600",
            )}
            data-testid={`link-entrega-${k}`}
          >
            {t}
          </button>
        ))}
      </div>
      {tipo === "DELIVERY" && (
        <div className="mt-3 space-y-3">
          <label className="block text-sm font-semibold">
            Dirección *
            <input
              className={field}
              value={dir}
              maxLength={250}
              onChange={(e) => setDir(e.target.value)}
              data-testid="link-direccion"
            />
          </label>
          <QuotationLocationFields
            value={loc}
            onChange={setLoc}
            idPrefix="anticipo-entrega"
            labelSuffix=" *"
            className={field}
          />
          <label className="block text-sm font-semibold">
            Referencia
            <input
              className={field}
              value={ref}
              maxLength={250}
              onChange={(e) => setRef(e.target.value)}
            />
          </label>
          <p className="text-xs text-slate-500">
            El envío se coordina con la tienda (puede tener costo adicional).
          </p>
        </div>
      )}
      {!a.cliente.tiene_doc && (
        <label className="mt-3 block text-sm font-semibold">
          DNI o RUC para tu comprobante
          <input
            className={field}
            inputMode="numeric"
            maxLength={11}
            placeholder="Opcional"
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
            data-testid="link-doc"
          />
        </label>
      )}
      <label className="mt-3 block text-sm font-semibold">
        Nota para la tienda
        <input
          className={field}
          value={nota}
          maxLength={250}
          placeholder="Opcional"
          onChange={(e) => setNota(e.target.value)}
        />
      </label>
      {err && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          data-testid="link-error-confirmar"
        >
          {err}
        </p>
      )}
      <button
        type="button"
        className={cn(primary, "mt-4")}
        disabled={busy}
        onClick={confirmar}
        data-testid="link-confirmar-compra"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
        Confirmar mi compra
      </button>
    </Tarjeta>
  );
}
