"use client";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PermissionMatrix } from "@/components/users/PermissionMatrix";
import {
  type CompanyRole,
  createCompanyRole,
  deleteCompanyRole,
  getPermissionCatalog,
  getRolePermissions,
  type PermissionCatalog,
  type PermissionGrant,
  userError,
} from "./rolesService";
import { ROLE_CARDS, type RoleCard, type RoleCardKey } from "./usersMockupService";

export interface RoleSelection {
  key: RoleCardKey | null;
  customize: boolean;
  grants: PermissionGrant[];
  customName: string;
}
export const EMPTY_ROLE_SELECTION: RoleSelection = {
  key: null,
  customize: false,
  grants: [],
  customName: "",
};

const same = (a: string | undefined, b: string) =>
  a?.trim().toLowerCase() === b.trim().toLowerCase();

/** Rol existente para una tarjeta: el del sistema por su nombre o la plantilla ya creada. */
export function roleForCard(card: RoleCard, roles: CompanyRole[]): CompanyRole | undefined {
  if (card.systemName)
    return roles.find(
      (role) => role.assignable && same(role.assignmentName, card.systemName || ""),
    );
  if (card.template)
    return roles.find(
      (role) => role.isCustom && role.assignable && same(role.name, card.template?.name || ""),
    );
  return undefined;
}

export function selectionError(selection: RoleSelection, roles: CompanyRole[]): string | undefined {
  const card = ROLE_CARDS.find((entry) => entry.key === selection.key);
  if (!card) return "Elige un rol para el colaborador.";
  const custom = card.key === "custom" || selection.customize;
  if (custom) {
    if (!selection.customName.trim()) return "Escribe el nombre del perfil personalizado.";
    if (!selection.grants.some((grant) => grant.actions.length > 0))
      return "Marca al menos un permiso en la matriz.";
    return undefined;
  }
  if (card.systemName && !roleForCard(card, roles))
    return `El rol ${card.label} no está disponible en este negocio.`;
  return undefined;
}

/**
 * Devuelve el nombre de asignación que espera ms-auth. Crea el rol cuando hace falta: plantilla
 * (Marketing, Contact Center) o perfil propio. `rollback` borra el perfil propio si el alta falla.
 */
export async function resolveRoleSelection(selection: RoleSelection, roles: CompanyRole[]) {
  const card = ROLE_CARDS.find((entry) => entry.key === selection.key);
  if (!card) throw new Error("Elige un rol para el colaborador.");
  if (card.key === "custom" || selection.customize) {
    const created = await createCompanyRole({
      name: selection.customName.trim(),
      description: `Perfil a medida (${card.label}).`,
      grants: selection.grants,
    });
    return {
      assignmentName: created.assignmentName,
      rollback: () =>
        deleteCompanyRole(created.id, created.permissionsVersion).catch(() => undefined),
    };
  }
  const existing = roleForCard(card, roles);
  if (existing) return { assignmentName: existing.assignmentName, rollback: async () => undefined };
  if (!card.template) throw new Error(`El rol ${card.label} no está disponible en este negocio.`);
  const created = await createCompanyRole({
    name: card.template.name,
    description: card.template.description,
    grants: card.template.grants,
  });
  return { assignmentName: created.assignmentName, rollback: async () => undefined };
}

