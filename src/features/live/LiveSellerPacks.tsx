"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MAX_PACK_ITEMS, MIN_PACK_ITEMS, MODE_TEXT, STATE_BADGE, packFormError, packTotals, type PackForm } from "./liveCreatorPacks";
import {
  portalCreatePack,
  portalPacks,
  portalSetPackActive,
  portalStatus,
  portalUpdatePack,
} from "./liveSellerPortalService";
import { liveError, liveMoney } from "./liveService";
import type { LiveCreatorPack, LiveCreatorPacksOverview } from "./types";

const field =
  "min-h-11 w-full rounded-[14px] border-[1.5px] bg-background px-3.5 text-base outline-none focus:border-teal-600 aria-[invalid=true]:border-red-500";
// En una fila con otros campos no puede llevar `w-full`: ganaba al ancho de cada uno y el producto quedaba diminuto en celular.
const inlineField = field.replace("w-full ", "");

const emptyForm = (): PackForm => ({
  name: "",
  price: "",
  rows: [
    { variantId: "", quantity: "1" },
    { variantId: "", quantity: "1" },
  ],
});
const formOf = (pack: LiveCreatorPack): PackForm => ({
  name: pack.name,
  price: pack.price.toFixed(2),
  rows: pack.components.map((c) => ({ variantId: c.variantId, quantity: String(c.quantity) })),
});

/**
 * Punto 17: pestaña «Mis packs» del portal de la creadora. Ve y arma SOLO sus packs, con sus productos habilitados.
 * El negocio decide si ella arma (y si el pack espera aprobación o se publica solo dentro del límite); el servidor
 * lo vuelve a revisar, esta pantalla solo avisa antes.
 */
