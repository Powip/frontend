"use client";
import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { crmError } from "@/services/crmService";
import { useRvConfig, useRvMaterials, useSaveRvConfig } from "@/hooks/useCrmRompeVisto";
import type { StoreProduct } from "@/types/crmStoreProducts";
import type { RvConfig, RvSender } from "@/types/crmRompeVisto";
import { formatMoney, NATIVE_SELECT_CLASS } from "./format";
import {
  RV_DEFAULT_MESSAGES,
  RV_KIND_ICON,
  RV_KIND_LABEL,
  RV_MAX_STEPS,
  RV_PLACEHOLDERS,
  RV_SENDER_LABEL,
  renderRvText,
  rvStepsError,
} from "./rompeVistoLib";

interface StepForm {
  afterHours: number;
  price: number;
  minPrice: number | null;
  freeShipping: boolean;
  giftProductId: string;
  validHours: number;
  materialId: string;
  message: string;
}

interface Form {
  active: boolean;
  sender: RvSender;
  canEditMessage: boolean;
  canEditMedia: boolean;
  canLowerPrice: boolean;
  steps: StepForm[];
}

function toForm(c: RvConfig): Form {
  return {
    active: c.active,
    sender: c.sender,
    canEditMessage: c.canEditMessage,
    canEditMedia: c.canEditMedia,
    canLowerPrice: c.canLowerPrice,
    steps: c.steps.map((s) => ({
      afterHours: s.afterHours,
      price: s.price,
      minPrice: s.minPrice,
      freeShipping: s.freeShipping,
      giftProductId: s.giftProductId ?? "",
      validHours: s.validHours,
      materialId: s.material?.id ?? "",
      message: s.message,
    })),
  };
}

