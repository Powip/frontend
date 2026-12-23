"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiErrorInfo } from "@/lib/catalog/catalogPayloads";
import {
  MAX_PHOTOS,
  PHOTO_TYPES,
  buildSaveBody,
  draftFromView,
  draftProblems,
  imageFileSize,
  photoFileProblem,
  removeMedia,
} from "@/lib/catalog/productContent";
import {
  LIVE_DEFAULT_PHOTOS,
  LIVE_MAX_PHOTOS,
  chooseLivePhoto,
  dropLivePhoto,
  forgetLivePhoto,
  galleryPhotos,
  initialLivePhotos,
  isChosen,
  livePhotosBody,
  livePhotosChanged,
  makeLivePrincipal,
  resetLivePhotos,
  type LivePhotosState,
} from "@/lib/catalog/livePhotos";
import {
  addContentPhoto,
  getEffectiveContent,
  getProductContent,
  saveProductContent,
  type ContentMedia,
  type LivePhotoInput,
} from "@/services/productContentService";
import { uploadImage } from "@/services/uploadService";

export interface LivePhotosChange {
  /** null = las fotos del live no cambiaron (no se guardan). */
  photos: LivePhotoInput[] | null;
  /** true mientras se suben fotos: la ventana no se guarda hasta que termine. */
  uploading: boolean;
}

const tileButton =
  "min-w-0 flex-1 rounded-md bg-white/95 px-1 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white disabled:opacity-50";

/**
 * FEAT-32 M7 (spec §7.13, mockup de Live) — «Fotos que se ven en el live (elige hasta N)» en la ventana «Editar
 * producto» de POWIP Live (N = `LIVE_MAX_PHOTOS`). Se eligen de la galería del producto (ms-products); «＋ Subir
 * nueva» guarda la foto en el producto y la ✕ de cada foto de la galería la elimina del producto (con confirmación,
 * por la misma vía de la pestaña Contenido de la ficha). La elección se guarda junto con la ventana (`onChange` → `PUT …/content/live-photos`). Solo el
 * Administrador u Operaciones la cambian; el resto la ve en solo lectura.
 */
