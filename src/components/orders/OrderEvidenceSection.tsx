"use client";

import axios from "axios";
import { Camera, Loader2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface OrderEvidence {
  id: string;
  orderId: string;
  /** DELIVERY*: fotos del repartidor. PAYMENT: comprobante de Yape/Plin que subió al cobrar. */
  type: "PREPARATION" | "DISPATCH" | "DELIVERY" | "DELIVERY_FAILED" | "PAYMENT";
  /** Entrega: revisión de la tienda. Comprobante: Finanzas. Null o ausente: no se valida. */
  status?: "PENDING" | "APPROVED" | "REJECTED" | null;
  url: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  uploadedByEmail: string;
  createdAt: string;
}

const MAX_FILES = 10;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const GROUPS: { key: string; title: string; types: OrderEvidence["type"][] }[] = [
  { key: "despacho", title: "Fotos del despacho", types: ["PREPARATION", "DISPATCH"] },
  { key: "entrega", title: "Fotos de la entrega", types: ["DELIVERY"] },
  { key: "intento", title: "No se pudo entregar", types: ["DELIVERY_FAILED"] },
  { key: "pago", title: "Comprobantes de pago", types: ["PAYMENT"] },
];

const STATUS = {
  PENDING: {
    delivery: "Por validar",
    payment: "Por validar en Finanzas",
    className: "bg-amber-100 text-amber-800",
  },
  APPROVED: {
    delivery: "Validada",
    payment: "Validado por Finanzas",
    className: "bg-green-100 text-green-800",
  },
  REJECTED: {
    delivery: "No conforme",
    payment: "Rechazado por Finanzas",
    className: "bg-red-100 text-red-700",
  },
} as const;

/** Un comprobante no tiene nombre de archivo propio: se muestra el medio de pago. */
const evidenceName = (item: OrderEvidence) =>
  item.type === "PAYMENT" ? `Pago ${item.originalName.toLowerCase()}` : item.originalName;

function EvidenceCard({ item, onOpen }: { item: OrderEvidence; onOpen: () => void }) {
  const status = item.status ? STATUS[item.status] : null;
  const name = evidenceName(item);
  return (
    <button
      type="button"
      className="overflow-hidden rounded-md border bg-muted text-left transition hover:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
      onClick={onOpen}
      aria-label={`Ver evidencia ${name}`}
    >
      {/* URL firmada y host configurable: <img> evita acoplarla a la
          lista estática de dominios de next/image. */}
      {/* biome-ignore lint/performance/noImgElement: la URL firmada usa un host configurable */}
      <img
        src={item.url}
        alt={`Evidencia de despacho: ${name}`}
        className="aspect-square w-full object-cover"
      />
      <span className="block truncate px-2 pt-2 text-xs font-medium">{name}</span>
      <span className="block px-2 pb-2 text-[10px] text-muted-foreground">
        {new Date(item.createdAt).toLocaleString("es-PE")}
      </span>
      {status && (
        <span
          className={`mx-2 mb-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.className}`}
        >
          {item.type === "PAYMENT" ? status.payment : status.delivery}
        </span>
      )}
    </button>
  );
}

interface Props {
  orderId: string;
  canUpload?: boolean;
  accessToken?: string;
}

export function OrderEvidenceSection({ orderId, canUpload = false, accessToken }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const requestSequence = useRef(0);
  const uploadSequence = useRef(0);
  const activeOrderId = useRef(orderId);
  activeOrderId.current = orderId;
  const [evidence, setEvidence] = useState<OrderEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<OrderEvidence | null>(null);

  const fetchEvidence = useCallback(async () => {
    const requestId = ++requestSequence.current;
    if (!orderId || !accessToken) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const response = await axios.get<OrderEvidence[]>(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}/evidence`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (requestId === requestSequence.current) {
        setEvidence(Array.isArray(response.data) ? response.data : []);
      }
    } catch (error) {
      if (requestId === requestSequence.current) {
        console.error("Error cargando evidencia del pedido", error);
        toast.error("No se pudo cargar la evidencia de despacho");
      }
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
      }
    }
  }, [accessToken, orderId]);

  useEffect(() => {
    setEvidence([]);
    setPreview(null);
    setUploading(false);
    fetchEvidence();
    return () => {
      requestSequence.current += 1;
      uploadSequence.current += 1;
    };
  }, [fetchEvidence]);

  // Los comprobantes son pagos: no cuentan en el tope de fotos del pedido.
  const storedCount = evidence.filter((item) => item.type !== "PAYMENT").length;
  const found = GROUPS.map((group) => ({
    ...group,
    items: evidence.filter((item) => group.types.includes(item.type)),
  })).filter((group) => group.items.length > 0);
  // Con solo fotos del despacho se ve como siempre, sin subtítulo.
  const groups =
    found.length === 1 && found[0].key === "despacho" ? [{ ...found[0], title: "" }] : found;

  const handleFiles = async (selected: FileList | null) => {
    const files = Array.from(selected ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (files.length === 0) return;

    if (!accessToken) {
      toast.error("Tu sesión expiró. Vuelve a iniciar sesión para adjuntar fotos");
      return;
    }

    if (storedCount + files.length > MAX_FILES) {
      toast.error(`El pedido admite como máximo ${MAX_FILES} evidencias`);
      return;
    }

    const invalidType = files.find((file) => !ALLOWED_MIME_TYPES.has(file.type));
    if (invalidType) {
      toast.error("Usa imágenes JPEG, PNG o WebP");
      return;
    }

    const oversized = files.find((file) => file.size > MAX_FILE_SIZE_BYTES);
    if (oversized) {
      toast.error("Cada imagen debe pesar como máximo 5 MB");
      return;
    }

    const formData = new FormData();
    files.forEach((file) => {
      formData.append("files", file);
    });
    formData.append("type", "DISPATCH");
    const uploadRequestId = ++uploadSequence.current;
    const uploadOrderId = orderId;

    try {
      setUploading(true);
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${uploadOrderId}/evidence`,
        formData,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (uploadRequestId !== uploadSequence.current || uploadOrderId !== activeOrderId.current) {
        return;
      }
      toast.success(
        files.length === 1 ? "Evidencia adjuntada" : `${files.length} evidencias adjuntadas`,
      );
      await fetchEvidence();
    } catch (error: unknown) {
      if (uploadRequestId === uploadSequence.current && uploadOrderId === activeOrderId.current) {
        const responseMessage = axios.isAxiosError<{ message?: string }>(error)
          ? error.response?.data?.message
          : undefined;
        toast.error(responseMessage || "No se pudo adjuntar la evidencia");
      }
    } finally {
      if (uploadRequestId === uploadSequence.current) {
        setUploading(false);
      }
    }
  };

  return (
    <section className="rounded-lg border border-border px-3 py-2">
      {/* Encabezado compacto en una fila; en pantallas angostas el botón baja
          a una segunda fila (flex-wrap) en vez de desbordar. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" /> Evidencia de despacho
          </h3>
          {loading ? (
            <span role="status" className="flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Cargando evidencia...
            </span>
          ) : (
            evidence.length === 0 && (
              <span className="text-xs text-muted-foreground">Sin fotografías</span>
            )
          )}
        </div>

        {canUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              multiple
              aria-label="Tomar o subir fotos de evidencia"
              onChange={(event) => handleFiles(event.target.files)}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={!accessToken || uploading || storedCount >= MAX_FILES}
            >
              {uploading ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-1.5 h-4 w-4" />
              )}
              {uploading ? "Subiendo..." : "Tomar o subir fotos"}
            </Button>
          </>
        )}
      </div>

      {!loading && evidence.length > 0 && (
        <div className="mt-2 space-y-3">
          {groups.map((group) => (
            <div key={group.key}>
              {group.title && (
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">{group.title}</p>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {group.items.map((item) => (
                  <EvidenceCard key={item.id} item={item} onOpen={() => setPreview(item)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Evidencia de despacho</DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="space-y-2">
              {/* biome-ignore lint/performance/noImgElement: la URL firmada usa un host configurable */}
              <img
                src={preview.url}
                alt={`Evidencia de despacho: ${evidenceName(preview)}`}
                className="max-h-[70vh] w-full rounded-md object-contain"
              />
              <p className="text-xs text-muted-foreground">
                Subida por {preview.uploadedByEmail} el{" "}
                {new Date(preview.createdAt).toLocaleString("es-PE")}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
