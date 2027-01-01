"use client";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Lock, Package, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crmError } from "@/services/crmService";
import { useAddStoreProducts, useStoreCatalog, useUpdateStoreProduct } from "@/hooks/useCrmStoreProducts";
import { UPSELLS_MAX, type StoreProduct } from "@/types/crmStoreProducts";
import { formatMoney, NATIVE_SELECT_CLASS } from "./format";
import { draftOf, groupCatalog, NO_WAREHOUSE_TEXT, patchFromDraft, type VentaDraft } from "./productosVenta";
import type { Sheet } from "@/types/crmContent";
import type { AdLink } from "@/types/crmSaleProduct";
import {
  AnunciosInfo,
  DifusionesTab,
  FichaSheetTab,
  FichaTabBar,
  FotosInfo,
  GuionTab,
  ManualTab,
  MaterialInfo,
  ObjecionesTab,
  PacksInfo,
  ReconoceTab,
  SeguimientoTab,
  type FichaTab,
} from "./ProductFichaTabs";
import { sheetForProduct } from "./productMaterial";
import { fichaTabLocked, READ_ONLY_NOTICE, useSaleAccess } from "./salePermissions";

export function ProductThumb({ url, name }: { url: string | null; name: string }) {
  if (!url)
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted text-primary">
        <Package className="h-4 w-4" aria-hidden />
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={name} className="h-9 w-9 shrink-0 rounded-md border object-cover" loading="lazy" />;
}

interface AddProps {
  open: boolean;
  storeId: string;
  storeName: string;
  /** Productos que ya están en la lista: se muestran marcados y no se vuelven a agregar. */
  existing: Set<string>;
  onClose: () => void;
  /** CRM v19 (36.3): al agregar, se abre «Editar» del primero con «Completa la ficha…». */
  onAdded?: (productIds: string[]) => void;
}

