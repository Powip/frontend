"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { changedUserFields, fullName } from "@/lib/superadmin/model";
import type { UserSummary } from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";
import { createCompanyUser, createPlatformUser, getUserProfile, updateUser } from "@/services/userService";

// FEAT-37 — alta y edición de usuarios desde el superadmin.
// Editar lee antes el usuario completo y manda solo lo que cambió: ms-auth deja como está lo que no llega, pero
// pisaría con vacío un campo mandado en blanco (antes se borraba la dirección).

const claseInput =
  "h-9 w-full rounded-lg border border-pc-border bg-pc-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

const CAMPOS_EDITAR = [
  { clave: "name", label: "Nombre" },
  { clave: "surname", label: "Apellido" },
  { clave: "phoneNumber", label: "Teléfono" },
  { clave: "address", label: "Dirección" },
  { clave: "city", label: "Departamento" },
  { clave: "province", label: "Provincia" },
  { clave: "district", label: "Distrito" },
] as const;

const CAMPOS_CREAR = [
  { clave: "identityDocument", label: "Documento", tipo: "text" },
  { clave: "name", label: "Nombre", tipo: "text" },
  { clave: "surname", label: "Apellido", tipo: "text" },
  { clave: "email", label: "Correo", tipo: "email" },
  { clave: "password", label: "Contraseña", tipo: "password" },
  { clave: "phoneNumber", label: "Teléfono", tipo: "tel" },
] as const;

function Campo({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function SelectorRol({ id, value, roles, onChange }: { id: string; value: string; roles: string[]; onChange: (v: string) => void }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={claseInput}>
      <option value="">Elegí un rol</option>
      {roles.map((r) => (
        <option key={r} value={r}>
          {r}
        </option>
      ))}
    </select>
  );
}

function Botones({ onCancel, onSave, guardando, label }: { onCancel: () => void; onSave: () => void; guardando: boolean; label: string }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" onClick={onCancel} className="rounded-lg border border-pc-border px-3 py-1.5 text-[13px] font-semibold">
        Cancelar
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={guardando}
        className="rounded-lg bg-pc-primary px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
      >
        {guardando ? "Guardando…" : label}
      </button>
    </div>
  );
}

export function EditarUsuarioModal({
  user,
  roles,
  onClose,
}: {
  user: UserSummary;
  /** Roles asignables (sin roles propios ni superadmin). */
  roles: string[];
  onClose: () => void;
}) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const [original, setOriginal] = useState<Record<string, string | null> | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    if (!auth?.accessToken) return;
    void getUserProfile(user.id, auth.accessToken).then((perfil) => {
      if (!vigente) return;
      if (!perfil) {
        setError(true);
        return;
      }
      const leido: Record<string, string | null> = {
        name: perfil.name ?? null,
        surname: perfil.surname ?? null,
        phoneNumber: perfil.phoneNumber ?? null,
        address: perfil.address ?? null,
        city: perfil.city ?? null,
        province: perfil.province ?? null,
        district: perfil.district ?? null,
        roleName: user.roleName ?? null,
      };
      setOriginal(leido);
      setForm(Object.fromEntries(Object.entries(leido).map(([k, v]) => [k, v ?? ""])));
    });
    return () => {
      vigente = false;
    };
  }, [auth?.accessToken, user.id, user.roleName]);

  const opcionesRol = user.roleName && !roles.includes(user.roleName) ? [user.roleName, ...roles] : roles;

  const guardar = async () => {
    if (!auth?.accessToken || !original || !form) return;
    const cambios = changedUserFields(original, form);
    if (Object.keys(cambios).length === 0) {
      toast.info("Sin cambios");
      onClose();
      return;
    }
    if (cambios.roleName === "") {
      toast.error("Elegí un rol");
      return;
    }
    setGuardando(true);
    try {
      await updateUser(user.id, cambios, auth.accessToken);
      toast.success("Usuario actualizado");
      void queryClient.invalidateQueries({ queryKey: ["superadmin", "users"] });
      onClose();
    } catch {
      toast.error("No se pudo actualizar el usuario");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(abrir) => !abrir && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar usuario</DialogTitle>
          <DialogDescription>
            {fullName(user)} · {user.email}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-pc-bad">
            No se pudo leer el usuario completo: no se puede editar sin arriesgar sus datos.
          </p>
        ) : !form ? (
          <p className="text-pc-text-muted">Cargando usuario…</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS_EDITAR.map((campo) => (
              <Campo key={campo.clave} id={`editar-${campo.clave}`} label={campo.label}>
                <input
                  id={`editar-${campo.clave}`}
                  value={form[campo.clave]}
                  onChange={(e) => setForm((f) => (f ? { ...f, [campo.clave]: e.target.value } : f))}
                  className={claseInput}
                />
              </Campo>
            ))}
            <Campo id="editar-rol" label="Rol">
              <SelectorRol id="editar-rol" value={form.roleName} roles={opcionesRol} onChange={(v) => setForm((f) => (f ? { ...f, roleName: v } : f))} />
            </Campo>
          </div>
        )}
        <Botones onCancel={onClose} onSave={() => void guardar()} guardando={guardando || !form} label="Guardar" />
      </DialogContent>
    </Dialog>
  );
}

