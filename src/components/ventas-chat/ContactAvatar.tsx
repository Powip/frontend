"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { getContactPhoto } from "@/services/crmService";
import { initials } from "./conversationWait";

/**
 * Fotos ya bajadas (una por URL con versión). La lista de chats se vuelve a pintar seguido; sin esto cada
 * pintado repetiría la petición y la foto parpadearía. Se guardan pocas: las más viejas se sueltan.
 */
const MAX_CACHED = 300;
const cache = new Map<string, Promise<string>>();

function loadPhoto(photoUrl: string): Promise<string> {
  const cached = cache.get(photoUrl);
  if (cached) return cached;
  const pending = getContactPhoto(photoUrl).then((blob) => URL.createObjectURL(blob));
  // Si falla no se guarda: el próximo pintado lo vuelve a intentar.
  pending.catch(() => cache.delete(photoUrl));
  cache.set(photoUrl, pending);
  if (cache.size > MAX_CACHED) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined && oldest !== photoUrl) {
      cache.get(oldest)?.then((url) => URL.revokeObjectURL(url)).catch(() => undefined);
      cache.delete(oldest);
    }
  }
  return pending;
}

/** Solo para las pruebas: vacía la memoria de fotos. */
export function clearContactPhotoCache() {
  cache.clear();
}

/**
 * Círculo del contacto: su foto (Messenger/Instagram) y, mientras carga, si no tiene o si falla, sus iniciales
 * como siempre. Mismo tamaño y colores que el círculo de iniciales que ya había.
 */
export function ContactAvatar({
  photoUrl,
  label,
  className,
}: {
  photoUrl?: string | null;
  label: string;
  className?: string;
}) {
  const [loaded, setLoaded] = useState<{ source: string; url: string } | null>(null);

  useEffect(() => {
    if (!photoUrl) return;
    let alive = true;
    loadPhoto(photoUrl)
      .then((url) => alive && setLoaded({ source: photoUrl, url }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [photoUrl]);

  const src = photoUrl && loaded?.source === photoUrl ? loaded.url : null;
  return (
    <span
      aria-hidden
      data-testid="contact-avatar"
      data-photo={src ? "yes" : "no"}
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-100 font-semibold text-teal-800 dark:bg-teal-900 dark:text-teal-100",
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        initials(label)
      )}
    </span>
  );
}