/** «Agregar productos»: busca en el catálogo de Powip y agrega varios a la vez. */
export function AddProductsDialog({ open, storeId, storeName, existing, onClose, onAdded }: AddProps) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    if (!open) {
      setSearch("");
      setPicked([]);
    }
  }, [open]);
  const catalog = useStoreCatalog(debounced, storeId, open);
  const products = useMemo(() => groupCatalog(catalog.data?.items ?? []), [catalog.data]);
  const add = useAddStoreProducts(storeId);
  const toggle = (id: string, on: boolean) =>
    setPicked((cur) => (on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id)));

  const save = () =>
    add.mutate(picked, {
      onSuccess: () => {
        toast.success(picked.length === 1 ? "Producto agregado" : `${picked.length} productos agregados`);
        onAdded?.(picked);
        onClose();
      },
      onError: (err) => toast.error(crmError(err).message),
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Agregar productos · {storeName}</DialogTitle>
          <DialogDescription>Elige los productos que tienes en pauta. El precio y el stock vienen de Powip.</DialogDescription>
        </DialogHeader>
        <Input
          icon={Search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nombre o SKU"
          aria-label="Buscar producto"
          autoFocus
        />
        <div className="max-h-[50vh] space-y-1 overflow-y-auto" data-testid="add-products-list">
          {catalog.isLoading && (
            <p className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando…
            </p>
          )}
          {catalog.isError && <p className="p-2 text-sm text-destructive">{crmError(catalog.error).message}</p>}
          {!catalog.isLoading && !catalog.isError && products.length === 0 && (
            <p className="p-2 text-sm text-muted-foreground">No hay productos con ese nombre.</p>
          )}
          {products.map((p) => {
            const already = existing.has(p.productId);
            const id = `add-${p.productId}`;
            return (
              <label
                key={p.productId}
                htmlFor={id}
                className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm"
              >
                <Checkbox
                  id={id}
                  checked={already || picked.includes(p.productId)}
                  disabled={already}
                  onCheckedChange={(v) => toggle(p.productId, v === true)}
                  aria-label={p.name}
                />
                <ProductThumb url={p.imageUrl} name={p.name} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{p.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.variants} {p.variants === 1 ? "variante" : "variantes"} · desde {formatMoney(p.from)}
                    {p.stock !== null && ` · ${p.stock} disponibles`}
                    {already && " · ya está en la lista"}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={picked.length === 0 || add.isPending} onClick={save}>
            {add.isPending && <Loader2 className="animate-spin" />}
            Agregar {picked.length > 0 ? picked.length : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EditProps {
  product: StoreProduct | null;
  /** Otros productos de la lista de la tienda (para upsell y reemplazo). */
  others: StoreProduct[];
  storeId: string;
  onClose: () => void;
  /** CRM v19 (cap. 36): pestaña con la que abre (chip de «Le falta»). */
  initialTab?: FichaTab;
  /** «Completa la ficha de [producto]…» al activar un producto nuevo (36.3). */
  notice?: string | null;
  storeName?: string;
  sheets?: Sheet[];
  ads?: AdLink[];
  onOpenMaterial?: () => void;
  onOpenRompeVisto?: () => void;
  onOpenPacks?: () => void;
}

/** Pestaña «Venta» del producto: precio de pauta, qué ofrecer además y qué ofrecer si no hay stock. */
export function EditProductDialog({
  product,
  others,
  storeId,
  onClose,
  initialTab = "venta",
  notice = null,
  storeName = "",
  sheets = [],
  ads = [],
  onOpenMaterial,
  onOpenRompeVisto,
  onOpenPacks,
}: EditProps) {
  const [draft, setDraft] = useState<VentaDraft | null>(null);
  const [pick, setPick] = useState("");
  const [tab, setTab] = useState<FichaTab>(initialTab);
  const update = useUpdateStoreProduct(storeId);
  const access = useSaleAccess(!!product);
  useEffect(() => {
    setDraft(product ? draftOf(product) : null);
    setTab(initialTab);
  }, [product, initialTab]);
  if (!product || !draft) return null;
  const set = (patch: Partial<VentaDraft>) => setDraft({ ...draft, ...patch });
  const options = others.filter((o) => o.productId !== product.productId && o.inCatalog);
  const upsellOptions = options.filter((o) => !draft.upsells.some((u) => u.productId === o.productId));
  const storePriceOf = (productId: string) => others.find((o) => o.productId === productId)?.storePrice ?? null;
  const setUpsell = (i: number, price: string) =>
    set({ upsells: draft.upsells.map((u, j) => (j === i ? { ...u, price } : u)) });
  const addUpsell = () => {
    const o = upsellOptions.find((x) => x.productId === pick);
    if (!o || draft.upsells.length >= UPSELLS_MAX) return;
    set({ upsells: [...draft.upsells, { productId: o.productId, name: o.name, price: "" }] });
    setPick("");
  };
  const sheet = sheetForProduct(sheets, product.productId, storeId);
  const result = patchFromDraft(draft);
  const error = typeof result === "string" ? result : null;
  const locked = fichaTabLocked(tab, access.perms, access.isAdmin);

  const save = () => {
    if (typeof result === "string") return;
    update.mutate(
      { id: product.id, patch: result },
      {
        onSuccess: () => {
          toast.success("Producto guardado");
          onClose();
        },
        onError: (err) => toast.error(crmError(err).message),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">{product.name ?? "Producto"}</DialogTitle>
          <DialogDescription>
            {product.noWarehouse
              ? NO_WAREHOUSE_TEXT
              : product.stock === null
                ? "Stock sin confirmar"
                : `${product.stock} disponibles`}{" "}
            · {product.variants}{" "}
            {product.variants === 1 ? "variante" : "variantes"}
          </DialogDescription>
        </DialogHeader>
        {notice && (
          <p role="status" className="rounded-md border border-primary/30 bg-primary/5 p-2 text-sm" data-testid="ficha-notice">
            {notice}
          </p>
        )}
        <FichaTabBar tab={tab} onTab={setTab} />
        {tab === "packs" && <PacksInfo storeName={storeName} onOpenPacks={() => onOpenPacks?.()} />}
        {tab === "fotos" && <FotosInfo product={product} sheet={sheet} />}
        {tab === "ads" && <AnunciosInfo ads={ads} />}
        {locked && (
          <p role="status" className="flex items-center gap-2 rounded-md border bg-muted/40 p-2 text-sm text-muted-foreground" data-testid="ficha-readonly">
            <Lock className="h-4 w-4 shrink-0" aria-hidden />
            {READ_ONLY_NOTICE}
          </p>
        )}
        {/* Revisión F4: sin permiso la pestaña se ve pero no deja llenar (antes daba 403 al guardar). */}
        <fieldset disabled={locked} className="contents" data-testid="ficha-fieldset">
          {tab === "guion" && <GuionTab product={product} sheet={sheet} storeId={storeId} storeName={storeName} />}
          {tab === "obj" && <ObjecionesTab product={product} storeId={storeId} storeName={storeName} sheet={sheet} others={others} />}
          {tab === "man" && <ManualTab product={product} />}
          {tab === "ficha" && <FichaSheetTab product={product} sheet={sheet} />}
          {tab === "rv" && <SeguimientoTab product={product} storeId={storeId} onOpenRompeVisto={() => onOpenRompeVisto?.()} />}
          {tab === "disp" && <ReconoceTab product={product} storeId={storeId} ads={ads} />}
        </fieldset>
        {tab === "material" && <MaterialInfo sheet={sheet} onOpen={() => onOpenMaterial?.()} />}
        {tab === "dif" && <DifusionesTab product={product} />}
        {tab === "venta" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sp-store-price">Precio de tienda</Label>
            <Input id="sp-store-price" value={product.storePrice === null ? "—" : product.storePrice.toFixed(2)} disabled />
            <p className="text-xs text-muted-foreground">Viene de Productos · se muestra tachado</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-pauta">Precio de pauta (S/)</Label>
            <Input
              id="sp-pauta"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={draft.pautaPrice}
              placeholder={product.storePrice === null ? "" : product.storePrice.toFixed(2)}
              onChange={(e) => set({ pautaPrice: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">El que ofrecen la vendedora y Pau. Vacío = precio de tienda.</p>
          </div>
        </div>
        )}
        {tab === "upsell" && (
        <section aria-label="Ofrece además (upsell)" className="space-y-2">
          <div>
            <p className="text-sm font-medium">Ofrece además (upsell)</p>
            <p className="text-xs text-muted-foreground">
              Lo que se ofrece después de que el cliente elige {product.name ?? "este producto"}. Puedes poner varios, cada uno con su precio llevándolo junto.
            </p>
          </div>
          {draft.upsells.length === 0 && <p className="text-xs text-muted-foreground">Sin upsell todavía.</p>}
          {draft.upsells.map((u, i) => {
            const normal = storePriceOf(u.productId);
            const label = u.name ?? "Producto";
            return (
              <div key={u.productId} className="space-y-1.5 rounded-md border p-2" data-testid="sp-upsell-row">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">
                      {normal === null ? "Precio normal sin confirmar" : `Precio normal ${formatMoney(normal)}`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    aria-label={`Quitar ${label}`}
                    onClick={() => set({ upsells: draft.upsells.filter((_, j) => j !== i) })}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor={`sp-upsell-price-${i}`} className="text-xs font-normal text-muted-foreground">
                    Precio llevándolo junto (S/)
                  </Label>
                  <Input
                    id={`sp-upsell-price-${i}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    className="h-8 w-28"
                    value={u.price}
                    placeholder={normal === null ? "" : normal.toFixed(2)}
                    aria-label={`Precio de ${label} llevándolo junto`}
                    onChange={(e) => setUpsell(i, e.target.value)}
                  />
                </div>
              </div>
            );
          })}
          {draft.upsells.length < UPSELLS_MAX ? (
            <div className="flex flex-wrap gap-2">
              <select
                id="sp-upsell"
                aria-label="Agregar producto para ofrecer"
                className={`${NATIVE_SELECT_CLASS} min-w-0 flex-1`}
                value={pick}
                onChange={(e) => setPick(e.target.value)}
              >
                <option value="">Agregar producto para ofrecer…</option>
                {upsellOptions.map((o) => (
                  <option key={o.productId} value={o.productId}>
                    {o.name ?? o.productId}
                    {o.storePrice === null ? "" : ` · ${formatMoney(o.storePrice)}`}
                  </option>
                ))}
              </select>
              <Button type="button" variant="outline" size="sm" disabled={!pick} onClick={addUpsell}>
                <Plus className="h-4 w-4" />
                Agregar
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Máximo {UPSELLS_MAX} productos para ofrecer además.</p>
          )}
        </section>
        )}
        {tab === "venta" && (
        <div className="space-y-1">
          <Label htmlFor="sp-fallback">Si no hay stock, ofrece</Label>
          <select
            id="sp-fallback"
            className={NATIVE_SELECT_CLASS}
            value={draft.fallbackProductId}
            onChange={(e) => set({ fallbackProductId: e.target.value })}
          >
            <option value="">— Ninguno —</option>
            {options.map((o) => (
              <option key={o.productId} value={o.productId}>
                {o.name ?? o.productId}
              </option>
            ))}
          </select>
          {options.length === 0 && (
            <p className="text-xs text-muted-foreground">Agrega más productos a la lista para elegir upsell o reemplazo.</p>
          )}
        </div>
        )}
        {error && (tab === "venta" || tab === "upsell") && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {tab === "venta" || tab === "upsell" ? "Cancelar" : "Cerrar"}
          </Button>
          {(tab === "venta" || tab === "upsell") && (
            <Button type="button" disabled={!!error || update.isPending} onClick={save}>
              {update.isPending && <Loader2 className="animate-spin" />}
              Guardar producto
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
