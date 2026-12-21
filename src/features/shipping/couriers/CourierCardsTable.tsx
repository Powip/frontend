"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Edit,
  FileText,
  Mail,
  Phone,
  Plus,
  Tag,
  Trash2,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import GuideDetailsModal from "@/components/modals/GuideDetailsModal";
import { createCourier, deleteCourier, fetchCourierGuides, updateCourier, type ShippingGuide } from "@/services/courierService";
import { sizeLabel } from "@/lib/order-labels/sizes";
import type { LabelTemplatesResponse } from "@/lib/order-labels/types";
import { listCourierCards, shippingErrorMessage } from "../shippingService";
import type { CourierCard, CourierCardList } from "../types";
import CourierCardDrawer, { type CourierCardTab } from "./CourierCardDrawer";

/**
 * FEAT-39 — couriers y lo que te cobra cada uno (Configuración › Couriers). Lo que se cobra al cliente va por canal,
 * en la pestaña Envíos. Los marcados como marketplace no se listan.
 */
const STATUS_VARIANTS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  CREADA: "secondary",
  ASIGNADA: "default",
  EN_RUTA: "default",
  ENTREGADA: "outline",
  FALLIDA: "destructive",
  CANCELADA: "destructive",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * FEAT-40 F5 — columnas «Etiqueta», «Tamaño» y «Requeridos» (como el mockup): qué plantilla de despacho usa el courier
 * (variante propia o la General), su papel y cuántos campos son requeridos en la plantilla efectiva. Un courier
 * inactivo no tiene etiqueta que mostrar: «—» en las tres.
 */
function LabelCells({
  courier,
  labelTemplates,
}: {
  courier: CourierCard;
  labelTemplates: LabelTemplatesResponse;
}) {
  if (!courier.isActive) {
    return (
      <>
        <td className="px-3 py-2">—</td>
        <td className="px-3 py-2">—</td>
        <td className="px-3 py-2">—</td>
      </>
    );
  }
  const { general, variants } = labelTemplates.despacho;
  const variant = variants.find((v) => v.courier_id === courier.id);
  const effective = variant ?? general;
  const required = Object.values(effective.config.required ?? {}).reduce(
    (sum, fields) => sum + fields.length,
    0,
  );
  return (
    <>
      <td className="px-3 py-2">
        {variant ? (
          <Badge
            variant="outline"
            className="border-teal-300 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-400"
          >
            Variante propia
          </Badge>
        ) : (
          <Badge variant="outline" className="border-border bg-muted/40 text-muted-foreground">
            Usa General
          </Badge>
        )}
      </td>
      <td className="px-3 py-2 whitespace-nowrap">{sizeLabel(effective, labelTemplates.paper_sizes)}</td>
      <td className="px-3 py-2 whitespace-nowrap">
        {required > 0 ? plural(required, "campo requerido", "campos requeridos") : "—"}
      </td>
    </>
  );
}

