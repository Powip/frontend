"use client";
import { KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";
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
import type { User } from "@/interfaces/IUser";
import { userError } from "./rolesService";
import {
  isValidTemporaryPassword,
  MIN_TEMPORARY_PASSWORD,
  type PasswordResetMode,
  resetUserPassword,
} from "./usersMockupService";

/**
 * O-06: el administrador envía un enlace o pone una clave temporal que se cambia al entrar.
 * Quien lo usa le pasa `key` con el id del usuario para que el formulario empiece limpio.
 */
export default function ResetPasswordDialog({
  user,
  onClose,
}: {
  user: User | null;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<PasswordResetMode>("LINK");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (mode === "TEMPORARY" && !isValidTemporaryPassword(password)) {
      setError(`Mínimo ${MIN_TEMPORARY_PASSWORD} caracteres, una letra minúscula y un número.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await resetUserPassword(user.id, mode, mode === "TEMPORARY" ? password : undefined);
      toast.success(
        mode === "LINK"
          ? `Enlace enviado a ${user.email}. Vence en 15 minutos.`
          : "Clave temporal guardada. Se cerraron sus sesiones y deberá cambiarla al entrar.",
      );
      onClose();
    } catch (cause) {
      setError(userError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className="!w-full !max-w-[90vw] sm:!max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Restablecer contraseña</DialogTitle>
          <DialogDescription>
            {user.name} {user.surname} · {user.email}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="sr-only">Cómo restablecer</legend>
            <label className="flex min-h-11 items-start gap-2 rounded-lg border p-3 text-sm">
              <input
                type="radio"
                name="reset-mode"
                className="mt-1 accent-primary"
                checked={mode === "LINK"}
                onChange={() => setMode("LINK")}
              />
              <span>
                <strong>Enviar enlace por correo</strong>
                <span className="block text-xs text-muted-foreground">
                  El colaborador elige su nueva contraseña. El enlace vence en 15 minutos.
                </span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-2 rounded-lg border p-3 text-sm">
              <input
                type="radio"
                name="reset-mode"
                className="mt-1 accent-primary"
                checked={mode === "TEMPORARY"}
                onChange={() => setMode("TEMPORARY")}
              />
              <span>
                <strong>Poner una contraseña temporal</strong>
                <span className="block text-xs text-muted-foreground">
                  Cierra sus sesiones abiertas. Al entrar, deberá cambiarla.
                </span>
              </span>
            </label>
          </fieldset>
          {mode === "TEMPORARY" ? (
            <div className="space-y-1">
              <Label htmlFor="reset-temporary">Contraseña temporal *</Label>
              <Input
                id="reset-temporary"
                type="password"
                autoComplete="new-password"
                placeholder={`Mínimo ${MIN_TEMPORARY_PASSWORD} caracteres`}
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          ) : null}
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
                <KeyRound aria-hidden="true" className="h-4 w-4" />
              )}
              Restablecer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
