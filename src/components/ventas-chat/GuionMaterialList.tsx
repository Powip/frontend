"use client";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useMaterialActions } from "@/hooks/useCrmContent";
import type { CatalogPhoto, Material, MaterialKind, UploadMaterialKind } from "@/types/crmContent";
import ConfirmDialog from "./ConfirmDialog";
import {
  MATERIAL_KIND_LABEL,
  MATERIAL_KIND_OPTIONS,
  MATERIAL_TITLE_MAX,
  MATERIAL_URL_MAX,
  isHttpUrl,
} from "./ContentLib";
import { NATIVE_SELECT_CLASS } from "./format";

const SELECT = cn(NATIVE_SELECT_CLASS, "h-9 text-sm");

interface FormProps {
  initial?: Material;
  busy: boolean;
  onSave: (v: { kind?: MaterialKind; title: string; url?: string }) => void;
  onCancel?: () => void;
}

function MaterialForm({ initial, busy, onSave, onCancel }: FormProps) {
  const [kind, setKind] = useState<MaterialKind>(initial?.kind ?? "link");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  // Archivo subido: solo cambia el título (el enlace firmado vence y no se guarda).
  const stored = !!initial?.storedMedia;
  const valid = title.trim().length > 0 && (stored || isHttpUrl(url.trim()));
  const idKey = `mk-${initial?.id ?? "new"}`;
  return (
    <form
      className={cn(
        "grid gap-2 rounded-md border bg-muted/30 p-2",
        stored ? "md:grid-cols-[1fr_auto]" : "md:grid-cols-[8rem_1fr_2fr_auto]",
      )}
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || busy) return;
        onSave(stored ? { title: title.trim() } : { kind, title: title.trim(), url: url.trim() });
        if (!initial) {
          setTitle("");
          setUrl("");
        }
      }}
    >
      {!stored && <div>
        <Label className="sr-only" htmlFor={idKey}>
          Tipo de material
        </Label>
        <select id={idKey} className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as MaterialKind)}>
          {MATERIAL_KIND_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>}
      <Input
        aria-label="Título del material"
        placeholder="Título"
        maxLength={MATERIAL_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {!stored && (
        <Input
          aria-label="Enlace del material"
          placeholder="https://…"
          maxLength={MATERIAL_URL_MAX}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      )}
      <div className="flex gap-1">
        <Button type="submit" size="sm" disabled={!valid || busy}>
          {initial ? (
            "Guardar"
          ) : (
            <>
              <Plus /> Añadir
            </>
          )}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

/** Tipos que se suben desde la PC (validados también en ms-crm por la firma del archivo). */
export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,audio/mpeg,audio/ogg,audio/mp4,application/pdf";
export const UPLOAD_MAX_BYTES = 16 * 1024 * 1024;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Problema del archivo antes de subirlo; `null` = se puede subir. */
export function uploadProblem(file: File): string | null {
  if (!UPLOAD_ACCEPT.split(",").includes(file.type)) {
    return "Sube una foto (JPG, PNG, WebP), un video MP4, un audio (MP3, OGG, M4A) o un PDF";
  }
  if (file.size > UPLOAD_MAX_BYTES) return "El archivo pesa más de 16 MB";
  if (file.type.startsWith("image/") && file.size > PHOTO_MAX_BYTES) return "La foto pesa más de 5 MB";
  return null;
}

const UPLOAD_KIND_OPTIONS: Array<{ value: "" | UploadMaterialKind; label: string }> = [
  { value: "", label: "Según el archivo" },
  { value: "sizes", label: "Tabla de medidas" },
];

/** «Subir desde la PC»: la forma principal de añadir material (el enlace queda como opción). */
function MaterialUpload({ sheetId, payment }: { sheetId?: string; payment?: boolean }) {
  const actions = useMaterialActions();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"" | UploadMaterialKind>("");
  const [problem, setProblem] = useState<string | null>(null);
  const busy = actions.upload.isPending;
  const idKey = `mu-${sheetId ?? (payment ? "pago" : "general")}`;
  return (
    <div className="grid gap-2 rounded-md border border-dashed border-primary/40 bg-primary/5 p-2 md:grid-cols-[10rem_1fr_auto]">
      <input
        ref={input}
        type="file"
        accept={UPLOAD_ACCEPT}
        className="hidden"
        data-testid="material-upload-input"
        aria-label="Archivo del material"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const bad = uploadProblem(file);
          setProblem(bad);
          if (bad) return;
          actions.upload.mutate(
            {
              file,
              ...(sheetId ? { sheetId } : {}),
              ...(payment ? { payment: true } : {}),
              ...(kind ? { kind } : {}),
              ...(title.trim() ? { title: title.trim() } : {}),
            },
            { onSuccess: () => setTitle("") },
          );
        }}
      />
      <div>
        <Label className="sr-only" htmlFor={idKey}>
          Tipo del archivo
        </Label>
        <select id={idKey} className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as "" | UploadMaterialKind)}>
          {UPLOAD_KIND_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <Input
        aria-label="Título del archivo (opcional)"
        placeholder="Título (opcional: si no, el nombre del archivo)"
        maxLength={MATERIAL_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Button type="button" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />} Subir desde la PC
      </Button>
      <p className="text-[11px] text-muted-foreground md:col-span-3">
        Fotos JPG, PNG o WebP (hasta 5 MB), video MP4, audio MP3, OGG o M4A y PDF (hasta 16 MB).
      </p>
      {problem && (
        <p role="alert" className="text-xs text-destructive md:col-span-3">
          {problem}
        </p>
      )}
    </div>
  );
}

