"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bot, Check, ExternalLink, Loader2, Send, ShieldCheck, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import {
  AGENTE_URL,
  aceptarPrivacidad,
  cancelarAccion,
  confirmarAccion,
  enviarMensaje,
  errorPideClave,
  mensajeDeError,
  RUTA_CLAVE_AGENTE,
} from "./agenteApi";
import { contextoPantalla, instalarCaptura } from "./capturaPantalla";
import {
  type ChatGuardado,
  claveChat,
  guardarChat,
  historialPara,
  leerChat,
  MAX_AUTOMATICOS,
  type MensajeChat,
  recargaVigente,
  storeIdsDe,
  sugerenciasActuales,
} from "./conversacion";
import { urlReporteSoporte } from "./soporteWhatsapp";
import { useAgenteAcceso } from "./useAgenteAcceso";

// Se instala al cargar el módulo, antes de que las pantallas pidan datos, para no perder la
// primera petición fallida.
if (typeof window !== "undefined" && AGENTE_URL) instalarCaptura();

const TRAS_RECARGA = "Listo, la página ya se recargó. Sigue revisando.";
const ESPERA_TRAS_RECARGA_MS = 3_000;
const ESPERA_TRAS_NAVEGAR_MS = 2_500;
const ESPERA_ANTES_DE_RECARGAR_MS = 1_500;

const BIENVENIDA =
  "Hola, soy Pau, agente IA de Powip. Puedo llevarte a una pantalla, explicarte cómo hacer algo, ayudarte con una falla o cambiar el estado de tus pedidos (siempre te pido confirmar).";
const SUGERENCIAS_INICIALES = [
  "Sube a Preparado los pedidos de la última hora",
  "¿Cómo registro una venta?",
  "Llévame a Facturación",
];

let secuencia = 0;
const nuevoId = () => `m${Date.now().toString(36)}${(secuencia++).toString(36)}`;

/**
 * Chat flotante de Pau, agente IA de Powip. Solo aparece si NEXT_PUBLIC_API_AGENTE está configurada y
 * ms-agente dice que el usuario tiene acceso.
 */
export default function AgenteChat() {
  return AGENTE_URL ? <AgenteChatAcceso /> : null;
}

function AgenteChatAcceso() {
  const { auth } = useAuth();
  const { acceso, permitido } = useAgenteAcceso();
  if (!permitido || !acceso) return null;
  return <AgenteChatPanel key={`${auth?.user?.id}:${auth?.company?.id}`} />;
}

