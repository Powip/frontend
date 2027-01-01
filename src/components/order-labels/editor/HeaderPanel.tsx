"use client";

/**
 * FEAT-40 F3 — panel «Encabezado» del editor de etiquetas (mockup `vEtq`, segundo `card panel`).
 *
 * Elige qué encabezado imprime la plantilla (marca de la tienda, razón social o ambos) y muestra los logos por
 * tienda con su estado: guardado, nuevo (data: URL preparada por `prepareLabelImage`, se sube al guardar) o
 * quitado (null con un logo guardado). No sube ni borra nada: avisa con `onPickLogo` / `onRemoveLogo` y la
 * pantalla deja el cambio pendiente hasta «Guardar cambios». Lista todas las tiendas activas: primero las comerciales y
 * después la legada, que es la sucursal principal que se crea sola con la empresa (en la mayoría, la única) y de la
 * que salen sus pedidos. Las desactivadas no se listan. El renderer sigue usando todas las de la sesión.
 */
import { useState, type ChangeEvent } from "react";
import { Trash2, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { HeaderMode, LabelTemplate } from "@/lib/order-labels/types";
import { cn } from "@/lib/utils";
import { labelInitials } from "@/utils/orderLabelFormat";
import { setHeaderMode } from "./templateEdits";

export interface HeaderPanelStore {
  id: string;
  name: string;
  is_legacy?: boolean;
  is_active?: boolean;
}

export interface HeaderPanelProps {
  template: LabelTemplate;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
  companyName: string;
  companyLogoUrl: string | null;
  stores: HeaderPanelStore[];
  logos: Record<string, string | null>;        // storeId → URL guardada, data: URL por subir, o null
  savedLogos: Record<string, string | null>;
  onPickLogo(storeId: string, file: File): void;
  onRemoveLogo(storeId: string): void;
}

const SEG_BUTTON = "min-w-[120px] rounded-[10px] border bg-background px-3 py-2 text-left";
const SEG_SELECTED = "border-primary bg-primary/10 ring-1 ring-inset ring-primary";
const SMALL_BUTTON =
  "inline-flex shrink-0 items-center rounded-[10px] border bg-background px-[9px] py-1.5 text-[12.5px] font-medium hover:bg-muted";

const NO_STORES = "Todavía no tienes tiendas. Créalas en Gestión de Tiendas.";

/** Igual que Gestión de Tiendas (`configuracion/tiendas`): sin las legadas ni las desactivadas. */
export const isCommercialStore = (store: HeaderPanelStore): boolean => !store.is_legacy && store.is_active !== false;

/**
 * Tiendas de «Logos por tienda» y de la bajada de «Marca de la tienda»: las comerciales y después las legadas activas.
 * La legada no es una tienda vieja: es la sucursal principal que ms-company crea con la empresa, y sus pedidos se
 * imprimen con su nombre, así que también puede tener logo.
 */
export const labelStores = (stores: HeaderPanelStore[]): HeaderPanelStore[] => [
  ...stores.filter(isCommercialStore),
  ...stores.filter((store) => store.is_legacy && store.is_active !== false),
];

/** «KUNCA, LIVII…»: los dos primeros nombres y «…» si hay más. */
const brandHint = (stores: HeaderPanelStore[]): string =>
  stores
    .slice(0, 2)
    .map((s) => s.name)
    .join(", ") + (stores.length > 2 ? "…" : "");

type LogoStatus = { text: string; tone: string };

function logoStatus(logo: string | null, saved: string | null, companyLogoUrl: string | null): LogoStatus {
  if (logo?.startsWith("data:")) return { text: "Logo nuevo · se sube al guardar", tone: "text-primary" };
  if (logo) return { text: "Logo cargado", tone: "text-emerald-600 dark:text-emerald-400" };
  if (saved) return { text: "Se quita al guardar", tone: "text-amber-600 dark:text-amber-400" };
  return {
    text: companyLogoUrl ? "Sin logo · se usa el de la empresa" : "Sin logo · se muestran iniciales",
    tone: "text-amber-600 dark:text-amber-400",
  };
}

/** Miniatura del logo (decorativa: el nombre de la tienda va al lado); si la imagen no carga, las iniciales. */
function LogoThumb({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const showImage = src !== null && src !== "" && !broken;
  return (
    <div
      className={cn(
        "grid size-[38px] shrink-0 place-items-center overflow-hidden rounded-lg border text-xs font-bold text-muted-foreground",
        // Detrás de la imagen, siempre blanco: se imprime en papel y un logo negro no se vería sobre el fondo oscuro.
        showImage ? "bg-white" : "bg-background",
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL o logo de otro dominio, sin optimizar
        <img src={src} alt="" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        labelInitials(name)
      )}
    </div>
  );
}

interface LogoRowProps {
  store: HeaderPanelStore;
  logo: string | null;
  saved: string | null;
  companyLogoUrl: string | null;
  onPickLogo(storeId: string, file: File): void;
  onRemoveLogo(storeId: string): void;
}

function LogoRow({ store, logo, saved, companyLogoUrl, onPickLogo, onRemoveLogo }: LogoRowProps) {
  const status = logoStatus(logo, saved, companyLogoUrl);
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Se limpia para que elegir otra vez el mismo archivo vuelva a avisar (m7).
    event.target.value = "";
    if (file) onPickLogo(store.id, file);
  };

  return (
    <div className="flex items-center gap-2.5 rounded-[10px] border p-2">
      <LogoThumb key={logo ?? ""} src={logo} name={store.name} />
      <div className="min-w-0 flex-1 text-[13px] font-medium">
        {store.name}
        <small className={cn("block text-[11px] font-medium", status.tone)}>{status.text}</small>
      </div>
      <label
        className={cn(
          SMALL_BUTTON,
          "cursor-pointer focus-within:ring-2 focus-within:ring-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-45",
        )}
      >
        <Upload className="size-4" aria-hidden="true" />
        <input
          type="file"
          accept="image/png,image/jpeg"
          aria-label={`Subir logo de ${store.name}`}
          className="sr-only"
          onChange={pick}
        />
      </label>
      {logo && (
        <button
          type="button"
          aria-label={`Quitar logo de ${store.name}`}
          onClick={() => onRemoveLogo(store.id)}
          className={cn(SMALL_BUTTON, "disabled:cursor-not-allowed disabled:opacity-45")}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function HeaderPanel({
  template,
  onChange,
  companyName,
  companyLogoUrl,
  stores,
  logos,
  savedLogos,
  onPickLogo,
  onRemoveLogo,
}: HeaderPanelProps) {
  const shown = labelStores(stores);
  const modes: { mode: HeaderMode; title: string; hint: string }[] = [
    { mode: "tienda", title: "Marca de la tienda", hint: brandHint(shown) },
    { mode: "razon", title: "Razón social", hint: companyName },
    { mode: "ambos", title: "Ambos", hint: "Marca grande + razón social y RUC" },
  ];

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Encabezado</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        Qué nombre y logo ve el cliente final. Se toma de la tienda a la que pertenece el pedido.
      </p>

      <div className="mb-3.5 flex flex-wrap gap-2">
        {modes.map(({ mode, title, hint }) => {
          const selected = template.header_mode === mode;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange((t) => setHeaderMode(t, mode))}
              className={cn(SEG_BUTTON, selected && SEG_SELECTED)}
            >
              <span className="block text-[13.5px] font-semibold">{title}</span>
              {hint && <span className="text-[11.5px] text-muted-foreground">{hint}</span>}
            </button>
          );
        })}
      </div>

      <div className="mb-2 text-xs font-semibold text-muted-foreground">Logos por tienda</div>
      {shown.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{NO_STORES}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {shown.map((store) => (
            <LogoRow
              key={store.id}
              store={store}
              logo={logos[store.id] ?? null}
              saved={savedLogos[store.id] ?? null}
              companyLogoUrl={companyLogoUrl}
              onPickLogo={onPickLogo}
              onRemoveLogo={onRemoveLogo}
            />
          ))}
        </div>
      )}

      <p className="mt-2.5 text-xs text-muted-foreground">
        Las impresoras térmicas imprimen en blanco y negro: el logo se convierte a escala de grises automáticamente.
      </p>
    </Card>
  );
}
