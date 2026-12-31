"use client";
import PersonName from "./PersonName";
import Link from "next/link";
import { Gift, Images, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { crmError } from "@/services/crmService";
import type { PackView } from "@/services/packsService";
import type { Sheet } from "@/types/crmContent";
import type { PackSettings, PackSettingsPatch } from "@/types/crmStoreProducts";
import { useCorePacks, usePackSettings, useSavePackSettings, useSetPackInChat } from "@/hooks/useCrmStoreProducts";
import { formatMoney, NATIVE_SELECT_CLASS } from "./format";
import { ProductThumb } from "./ProductosVentaDialogs";
import { materialCount, sheetForProduct } from "./productMaterial";
import { packAvailableInStore, packContents, packKpis, packParts, packSavings, packUnits } from "./packsChat";

/** Pantalla de packs de Core (crear y editar los packs vive allí, capítulo 21.2). */
const CORE_PACKS_URL = "/productos/packs";

const RULES: Array<[keyof Omit<PackSettingsPatch, "outOfStock">, string]> = [
  ["offerOnMulti", "Si el cliente pide 2 o más unidades, Pau ofrece el pack que más le conviene"],
  ["showOnCombo", "Si pregunta por combos, precio por mayor o «para la familia», Pau muestra los packs"],
  ["mentionOnce", "Al elegir un producto, Pau menciona el pack que lo incluye y cuánto ahorra (una sola vez por chat)"],
  ["photoFirst", "Enviar la foto del pack antes del precio"],
  ["changeToRescue", "Si quiere cambiar un producto del pack, pasa a Rescate (el precio lo decide la vendedora)"],
];

interface Props {
  storeId: string;
  storeName: string;
  canEdit: boolean;
  sheets: Sheet[];
  onMaterial: (pack: PackView, sheet: Sheet | null) => void;
}

/** «Productos en venta › Packs» (CRM v16, 18.1): los packs de Core que se ofrecen en el chat. */
export default function PacksTab({ storeId, storeName, canEdit, sheets, onMaterial }: Props) {
  const packsQ = useCorePacks();
  const settingsQ = usePackSettings();
  const save = useSavePackSettings();
  const inChat = useSetPackInChat();
  const packs = packsQ.data ?? [];
  const settings = settingsQ.data;
  const hidden = new Set((settings?.hiddenPackIds ?? []).map((id) => id.toLowerCase()));
  const kpis = packKpis(packs, settings?.hiddenPackIds ?? [], storeId);
  const onError = (err: unknown) => toast.error(crmError(err).message);

  const toggle = (pack: PackView, enabled: boolean) =>
    inChat.mutate(
      { packId: pack.id, enabled },
      {
        onSuccess: () => toast.success(enabled ? `${pack.name} se ofrece en el chat` : `${pack.name} ya no se ofrece`),
        onError,
      },
    );
  const saveRule = (patch: PackSettingsPatch) =>
    save.mutate(patch, { onSuccess: () => toast.success("Reglas de packs guardadas"), onError });

  return (
    <div className="space-y-3" data-testid="packs-tab">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <p>
            <b>Los packs vienen de Core.</b> Aquí eliges cuáles se ofrecen en el chat de {storeName || "la tienda"}.
            El precio y el stock de cada prenda salen de Productos y del almacén.
          </p>
        </div>
        {canEdit && (
          <Button asChild>
            <Link href={CORE_PACKS_URL}>
              <Plus /> Crear pack
            </Link>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Packs en el chat" value={String(kpis.inChat)} hint={`de ${kpis.total} activos en Core`} />
        <Kpi label="Más grande" value={String(kpis.biggest)} hint="unidades en un pack" />
        <Kpi label="Sin stock completo" value={String(kpis.incomplete)} hint="no se ofrecen" tone="red" />
        <Kpi label="Con anuncio" value="—" hint="se conecta con Publicidad (pendiente)" />
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        {packsQ.isLoading ? (
          <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando packs…
          </p>
        ) : packsQ.isError ? (
          <p role="alert" className="p-4 text-sm text-destructive">
            No se pudieron leer los packs de Core. Reintenta en unos segundos.
          </p>
        ) : packs.length === 0 ? (
          <div className="flex flex-col items-center gap-1 p-8 text-center text-sm">
            <Gift className="h-6 w-6 text-muted-foreground" aria-hidden />
            <b>Todavía no hay packs activos.</b>
            <span className="max-w-md text-muted-foreground">Crea un pack en Productos › Packs y aparece aquí.</span>
          </div>
        ) : (
          <table className="w-full min-w-[60rem] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Pack</th>
                <th className="p-2 font-medium">Contiene</th>
                <th className="p-2 font-medium">Precio</th>
                <th className="p-2 text-right font-medium">Disponible</th>
                <th className="p-2 font-medium">Anuncios</th>
                <th className="p-2 font-medium">En el chat</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {packs.map((pack) => {
                const available = packAvailableInStore(pack, storeId);
                const saving = packSavings(pack);
                const sheet = sheetForProduct(sheets, pack.id, storeId);
                return (
                  <tr key={pack.id} className="border-b align-top last:border-0" data-testid="pack-row-table">
                    <td className="p-2">
                      <div className="flex min-w-[12rem] items-center gap-2">
                        <ProductThumb url={pack.imageUrl} name={pack.name} />
                        <div className="min-w-0">
                          <p className="break-words font-medium">{pack.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {plural(packParts(pack).length, "producto", "productos")} · {plural(packUnits(pack), "unidad", "unidades")}
                            {pack.sku ? ` · ${pack.sku}` : ""}
                          </p>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            onClick={() => onMaterial(pack, sheet)}
                          >
                            <Images className="h-3 w-3" aria-hidden /> Material de venta ({materialCount(sheet)})
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="p-2 text-xs">
                      <ul className="space-y-0.5">
                        {packContents(pack).map((line, i) => (
                          <li key={`${line}-${i}`}>{line}</li>
                        ))}
                      </ul>
                    </td>
                    <td className="p-2">
                      {saving > 0 && (
                        <span className="mr-1 whitespace-nowrap text-xs text-muted-foreground line-through">
                          {formatMoney(Number(pack.componentsTotal))}
                        </span>
                      )}
                      <span className="whitespace-nowrap font-semibold">{formatMoney(pack.price)}</span>
                      <p className={saving > 0 ? "text-xs text-green-700" : "text-xs text-muted-foreground"}>
                        {saving > 0 ? `ahorra ${formatMoney(saving)}` : "sin ahorro"}
                      </p>
                    </td>
                    <td className="p-2 text-right">
                      <span className="font-semibold tabular-nums">{available === null ? "—" : available}</span>
                      {available === 0 && pack.available?.limiting?.label && (
                        <p className="text-xs text-red-600">falta {pack.available.limiting.label}</p>
                      )}
                    </td>
                    <td className="p-2 text-xs text-muted-foreground">—</td>
                    <td className="p-2">
                      <Switch
                        checked={!hidden.has(pack.id.toLowerCase())}
                        disabled={!canEdit || inChat.isPending || !settings}
                        onCheckedChange={(on) => toggle(pack, on)}
                        aria-label={`${pack.name} en el chat`}
                      />
                    </td>
                    <td className="p-2">
                      {canEdit && (
                        <div className="flex justify-end">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`${CORE_PACKS_URL}?pack=${encodeURIComponent(pack.id)}`}>
                              <Pencil /> Editar
                            </Link>
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <section className="space-y-2 rounded-md border bg-card p-3" aria-label="Cómo se venden los packs en el chat">
        <div>
          <h3 className="text-sm font-semibold">Cómo se venden los packs en el chat</h3>
          <p className="text-xs text-muted-foreground">
            Vale para todas las tiendas del negocio.
            {settings?.updatedByName ? <> Último cambio: <PersonName name={settings.updatedByName} />.</> : ""}
          </p>
        </div>
        {!settings ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando reglas…
          </p>
        ) : (
          <ul className="divide-y">
            {RULES.map(([key, label]) => (
              <li key={key} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">{label}</span>
                <Switch
                  checked={settings[key] as boolean}
                  disabled={!canEdit || save.isPending}
                  onCheckedChange={(on) => saveRule({ [key]: on })}
                  aria-label={label}
                />
              </li>
            ))}
            <li className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
              <label htmlFor="pack-out-of-stock" className="min-w-0">
                Si falta stock de un producto del pack
              </label>
              <select
                id="pack-out-of-stock"
                className={`${NATIVE_SELECT_CLASS} w-auto`}
                value={settings.outOfStock}
                disabled={!canEdit || save.isPending}
                onChange={(e) => saveRule({ outOfStock: e.target.value as PackSettings["outOfStock"] })}
              >
                <option value="hide">No se ofrece el pack</option>
                <option value="replace">Pau propone un reemplazo y pasa a la vendedora</option>
              </select>
            </li>
            <li className="py-2 text-xs text-muted-foreground">
              Si hay precio de pauta y una promoción de Core a la vez, manda la regla de precio de la tienda
              (pestaña Promociones de Core).
            </li>
          </ul>
        )}
      </section>
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "red" }) {
  return (
    <div className="min-w-0 rounded-md border bg-card p-2 sm:p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold tabular-nums sm:text-2xl ${tone === "red" ? "text-red-600" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
