"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Clock, FileText, Images, Loader2, Megaphone, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useScript, useSaveScriptOverride, useSheetActions } from "@/hooks/useCrmContent";
import { useAudienceCount, useBroadcasts } from "@/hooks/useCrmEngagement";
import {
  useCopyProductObjections,
  useProductManual,
  useProductObjections,
  useProductSequence,
  useProductTriggers,
  useSaveProductManual,
  useSaveProductObjections,
  useSaveProductSequence,
  useSaveProductTriggers,
} from "@/hooks/useCrmSaleProduct";
import type { Sheet } from "@/types/crmContent";
import type { AdLink, ProductManual, ProductObjectionInput } from "@/types/crmSaleProduct";
import type { StoreProduct } from "@/types/crmStoreProducts";
import { PRODUCT_AUDIENCES } from "./engagement";
import type { AudienceType } from "@/types/crm";
import { GUION_HREF } from "./ProductMaterialDialog";
import { HAND_PRICE_WARNING, hasHandPrice, VARIABLES_HELP } from "./ContentLib";
import { NATIVE_SELECT_CLASS } from "./format";
import { materialCount, materialSummary } from "./productMaterial";

/** Pestañas de «Editar» (cap. 36): las de antes, agrupadas como en el mockup, más las nuevas. */
export type FichaTab =
  | "venta"
  | "packs"
  | "upsell"
  | "fotos"
  | "ads"
  | "guion"
  | "obj"
  | "man"
  | "ficha"
  | "material"
  | "rv"
  | "dif"
  | "disp";

export const FICHA_GROUPS: Array<[string, Array<[FichaTab, string]>]> = [
  ["Vender", [["venta", "Venta y precio"], ["packs", "Packs"], ["upsell", "Upsell"], ["fotos", "Fotos del chat"], ["ads", "Anuncios"]]],
  ["Qué decir", [["guion", "Guion"], ["obj", "Objeciones"], ["man", "Manual y guías"], ["ficha", "Ficha"]]],
  ["Qué enviar", [["material", "Material de venta"]]],
  ["Automático", [["rv", "Seguimiento"], ["dif", "Difusiones"]]],
];

export const FICHA_TABS: FichaTab[] = [...FICHA_GROUPS.flatMap(([, t]) => t.map(([k]) => k)), "disp"];

/** Chip de «Le falta» → pestaña que lo completa. */
export const MISSING_TAB: Record<string, FichaTab> = {
  guion: "guion",
  objeciones: "obj",
  manual: "man",
  material: "material",
  ficha: "ficha",
  seguimiento: "rv",
  venta: "venta",
};

export function FichaTabBar({ tab, onTab }: { tab: FichaTab; onTab: (t: FichaTab) => void }) {
  return (
    // Revisión F5: las pestañas bajan de línea (antes se cortaban 7 de 13 sin pista de que había más).
    <div className="flex flex-wrap gap-x-3 gap-y-2 pb-1" role="tablist" aria-label="Pestañas del producto" data-testid="ficha-tabs">
      {FICHA_GROUPS.map(([group, tabs]) => (
        <div key={group} className="min-w-0 max-w-full">
          <p className="mb-1 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{group}</p>
          <div className="flex flex-wrap gap-1">
            {tabs.map(([k, label]) => (
              <TabButton key={k} on={tab === k} onClick={() => onTab(k)} label={label} />
            ))}
          </div>
        </div>
      ))}
      <div className="self-end">
        <TabButton on={tab === "disp"} onClick={() => onTab("disp")} label="Cómo se reconoce" />
      </div>
    </div>
  );
}

