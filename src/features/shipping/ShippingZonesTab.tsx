"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPinned, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import DistrictMultiSelect from "./DistrictMultiSelect";
import {
  createShippingZone,
  deleteShippingZone,
  listShippingZones,
  shippingErrorMessage,
  updateShippingZone,
} from "./shippingService";
import type { ShippingZone, ShippingZoneList } from "./types";
import { allDistricts, regionOf } from "./ubigeo";

/**
 * FEAT-39 — zonas de envío de la empresa (Configuración › Zonas de envío): grupos de distritos con nombre que después
 * usan las tarifas «por zonas» de cada courier. Un distrito está en una sola zona.
 */
const METRO_KEYS = allDistricts()
  .filter((d) => regionOf(d.department, d.province) !== "PROVINCIA")
  .map((d) => d.key);

interface Editor {
  zoneId: string | null;
  name: string;
  keys: string[];
}

function preview(zone: ShippingZone): string {
  const names = zone.districts.slice(0, 3).map((d) => d.district);
  return zone.districts.length > 3 ? `${names.join(", ")}…` : names.join(", ");
}

export default function ShippingZonesTab({ companyId }: { companyId: string }) {
  const [data, setData] = useState<ShippingZoneList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ShippingZone | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});

  const apply = useCallback((next: ShippingZoneList) => {
    setData(next);
    setNames(Object.fromEntries(next.zones.map((zone) => [zone.id, zone.name])));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listShippingZones(companyId, controller.signal)
      .then(apply)
      .catch((err) => {
        if (!controller.signal.aborted) setError(shippingErrorMessage(err, "No se pudieron cargar las zonas"));
      });
    return () => controller.abort();
  }, [companyId, apply]);

  const zones = useMemo(() => data?.zones ?? [], [data]);
  const canManage = !!data?.capabilities.canManage;
  const zoneOf = useMemo(() => {
    const map: Record<string, { id: string; name: string }> = {};
    for (const zone of zones) for (const d of zone.districts) map[d.key] = { id: zone.id, name: zone.name };
    return map;
  }, [zones]);
  const unzoned = METRO_KEYS.filter((key) => !zoneOf[key]).length;
  const takenBy = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [key, zone] of Object.entries(zoneOf)) if (zone.id !== editor?.zoneId) map[key] = zone.name;
    return map;
  }, [zoneOf, editor?.zoneId]);

  const run = async (action: () => Promise<ShippingZoneList | void>) => {
    setSaving(true);
    setError(null);
    try {
      const next = await action();
      if (next) apply(next);
      return true;
    } catch (err) {
      setError(shippingErrorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveEditor = async () => {
    if (!editor) return;
    const name = editor.name.trim();
    if (!name) return setError("Ponle un nombre a la zona");
    const ok = await run(() =>
      editor.zoneId
        ? updateShippingZone(companyId, editor.zoneId, { name, districtKeys: editor.keys })
        : createShippingZone(companyId, { name, districtKeys: editor.keys }),
    );
    if (ok) setEditor(null);
  };

  const rename = async (zone: ShippingZone) => {
    const name = (names[zone.id] ?? "").trim();
    if (!name || name === zone.name) return setNames((current) => ({ ...current, [zone.id]: zone.name }));
    const ok = await run(() => updateShippingZone(companyId, zone.id, { name }));
    if (!ok) setNames((current) => ({ ...current, [zone.id]: zone.name }));
  };

  const remove = async (zone: ShippingZone) => {
    setConfirmDelete(null);
    await run(async () => {
      await deleteShippingZone(companyId, zone.id);
      return listShippingZones(companyId);
    });
  };

  if (!data && !error) return <p className="py-6 text-sm text-muted-foreground">Cargando zonas…</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Zonas de envío</h2>
          <p className="text-sm text-muted-foreground">
            Agrupa distritos con un nombre («Lima Top», «Lima Periferia»). Cada courier con tarifa por zonas le pone precio a
            cada una.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setEditor({ zoneId: null, name: "", keys: [] })} size="sm">
            <Plus className="size-4" aria-hidden />
            Nueva zona
          </Button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}
      {data && !canManage && (
        <p className="text-xs text-muted-foreground">
          Solo puedes ver las zonas: las editan el Administrador y Operaciones.
        </p>
      )}

      {data && zones.length === 0 ? (
        <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          <MapPinned className="mx-auto mb-2 size-6" aria-hidden />
          Todavía no hay zonas. Crea una para usar tarifas por zonas en tus couriers.
        </div>
      ) : (
        data && (
          <>
            {unzoned > 0 && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {unzoned} distritos de Lima Metropolitana y Callao sin zona
              </p>
            )}
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Zona</th>
                    <th className="px-3 py-2 font-medium">Distritos</th>
                    <th className="px-3 py-2 font-medium">La usan</th>
                    {canManage && <th className="px-3 py-2 text-right font-medium">Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {zones.map((zone) => (
                    <tr key={zone.id} aria-label={zone.name} className="border-t align-top">
                      <td className="px-3 py-2">
                        {canManage ? (
                          <Input
                            aria-label={`Nombre de ${zone.name}`}
                            value={names[zone.id] ?? zone.name}
                            maxLength={60}
                            disabled={saving}
                            onChange={(event) => setNames((current) => ({ ...current, [zone.id]: event.target.value }))}
                            onBlur={() => void rename(zone)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") event.currentTarget.blur();
                            }}
                            className="h-8 max-w-56"
                          />
                        ) : (
                          <span className="font-medium">{zone.name}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-medium">{zone.districts.length} distritos</span>
                        {zone.districts.length > 0 && <span className="block text-xs text-muted-foreground">{preview(zone)}</span>}
                      </td>
                      <td className="px-3 py-2">{zone.usedBy.length ? zone.usedBy.map((user) => user.name).join(", ") : "—"}</td>
                      {canManage && (
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Elegir distritos de ${zone.name}`}
                            onClick={() => setEditor({ zoneId: zone.id, name: zone.name, keys: zone.districts.map((d) => d.key) })}
                          >
                            Elegir distritos
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar ${zone.name}`}
                            disabled={saving}
                            onClick={() => setConfirmDelete(zone)}
                            className="ml-1 text-red-600 dark:text-red-400"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}

      <Dialog open={!!editor} onOpenChange={(open) => !open && setEditor(null)}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="border-b px-6 py-4 pr-12">
            <DialogTitle>{editor?.zoneId ? "Editar zona" : "Nueva zona"}</DialogTitle>
            <DialogDescription>
              Un distrito está en una sola zona: si eliges uno que ya está en otra, se mueve a esta.
            </DialogDescription>
          </DialogHeader>
          {editor && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="shipping-zone-name">Nombre de la zona</Label>
                <Input
                  id="shipping-zone-name"
                  value={editor.name}
                  maxLength={60}
                  onChange={(event) => setEditor({ ...editor, name: event.target.value })}
                />
              </div>
              <DistrictMultiSelect
                value={editor.keys}
                onChange={(keys) => setEditor({ ...editor, keys })}
                takenBy={takenBy}
                listClassName="max-h-[42vh]"
              />
              {error && (
                <p className="text-sm text-red-700 dark:text-red-400" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}
          <DialogFooter className="border-t px-6 py-3">
            <Button variant="outline" onClick={() => setEditor(null)}>
              Cancelar
            </Button>
            <Button onClick={() => void saveEditor()} disabled={saving || !editor?.name.trim()}>
              Guardar zona
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la zona {confirmDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Sus distritos quedan sin zona. Si un courier le pone precio en su tarifa vigente, no se puede eliminar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && void remove(confirmDelete)}>Sí, eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