/** Fotos del producto en el catálogo de Powip (las mismas de POWIP Live): se envían desde el chat. */
export function CatalogPhotoGrid({ photos, name }: { photos: CatalogPhoto[]; name: string }) {
  return (
    <div className="space-y-1">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Del catálogo de Powip</h4>
      {photos.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Este producto aún no tiene fotos en el catálogo. Súbelas en Productos o en POWIP Live, o súbelas aquí abajo.
        </p>
      ) : (
        <ul aria-label={`Fotos del catálogo de ${name}`} className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li key={p.id ?? p.url} data-testid="catalog-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.url}
                alt={`${name}, foto ${i + 1} del catálogo`}
                className="h-20 w-20 rounded-md border object-cover"
                loading="lazy"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const THUMB_KINDS = new Set(["photo", "testimony", "sizes"]);

function MaterialThumb({ m }: { m: Material }) {
  const [broken, setBroken] = useState(false);
  if (broken || !THUMB_KINDS.has(m.kind) || /\.pdf(\?|$)/i.test(m.url)) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.url} alt="" aria-hidden className="h-10 w-10 shrink-0 rounded border object-cover" onError={() => setBroken(true)} />
  );
}

interface Props {
  /** Sin `sheetId` = material general del negocio. */
  sheetId?: string;
  /** Lista de métodos de pago: lo que se añade queda marcado como pago. */
  payment?: boolean;
  items: Material[];
  /** Nombre accesible de la lista. */
  label: string;
  /** Fotos del catálogo del producto vinculado; sin la prop no se muestra el bloque. */
  catalogPhotos?: CatalogPhoto[];
  /** Nombre del producto (texto alternativo de las fotos del catálogo). */
  productName?: string;
}

/**
 * Lista de materiales. La administradora añade, edita, reordena y elimina todo; la vendedora
 * añade material a un producto y solo edita o quita lo que ella agregó.
 */
export default function GuionMaterialList({ sheetId, payment, items, label, catalogPhotos, productName }: Props) {
  const actions = useMaterialActions();
  const { isAdmin } = useCrmMe();
  const { auth } = useAuth();
  const meId = auth?.user?.id ?? null;
  const canManage = (m: Material) => isAdmin || (!!meId && m.addedById === meId);
  // Métodos de pago y material general son de la administradora; la vendedora, a un producto.
  const canAdd = isAdmin || (!!sheetId && !payment);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Material | null>(null);
  const busy = actions.create.isPending || actions.update.isPending || actions.remove.isPending || actions.upload.isPending;

  // Cada elemento toma como posición su índice: se actualizan solo los dos que cambian.
  const move = (index: number, to: number) => {
    const a = items[index];
    const b = items[to];
    if (!a || !b) return;
    actions.update.mutate({ id: a.id, input: { position: to } });
    actions.update.mutate({ id: b.id, input: { position: index } });
  };

  return (
    <div className="space-y-2">
      {catalogPhotos && <CatalogPhotoGrid photos={catalogPhotos} name={productName ?? label} />}
      {items.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay material subido.</p>}
      <ul aria-label={label} className="space-y-2">
        {items.map((m, i) => (
          <li key={m.id} data-testid="material-row">
            {editing === m.id ? (
              <MaterialForm
                initial={m}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={(v) => actions.update.mutate({ id: m.id, input: v }, { onSuccess: () => setEditing(null) })}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <MaterialThumb m={m} />
                <Badge variant="secondary">{MATERIAL_KIND_LABEL[m.kind]}</Badge>
                <span className="min-w-[8rem] flex-1 break-words sm:truncate font-medium">{m.title}</span>
                <a
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary underline"
                  aria-label={`Abrir ${m.title}`}
                >
                  Abrir <ExternalLink className="h-3 w-3" />
                </a>
                {!isAdmin && m.addedById && m.addedById === meId && (
                  <span className="text-[11px] text-muted-foreground">Agregado por ti</span>
                )}
                {isAdmin && (
                  <>
                    <Button size="icon-sm" variant="ghost" aria-label={`Subir ${m.title}`} disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                      <ArrowUp />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Bajar ${m.title}`} disabled={busy || i === items.length - 1} onClick={() => move(i, i + 1)}>
                      <ArrowDown />
                    </Button>
                  </>
                )}
                {canManage(m) && (
                  <>
                    <Button size="icon-sm" variant="ghost" aria-label={`Editar ${m.title}`} onClick={() => setEditing(m.id)}>
                      <Pencil />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Eliminar ${m.title}`} onClick={() => setDeleting(m)}>
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canAdd && <MaterialUpload sheetId={sheetId} payment={payment} />}
      {canAdd && <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground">O pega un enlace (YouTube, Drive…)</summary>
        <div className="pt-2">
          <MaterialForm
            busy={busy}
            onSave={(v) =>
              actions.create.mutate({
                kind: v.kind ?? "link",
                title: v.title,
                url: v.url ?? "",
                ...(sheetId ? { sheetId } : {}),
                ...(payment ? { payment: true } : {}),
              })
            }
          />
        </div>
      </details>}
      <ConfirmDialog
        open={!!deleting}
        title="¿Eliminar este material?"
        description={`Se quitará «${deleting?.title ?? ""}». Las vendedoras ya no lo verán en el chat.`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const m = deleting;
          setDeleting(null);
          if (m) actions.remove.mutate(m.id);
        }}
      />
    </div>
  );
}
