"use client";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type AgenteClaveEstado, guardarAgenteClave, mensajeDeError, quitarAgenteClave } from "./agenteApi";
import { useAgenteClave } from "./useAgenteClave";

const TEXTO_EN_USO: Record<NonNullable<AgenteClaveEstado["enUso"]>, string> = {
  propia: "Pau usa la clave que pusiste aquí.",
  powip: "Pau usa la clave general de Powip.",
  ninguna: "Falta la clave de IA: Pau no puede responder hasta que pongas una.",
};

/**
 * Apartado «Clave API del agente Pau principal». Solo lo ve y usa la cuenta que ms-agente autoriza.
 * La clave se envía una vez y se guarda cifrada en el servidor; aquí solo vuelve enmascarada.
 */
export function ClaveAgente() {
  const queryClient = useQueryClient();
  const { estado, puede, cargando, key } = useAgenteClave();
  const [clave, setClave] = useState("");
  const [editando, setEditando] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const aplicar = async (data: AgenteClaveEstado) => {
    queryClient.setQueryData(key, data);
    await queryClient.invalidateQueries({ queryKey: ["agente-acceso"] });
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!clave.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await aplicar(await guardarAgenteClave(clave.trim()));
      setClave("");
      setEditando(false);
      toast.success("Clave guardada. Pau ya puede responder.");
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setBusy(false);
    }
  };

  const quitar = async () => {
    setBusy(true);
    setError("");
    try {
      await aplicar(await quitarAgenteClave());
      setConfirmarQuitar(false);
      toast.success("Clave quitada.");
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setBusy(false);
    }
  };

  const propia = estado?.propia ?? null;
  const mostrarFormulario = !propia || editando;

  return (
    <main className="flex-1">
      <HeaderConfig title="Clave API del agente Pau principal" description="La clave de IA con la que responde Pau, agente IA de Powip" />
      <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
        {cargando ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando…
          </p>
        ) : !puede ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-medium text-red-700">
            Tu cuenta no puede ver ni cambiar la clave de Pau. <Link href="/configuracion" className="underline">Volver a Configuración</Link>
          </p>
        ) : (
          <section className="rounded-2xl border bg-card p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <KeyRound className="h-5 w-5 text-primary" aria-hidden="true" /> Clave de IA
              </h2>
              {estado?.enUso === "ninguna" ? (
                <Badge variant="error">Falta la clave</Badge>
              ) : (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> En uso
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{estado?.enUso ? TEXTO_EN_USO[estado.enUso] : null}</p>

            {propia ? (
              <div className="mt-4 rounded-xl border bg-muted/30 p-4 text-sm">
                <p>
                  Clave guardada: <span className="font-mono font-semibold" data-testid="clave-mascara">{propia.mascara}</span>
                </p>
                {propia.actualizadoEn ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Cambiada el {new Date(propia.actualizadoEn).toLocaleString("es-PE")}
                    {propia.actualizadoPor ? ` por ${propia.actualizadoPor}` : ""}
                  </p>
                ) : null}
                {!editando && !confirmarQuitar ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => setEditando(true)} disabled={busy}>
                      Cambiar clave
                    </Button>
                    <Button type="button" variant="outline" className="text-red-600" onClick={() => setConfirmarQuitar(true)} disabled={busy}>
                      Quitar clave
                    </Button>
                  </div>
                ) : null}
                {confirmarQuitar ? (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
                    <p className="text-sm font-medium text-red-700">
                      ¿Quitar la clave? Pau dejará de responder hasta que pongas otra.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button type="button" variant="destructive" onClick={quitar} disabled={busy}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Sí, quitar
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setConfirmarQuitar(false)} disabled={busy}>
                        No
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {mostrarFormulario ? (
              <form onSubmit={guardar} className="mt-4 space-y-2">
                <label htmlFor="clave-agente" className="text-sm font-medium">
                  {propia ? "Nueva clave de Anthropic" : "Pega tu clave de Anthropic"}
                </label>
                <Input
                  id="clave-agente"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-ant-…"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  disabled={busy}
                />
                <p className="text-xs text-muted-foreground">
                  Se guarda cifrada. Después solo verás los últimos 4 caracteres. Antes de guardarla se prueba con Anthropic.
                </p>
                <div className="flex gap-2">
                  <Button type="submit" disabled={busy || !clave.trim()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Guardar clave
                  </Button>
                  {editando ? (
                    <Button type="button" variant="outline" onClick={() => { setEditando(false); setClave(""); setError(""); }} disabled={busy}>
                      Cancelar
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : null}

            {error ? (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">
                {error}
              </p>
            ) : null}
          </section>
        )}
      </div>
    </main>
  );
}
