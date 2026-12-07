"use client";
import { Loader2, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type CompanyRole, userError } from "./rolesService";
import {
  apiErrorCode,
  createInvitation,
  INVITATION_ERRORS,
  type Invitation,
} from "./usersMockupService";

/** «Nombre completo» del mockup: la primera palabra es el nombre y el resto, los apellidos. */
export function splitFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return { name: parts[0] || "", surname: parts.slice(1).join(" ") };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function InviteUserDialog({
  open,
  onClose,
  roles,
  companyName,
  onInvited,
}: {
  open: boolean;
  onClose: () => void;
  roles: CompanyRole[];
  companyName?: string;
  onInvited: (invitation: Invitation) => void;
}) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const assignable = roles.filter((role) => role.assignable);

  useEffect(() => {
    if (!open) return;
    setEmail("");
    setFullName("");
    setRoleId("");
    setError("");
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const { name, surname } = splitFullName(fullName);
    if (!EMAIL.test(cleanEmail)) return setError("Escribe un correo válido.");
    if (!name) return setError("Escribe el nombre completo del colaborador.");
    if (!roleId) return setError("Elige el rol del colaborador.");
    setBusy(true);
    setError("");
    try {
      const invitation = await createInvitation({
        email: cleanEmail,
        roleId,
        name,
        surname,
        companyName,
      });
      toast.success(`Invitación enviada a ${invitation.email}`);
      onInvited(invitation);
    } catch (cause) {
      const code = apiErrorCode(cause);
      setError((code && INVITATION_ERRORS[code]) || userError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="!w-full !max-w-[90vw] sm:!max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Invitar por email</DialogTitle>
          <DialogDescription>
            El colaborador recibe un email con un enlace para crear su acceso.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
            ✅ <strong>Ventaja:</strong> el perfil queda creado automáticamente con el correo como
            usuario. El colaborador solo elige su contraseña.
          </p>
          <div className="space-y-1">
            <Label htmlFor="invite-email">Email *</Label>
            <Input
              id="invite-email"
              type="email"
              autoComplete="off"
              placeholder="colaborador@negocio.com"
              value={email}
              disabled={busy}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="invite-name">Nombre completo *</Label>
            <Input
              id="invite-name"
              placeholder="Ej. María López Ruiz"
              value={fullName}
              disabled={busy}
              onChange={(event) => setFullName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="invite-role">Rol *</Label>
            <select
              id="invite-role"
              value={roleId}
              disabled={busy}
              onChange={(event) => setRoleId(event.target.value)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Seleccionar rol</option>
              {assignable.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            📨 Se enviará un email con el enlace de acceso. El link expira en 48 horas y sirve una
            sola vez.
          </p>
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Mail aria-hidden="true" className="h-4 w-4" />
              )}
              Enviar invitación
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
