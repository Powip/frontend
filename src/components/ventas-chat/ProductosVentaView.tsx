"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Clock, Images, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useSaleAccess } from "./salePermissions";
import { useScript, useSheets } from "@/hooks/useCrmContent";
import type { Sheet } from "@/types/crmContent";
import {
  useRemoveStoreProduct,
  useStoreProducts,
  useUpdateStoreProduct,
} from "@/hooks/useCrmStoreProducts";
import type { StoreProduct } from "@/types/crmStoreProducts";
import ConfirmDialog from "./ConfirmDialog";
import { CRM_UNREACHABLE } from "./ConversationList";
import { formatMoney } from "./format";
import {
  AddProductsDialog,
  EditProductDialog,
  ProductThumb,
} from "./ProductosVentaDialogs";
import RompeVistoConfigDialog from "./RompeVistoConfigDialog";
import ProductMaterialDialog from "./ProductMaterialDialog";
import { materialCount, sheetForProduct } from "./productMaterial";
import CorePromosTab from "./CorePromosTab";
import PacksTab from "./PacksTab";
import {
  PRODUCTS_BANNER,
  PRODUCTS_EMPTY,
  NO_WAREHOUSE_TEXT,
  PRODUCTS_EMPTY_HINT,
  productKpis,
} from "./productosVenta";
import { storeColor } from "@/types/crmQueues";
import { useAdsByProduct, useCompleteness } from "@/hooks/useCrmSaleProduct";
import type { AdLink, CompletenessRow } from "@/types/crmSaleProduct";
import { FICHA_TABS, MISSING_TAB, type FichaTab } from "./ProductFichaTabs";

const MISSING_LABEL: Record<string, string> = {
  guion: "Guion",
  objeciones: "Objeciones",
  manual: "Manual",
  material: "Material",
  ficha: "Ficha",
  seguimiento: "Seguimiento",
  venta: "Venta",
};

/** «Le falta» (cap. 36.2): % y chips; cada chip abre «Editar» en su pestaña. */
function MissingCell({ row, onOpen }: { row: CompletenessRow | undefined; onOpen: (tab: FichaTab) => void }) {
  if (!row) return <span className="text-xs text-muted-foreground">—</span>;
  const tone =
    row.tone === "green" ? "text-emerald-700" : row.tone === "amber" ? "text-amber-600" : "text-red-600";
  return (
    <div className="min-w-[9rem] space-y-1" data-testid="missing-cell">
      <b className={cn("tabular-nums", tone)}>{row.percent} %</b>
      <div className="flex flex-wrap gap-1">
        {row.missing.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onOpen(MISSING_TAB[k] ?? "venta")}
            className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800 hover:bg-amber-100"
          >
            {k === "manual" ? "Falta manual" : MISSING_LABEL[k] ?? k}
          </button>
        ))}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "amber";
}) {
  return (
    <div className="min-w-0 rounded-md border bg-card p-2 sm:p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-xl font-semibold tabular-nums sm:text-2xl",
          tone === "amber" && "text-amber-600",
        )}
      >
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function PriceCell({ p }: { p: StoreProduct }) {
  const differs = p.pautaPrice !== null && p.pautaPrice !== p.storePrice;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      {differs && p.storePrice !== null && (
        <span
          className="whitespace-nowrap text-xs text-muted-foreground line-through"
          data-testid="store-price-struck"
        >
          {formatMoney(p.storePrice)}
        </span>
      )}
      <span className="whitespace-nowrap font-semibold text-red-600">
        {p.salePrice === null ? "—" : formatMoney(p.salePrice)}
      </span>
    </div>
  );
}

function linkedText(l: StoreProduct["upsell"]) {
  if (!l) return "—";
  return `${l.name ?? "Producto"}${l.price !== null ? ` a ${formatMoney(l.price)}` : ""}`;
}

interface RowProps {
  p: StoreProduct;
  canEdit: boolean;
  busy: boolean;
  onToggle: (on: boolean) => void;
  onEdit: () => void;
  onRemove: () => void;
  onRompeVisto: () => void;
  materials: number;
  onMaterial: () => void;
  ads: AdLink[];
  completeness: CompletenessRow | undefined;
  onTab: (tab: FichaTab) => void;
}

