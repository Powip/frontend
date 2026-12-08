"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAdminPartnerWebhook, useAdminPartnerWebhookDeliveries } from "@/hooks/usePartnerConnections";
import type { OrderStatus } from "@/interfaces/IOrder";
import { diaCorto, haceTexto, horaLima } from "@/lib/superadmin/fechas";
import {
  actorLabel,
  adminResendWebhookDelivery,
  adminRotateWebhookSecret,
  adminSetWebhookActive,
  adminTestWebhook,
  adminUpsertWebhook,
  mensajeErrorPartner,
  type PartnerConnection,
  type PartnerWebhook,
  type PartnerWebhookDelivery,
  type PartnerWebhookDisabledReason,
  type PartnerWebhookInput,
  type PartnerWebhookTestResult,
} from "@/services/partnerConnectionsService";
import { ORDER_STATUS_LABEL } from "@/utils/domain/orders-status-flow";
import { Botones, Campo, ESTILO_CAMPO, Nota } from "./acciones/ui";
import { Dato } from "./fichaUi";
import { Pastilla } from "./ui";

// FEAT-38 T3 — «Webhook» dentro de cada conexión con un partner (ficha del cliente, superadmin): a dónde se avisan los
// cambios de estado de los pedidos. Configurar la URL, el header y los estados; ver el secreto de firma (una sola vez,
// al crear o rotar); activar o pausar; mandar una prueba; y revisar las últimas 50 entregas con su reenvío.
// El secreto vive solo en el estado del diálogo que lo muestra y nunca en la caché de React Query (por eso crear y rotar
// no usan `useMutation`), igual que la clave de API de T1.

export const AVISO_SECRETO_NUEVO =
  "Este secreto se muestra una sola vez. Envíaselo a Wizybot por un enlace de un solo uso, nunca por correo ni WhatsApp. Si se pierde, hay que rotarlo.";

const BOTON =
  "rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-pc-border disabled:hover:text-inherit";

/** Los estados que se pueden avisar, en el orden del flujo del pedido (los mismos que valida el backend). */
const ESTADOS_PEDIDO: OrderStatus[] = [
  "INCOMPLETE",
  "PREVENTA",
  "PENDIENTE",
  "PREPARADO",
  "LLAMADO",
  "ASIGNADO_A_GUIA",
  "EN_ENVIO",
  "DESPACHADO",
  "ENTREGADO",
  "ANULADO",
];

/** Etiqueta en español de un estado de pedido; uno que la pantalla no conoce sale tal cual. */
const etiquetaPedido = (estado: string): string => ORDER_STATUS_LABEL[estado as OrderStatus] ?? estado;

const nombreTienda = (c: PartnerConnection) => c.storeName ?? c.storeId;

/** «10-12-2026 10:00», en hora de Lima. */
const fechaHora = (iso: string | null | undefined): string => (iso ? `${diaCorto(iso, true)} ${horaLima(new Date(iso))}` : "—");

const minuscula = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);

// ─── Estado del webhook ──────────────────────────────────────────────────────

type Tono = "ok" | "warn" | "bad" | "neutro";

const MOTIVO_DESACTIVADO: Record<PartnerWebhookDisabledReason, { estado: string; detalle: string }> = {
  manual: { estado: "Pausado por Powip", detalle: "" },
  gone: { estado: "Desactivado: la URL ya no existe (410)", detalle: "la URL ya no existe (410)" },
  failing: { estado: "Desactivado: fallas durante 24 h", detalle: "fallas durante 24 h" },
};

function estadoDelWebhook(w: PartnerWebhook): { texto: string; tono: Tono } {
  if (w.active) return { texto: "Activo", tono: "ok" };
  const motivo = MOTIVO_DESACTIVADO[w.disabledReason ?? "manual"] ?? MOTIVO_DESACTIVADO.manual;
  return { texto: motivo.estado, tono: w.disabledReason === "manual" || !w.disabledReason ? "warn" : "bad" };
}

