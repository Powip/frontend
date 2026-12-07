"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import {
  isValidTemporaryPassword,
  MIN_TEMPORARY_PASSWORD,
} from "@/features/users/usersMockupService";
import axiosAuth from "@/lib/axiosAuth";
import { passwordErrorMessage } from "@/lib/passwordPolicy";

const apiBase = () => process.env.NEXT_PUBLIC_API_USERS;

/**
 * Clave temporal (alta con contraseña temporal o restablecida por el administrador): ms-auth marca
 * mustChangePassword y el colaborador debe elegir una propia antes de usar Powip. Se consulta una vez
 * por usuario; si la consulta falla se deja pasar (el servidor no bloquea por esta marca).
 * Solo para usuarios con empresa: la clave temporal la pone el administrador de una empresa, y quien
 * aún no tiene empresa está en el alta/pago (/sin-plan, /onboarding), donde no se llama a ms-auth.
 */
export default function ForcedPasswordChange({ children }: { children: ReactNode }) {
  const { auth, logout } = useAuth();
  const router = useRouter();
  const userId = auth?.user?.id;
  const hasCompany = !!auth?.company || !!auth?.user?.companyId;
  const [checked, setChecked] = useState<{ userId?: string; mustChange: boolean }>({
    mustChange: false,
  });
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const api = apiBase();
    if (!userId || !hasCompany || !api) return;
    const controller = new AbortController();
    axiosAuth
      .get<{ mustChangePassword?: boolean }>(`${api}/auth/user/me`, { signal: controller.signal })
      .then(({ data }) => setChecked({ userId, mustChange: data.mustChangePassword === true }))
      .catch(() => {
        if (!controller.signal.aborted) setChecked({ userId, mustChange: false });
      });
    return () => controller.abort();
  }, [userId, hasCompany]);

  if (!userId || checked.userId !== userId || !checked.mustChange) return <>{children}</>;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.current) return setError("Escribe la contraseña temporal que te dieron.");
    if (!isValidTemporaryPassword(form.next))
      return setError(
        `La nueva contraseña debe tener al menos ${MIN_TEMPORARY_PASSWORD} caracteres, una letra minúscula y un número.`,
      );
    if (form.next === form.current)
      return setError("La nueva contraseña debe ser distinta a la temporal.");
    if (form.next !== form.confirm) return setError("Las contraseñas no coinciden.");
    setBusy(true);
    setError("");
    try {
      await axiosAuth.post(`${apiBase()}/auth/update-password`, {
        userId,
        currentPassword: form.current,
        newPassword: form.next,
        confirmPassword: form.confirm,
      });
      // ms-auth cierra todas las sesiones al cambiar la clave: se vuelve a entrar con la nueva.
      toast.success("Contraseña actualizada. Ingresa de nuevo con tu nueva contraseña.");
      await logout();
      router.replace("/login");
    } catch (cause) {
      setError(passwordErrorMessage(cause, "No pudimos cambiar la contraseña."));
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form) => ({
    value: form[key],
    disabled: busy,
    type: "password",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [key]: event.target.value }),
  });

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10"
      data-testid="forced-password-change"
    >
      <form
        onSubmit={submit}
        noValidate
        className="w-full max-w-md space-y-4 rounded-xl border bg-background p-6 shadow-sm"
      >
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 font-heading text-xl font-semibold text-primary">
            <KeyRound aria-hidden="true" className="h-5 w-5" />
            Cambia tu contraseña
          </h1>
          <p className="text-sm text-muted-foreground">
            Entraste con una contraseña temporal. Elige una propia para continuar.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="forced-current">Contraseña temporal *</Label>
          <Input id="forced-current" autoComplete="current-password" {...field("current")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="forced-next">Nueva contraseña *</Label>
          <Input
            id="forced-next"
            autoComplete="new-password"
            placeholder={`Mínimo ${MIN_TEMPORARY_PASSWORD} caracteres`}
            {...field("next")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="forced-confirm">Confirmar nueva contraseña *</Label>
          <Input id="forced-confirm" autoComplete="new-password" {...field("confirm")} />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="submit" className="sm:flex-1" disabled={busy}>
            {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
            Guardar contraseña
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void logout()}>
            Cerrar sesión
          </Button>
        </div>
      </form>
    </main>
  );
}
