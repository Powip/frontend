"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { deliveryLinkError } from "@/services/deliveryLinksService";
import {
  type DeliveryPhotoStatus,
  isPhotoNotRequired,
  uploadStoreDeliveryPhoto,
} from "@/services/deliveryReviewService";

interface DeliveryPhotoStateProps {
  linkId: string;
  orderId: string;
  orderNumber: string;
  photo?: DeliveryPhotoStatus;
  /** Una entrega ya revisada no admite otra foto. */
  canUpload?: boolean;
}

/** Qué pasó con la foto de la entrega cuando no está, y «Subir la que mandó por WhatsApp». */
export function DeliveryPhotoState({
  linkId,
  orderId,
  orderNumber,
  photo,
  canUpload = true,
}: DeliveryPhotoStateProps) {
  const queryClient = useQueryClient();
  // Misma clave al reintentar la misma foto: el servidor no la guarda dos veces.
  const attempt = useRef<{ file: File; key: string } | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const same = attempt.current;
      const isSame =
        same &&
        same.file.name === file.name &&
        same.file.size === file.size &&
        same.file.lastModified === file.lastModified;
      const key = isSame ? same.key : crypto.randomUUID();
      attempt.current = { file, key };
      return uploadStoreDeliveryPhoto(linkId, orderId, file, key);
    },
    onSuccess: () => {
      toast.success(`${orderNumber}: foto guardada.`);
      for (const queryKey of [
        ["delivery-review"],
        ["delivery-reviews"],
        ["delivery-photo-failures"],
      ])
        void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => toast.error(deliveryLinkError(error, "No se pudo subir la foto.")),
  });

  if (!photo || photo.state === "OK") return null;
  if (isPhotoNotRequired(photo))
    return (
      <p className="text-xs text-muted-foreground" data-testid="delivery-photo-state">
        Sin foto: la tienda no la pide en esta entrega.
      </p>
    );
  return (
    <div className="space-y-1.5 text-xs" data-testid="delivery-photo-state">
      <p className="text-amber-800 dark:text-amber-300">
        {photo.state === "PENDING"
          ? "Foto en camino: el repartidor está sin señal"
          : photo.reason
            ? `Sin foto: ${photo.reason}`
            : "Sin foto"}
      </p>
      {canUpload && (
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
          {upload.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          Subir la que mandó por WhatsApp
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={upload.isPending}
            aria-label={`Subir foto de ${orderNumber}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload.mutate(file);
            }}
          />
        </label>
      )}
    </div>
  );
}