/** Quién y cuándo lo apagó. Una desactivación automática no tiene usuario: sale «Powip (automático)». */
function notaDeDesactivacion(w: PartnerWebhook): string | null {
  if (w.active) return null;
  const cuando = w.disabledAt ? ` el ${fechaHora(w.disabledAt)}` : "";
  if (w.disabledReason === "gone" || w.disabledReason === "failing") {
    return `Desactivado por ${actorLabel("system", null)}${cuando}: ${MOTIVO_DESACTIVADO[w.disabledReason].detalle}.`;
  }
  return w.disabledAt ? `Pausado el ${fechaHora(w.disabledAt)}.` : null;
}

// ─── Entregas ────────────────────────────────────────────────────────────────

const EVENTO: Record<string, string> = {
  "order.created": "Pedido creado",
  "order.status_changed": "Cambio de estado",
};

const ESTADO_ENTREGA: Record<string, { texto: string; tono: Tono }> = {
  pending: { texto: "En cola", tono: "neutro" },
  sending: { texto: "Enviando", tono: "neutro" },
  succeeded: { texto: "Entregada", tono: "ok" },
  failed: { texto: "Con falla, se reintenta", tono: "warn" },
  dead: { texto: "Sin más intentos", tono: "bad" },
  skipped: { texto: "Omitida", tono: "neutro" },
};

/**
 * Motivos en código (`last_error`) que escribe el despachador de ms-integrations, y los códigos de error de «Enviar
 * prueba», en español. Uno que no está acá se muestra tal cual (nunca queda vacío). Los de D-LEAD y la conexión inactiva
 * tienen su propia lectura en `describirEntrega`; acá van también, por si salen con otro estado.
 */
const MOTIVO_ENTREGA: Record<string, string> = {
  expired: "Venció antes de entregarse",
  connection_inactive: "Descartada: la conexión no estaba activa",
  order_not_visible: "El pedido no es visible para Wizybot",
  awaiting_confirmation: "Esperando que se confirme el pedido",
  lead_not_confirmed: "El pedido no se confirmó a tiempo",
  lead_superseded: "Incluido en el aviso de confirmación",
  status_filtered: "El estado no está entre los que se avisan",
  build_failed: "No se pudo armar el aviso",
  decrypt_failed: "No se pudo leer el secreto guardado",
  header_invalid: "El header guardado ya no es válido; vuelve a cargarlo",
  ssrf_blocked: "La URL se bloqueó por seguridad",
  ventas_unavailable: "Powip no pudo leer el pedido; se reintenta solo",
  attribution_unavailable: "Powip no pudo comprobar de quién es el pedido; se reintenta solo",
  internal_error: "Error interno de Powip",
  http_error: "El servidor respondió con error",
  network_error: "No se pudo conectar con la URL",
  timeout: "La URL no respondió a tiempo",
};

/** Un 410 es la URL que ya no existe: el backend lo guarda como `http_error` con el código 410. */
function motivoDeEntrega(e: PartnerWebhookDelivery): string | null {
  if (!e.lastError) return null;
  if (e.lastError === "http_error" && e.lastStatusCode === 410) return "La URL ya no existe (410)";
  return MOTIVO_ENTREGA[e.lastError] ?? e.lastError;
}

/** Estado del pedido en el aviso, «Anterior → Actual». El actual puede faltar (columna nula): sale «—». */
function estadoDelPedido(e: PartnerWebhookDelivery): string {
  const actual = e.status ? etiquetaPedido(e.status) : "—";
  return e.previousStatus ? `${etiquetaPedido(e.previousStatus)} → ${actual}` : actual;
}

interface DescripcionEntrega {
  texto: string;
  tono: Tono;
  /** Motivo en español, debajo del estado. */
  motivo: string | null;
  reenviable: boolean;
}