function ProductRow({
  p,
  canEdit,
  busy,
  onToggle,
  onEdit,
  onRemove,
  onRompeVisto,
  materials,
  onMaterial,
  ads,
  completeness,
  onTab,
}: RowProps) {
  const name = p.name ?? "Producto sin nombre";
  return (
    <tr
      className="border-b last:border-0 align-top"
      data-testid="store-product-row"
    >
      <td className="p-2">
        <div className="flex min-w-[12rem] items-center gap-2">
          <ProductThumb url={p.imageUrl} name={name} />
          <div className="min-w-0">
            <p className="break-words font-medium">{name}</p>
            <p className="text-xs text-muted-foreground">
              {p.variants} {p.variants === 1 ? "variante" : "variantes"}
              {!p.inCatalog && " · ya no está en el catálogo"}
            </p>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              onClick={onMaterial}
              data-testid="product-material-link"
            >
              <Images className="h-3 w-3" aria-hidden /> Material de venta ({materials})
            </button>
          </div>
        </div>
      </td>
      <td className="p-2">
        <PriceCell p={p} />
      </td>
      <td className="p-2 text-right">
        <span className="font-semibold tabular-nums">
          {p.stock === null ? "—" : p.stock}
        </span>
        {p.noWarehouse ? (
          <p className="text-xs text-muted-foreground" data-testid="no-warehouse">{NO_WAREHOUSE_TEXT}</p>
        ) : p.stock === 0 ? (
          <p className="text-xs text-red-600">agotado</p>
        ) : (
          p.lastUnits && <p className="text-xs text-amber-600">últimas</p>
        )}
      </td>
      <td className="p-2 text-xs">
        {(p.upsells ?? []).length === 0 ? (
          "—"
        ) : (
          <ul className="space-y-0.5">
            {p.upsells.map((u) => (
              <li key={u.productId}>{linkedText(u)}</li>
            ))}
          </ul>
        )}
      </td>
      <td className="p-2 text-xs">{linkedText(p.fallback)}</td>
      <td className="p-2 text-xs">
        {ads.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <button type="button" className="text-primary hover:underline" onClick={() => onTab("ads")} data-testid="ads-cell">
            {ads.length} {ads.length === 1 ? "anuncio" : "anuncios"}
          </button>
        )}
      </td>
      <td className="p-2">
        <MissingCell row={completeness} onOpen={onTab} />
      </td>
      <td className="p-2">
        <Switch
          checked={p.active}
          disabled={!canEdit || busy || !p.inCatalog}
          onCheckedChange={onToggle}
          aria-label={`${name} activo en el chat`}
        />
      </td>
      <td className="p-2">
        {canEdit && (
          <div className="flex justify-end gap-1">
            <Button type="button" size="sm" variant="outline" onClick={onEdit}>
              <Pencil /> Editar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRompeVisto}
              aria-label={`Rompe visto de ${name}`}
            >
              <Clock /> Rompe visto
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Quitar ${name}`}
              onClick={onRemove}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </td>
    </tr>
  );
}

/** «Productos en venta» (v16, capítulo 15): qué productos ofrecen la vendedora y Pau en cada tienda. */
export default function ProductosVentaView() {
  const { stores, isSupervisor, isAdmin } = useCrmMe();
  // Revisión F4: «Armar packs» de Permisos de venta por rol (la supervisora lo tiene por defecto, como hoy).
  const packAccess = useSaleAccess(isSupervisor);
  const [storeId, setStoreId] = useState<string | null>(null);
  useEffect(() => {
    if (storeId || !stores.length) return;
    // CRM v19 (38): «Editar en el producto» del chat llega con ?tienda=&editar=&tab=.
    const asked = new URLSearchParams(window.location.search).get("tienda");
    setStoreId(stores.find((s) => s.id === asked)?.id ?? stores[0].id);
  }, [stores, storeId]);
  const store = stores.find((s) => s.id === storeId) ?? null;
  const list = useStoreProducts(storeId);
  const update = useUpdateStoreProduct(storeId);
  const remove = useRemoveStoreProduct(storeId);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<StoreProduct | null>(null);
  const [editTab, setEditTab] = useState<FichaTab>("venta");
  const [notice, setNotice] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const completeness = useCompleteness(storeId);
  const ads = useAdsByProduct(storeId);
  const openEdit = (p: StoreProduct, tab: FichaTab = "venta", msg: string | null = null) => {
    setEditTab(tab);
    setNotice(msg);
    setEditing(p);
  };
  const [removing, setRemoving] = useState<StoreProduct | null>(null);
  const sheets = useSheets("").data ?? [];
  const [material, setMaterial] = useState<{ name: string; sheet: Sheet | null } | null>(null);
  const [rompeVisto, setRompeVisto] = useState<StoreProduct | null>(null);
  const [view, setView] = useState<"prod" | "promos" | "packs">("prod");
  // CRM v19 (U.3): «Nuevo producto» de Guion y material llega con ?agregar=1 y abre «Agregar productos».
  const askedAdd = useRef(false);
  useEffect(() => {
    if (askedAdd.current || !storeId || !isSupervisor) return;
    askedAdd.current = true;
    if (new URLSearchParams(window.location.search).get("agregar") === "1") setAdding(true);
  }, [storeId, isSupervisor]);
  const items = useMemo(() => list.data ?? [], [list.data]);
  const askedEdit = useRef(false);
  useEffect(() => {
    if (askedEdit.current || !items.length) return;
    askedEdit.current = true;
    const sp = new URLSearchParams(window.location.search);
    const p = items.find((x) => x.productId === sp.get("editar"));
    const tab = sp.get("tab") as FichaTab | null;
    if (p) openEdit(p, tab && FICHA_TABS.includes(tab) ? tab : "venta");
  }, [items]);
  // 36.3: al agregar productos se abre «Editar» del primero en «Venta» con el aviso.
  useEffect(() => {
    if (!justAdded) return;
    const p = items.find((x) => x.productId === justAdded);
    if (!p) return;
    setJustAdded(null);
    openEdit(p, "venta", `Completa la ficha de ${p.name ?? "este producto"} para que la vendedora y Pau lo vendan`);
  }, [items, justAdded]);
  const compBy = useMemo(() => new Map((completeness.data ?? []).map((r) => [r.productId, r])), [completeness.data]);
  const kpis = productKpis(items);
  // CRM v19 (mockup, Productos en venta): «Con anuncio en Publicidad» = productos de la lista con al menos un anuncio que trajo chats.
  const withAds = items.filter((p) => (ads.data?.[p.productId]?.length ?? 0) > 0).length;
  // CRM v19 (U.4): el umbral de «Últimas unidades» sale de Reglas de cierre (3 por defecto).
  const script = useScript(true);
  const lastUnitsMax = script.data?.closingRules?.lastUnits ?? 3;
  const existing = useMemo(
    () => new Set(items.map((p) => p.productId)),
    [items],
  );

  const toggle = (p: StoreProduct, active: boolean) =>
    update.mutate(
      { id: p.id, patch: { active } },
      { onError: (err) => toast.error(crmError(err).message) },
    );

  if (!stores.length) {
    return (
      <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando tiendas…
      </p>
    );
  }

  return (
    <div className="space-y-3" data-testid="productos-venta">
      {/* CRM v19 (mockup): primero las pestañas Productos · Packs · Promociones de Core; debajo la tienda. */}
      <div
        role="group"
        aria-label="Vista"
        className="inline-flex rounded-md border bg-muted/40 p-0.5"
      >
        {(
          [
            // Orden del mockup: Productos · Packs · Promociones de Core.
            ["prod", "Productos"],
            ["packs", "Packs"],
            ["promos", "Promociones de Core"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={view === k}
            onClick={() => setView(k)}
            className={cn(
              "rounded px-3 py-1 text-sm",
              view === k
                ? "bg-background font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Tienda" className="flex flex-wrap gap-1">
          {stores.map((s) => (
            <Button
              key={s.id}
              type="button"
              size="sm"
              variant={s.id === storeId ? "default" : "outline"}
              aria-pressed={s.id === storeId}
              onClick={() => setStoreId(s.id)}
            >
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: storeColor(s.name) }}
              />
              <span className="max-w-[14rem] truncate">{s.name}</span>
            </Button>
          ))}
        </div>
        {isSupervisor && view === "prod" && (
          <Button
            type="button"
            onClick={() => setAdding(true)}
            disabled={!storeId}
          >
            <Plus /> Agregar productos
          </Button>
        )}
      </div>

      {view === "promos" && storeId ? (
        <CorePromosTab
          storeId={storeId}
          storeName={store?.name ?? ""}
          canEdit={isSupervisor}
        />
      ) : view === "packs" && storeId ? (
        <PacksTab
          storeId={storeId}
          storeName={store?.name ?? ""}
          canEdit={isSupervisor && packAccess.can("crm.pack.edit") !== false}
          sheets={sheets}
          onMaterial={(pack, sheet) => setMaterial({ name: pack.name, sheet })}
        />
      ) : (
        <>
          <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <Boxes
              className="mt-0.5 h-4 w-4 shrink-0 text-primary"
              aria-hidden
            />
            <p>
              <b>{PRODUCTS_BANNER.split(".")[0]}.</b>
              {PRODUCTS_BANNER.slice(PRODUCTS_BANNER.indexOf(".") + 1)} El
              precio y el stock vienen de Productos y del almacén de la tienda.
            </p>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-[#027778]/30 bg-[#C0DDDE]/40 p-3 text-sm dark:bg-[#027778]/15" data-testid="material-note">
            <Images className="mt-0.5 h-4 w-4 shrink-0 text-[#027778] dark:text-[#C0DDDE]" aria-hidden />
            <p>
              <b>¿Dónde se carga el material de venta?</b> En cada producto: <b>Editar › Material</b> (fotos, videos, tabla de medidas,
              testimonios, audios), <b>Packs</b> y <b>Upsell</b>. Es el mismo material de «Guion y material»: se carga una vez y lo usan la
              vendedora y Pau.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kpi
              label="Activos en el chat"
              value={kpis.active}
              hint={`de ${kpis.total} elegidos · ${store?.name ?? ""}`}
            />
            <Kpi label="Con anuncio en Publicidad" value={withAds} hint="anuncio → producto asignado" />
            <Kpi
              label="Últimas unidades"
              value={kpis.lastUnits}
              hint={`${lastUnitsMax} o menos en stock`}
              tone="amber"
            />
            <Kpi
              label="Precio de pauta distinto"
              value={kpis.pautaDiff}
              hint="al precio de tienda"
            />
          </div>

          <div className="overflow-x-auto rounded-md border bg-card">
            {list.isLoading ? (
              <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando productos…
              </p>
            ) : list.isError ? (
              <p role="alert" className="p-4 text-sm text-destructive">
                {crmError(list.error).unreachable
                  ? CRM_UNREACHABLE
                  : crmError(list.error).message}
              </p>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-1 p-8 text-center text-sm">
                <Boxes className="h-6 w-6 text-muted-foreground" aria-hidden />
                <b>{PRODUCTS_EMPTY}</b>
                <span className="max-w-md text-muted-foreground">
                  {PRODUCTS_EMPTY_HINT}
                </span>
              </div>
            ) : (
              <table className="w-full min-w-[64rem] text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2 font-medium">Producto</th>
                    <th className="p-2 font-medium">Tienda / pauta</th>
                    <th className="p-2 text-right font-medium">Disponible</th>
                    <th className="p-2 font-medium">Ofrece además</th>
                    <th className="p-2 font-medium">Si no hay stock</th>
                    <th className="p-2 font-medium">Anuncios</th>
                    <th className="p-2 font-medium">Le falta</th>
                    <th className="p-2 font-medium">En el chat</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => (
                    <ProductRow
                      key={p.id}
                      p={p}
                      canEdit={isSupervisor}
                      busy={update.isPending}
                      onToggle={(on) => toggle(p, on)}
                      onEdit={() => openEdit(p)}
                      ads={ads.data?.[p.productId] ?? []}
                      completeness={compBy.get(p.productId)}
                      onTab={(tab) => openEdit(p, tab)}
                      onRemove={() => setRemoving(p)}
                      onRompeVisto={() => setRompeVisto(p)}
                      materials={materialCount(sheetForProduct(sheets, p.productId, storeId))}
                      onMaterial={() =>
                        setMaterial({
                          name: p.name ?? "Producto sin nombre",
                          sheet: sheetForProduct(sheets, p.productId, storeId),
                        })
                      }
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {!isSupervisor && (
            <p className="text-xs text-muted-foreground">
              <Badge variant="outline">Solo lectura</Badge> La lista la cambia
              una supervisora o la administradora.
            </p>
          )}
        </>
      )}

      {storeId && (
        <AddProductsDialog
          open={adding}
          storeId={storeId}
          storeName={store?.name ?? ""}
          existing={existing}
          onClose={() => setAdding(false)}
          onAdded={(ids) => setJustAdded(ids[0] ?? null)}
        />
      )}
      {storeId && (
        <EditProductDialog
          product={editing}
          others={items}
          storeId={storeId}
          onClose={() => setEditing(null)}
          initialTab={editTab}
          notice={notice}
          storeName={store?.name ?? ""}
          sheets={sheets}
          ads={editing ? ads.data?.[editing.productId] ?? [] : []}
          onOpenMaterial={() => {
            if (!editing) return;
            setEditing(null);
            setMaterial({ name: editing.name ?? "Producto sin nombre", sheet: sheetForProduct(sheets, editing.productId, storeId) });
          }}
          onOpenRompeVisto={() => {
            if (!editing) return;
            setEditing(null);
            setRompeVisto(editing);
          }}
          onOpenPacks={() => {
            setEditing(null);
            setView("packs");
          }}
        />
      )}
      {material && (
        <ProductMaterialDialog
          name={material.name}
          sheet={sheets.find((s) => s.id === material.sheet?.id) ?? material.sheet}
          onClose={() => setMaterial(null)}
        />
      )}
      {rompeVisto && (
        <RompeVistoConfigDialog
          product={rompeVisto}
          others={items}
          canEdit={isAdmin}
          onClose={() => setRompeVisto(null)}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        title="Quitar de Productos en venta"
        description={`«${removing?.name ?? "Producto"}» deja de ofrecerse en el chat de esta tienda. No se borra del catálogo.`}
        confirmLabel="Quitar"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const target = removing;
          setRemoving(null);
          if (target)
            remove.mutate(target.id, {
              onSuccess: () => toast.success("Producto quitado"),
              onError: (err) => toast.error(crmError(err).message),
            });
        }}
      />
    </div>
  );
}
