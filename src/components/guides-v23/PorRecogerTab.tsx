"use client";

import { lazy, Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { limaToday, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "@/components/liquidaciones-courier/WhatsAppMessageModal";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { useAuth } from "@/contexts/AuthContext";
import { useConfirmarEnShalom, usePorRecoger } from "@/hooks/useGuiasT4";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";
import {
  type AgencyPickupAction, type AgencyPickupOrder, liquidationErrorMessage, logWhatsapp, markAgencyPickup,
} from "@/services/courierLiquidationsService";
import { useMensajesClave } from "./EnviarClave";
import { Aviso, Chip, Indicadores, Pildora, type Tono } from "./piezas";
import { plural } from "./pickupKeys";
import { RetornoRecibidoDialog } from "./RetornoRecibidoDialog";

const CustomerServiceModal = lazy(() => import("@/components/modals/CustomerServiceModal"));

const POR_PAGINA = 50;
const claveCourier = (o: { courierId: string | null; courierName: string }) => o.courierId ?? o.courierName;

/** Qué toca hacer con el paquete hoy. */
export function queToca(o: AgencyPickupOrder): { texto: string; tono: Tono } {
  if (o.etapa === "retorno") {
    const dias = plural(o.diasRetorno ?? 0, "día", "días");
    return o.retornoDemorado
      ? { texto: `Retorno demorado: ${dias}, reclama`, tono: "rojo" }
      : { texto: `Retorno solicitado hace ${dias}`, tono: "verde" };
  }
  if (o.aviso === "paso_limite") return { texto: `Pasó el límite: llama hoy a ${o.courierName}`, tono: "rojoFuerte" };
  if (o.aviso === "alerta_diaria") return { texto: "Alerta diaria: pide el retorno", tono: "rojo" };
  if (o.aviso === "pide_retorno") return { texto: "Pide el retorno", tono: "naranja" };
  if (o.aviso === "llama_asesora") return { texto: "Llama la asesora", tono: "azul" };
  if (o.recordatorio) return { texto: "Toca recordatorio", tono: "naranja" };
  if (o.aviso === "recordatorio") return { texto: "Recordatorio enviado", tono: "gris" };
  return { texto: "Recién llegó", tono: "gris" };
}

export function porQueSigueAhi(o: AgencyPickupOrder): string {
  if (o.etapa === "retorno") return "—";
  if (o.solicitud === "clave") return "Clave en cambio";
  if (o.solicitud === "destino") return "Destino en cambio";
  if (!o.clave || o.clave.estado === "no_aplica") return o.debe > 0 ? `Debe su saldo ${soles(o.debe)}` : "Pagado, no lo recoge";
  if (o.clave.estado === "enviada") return "Ya tiene la clave";
  return o.debe > 0 && o.clave.estado === "debe_saldo" ? `${o.clave.label} ${soles(o.debe)}` : o.clave.label;
}

const UN_DIA = 86_400_000;
/** Figura entregado en POWIP, pero el courier no lo entregó: qué dice y de cuándo es el dato. */
export function avisoEntregado(o: AgencyPickupOrder, ahora = Date.now()): string {
  if (o.etapa !== "agencia") return "Figura como entregado.";
  if (!/shalom/i.test(o.courierName)) return `Figura como entregado, pero ${o.courierName} dice que sigue en agencia.`;
  if (!o.confirmadoEl) return "Figura como entregado, pero su último dato de Shalom es en agencia. Confírmalo con Shalom.";
  const viejo = ahora - Date.parse(o.confirmadoEl) > UN_DIA;
  const dia = new Date(o.confirmadoEl).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", timeZone: "America/Lima" });
  return `Figura como entregado, pero Shalom dice que sigue en agencia${viejo ? ` (dato del ${dia})` : ""}.`;
}

/** Recordatorio para el cliente. Nunca lleva la clave de recojo. */
export function mensajeRecordatorio(o: AgencyPickupOrder, negocio: string): string {
  const nombre = o.customerName?.trim().split(/\s+/)[0];
  return [
    `Hola${nombre ? ` ${nombre}` : ""} 👋`,
    "",
    `Tu pedido ${o.orderNumber} te espera en ${o.agencyName?.trim() || `la agencia de ${o.courierName}${o.district ? ` en ${o.district}` : ""}`}.`,
    ...(o.debe > 0 ? [`Falta tu saldo de ${soles(o.debe)}.`] : []),
    "",
    "Recógelo pronto para que no regrese a la tienda.",
    "",
    `— ${negocio}`,
  ].join("\n");
}

const HECHO: Record<AgencyPickupAction, [string, string]> = {
  llego: ["pedido marcado en agencia", "pedidos marcados en agencia"],
  recogido: ["pedido entregado", "pedidos entregados"],
  retorno: ["retorno anotado", "retornos anotados"],
  recibido: ["pedido anulado; recíbelo en Recepciones", "pedidos anulados; recíbelos en Recepciones"],
  reenviar: ["pedido listo para volver a enviar", "pedidos listos para volver a enviar"],
  perdido: ["pedido va a Merma", "pedidos van a Merma"],
};

export function PorRecogerTab() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const negocio = auth?.company?.name ?? "Tu negocio";
  const queryClient = useQueryClient();
  const { data, isError, isFetching, refetch } = usePorRecoger();
  useConfirmarEnShalom(data?.porConfirmar);
  const [courier, setCourier] = useState("");
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<{ accion: "perdido" | "recibido"; pedido: AgencyPickupOrder } | null>(null);
  const recibido = confirmar?.accion === "recibido" ? confirmar.pedido : null;
  const [ver, setVer] = useState<string | null>(null);
  const [destinatarios, setDestinatarios] = useState<WhatsAppRecipient[] | null>(null);
  const [destinatariosClave, setDestinatariosClave] = useState<WhatsAppRecipient[] | null>(null);
  const { preparar, preparando } = useMensajesClave();
  const esDueno = isCompanyOwnerAuth(auth);
  const [fechaLlegada, setFechaLlegada] = useState(() => limaToday());

  const todos = useMemo(() => data?.pedidos ?? [], [data]);
  const chips = useMemo(() => {
    const porCourier = new Map<string, { nombre: string; n: number }>();
    for (const c of data?.couriers ?? []) porCourier.set(c.courierId, { nombre: c.name, n: 0 });
    for (const o of todos) {
      const fila = porCourier.get(claveCourier(o)) ?? { nombre: o.courierName, n: 0 };
      if (o.etapa === "agencia") fila.n += 1;
      porCourier.set(claveCourier(o), fila);
    }
    return [...porCourier];
  }, [data, todos]);

  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
        No se pudo cargar Por recoger.
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  if (!data?.pedidos || !companyId) return <PowipPulseLoader label="Cargando paquetes en agencia..." />;

  const pedidos = courier ? todos.filter((o) => claveCourier(o) === courier) : todos;
  const enAgencia = pedidos.filter((o) => o.etapa === "agencia");
  const porLlegar = pedidos.filter((o) => o.etapa === "por_llegar");
  const enRetorno = pedidos.filter((o) => o.etapa === "retorno");
  const tabla = [...enAgencia, ...enRetorno];
  const pidenRetorno = enAgencia.filter((o) => o.aviso === "pide_retorno" || o.aviso === "alerta_diaria");
  const pasaron = enAgencia.filter((o) => o.aviso === "paso_limite").length;
  // El servidor no manda costos a quien solo gestiona Operaciones: sin este aviso diría «en riesgo: S/ 0».
  const conCostos = todos.some((o) => o.costoProducto !== null);
  const demorados = enRetorno.filter((o) => o.retornoDemorado).length;
  const elegidos = enAgencia.filter((o) => marcados.has(o.orderId)).map((o) => o.orderId);

  const guardar = async (orderIds: string[], accion: AgencyPickupAction, fecha?: string) => {
    if (guardando || !orderIds.length) return;
    setGuardando(true);
    // Las que cambian el pedido van de a 10: cada una pasa por ms-ventas y mueve stock.
    const lote = accion === "llego" || accion === "retorno" ? 50 : 10;
    let hechos = 0;
    const motivos: string[] = [];
    try {
      for (let i = 0; i < orderIds.length; i += lote) {
        const r = await markAgencyPickup(companyId, { orderIds: orderIds.slice(i, i + lote), accion, ...(fecha ? { fecha } : {}) });
        hechos += r.hechos;
        motivos.push(...r.omitidos.map((o) => o.motivo));
      }
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
    } finally {
      if (hechos) toast.success(plural(hechos, ...HECHO[accion]));
      if (motivos.length) toast.warning(`${plural(motivos.length, "pedido no cambió", "pedidos no cambiaron")}: ${[...new Set(motivos)].join(" · ")}`);
      setMarcados(new Set());
      setGuardando(false);
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId] });
    }
  };
  const alternar = (id: string) =>
    setMarcados((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const recordar = (o: AgencyPickupOrder) =>
    setDestinatarios([{ key: o.orderId, label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`, phone: o.customerPhone, message: mensajeRecordatorio(o, negocio) }]);
  const recordado = (orderIds: string[]) => {
    const guideId = todos.find((o) => o.orderId === orderIds[0])?.guideId;
    logWhatsapp(companyId, { kind: "recordatorio_agencia", guideId, orderIds })
      .catch((error) => toast.error(liquidationErrorMessage(error, "No se pudo registrar el recordatorio.")))
      .finally(() => void refetch());
  };

  const enviarClave = async (o: AgencyPickupOrder) => {
    const lista = await preparar([{ ...o, province: null, olvaStatus: null, shippingKey: null }]);
    if (lista.length) setDestinatariosClave(lista);
  };
  const claveEnviada = (orderIds: string[]) => {
    const guideId = todos.find((o) => o.orderId === orderIds[0])?.guideId;
    logWhatsapp(companyId, { kind: "clave_recojo", guideId, orderIds })
      .catch((error) => toast.error(liquidationErrorMessage(error, "No se pudo registrar el envío de la clave.")))
      .finally(() => void refetch());
  };

  const costo = (n: number | null) => (n === null ? "—" : soles(n));
  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Por recoger">
      <h2 className="text-xl font-extrabold">Por recoger</h2>
      <p className="text-sm text-muted-foreground">
        Paquetes que esperan al cliente en la agencia de cualquier courier. Si nadie pide el retorno a tiempo, el courier puede destruirlos.
      </p>

      <div className="my-4 flex flex-wrap gap-2">
        <Chip activo={!courier} cantidad={todos.filter((o) => o.etapa === "agencia").length} onClick={() => { setCourier(""); setMarcados(new Set()); }}>Todos</Chip>
        {chips.map(([id, c]) => (
          <Chip key={id} activo={courier === id} cantidad={c.n} onClick={() => { setCourier(id); setMarcados(new Set()); setVisibles(POR_PAGINA); }}>{c.nombre}</Chip>
        ))}
      </div>

      <Indicadores
        items={[
          { titulo: "En agencia", valor: enAgencia.length, nota: "esperando al cliente" },
          { titulo: "Pide el retorno", valor: pidenRetorno.length, nota: conCostos ? `en riesgo: ${soles(pidenRetorno.reduce((t, o) => t + (o.costoProducto ?? 0), 0))} en producto` : "antes de que venza" },
          { titulo: "Pasaron el límite", valor: pasaron, nota: pasaron ? "llama hoy al courier" : "ninguno", rojo: pasaron > 0 },
          { titulo: "Retornos en camino", valor: enRetorno.length, nota: demorados ? `${demorados} con 10 días o más: reclama` : "falta que lleguen" },
        ]}
      />

      {porLlegar.length > 0 && (
        <div className="mb-4">
          <Aviso icono="📍" testId="sin-api" titulo="Couriers sin API: marca cuándo llegó el paquete">
            <p>Sin esa fecha POWIP no puede contar los días.</p>
            <label className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              Llegó el
              <Input type="date" value={fechaLlegada} max={limaToday()} onChange={(e) => setFechaLlegada(e.target.value)} className="h-8 w-auto bg-background text-foreground" />
            </label>
            <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
              {porLlegar.map((o) => (
                <li key={o.orderId} className="flex flex-wrap items-center gap-2">
                  <span><b>{o.orderNumber}</b> · {o.customerName ?? "Cliente"} · {o.courierName}</span>
                  <Button size="sm" variant="outline" disabled={guardando || !fechaLlegada} onClick={() => void guardar([o.orderId], "llego", fechaLlegada)}>
                    Ya llegó a la agencia
                  </Button>
                </li>
              ))}
            </ul>
          </Aviso>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="flex-[1_1_260px] text-xs text-muted-foreground">
          El retorno se pide al courier, en su agencia o en su web. POWIP solo guarda que ya lo pediste.
        </p>
        <Button size="sm" disabled={!elegidos.length || guardando} onClick={() => void guardar(elegidos, "retorno")}>
          Ya pedí el retorno ({elegidos.length})
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border" aria-busy={isFetching || guardando}>
        <Table className="min-w-[1040px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <TableHead>Pedido</TableHead>
              <TableHead>Courier</TableHead>
              <TableHead className="text-right">Días</TableHead>
              <TableHead>Qué toca</TableHead>
              <TableHead>Por qué sigue ahí</TableHead>
              <TableHead className="text-right">Costo del producto</TableHead>
              <TableHead className="text-right">Recuperarlo cuesta</TableHead>
              <TableHead>Decisión</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tabla.slice(0, visibles).map((o) => {
              const toca = queToca(o);
              const espera = o.etapa === "agencia";
              const paso = espera && o.aviso === "paso_limite";
              return (
                <TableRow key={o.orderId} className="[&>td]:align-top">
                  <TableCell>
                    {espera && <Checkbox aria-label={`Marcar ${o.orderNumber}`} checked={marcados.has(o.orderId)} onCheckedChange={() => alternar(o.orderId)} />}
                  </TableCell>
                  <TableCell>
                    <p className="font-bold">{o.orderNumber}</p>
                    <p className="text-xs text-muted-foreground">{[o.customerName, o.district].filter(Boolean).join(" · ")}</p>
                    <Button size="sm" variant="outline" className="mt-1 h-7" aria-label={`Ver ${o.orderNumber}`} onClick={() => setVer(o.orderId)}>Ver</Button>
                  </TableCell>
                  <TableCell>
                    {o.courierName}
                    <p className="text-xs text-muted-foreground">{o.conApi ? "por API" : "a mano"}</p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <b className={paso ? "text-[#b42a22] dark:text-red-300" : undefined}>{o.dias ?? "—"}</b>
                    <p className="text-xs text-muted-foreground">de {o.limite}</p>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <Pildora tono={toca.tono}>{toca.texto}</Pildora>
                    {espera && o.recordatorio !== null && !o.solicitud && (
                      <Button size="sm" variant="link" className="h-auto px-0 pt-1 text-xs" onClick={() => recordar(o)}>
                        {o.recordatorio === 1 ? "Enviar WhatsApp" : "Enviar segundo WhatsApp"}
                      </Button>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {porQueSigueAhi(o)}
                    {!esDueno && espera && o.clave?.estado === "lista" && !o.solicitud && (
                      <Button size="sm" variant="link" className="block h-auto px-0 pt-1 text-xs" disabled={preparando} onClick={() => void enviarClave(o)}>
                        Enviar clave
                      </Button>
                    )}
                    {o.entregadoAMano && (
                      <p className="mt-1 text-xs text-[#8a3f05] dark:text-amber-300">
                        {avisoEntregado(o)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{costo(o.costoProducto)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {costo(o.costoRecuperar)}
                    {o.costoRecuperar !== null && (
                      <p className={o.convieneDejarlo ? "text-xs text-[#b42a22] dark:text-red-300" : "text-xs text-muted-foreground"}>
                        {o.convieneDejarlo ? "más que el producto" : o.incluyeIda ? "ida y retorno" : "retorno"}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="min-w-[225px]">
                    <div className="flex flex-wrap gap-1.5">
                      {espera ? (
                        <>
                          <Button size="sm" variant="outline" disabled={guardando} onClick={() => void guardar([o.orderId], "retorno")}>
                            {paso ? "Sigue ahí, pedí el retorno" : "Ya pedí el retorno"}
                          </Button>
                          {!o.entregadoAMano && (
                            <Button size="sm" variant="ghost" disabled={guardando} onClick={() => setConfirmar({ accion: "perdido", pedido: o })}>
                              {paso ? "Ya no está, a Merma" : "Dejarlo perder"}
                            </Button>
                          )}
                          {!o.conApi && (
                            <Button size="sm" variant="ghost" disabled={guardando || o.debe > 0} title={o.debe > 0 ? "Todavía debe su saldo" : undefined} onClick={() => void guardar([o.orderId], "recogido")}>
                              Ya lo recogió
                            </Button>
                          )}
                        </>
                      ) : (
                        <>
                          <Button size="sm" disabled={guardando} onClick={() => setConfirmar({ accion: "recibido", pedido: o })}>Ya lo recibí</Button>
                          {o.retornoDemorado && (
                            <Button size="sm" variant="ghost" disabled={guardando} onClick={() => setConfirmar({ accion: "perdido", pedido: o })}>No llegó, a Merma</Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {!tabla.length && (
              <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">Nada por recoger en este courier.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {tabla.length > visibles && (
        <div className="mt-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setVisibles((n) => n + POR_PAGINA)}>Ver más ({tabla.length - visibles})</Button>
        </div>
      )}

      {data.couriers.length > 0 && (
        <div className="mt-5 rounded-xl border bg-[#fafbfc] p-4 dark:bg-muted/30">
          <p className="font-bold">Cómo avisa POWIP</p>
          <p className="text-xs text-muted-foreground">
            Días desde que el paquete llega a la agencia. Los avisos salen en Guías y en Pedidos hasta que alguien decida. Cada courier tiene los suyos.
          </p>
          <div className="mt-3 overflow-x-auto">
            <Table className="min-w-[900px]">
              <TableHeader>
                <TableRow>
                  {["Courier", "WhatsApp al cliente", "Segundo WhatsApp", "Tarea a la asesora", "Aviso a Operaciones: pide retorno", "Aviso diario", "Límite", ""].map((t) => (
                    <TableHead key={t} className="whitespace-normal">{t}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.couriers.map((c) => (
                  <TableRow key={c.courierId}>
                    <TableCell className="font-bold">{c.name}</TableCell>
                    {c.dias.map((d, i) => <TableCell key={i}>Día {d}</TableCell>)}
                    <TableCell>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/operaciones/guias?tab=config&courier=${encodeURIComponent(c.courierId)}`}>Cambiar días</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <AlertDialog open={confirmar?.accion === "perdido"} onOpenChange={(abierto) => !abierto && setConfirmar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Dar por perdido {confirmar?.pedido.orderNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              El pedido se cierra como devuelto. La merma se confirma en Inventario › Recepciones. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirmar) void guardar([confirmar.pedido.orderId], confirmar.accion); }}>
              Sí, a Merma
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <RetornoRecibidoDialog
        orderNumber={recibido?.orderNumber ?? null}
        nota={recibido?.entregadoAMano ? "Hoy figura como entregado." : undefined}
        onClose={() => setConfirmar(null)}
        onAnular={() => { if (recibido) void guardar([recibido.orderId], "recibido"); }}
        onReenviar={() => { if (recibido) void guardar([recibido.orderId], "reenviar"); }}
      />
      <WhatsAppMessageModal open={!!destinatarios} title="Recordatorio de recojo" recipients={destinatarios ?? []} onClose={() => setDestinatarios(null)} onSent={recordado} />
      <WhatsAppMessageModal open={!!destinatariosClave} title="Clave de recojo" recipients={destinatariosClave ?? []} onClose={() => setDestinatariosClave(null)} onSent={claveEnviada} />
      {ver && (
        <Suspense fallback={null}>
          <CustomerServiceModal open orderId={ver} onClose={() => setVer(null)} onOrderUpdated={() => void refetch()} hideCallManagement isOperaciones showTracking />
        </Suspense>
      )}
    </section>
  );
}