/**
 * Cómo se lee una entrega. Los motivos de D-LEAD (el pedido todavía por confirmar) no son fallas de Wizybot y se dicen
 * en español. Se ofrece «Reenviar» en `dead`, `failed` y `skipped`, salvo donde el backend igual responde 409: lo que se
 * descartó con la conexión inactiva (decisión 6), lo diferido (ya se mira solo) y lo incluido en el aviso de confirmación.
 */
function describirEntrega(e: PartnerWebhookDelivery): DescripcionEntrega {
  const error = e.lastError;
  if (e.state === "failed" && error === "awaiting_confirmation") {
    return { texto: "Esperando que se confirme el pedido", tono: "neutro", motivo: null, reenviable: false };
  }
  if (e.state === "skipped" && error === "lead_not_confirmed") {
    return { texto: "El pedido no se confirmó a tiempo", tono: "neutro", motivo: null, reenviable: true };
  }
  if (e.state === "skipped" && error === "lead_superseded") {
    return { texto: "Incluido en el aviso de confirmación", tono: "neutro", motivo: null, reenviable: false };
  }
  if (e.state === "dead" && error === "connection_inactive") {
    return { texto: "Descartada: la conexión no estaba activa", tono: "neutro", motivo: null, reenviable: false };
  }
  const base = ESTADO_ENTREGA[e.state] ?? { texto: e.state, tono: "neutro" as const };
  return {
    ...base,
    motivo: motivoDeEntrega(e),
    reenviable: e.state === "dead" || e.state === "failed" || e.state === "skipped",
  };
}