export default function RoleCardPicker({
  roles,
  value,
  onChange,
  disabled,
}: {
  roles: CompanyRole[];
  value: RoleSelection;
  onChange: (next: RoleSelection) => void;
  disabled?: boolean;
}) {
  const [catalog, setCatalog] = useState<PermissionCatalog | null>(null);
  const [error, setError] = useState("");
  const [loadingGrants, setLoadingGrants] = useState(false);
  const latest = useRef(value);
  latest.current = value;
  const card = ROLE_CARDS.find((entry) => entry.key === value.key);
  const showMatrix = value.key === "custom" || value.customize;

  useEffect(() => {
    if (!showMatrix || catalog) return;
    const abort = new AbortController();
    getPermissionCatalog(abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setCatalog(result);
      })
      .catch((cause) => {
        if (!abort.signal.aborted) setError(userError(cause));
      });
    return () => abort.abort();
  }, [showMatrix, catalog]);

  async function baseGrants(target: RoleCard): Promise<PermissionGrant[]> {
    const existing = roleForCard(target, roles);
    if (existing) return (await getRolePermissions(existing.id)).grants;
    return target.template?.grants ?? [];
  }

  async function choose(key: RoleCardKey) {
    const target = ROLE_CARDS.find((entry) => entry.key === key);
    if (!target) return;
    setError("");
    if (key === "custom") {
      onChange({ ...latest.current, key, customize: true, grants: [] });
      return;
    }
    // Salir de «Personalizado» vuelve a la plantilla tal cual; el ajuste fino se pide con la casilla.
    if (!latest.current.customize || latest.current.key === "custom") {
      onChange({ ...latest.current, key, customize: false, grants: [] });
      return;
    }
    onChange({ ...latest.current, key });
    await loadBase(target);
  }

  async function loadBase(target: RoleCard) {
    setLoadingGrants(true);
    try {
      const grants = await baseGrants(target);
      if (latest.current.key === target.key) onChange({ ...latest.current, grants });
    } catch (cause) {
      setError(userError(cause));
    } finally {
      setLoadingGrants(false);
    }
  }

  async function toggleCustomize(next: boolean) {
    setError("");
    if (value.key === "custom") return;
    onChange({ ...latest.current, customize: next, grants: [] });
    if (next && card) await loadBase(card);
  }

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Rol *</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ROLE_CARDS.map((entry) => {
            const selected = entry.key === value.key;
            const unavailable = !!entry.systemName && !roleForCard(entry, roles);
            return (
              <label
                key={entry.key}
                title={unavailable ? "Rol no disponible en este negocio" : undefined}
                className={`flex min-h-11 cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${
                  selected ? "border-primary bg-primary/10" : "hover:border-primary/50"
                }`}
              >
                <input
                  type="radio"
                  name="role-card"
                  value={entry.key}
                  className="sr-only"
                  checked={selected}
                  disabled={disabled || unavailable}
                  onChange={() => void choose(entry.key)}
                />
                <span className="text-sm font-semibold">
                  <span aria-hidden="true">{entry.icon}</span> {entry.label}
                </span>
                <span className="text-xs text-muted-foreground">{entry.hint}</span>
              </label>
            );
          })}
        </div>
        {card ? (
          <p
            className="mt-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground"
            data-testid="role-card-description"
          >
            {card.description}
          </p>
        ) : null}
      </fieldset>

      {value.key && value.key !== "custom" ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={value.customize}
            disabled={disabled}
            onChange={(event) => void toggleCustomize(event.target.checked)}
          />
          Personalizar permisos por módulo y ruta
        </label>
      ) : null}

      {showMatrix ? (
        <div className="space-y-2 rounded-xl border p-3">
          <div className="space-y-1">
            <Label htmlFor="custom-role-name">Nombre del perfil *</Label>
            <Input
              id="custom-role-name"
              maxLength={60}
              placeholder="Ej. Ventas sin anulaciones"
              value={value.customName}
              disabled={disabled}
              onChange={(event) => onChange({ ...latest.current, customName: event.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              Se guarda como rol personalizado del negocio. Los roles del sistema no se modifican.
            </p>
          </div>
          {catalog && !loadingGrants ? (
            <PermissionMatrix
              caption="Permisos del colaborador: Ver, Crear, Editar, Eliminar y Admin por módulo"
              catalog={catalog}
              grants={value.grants}
              disabled={disabled}
              onChange={(grants) => onChange({ ...latest.current, grants })}
            />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              Cargando permisos…
            </p>
          )}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
