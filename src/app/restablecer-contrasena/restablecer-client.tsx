"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { isValidPassword, PASSWORD_RULE, passwordErrorMessage } from "@/lib/passwordPolicy";
import axios from "axios";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSearchParams } from "next/navigation";

type Credencial = { token: string | null; crear: boolean };

const SIN_CREDENCIAL: Credencial = { token: null, crear: false };

// Con el link del alta («crear») el texto habla de «link» y de crear la contraseña, no de recuperarla.
const LINK_NO_SIRVE_RESTABLECER = "El enlace de recuperación no es válido o ha expirado.";
const LINK_NO_SIRVE_CREAR = "El link para crear tu contraseña no es válido o ya venció. Pedí que te manden uno nuevo.";
const ERROR_GENERAL_RESTABLECER = "Hemos tenido un error al actualizar su contraseña. Intentalo más tarde.";
const ERROR_GENERAL_CREAR = "No pudimos crear tu contraseña. Probá de nuevo en un rato; si sigue, pedí que te manden otro link.";

export default function RestablecerClient() {
  const searchParams = useSearchParams();

  // El link del alta lleva el token en el FRAGMENTO (#token=...&tipo=crear) para que no
  // llegue a analytics (GTM se carga en todas las páginas y lee la URL). El de restablecer
  // sigue yendo en la query. Se lee en un efecto: el servidor nunca ve el fragmento y así
  // no hay diferencia entre el HTML del servidor y el del cliente.
  const [delFragmento, setDelFragmento] = useState<Credencial | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const tokenDelFragmento = params.get("token");
    if (tokenDelFragmento) {
      setDelFragmento({ token: tokenDelFragmento, crear: params.get("tipo") === "crear" });
      // Sacar el token de la URL ya: queda solo en el estado del componente.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      // Si ya se leyó (StrictMode corre el efecto dos veces) no se pisa con "vacío".
      setDelFragmento((previa) => previa ?? SIN_CREDENCIAL);
    }
  }, []);

  const listo = delFragmento !== null;
  // El fragmento gana; si no trae token, se usa la query como siempre.
  const { token, crear }: Credencial = delFragmento?.token
    ? delFragmento
    : { token: searchParams.get("token"), crear: searchParams.get("tipo") === "crear" };

  const [data, setData] = useState({
    password: "",
    confirmPassword: "",
  });

  const [loading, setLoading] = useState(false);
  // Crear la contraseña termina en una pantalla fija: un toast se va y la persona queda sin saber qué sigue.
  const [creada, setCreada] = useState(false);

  const validatePasswords = (): boolean => {
    const { password, confirmPassword } = data;

    if (!password.trim() || !confirmPassword.trim()) {
      toast.warning("Por favor, completá todos los campos.");
      return false;
    }

    if (!isValidPassword(password)) {
      toast.warning(PASSWORD_RULE);
      return false;
    }

    if (password !== confirmPassword) {
      toast.warning("Las contraseñas no coinciden.");
      return false;
    }

    return true;
  };

  const handleOnSend = async () => {
    if (!validatePasswords()) return;

    if (!token) {
      toast.error(crear ? LINK_NO_SIRVE_CREAR : LINK_NO_SIRVE_RESTABLECER);
      return;
    }

    setLoading(true);
    try {
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_USERS}/auth/reset-password`,
        {
          token,
          newPassword: data.password,
        },
        {
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      if (crear) {
        toast.success("Listo. Ya podés entrar con tu correo y tu contraseña");
        setCreada(true);
      } else {
        toast.success("Contraseña actualizada!", {
          description: "Hemos actualizado su contraseña correctamente",
        });
      }

      setData({ password: "", confirmPassword: "" });
    } catch (error) {
      toast.error(passwordErrorMessage(error, crear ? ERROR_GENERAL_CREAR : ERROR_GENERAL_RESTABLECER));
      // Solo el status: el AxiosError completo trae el token y la contraseña nueva en `config.data`.
      console.error("No se pudo guardar la contraseña", (error as { response?: { status?: number } } | null)?.response?.status);
    } finally {
      setLoading(false);
    }
  };

  if (!listo) return <div className="p-20">Cargando...</div>;

  if (crear && creada) {
    return (
      <div className="p-20">
        <Card>
          <CardHeader>Contraseña creada</CardHeader>
          <CardContent className="space-y-4">
            <p role="status">Listo. Ya podés entrar con tu correo y tu contraseña</p>
            <Button asChild className="w-full">
              <Link href="/login">Ir a iniciar sesión</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-20">
      <Card>
        <CardHeader>{crear ? "Creá tu contraseña" : "Restablezca su contraseña"}</CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Contraseña</Label>
            <Input
              value={data.password}
              placeholder="*******"
              onChange={(e) => setData({ ...data, password: e.target.value })}
              type="password"
            />
          </div>

          <div>
            <Label>Confirmar contraseña</Label>
            <Input
              value={data.confirmPassword}
              placeholder="*******"
              onChange={(e) =>
                setData({ ...data, confirmPassword: e.target.value })
              }
              type="password"
            />
          </div>

          <Button
            onClick={handleOnSend}
            disabled={loading}
            className="w-full mt-4"
          >
            {loading ? "Enviando..." : crear ? "Crear contraseña" : "Enviar"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
