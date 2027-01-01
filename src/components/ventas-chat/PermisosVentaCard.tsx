"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useSalePermissions, useSaveSalePermissions } from "@/hooks/useCrmSaleProduct";
import { crmError } from "@/services/crmService";
import type { SalePermissions } from "@/types/crmSaleProduct";

const ROLES: Array<["supervisor" | "agent", string]> = [
  ["supervisor", "Supervisor CC"],
  ["agent", "Asesora"],
];

/**
 * CRM v19 (cap. 47): «Permisos de venta por rol» en Equipo y colas. El Administrador tiene todo y no
 * se le puede quitar; Supervisor CC y Asesora se marcan por permiso. El servidor también los exige.
 */
export default function PermisosVentaCard() {
  const { isAdmin } = useCrmMe();
  const q = useSalePermissions();
  const save = useSaveSalePermissions();
  const [matrix, setMatrix] = useState<SalePermissions["matrix"] | null>(null);
  useEffect(() => {
    if (q.data) setMatrix(q.data.matrix);
  }, [q.data]);
  const dirty = !!q.data && !!matrix && JSON.stringify(matrix) !== JSON.stringify(q.data.matrix);
  const toggle = (role: "supervisor" | "agent", key: string, on: boolean) =>
    setMatrix((m) => (m ? { ...m, [role]: { ...m[role], [key]: on } } : m));
  const onSave = () =>
    matrix &&
    save.mutate(matrix, {
      onSuccess: () => toast.success("Permisos de venta guardados"),
      onError: (e) => toast.error(crmError(e).message),
    });

  return (
    <section className="space-y-3 rounded-md border bg-card p-4" data-testid="card-sale-permissions">
      <div>
        <h2 className="text-sm font-semibold">Permisos de venta por rol</h2>
        <p className="text-xs text-muted-foreground">
          Mismos roles de Configuración › Usuarios y roles. El Administrador tiene todo y no se le puede quitar.
        </p>
      </div>
      {q.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando permisos…
        </p>
      )}
      {q.isError && <p role="alert" className="text-sm text-destructive">{crmError(q.error).message}</p>}
      {q.data && matrix && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Permiso</th>
                <th className="px-3 py-2 text-center font-medium">Administrador</th>
                {ROLES.map(([r, label]) => (
                  <th key={r} className="px-3 py-2 text-center font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.permissions.map((p) => (
                <tr key={p.key} className="border-t">
                  <td className="px-3 py-1.5">{p.label}</td>
                  <td className="px-3 py-1.5 text-center">
                    <Checkbox checked disabled aria-label={`Administrador · ${p.label}`} />
                  </td>
                  {ROLES.map(([r, label]) => (
                    <td key={r} className="px-3 py-1.5 text-center">
                      <Checkbox
                        checked={!!matrix[r]?.[p.key]}
                        disabled={!isAdmin}
                        aria-label={`${label} · ${p.label}`}
                        onCheckedChange={(v) => toggle(r, p.key, v === true)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {isAdmin ? (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" disabled={!dirty} onClick={() => q.data && setMatrix(q.data.matrix)}>
            Descartar
          </Button>
          <Button size="sm" disabled={!dirty || save.isPending} onClick={onSave}>
            Guardar permisos
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Solo el administrador cambia esta tabla.</p>
      )}
    </section>
  );
}
