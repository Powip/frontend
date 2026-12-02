"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import type { UserSummary } from "@/lib/superadmin/types";
import { createCompany } from "@/services/companyService";

// FEAT-37 — «Nueva empresa» se conserva igual que hoy: para un dueño que ya tiene cuenta (y suscripción).

const CAMPOS = [
  { clave: "name", label: "Nombre de la empresa", placeholder: "Mi Negocio S.A.C." },
  { clave: "ownerEmail", label: "Correo del dueño", placeholder: "correo@ejemplo.com" },
  { clave: "cuit", label: "RUC", placeholder: "11 dígitos" },
  { clave: "billingAddress", label: "Dirección fiscal", placeholder: "Av. Principal 123" },
  { clave: "phone", label: "Teléfono", placeholder: "+51 900 000 000" },
  { clave: "billingEmail", label: "Correo de facturación", placeholder: "Si se deja vacío, el del dueño" },
] as const;

type Clave = (typeof CAMPOS)[number]["clave"];

const VACIO: Record<Clave, string> = { name: "", ownerEmail: "", cuit: "", billingAddress: "", phone: "", billingEmail: "" };

export function NuevaEmpresaModal({
  open,
  onOpenChange,
  users,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: UserSummary[];
}) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!auth?.accessToken) return;
    if (!form.name.trim()) {
      toast.error("Falta el nombre de la empresa");
      return;
    }
    const correo = form.ownerEmail.trim().toLowerCase();
    const dueño = users.find((u) => u.email.toLowerCase() === correo);
    if (!dueño) {
      toast.error("No hay un usuario con ese correo");
      return;
    }
    setGuardando(true);
    try {
      await createCompany(auth.accessToken, {
        name: form.name.trim(),
        userId: dueño.id,
        cuit: form.cuit.trim() || undefined,
        billingAddress: form.billingAddress.trim() || undefined,
        phone: form.phone.trim() || undefined,
        billingEmail: form.billingEmail.trim() || dueño.email,
      });
      toast.success("Empresa creada");
      void queryClient.invalidateQueries({ queryKey: ["superadmin", "companies"] });
      setForm(VACIO);
      onOpenChange(false);
    } catch {
      toast.error("No se pudo crear la empresa");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nueva empresa</DialogTitle>
          <DialogDescription>Para un dueño que ya tiene cuenta en Powip.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {CAMPOS.map((campo) => (
            <label key={campo.clave} className="block space-y-1 text-[13px]">
              <span className="font-medium">{campo.label}</span>
              <input
                value={form[campo.clave]}
                placeholder={campo.placeholder}
                onChange={(e) => setForm((f) => ({ ...f, [campo.clave]: e.target.value }))}
                className="h-9 w-full rounded-lg border border-pc-border bg-pc-card px-3 outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
              />
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-lg border border-pc-border px-3 py-1.5 text-[13px] font-semibold"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={guardando}
            className="rounded-lg bg-pc-primary px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            {guardando ? "Guardando…" : "Crear empresa"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
