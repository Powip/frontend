"use client";

import { Link2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  bagDate,
  bagDeadline,
  bagPurchaseBadge,
  bagPurchasesLabel,
  bagShippingLine,
  bagUnitsLabel,
} from "./liveBag";
import { LIVE_PAYMENTS_HREF, liveMoney } from "./liveService";
import { LiveEmpty, LiveErrorBanner } from "./LiveShared";
import type { LiveAdminBag, LiveBagConfig } from "./types";

const TONES = {
  late: "bg-red-100 text-red-800",
  soon: "bg-amber-100 text-amber-800",
  ok: "bg-emerald-100 text-emerald-800",
} as const;

/** Resumen de los términos que fijó el negocio, para el aviso de arriba. */
export function bagTermsLine(bag: LiveBagConfig, allowAccumulation: boolean): string {
  const modes = [
    bag.payEach ? "pagan cada compra" : null,
    bag.deposit
      ? `adelanto ${bag.depositPct}% (${bag.depositFor === "TRUSTED" ? "solo de confianza" : "todos"})`
      : null,
    allowAccumulation ? "separan sin pagar" : null,
  ].filter(Boolean);
  return `Hoy: ${modes.join(", ") || "sin formas activas"} · plazo ${bag.days} ${bag.days === 1 ? "día" : "días"} · envío ${
    bag.shipping === "FIRST" ? "con la primera compra" : "al cerrar la bolsa"
  }.`;
}

/**
 * Punto 18: «Bolsas abiertas». Clientes que juntan varias compras en un solo pedido y un solo envío.
 * El negocio puede mandar el link para cobrar lo que falta o cerrar la bolsa y pasarla a despacho.
 */
export default function LiveBagsPanel({
  bags,
  error,
  bagConfig,
  allowAccumulation,
  serverNow,
  canOperate,
  busy,
  onLink,
  onClose,
  onConfig,
  onRetry,
}: {
  bags: LiveAdminBag[] | null;
  error: string;
  bagConfig?: LiveBagConfig;
  allowAccumulation: boolean;
  serverNow: string;
  canOperate: boolean;
  busy: boolean;
  onLink: (bag: LiveAdminBag) => void;
  onClose: (bag: LiveAdminBag) => void;
  onConfig: () => void;
  onRetry: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
        Clientes que juntan varias compras (varios modelos y varios días) en un solo pedido y un solo
        envío. En Ventas salen como Acumulando y no pasan a Operaciones hasta que se cierra la bolsa.{" "}
        {bagConfig?.enabled ? (
          bagTermsLine(bagConfig, allowAccumulation)
        ) : (
          <>
            Está apagado en Configuración.{" "}
            <button type="button" className="font-semibold underline" onClick={onConfig}>
              Cambiar →
            </button>
          </>
        )}
      </p>
      {error ? <LiveErrorBanner message={error} onRetry={onRetry} /> : null}
      {bags && !bags.length && !error ? <LiveEmpty>No hay bolsas abiertas.</LiveEmpty> : null}
      {(bags ?? []).map((bag) => {
        const deadline = bagDeadline(bag.expiresAt, serverNow);
        const headingId = `live-bag-${bag.id}`;
        const closing = bag.status === "CLOSING";
        return (
          <article
            key={bag.id}
            aria-labelledby={headingId}
            className="rounded-2xl border bg-card p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 id={headingId} className="text-base font-semibold">
                  🛍 {bag.customer.name}
                  {bag.orderNumber ? <span className="ml-2 text-sm font-medium text-muted-foreground">{bag.orderNumber}</span> : null}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {bag.customer.phone} · Abierta desde el {bagDate(bag.openedAt)} · se envía el{" "}
                  {bagDate(bag.expiresAt)} o cuando el cliente lo pida · {bagPurchasesLabel(bag.purchases.length)} ·{" "}
                  {bagUnitsLabel(bag.units)}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${closing ? "bg-primary/10 text-primary" : TONES[deadline.tone]}`}>
                {closing ? "Pidió su envío" : deadline.label}
              </span>
            </div>
            <ul className="my-3 divide-y text-sm">
              {bag.purchases.map((purchase) => (
                <li key={purchase.checkoutId} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex-1">
                    {bagDate(purchase.createdAt)} · {purchase.channel === "LIVE" ? "Live" : "WhatsApp"} ·{" "}
                    {bagUnitsLabel(purchase.units)}
                    <span className="ml-1 text-muted-foreground">
                      {purchase.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}
                    </span>
                  </span>
                  <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold">
                    {bagPurchaseBadge(purchase)} {liveMoney(purchase.payNow)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Pagado</dt>
                <dd className="font-semibold tabular-nums">{liveMoney(bag.paid)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Por validar</dt>
                <dd className="font-semibold tabular-nums">{liveMoney(bag.review)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Falta</dt>
                <dd className="font-semibold tabular-nums">{liveMoney(bag.due)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Envío</dt>
                <dd className="font-semibold">{bagShippingLine(bag, liveMoney) ?? "Sin envío"}</dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!canOperate || busy || bag.due <= 0}
                onClick={() => onLink(bag)}
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Link para pagar lo que falta
              </Button>
              {bag.review > 0 ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={LIVE_PAYMENTS_HREF}>Validar en Finanzas →</Link>
                </Button>
              ) : null}
              {confirming === bag.id ? (
                <span className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-sm text-amber-900">
                  {bag.due > 0
                    ? `Queda ${liveMoney(bag.due)} por cobrar: la bolsa se cierra y pasa a despacho cuando se pague. ¿Cerrar?`
                    : "¿Cerrar y pasar a despacho?"}
                  <Button
                    size="sm"
                    disabled={!canOperate || busy}
                    onClick={() => {
                      setConfirming(null);
                      onClose(bag);
                    }}
                  >
                    Sí, cerrar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    No
                  </Button>
                </span>
              ) : (
                <Button
                  size="sm"
                  disabled={!canOperate || busy}
                  onClick={() => setConfirming(bag.id)}
                >
                  Cerrar bolsa y pasar a despacho
                </Button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