/** Pestaña «Rompe visto» del producto (v16, 17.3). Solo el administrador la cambia. */
export default function RompeVistoConfigDialog({
  product,
  others,
  canEdit,
  onClose,
}: {
  product: StoreProduct;
  others: StoreProduct[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const q = useRvConfig(product.id);
  const materials = useRvMaterials(product.id);
  const save = useSaveRvConfig(product.id);
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => {
    if (q.data && !form) setForm(toForm(q.data));
  }, [q.data, form]);
  const name = product.name ?? "Producto";
  const base = product.salePrice;
  const gifts = others.filter((o) => o.id !== product.id && o.inCatalog);
  const giftName = (id: string) => gifts.find((g) => g.productId === id)?.name ?? null;

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setStep = (i: number, patch: Partial<StepForm>) =>
    setForm((f) => (f ? { ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : f));
  const addStep = () =>
    setForm((f) => {
      if (!f || f.steps.length >= RV_MAX_STEPS) return f;
      const prev = f.steps[f.steps.length - 1];
      const prevPrice = prev?.price ?? base ?? 0;
      const step: StepForm = {
        afterHours: prev ? prev.afterHours + 12 : 12,
        price: Math.max(1, Math.round(prevPrice * 0.9)),
        minPrice: null,
        freeShipping: false,
        giftProductId: "",
        validHours: 12,
        materialId: "",
        message: RV_DEFAULT_MESSAGES[f.steps.length] ?? RV_DEFAULT_MESSAGES[0],
      };
      return { ...f, steps: [...f.steps, step] };
    });

  const error = form ? rvStepsError(form.steps, base, form.canLowerPrice) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form || error) return;
    try {
      await save.mutateAsync({
        active: form.active,
        sender: form.sender,
        canEditMessage: form.canEditMessage,
        canEditMedia: form.canEditMedia,
        canLowerPrice: form.canLowerPrice,
        steps: form.steps.map((s) => ({
          afterHours: s.afterHours,
          price: s.price,
          minPrice: form.canLowerPrice ? s.minPrice : null,
          freeShipping: s.freeShipping,
          giftProductId: s.giftProductId || null,
          validHours: s.validHours,
          materialId: s.materialId || null,
          message: s.message.trim(),
        })),
      });
      toast.success("Rompe visto guardado.");
      onClose();
    } catch (err) {
      toast.error(crmError(err).message);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Rompe visto · {name}</DialogTitle>
          <DialogDescription>
            Descuentos para el cliente que deja el precio en visto. Hasta {RV_MAX_STEPS}, cada uno mejor que el anterior,
            con foto, video o audio. Precio de venta hoy: <b>{base === null ? "sin precio" : formatMoney(base)}</b>.
          </DialogDescription>
        </DialogHeader>
        {q.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Cargando rompe visto" />}
        {q.isError && <p className="text-sm text-red-600">{crmError(q.error).message}</p>}
        {form && (
          <form className="space-y-4" onSubmit={submit}>
            <fieldset disabled={!canEdit} className="space-y-4">
              {!canEdit && (
                <p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">Solo el administrador lo cambia.</p>
              )}
              <div className="flex items-center justify-between gap-3 rounded-md border p-2.5">
                <Label htmlFor="rv-activo" className="font-semibold">
                  Rompe visto activo para este producto
                </Label>
                <Switch id="rv-activo" checked={form.active} onCheckedChange={(v) => set("active", v)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rv-quien">Quién lo envía</Label>
                <select
                  id="rv-quien"
                  className={NATIVE_SELECT_CLASS}
                  value={form.sender}
                  onChange={(e) => set("sender", e.target.value as RvSender)}
                >
                  {(Object.keys(RV_SENDER_LABEL) as RvSender[]).map((k) => (
                    <option key={k} value={k}>
                      {RV_SENDER_LABEL[k]}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  A cada vendedora le aparece en «Rompe vistos» y en el chat cuando le toca enviarlo. Pau todavía no lo
                  envía solo: por ahora siempre lo envía una persona.
                </p>
              </div>
              <div className="space-y-1">
                <span className="text-sm font-medium">Al enviar, la vendedora puede</span>
                <div className="flex flex-wrap gap-4 text-sm">
                  {(
                    [
                      ["canEditMessage", "Cambiar el mensaje"],
                      ["canEditMedia", "Cambiar el adjunto"],
                      ["canLowerPrice", "Bajar el precio hasta el mínimo"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2">
                      <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              {form.steps.map((s, i) => {
                const prev = i ? form.steps[i - 1].price : base;
                const preview = renderRvText(s.message, {
                  customerName: "Teresa",
                  productName: name,
                  price: s.price,
                  freeShipping: s.freeShipping,
                  giftName: s.giftProductId ? giftName(s.giftProductId) : null,
                  validHours: s.validHours,
                });
                const media = (materials.data ?? []).find((m) => m.id === s.materialId);
                return (
                  <div key={i} className="space-y-2 rounded-md border p-3" data-testid="rv-step">
                    <div className="flex items-center justify-between">
                      <b className="text-sm">Descuento {i + 1}</b>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Quitar descuento ${i + 1}`}
                        onClick={() => set("steps", form.steps.filter((_, j) => j !== i))}
                      >
                        <X />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Field label="Después de (h)" id={`rv-h-${i}`}>
                        <Input
                          id={`rv-h-${i}`}
                          type="number"
                          min={1}
                          max={168}
                          value={s.afterHours}
                          onChange={(e) => setStep(i, { afterHours: Number(e.target.value) })}
                        />
                      </Field>
                      <Field label="Precio (S/)" id={`rv-p-${i}`}>
                        <Input
                          id={`rv-p-${i}`}
                          type="number"
                          min={1}
                          step="0.01"
                          value={s.price}
                          onChange={(e) => setStep(i, { price: Number(e.target.value) })}
                        />
                      </Field>
                      {form.canLowerPrice && (
                        <Field label="Precio mínimo (S/)" id={`rv-min-${i}`}>
                          <Input
                            id={`rv-min-${i}`}
                            type="number"
                            min={1}
                            step="0.01"
                            value={s.minPrice ?? s.price}
                            onChange={(e) => setStep(i, { minPrice: Number(e.target.value) })}
                          />
                        </Field>
                      )}
                      <Field label="Vigencia (h)" id={`rv-v-${i}`}>
                        <Input
                          id={`rv-v-${i}`}
                          type="number"
                          min={1}
                          max={72}
                          value={s.validHours}
                          onChange={(e) => setStep(i, { validHours: Number(e.target.value) })}
                        />
                      </Field>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={s.freeShipping}
                          onChange={(e) => setStep(i, { freeShipping: e.target.checked })}
                        />
                        Envío gratis
                      </label>
                      <Field label="Regalo" id={`rv-g-${i}`}>
                        <select
                          id={`rv-g-${i}`}
                          className={NATIVE_SELECT_CLASS}
                          value={s.giftProductId}
                          onChange={(e) => setStep(i, { giftProductId: e.target.value })}
                        >
                          <option value="">Sin regalo</option>
                          {gifts.map((g) => (
                            <option key={g.id} value={g.productId}>
                              {g.name ?? "Producto"}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Adjunto" id={`rv-m-${i}`}>
                        <select
                          id={`rv-m-${i}`}
                          className={NATIVE_SELECT_CLASS}
                          value={s.materialId}
                          onChange={(e) => setStep(i, { materialId: e.target.value })}
                        >
                          <option value="">Sin adjunto</option>
                          {(materials.data ?? []).map((m) => (
                            <option key={m.id} value={m.id}>
                              {RV_KIND_ICON[m.kind] ?? "📎"} {RV_KIND_LABEL[m.kind] ?? m.kind} · {m.title}
                              {m.sheetName ? "" : " (general)"}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <Field label={`Mensaje (${RV_PLACEHOLDERS})`} id={`rv-t-${i}`}>
                      <Textarea
                        id={`rv-t-${i}`}
                        rows={2}
                        maxLength={1000}
                        value={s.message}
                        onChange={(e) => setStep(i, { message: e.target.value })}
                      />
                    </Field>
                    <p className="text-xs text-muted-foreground">
                      Vista previa: {media ? `${RV_KIND_ICON[media.kind] ?? "📎"} ${media.title} + ` : ""}«{preview}»
                    </p>
                    <p className="text-xs">
                      {prev !== null && s.price >= prev && (
                        <span className="text-red-600">Debe ser menor que {formatMoney(prev)} · </span>
                      )}
                      {i > 0 && s.afterHours <= form.steps[i - 1].afterHours && (
                        <span className="text-red-600">Debe salir después del descuento {i} · </span>
                      )}
                      {s.afterHours > 24 && (
                        <span className="text-amber-700">
                          Sale después de 24 h: WhatsApp pide plantilla de marketing si el cliente no escribió.
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}
              {form.steps.length < RV_MAX_STEPS ? (
                <Button type="button" size="sm" variant="outline" onClick={addStep}>
                  <Plus /> Agregar descuento ({form.steps.length}/{RV_MAX_STEPS})
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">Máximo {RV_MAX_STEPS} descuentos.</p>
              )}
              <p className="text-xs text-muted-foreground">
                Fotos, videos y audios salen del material de venta publicado de este producto (Guion) o del material
                general.
              </p>
              {error && (
                <p className="text-sm text-red-600" role="alert">
                  {error}
                </p>
              )}
            </fieldset>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {canEdit ? "Cancelar" : "Cerrar"}
              </Button>
              {canEdit && (
                <Button type="submit" disabled={save.isPending || !!error}>
                  {save.isPending && <Loader2 className="animate-spin" />} Guardar rompe visto
                </Button>
              )}
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
    </div>
  );
}