const VACIO = { identityDocument: "", name: "", surname: "", email: "", password: "", phoneNumber: "", roleName: "", companyId: "" };

export function NuevoUsuarioModal({ roles, companies, onClose }: { roles: string[]; companies: Company[]; onClose: () => void }) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!auth?.accessToken) return;
    const faltan = (["identityDocument", "name", "surname", "email", "password", "roleName"] as const).filter((k) => !form[k].trim());
    if (faltan.length > 0) {
      toast.error("Completá documento, nombre, apellido, correo, contraseña y rol");
      return;
    }
    const pedido = {
      identityDocument: form.identityDocument.trim(),
      name: form.name.trim(),
      surname: form.surname.trim(),
      email: form.email.trim(),
      password: form.password,
      phoneNumber: form.phoneNumber.trim() || undefined,
      roleName: form.roleName,
    };
    setGuardando(true);
    try {
      if (form.companyId) await createCompanyUser(form.companyId, pedido, auth.accessToken);
      else await createPlatformUser(pedido, auth.accessToken);
      toast.success("Usuario creado");
      void queryClient.invalidateQueries({ queryKey: ["superadmin", "users"] });
      onClose();
    } catch {
      toast.error("No se pudo crear el usuario");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(abrir) => !abrir && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>Sin suscripción: el plan se contrata desde la cuenta del cliente.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {CAMPOS_CREAR.map((campo) => (
            <Campo key={campo.clave} id={`crear-${campo.clave}`} label={campo.label}>
              <input
                id={`crear-${campo.clave}`}
                type={campo.tipo}
                autoComplete={campo.tipo === "password" ? "new-password" : "off"}
                value={form[campo.clave]}
                onChange={(e) => setForm((f) => ({ ...f, [campo.clave]: e.target.value }))}
                className={claseInput}
              />
            </Campo>
          ))}
          <Campo id="crear-rol" label="Rol">
            <SelectorRol id="crear-rol" value={form.roleName} roles={roles} onChange={(v) => setForm((f) => ({ ...f, roleName: v }))} />
          </Campo>
          <Campo id="crear-empresa" label="Empresa">
            <select
              id="crear-empresa"
              value={form.companyId}
              onChange={(e) => setForm((f) => ({ ...f, companyId: e.target.value }))}
              className={claseInput}
            >
              <option value="">Sin empresa</option>
              {[...companies]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </Campo>
        </div>
        <Botones onCancel={onClose} onSave={() => void guardar()} guardando={guardando} label="Crear usuario" />
      </DialogContent>
    </Dialog>
  );
}