function TabButton({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        "whitespace-nowrap rounded-md border px-2.5 py-1 text-xs",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

function Intro({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function GroupTitle({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-primary">{children}</p>;
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}

function Loading() {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
    </p>
  );
}

// ───────────────────────── Vender ─────────────────────────

export function PacksInfo({ storeName, onOpenPacks }: { storeName: string; onOpenPacks: () => void }) {
  return (
    <div className="space-y-2" data-testid="ficha-packs">
      <Intro>Los packs y combos se crean en Packs de {storeName}; aquí eliges cuál ofrecer en el chat.</Intro>
      <Button type="button" variant="outline" size="sm" onClick={onOpenPacks}>
        Abrir Packs de {storeName}
      </Button>
    </div>
  );
}

export function FotosInfo({ product, sheet }: { product: StoreProduct; sheet: Sheet | null }) {
  const photos = (sheet?.catalogPhotos ?? []).slice(0, 6);
  const list = photos.length ? photos.map((p) => p.url) : product.imageUrl ? [product.imageUrl] : [];
  return (
    <div className="space-y-2" data-testid="ficha-fotos">
      <Intro>Hasta 6 fotos que se envían en el chat. Son las del producto (Productos › Contenido); no se suben fotos aparte.</Intro>
      {list.length === 0 ? (
        <Hint>Este producto aún no tiene fotos en Productos › Contenido.</Hint>
      ) : (
        <div className="flex flex-wrap gap-2">
          {list.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={url} src={url} alt={product.name ?? "Producto"} className="h-20 w-20 rounded-lg border-2 border-primary object-cover" loading="lazy" />
          ))}
        </div>
      )}
    </div>
  );
}

export function AnunciosInfo({ ads }: { ads: AdLink[] }) {
  return (
    <div className="space-y-2" data-testid="ficha-ads">
      {ads.length === 0 ? (
        <Intro>Ningún anuncio tiene este producto asignado. Se asigna en Publicidad › Anuncios.</Intro>
      ) : (
        <>
          {ads.map((a) => (
            <div key={a.adId} className="flex items-center gap-2 rounded-md border p-2 text-sm">
              <Megaphone className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">{a.headline || `Anuncio ${a.adId}`}</p>
                <Hint>Asignado en Publicidad › Anuncios</Hint>
              </div>
              <Badge variant="outline" className="border-emerald-300 text-emerald-700">Ligado</Badge>
            </div>
          ))}
          <Hint>El chat que llega de estos anuncios abre con este producto, su precio de pauta y Pau responde con eso.</Hint>
        </>
      )}
    </div>
  );
}

// ───────────────────────── Qué decir ─────────────────────────

export function GuionTab({ product, sheet, storeId, storeName }: { product: StoreProduct; sheet: Sheet | null; storeId: string; storeName: string }) {
  const script = useScript(true, storeId);
  const save = useSaveScriptOverride();
  const steps = script.data?.steps ?? [];
  const key = sheet ? `prod:${sheet.id}` : "";
  const own = useMemo(() => (key ? script.data?.overrides?.[key] ?? {} : {}), [key, script.data]);
  const catKey = sheet?.category ? `cat:${sheet.storeId ?? storeId}:${sheet.category}` : "";
  const cat = catKey ? script.data?.overrides?.[catKey] ?? {} : {};
  const [draft, setDraft] = useState<Record<string, { message: string; question: string }>>({});
  useEffect(() => setDraft(Object.fromEntries(Object.entries(own).map(([i, v]) => [i, { message: v.message ?? "", question: v.question ?? "" }]))), [own]);
  const name = product.name ?? "este producto";
  const footer = (
    <div className="space-y-2">
      <Hint>Hereda el guion «Venta en 1 minuto» de {storeName}. Cambia solo el paso que este producto necesite.</Hint>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={GUION_HREF}>
            <FileText /> Abrir Guion y material de este producto
          </Link>
        </Button>
        <Hint>Lo que cambies aquí lo usan la vendedora (sugerencia del chat), la Ficha de venta y Pau.</Hint>
      </div>
    </div>
  );
  if (script.isLoading) return <Loading />;
  if (!sheet)
    return (
      <div className="space-y-2" data-testid="ficha-guion">
        <Intro>Para cambiar un paso solo para {name}, primero completa su Ficha (pestaña «Ficha»). Mientras tanto hereda el guion de la tienda.</Intro>
        {footer}
      </div>
    );
  const submit = () =>
    save.mutate(
      {
        key,
        steps: steps.map((_, i) => ({ index: i, message: draft[String(i)]?.message.trim() ?? "", question: draft[String(i)]?.question.trim() ?? "" })),
      },
      { onSuccess: () => toast.success("Guion del producto guardado") },
    );
  return (
    <div className="space-y-3" data-testid="ficha-guion">
      <Intro>
        El guion «Venta en 1 minuto» de <b>{storeName}</b>
        {script.data?.version ? ` (versión ${script.data.version})` : ""}. Este producto lo hereda; cambia solo el paso que necesite. Deja vacío para heredar.
      </Intro>
      {steps.map((s, i) => {
        const mine = draft[String(i)] ?? { message: "", question: "" };
        const fromCat = cat[String(i)];
        const inherited = fromCat?.message ? fromCat : { message: s.message, question: s.question };
        const has = !!(mine.message || mine.question);
        const set = (patch: Partial<typeof mine>) => setDraft({ ...draft, [String(i)]: { ...mine, ...patch } });
        return (
          <div key={i} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2" data-testid="ficha-guion-step">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">{i + 1}</span>
                <b className="text-sm">{s.name}</b>
                {has ? (
                  <Badge className="bg-primary/10 text-primary hover:bg-primary/10">Propio</Badge>
                ) : (
                  <Badge variant="outline">Hereda de {fromCat?.message ? `Categoría ${sheet.category}` : "Tienda"}</Badge>
                )}
              </div>
              <Textarea rows={3} value={mine.message} placeholder={inherited.message} aria-label={`Mensaje del paso ${i + 1}`} onChange={(e) => set({ message: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Hint>Pregunta para avanzar</Hint>
              <Textarea rows={3} value={mine.question} placeholder={inherited.question || "Sin pregunta"} aria-label={`Pregunta del paso ${i + 1}`} onChange={(e) => set({ question: e.target.value })} />
            </div>
          </div>
        );
      })}
      {footer}
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={save.isPending || steps.length === 0}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Guardar guion del producto
        </Button>
      </div>
    </div>
  );
}

interface ObjRow extends ProductObjectionInput {
  key: string;
  stats?: string;
}

export function ObjecionesTab({
  product,
  storeId,
  storeName,
  sheet,
  others,
}: {
  product: StoreProduct;
  storeId: string;
  storeName: string;
  sheet: Sheet | null;
  others: StoreProduct[];
}) {
  const q = useProductObjections(product.productId);
  const save = useSaveProductObjections(product.productId);
  const copy = useCopyProductObjections(product.productId, storeId);
  const [rows, setRows] = useState<ObjRow[]>([]);
  const [from, setFrom] = useState("");
  useEffect(() => {
    if (q.data) setRows(q.data.own.map((o) => ({ key: o.id, id: o.id, title: o.title, answer: o.answer, topic: o.topic, assetId: o.assetId, stats: o.stats })));
  }, [q.data]);
  const media = (sheet?.materials ?? []).filter((m) => !m.payment);
  const sources = others.filter((o) => o.productId !== product.productId);
  const empty = rows.find((r) => !r.title.trim() || !r.answer.trim());
  const set = (i: number, patch: Partial<ObjRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const submit = () => {
    if (empty) return toast.error("No se puede guardar una objeción sin respuesta.");
    if (rows.some((r) => hasHandPrice(r.answer))) toast.warning(HAND_PRICE_WARNING);
    save.mutate(
      rows.map(({ id, title, answer, topic, assetId }) => ({ id, title: title.trim(), answer: answer.trim(), topic: topic ?? null, assetId: assetId ?? null })),
      { onSuccess: () => toast.success("Objeciones guardadas"), onError: (e) => toast.error(crmError(e).message) },
    );
  };
  const doCopy = () =>
    copy.mutate(from, {
      onSuccess: (r) => {
        toast.success(r.copied === 1 ? "1 objeción copiada" : `${r.copied} objeciones copiadas`);
        setFrom("");
      },
      onError: (e) => toast.error(crmError(e).message),
    });
  if (q.isLoading) return <Loading />;
  return (
    <div className="space-y-3" data-testid="ficha-obj">
      <Intro>Las preguntas y dudas de este producto, con su respuesta oficial. La vendedora las ve en el chat (botón ⚠) y Pau responde con ellas.</Intro>
      {rows.length === 0 && <Hint>Este producto aún no tiene objeciones.</Hint>}
      {rows.map((r, i) => (
        <div key={r.key} className="space-y-1.5 rounded-md border p-2" data-testid="ficha-obj-row">
          <div className="flex items-center gap-2">
            <Input value={r.title} aria-label="Objeción" className="font-semibold" onChange={(e) => set(i, { title: e.target.value })} />
            <span className="whitespace-nowrap text-xs text-muted-foreground">{r.stats ?? "0 veces · cierra 0 %"}</span>
            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Quitar" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <Textarea rows={3} value={r.answer} aria-label="Respuesta" onChange={(e) => set(i, { answer: e.target.value })} />
          {!r.answer.trim() && <p className="text-xs text-destructive">Escribe la respuesta oficial.</p>}
          {hasHandPrice(r.answer) && <p className="text-xs text-amber-700">{HAND_PRICE_WARNING}</p>}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Enviar con</span>
            <select
              className={`${NATIVE_SELECT_CLASS} max-w-[16rem]`}
              aria-label="Enviar con"
              value={r.assetId ?? ""}
              onChange={(e) => set(i, { assetId: e.target.value || null })}
            >
              <option value="">Solo texto</option>
              {media.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title || m.kind}
                </option>
              ))}
            </select>
          </div>
        </div>
      ))}
      <Hint>{VARIABLES_HELP}</Hint>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => setRows([...rows, { key: `new-${Date.now()}`, title: "", answer: "" }])}>
          <Plus /> Agregar objeción
        </Button>
        {sources.length > 0 && (
          <>
            <select className={`${NATIVE_SELECT_CLASS} max-w-[16rem]`} aria-label="Copiar objeciones de otro producto" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Copiar objeciones de otro producto…</option>
              {sources.map((o) => (
                <option key={o.productId} value={o.productId}>
                  {storeName} · {o.name ?? "Producto"}
                </option>
              ))}
            </select>
            <Button type="button" size="sm" variant="outline" disabled={!from || copy.isPending} onClick={doCopy}>
              Copiar
            </Button>
          </>
        )}
      </div>
      <GroupTitle>Generales de {storeName} · valen para todos los productos</GroupTitle>
      {(q.data?.general ?? []).map((o) => (
        <div key={o.id} className="rounded-md border bg-muted/30 p-2 text-sm">
          <b>{o.title}</b>
          <p className="text-xs text-muted-foreground">{o.answer}</p>
        </div>
      ))}
      <Hint>
        Las generales (envío, pago, adelanto, «lo voy a pensar») se editan en{" "}
        <Link className="text-primary underline" href={GUION_HREF}>
          Guion y material
        </Link>
        .
      </Hint>
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={save.isPending || !!empty}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Guardar objeciones
        </Button>
      </div>
    </div>
  );
}

export const MANUAL_FIELDS: Array<{ k: keyof ProductManual & ("howToUse" | "composition" | "care" | "sizeGuide" | "warnings"); label: string; hint: string; optional?: boolean; sizes?: boolean }> = [
  { k: "howToUse", label: "Modo de uso", hint: "Cómo se usa o cuándo se usa. Pau lo envía en el seguimiento «D0 · modo de uso»." },
  { k: "composition", label: "Composición o ingredientes", hint: "Material, tela o ingredientes. Responde «¿qué contiene?»." },
  { k: "care", label: "Cuidados", hint: "Cómo se lava o se guarda." },
  { k: "sizeGuide", label: "Guía de tallas o medidas", hint: "Solo ropa y calzado.", sizes: true },
  { k: "warnings", label: "Advertencias", hint: "Contraindicaciones, alergias, edad mínima, etc.", optional: true },
];

export function ManualTab({ product }: { product: StoreProduct }) {
  const q = useProductManual(product.productId);
  const save = useSaveProductManual(product.productId);
  const [form, setForm] = useState<Record<string, string>>({});
  const [hasSizes, setHasSizes] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    setForm({ howToUse: q.data.howToUse, composition: q.data.composition, care: q.data.care, sizeGuide: q.data.sizeGuide, warnings: q.data.warnings });
    setHasSizes(q.data.hasSizes);
  }, [q.data]);
  if (q.isLoading) return <Loading />;
  const submit = () =>
    save.mutate(
      { ...form, hasSizes },
      { onSuccess: (m) => toast.success(m.complete ? "Manual completo" : "Manual guardado"), onError: (e) => toast.error(crmError(e).message) },
    );
  return (
    <div className="space-y-3" data-testid="ficha-man">
      <Intro>El manual y las guías del producto: cómo se usa, qué contiene, cuidados y tallas. Responde las dudas del cliente sin que la vendedora busque en otro lado.</Intro>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={hasSizes} onCheckedChange={setHasSizes} aria-label="Lleva guía de tallas" /> Es ropa o calzado (lleva guía de tallas)
      </label>
      {MANUAL_FIELDS.filter((f) => !f.sizes || hasSizes).map((f) => {
        const filled = !!(form[f.k] ?? "").trim();
        return (
          <div key={f.k} className="space-y-1">
            <Label htmlFor={`man-${f.k}`} className="flex items-center gap-2">
              {f.label}
              {filled ? (
                <Badge variant="outline" className="border-emerald-300 text-emerald-700">✓</Badge>
              ) : f.optional ? (
                <Badge variant="outline">Opcional</Badge>
              ) : (
                <Badge variant="outline" className="border-amber-300 text-amber-700">Falta</Badge>
              )}
            </Label>
            <Textarea id={`man-${f.k}`} rows={2} value={form[f.k] ?? ""} onChange={(e) => setForm({ ...form, [f.k]: e.target.value })} />
            <Hint>{f.hint}</Hint>
          </div>
        );
      })}
      <Hint>Se ve en el chat (respuestas rápidas del producto), en la Ficha de venta y lo usa Pau.</Hint>
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Guardar manual
        </Button>
      </div>
    </div>
  );
}

