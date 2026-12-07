"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { userError } from "@/features/users/rolesService";
import {
  acceptInvitation,
  apiErrorCode,
  INVITATION_ERRORS,
  type InvitationCheck,
  isValidTemporaryPassword,
  MIN_TEMPORARY_PASSWORD,
  validateInvitation,
} from "@/features/users/usersMockupService";

type View =
  | { kind: "checking" }
  | { kind: "invalid"; message: string }
  | { kind: "form"; invitation: InvitationCheck }
  | { kind: "done"; email: string };

/** Enlace del correo de invitación (48 h, un solo uso): el colaborador crea su acceso. */
export default function InvitacionClient() {
  const token = useSearchParams().get("token") || "";
  const [view, setView] = useState<View>({ kind: "checking" });
  const [form, setForm] = useState({
    name: "",
    surname: "",
    identityDocument: "",
    phoneNumber: "",
    password: "",
    confirm: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setView({ kind: "invalid", message: INVITATION_ERRORS.TOKEN_INVALID });
      return;
    }
    let active = true;
    validateInvitation(token)
      .then((result) => {
        if (!active) return;
        if (!result.valid) {
          setView({
            kind: "invalid",
            message: INVITATION_ERRORS[result.code || ""] || INVITATION_ERRORS.TOKEN_INVALID,
          });
          return;
        }
        setForm((previous) => ({
          ...previous,
          name: result.name || "",
          surname: result.surname || "",
        }));
        setView({ kind: "form", invitation: result });
      })
      .catch(() => {
        if (active)
          setView({
            kind: "invalid",
            message: "No pudimos revisar la invitación. Inténtalo de nuevo.",
          });
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (view.kind !== "form") return;
    if (!form.name.trim() || !form.surname.trim())
      return setError("Escribe tu nombre y apellidos.");
    if (!form.identityDocument.trim())
      return setError(INVITATION_ERRORS.IDENTITY_DOCUMENT_REQUIRED);
    if (!isValidTemporaryPassword(form.password))
      return setError(
        `La contraseña debe tener al menos ${MIN_TEMPORARY_PASSWORD} caracteres, una letra minúscula y un número.`,
      );
    if (form.password !== form.confirm) return setError("Las contraseñas no coinciden.");
    setBusy(true);
    setError("");
    try {
      await acceptInvitation({
        token,
        password: form.password,
        name: form.name.trim(),
        surname: form.surname.trim(),
        identityDocument: form.identityDocument.trim(),
        phoneNumber: form.phoneNumber.trim() || undefined,
      });
      setView({ kind: "done", email: view.invitation.email || "" });
    } catch (cause) {
      const code = apiErrorCode(cause);
      if (code && ["TOKEN_INVALID", "TOKEN_USED", "TOKEN_EXPIRED"].includes(code)) {
        setView({ kind: "invalid", message: INVITATION_ERRORS[code] });
        return;
      }
      setError((code && INVITATION_ERRORS[code]) || userError(cause));
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form) => ({
    value: form[key],
    disabled: busy,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [key]: event.target.value }),
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Activa tu acceso a Powip
          </h1>
        </CardHeader>
        <CardContent className="space-y-4">
          {view.kind === "checking" ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              Revisando tu invitación…
            </p>
          ) : null}
          {view.kind === "invalid" ? (
            <div role="alert" className="space-y-3 text-sm">
              <p>{view.message}</p>
              <Button asChild variant="outline">
                <Link href="/login">Ir a iniciar sesión</Link>
              </Button>
            </div>
          ) : null}
          {view.kind === "done" ? (
            <div role="status" className="space-y-3 text-sm">
              <p>
                ✅ Listo. Tu usuario es <strong>{view.email}</strong>. Ya puedes iniciar sesión con
                la contraseña que elegiste.
              </p>
              <Button asChild>
                <Link href="/login">Iniciar sesión</Link>
              </Button>
            </div>
          ) : null}
          {view.kind === "form" ? (
            <form onSubmit={submit} className="space-y-3" noValidate>
              <p className="text-sm text-muted-foreground">
                {view.invitation.companyName || "Tu negocio"} te invitó
                {view.invitation.roleName ? ` con el rol ${view.invitation.roleName}` : ""}. Tu
                usuario será <strong>{view.invitation.email}</strong>.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="inv-name">Nombre *</Label>
                  <Input id="inv-name" autoComplete="given-name" {...field("name")} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="inv-surname">Apellidos *</Label>
                  <Input id="inv-surname" autoComplete="family-name" {...field("surname")} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="inv-doc">DNI / CE *</Label>
                  <Input id="inv-doc" inputMode="numeric" {...field("identityDocument")} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="inv-phone">Teléfono</Label>
                  <Input id="inv-phone" type="tel" autoComplete="tel" {...field("phoneNumber")} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="inv-pass">Contraseña *</Label>
                <Input
                  id="inv-pass"
                  type="password"
                  autoComplete="new-password"
                  placeholder={`Mínimo ${MIN_TEMPORARY_PASSWORD} caracteres`}
                  {...field("password")}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="inv-confirm">Confirmar contraseña *</Label>
                <Input
                  id="inv-confirm"
                  type="password"
                  autoComplete="new-password"
                  {...field("confirm")}
                />
              </div>
              {error ? (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
                Crear mi acceso
              </Button>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
