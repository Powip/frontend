"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import type { Company } from "@/services/companyService";
import { createCompanyUser, createPlatformUser } from "@/services/userService";

// FEAT-37 — alta de usuarios desde el superadmin. La edición vive en `acciones/UsuarioDialogs.tsx` (`PerfilDialog`, plan 12).

const claseInput =
  "h-9 w-full rounded-lg border border-pc-border bg-pc-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

const CAMPOS_CREAR = [
  { clave: "identityDocument", label: "Documento", tipo: "text" },
  { clave: "name", label: "Nombre", tipo: "text" },
  { clave: "surname", label: "Apellido", tipo: "text" },
  { clave: "email", label: "Correo", tipo: "email" },
  { clave: "password", label: "Contraseña", tipo: "password" },
  { clave: "phoneNumber", label: "Teléfono", tipo: "tel" },
  // Opcionales: ms-auth los acepta en las dos rutas del alta (con empresa y sin ella); sin ellos, la cuenta de plataforma
  // queda con «Pendiente» y «LIMA» (`createPlatformUser`).
  { clave: "address", label: "Dirección", tipo: "text" },
  { clave: "district", label: "Distrito", tipo: "text" },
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

const VACIO = {
  identityDocument: "",
  name: "",
  surname: "",
  email: "",
  password: "",
  phoneNumber: "",
  address: "",
  district: "",
  roleName: "",
  companyId: "",
};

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
      address: form.address.trim() || undefined,
      district: form.district.trim() || undefined,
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
