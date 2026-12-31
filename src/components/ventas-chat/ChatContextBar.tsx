"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, MapPin, Package, Truck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAgencies, useConversationContext, useSetAgency, useSetConversationProduct, useSetZone } from "@/hooks/useCrmContext";
import { useStoreProducts } from "@/hooks/useCrmStoreProducts";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useStorePolicy } from "@/hooks/useCrmOrderPanel";
import type { Conversation } from "@/types/crm";
import type {
  AgencyCourier,
  AgencyOption,
  ChatZone,
  ConversationContext,
  ConversationProduct,
  OpenOrder,
} from "@/types/crmContext";
import type { StorePolicy } from "@/types/crmOrderPanel";
import OrderMoreActions, { OrderProgressChips } from "./OrderMoreActions";

const PILL = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";
const PILL_NEUTRAL = `${PILL} border-border bg-muted/50 text-muted-foreground`;
const PILL_INFO = `${PILL} border-transparent bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300`;
const PILL_PURPLE = `${PILL} border-transparent bg-primary/10 text-primary dark:bg-primary/20`;
const PILL_AMBER = `${PILL} border-transparent bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300`;

const STATUS_LABEL: Record<string, string> = {
  PREVENTA: "En preventa",
  PENDIENTE: "Pendiente",
  PAGADO: "Pagado",
  PREPARADO: "Preparado",
  LLAMADO: "Confirmado",
  ASIGNADO_A_GUIA: "En preparación de envío",
  EN_ENVIO: "En camino",
  DESPACHADO: "Despachado",
  EN_RETORNO: "En retorno",
  DEVUELTO_POR_RESOLVER: "Devuelto, por resolver",
};

export const orderStatusLabel = (s: string) => STATUS_LABEL[s] ?? s.toLowerCase();

export const money = (n: number) => `S/ ${(Math.round(n * 100) / 100).toFixed(2)}`;

const COURIER_NAME: Record<AgencyCourier, string> = { shalom: "Shalom", olva: "Olva" };

const firstName = (c: Conversation) => (c.contactName ?? "").trim().split(/\s+/)[0] || "";

/** Mensaje al elegir agencia (mockup v16, ag15ok). Se pone en la caja, no se envía. */
export function agencyMessage(name: string, agency: string): string {
  return `Perfecto${name ? ` ${name}` : ""} 🙌 Te lo envío a ${agency}. Para registrar tu pedido me confirmas tu nombre completo y DNI.`;
}

/** Pastilla de provincia (mockup v16, cap. 11): cómo cobra la tienda, según su política del panel de pedido. */
export function provinciaPolicyText(p: Pick<StorePolicy, "firstOffer" | "depositEnabled" | "depositAmount">, store: string) {
  const dep = money(p.depositAmount);
  const first =
    p.firstOffer === "dep" && p.depositEnabled
      ? `adelanto ${dep} primero`
      : p.firstOffer === "cod"
        ? "contraentrega primero"
        : "pago completo primero";
  const extra = p.firstOffer !== "dep" && p.depositEnabled ? ` · adelanto ${dep} si lo pide` : "";
  return `Política ${store}: ${first}${extra}`;
}

/** «Producto del anuncio: Faja reductora · S/ 89.90». */
function adProductText(p: NonNullable<ConversationContext["adProduct"]>) {
  return `Producto del anuncio: ${p.name}${p.price != null ? ` · ${money(p.price)}` : ""}`;
}

function zoneText(z: NonNullable<ConversationContext["zone"]>, withSource = true) {
  const place = z.zone === "lima" ? "Lima" : `Provincia${z.city ? ` · ${z.city}` : ""}`;
  return withSource ? `${place} · ${z.label}` : place;
}

/** El producto del anuncio es el mismo que el de la conversación: se muestra una sola vez. */
function sameAsAd(ctx: ConversationContext): boolean {
  const p = ctx.product;
  const ad = ctx.adProduct;
  if (!p?.productId || !ad?.name) return false;
  return ad.productId ? ad.productId === p.productId : ad.name === p.name;
}