const SHEET_FIELDS: Array<[keyof Pick<Sheet, "forWhom" | "highlights" | "alternatives" | "complements">, string]> = [
  ["forWhom", "Para quién es"],
  ["highlights", "En qué destaca"],
  ["alternatives", "Si no hay stock, qué ofrecer"],
  ["complements", "Ofrece además"],
];

export function FichaSheetTab({ product, sheet }: { product: StoreProduct; sheet: Sheet | null }) {
  const { create, update } = useSheetActions();
  const [form, setForm] = useState<Record<string, string>>({});
  useEffect(() => {
    setForm(sheet ? { forWhom: sheet.forWhom, highlights: sheet.highlights, alternatives: sheet.alternatives, complements: sheet.complements } : {});
  }, [sheet]);
  const busy = create.isPending || update.isPending;
  const submit = () => {
    if (sheet) update.mutate({ id: sheet.id, input: form }, { onSuccess: () => toast.success("Ficha guardada") });
    else create.mutate({ name: product.name ?? "Producto", coreProductId: product.productId, ...form }, { onSuccess: () => toast.success("Ficha creada") });
  };
  return (
    <div className="space-y-3" data-testid="ficha-ficha">
      {SHEET_FIELDS.map(([k, label]) => (
        <div key={k} className="space-y-1">
          <Label htmlFor={`sheet-${k}`}>{label}</Label>
          <Textarea id={`sheet-${k}`} rows={2} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
        </div>
      ))}
      <Hint>La ven la vendedora (Ficha de venta) y Pau.</Hint>
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          {sheet ? "Guardar ficha" : "Crear ficha"}
        </Button>
      </div>
    </div>
  );
}

