"use client";

import { useState } from "react";
import type { PackChoiceEntry } from "@/interfaces/IOrder";
import { LiveProductImage } from "./LiveShared";
import { LiveVolumeHint } from "./LivePromos";
import { liveMoney } from "./liveService";
import {
  chooseAttributeKeys,
  chooseChoice,
  chooseHint,
  chooseOptionFor,
  chooseValueAvailable,
  emptyChooseUnits,
  setChooseValue,
} from "./livePackChoose";
import type { LivePromoOffer, LiveProduct, LiveReservation } from "./types";

const chip =
  "min-h-11 min-w-[50px] rounded-xl border-[1.5px] border-[var(--b-line)] bg-[var(--b-in)] px-3.5 py-2.5 text-sm font-medium text-[var(--b-ink)] aria-pressed:border-[var(--acc)] aria-pressed:bg-[var(--acc-soft)] aria-pressed:font-bold aria-pressed:text-[var(--acc-tx)] disabled:opacity-35";

/**
 * Punto 15 — tarjeta de un pack «a elegir»: color y talla de cada prenda y un solo botón «Separar pack». El servidor
 * vuelve a validar la elección (variantes permitidas, cantidades y stock) al apartar.
 */
export default function LivePackChooseCard({
  product,
  featured,
  busy,
  maxCart,
  minutes,
  volume,
  reservations = [],
  onSeparate,
}: {
  product: LiveProduct;
  featured: boolean;
  busy: boolean;
  maxCart: number;
  minutes: number;
  volume?: LivePromoOffer["volumes"][number] | null;
  reservations?: LiveReservation[];
  /** Devuelve `true` si el pack quedó separado: solo entonces se limpia la elección. */
  onSeparate: (product: LiveProduct, quantity: number, packChoice: PackChoiceEntry[]) => Promise<boolean | void>;
}) {
  const slots = product.packChoose?.slots ?? [];
  const [units, setUnits] = useState(() => emptyChooseUnits(slots));
  const garments = slots.reduce((sum, slot) => sum + slot.quantity, 0);
  const saving = Math.max(0, Math.round((product.regularPrice - product.livePrice) * 100) / 100);
  const missing = chooseHint(slots, units);
  const reason = missing
    ? missing
    : product.availableStock <= 0
      ? "Pack agotado"
      : product.remainingLimit === 0
        ? "Máximo por cliente alcanzado"
        : maxCart < 1
          ? "Máximo de prendas separadas alcanzado"
          : "";
  let garment = 0;
  return (
    <article
      aria-label={product.name}
      className={`overflow-hidden rounded-[22px] border bg-[var(--b-card)] ${featured ? "border-[var(--acc)] shadow-[inset_0_0_0_1px_var(--acc)]" : "border-[var(--b-line)]"}`}
    >
      {featured ? (
        <p className="bg-[var(--acc-soft)] px-3.5 py-2 text-xs font-bold text-[var(--acc-tx)]">📌 Lo que muestran ahora en el live</p>
      ) : null}
      <LiveProductImage product={product} className="aspect-[4/3] w-full !rounded-none bg-[var(--b-in)]" />
      <div className="px-4 pb-4 pt-3.5">
        <p className="text-xs font-bold text-[var(--acc-tx)]">🧩 PACK A ELEGIR</p>
        <h2 className="text-[17px] font-semibold">{product.name}</h2>
        <p className="mb-1.5 mt-1 flex flex-wrap items-baseline gap-2.5">
          <strong className="text-2xl text-[var(--acc-tx)]">{liveMoney(product.livePrice)}</strong>
          {saving ? <s className="text-[var(--b-mut)]">{liveMoney(product.regularPrice)}</s> : null}
        </p>
        <p className="text-sm text-[var(--b-mut)]">
          {garments} {garments === 1 ? "prenda" : "prendas"} · eliges color y talla de {garments === 1 ? "la prenda" : "cada una"}
          {saving ? ` · Ahorras ${liveMoney(saving)}` : ""}
        </p>
        {volume ? <LiveVolumeHint volume={volume} reservations={reservations} /> : null}
        {slots.flatMap((slot) =>
          Array.from({ length: slot.quantity }, (_, unit) => {
            garment++;
            const keys = chooseAttributeKeys(slot);
            const row = units[slot.slot]?.[unit] ?? {};
            const picked = chooseOptionFor(slot, row);
            return (
              <fieldset key={`${slot.slot}-${unit}`} className="mt-3 rounded-2xl border border-[var(--b-line)] p-3">
                <legend className="px-1 text-[13px] font-semibold text-[var(--b-ink2)]">
                  Prenda {garment}: {slot.name}
                  {picked ? <b className="text-[var(--b-ink)]"> · {picked.label}</b> : null}
                </legend>
                {keys.map((key) => (
                  <div key={key}>
                    <p className="mb-1.5 mt-2 text-[13px] text-[var(--b-mut)]">{key}</p>
                    <div className="flex flex-wrap gap-2">
                      {[...new Set(slot.options.map((option) => option.attributes?.[key]).filter(Boolean))].map((value) => {
                        const available = chooseValueAvailable(slot, units, unit, key, value!);
                        return (
                          <button
                            type="button"
                            key={value}
                            className={`${chip} ${!available ? "line-through" : ""}`}
                            aria-pressed={row[key] === value}
                            aria-label={`${key} ${value} de la prenda ${garment}`}
                            disabled={!available || busy}
                            onClick={() => setUnits((current) => setChooseValue(slot, current, unit, key, value!))}
                          >
                            {value}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </fieldset>
            );
          }),
        )}
        <button
          type="button"
          className="mt-4 min-h-[52px] w-full rounded-[14px] bg-[var(--acc)] px-3 text-[15.5px] font-bold text-[var(--acc-ink)] disabled:bg-[var(--b-dis)] disabled:text-[var(--b-dis-ink)]"
          disabled={busy || !!reason}
          onClick={() => {
            void onSeparate(product, 1, chooseChoice(slots, units)).then((ok) => {
              if (ok) setUnits(emptyChooseUnits(slots));
            });
          }}
        >
          {reason || `Separar pack · ${liveMoney(product.livePrice)}`}
        </button>
        <p className="mt-2.5 text-xs text-[var(--b-mut)]">
          {product.availableStock > 0 && product.availableStock < 4 ? (
            <b className="text-[var(--b-err)]">¡Quedan {product.availableStock}! · </b>
          ) : (
            ""
          )}
          Te lo guardamos {minutes} min
          {product.maxPerCustomer ? ` · Máx. ${product.maxPerCustomer} por cliente` : ""}
        </p>
      </div>
    </article>
  );
}