function TablaEntregas({ entregas, ocupado, onReenviar }: { entregas: PartnerWebhookDelivery[]; ocupado: boolean; onReenviar: (e: PartnerWebhookDelivery) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12px]">
        <thead>
          <tr className="border-b border-pc-border-soft text-pc-text-muted">
            <th className="py-1 pr-2 font-semibold">Evento</th>
            <th className="py-1 pr-2 font-semibold">Pedido</th>
            <th className="py-1 pr-2 font-semibold">Entrega</th>
            <th className="py-1 pr-2 font-semibold">Intentos</th>
            <th className="py-1 pr-2 font-semibold">Último código</th>
            <th className="py-1 pr-2 font-semibold">Vence</th>
            <th className="py-1 font-semibold">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entregas.map((e) => {
            const d = describirEntrega(e);
            return (
              <tr key={e.id} className="border-b border-pc-border-soft align-top last:border-0">
                <td className="py-1.5 pr-2">
                  <span className="block font-medium" title={e.eventType}>
                    {EVENTO[e.eventType] ?? e.eventType}
                  </span>
                  <span className="block font-mono text-[11px] text-pc-text-muted">{e.eventId}</span>
                </td>
                <td className="py-1.5 pr-2">{estadoDelPedido(e)}</td>
                <td className="py-1.5 pr-2">
                  <Pastilla tono={d.tono} className="whitespace-normal">
                    {d.texto}
                  </Pastilla>
                  {d.motivo && <span className="mt-0.5 block text-pc-text-muted">{d.motivo}</span>}
                </td>
                <td className="py-1.5 pr-2">{e.attempts}</td>
                <td className="py-1.5 pr-2">{e.lastStatusCode ?? "—"}</td>
                <td className="py-1.5 pr-2">{fechaHora(e.expiresAt)}</td>
                <td className="py-1.5 text-right">
                  {d.reenviable && (
                    <button type="button" disabled={ocupado} aria-label={`Reenviar ${e.eventId}`} onClick={() => onReenviar(e)} className={BOTON}>
                      Reenviar
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Prueba ──────────────────────────────────────────────────────────────────

function textoDePrueba(r: PartnerWebhookTestResult): string {
  if (r.ok) return r.status === undefined ? `Respondió en ${r.latencyMs} ms.` : `Respondió ${r.status} en ${r.latencyMs} ms.`;
  if (r.status !== undefined) return `La prueba falló: respondió ${r.status} en ${r.latencyMs} ms.`;
  // Se baja la inicial solo del texto traducido; un código que la pantalla no conoce sale como llegó.
  const traducido = r.error ? MOTIVO_ENTREGA[r.error] : undefined;
  const motivo = traducido ? minuscula(traducido) : (r.error ?? "sin respuesta");
  return `La prueba falló: ${motivo} (${r.latencyMs} ms).`;
}

// ─── Formulario ──────────────────────────────────────────────────────────────

const mismoConjunto = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * URL, header y estados. Con webhook, arranca con lo guardado; el valor del header nunca vuelve del backend, así que su
 * campo queda vacío (vacío = no se cambia). Cambiar el nombre del header exige escribir también el valor (si no, el
 * backend responde 400 `header_value_required`): se avisa acá y no se deja guardar.
 */
function Formulario({
  id,
  webhook,
  ocupado,
  onGuardar,
}: {
  id: string;
  webhook: PartnerWebhook | null;
  ocupado: boolean;
  onGuardar: (input: PartnerWebhookInput) => Promise<boolean>;
}) {
  const [url, setUrl] = useState(webhook?.url ?? "");
  const [nombre, setNombre] = useState(webhook?.authHeaderName ?? "");
  const [valor, setValor] = useState("");
  const [quitar, setQuitar] = useState(false);
  const [todos, setTodos] = useState(!webhook || webhook.statuses.length === 0);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set(webhook?.statuses ?? []));

  const nombreActual = webhook?.authHeaderName ?? "";
  const urlLimpia = url.trim();
  const nombreLimpio = nombre.trim();
  const valorLimpio = valor.trim();
  const estados = todos ? [] : ESTADOS_PEDIDO.filter((e) => elegidos.has(e));

  const nombreCambia = nombreLimpio !== "" && nombreLimpio !== nombreActual;
  const faltaValor = nombreCambia && valorLimpio === "" && !quitar;
  const sinEstados = !todos && estados.length === 0;
  const hayCambios =
    !webhook ||
    urlLimpia !== webhook.url ||
    valorLimpio !== "" ||
    quitar ||
    nombreCambia ||
    !mismoConjunto(estados, webhook.statuses);
  const puedeGuardar = urlLimpia !== "" && !faltaValor && !sinEstados && hayCambios;

  const alternar = (estado: string) =>
    setElegidos((previos) => {
      const siguientes = new Set(previos);
      if (siguientes.has(estado)) siguientes.delete(estado);
      else siguientes.add(estado);
      return siguientes;
    });

  const guardar = async () => {
    const input: PartnerWebhookInput = { url: urlLimpia, statuses: estados };
    if (quitar) {
      input.authHeaderValue = null;
    } else {
      if (nombreCambia) input.authHeaderName = nombreLimpio;
      if (valorLimpio) input.authHeaderValue = valorLimpio;
    }
    // El valor del header no se queda en pantalla una vez guardado.
    if (await onGuardar(input)) {
      setValor("");
      setQuitar(false);
    }
  };

  return (
    <fieldset disabled={ocupado} className="m-0 min-w-0 space-y-3 border-0 p-0">
      <Campo id={`webhook-url-${id}`} label="URL del webhook">
        <input
          id={`webhook-url-${id}`}
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          autoComplete="off"
          spellCheck={false}
          className={ESTILO_CAMPO}
        />
        <p className="text-[12px] text-pc-text-muted">Tiene que ser https, con un dominio (no una IP) y sin usuario ni contraseña.</p>
      </Campo>

      <div className="grid gap-3 sm:grid-cols-2">
        <Campo id={`webhook-header-nombre-${id}`} label="Nombre del header">
          <input
            id={`webhook-header-nombre-${id}`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Authorization"
            disabled={quitar}
            autoComplete="off"
            spellCheck={false}
            className={ESTILO_CAMPO}
          />
        </Campo>
        <Campo id={`webhook-header-valor-${id}`} label="Valor del header">
          <input
            id={`webhook-header-valor-${id}`}
            type="password"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            disabled={quitar}
            autoComplete="new-password"
            spellCheck={false}
            className={ESTILO_CAMPO}
          />
        </Campo>
      </div>
      {webhook?.authHeaderName && (
        <p className="text-[12px] text-pc-text-muted">
          {webhook.authHeaderLast4
            ? `Valor guardado: termina en ${webhook.authHeaderLast4}. Déjalo vacío para no cambiarlo.`
            : "Hay un valor guardado, que no se muestra. Déjalo vacío para no cambiarlo."}
        </p>
      )}
      {webhook?.authHeaderName && (
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={quitar} onChange={(e) => setQuitar(e.target.checked)} />
          Quitar el header de autorización
        </label>
      )}
      {faltaValor && <Nota tono="warn">Para poner o cambiar el nombre del header hay que escribir también su valor.</Nota>}

      <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
        <legend className="mb-1 font-medium">Estados que se avisan</legend>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Todos los estados
        </label>
        {!todos && (
          <div className="grid gap-1 pl-5 sm:grid-cols-2">
            {ESTADOS_PEDIDO.map((estado) => (
              <label key={estado} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={elegidos.has(estado)} onChange={() => alternar(estado)} />
                {etiquetaPedido(estado)}
              </label>
            ))}
          </div>
        )}
        {sinEstados && <p className="text-[12px] text-red-700">Elige al menos un estado.</p>}
      </fieldset>

      <div>
        <button
          type="button"
          onClick={() => void guardar()}
          disabled={!puedeGuardar}
          className="rounded-lg bg-pc-primary px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          {webhook ? "Guardar cambios" : "Crear webhook"}
        </button>
      </div>
    </fieldset>
  );
}

// ─── Diálogos ────────────────────────────────────────────────────────────────

/** El secreto de firma, una sola vez. Al cerrarse el diálogo el componente se desmonta y el secreto se pierde. */
function SecretoDialog({ secreto, tienda, onClose }: { secreto: string; tienda: string; onClose: () => void }) {
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(secreto);
      toast.success("Secreto copiado");
    } catch {
      toast.error("No se pudo copiar el secreto. Selecciónalo y cópialo a mano.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(abierto) => {
        if (!abierto) onClose();
      }}
    >
      {/* Sin el secreto a la vista no hay cómo recuperarlo: ni un clic afuera, ni Escape, ni la X lo cierran; solo «Cerrar». */}
      <DialogContent
        className="sm:max-w-md"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Secreto de firma</DialogTitle>
          <DialogDescription>{`Webhook de Wizybot con ${tienda}`}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <Nota tono="warn">{AVISO_SECRETO_NUEVO}</Nota>
          <Campo id="partner-webhook-secreto" label="Secreto">
            <div className="flex gap-2">
              <input
                id="partner-webhook-secreto"
                readOnly
                value={secreto}
                autoComplete="off"
                spellCheck={false}
                onFocus={(e) => e.currentTarget.select()}
                className={`${ESTILO_CAMPO} font-mono`}
              />
              <button type="button" onClick={() => void copiar()} className={BOTON}>
                Copiar
              </button>
            </div>
          </Campo>
          <p className="text-[12px] text-pc-text-muted">Para verificar la firma, la clave es el texto completo, con el prefijo whsec_.</p>
          <Botones onClose={onClose} guardando={false} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RotarDialog({ tienda, guardando, onConfirm, onClose }: { tienda: string; guardando: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <AlertDialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && !guardando) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Rotar secreto</AlertDialogTitle>
          <AlertDialogDescription>
            {`${tienda}: el secreto anterior deja de servir en el acto y Wizybot tiene que usar el nuevo para verificar las firmas. El nuevo se muestra una sola vez.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
          <button
            type="button"
            onClick={onConfirm}
            disabled={guardando}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            {guardando ? "Rotando…" : "Rotar"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ─── Sección ─────────────────────────────────────────────────────────────────

/** Qué se vuelve a pedir después de una acción. */
type Refrescar = "config" | "entregas";

export function PartnerWebhookSection({ conexion, now }: { conexion: PartnerConnection; now?: Date }) {
  const consulta = useAdminPartnerWebhook(conexion.id);
  const webhook = consulta.data;
  const entregas = useAdminPartnerWebhookDeliveries(conexion.id, !!webhook);
  const [secreto, setSecreto] = useState<string | null>(null);
  const [rotando, setRotando] = useState(false);
  const [prueba, setPrueba] = useState<PartnerWebhookTestResult | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);
  const ahora = now ?? new Date();
  const tienda = nombreTienda(conexion);
  const desconectada = conexion.status === "disconnected";
  const conexionActiva = conexion.status === "active";

  /** Una acción a la vez. Salga como salga, vuelve a pedir lo que corresponde: si falló sin respuesta clara, pudo haberse hecho. */
  const correr = async <T,>(fn: () => Promise<T>, refrescar: Refrescar[]): Promise<{ valor: T } | undefined> => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setOcupado(true);
    try {
      return { valor: await fn() };
    } catch (e) {
      toast.error(mensajeErrorPartner(e));
      return undefined;
    } finally {
      enCurso.current = false;
      setOcupado(false);
      if (refrescar.includes("config")) void consulta.refetch();
      if (refrescar.includes("entregas")) void entregas.refetch();
    }
  };

  const guardar = async (input: PartnerWebhookInput): Promise<boolean> => {
    // El secreto pasa directo al estado: no por `useMutation`, que lo dejaría en la caché de React Query.
    const r = await correr(() => adminUpsertWebhook(conexion.id, input), ["config"]);
    if (!r) return false;
    if (r.valor.signingSecret) setSecreto(r.valor.signingSecret);
    toast.success(r.valor.signingSecret ? "Webhook creado" : "Webhook actualizado");
    return true;
  };

  const rotar = async () => {
    const r = await correr(() => adminRotateWebhookSecret(conexion.id), ["config"]);
    if (!r) return;
    if (!r.valor) {
      // Sin el secreto no hay nada que mostrar: no se cierra la confirmación en silencio, se avisa y se puede volver a rotar.
      toast.error("El servidor no devolvió el secreto nuevo. Si se rotó, el anterior ya no sirve: rótalo otra vez para ver el nuevo.");
      return;
    }
    setRotando(false);
    setSecreto(r.valor);
  };

  const cambiarActivo = async (activo: boolean) => {
    if (await correr(() => adminSetWebhookActive(conexion.id, activo), ["config"])) {
      toast.success(activo ? "Webhook activado" : "Webhook pausado");
    }
  };

  const probar = async () => {
    setPrueba(null);
    const r = await correr(() => adminTestWebhook(conexion.id), []);
    if (r) setPrueba(r.valor);
  };

  const reenviar = async (entrega: PartnerWebhookDelivery) => {
    if (await correr(() => adminResendWebhookDelivery(conexion.id, entrega.id), ["entregas"])) toast.success("Entrega reenviada");
  };

  const cuerpo = () => {
    if (consulta.isError && webhook === undefined) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-pc-bad">No se pudo leer el webhook.</p>
          <button type="button" onClick={() => void consulta.refetch()} className={BOTON}>
            Reintentar
          </button>
        </div>
      );
    }
    if (webhook === undefined) return <p className="text-[13px] text-pc-text-muted">Cargando…</p>;

    if (webhook === null) {
      if (desconectada) return <p className="text-[13px] text-pc-text-muted">Sin webhook configurado.</p>;
      return (
        <>
          <p className="text-[13px] text-pc-text-muted">Todavía no tiene webhook. Al crearlo se muestra el secreto de firma, una sola vez.</p>
          <Formulario key="nuevo" id={conexion.id} webhook={null} ocupado={ocupado} onGuardar={guardar} />
        </>
      );
    }

    const estado = estadoDelWebhook(webhook);
    const nota = notaDeDesactivacion(webhook);
    return (
      <>
        <dl className="space-y-1">
          <Dato label="Estado">
            <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>
          </Dato>
          <Dato label="Último éxito">{haceTexto(webhook.lastSuccessAt, ahora)}</Dato>
          <Dato label="Fallas seguidas">{String(webhook.consecutiveFailures)}</Dato>
          <Dato label="Avisa los cambios desde">{fechaHora(webhook.deliverFrom)}</Dato>
        </dl>
        {nota && <Nota>{nota}</Nota>}
        {!webhook.active && !desconectada && (
          <Nota tono="warn">
            Al activar, los cambios ocurridos mientras estuvo pausado no se envían. Lo que ya estaba en cola sale, si no venció.
          </Nota>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {webhook.active ? (
            <button type="button" disabled={ocupado} onClick={() => void cambiarActivo(false)} className={BOTON}>
              Pausar
            </button>
          ) : (
            !desconectada && (
              <button type="button" disabled={ocupado} onClick={() => void cambiarActivo(true)} className={BOTON}>
                Activar
              </button>
            )
          )}
          {!desconectada && (
            <button type="button" disabled={ocupado} onClick={() => setRotando(true)} className={BOTON}>
              Rotar secreto
            </button>
          )}
          <button type="button" disabled={ocupado || !conexionActiva} onClick={() => void probar()} className={BOTON}>
            Enviar prueba
          </button>
          {!conexionActiva && <span className="text-[12px] text-pc-text-muted">La conexión no está activa</span>}
        </div>
        {prueba && (
          <p role="status" className={`text-[13px] ${prueba.ok ? "text-pc-ok" : "text-pc-bad"}`}>
            {textoDePrueba(prueba)}
          </p>
        )}

        {desconectada ? (
          <dl className="space-y-1">
            <Dato label="URL">{webhook.url}</Dato>
            <Dato label="Estados que se avisan">
              {webhook.statuses.length === 0 ? "Todos" : webhook.statuses.map(etiquetaPedido).join(", ")}
            </Dato>
          </dl>
        ) : (
          <Formulario
            key={`${webhook.url}|${webhook.authHeaderName ?? ""}|${webhook.statuses.join(",")}`}
            id={conexion.id}
            webhook={webhook}
            ocupado={ocupado}
            onGuardar={guardar}
          />
        )}

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-[12px] font-semibold text-pc-text-muted">Últimas entregas</h5>
            <button type="button" disabled={entregas.isFetching} onClick={() => void entregas.refetch()} className={BOTON}>
              Actualizar
            </button>
          </div>
          {entregas.isError && !entregas.data ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13px] text-pc-bad">No se pudieron leer las entregas.</p>
              <button type="button" onClick={() => void entregas.refetch()} className={BOTON}>
                Reintentar
              </button>
            </div>
          ) : !entregas.data ? (
            <p className="text-[13px] text-pc-text-muted">Cargando entregas…</p>
          ) : entregas.data.length === 0 ? (
            <p className="text-[13px] text-pc-text-muted">Todavía no hay entregas.</p>
          ) : (
            <TablaEntregas entregas={entregas.data} ocupado={ocupado} onReenviar={(e) => void reenviar(e)} />
          )}
        </div>
      </>
    );
  };

  return (
    <section aria-label={`Webhook de ${tienda}`} className="space-y-3 border-t border-pc-border-soft pt-3">
      <h4 className="text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">Webhook</h4>
      {cuerpo()}
      {rotando && <RotarDialog tienda={tienda} guardando={ocupado} onConfirm={() => void rotar()} onClose={() => setRotando(false)} />}
      {secreto && <SecretoDialog secreto={secreto} tienda={tienda} onClose={() => setSecreto(null)} />}
    </section>
  );
}