// ───────────────────────── Qué enviar ─────────────────────────

export function MaterialInfo({ sheet, onOpen }: { sheet: Sheet | null; onOpen: () => void }) {
  const items = sheet ? sheet.materials.filter((m) => !m.payment) : [];
  return (
    <div className="space-y-2" data-testid="ficha-material">
      <Intro>Fotos, videos, audios, tablas de medidas y testimonios que la vendedora y Pau envían en el chat.</Intro>
      <p className="text-sm">
        <b>{materialCount(sheet)}</b> {materialCount(sheet) === 1 ? "archivo" : "archivos"}
        {items.length > 0 && <span className="text-muted-foreground"> · {materialSummary(items)}</span>}
      </p>
      {materialCount(sheet) < 3 && <Hint>Con 3 o más archivos el producto queda completo en «Le falta».</Hint>}
      <Button type="button" variant="outline" size="sm" onClick={onOpen}>
        <Images /> Abrir material de venta
      </Button>
    </div>
  );
}

// ───────────────────────── Automático ─────────────────────────

export function SeguimientoTab({ product, storeId, onOpenRompeVisto }: { product: StoreProduct; storeId: string; onOpenRompeVisto: () => void }) {
  const q = useProductSequence(product.productId, storeId);
  const save = useSaveProductSequence(product.productId, storeId);
  const [msgs, setMsgs] = useState<Record<string, string>>({});
  const [postsale, setPostsale] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    setMsgs(Object.fromEntries(q.data.rules.map((r) => [r.ruleId, r.override ?? ""])));
    setPostsale(q.data.postsaleHowToUse);
  }, [q.data]);
  const name = product.name ?? "este producto";
  const submit = () =>
    save.mutate(
      { overrides: Object.entries(msgs).map(([ruleId, message]) => ({ ruleId, message: message.trim() })), postsaleHowToUse: postsale },
      { onSuccess: () => toast.success("Seguimiento del producto guardado"), onError: (e) => toast.error(crmError(e).message) },
    );
  return (
    <div className="space-y-3" data-testid="ficha-rv">
      <Intro>
        El seguimiento de este producto tiene dos partes: <b>1. Rompe visto</b> (descuentos cuando deja el precio en visto) y <b>2. Secuencia</b> (recordatorios por etapa del embudo).
      </Intro>
      <GroupTitle>1 · Rompe visto</GroupTitle>
      <Button type="button" variant="outline" size="sm" onClick={onOpenRompeVisto}>
        <Clock /> Configurar rompe visto de {name}
      </Button>
      <GroupTitle>2 · Secuencia de seguimiento</GroupTitle>
      <Hint>
        Usa las reglas de la tienda (Seguimientos › Reglas). Si este producto necesita otro mensaje, escríbelo aquí; vacío = usa el de la tienda con <b>{"{producto}"}</b> = {name}.
      </Hint>
      {q.isLoading ? (
        <Loading />
      ) : (q.data?.rules ?? []).length === 0 ? (
        <Hint>La tienda aún no tiene reglas de seguimiento al cliente.</Hint>
      ) : (
        q.data!.rules.map((r) => (
          <div key={r.ruleId} className="space-y-1 rounded-md border p-2" data-testid="ficha-seq-rule">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b className="min-w-0 flex-1 break-words">{r.name}</b>
              <span className="text-xs text-muted-foreground">
                {r.stageName ?? "Cualquier etapa"} · después de {r.waitMinutes >= 60 ? `${Math.round(r.waitMinutes / 60)} h` : `${r.waitMinutes} min`}
              </span>
              {r.active ? <Badge variant="outline" className="border-emerald-300 text-emerald-700">Activa</Badge> : <Badge variant="outline">Apagada</Badge>}
            </div>
            <Textarea rows={2} value={msgs[r.ruleId] ?? ""} placeholder={r.message} aria-label={`Mensaje propio para ${r.name}`} onChange={(e) => setMsgs({ ...msgs, [r.ruleId]: e.target.value })} />
          </div>
        ))
      )}
      <GroupTitle>Postventa</GroupTitle>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={postsale} onCheckedChange={setPostsale} aria-label="Enviar modo de uso al entregar" /> D0 · modo de uso al entregar
        {q.data && (
          <Badge variant="outline" className={q.data.postsaleStatus === "Listo" ? "border-emerald-300 text-emerald-700" : "border-amber-300 text-amber-700"}>
            {q.data.postsaleStatus}
          </Badge>
        )}
      </label>
      <Hint>Apagado por defecto. Prendido, al pasar el pedido a Entregado se envía al cliente el «Modo de uso» del Manual (un mensaje real, una sola vez por pedido).</Hint>
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={save.isPending || q.isLoading}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Guardar seguimiento
        </Button>
      </div>
    </div>
  );
}


