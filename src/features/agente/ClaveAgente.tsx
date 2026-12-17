"use client";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  type AgenteClaveEstado,
  type AgenteProveedor,
  elegirModeloAgente,
  guardarAgenteClave,
  mensajeDeError,
  probarAgenteClave,
  quitarAgenteClave,
} from "./agenteApi";
import { useAgenteClave } from "./useAgenteClave";

/** Datos de cada proveedor para la pantalla (los nombres son los mismos que devuelve ms-agente). */
export const PROVEEDORES_IA: Record<
  AgenteProveedor,
  { nombre: string; placeholder: string; enlace?: { url: string; texto: string } }
> = {
  anthropic: {
    nombre: "Claude (Anthropic)",
    placeholder: "sk-ant-…",
    enlace: { url: "https://console.anthropic.com/settings/keys", texto: "Sacar mi clave en Anthropic" },
  },
  openai: {
    nombre: "OpenAI (GPT)",
    placeholder: "sk-…",
    enlace: { url: "https://platform.openai.com/api-keys", texto: "Sacar mi clave en OpenAI" },
  },
  gemini: {
    nombre: "Gemini (Google)",
    placeholder: "AIza…",
    enlace: { url: "https://aistudio.google.com/apikey", texto: "Sacar mi clave en Google AI Studio" },
  },
  openai_compatible: {
    nombre: "Compatible con OpenAI (URL propia)",
    placeholder: "Pega aquí la clave",
  },
};

const ORDEN: AgenteProveedor[] = ["anthropic", "openai", "gemini", "openai_compatible"];

/** Valor del selector para «Automático» (solo Claude). */
const AUTO = "";

const SELECT =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

const ALERTA_ROJA =
  "rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300";

function textoEnUso(estado: AgenteClaveEstado | undefined): string | null {
  if (!estado?.enUso) return null;
  if (estado.enUso === "propia") {
    const nombre = estado.propia?.nombreProveedor ?? PROVEEDORES_IA[estado.propia?.proveedor ?? "anthropic"].nombre;
    return `Pau usa la clave que pusiste aquí (${nombre}).`;
  }
  if (estado.enUso === "powip") return "Pau usa la clave general de Powip.";
  return "No hay llave conectada: Pau está en modo básico (sin IA) hasta que pongas una o compres créditos.";
}

/**
 * Apartado «Clave API del agente Pau principal». Solo lo ve y usa quien tiene Pau y además es dueño o
 * administrador de la empresa (lo revisa ms-agente; sin Pau responde 403). La clave se envía una vez y se guarda cifrada en el servidor; aquí
 * solo vuelve enmascarada. Powip no cobra por esto: el proveedor le cobra a la empresa.
 */
