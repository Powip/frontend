"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import SaleUnitLifecycleModal from "@/components/registrar-venta/SaleUnitLifecycleModal";
import { useCcMesa } from "@/hooks/useCcMesa";
import { useStorePolicy } from "@/hooks/useCrmOrderPanel";
import type { OrderHeader } from "@/interfaces/IOrder";
import { MESA_GRUPOS, type MesaFilters, type MesaItem } from "@/services/atencionClienteService";
import type { SaleUnitLifecycleAction } from "@/services/saleUnitLifecycleService";
import { CcMesaChat } from "./CcMesaChat";
import { CcMesaPedido } from "./CcMesaPedido";
import {
  TONO_PILL,
  adelantoRequerido,
  faltaParaConfirmar,
  grupoMeta,
  primerNombre,
  siguienteSeleccion,
  soles,
  textoRespuesta,
} from "./mesaRules";
import { MOTIVOS_ANULACION, useMesaAcciones } from "./useMesaAcciones";

interface Props {
  storeIds: string[];
  stores: { id: string; name: string }[];
  userId?: string | null;
  /** Nombres de las callers por id (para la tarjeta). */
  agentes?: Record<string, string>;
  esSupervisor: boolean;
  puedeGestionar: (order: OrderHeader) => boolean;
  onRegistrarPago: (order: OrderHeader) => void;
  /** Pedido que se elige al abrir (enlace «Abrir en la mesa de trabajo» del modal «Ver pedido»). */
  pedidoInicial?: string | null;
}

type Filtro = { tipo: "todos" } | { tipo: "mios" } | { tipo: "tienda"; id: string };

const RESULTADOS_LLAMADA = [
  { key: "adelanto", label: "Contestó · va a pagar el adelanto" },
  { key: "confirma", label: "Contestó · confirma" },
  { key: "nc", label: "No contesta" },
  { key: "despues", label: "Pidió que la llamen después" },
  { key: "no_quiere", label: "No quiere el pedido" },
] as const;
type ResultadoLlamada = (typeof RESULTADOS_LLAMADA)[number]["key"];