/**
 * Contexto del cliente en el chat (CRM v16, capítulos 10 a 13): pedido abierto por teléfono,
 * Lima o provincia con su fuente, producto del anuncio y agencias cerca. Lo que escribe
 * («Enviar estado», agencia elegida) va a la caja de texto: nunca se envía solo.
 * v19: una o dos líneas; la fuente del producto, la política y el resto quedan detrás de «más»,
 * para que el hilo de mensajes tenga alto.
 */
export default function ChatContextBar({
  conversation,
  windowOpen,
  onFill,
  extra,
  trailing,
}: {
  conversation: Conversation;
  windowOpen: boolean;
  onFill: (text: string) => void;
  /** Controles que van al final de la fila de contexto (cap. 8: «Pau activo / pausado en este chat»). */
  extra?: ReactNode;
  /** Va al final de la fila, a la derecha (la cola del chat cuando no hay motivo que avisar). */
  trailing?: ReactNode;
}) {
  const q = useConversationContext(conversation.id);
  const [more, setMore] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  // El panel de «más» flota encima del hilo: se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!more) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setMore(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [more]);
  const [orderOpen, setOrderOpen] = useState(false);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const setProduct = useSetConversationProduct(conversation.id);
  const [agencyCourier, setAgencyCourier] = useState<AgencyCourier | null>(null);
  const { stores } = useCrmMe();
  const storeId = conversation.storeId ?? null;
  const provincia = q.data?.zone?.zone === "provincia";
  const policy = useStorePolicy(storeId, provincia && !!storeId).data;
  const ctx = q.data;
  // Sin contexto (cargando o ms-crm no responde) el interruptor de Pau sigue a mano; vacío no ocupa alto.
  if (!ctx)
    return extra || trailing ? (
      <div data-testid="chat-context-bar" className="flex flex-wrap items-center gap-1.5 border-b px-3 py-1 empty:hidden">
        {extra}
        {trailing && <span className="ml-auto inline-flex items-center gap-1.5">{trailing}</span>}
      </div>
    ) : null;
  const order = ctx.openOrder;
  const city = ctx.zone?.zone === "provincia" ? (ctx.zone.city ?? "") : "";
  // Con el mismo producto en el chat y en el anuncio, una sola pastilla con el precio de pauta.
  const adIsProduct = sameAsAd(ctx);
  const adPrice = adIsProduct && ctx.adProduct?.price != null ? ctx.adProduct.price : null;
  // El anuncio con otro producto se ve en «más» si ya hay producto; si no, es lo único y va a la vista.
  const adPill = !!ctx.adProduct?.name && !adIsProduct;
  const adInMore = adPill && !!ctx.product;
  const hasMore =
    !!ctx.zone || // la fuente de la zona y «Lima: contraentrega»
    !!ctx.product?.productId ||
    (provincia && !!policy) ||
    adInMore ||
    ctx.coreUnavailable ||
    ctx.showAgencies;
  return (
    // Revisión 3: «más» abre un panel que flota encima del hilo (no hace crecer la franja).
    // En celular la fila va en una línea y se desliza de lado: la caja de escribir queda a la vista.
    <div ref={barRef} data-testid="chat-context-bar" className="relative border-b">
      {order && (
        <div
          data-testid="open-order-bar"
          className="mx-3 mt-2 flex flex-wrap items-center gap-2 rounded-[10px] border border-teal-600/30 bg-teal-50 px-3 py-2 text-[12.8px] text-teal-950 dark:bg-teal-950/30 dark:text-teal-100"
        >
          <Package className="h-4 w-4 shrink-0 text-teal-700" aria-hidden />
          {/* Ancho mínimo: en pantallas angostas los botones bajan de fila y el texto usa todo el ancho. */}
          <span className="min-w-[13rem] flex-1">
            <b>Pedido abierto {order.orderNumber}</b> · {orderStatusLabel(order.status)}
            {order.courier || order.agency ? ` · ${[order.courier, order.agency].filter(Boolean).join(" ")}` : ""} ·{" "}
            {order.balance > 0 ? (
              <>
                <b className="text-red-600">debe {money(order.balance)}</b>
                {order.hasShippingKey ? " · clave retenida" : ""}
              </>
            ) : (
              <>pagado{order.hasShippingKey ? " · el cliente ve su clave en su link" : ""}</>
            )}
            {ctx.openOrders.length > 1 && (
              <span className="text-xs text-muted-foreground"> · y {ctx.openOrders.length - 1} más</span>
            )}
          </span>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setOrderOpen(true)}>
            Ver pedido
          </Button>
          <Button
            size="sm"
            className="h-7"
            disabled={!windowOpen || !ctx.statusMessage}
            onClick={() => {
              if (!ctx.statusMessage) return;
              onFill(ctx.statusMessage);
              toast.success("Estado del pedido listo para enviar");
            }}
          >
            Enviar estado
          </Button>
          <OrderMoreActions conversationId={conversation.id} order={order} />
        </div>
      )}
      <OrderProgressChips conversationId={conversation.id} orderId={order?.id ?? null} />

      <div className="flex flex-wrap items-center gap-1.5 px-3 py-1 max-md:flex-nowrap max-md:overflow-x-auto max-md:[scrollbar-width:none]">
        {ctx.product && (
          <ProductChip
            product={ctx.product}
            price={adPrice}
            showReason={false}
            onOpen={() => setProductOpen(true)}
            onPick={(productId, name) => setProduct.mutate({ productId, name })}
            busy={setProduct.isPending}
          />
        )}
        {/* Mockup v19: «Pau activo en este chat» va junto al producto, en la primera fila. */}
        {extra}
        {ctx.zone ? (
          <button
            type="button"
            className={ctx.zone.zone === "lima" ? PILL_NEUTRAL : PILL_INFO}
            title={`Fuente: ${ctx.zone.label} · cambiar`}
            onClick={() => setZoneOpen(true)}
          >
            <MapPin className="h-3 w-3" aria-hidden />
            {/* La fuente («según el anuncio») va en el title y en el panel de «más». */}
            {zoneText(ctx.zone, false)}
          </button>
        ) : (
          <button type="button" className={PILL_AMBER} onClick={() => setZoneOpen(true)} title="Ponerla a mano">
            <MapPin className="h-3 w-3" aria-hidden />
            Zona sin confirmar
          </button>
        )}
        {ctx.showAgencies && <AgenciesBar ctx={ctx} city={city} onPick={(courier) => setAgencyCourier(courier)} />}
        {adPill && ctx.adProduct && !adInMore && (
          <span className={cn(PILL_PURPLE, "max-w-full whitespace-normal")}>{adProductText(ctx.adProduct)}</span>
        )}
        {ctx.adWithoutProduct && (
          <span className={PILL_AMBER} title="Asígnale un producto en Publicidad para que Pau lo use">
            <AlertCircle className="h-3 w-3" aria-hidden />
            Anuncio sin producto
          </span>
        )}
        {ctx.agencyLabel && <span className={PILL_NEUTRAL}>Agencia: {ctx.agencyLabel}</span>}
        {hasMore && (
          <button
            type="button"
            aria-expanded={more}
            data-testid="context-more"
            onClick={() => setMore((v) => !v)}
            className="text-[11px] font-semibold text-primary hover:underline"
          >
            {more ? "menos" : "más"}
          </button>
        )}
        {trailing && <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">{trailing}</span>}
      </div>
      {hasMore && (
        <div
          data-testid="context-more-panel"
          className={cn(
            "absolute inset-x-3 top-full z-30 mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg",
            !more && "hidden",
          )}
        >
          {ctx.product?.productId && <span className="text-[11px] text-muted-foreground">{ctx.product.reason}</span>}
          {ctx.zone && <span className={PILL_NEUTRAL}>{zoneText(ctx.zone, true)}</span>}
          {ctx.zone?.zone === "lima" && <span className={PILL_NEUTRAL}>Lima: contraentrega a domicilio</span>}
          {provincia && policy && (
            <span className={cn(PILL_NEUTRAL, "max-w-full whitespace-normal")} data-testid="provincia-policy-pill">
              {provinciaPolicyText(policy, stores.find((s) => s.id === storeId)?.name ?? "de la tienda")}
            </span>
          )}
          {adInMore && ctx.adProduct && (
            <span className={cn(PILL_PURPLE, "max-w-full whitespace-normal")}>{adProductText(ctx.adProduct)}</span>
          )}
          {ctx.coreUnavailable && <span className="text-[11px] text-muted-foreground">No se pudo leer los pedidos ahora</span>}
          {ctx.showAgencies && more && <AgenciesBar ctx={ctx} city={city} onPick={() => {}} errorOnly />}
        </div>
      )}

      {order && <OrderDialog open={orderOpen} onClose={() => setOrderOpen(false)} order={order} contact={conversation} />}
      {ctx.product && (
        <ProductDialog
          open={productOpen}
          onClose={() => setProductOpen(false)}
          conversationId={conversation.id}
          storeId={storeId ?? stores[0]?.id ?? null}
          current={ctx.product}
        />
      )}
      <ZoneDialog
        open={zoneOpen}
        onClose={() => setZoneOpen(false)}
        conversationId={conversation.id}
        current={ctx.zone}
      />
      {agencyCourier && (
        <AgencyDialog
          courier={agencyCourier}
          city={city}
          max={ctx.agencies.n}
          conversation={conversation}
          onClose={() => setAgencyCourier(null)}
          onFill={onFill}
        />
      )}
    </div>
  );
}