export function ClaveAgente({ incrustada = false }: { incrustada?: boolean } = {}) {
  const queryClient = useQueryClient();
  const { estado, puede, cargando, key } = useAgenteClave();
  const propia = estado?.propia ?? null;
  const proveedorGuardado: AgenteProveedor = propia?.proveedor ?? "anthropic";

  const [proveedor, setProveedor] = useState<AgenteProveedor | null>(null);
  const [clave, setClave] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [editando, setEditando] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Lista de modelos de la clave (al guardar o probar) y el que está marcado.
  const [modelos, setModelos] = useState<string[] | null>(null);
  const [elegido, setElegido] = useState(AUTO);
  const [buscar, setBuscar] = useState("");
  const [errorPrueba, setErrorPrueba] = useState("");

  const proveedorForm = proveedor ?? proveedorGuardado;
  const info = PROVEEDORES_IA[proveedorForm];
  const mostrarFormulario = !propia || editando;
  const faltaModelo = Boolean(propia && proveedorGuardado !== "anthropic" && !propia.modelo);

  const aplicar = async (data: AgenteClaveEstado) => {
    // La lista de modelos solo vive en esta pantalla; el estado guardado no la lleva.
    queryClient.setQueryData(key, { ...data, modelos: undefined });
    await queryClient.invalidateQueries({ queryKey: ["agente-acceso"] });
    await queryClient.invalidateQueries({ queryKey: ["pau-panel"] });
  };

  const abrirModelos = (lista: string[], actual: string | null | undefined) => {
    setModelos(lista);
    setElegido(actual ?? AUTO);
    setBuscar("");
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!clave.trim() || busy) return;
    if (proveedorForm === "openai_compatible" && !/^https:\/\/\S+$/.test(baseUrl.trim())) {
      setError("Escribe la URL base de tu proveedor, con https://");
      return;
    }
    setBusy(true);
    setError("");
    setErrorPrueba("");
    try {
      const data = await guardarAgenteClave({ clave: clave.trim(), proveedor: proveedorForm, baseUrl: baseUrl.trim() });
      await aplicar(data);
      setClave("");
      setEditando(false);
      setProveedor(null);
      abrirModelos(data.modelos ?? [], data.propia?.modelo);
      toast.success(
        proveedorForm === "anthropic" || data.propia?.modelo
          ? "Clave guardada. Pau ya puede responder."
          : "Clave guardada. Ahora elige el modelo.",
      );
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setBusy(false);
    }
  };

  const probar = async () => {
    setBusy(true);
    setError("");
    setErrorPrueba("");
    try {
      const r = await probarAgenteClave();
      if (r.ok) abrirModelos(r.modelos, propia?.modelo);
      else {
        setModelos(null);
        setErrorPrueba(r.error ?? "El proveedor no respondió.");
      }
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setBusy(false);
    }
  };

  const usarModelo = async () => {
    setBusy(true);
    setError("");
    try {
      await aplicar(await elegirModeloAgente(elegido === AUTO ? null : elegido));
      setModelos(null);
      toast.success(elegido === AUTO ? "Pau elegirá el modelo solo." : `Pau usará ${elegido}.`);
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
      setModelos(null);
      toast.success("Clave quitada.");
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setBusy(false);
    }
  };

  const cancelarEdicion = () => {
    setEditando(false);
    setClave("");
    setBaseUrl("");
    setProveedor(null);
    setError("");
  };

  const filtro = buscar.trim().toLowerCase();
  const visibles = (modelos ?? []).filter((m) => !filtro || m.toLowerCase().includes(filtro) || m === elegido);
  const esClaude = proveedorGuardado === "anthropic";
  const cambioModelo = elegido !== (propia?.modelo ?? AUTO);

  const contenido = (
    <>
        {cargando ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando…
          </p>
        ) : !puede ? (
          <p role="alert" className={ALERTA_ROJA}>
            Solo quien usa Pau y es dueño o administrador de la empresa puede ver y cambiar la clave de Pau.{" "}
            <Link href="/configuracion" className="underline">
              Volver a Configuración
            </Link>
          </p>
        ) : (
          <section
            className={incrustada ? "text-card-foreground" : "rounded-2xl border bg-card p-4 text-card-foreground shadow-sm md:p-6"}
          >
            {/* Dentro de la pantalla de Pau el título y el estado ya los pone la tarjeta. */}
            <div className={incrustada ? "hidden" : "flex flex-wrap items-center justify-between gap-2"}>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <KeyRound className="h-5 w-5 text-primary" aria-hidden="true" /> Clave de IA
              </h2>
              {estado?.enUso === "ninguna" ? (
                <Badge variant="error">Falta la clave</Badge>
              ) : faltaModelo ? (
                <Badge variant="warning">Falta elegir el modelo</Badge>
              ) : (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> En uso
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{textoEnUso(estado)}</p>
            <p className="mt-3 rounded-lg bg-primary/5 p-3 text-xs text-foreground dark:bg-primary/15">
              Con tu propia clave, Powip no cobra nada por esto. El consumo de IA lo cobra tu proveedor directamente a tu negocio.
            </p>

            {propia ? (
              <div className="mt-4 rounded-xl border bg-muted/30 p-4 text-sm" data-testid="clave-guardada">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Proveedor</dt>
                  <dd className="font-medium">{propia.nombreProveedor ?? PROVEEDORES_IA[proveedorGuardado].nombre}</dd>
                  {propia.baseUrl ? (
                    <>
                      <dt className="text-muted-foreground">URL</dt>
                      <dd className="break-all font-mono text-xs leading-5">{propia.baseUrl}</dd>
                    </>
                  ) : null}
                  <dt className="text-muted-foreground">Clave</dt>
                  <dd className="font-mono font-semibold" data-testid="clave-mascara">
                    {propia.mascara}
                  </dd>
                  <dt className="text-muted-foreground">Modelo</dt>
                  <dd className="break-all" data-testid="clave-modelo">
                    {propia.modelo ? (
                      <span className="font-mono text-xs">{propia.modelo}</span>
                    ) : esClaude ? (
                      "Automático (recomendado)"
                    ) : (
                      <span className="font-medium text-amber-700 dark:text-amber-400">Falta elegirlo</span>
                    )}
                  </dd>
                </dl>
                {propia.actualizadoEn ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Cambiada el {new Date(propia.actualizadoEn).toLocaleString("es-PE")}
                    {propia.actualizadoPor ? ` por ${propia.actualizadoPor}` : ""}
                  </p>
                ) : null}
                {!editando && !confirmarQuitar && !modelos ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button type="button" onClick={probar} disabled={busy}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                      {faltaModelo ? "Elegir modelo" : "Probar clave y cambiar modelo"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setEditando(true)} disabled={busy}>
                      Cambiar clave o proveedor
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="text-red-600 dark:text-red-400"
                      onClick={() => setConfirmarQuitar(true)}
                      disabled={busy}
                    >
                      Quitar clave
                    </Button>
                  </div>
                ) : null}
                {errorPrueba ? (
                  <p role="alert" className={cn(ALERTA_ROJA, "mt-3")}>
                    La prueba falló: {errorPrueba}
                  </p>
                ) : null}
                {confirmarQuitar ? (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950">
                    <p className="text-sm font-medium text-red-700 dark:text-red-300">
                      ¿Quitar la clave? Sin llave ni créditos, Pau pasa a modo básico (sin IA).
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

            {propia && modelos ? (
              <div className="mt-4 space-y-2 rounded-xl border p-4" data-testid="elegir-modelo">
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400" role="status">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> La clave funciona.
                </p>
                <label htmlFor="modelo-agente" className="block text-sm font-medium">
                  Modelo que usará Pau
                </label>
                {modelos.length > 8 ? (
                  <div className="w-full sm:w-80">
                    <Input
                      type="search"
                      aria-label="Buscar modelo"
                      placeholder="Buscar modelo"
                      value={buscar}
                      onChange={(e) => setBuscar(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                ) : null}
                <select
                  id="modelo-agente"
                  className="w-full rounded-md border border-input bg-background p-1 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={elegido}
                  onChange={(e) => setElegido(e.target.value)}
                  size={Math.min(10, Math.max(4, visibles.length + (esClaude ? 1 : 0)))}
                >
                  {esClaude ? <option value={AUTO}>Automático (recomendado): rápido en lo simple, más capaz en lo difícil</option> : null}
                  {elegido !== AUTO && !visibles.includes(elegido) ? <option value={elegido}>{elegido}</option> : null}
                  {visibles.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  {modelos.length
                    ? `${visibles.length} de ${modelos.length} modelos de tu cuenta.`
                    : "Tu proveedor no devolvió modelos para conversar."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={usarModelo} disabled={busy || (!esClaude && elegido === AUTO) || !cambioModelo}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Usar este modelo
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setModelos(null)} disabled={busy}>
                    Cerrar
                  </Button>
                </div>
              </div>
            ) : null}

            {mostrarFormulario ? (
              <form onSubmit={guardar} className="mt-4 space-y-3" autoComplete="off">
                <div className="space-y-1.5">
                  <label htmlFor="proveedor-agente" className="block text-sm font-medium">
                    Proveedor de IA
                  </label>
                  <div className="w-full sm:w-80">
                    <select
                      id="proveedor-agente"
                      className={SELECT}
                      value={proveedorForm}
                      onChange={(e) => {
                        setProveedor(e.target.value as AgenteProveedor);
                        setError("");
                      }}
                      disabled={busy}
                    >
                      {ORDEN.map((p) => (
                        <option key={p} value={p}>
                          {PROVEEDORES_IA[p].nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  {info.enlace ? (
                    <a
                      href={info.enlace.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {info.enlace.texto}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>

                {proveedorForm === "openai_compatible" ? (
                  <div className="space-y-1.5">
                    <label htmlFor="url-agente" className="block text-sm font-medium">
                      URL base de tu proveedor
                    </label>
                    <Input
                      id="url-agente"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://tu-proveedor.com/v1"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={busy}
                    />
                    <p className="text-xs text-muted-foreground">Debe ser https y aceptar la API de OpenAI (modelos y chat).</p>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <label htmlFor="clave-agente" className="block text-sm font-medium">
                    {propia ? "Nueva clave" : "Pega tu clave"}
                  </label>
                  <Input
                    id="clave-agente"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={info.placeholder}
                    value={clave}
                    onChange={(e) => setClave(e.target.value)}
                    disabled={busy}
                  />
                  <p className="text-xs text-muted-foreground">
                    Se guarda cifrada. Después solo verás los últimos 4 caracteres. Antes de guardarla la probamos con tu
                    proveedor y te mostramos los modelos de tu cuenta.
                  </p>
                </div>

                {proveedorForm !== proveedorGuardado && propia ? (
                  <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Al cambiar de proveedor, la clave anterior se reemplaza y tendrás que elegir el modelo otra vez.
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || !clave.trim()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null} Probar y guardar
                  </Button>
                  {editando ? (
                    <Button type="button" variant="outline" onClick={cancelarEdicion} disabled={busy}>
                      Cancelar
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : null}

            {error ? (
              <p role="alert" className={cn(ALERTA_ROJA, "mt-3")}>
                {error}
              </p>
            ) : null}
          </section>
        )}
    </>
  );

  if (incrustada) return contenido;
  return (
    <main className="flex-1">
      <HeaderConfig title="Clave API del agente Pau principal" description="La clave de IA con la que responde Pau, agente IA de Powip" />
      <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">{contenido}</div>
    </main>
  );
}