export default function LiveProductPhotos({
  productId,
  storeId,
  disabled,
  onChange,
}: {
  productId: string;
  storeId: string;
  disabled?: boolean;
  onChange: (change: LivePhotosChange) => void;
}) {
  const queryClient = useQueryClient();
  // Misma clave que la pestaña Contenido de la ficha: una foto subida acá se ve allá sin recargar.
  const content = useQuery({
    queryKey: ["product-content", productId],
    queryFn: ({ signal }) => getProductContent(productId, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const effective = useQuery({
    queryKey: ["product-content-effective", productId, storeId, "POWIP_LIVE"],
    queryFn: ({ signal }) => getEffectiveContent(productId, storeId, "POWIP_LIVE", signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const [initial, setInitial] = useState<LivePhotosState | null>(null);
  const [state, setState] = useState<LivePhotosState | null>(null);
  const [uploaded, setUploaded] = useState<ContentMedia[]>([]);
  // Avance de la subida en curso (null = no se está subiendo nada).
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const uploading = progress !== null;
  const [errors, setErrors] = useState<string[]>([]);
  // Foto de la galería que se pidió eliminar (espera la confirmación) y si se está eliminando.
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const gallery = useMemo(() => {
    const base = content.data ? galleryPhotos(content.data.media) : [];
    const urls = new Set(base.map((item) => item.url));
    return [...base, ...uploaded.filter((item) => !urls.has(item.url))];
  }, [content.data, uploaded]);

  // La elección de hoy se toma una sola vez (las relecturas, p. ej. tras subir una foto, no la pisan).
  useEffect(() => {
    if (initial || !content.data || effective.isPending) return;
    const start = initialLivePhotos(content.data, storeId, effective.data?.photos ?? null);
    setInitial(start);
    setState(start);
  }, [initial, content.data, effective.isPending, effective.data, storeId]);

  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => {
    const changed = Boolean(initial && state && livePhotosChanged(initial, state));
    report.current({ photos: changed && state ? livePhotosBody(state, gallery) : null, uploading: uploading || removing });
  }, [initial, state, gallery, uploading, removing]);

  const title = <h3 className="text-sm font-semibold">Fotos que se ven en el live (elige hasta {LIVE_MAX_PHOTOS})</h3>;
  const fichaLink = (
    <a
      href={`/productos/${encodeURIComponent(productId)}?tab=contenido`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs font-semibold text-[#027778] hover:underline"
    >
      Editar en la ficha del producto ↗
    </a>
  );

  if (content.isError) {
    return (
      <section className="space-y-2 rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">{title}{fichaLink}</div>
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          No se pudieron cargar las fotos del producto. {apiErrorInfo(content.error, "").message}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void content.refetch()}>
          Reintentar
        </Button>
      </section>
    );
  }
  if (!content.data || !state) {
    return (
      <section className="space-y-2 rounded-xl border p-3">
        {title}
        <p role="status" className="text-sm text-muted-foreground">Cargando fotos del producto…</p>
      </section>
    );
  }

  const canEdit = content.data.canEdit;
  // Mientras se guarda la ventana o se sube una foto, los controles quedan a la vista pero deshabilitados.
  const locked = Boolean(disabled) || uploading || removing;
  const full = state.chosen.length >= LIVE_MAX_PHOTOS;
  const galleryIndex = new Map(gallery.map((item, index) => [item.url, index]));

  // Las fotos suben una tras otra, no en paralelo; si una falla, las demás siguen.
  const upload = async (files: File[]) => {
    if (!files.length || uploading) return;
    const problems: string[] = [];
    const valid = files.filter((file) => {
      const problem = photoFileProblem(file);
      if (problem) problems.push(problem);
      return !problem;
    });
    const room = Math.max(0, MAX_PHOTOS - gallery.length);
    let added = 0;
    let failed = 0;
    let leftOut = 0;
    setErrors([]);
    for (const [index, file] of valid.entries()) {
      if (added >= room) {
        leftOut = valid.length - index;
        break;
      }
      // Una que falla deja su lugar a la siguiente, por eso el total puede crecer.
      setProgress({ current: index + 1, total: Math.min(valid.length, room + failed) });
      try {
        const [url, size] = await Promise.all([uploadImage(file), imageFileSize(file)]);
        const item = await addContentPhoto(productId, {
          url,
          fileName: file.name.slice(0, 200),
          widthPx: size?.width ?? null,
          heightPx: size?.height ?? null,
          sizeBytes: file.size,
        });
        added += 1;
        setUploaded((list) => [...list.filter((photo) => photo.url !== item.url), item]);
        setState((current) => (current ? chooseLivePhoto(current, { id: item.id, url: item.url }) : current));
        void queryClient.invalidateQueries({ queryKey: ["product-content", productId] });
      } catch (cause) {
        failed += 1;
        const { message } = apiErrorInfo(cause, "No se pudo subir la foto.");
        problems.push(files.length > 1 ? `«${file.name}»: ${message}` : message);
      }
    }
    if (leftOut) {
      problems.push(
        `La galería admite ${MAX_PHOTOS} fotos: ${leftOut === 1 ? "1 quedó fuera" : `${leftOut} quedaron fuera`}. Quita alguna en la ficha del producto.`,
      );
    }
    setErrors([...new Set(problems)]);
    setProgress(null);
    if (added) {
      toast.success(added === 1 ? "Foto guardada en la galería del producto." : `${added} fotos guardadas en la galería del producto.`);
    }
  };

  // Elimina la foto del producto (galería y canales): se relee el contenido, se quita la foto y se guarda completo,
  // igual que en la pestaña Contenido de la ficha. Después se saca también de las elegidas del live.
  const removePhoto = async (url: string) => {
    if (removing || uploading) return;
    setRemoving(true);
    setErrors([]);
    try {
      const fresh = await getProductContent(productId);
      const draft = draftFromView(fresh);
      const target = draft.media.find((item) => item.kind === "photo" && item.url === url);
      if (!target) throw new Error("Esa foto ya no está en el producto.");
      const next = removeMedia(draft, target.id);
      const problems = draftProblems(next);
      if (problems.length) throw new Error(problems[0]);
      const saved = await saveProductContent(productId, buildSaveBody(next));
      const remaining = galleryPhotos(saved.media);
      queryClient.setQueryData(["product-content", productId], saved);
      void queryClient.invalidateQueries({ queryKey: ["product-content-effective", productId] });
      setUploaded((list) => list.filter((item) => item.url !== url));
      setInitial((current) => (current ? forgetLivePhoto(current, url, remaining) : current));
      setState((current) => (current ? forgetLivePhoto(current, url, remaining) : current));
      setToDelete(null);
      toast.success("Foto eliminada del producto.");
    } catch (cause) {
      setErrors([apiErrorInfo(cause, "No se pudo eliminar la foto.").message]);
    } finally {
      setRemoving(false);
    }
  };
  const deleting = toDelete ? gallery.find((item) => item.url === toDelete) ?? null : null;
  const deletingIndex = deleting ? (galleryIndex.get(deleting.url) ?? 0) : 0;
  const deletingInLive = Boolean(deleting && isChosen(state, deleting.url));

  return (
    <section className="space-y-3 rounded-xl border p-3" aria-label="Fotos que se ven en el live">
      <div className="flex flex-wrap items-center justify-between gap-2">{title}{fichaLink}</div>
      {!state.explicit ? (
        <p className="text-xs text-muted-foreground">Sin elegir: se ven las {LIVE_DEFAULT_PHOTOS} primeras</p>
      ) : canEdit ? (
        <button
          type="button"
          className="text-xs font-medium text-[#027778] hover:underline disabled:opacity-50"
          disabled={locked}
          onClick={() => setState(resetLivePhotos(gallery))}
        >
          Volver a las {LIVE_DEFAULT_PHOTOS} primeras
        </button>
      ) : null}
      {state.chosen.length ? (
        <ol
          className={cn("grid gap-2", state.chosen.length > LIVE_DEFAULT_PHOTOS ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-3")}
          aria-label="Fotos elegidas para el live"
        >
          {state.chosen.map((photo, index) => (
            <li key={photo.url} className="relative aspect-square overflow-hidden rounded-xl border bg-muted/40">
              {/* eslint-disable-next-line @next/next/no-img-element -- fotos del producto de cualquier origen */}
              <img src={photo.url} alt={`Foto ${index + 1} del live`} className="h-full w-full object-cover" loading="lazy" />
              {index === 0 ? (
                <span className="absolute left-1.5 top-1.5 rounded-md bg-[#027778] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  Principal
                </span>
              ) : (
                <span className="absolute left-1.5 top-1.5 rounded-md bg-white/90 px-1.5 text-[11px] font-bold text-slate-800">{index + 1}</span>
              )}
              {canEdit ? (
                <div className="absolute inset-x-0 bottom-0 flex gap-[3px] bg-gradient-to-b from-transparent to-black/50 p-1.5">
                  {index > 0 ? (
                    <button
                      type="button"
                      className={tileButton}
                      disabled={locked}
                      title="Pasar a principal"
                      aria-label={`Pasar la foto ${index + 1} a principal`}
                      onClick={() => setState((current) => (current ? makeLivePrincipal(current, photo.url) : current))}
                    >
                      ★
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={tileButton}
                    disabled={locked}
                    aria-label={`Quitar la foto ${index + 1} del live`}
                    onClick={() => setState((current) => (current ? dropLivePhoto(current, photo.url, gallery) : current))}
                  >
                    Quitar
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-muted-foreground">El producto todavía no tiene fotos.</p>
      )}

      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-muted-foreground">Fotos del producto ({gallery.length})</h4>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2">
          {gallery.map((photo) => {
            const index = galleryIndex.get(photo.url) ?? 0;
            const chosen = isChosen(state, photo.url);
            const blocked = !chosen && full;
            return (
              <div key={photo.url} className="relative">
                <button
                  type="button"
                  disabled={!canEdit || locked || chosen || blocked}
                  title={chosen ? "Ya se ve en el live" : blocked ? "Quita una para elegir otra" : "Elegir para el live"}
                  aria-label={chosen ? `Foto ${index + 1} del producto: ya se ve en el live` : `Elegir la foto ${index + 1} del producto para el live`}
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-lg border",
                    chosen && "ring-2 ring-[#027778]",
                    blocked && "opacity-50",
                    toDelete === photo.url && "ring-2 ring-red-500",
                    canEdit && !locked && !chosen && !blocked && "hover:ring-2 hover:ring-[#027778]/60",
                  )}
                  onClick={() => setState((current) => (current ? chooseLivePhoto(current, { id: photo.id, url: photo.url }) : current))}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                  {chosen ? (
                    <span className="absolute inset-x-0 bottom-0 bg-[#027778] text-center text-[10px] font-semibold text-white">✓ En el live</span>
                  ) : null}
                </button>
                {canEdit ? (
                  <button
                    type="button"
                    disabled={locked}
                    title="Eliminar del producto"
                    aria-label={`Eliminar la foto ${index + 1} del producto`}
                    className="absolute right-0.5 top-0.5 grid h-5 w-5 place-content-center rounded-full bg-white/95 text-slate-700 shadow hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    onClick={() => setToDelete(photo.url)}
                  >
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                ) : null}
              </div>
            );
          })}
          {canEdit && gallery.length < MAX_PHOTOS ? (
            <label
              className={cn(
                "grid aspect-square cursor-pointer place-content-center rounded-lg border-[1.5px] border-dashed border-slate-300 bg-slate-50 text-center text-[11px] font-semibold text-[#027778] hover:bg-slate-100 dark:bg-muted/30",
                locked && "pointer-events-none opacity-60",
              )}
            >
              <input
                type="file"
                multiple
                accept={PHOTO_TYPES.join(",")}
                hidden
                disabled={locked}
                aria-label="Subir nueva foto"
                onChange={(event) => {
                  // Se copian antes de limpiar el campo, porque la lista del navegador se vacía con él.
                  void upload(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
              {progress ? (
                <span role="status" className="px-0.5">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden />
                  {progress.total > 1 ? `Subiendo ${progress.current} de ${progress.total}` : <span className="sr-only">Subiendo foto</span>}
                </span>
              ) : (
                "＋ Subir nueva"
              )}
            </label>
          ) : null}
        </div>
        {canEdit && full ? <p className="text-xs text-muted-foreground">Quita una para elegir otra.</p> : null}
        {deleting ? (
          <div role="group" aria-label="Confirmar eliminar foto" className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={deleting.url} alt="" className="h-10 w-10 rounded-md border object-cover" />
            <p className="min-w-[10rem] flex-1">
              ¿Eliminar la foto {deletingIndex + 1} del producto?
              {deletingInLive ? " Se ve en el live: también se quita de ahí." : ""} Se borra de la galería y no se puede deshacer.
            </p>
            <Button type="button" size="sm" variant="destructive" disabled={removing} onClick={() => void removePhoto(deleting.url)}>
              {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              Sí, eliminar
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={removing} onClick={() => setToDelete(null)}>
              Cancelar
            </Button>
          </div>
        ) : null}
      </div>

      {errors.length ? (
        <div role="alert" className="space-y-0.5 text-xs text-red-600">
          {errors.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Las fotos son del producto: se ven igual en todas sus variantes.
        {canEdit ? " «Quitar» saca la foto del live; la ✕ de la galería la elimina del producto." : ""}
        {canEdit ? " Una foto subida aquí queda en la galería del producto (JPG, PNG o WebP de hasta 5 MB)." : ""}
      </p>
      {!content.data.canEdit ? (
        <p className="text-xs text-muted-foreground">Solo el Administrador u Operaciones pueden cambiar las fotos del live.</p>
      ) : null}
    </section>
  );
}