/**
 * Agencias cerca, en la misma línea del contexto (v19). Si la consulta al courier falla no ocupa
 * lugar: el aviso queda en «más» (`errorOnly`).
 */
function AgenciesBar({
  ctx,
  city,
  onPick,
  errorOnly = false,
}: {
  ctx: ConversationContext;
  city: string;
  onPick: (c: AgencyCourier) => void;
  errorOnly?: boolean;
}) {
  const shalom = useAgencies("shalom", city, ctx.agencies.shalom);
  const olva = useAgencies("olva", city, ctx.agencies.olva);
  const counts: Array<[AgencyCourier, number | null]> = [];
  if (ctx.agencies.shalom) counts.push(["shalom", shalom.data ? shalom.data.length : null]);
  if (ctx.agencies.olva) counts.push(["olva", olva.data ? olva.data.length : null]);
  const loading = (ctx.agencies.shalom && shalom.isLoading) || (ctx.agencies.olva && olva.isLoading);
  const none = !loading && (!city || counts.every(([, n]) => !n));
  // Si la consulta al courier falló (API caída o sin configurar) no es lo mismo que «no hay agencias».
  const failed =
    !!city &&
    counts.every(([, n]) => !n) &&
    ((ctx.agencies.shalom && shalom.isError) || (ctx.agencies.olva && olva.isError));
  if (errorOnly)
    return failed ? (
      <span className="text-[11px] text-muted-foreground" data-testid="agencies-error">
        No se pudo consultar las agencias ahora · pide la dirección
      </span>
    ) : null;
  if (failed) return null;
  return (
    <span
      data-testid="agencies-bar"
      title={`Agencias cerca de ${city || "su ciudad"}${ctx.agencyLabel ? ` · elegida: ${ctx.agencyLabel}` : ""}`}
      className="inline-flex flex-wrap items-center gap-1 rounded-full border border-dashed border-blue-500/45 bg-blue-50 py-px pl-2 pr-1 text-[11px] dark:bg-blue-950/30"
    >
      <Truck className="h-3 w-3 shrink-0 text-blue-700" aria-hidden />
      <b className="font-semibold">Agencias{city ? ` ${city}` : ""}</b>
      {loading ? (
        <span className="text-muted-foreground">· buscando…</span>
      ) : none ? (
        <span className="text-muted-foreground">· Sin agencias en la API para esta ciudad · pide la dirección</span>
      ) : (
        counts
          .filter(([, n]) => !!n)
          .map(([courier, n]) => (
            <button
              key={courier}
              type="button"
              onClick={() => onPick(courier)}
              className="rounded-full border bg-background px-1.5 font-medium hover:bg-muted"
            >
              {COURIER_NAME[courier]} ({n})
            </button>
          ))
      )}
    </span>
  );
}