function AgenteChatPanel() {
  const { auth } = useAuth();
  const { acceso, marcarPrivacidad } = useAgenteAcceso();
  const router = useRouter();
  const pathname = usePathname();
  // Los mensajes automáticos salen desde temporizadores: leen la pantalla actual de aquí.
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const queryClient = useQueryClient();
  const clave = claveChat(auth?.user?.id, auth?.company?.id);
  // La conversación sobrevive a una recarga de la página (misma pestaña).
  const inicial = useRef<ChatGuardado | null | undefined>(undefined);
  if (inicial.current === undefined) {
    inicial.current = typeof window === "undefined" ? null : leerChat(clave);
  }
  const [abierto, setAbierto] = useState(
    () => inicial.current?.abierto === true || recargaVigente(inicial.current ?? null),
  );
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [recargando, setRecargando] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [errorPrivacidad, setErrorPrivacidad] = useState("");
  const [mensajes, setMensajes] = useState<MensajeChat[]>(() => inicial.current?.mensajes ?? []);
  const conversacionId = useRef<string | undefined>(inicial.current?.conversacionId);
  const automaticos = useRef(inicial.current?.automaticos ?? 0);
  const recargaPendienteEn = useRef<number | undefined>(undefined);
  const mensajesRef = useRef(mensajes);
  const enviandoRef = useRef(false);
  const lista = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    mensajesRef.current = mensajes;
    guardarChat(clave, {
      mensajes,
      conversacionId: conversacionId.current,
      abierto,
      automaticos: automaticos.current,
      recargaPendienteEn: recargaPendienteEn.current,
    });
  }, [clave, mensajes, abierto]);

  const ultimo = mensajes[mensajes.length - 1];
  useEffect(() => {
    if (!abierto || !ultimo) return;
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" });
  }, [abierto, ultimo]);

  useEffect(() => {
    if (abierto) entrada.current?.focus();
  }, [abierto]);

  const privacidadOk = acceso?.privacidadAceptada === true;
  const sinClave = acceso?.listo === false;

  const actualizar = (id: string, cambio: Partial<MensajeChat>) =>
    setMensajes((prev) => prev.map((m) => (m.id === id ? { ...m, ...cambio } : m)));

  /**
   * Envía un mensaje al agente junto con lo que se ve en pantalla. Los mensajes automáticos
   * (tras recargar o abrir una pantalla) los escribe el chat solo, con un tope de MAX_AUTOMATICOS.
   * Usa refs y no estado: también se llama desde temporizadores.
   */
  const preguntar = async (
    pregunta: string,
    opciones: { automatico?: boolean; trasRecarga?: boolean } = {},
  ) => {
    const limpia = pregunta.trim();
    if (!limpia || enviandoRef.current) return;
    if (!opciones.automatico) automaticos.current = 0;
    const historial = historialPara(mensajesRef.current);
    enviandoRef.current = true;
    setMensajes((prev) => [
      ...prev,
      { id: nuevoId(), rol: "usuario", texto: limpia, automatico: opciones.automatico },
    ]);
    if (!opciones.automatico) setTexto("");
    setEnviando(true);
    try {
      const actual = pathnameRef.current ?? window.location.pathname;
      const r = await enviarMensaje({
        texto: limpia,
        historial,
        storeIds: storeIdsDe(auth?.company?.stores),
        conversacionId: conversacionId.current,
        pantalla: actual.slice(0, 120),
        contexto: contextoPantalla(),
        trasRecarga: opciones.trasRecarga || undefined,
      });
      conversacionId.current = r.conversacionId;
      setMensajes((prev) => [
        ...prev,
        {
          id: nuevoId(),
          rol: "agente",
          texto: r.texto,
          navegar: r.navegar,
          accion: r.accion,
          estadoAccion: r.accion ? "pendiente" : undefined,
          reporte: r.reporte,
          sugerencias: r.sugerencias,
        },
      ]);
      const puedeSeguir = automaticos.current < MAX_AUTOMATICOS;
      if (r.recargar && puedeSeguir) {
        // Se guarda la conversación con la marca de recarga y luego se recarga.
        automaticos.current += 1;
        recargaPendienteEn.current = Date.now();
        setRecargando(true);
        window.setTimeout(() => {
          guardarChat(clave, {
            mensajes: mensajesRef.current,
            conversacionId: conversacionId.current,
            abierto: true,
            automaticos: automaticos.current,
            recargaPendienteEn: recargaPendienteEn.current,
          });
          window.location.reload();
        }, ESPERA_ANTES_DE_RECARGAR_MS);
      } else if (r.navegar?.ruta) {
        const destino = r.navegar;
        if (destino.ruta !== actual) router.push(destino.ruta);
        if (destino.seguir && puedeSeguir) {
          automaticos.current += 1;
          window.setTimeout(
            () =>
              void preguntar(`Ya estoy en ${destino.nombre}. Sigue revisando.`, {
                automatico: true,
              }),
            ESPERA_TRAS_NAVEGAR_MS,
          );
        }
      }
    } catch (error) {
      // La pregunta vuelve a la caja: para reintentar basta con Enter.
      if (!opciones.automatico) setTexto((escrito) => escrito || limpia);
      setMensajes((prev) => [
        ...prev,
        {
          id: nuevoId(),
          rol: "agente",
          texto: mensajeDeError(error),
          error: true,
          // Falta la clave o el modelo, o el proveedor la rechazó: botón para ir a cambiarla.
          ...(errorPideClave(error)
            ? { navegar: { ruta: RUTA_CLAVE_AGENTE, nombre: "Clave API del agente Pau principal" } }
            : {}),
        },
      ]);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  // Tras una recarga pedida por el agente: abre el chat y le escribe solo para que siga.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al montar el panel.
  useEffect(() => {
    if (!recargaVigente(inicial.current ?? null)) return;
    const t = window.setTimeout(
      () => void preguntar(TRAS_RECARGA, { automatico: true, trasRecarga: true }),
      ESPERA_TRAS_RECARGA_MS,
    );
    return () => window.clearTimeout(t);
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void preguntar(texto);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void preguntar(texto);
    }
  };

  const confirmar = async (m: MensajeChat) => {
    if (!m.accion || m.estadoAccion !== "pendiente") return;
    actualizar(m.id, { estadoAccion: "confirmando", errorAccion: undefined });
    try {
      const resultado = await confirmarAccion(m.accion.id);
      actualizar(m.id, { estadoAccion: "confirmada", resultado });
      // Refresca las pantallas que leen pedidos con react-query.
      void queryClient.invalidateQueries();
    } catch (error) {
      actualizar(m.id, { estadoAccion: "error", errorAccion: mensajeDeError(error) });
    }
  };

  const cancelar = async (m: MensajeChat) => {
    if (!m.accion || m.estadoAccion !== "pendiente") return;
    actualizar(m.id, { estadoAccion: "cancelada" });
    try {
      await cancelarAccion(m.accion.id);
    } catch {
      // Si ya venció o se resolvió, igual queda cancelada en pantalla: no se ejecuta nada.
    }
  };

  const aceptar = async () => {
    setAceptando(true);
    setErrorPrivacidad("");
    try {
      await aceptarPrivacidad();
      marcarPrivacidad();
    } catch (error) {
      setErrorPrivacidad(mensajeDeError(error));
    } finally {
      setAceptando(false);
    }
  };

  const sugerencias = mensajes.length === 0 ? SUGERENCIAS_INICIALES : sugerenciasActuales(mensajes);

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label="Abrir Pau"
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition hover:scale-105 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <Bot className="h-6 w-6" aria-hidden="true" />
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="Pau, agente IA de Powip"
      className="fixed bottom-5 right-5 z-50 flex h-[min(600px,calc(100vh-2.5rem))] w-[min(400px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl"
    >
      <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
          <Bot className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-heading text-base font-bold leading-tight">Pau</p>
          <p className="text-xs text-white/80">Agente IA de Powip · te pide confirmar antes de cambiar algo</p>
        </div>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          aria-label="Cerrar Pau"
          className="rounded-lg p-1.5 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {!privacidadOk ? (
        <div className="flex flex-1 flex-col justify-center gap-4 p-6 text-sm">
          <div className="flex h-12 w-12 items-center justify-center self-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-center font-heading text-lg font-bold">Antes de empezar</h2>
          <p className="text-center text-muted-foreground">
            {acceso?.avisoPrivacidad ??
              "Tus preguntas y los datos que consulta se envían a Anthropic para responder."}
          </p>
          <p className="text-center text-xs text-muted-foreground">
            Guardamos 90 días tu pregunta y las herramientas que usó, sin montos.
          </p>
          {errorPrivacidad ? (
            <p role="alert" className="text-center text-xs text-red-600">
              {errorPrivacidad}
            </p>
          ) : null}
          <Button onClick={() => void aceptar()} disabled={aceptando} className="self-center">
            {aceptando ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            Entendido, continuar
          </Button>
        </div>
      ) : (
        <>
          <div
            ref={lista}
            className="flex-1 space-y-3 overflow-y-auto bg-gray-light/60 p-4"
            aria-live="polite"
          >
            <Burbuja rol="agente" texto={BIENVENIDA} />
            {sinClave ? (
              <div className="space-y-2">
                <Burbuja rol="agente" error texto="Falta la clave de IA. Ponla en Configuración > Clave API del agente Pau principal." />
                <button
                  type="button"
                  onClick={() => router.push(RUTA_CLAVE_AGENTE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary bg-white px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/5 dark:bg-muted dark:hover:bg-primary/15"
                >
                  Poner la clave de IA
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
            {mensajes.map((m) => (
              <div key={m.id} className="space-y-2">
                <Burbuja rol={m.rol} texto={m.texto} error={m.error} automatico={m.automatico} />
                {m.navegar ? (
                  <button
                    type="button"
                    onClick={() => m.navegar && router.push(m.navegar.ruta)}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary bg-white px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/5 dark:bg-muted dark:hover:bg-primary/15"
                  >
                    Ir a {m.navegar.nombre}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                {m.accion ? (
                  <TarjetaAccion
                    mensaje={m}
                    onConfirmar={() => void confirmar(m)}
                    onCancelar={() => void cancelar(m)}
                  />
                ) : null}
                {m.reporte ? <TarjetaReporte reporte={m.reporte} /> : null}
              </div>
            ))}
            {enviando || recargando ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {recargando ? "Recargando la página…" : "Revisando…"}
              </div>
            ) : null}
          </div>

          {sugerencias.length > 0 && !enviando && !recargando ? (
            <div className="flex flex-wrap gap-1.5 border-t bg-background px-3 pt-2">
              {sugerencias.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void preguntar(s)}
                  className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15"
                >
                  {s}
                </button>
              ))}
            </div>
          ) : null}

          <form onSubmit={onSubmit} className="flex items-end gap-2 bg-background p-3">
            <label htmlFor="agente-entrada" className="sr-only">
              Escribe tu pregunta
            </label>
            <textarea
              id="agente-entrada"
              ref={entrada}
              value={texto}
              onChange={(e) => setTexto(e.target.value.slice(0, 2000))}
              onKeyDown={onKeyDown}
              rows={1}
              placeholder="Escribe qué necesitas…"
              disabled={sinClave}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:opacity-60"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Enviar"
              disabled={!texto.trim() || enviando || sinClave}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

function Burbuja({
  rol,
  texto,
  error,
  automatico,
}: {
  rol: "usuario" | "agente";
  texto: string;
  error?: boolean;
  /** Lo escribió el chat solo para que el agente siga revisando. */
  automatico?: boolean;
}) {
  const deUsuario = rol === "usuario";
  return (
    <div className={`flex ${deUsuario ? "justify-end" : "justify-start"}`}>
      <p
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
          deUsuario && automatico
            ? "rounded-br-sm border border-primary/30 bg-primary/10 text-xs italic text-primary"
            : deUsuario
              ? "rounded-br-sm bg-primary text-primary-foreground"
              : error
                ? "rounded-bl-sm border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
                : "rounded-bl-sm border bg-white text-gray-900 dark:bg-muted dark:text-foreground"
        }`}
      >
        {texto}
      </p>
    </div>
  );
}

function TarjetaAccion({
  mensaje,
  onConfirmar,
  onCancelar,
}: {
  mensaje: MensajeChat;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const accion = mensaje.accion;
  if (!accion) return null;
  const estado = mensaje.estadoAccion;
  return (
    <div
      className="rounded-xl border border-primary/30 bg-white p-3 text-sm text-gray-900 shadow-sm dark:bg-muted dark:text-foreground"
      data-testid="agente-accion"
    >
      <p className="font-heading font-bold">
        Pasar {accion.pedidos.length} {accion.pedidos.length === 1 ? "pedido" : "pedidos"} a{" "}
        {accion.etiquetaEstado}
      </p>
      <ul className="mt-2 space-y-1">
        {accion.pedidos.map((p) => (
          <li key={p.codigo} className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium">{p.codigo}</span>
            <span className="truncate text-muted-foreground">{p.cliente}</span>
            <span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-700 dark:bg-gray-800 dark:text-gray-200">
              {p.estado}
            </span>
          </li>
        ))}
      </ul>
      {accion.excluidos.length > 0 ? (
        <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          <p className="font-medium">No se incluyen:</p>
          <ul className="mt-1 space-y-0.5">
            {accion.excluidos.map((e) => (
              <li key={e.codigo}>
                {e.codigo}: {e.motivo}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {estado === "pendiente" || estado === "confirmando" ? (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={onConfirmar} disabled={estado === "confirmando"}>
            {estado === "confirmando" ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            )}
            Confirmar
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onCancelar}
            disabled={estado === "confirmando"}
            className="border-primary text-primary"
          >
            Cancelar
          </Button>
        </div>
      ) : null}
      {estado === "cancelada" ? (
        <p className="mt-2 text-xs text-muted-foreground">Cancelado. No se cambió nada.</p>
      ) : null}
      {estado === "error" ? (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {mensaje.errorAccion}
        </p>
      ) : null}
      {estado === "confirmada" && mensaje.resultado ? (
        <div className="mt-2 rounded-lg bg-green-50 p-2 text-xs text-green-800" role="status">
          <p className="font-medium">{mensaje.resultado.mensaje}</p>
          {mensaje.resultado.omitidos.length > 0 ? (
            <ul className="mt-1 space-y-0.5 text-amber-800">
              {mensaje.resultado.omitidos.map((o) => (
                <li key={o.codigo}>
                  {o.codigo}: {o.motivo}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function TarjetaReporte({ reporte }: { reporte: NonNullable<MensajeChat["reporte"]> }) {
  const { auth } = useAuth();
  const usuario = [auth?.user?.name, auth?.user?.surname].filter(Boolean).join(" ");
  const whatsapp = urlReporteSoporte({
    reporte,
    empresa: auth?.company?.name,
    usuario,
    email: auth?.user?.email,
  });
  return (
    <div className="rounded-xl border bg-white p-3 text-xs shadow-sm" data-testid="agente-reporte">
      <p className="font-heading text-sm font-bold">Reporte {reporte.numero}</p>
      <p className="mt-1 text-muted-foreground">
        Está guardado, pero soporte aún no lo recibe. Envíalo por WhatsApp: el mensaje ya va escrito
        con lo que revisé. Soporte lo revisa y te responde por ese mismo chat.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <WhatsAppIcon className="h-3.5 w-3.5" />
          Enviar a soporte por WhatsApp
        </a>
        {reporte.centroAyudaUrl ? (
          <a
            href={reporte.centroAyudaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-primary px-2.5 py-1 font-medium text-primary hover:bg-primary/5"
          >
            Centro de Ayuda
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </div>
  );
}
