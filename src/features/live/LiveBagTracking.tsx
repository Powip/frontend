"use client";
import { useState } from "react";
import { bagDate, bagPaymentBadge, bagPurchaseBadge, bagUnitsLabel } from "./liveBag";
import { liveError, liveMoney, shipLiveBag } from "./liveService";
import { payCta } from "./LivePayFrame";
import type { LiveBagView, LiveCheckoutSnapshot } from "./types";

const CHANNEL: Record<string, string> = { LIVE: "Live", WHATSAPP: "WhatsApp" };
const TONE = {
  ok: "bg-[var(--b-ok-bg)] text-[var(--b-ok)]",
  wait: "bg-[var(--b-warn-bg)] text-[var(--b-warn)]",
  bad: "bg-[var(--b-bad-bg)] text-[var(--b-bad)]",
} as const;

/**
 * Punto 18: «Tu bolsa» en el link del pedido: las compras juntas, cuánto va pagado y cuánto falta, y el botón
 * «Ya no compraré más» que pide el envío (si falta dinero, abre el pago del saldo).
 */
export default function LiveBagTracking({
  bag,
  token,
  onPay,
  onChanged,
}: {
  bag: LiveBagView;
  token: string;
  /** Falta dinero: el servidor creó el cobro del saldo y hay que pagarlo. */
  onPay: (checkout: LiveCheckoutSnapshot) => void;
  /** La bolsa cambió (se cerró sola, p. ej.): hay que recargar el pedido. */
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const open = bag.status === "OPEN";
  const requested = bag.status === "CLOSING";
  const closed = bag.status === "CLOSED";
  const limit = bagDate(bag.expiresAt);
  async function ship() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await shipLiveBag(token);
      if (result.checkout) onPay(result.checkout);
      else onChanged();
    } catch (e) {
      setError(liveError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      data-testid="live-bag"
      aria-labelledby="pedido-bolsa"
      className="rounded-[14px] border border-[var(--acc)] p-3.5 text-[13.5px]"
    >
      <h2 id="pedido-bolsa" className="text-sm font-bold">
        🛍 Tu bolsa
      </h2>
      <p className="mb-2 text-xs text-[var(--b-mut)]">
        {open
          ? `abierta hasta el ${limit}`
          : requested
            ? "pediste tu envío · estamos validando lo que falta"
            : closed
              ? "cerrada · en preparación"
              : "anulada"}
      </p>
      <ul className="divide-y divide-[var(--b-line)]">
        {bag.purchases.map((p) => {
          const badge = bagPaymentBadge(p.paymentStatus);
          return (
            <li key={p.checkoutId} className="flex items-start justify-between gap-2.5 py-1.5">
              <span className="min-w-0">
                <b className="block">
                  {bagDate(p.createdAt)} · {CHANNEL[p.channel] || p.channel}
                  {p.platform ? ` ${p.platform.charAt(0)}${p.platform.slice(1).toLowerCase()}` : ""}
                </b>
                <small className="block text-xs text-[var(--b-mut)]">
                  {bagUnitsLabel(p.units)} ·{" "}
                  {p.payMode === "DEPOSIT"
                    ? `${bagPurchaseBadge(p).toLowerCase()} ${liveMoney(p.payNow)}`
                    : bagPurchaseBadge(p).toLowerCase()}
                </small>
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[badge.tone]}`}>
                {badge.label}
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-2 space-y-1 border-t border-[var(--b-line)] pt-2">
        <Row label="Total de tu bolsa" value={liveMoney(bag.total)} strong />
        <Row label="Pagado" value={liveMoney(bag.paid)} />
        {bag.review > 0 ? <Row label="Validando" value={liveMoney(bag.review)} /> : null}
        <Row label="Falta pagar" value={liveMoney(bag.due)} strong={bag.due > 0} testId="bag-due" />
      </dl>
      {bag.shipping.when === "CLOSING" && bag.shipping.amount > 0 ? (
        <p data-testid="bag-shipping-note" className="mt-1.5 text-xs text-[var(--b-mut)]">
          {`Incluye el envío (${liveMoney(bag.shipping.amount)}), que se paga al cerrar la bolsa.`}
        </p>
      ) : null}
      {bag.surcharge > 0 ? (
        <p className="mt-1 text-xs text-[var(--b-mut)]">
          {`Incluye ${liveMoney(bag.surcharge)} de recargo por bolsa grande.`}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 rounded-xl bg-[var(--b-bad-bg)] p-3 text-sm text-[var(--b-err)]">
          {error}
        </p>
      ) : null}
      {open && bag.canShip ? (
        <div className="mt-3 space-y-1.5">
          <button className={payCta} disabled={busy} onClick={() => void ship()}>
            {busy
              ? "Un momento…"
              : bag.due > 0
                ? `Ya no compraré más · pagar ${liveMoney(bag.due)} y enviar`
                : "Ya no compraré más · envíenme mi pedido"}
          </button>
          <p className="text-xs text-[var(--b-mut)]">
            Si no lo pides, lo enviamos el {limit}
            {bag.due > 0 ? " (antes te pediremos lo que falta)" : ""}.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function Row({ label, value, strong, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={`flex justify-between gap-2.5 ${strong ? "font-bold" : "text-[var(--b-mut)]"}`}>
      <dt>{label}</dt>
      <dd data-testid={testId} className="tabular-nums">
        {value}
      </dd>
    </div>
  );
}