function OrderDialog({
  open,
  onClose,
  order,
  contact,
}: {
  open: boolean;
  onClose: () => void;
  order: OpenOrder;
  contact: Conversation;
}) {
  const rows: Array<[string, string]> = [
    ["Estado", orderStatusLabel(order.status)],
    ["Courier y agencia", [order.courier, order.agency].filter(Boolean).join(" · ") || "Sin courier aún"],
    ["Total", money(order.total)],
    ["Saldo", order.balance > 0 ? money(order.balance) : "Pagado"],
    [
      "Clave de recojo",
      !order.hasShippingKey ? "Aún sin clave" : order.balance > 0 ? "Retenida hasta que pague" : "El cliente la ve en su link",
    ],
  ];
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pedido {order.orderNumber}</DialogTitle>
          <DialogDescription>{contact.contactName || contact.contactPhone}</DialogDescription>
        </DialogHeader>
        <div className="divide-y text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2">
              <span className="text-muted-foreground">{k}</span>
              <b className="text-right">{v}</b>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 py-2">
            <span className="text-muted-foreground">Link del cliente</span>
            <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="truncate text-primary underline">
              {order.trackingUrl}
            </a>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Se encontró por el teléfono del cliente entre los pedidos no entregados de todas tus tiendas.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** CRM v19 (cap. 35): «Producto:» primero en la línea de contexto, con su fuente en gris. */
function ProductChip({
  product,
  price = null,
  showReason = true,
  onOpen,
  onPick,
  busy,
}: {
  product: ConversationProduct;
  /** Precio del anuncio cuando el anuncio es de este mismo producto (no se repite en otra pastilla). */
  price?: number | null;
  /** La fuente en gris («Llegó por el anuncio…»); en la fila de contexto va en el panel de «más». */
  showReason?: boolean;
  onOpen: () => void;
  onPick: (productId: string, name: string | null) => void;
  busy?: boolean;
}) {
  const detected = !!product.productId;
  const inactive = detected && !!product.inactive;
  const mentioned = product.mentioned ?? [];
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="conversation-product">
      <button
        type="button"
        className={detected && !inactive ? PILL_PURPLE : PILL_AMBER}
        onClick={onOpen}
        title="Cambiar el producto de la conversación"
      >
        <Package className="h-3 w-3" aria-hidden />
        Producto: {detected ? product.name || "elegido" : PRODUCT_UNDETECTED}
        {detected && price != null ? ` · ${money(price)}` : ""}
      </button>
      {inactive && (
        <span className={PILL_AMBER} data-testid="product-inactive">
          {PRODUCT_INACTIVE}
        </span>
      )}
      {detected && showReason && <span className="text-[11px] text-muted-foreground">{product.reason}</span>}
      {mentioned.length > 0 && (
        <span className="inline-flex flex-wrap items-center gap-1" data-testid="product-mentioned">
          <span className="text-[11px] text-muted-foreground">También preguntó por</span>
          {mentioned.map((m) => (
            <button
              key={m.productId}
              type="button"
              className={PILL_NEUTRAL}
              disabled={busy}
              title="Usar este producto en la conversación"
              onClick={() => onPick(m.productId, m.name)}
            >
              {m.name ?? "Producto"}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

export const PRODUCT_UNDETECTED = "Sin detectar";
export const PRODUCT_INACTIVE = "Ya no está en venta";

function ProductDialog({
  open,
  onClose,
  conversationId,
  storeId,
  current,
}: {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  storeId: string | null;
  current: ConversationProduct;
}) {
  const set = useSetConversationProduct(conversationId);
  const list = useStoreProducts(open ? storeId : null);
  const active = (list.data ?? []).filter((p) => p.active && p.inCatalog);
  const pick = (productId: string | null, name?: string | null) =>
    set.mutate({ productId, name: name ?? null }, { onSuccess: onClose });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Producto de la conversación</DialogTitle>
          <DialogDescription>
            Lo que elijas manda sobre el anuncio. Respuestas, guion y material se adaptan a este producto.
          </DialogDescription>
        </DialogHeader>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando productos…</p>
        ) : active.length === 0 ? (
          <p className="text-sm text-muted-foreground">La tienda no tiene productos activos en Productos en venta.</p>
        ) : (
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {active.map((p) => (
              <Button
                key={p.productId}
                variant={current.productId === p.productId ? "default" : "outline"}
                size="sm"
                className="justify-start"
                disabled={set.isPending}
                onClick={() => pick(p.productId, p.name)}
              >
                {p.name ?? p.productId}
                {p.salePrice != null ? ` · ${money(p.salePrice)}` : ""}
              </Button>
            ))}
          </div>
        )}
        <DialogFooter className="gap-2">
          {current.source === "manual" ? (
            <Button variant="ghost" disabled={set.isPending} onClick={() => pick(null)}>
              Volver a automático
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ZoneDialog({
  open,
  onClose,
  conversationId,
  current,
}: {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  current: ConversationContext["zone"];
}) {
  const set = useSetZone(conversationId);
  const [zone, setZone] = useState<ChatZone>(current?.zone ?? "lima");
  const [city, setCity] = useState(current?.city ?? "");
  const save = (z: ChatZone | null) =>
    set.mutate({ zone: z, city: z === "provincia" ? city.trim() || null : null }, { onSuccess: onClose });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lima o provincia</DialogTitle>
          <DialogDescription>Lo que pongas aquí manda sobre el anuncio, lo que dijo el cliente y su historial.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {(["lima", "provincia"] as const).map((z) => (
            <Button key={z} variant={zone === z ? "default" : "outline"} size="sm" onClick={() => setZone(z)}>
              {z === "lima" ? "Lima" : "Provincia"}
            </Button>
          ))}
        </div>
        {zone === "provincia" && (
          <Input
            aria-label="Ciudad"
            placeholder="Ciudad (p. ej. Arequipa)"
            value={city}
            maxLength={80}
            onChange={(e) => setCity(e.target.value)}
          />
        )}
        <DialogFooter className="gap-2">
          {current?.source === "manual" ? (
            <Button variant="ghost" disabled={set.isPending} onClick={() => save(null)}>
              Volver a automático
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={set.isPending || (zone === "provincia" && !city.trim())} onClick={() => save(zone)}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AgencyDialog({
  courier,
  city,
  max,
  conversation,
  onClose,
  onFill,
}: {
  courier: AgencyCourier;
  city: string;
  max: number;
  conversation: Conversation;
  onClose: () => void;
  onFill: (t: string) => void;
}) {
  const list = useAgencies(courier, city, true);
  const set = useSetAgency(conversation.id);
  const pick = (a: AgencyOption) =>
    set.mutate(
      { courier, id: a.id, name: a.name, address: a.address || null, city: city || null },
      {
        onSuccess: (ctx) => {
          const label = ctx.agencyLabel ?? `${COURIER_NAME[courier]} ${a.name}`;
          onFill(agencyMessage(firstName(conversation), label));
          toast.success(`Agencia ${label} guardada en el chat`);
          onClose();
        },
      },
    );
  const items = (list.data ?? []).slice(0, max);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Agencias {COURIER_NAME[courier]} en {city}
          </DialogTitle>
          <DialogDescription>Vienen de la API del courier (Configuración › Couriers).</DialogDescription>
        </DialogHeader>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">Buscando agencias…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin agencias en la API para esta ciudad · pide la dirección.</p>
        ) : (
          <div className="max-h-80 divide-y overflow-y-auto">
            {items.map((a) => (
              <div key={a.id} className="flex items-center gap-3 py-2">
                <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-sm">
                    {COURIER_NAME[courier]} · {a.name}
                  </b>
                  {a.address && <span className="block truncate text-xs text-muted-foreground">{a.address}</span>}
                </div>
                <Button size="sm" className={cn("h-7")} disabled={set.isPending} onClick={() => pick(a)}>
                  Elegir
                </Button>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Al elegir, la agencia queda en el chat y se agrega al mensaje.</p>
      </DialogContent>
    </Dialog>
  );
}