export default function LiveSellerPacks({
  slug,
  session,
  sellerName,
  onExpired,
}: {
  slug: string;
  session: string;
  sellerName: string;
  onExpired: () => void;
}) {
  const [data, setData] = useState<LiveCreatorPacksOverview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{ pack: LiveCreatorPack | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fail = useCallback(
    (e: unknown) => {
      if (portalStatus(e) === 401) onExpired();
      else setError(liveError(e));
    },
    [onExpired],
  );
  const load = useCallback(async () => {
    try {
      setData(await portalPacks(slug, session));
      setError("");
    } catch (e) {
      fail(e);
    }
  }, [slug, session, fail]);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(pack: LiveCreatorPack) {
    if (busyId) return;
    setBusyId(pack.id);
    setError("");
    setNotice("");
    try {
      await portalSetPackActive(slug, session, pack.id, pack.state !== "PUBLISHED");
      setNotice(pack.state === "PUBLISHED" ? `Pack «${pack.name}» pausado` : `Pack «${pack.name}» publicado`);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  if (!data)
    return (
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="font-semibold">Mis packs</h2>
        {error ? (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        ) : (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </p>
        )}
      </section>
    );

  const full = data.packs.length >= data.maxPacks;
  return (
    <div className="grid gap-5">
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[220px] flex-1">
            <h2 className="font-semibold">Mis packs</h2>
            <p className="mt-1 text-sm text-muted-foreground">{MODE_TEXT[data.mode](data.maxDiscountPct)}</p>
          </div>
          {data.canCreate ? (
            <Button disabled={full || !data.catalog.length} onClick={() => setEditing({ pack: null })}>
              <Plus className="h-4 w-4" /> Crear pack
            </Button>
          ) : null}
        </div>
        {data.canCreate && !data.catalog.length ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Todavía no tienes productos habilitados para armar un pack. Pídeselos al negocio.
          </p>
        ) : null}
        {data.canCreate && full ? (
          <p className="mt-3 text-sm text-muted-foreground">Llegaste al máximo de {data.maxPacks} packs.</p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        <ul className="mt-4 grid gap-3">
          {data.packs.length ? (
            data.packs.map((pack) => (
              <li key={pack.id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="min-w-0 flex-1 break-words">{pack.name}</b>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_BADGE[pack.state].className}`}>
                    {STATE_BADGE[pack.state].label}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {pack.components
                    .map((c) => `${c.quantity} × ${c.name}${c.variantLabel ? ` (${c.variantLabel})` : ""}`)
                    .join(" · ")}
                </p>
                <p className="mt-1 text-sm">
                  <b className="tabular-nums">{liveMoney(pack.price)}</b>{" "}
                  <span className="text-muted-foreground">· suelto sería {liveMoney(pack.liveTotal)}</span>
                </p>
                {pack.state === "REJECTED" ? (
                  <p className="mt-1 text-sm text-red-700">El negocio no aprobó este pack. Puedes editarlo y volver a enviarlo.</p>
                ) : null}
                {pack.state === "PENDING" ? (
                  <p className="mt-1 text-sm text-amber-800">Todavía no se vende: espera la aprobación del negocio.</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.canCreate ? (
                    <Button variant="outline" size="sm" onClick={() => setEditing({ pack })}>
                      Editar
                    </Button>
                  ) : null}
                  {pack.state === "PUBLISHED" || pack.state === "PAUSED" ? (
                    <Button variant="outline" size="sm" disabled={busyId === pack.id} onClick={() => void toggle(pack)}>
                      {busyId === pack.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {pack.state === "PUBLISHED" ? "Pausar" : "Publicar"}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))
          ) : (
            <li className="text-sm text-muted-foreground">
              {data.canCreate ? "Todavía no armaste ningún pack." : "Todavía no tienes packs propios."}
            </li>
          )}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          Se vende solo en tu link y tu live, con los precios y el stock del negocio.
        </p>
      </section>
      {data.businessPacks.length ? (
        <section aria-label="Packs del negocio" className="rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Packs del negocio que también puedes vender</h2>
          <ul className="mt-3 grid gap-2">
            {data.businessPacks.map((pack) => (
              <li key={pack.productId} className="flex flex-wrap items-center gap-2 text-sm">
                <b className="min-w-0 flex-1 break-words">{pack.name}</b>
                <span className="tabular-nums">{liveMoney(pack.livePrice)}</span>
                <span className="text-muted-foreground">{pack.available} disponibles</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {editing ? (
        <PackDialog
          data={data}
          pack={editing.pack}
          sellerName={sellerName}
          onClose={() => setEditing(null)}
          onSave={async (form, changed) => {
            const input = {
              name: form.name.trim(),
              price: Number(form.price),
              components: form.rows.map((r) => ({ variantId: r.variantId, quantity: Number(r.quantity) })),
            };
            if (editing.pack)
              await portalUpdatePack(slug, session, editing.pack.id, {
                name: input.name,
                price: input.price,
                ...(changed ? { components: input.components } : {}),
              });
            else await portalCreatePack(slug, session, input);
            setError("");
            setNotice(
              !editing.pack && data.mode === "aprobacion"
                ? "Pack enviado · el negocio lo revisa y te avisamos"
                : `✓ Pack «${input.name}» guardado`,
            );
            setEditing(null);
            await load();
          }}
          onExpired={onExpired}
        />
      ) : null}
    </div>
  );
}

function PackDialog({
  data,
  pack,
  sellerName,
  onClose,
  onSave,
  onExpired,
}: {
  data: LiveCreatorPacksOverview;
  pack: LiveCreatorPack | null;
  sellerName: string;
  onClose: () => void;
  onSave: (form: PackForm, componentsChanged: boolean) => Promise<void>;
  onExpired: () => void;
}) {
  const id = useId();
  const initial = useMemo(() => (pack ? formOf(pack) : emptyForm()), [pack]);
  const [form, setForm] = useState<PackForm>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  // Precio live de cada producto: el de su catálogo; los que ya tenía el pack y salieron del catálogo, el guardado.
  const prices = useMemo(() => {
    const map = new Map(data.catalog.map((item) => [item.variantId, item.livePrice]));
    for (const c of pack?.components ?? []) if (!map.has(c.variantId)) map.set(c.variantId, c.livePrice);
    return map;
  }, [data.catalog, pack]);
  const labels = useMemo(() => {
    const map = new Map(
      data.catalog.map((item) => [
        item.variantId,
        `${item.name}${item.variantLabel ? ` · ${item.variantLabel}` : ""} · ${liveMoney(item.livePrice)}`,
      ]),
    );
    for (const c of pack?.components ?? [])
      if (!map.has(c.variantId)) map.set(c.variantId, `${c.name}${c.variantLabel ? ` · ${c.variantLabel}` : ""} · ${liveMoney(c.livePrice)}`);
    return map;
  }, [data.catalog, pack]);
  const chosen = form.rows.filter((row) => row.variantId);
  const totals = packTotals(
    chosen.map((row) => ({ livePrice: prices.get(row.variantId) ?? 0, quantity: Number(row.quantity) || 0 })),
    data.maxDiscountPct,
  );
  const problem = packFormError(form, prices, data.mode, data.maxDiscountPct);
  const componentsChanged = JSON.stringify(form.rows) !== JSON.stringify(initial.rows);
  const set = (patch: Partial<PackForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError("");
  };
  const setRow = (index: number, patch: Partial<PackForm["rows"][number]>) =>
    set({ rows: form.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const options = (index: number) => {
    const taken = new Set(form.rows.filter((_, i) => i !== index).map((row) => row.variantId));
    return [...labels].filter(([variantId]) => !taken.has(variantId));
  };

  async function submit() {
    setTouched(true);
    if (problem || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(form, componentsChanged);
    } catch (e) {
      if (portalStatus(e) === 401) onExpired();
      else setError(liveError(e));
      setBusy(false);
    }
  }

  const first = sellerName.trim().split(/\s+/)[0] || sellerName;
  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{pack ? "Editar pack" : "Nuevo pack"}</DialogTitle>
          <DialogDescription>Pack de {first} · solo sale en su link y su live</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">
              Nombre del pack
            </label>
            <input
              id={`${id}-name`}
              className={field}
              value={form.name}
              maxLength={120}
              disabled={busy}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Ej. Pack verano"
            />
          </div>
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="text-sm font-medium">
              Productos del bundle (mínimo {MIN_PACK_ITEMS}, máximo {MAX_PACK_ITEMS})
            </legend>
            {form.rows.map((row, index) => (
              <div key={index} className="flex items-center gap-2">
                <select
                  aria-label={`Producto ${index + 1}`}
                  className={`${inlineField} min-w-0 flex-1`}
                  value={row.variantId}
                  onChange={(e) => setRow(index, { variantId: e.target.value })}
                >
                  <option value="">Elige un producto…</option>
                  {options(index).map(([variantId, label]) => (
                    <option key={variantId} value={variantId}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Cantidad ${index + 1}`}
                  className={`${inlineField} w-20 shrink-0`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={row.quantity}
                  onChange={(e) => setRow(index, { quantity: e.target.value })}
                />
                {form.rows.length > MIN_PACK_ITEMS ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Quitar producto ${index + 1}`}
                    onClick={() => set({ rows: form.rows.filter((_, i) => i !== index) })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            ))}
            {form.rows.length < MAX_PACK_ITEMS && form.rows.length < labels.size ? (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => set({ rows: [...form.rows, { variantId: "", quantity: "1" }] })}
                >
                  <Plus className="h-4 w-4" /> Agregar producto
                </Button>
              </div>
            ) : null}
          </fieldset>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-price`} className="text-sm font-medium">
              Precio bundle total (S/)
            </label>
            <input
              id={`${id}-price`}
              className={field}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={form.price}
              disabled={busy}
              onChange={(e) => set({ price: e.target.value })}
            />
            <small className="text-muted-foreground">
              Sueltos suman {liveMoney(totals.liveTotal)}
              {data.mode === "limites" ? ` · mínimo permitido ${liveMoney(totals.minPrice)}` : ""}
            </small>
          </div>
          {data.mode === "aprobacion" ? (
            <p className="text-sm text-muted-foreground">
              El pack no se vende hasta que el negocio lo apruebe{pack ? "; si lo editas, lo vuelve a revisar" : ""}.
            </p>
          ) : null}
          {touched && problem ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {problem}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {data.mode === "aprobacion" && !pack ? "Enviar para aprobación" : "Guardar pack"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