/** CRM v16 fase 5 (cap. 22): Mesa de trabajo de la caller en Gestión COD. Cola · Chat · Pedido. */
export function CcMesaView({ storeIds, stores, userId, agentes, esSupervisor, puedeGestionar, onRegistrarPago, pedidoInicial }: Props) {
  const queryClient = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>({ tipo: "todos" });
  const filters = useMemo<MesaFilters>(
    () => ({
      storeIds: filtro.tipo === "tienda" ? [filtro.id] : storeIds,
      agenteId: filtro.tipo === "mios" ? userId ?? undefined : undefined,
    }),
    [filtro, storeIds, userId],
  );
  const mesa = useCcMesa(filters);
  const items = useMemo(() => mesa.data?.items ?? [], [mesa.data]);
  const [selId, setSelId] = useState<string | null>(pedidoInicial ?? null);
  useEffect(() => {
    if (pedidoInicial) setSelId(pedidoInicial);
  }, [pedidoInicial]);
  const [salido, setSalido] = useState<string | null>(null);
  // Sin datos todavía no se elige nada: así el pedido del enlace no se pierde mientras carga la cola.
  const cargada = !!mesa.data;
  useEffect(() => {
    if (!cargada) return;
    setSelId((actual) => siguienteSeleccion(items, actual, salido));
  }, [cargada, items, salido]);
  const item = items.find((i) => i.order.id === selId) ?? null;

  const storeName = useCallback((id?: string | null) => stores.find((s) => s.id === id)?.name ?? "", [stores]);
  const policy = useStorePolicy(item?.order.storeId, !!item?.order.storeId);
  const requerido = !item ? 0 : policy.isLoading ? null : adelantoRequerido(policy.data);

  const [lifecycle, setLifecycle] = useState<{ orderId: string; action: SaleUnitLifecycleAction } | null>(null);
  const onCambio = useCallback(
    (salio: boolean) => {
      if (salio && item) setSalido(item.order.id);
    },
    [item],
  );
  const acciones = useMesaAcciones(item, {
    onCambio,
    onLifecycle: (orderId, action) => setLifecycle({ orderId, action }),
  });

  const [borrador, setBorrador] = useState<{ texto: string; n: number } | null>(null);
  const [llamada, setLlamada] = useState<"wa" | "tel" | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_ANULACION[0]);
  useEffect(() => {
    setBorrador(null);
    setLlamada(null);
    setAnulando(false);
  }, [selId]);

  const refrescar = () => {
    void queryClient.invalidateQueries({ queryKey: ["cc-mesa"] });
    void queryClient.invalidateQueries({ queryKey: ["cc-pedidos"] });
    void queryClient.invalidateQueries({ queryKey: ["cc-kpis"] });
  };

  const resultado = async (r: ResultadoLlamada) => {
    const via = llamada === "wa" ? "WhatsApp" : "teléfono";
    setLlamada(null);
    if (r === "adelanto") await acciones.contesto(via, "va a pagar el adelanto");
    else if (r === "confirma") await acciones.contesto(via, "confirma el pedido");
    else if (r === "despues") await acciones.contesto(via, "pidió que la llamen después · agenda la rellamada");
    else if (r === "nc") await acciones.noContesta(via);
    else setAnulando(true);
  };

  const conteo = mesa.data?.counts;
  const horas = mesa.data?.horas ?? 2;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-3 min-[901px]:grid-cols-[240px_minmax(0,1fr)] min-[1201px]:h-[calc(100vh-150px)] min-[1201px]:min-h-[640px] min-[1201px]:grid-cols-[270px_minmax(320px,1fr)_380px]">
        <aside aria-label="Cola" className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white dark:bg-slate-800 max-[900px]:max-h-[420px] min-[901px]:max-h-[720px] min-[1201px]:max-h-none min-[1201px]:min-h-0">
          <div className="flex gap-1 overflow-x-auto border-b p-2">
            <FiltroBtn on={filtro.tipo === "todos"} onClick={() => setFiltro({ tipo: "todos" })}>
              Todos
            </FiltroBtn>
            {userId ? (
              <FiltroBtn on={filtro.tipo === "mios"} onClick={() => setFiltro({ tipo: "mios" })}>
                Mis pedidos
              </FiltroBtn>
            ) : null}
            {stores.length > 1
              ? stores.map((s) => (
                  <FiltroBtn key={s.id} on={filtro.tipo === "tienda" && filtro.id === s.id} onClick={() => setFiltro({ tipo: "tienda", id: s.id })}>
                    {s.name}
                  </FiltroBtn>
                ))
              : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {mesa.isLoading ? <p className="p-2 text-sm text-muted-foreground">Cargando la cola…</p> : null}
            {mesa.isError ? <p className="p-2 text-sm text-red-600">No se pudo cargar la Mesa. Reintenta en unos segundos.</p> : null}
            {mesa.isSuccess && !items.length ? (
              <p className="p-2 text-sm text-muted-foreground">No hay pedidos por confirmar. 🎉</p>
            ) : null}
            {MESA_GRUPOS.map((g) => {
              const lista = items.filter((i) => i.grupo === g);
              if (!lista.length) return null;
              const meta = grupoMeta(g, horas);
              return (
                <section key={g} className="mb-3" aria-label={meta.titulo}>
                  <div className="mb-1 flex items-center justify-between gap-2 px-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wide">{meta.titulo}</h3>
                    <span className={`rounded-full px-2 text-xs font-semibold ${TONO_PILL[meta.tono]}`}>{conteo?.[g] ?? lista.length}</span>
                  </div>
                  <p className="mb-1.5 px-1 text-[11px] text-muted-foreground">{meta.sub}</p>
                  <div className="space-y-1.5">
                    {lista.map((i) => (
                      <Tarjeta
                        key={i.order.id}
                        item={i}
                        storeName={storeName(i.order.storeId) || i.order.storeName || ""}
                        caller={i.order.ccAgenteId ? agentes?.[i.order.ccAgenteId] : undefined}
                        activo={i.order.id === selId}
                        onClick={() => {
                          setSalido(null);
                          setSelId(i.order.id);
                        }}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </aside>

        {item ? (
          <>
            <CcMesaChat
              key={item.order.id}
              item={item}
              storeName={storeName(item.order.storeId) || item.order.storeName || ""}
              adelanto={requerido ?? 0}
              borrador={borrador}
              onLlamar={setLlamada}
            />
            <div className="min-w-0 min-[901px]:col-span-2 min-[1201px]:col-span-1 min-[1201px]:flex min-[1201px]:min-h-0 min-[1201px]:flex-col">
              <CcMesaPedido
                item={item}
                storeName={storeName(item.order.storeId) || item.order.storeName || ""}
                sellerName={item.order.sellerName}
                requerido={requerido}
                puedeGestionar={puedeGestionar(item.order)}
                esSupervisor={esSupervisor}
                acciones={acciones}
                onRegistrarPago={onRegistrarPago}
                onEnviarLink={() =>
                  setBorrador((b) => ({
                    n: (b?.n ?? 0) + 1,
                    texto: textoRespuesta("link", {
                      nombre: primerNombre(item.order.customer?.fullName),
                      pedido: item.order.orderNumber,
                      adelanto: requerido ?? 0,
                      agencia: item.agencia,
                    }),
                  }))
                }
                onAnular={() => setAnulando(true)}
                onConfirmado={() => {
                  setSalido(item.order.id);
                  refrescar();
                }}
                onDatos={refrescar}
              />
            </div>
          </>
        ) : mesa.isSuccess && items.length ? null : (
          <div className="hidden rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground min-[901px]:block min-[1201px]:col-span-2">
            Elige un pedido de la cola.
          </div>
        )}
      </div>
      {mesa.data?.truncated ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          La Mesa muestra los {mesa.data.items.length} pedidos más urgentes de {mesa.data.total}. Usa la Lista para ver el resto.
        </p>
      ) : null}

      <Dialog open={!!llamada && !!item} onOpenChange={(o) => !o && setLlamada(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{llamada === "wa" ? "Llamar por WhatsApp" : "Llamar por teléfono"}</DialogTitle>
            <DialogDescription>
              {item?.order.customer?.fullName} · {item?.order.customer?.phoneNumber || "sin teléfono"}
            </DialogDescription>
          </DialogHeader>
          {llamada === "wa" ? (
            <p className="text-xs text-muted-foreground">
              La llamada desde Powip llega cuando Meta habilite la Calling API para el número. Por ahora llama desde WhatsApp en tu
              celular y registra aquí el resultado.
            </p>
          ) : item?.order.customer?.phoneNumber ? (
            <a className="text-sm font-semibold text-primary underline" href={`tel:${item.order.customer.phoneNumber}`}>
              {item.order.customer.phoneNumber}
            </a>
          ) : null}
          <div className="grid gap-1.5">
            <p className="text-xs font-semibold">¿Cómo te fue?</p>
            {RESULTADOS_LLAMADA.map((r) => (
              <Button
                key={r.key}
                variant="outline"
                className="h-9 justify-start"
                disabled={!!acciones.pendiente || (r.key === "nc" && (item?.order.callAttempts ?? 0) >= 3)}
                onClick={() => void resultado(r.key)}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={anulando && !!item} onOpenChange={(o) => !o && setAnulando(false)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Anular pedido {item?.order.orderNumber}</DialogTitle>
            <DialogDescription>El pedido sale de la Mesa y queda en Anulados con el motivo.</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Motivo" className="grid gap-1.5">
            {MOTIVOS_ANULACION.map((m) => (
              <label key={m} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <input type="radio" name="motivo-anulacion" checked={motivo === m} onChange={() => setMotivo(m)} />
                {m}
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAnulando(false)}>
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={!!acciones.pendiente}
              onClick={async () => {
                const hecho = await acciones.anular(motivo);
                if (hecho) setAnulando(false);
              }}
            >
              Anular pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {lifecycle ? (
        <SaleUnitLifecycleModal
          open
          orderId={lifecycle.orderId}
          action={lifecycle.action}
          onClose={() => setLifecycle(null)}
          onUpdated={() => {
            setSalido(lifecycle.orderId);
            setLifecycle(null);
            refrescar();
          }}
        />
      ) : null}
    </div>
  );
}

function FiltroBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs ${
        on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-gray-50 dark:hover:bg-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

function Tarjeta({
  item,
  storeName,
  caller,
  activo,
  onClick,
}: {
  item: MesaItem;
  storeName: string;
  caller?: string;
  activo: boolean;
  onClick: () => void;
}) {
  const { order } = item;
  const intentos = Math.min(order.callAttempts ?? 0, 3);
  const falta = faltaParaConfirmar(item, 0).length;
  const ciudad = order.deliverySnapshot?.district || order.customer?.district || order.customer?.province || "";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={activo || undefined}
      className={`w-full rounded-lg border p-2 text-left text-xs transition-colors ${
        activo ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-gray-50 dark:hover:bg-slate-700"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <b className="min-w-0 truncate text-sm">{order.customer?.fullName || "Sin nombre"}</b>
        <span className="shrink-0 font-semibold tabular-nums">{soles(Number(order.grandTotal) || 0)}</span>
      </div>
      <p className="truncate text-muted-foreground">
        {storeName} · {order.orderNumber}
        {ciudad ? ` · ${ciudad}` : ""}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {order.subEstadoCc === "reprogramado" && order.callbackAt ? (
          <span className="rounded bg-blue-50 px-1.5 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
            📅 {new Date(order.callbackAt).toLocaleString("es-PE", { weekday: "short", hour: "2-digit", minute: "2-digit" })}
          </span>
        ) : null}
        {item.adelanto.estado === "pagado" ? (
          <span className="rounded bg-green-50 px-1.5 text-green-700 dark:bg-green-950/40 dark:text-green-300">
            Adelanto {soles(item.adelanto.monto)}
          </span>
        ) : item.adelanto.estado === "por_validar" ? (
          <span className="rounded bg-amber-50 px-1.5 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Por validar</span>
        ) : null}
        {falta ? <span className="rounded bg-red-50 px-1.5 text-red-700 dark:bg-red-950/40 dark:text-red-300">Falta {falta}</span> : null}
        {caller ? <span className="truncate text-muted-foreground">· {caller}</span> : null}
        <span className="ml-auto flex gap-0.5" aria-label={`Intentos ${intentos} de 3`} title={`Intentos ${intentos}/3`}>
          {[0, 1, 2].map((n) => (
            <span key={n} className={`h-1.5 w-1.5 rounded-full ${n < intentos ? "bg-red-500" : "bg-gray-300 dark:bg-slate-600"}`} />
          ))}
        </span>
      </div>
    </button>
  );
}