export default function CourierCardsTable({
  companyId,
  onGoToZones,
  initialCourierId,
  labelTemplates,
  canEditLabels = false,
}: {
  companyId: string;
  onGoToZones?: () => void;
  /** Abre la ficha de este courier al entrar (enlace `?courier=<id>`). */
  initialCourierId?: string | null;
  /** FEAT-40 F5 — plantillas de etiquetas de la empresa. Sin ellas (cargando o con error), la tabla no muestra las columnas de etiqueta. */
  labelTemplates?: LabelTemplatesResponse;
  /** FEAT-40 F5 — ofrece «Configurar etiqueta» (el editor es solo de administradores). */
  canEditLabels?: boolean;
}) {
  const [data, setData] = useState<CourierCardList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMarketplace, setShowMarketplace] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [guides, setGuides] = useState<Record<string, ShippingGuide[] | "loading" | "error">>({});
  const [drawer, setDrawer] = useState<{ courierId: string; tab: CourierCardTab } | null>(null);
  const [creating, setCreating] = useState<{ name: string; phone: string; email: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<CourierCard | null>(null);
  const [guideId, setGuideId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setData(await listCourierCards(companyId, signal));
        setError(null);
      } catch (err) {
        if (!signal?.aborted) setError(shippingErrorMessage(err, "No se pudieron cargar los couriers"));
      }
    },
    [companyId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (initialCourierId) setDrawer({ courierId: initialCourierId, tab: "tarifa" });
  }, [initialCourierId]);

  const loadGuides = async (courierId: string) => {
    setGuides((all) => ({ ...all, [courierId]: "loading" }));
    try {
      const list = await fetchCourierGuides(courierId);
      setGuides((all) => ({ ...all, [courierId]: list }));
    } catch {
      setGuides((all) => ({ ...all, [courierId]: "error" }));
    }
  };

  const toggle = (courierId: string) => {
    const next = new Set(expanded);
    if (next.has(courierId)) next.delete(courierId);
    else {
      next.add(courierId);
      if (!guides[courierId] || guides[courierId] === "error") void loadGuides(courierId);
    }
    setExpanded(next);
  };

  const create = async () => {
    if (!creating) return;
    const name = creating.name.trim();
    if (!name) return setError("El nombre es obligatorio");
    setSaving(true);
    setError(null);
    try {
      const courier = await createCourier({ name, phone: creating.phone.trim(), email: creating.email.trim(), companyId });
      setCreating(null);
      await load();
      setDrawer({ courierId: courier.id, tab: "tarifa" });
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo crear el courier"));
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (courier: CourierCard) => {
    setToDelete(null);
    try {
      await deleteCourier(courier.id);
      await load();
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo desactivar el courier"));
    }
  };

  const reactivate = async (courier: CourierCard) => {
    setError(null);
    try {
      await updateCourier(courier.id, { isActive: true });
      await load();
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo reactivar el courier"));
    }
  };

  // Crear, desactivar y reactivar couriers: Administrador y Operaciones, o permiso de tarifas (lo dice ms-courier).
  const canManage = !!data?.capabilities.canManage;
  const all = data?.couriers ?? [];
  const marketplace = all.filter((courier) => courier.profile.courierClass === "MARKETPLACE");
  const listed = showMarketplace ? all : all.filter((courier) => courier.profile.courierClass !== "MARKETPLACE");
  const labelColumn = labelTemplates ?? null;
  const withoutTariff = listed.filter((courier) => courier.isActive && !courier.hasTariff && courier.profile.courierClass !== "MARKETPLACE");

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Truck className="size-5" aria-hidden />
              Couriers y tarifas
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Aquí registras lo que te cobra cada courier. Lo que tú cobras al cliente se configura por canal en la pestaña
              Envíos.
            </p>
          </div>
          {canManage && (
            <Button onClick={() => setCreating({ name: "", phone: "", email: "" })} className="gap-2">
              <Plus className="size-4" aria-hidden />
              Nuevo Courier
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}
          {withoutTariff.length > 0 && (
            <div className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {plural(withoutTariff.length, "courier sin tarifa", "couriers sin tarifa")}:{" "}
                {withoutTariff
                  .slice(0, 4)
                  .map((courier) => courier.name)
                  .join(", ")}
                {withoutTariff.length > 4 ? "…" : ""}. POWIP no puede estimar tu costo.
              </span>
            </div>
          )}
          {!data && !error ? (
            <p className="py-8 text-center text-muted-foreground">Cargando couriers…</p>
          ) : listed.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">No tienes couriers registrados.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-2 py-2" />
                    <th className="px-3 py-2 font-medium">Nombre</th>
                    <th className="px-3 py-2 font-medium">Conexión</th>
                    <th className="px-3 py-2 font-medium">Tarifa que te cobra</th>
                    <th className="px-3 py-2 font-medium">Contacto</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                    {labelColumn && (
                      <>
                        <th className="px-3 py-2 font-medium">Etiqueta</th>
                        <th className="px-3 py-2 font-medium">Tamaño</th>
                        <th className="px-3 py-2 font-medium">Requeridos</th>
                      </>
                    )}
                    <th className="px-3 py-2 text-right font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((courier) => {
                    const open = expanded.has(courier.id);
                    const courierGuides = guides[courier.id];
                    // El enlace «Configurar etiqueta»: con la columna de etiquetas, permiso y un courier propio y activo.
                    const canConfigureLabel = labelColumn && canEditLabels && courier.isActive && courier.profile.courierClass !== "MARKETPLACE";
                    return (
                      <Fragment key={courier.id}>
                        <tr aria-label={courier.name} className={`border-t ${courier.isActive ? "" : "opacity-60"}`}>
                          <td className="px-2 py-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Guías de ${courier.name}`}
                              aria-expanded={open}
                              onClick={() => toggle(courier.id)}
                            >
                              {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                            </Button>
                          </td>
                          <td className="px-3 py-2">
                            <span className="block font-medium">{courier.name}</span>
                            <span className="text-xs text-muted-foreground">ID: {courier.id.slice(0, 8)}</span>
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={courier.profile.integration ? "default" : "outline"}>
                              {courier.profile.integration ? "API integrada" : "Manual"}
                            </Badge>
                          </td>
                          <td className={`px-3 py-2 ${courier.hasTariff ? "" : "text-amber-700 dark:text-amber-400"}`}>{courier.tariffSummary}</td>
                          <td className="px-3 py-2 text-xs">
                            {courier.phone && (
                              <span className="flex items-center gap-1">
                                <Phone className="size-3" aria-hidden /> {courier.phone}
                              </span>
                            )}
                            {courier.email && (
                              <span className="flex items-center gap-1">
                                <Mail className="size-3" aria-hidden /> {courier.email}
                              </span>
                            )}
                            {!courier.phone && !courier.email && "—"}
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={courier.isActive ? "default" : "destructive"}>{courier.isActive ? "Activo" : "Inactivo"}</Badge>
                          </td>
                          {labelColumn && <LabelCells courier={courier} labelTemplates={labelColumn} />}
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <Button variant="outline" size="sm" onClick={() => setDrawer({ courierId: courier.id, tab: "tarifa" })}>
                              {courier.hasTariff ? "Ver tarifa" : "Configurar tarifa"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Editar ${courier.name}`}
                              onClick={() => setDrawer({ courierId: courier.id, tab: "datos" })}
                            >
                              <Edit className="size-4" />
                            </Button>
                            {canConfigureLabel && (
                              <Button asChild variant="ghost" size="sm">
                                <Link
                                  href={`/configuracion/etiquetas?tab=despacho&courier=${encodeURIComponent(courier.id)}`}
                                  aria-label={`Configurar etiqueta de ${courier.name}`}
                                >
                                  <Tag className="size-4" aria-hidden />
                                  Configurar etiqueta
                                </Link>
                              </Button>
                            )}
                            {canManage && courier.isActive && (
                              <Button variant="ghost" size="icon" aria-label={`Desactivar ${courier.name}`} onClick={() => setToDelete(courier)}>
                                <Trash2 className="size-4 text-red-500 dark:text-red-400" />
                              </Button>
                            )}
                            {canManage && !courier.isActive && (
                              <Button variant="ghost" size="sm" aria-label={`Reactivar ${courier.name}`} onClick={() => void reactivate(courier)}>
                                Reactivar
                              </Button>
                            )}
                          </td>
                        </tr>
                        {open && (
                          <tr>
                            <td colSpan={labelColumn ? 10 : 7} className="bg-muted/30 px-12 py-3">
                              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                                <FileText className="size-4" aria-hidden /> Guías de envío asignadas
                              </h4>
                              {courierGuides === "loading" || courierGuides === undefined ? (
                                <p className="text-sm text-muted-foreground">Cargando guías…</p>
                              ) : courierGuides === "error" ? (
                                <p className="text-sm text-red-700 dark:text-red-400">No se pudieron cargar las guías.</p>
                              ) : courierGuides.length === 0 ? (
                                <p className="text-sm italic text-muted-foreground">No hay guías registradas para este courier.</p>
                              ) : (
                                <ul className="divide-y rounded-md border bg-background text-xs">
                                  {courierGuides.map((guide) => (
                                    <li key={guide.id}>
                                      <button
                                        type="button"
                                        className="flex w-full items-center gap-4 px-3 py-2 text-left hover:bg-muted/40"
                                        onClick={() => setGuideId(guide.id)}
                                      >
                                        <span className="font-medium text-primary">{guide.guideNumber}</span>
                                        <span>{new Date(guide.created_at).toLocaleDateString("es-PE")}</span>
                                        <Badge variant={STATUS_VARIANTS[guide.status] || "default"} className="h-5 px-1.5 py-0 text-[10px]">
                                          {guide.status}
                                        </Badge>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {marketplace.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {plural(marketplace.length, "marcado como marketplace", "marcados como marketplace")} (no aparecen en la lista).{" "}
              <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => setShowMarketplace(!showMarketplace)}>
                {showMarketplace ? "Ocultar" : "Mostrar"}
              </button>
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!creating} onOpenChange={(open) => !open && setCreating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo courier</DialogTitle>
          </DialogHeader>
          {creating && (
            <div className="space-y-3">
              {(
                [
                  ["name", "Nombre / Razón social", "Ej. Juan Pérez o Courier Express"],
                  ["phone", "Teléfono", "999 999 999"],
                  ["email", "Email", "courier@ejemplo.com"],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`new-courier-${key}`}>{label}</Label>
                  <Input
                    id={`new-courier-${key}`}
                    autoComplete="off"
                    type={key === "email" ? "email" : "text"}
                    placeholder={placeholder}
                    value={creating[key]}
                    onChange={(event) => setCreating({ ...creating, [key]: event.target.value })}
                  />
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Después de crearlo se abre su ficha para cargar la tarifa.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={() => void create()} disabled={saving || !creating?.name.trim()}>
              Crear courier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar a {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Deja de aparecer para nuevas guías. Su historial y sus liquidaciones quedan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => toDelete && void deactivate(toDelete)}>Sí, desactivar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CourierCardDrawer
        companyId={companyId}
        courierId={drawer?.courierId ?? null}
        initialTab={drawer?.tab}
        open={!!drawer}
        onOpenChange={(open) => !open && setDrawer(null)}
        onChanged={() => void load()}
        onGoToZones={onGoToZones}
      />

      <GuideDetailsModal
        open={!!guideId}
        onClose={() => setGuideId(null)}
        guideId={guideId ?? undefined}
        onGuideUpdated={() => expanded.forEach((courierId) => void loadGuides(courierId))}
        isCourierView
      />
    </div>
  );
}
