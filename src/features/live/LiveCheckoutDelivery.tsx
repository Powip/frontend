"use client";
import { useEffect, useRef, useState } from "react";
import LivePayFrame, { COURIER_NAMES, LivePayTotal, payCta, payGhost, payTiny } from "./LivePayFrame";
import LiveDeliveryForm, { deliveryError } from "./LiveDeliveryForm";
import { livePromoSummary } from "./LivePromos";
import { bagDate, bagDepositLine, bagPayNow } from "./liveBag";
import {
  checkoutLivePurchase,
  liveError,
  liveMoney,
  liveShippingOptions,
  quoteLivePurchase,
  safeLiveUrl,
} from "./liveService";
import type {
  LiveCheckoutSnapshot,
  LiveCustomer,
  LiveBagPayMode,
  LiveDelivery,
  LivePaymentMethod,
  LivePurchaseInput,
  LiveQuote,
  LiveReservation,
  LiveRuleShippingOptions,
  StoreDeliveryOption,
} from "./types";
/** Punto 18: lo que el cliente debe saber de su bolsa (nueva o abierta) antes de pagar. */
function LiveBagNotice({ bag }: { bag: NonNullable<LiveQuote["bag"]> }) {
  const date = bagDate(bag.expiresAt);
  const closing = bag.pendingShipping > 0;
  return (
    <p
      data-testid="bag-notice"
      className="rounded-xl bg-[var(--b-pur-bg)] p-3 text-[13px] leading-relaxed text-[var(--b-pur)]"
    >
      {bag.orderNumber ? (
        <>
          🛍 Se suma a tu bolsa <b>{bag.orderNumber}</b> ({bag.units} {bag.units === 1 ? "prenda" : "prendas"}) · se
          envía el {date} o cuando tú pidas.{" "}
          <b>{closing ? "El envío se paga al cerrar tu bolsa." : "No pagas envío otra vez."}</b>
        </>
      ) : (
        <>
          🛍 <b>¿Vas a seguir comprando?</b> Todo lo que compres hasta el {date} va en un solo envío.
          {closing ? " El envío lo pagas al final." : ""}
        </>
      )}
    </p>
  );
}
/** FEAT-39 T3c: cuando el destino ya no tiene envío (regla nueva o agencia vieja), se vuelve al formulario. */
const RESET_DELIVERY = new Set(["SHIPPING_NOT_CONFIGURED", "SHIPPING_NOT_AVAILABLE"]);
export default function LiveCheckoutDelivery({
  storeId,
  visitor,
  customer,
  draft,
  onDraft,
  reservations,
  promoDiscount = 0,
  options,
  shippingRules = false,
  methods,
  onClose,
  onYape,
}: {
  storeId: string;
  visitor: string;
  customer: LiveCustomer;
  draft?: { delivery: LiveDelivery; receipt: LivePurchaseInput["receipt"] } | null;
  onDraft?: (value: { delivery: LiveDelivery; receipt: LivePurchaseInput["receipt"] }) => void;
  reservations: LiveReservation[];
  /** FEAT-33 L7b: descuento del volumen del live en el carrito, hasta que llegue la cotización. */
  promoDiscount?: number;
  options: StoreDeliveryOption[];
  /** FEAT-39 T3c: la tienda cobra el envío con su regla (`LivePublicData.shippingRules`). */
  shippingRules?: boolean;
  methods: LivePaymentMethod[];
  onClose: () => void;
  onYape: (s: LiveCheckoutSnapshot) => void;
}) {
  const [delivery, setDelivery] = useState<LiveDelivery>(
    draft?.delivery || customer.savedDelivery || { type: "AGENCY", courier: "SHALOM" },
  );
  const [receipt, setReceipt] = useState<LivePurchaseInput["receipt"]>(
    draft?.receipt || customer.savedReceipt || { type: "BOLETA" },
  );
  const [quote, setQuote] = useState<LiveQuote | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [quoting, setQuoting] = useState(false);
  const [receiptTotal, setReceiptTotal] = useState<number | null>(null);
  const [ruleOptions, setRuleOptions] = useState<LiveRuleShippingOptions | null>(null),
    [ruleLoading, setRuleLoading] = useState(false);
  const [saved, setSaved] = useState(!!customer.savedDelivery);
  // Punto 18: con bolsa, el cliente elige si paga todo hoy o solo el adelanto (el servidor manda si puede).
  const [payMode, setPayMode] = useState<LiveBagPayMode>("FULL");
  // La última cotización buena: mientras se recalcula, el aviso y las opciones de pago no desaparecen.
  const [lastQuote, setLastQuote] = useState<LiveQuote | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    attempt = useRef<{ body: string; key: string } | null>(null);
  const subtotal =
    Math.round((reservations.reduce((n, r) => n + r.quantity * r.unitPrice, 0) - promoDiscount) * 100) / 100;
  const fingerprint = JSON.stringify({
    customer: { name: customer.name, phone: customer.phone },
    reservationIds: reservations.map((r) => r.id),
    delivery,
    receipt,
    ...(payMode === "DEPOSIT" ? { payMode } : {}),
  });
  useEffect(() => {
    onDraft?.({ delivery, receipt });
  }, [delivery, receipt, onDraft]);
  // FEAT-39 T3c: domicilio y agencias del destino, con lo que cobra la regla de la tienda.
  const { department = "", province = "", district = "" } = delivery;
  useEffect(() => {
    if (!shippingRules) return;
    setRuleOptions(null);
    if (!department || !province || !district) {
      setRuleLoading(false);
      return;
    }
    let canceled = false;
    setRuleLoading(true);
    const timer = setTimeout(() => {
      void liveShippingOptions(storeId, visitor, { department, province, district })
        .then((value) => {
          if (!canceled && value.rules) setRuleOptions(value);
        })
        .catch((e) => {
          if (!canceled) setError(liveError(e));
        })
        .finally(() => {
          if (!canceled) setRuleLoading(false);
        });
    }, 250);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [shippingRules, storeId, visitor, department, province, district]);
  const invalid = deliveryError(delivery, receipt, quote?.total ?? receiptTotal ?? subtotal);
  useEffect(() => {
    if (invalid) setSaved(false);
  }, [invalid]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let canceled = false;
    setQuote(null);
    setError("");
    const input = JSON.parse(fingerprint);
    if (deliveryError(input.delivery, input.receipt, subtotal)) {
      setQuoting(false);
      return;
    }
    setQuoting(true);
    const timer = setTimeout(() => {
      void quoteLivePurchase(storeId, visitor, {
        ...input,
        items: [],
      })
        .then((q) => {
          if (!canceled) {
            setQuote(q);
            setLastQuote(q);
            setReceiptTotal(q.total);
          }
        })
        .catch((e) => {
          if (!canceled) {
            const payload = (e as { response?: { data?: { code?: string; total?: number } } })
              .response?.data;
            if (payload?.code && RESET_DELIVERY.has(payload.code)) setSaved(false);
            if (
              payload?.code === "RECEIPT_DNI_REQUIRED" &&
              typeof payload.total === "number" &&
              Number.isFinite(payload.total)
            ) {
              setReceiptTotal(payload.total);
              setSaved(false);
            }
            setError(liveError(e));
          }
        })
        .finally(() => {
          if (!canceled) setQuoting(false);
        });
    }, 250);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [fingerprint, storeId, visitor, subtotal]);
  async function proceed(method: LivePaymentMethod) {
    if (!quote || invalid || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const body = fingerprint + method + quote.quoteId;
    const key = attempt.current?.body === body ? attempt.current.key : crypto.randomUUID();
    attempt.current = { body, key };
    try {
      const result = await checkoutLivePurchase(storeId, visitor, {
        ...JSON.parse(fingerprint),
        items: [],
        method,
        idempotencyKey: key,
        quoteId: quote.quoteId,
      });
      if (!alive.current) return;
      if (method === "yape" && result.checkoutId) onYape(result as LiveCheckoutSnapshot);
      else {
        const url = safeLiveUrl(result.paymentUrl || result.checkoutUrl);
        if (!url) throw new Error("No se pudo abrir la pasarela de pago.");
        window.location.assign(url);
      }
    } catch (e) {
      if (alive.current) {
        if (
          RESET_DELIVERY.has(
            (e as { response?: { data?: { code?: string } } }).response?.data?.code || "",
          )
        ) {
          setSaved(false);
          setQuote(null);
        }
        setError(liveError(e));
      }
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  // FEAT-33 L7b: con la cotización, las prendas compradas (sin el regalo), el descuento y el regalo.
  const summary = quote ? livePromoSummary(quote.items) : null;
  const units = summary?.units || reservations.reduce((n, r) => n + r.quantity, 0);
  const home = delivery.type === "HOME";
  const courierName = COURIER_NAMES[delivery.courier || ""] || delivery.courier || "";
  const bag = quote?.bag || null;
  const shownBag = quote ? bag : lastQuote?.bag || null;
  const payNow = quote ? bagPayNow(quote) : 0;
  // «Todo» es el total de la compra; con adelanto elegido, la cotización ya trae solo el adelanto en payNow.
  const shownTotal = (quote || lastQuote)?.total ?? 0;
  const depositLine = quote ? bagDepositLine(quote, liveMoney) : null;
  const shippingText = !quote
    ? "Envío según entrega"
    : quote.combinedOrderNumber
      ? "Envío ya pagado hoy"
      : bag && bag.pendingShipping > 0
        ? "Envío: lo pagas al cerrar tu bolsa"
        : `${quote.shippingLabel || `Envío ${liveMoney(quote.shipping)}`} · ${home ? "domicilio" : courierName}`;
  return (
    <LivePayFrame
      title="¿Dónde te lo enviamos?"
      description="Paso 1 de 3: elige dónde recibir tu pedido."
      step={1}
      onBack={onClose}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <LivePayTotal
            units={units}
            products={quote ? quote.subtotal : subtotal}
            discount={summary ? summary.discount : promoDiscount}
            gift={summary?.gift}
            shipping={shippingText}
            total={quote ? liveMoney(payNow) : `${liveMoney(subtotal)} + envío`}
          />
          {bag && bag.surcharge > 0 ? (
            <p data-testid="bag-surcharge" className={payTiny}>
              {`Incluye ${liveMoney(bag.surcharge)} de recargo por bolsa grande`}
            </p>
          ) : null}
          {depositLine ? (
            <p data-testid="bag-deposit-line" className={payTiny}>
              {depositLine}
            </p>
          ) : null}
          {quoting ? (
            <p role="status" className={payTiny}>
              Actualizando total…
            </p>
          ) : null}
          {methods.map((m, index) => (
            <button
              key={m}
              className={index === 0 ? payCta : payGhost}
              disabled={busy || quoting || !quote || !!invalid}
              onClick={() => void proceed(m)}
            >
              {busy
                ? "Guardando…"
                : m === "yape"
                  ? quote
                    ? `Continuar · ${liveMoney(payNow)}`
                    : "Continuar"
                  : "Pagar con Mercado Pago"}
            </button>
          ))}
          {!methods.length ? (
            <p className="text-sm text-[var(--b-warn)]">
              La tienda todavía no habilitó un medio de pago.
            </p>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        {quote?.shippingStatus === "POR_COORDINAR" && !quote.combinedOrderNumber ? (
          <p className="rounded-xl bg-[var(--b-pur-bg)] p-3 text-[13px] leading-relaxed text-[var(--b-pur)]">
            🚚 <b>Envío por coordinar.</b> No lo pagas ahora: la tienda te escribe para coordinar el envío.
          </p>
        ) : null}
        {shownBag ? <LiveBagNotice bag={shownBag} /> : null}
        {quote?.bagNotice === "DIFFERENT_DELIVERY" ? (
          <p
            data-testid="bag-different-delivery"
            className="rounded-xl bg-[var(--b-warn-bg)] p-3 text-[13px] leading-relaxed text-[var(--b-warn)]"
          >
            🛍 Tienes una bolsa abierta, pero esta compra va a otra dirección o con otro comprobante: se arma como{" "}
            <b>un pedido aparte</b> y paga su propio envío.
          </p>
        ) : null}
        {shownBag && shownBag.canDeposit ? (
          <fieldset data-testid="bag-pay-mode" className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">¿Cuánto pagas ahora?</legend>
            {(["FULL", "DEPOSIT"] as const).map((mode) => (
              <label
                key={mode}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] p-3 text-sm ${
                  payMode === mode ? "border-[var(--acc)] bg-[var(--b-card)]" : "border-[var(--b-line)]"
                }`}
              >
                <input
                  type="radio"
                  name="bag-pay-mode"
                  className="mt-1"
                  checked={payMode === mode}
                  disabled={busy}
                  onChange={() => setPayMode(mode)}
                />
                <span>
                  <b className="block">
                    {mode === "FULL"
                      ? `Todo ${liveMoney(shownTotal)}`
                      : `Adelanto ${shownBag.depositPct}% ${liveMoney(shownBag.deposit)}`}
                  </b>
                  <span className="text-[var(--b-mut)]">
                    {mode === "FULL" ? "Dejas tu bolsa pagada." : "El resto antes del envío."}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {quote?.combinedOrderNumber ? (
          <p className="rounded-xl bg-[var(--b-ok-bg)] p-3 text-[13px] leading-relaxed text-[var(--b-ok)]">
            📦 Se suma a tu envío de hoy ({quote.combinedOrderNumber}).{" "}
            <b>No pagas envío otra vez.</b>
          </p>
        ) : null}
        {saved ? (
          <div
            data-testid="saved-delivery"
            className="flex items-start gap-3 rounded-2xl border-[1.5px] border-[var(--acc)] bg-[var(--b-card)] p-3.5"
          >
            <div className="min-w-0 flex-1 space-y-0.5 text-sm">
              <small className="block text-xs text-[var(--b-mut)]">
                {home ? "🛵 Enviar a domicilio" : `🏢 Recoger en agencia ${courierName}`}
              </small>
              <b className="block text-[15px]">{home ? delivery.address : delivery.agency}</b>
              <span className="block text-[var(--b-mut)]">
                {delivery.district}, {delivery.province} · {delivery.department}
              </span>
              {home && delivery.reference ? (
                <span className="block text-[var(--b-mut)]">Ref.: {delivery.reference}</span>
              ) : null}
              {home && delivery.lat ? (
                <span className="block text-[var(--b-mut)]">📍 Con ubicación</span>
              ) : null}
              <span className="block text-[var(--b-mut)]">
                Recibe: {customer.name} · {customer.phone}
              </span>
            </div>
            <button
              type="button"
              aria-label="Cambiar entrega"
              className="min-h-11 shrink-0 px-2 text-sm font-semibold text-[var(--acc-tx)]"
              onClick={() => setSaved(false)}
            >
              Cambiar
            </button>
          </div>
        ) : (
          <LiveDeliveryForm
            delivery={delivery}
            receipt={receipt}
            options={options}
            rules={shippingRules ? { options: ruleOptions, loading: ruleLoading } : null}
            total={quote?.total ?? receiptTotal ?? subtotal}
            name={customer.name}
            onDelivery={setDelivery}
            onReceipt={setReceipt}
          />
        )}
        {error ? (
          <p role="alert" className="rounded-xl bg-[var(--b-bad-bg)] p-3 text-sm text-[var(--b-err)]">
            {error}
          </p>
        ) : invalid ? (
          <p className="text-sm text-[var(--b-mut)]">{invalid}</p>
        ) : null}
      </div>
    </LivePayFrame>
  );
}