const BC_STATUS: Record<string, string> = {
  draft: "Borrador",
  scheduled: "Programada",
  sending: "Enviando",
  paused: "Pausada",
  sent: "Enviada",
  cancelled: "Cancelada",
};

function AudienceSize({ type, productId }: { type: AudienceType; productId: string }) {
  const q = useAudienceCount({ type, productId });
  return <b className="tabular-nums">{q.data ?? (q.isLoading ? "…" : "—")}</b>;
}

export function DifusionesTab({ product }: { product: StoreProduct }) {
  const list = useBroadcasts();
  const mine = (list.data ?? []).filter((b) => b.productId === product.productId || b.audience.productId === product.productId);
  const name = product.name ?? "este producto";
  const href = `/comercial/ventas-chat/difusiones?nueva=1&producto=${encodeURIComponent(product.productId)}&tienda=${encodeURIComponent(product.storeId)}`;
  return (
    <div className="space-y-3" data-testid="ficha-dif">
      <Intro>Mensajes masivos de este producto: lanzamiento, recompra o a quienes preguntaron y no compraron.</Intro>
      {list.isLoading ? (
        <Loading />
      ) : mine.length === 0 ? (
        <Hint>Aún no hay difusiones de este producto.</Hint>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Difusión</th>
                <th className="p-2 font-medium">Público</th>
                <th className="p-2 font-medium">Estado</th>
                <th className="p-2 text-right font-medium">Ventas</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((b) => (
                <tr key={b.id} className="border-t">
                  <td className="p-2 font-medium">{b.name}</td>
                  <td className="p-2 text-xs">{b.total} contactos</td>
                  <td className="p-2 text-xs">{BC_STATUS[b.status] ?? b.status}</td>
                  <td className="p-2 text-right tabular-nums">{b.sales ? `${b.sales} · S/ ${(b.salesAmount ?? 0).toFixed(2)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <GroupTitle>Públicos de este producto</GroupTitle>
      {PRODUCT_AUDIENCES.map((a) => (
        <div key={a.type} className="flex items-center gap-2 rounded-md border p-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">{a.label(name)}</p>
            <Hint>{a.detail}</Hint>
          </div>
          <AudienceSize type={a.type} productId={product.productId} />
        </div>
      ))}
      <Button asChild size="sm">
        <Link href={href}>
          <Plus /> Nueva difusión de este producto
        </Link>
      </Button>
    </div>
  );
}

// ───────────────────────── Cómo se reconoce ─────────────────────────

export function ReconoceTab({ product, storeId, ads }: { product: StoreProduct; storeId: string; ads: AdLink[] }) {
  const q = useProductTriggers(product.productId, storeId);
  const save = useSaveProductTriggers(product.productId, storeId);
  const [text, setText] = useState("");
  useEffect(() => {
    if (q.data) setText(q.data.keywords.join(", "));
  }, [q.data]);
  const submit = () => {
    const keywords = text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    save.mutate(keywords, {
      onSuccess: () => toast.success(`Palabras guardadas para ${product.name ?? "el producto"}`),
      onError: (e) => toast.error(crmError(e).message),
    });
  };
  return (
    <div className="space-y-3" data-testid="ficha-disp">
      <Intro>Así el CRM sabe de qué producto habla el cliente, aunque la vendedora atienda varios. Con eso salen el guion, las objeciones, el material y el precio correctos.</Intro>
      <GroupTitle>1 · Anuncios (lo más seguro)</GroupTitle>
      {ads.length === 0 ? (
        <Hint>Ningún anuncio ligado. Se liga en Publicidad › Anuncios (anuncio → producto).</Hint>
      ) : (
        ads.map((a) => (
          <div key={a.adId} className="flex items-center gap-2 rounded-md border p-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{a.headline || `Anuncio ${a.adId}`}</p>
              <Hint>Publicidad › Anuncios · el chat abre con este producto</Hint>
            </div>
            <Badge variant="outline" className="border-emerald-300 text-emerald-700">Ligado</Badge>
          </div>
        ))
      )}
      <GroupTitle>2 · Palabras del primer mensaje</GroupTitle>
      <div className="space-y-1">
        <Label htmlFor="disp-words">Si el cliente escribe alguna de estas palabras, es este producto</Label>
        <Input id="disp-words" value={text} disabled={q.isLoading} placeholder="ej.: aclari, crema despigmentante, manchas" onChange={(e) => setText(e.target.value)} />
        <Hint>Separa con comas. También sirve el texto del botón del anuncio («Quiero la ACLARI»).</Hint>
      </div>
      <GroupTitle>3 · Si no se reconoce</GroupTitle>
      <Hint>
        El chat muestra «Producto: sin detectar» en amarillo y Pau pregunta «¿Por cuál producto me escribes?». La vendedora puede cambiarlo arriba del chat; si el cliente pregunta por dos productos, se ven los dos.
      </Hint>
      <div className="flex justify-end">
        <Button type="button" onClick={submit} disabled={save.isPending || q.isLoading}>
          {save.isPending && <Loader2 className="animate-spin" />}
          Guardar
        </Button>
      </div>
    </div>
  );
}

