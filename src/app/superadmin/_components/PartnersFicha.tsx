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
import { useAdminPartnerConnections } from "@/hooks/usePartnerConnections";
import { haceTexto } from "@/lib/superadmin/fechas";
import {
  adminCreateConnection,
  adminGenerateKey,
  adminRevokeKey,
  adminSetConnectionState,
  adminSetReadScope,
  mensajeErrorPartner,
  PARTNER_READ_SCOPE_LABEL,
  type PartnerApiKey,
  type PartnerConnection,
  type PartnerConnectionAction,
  type PartnerConnectionStatus,
  type PartnerReadScope,
} from "@/services/partnerConnectionsService";
import { Botones, Campo, DialogoAccion, ESTILO_CAMPO, Nota } from "./acciones/ui";
import { Dato, Seccion } from "./fichaUi";
import { PartnerWebhookSection } from "./PartnerWebhookSection";
import { Pastilla } from "./ui";

// FEAT-38 T1 — «Integraciones con partners» en la ficha de un cliente: conectar una tienda con Wizybot (y elegir qué
// pedidos ve, T2), emitir y revocar sus claves, cambiar ese alcance, suspender o desconectar. Cada cambio pide
// confirmación y lo hace solo un superadmin (el backend lo vuelve a comprobar). La clave completa existe una sola vez,
// en el diálogo que la muestra: vive en el estado de este componente y nunca en la caché de React Query (por eso las
// acciones no usan `useMutation`). Cada conexión trae además su sección «Webhook» (T3, `PartnerWebhookSection`).

const MAX_CLAVES_ACTIVAS = 2;

export const AVISO_CLAVE_NUEVA =
  "Esta clave se muestra una sola vez. Envíasela a Wizybot por un enlace de un solo uso, nunca por correo ni WhatsApp.";

const ESTADO: Record<PartnerConnectionStatus, { texto: string; tono: "ok" | "warn" | "bad" | "neutro" }> = {
  pending_consent: { texto: "Esperando autorización del cliente", tono: "warn" },
  active: { texto: "Activa", tono: "ok" },
  suspended: { texto: "Suspendida", tono: "bad" },
  disconnected: { texto: "Desconectada", tono: "neutro" },
};

const BOTON =
  "rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-pc-border disabled:hover:text-inherit";

type Tienda = { id: string; name: string };

const ALCANCES = Object.keys(PARTNER_READ_SCOPE_LABEL) as PartnerReadScope[];
const esAlcance = (valor: string): valor is PartnerReadScope => (ALCANCES as string[]).includes(valor);

/**
 * Qué implica cada alcance, en chico, debajo del selector. Es una decisión de privacidad: se dice qué cambia al elegirla.
 * La usan «Conectar» y «Cambiar alcance» para que los textos no se desfasen.
 */
const notaDeAlcance = (alcance: PartnerReadScope) =>
  alcance === "all_store_orders"
    ? "Wizybot tiene que mandar el teléfono del cliente para leer un pedido, y recibe por webhook los cambios de todos los pedidos de la tienda."
    : "Ve solo los pedidos que Wizybot marque como cerrados por él (atribución), desde que la tienda los confirma. Los cambios de estado de antes de marcarlos puede que no le lleguen por webhook.";

/** El selector de alcance y su texto chico. Con `vacio`, arranca sin elegir y hay que elegir a conciencia. */
function SelectorAlcance({
  valor,
  vacio,
  guardando,
  onChange,
}: {
  valor: PartnerReadScope | "";
  vacio?: string;
  guardando: boolean;
  onChange: (alcance: PartnerReadScope | "") => void;
}) {
  return (
    <Campo id="partner-alcance" label="Pedidos que Wizybot puede ver">
      <select
        id="partner-alcance"
        value={valor}
        onChange={(e) => onChange(esAlcance(e.target.value) ? e.target.value : "")}
        disabled={guardando}
        className={ESTILO_CAMPO}
      >
        {vacio && <option value="">{vacio}</option>}
        {ALCANCES.map((a) => (
          <option key={a} value={a}>
            {PARTNER_READ_SCOPE_LABEL[a]}
          </option>
        ))}
      </select>
      {valor && <p className="text-[12px] text-pc-text-muted">{notaDeAlcance(valor)}</p>}
    </Campo>
  );
}

const nombreTienda = (c: PartnerConnection) => c.storeName ?? c.storeId;
const claveCorta = (k: PartnerApiKey) => `${k.prefix}…${k.last4}`;

/** Lo que se confirma antes de llamar al backend. */
type Pendiente =
  | { tipo: "revocar"; conexion: PartnerConnection; clave: PartnerApiKey }
  | { tipo: "estado"; conexion: PartnerConnection; accion: PartnerConnectionAction };

const TEXTOS_ESTADO: Record<PartnerConnectionAction, { titulo: string; confirmar: string; descripcion: string; exito: string; peligro: boolean }> = {
  suspend: {
    titulo: "Suspender conexión",
    confirmar: "Suspender",
    descripcion: "Las claves dejan de funcionar desde la siguiente llamada, hasta que se reactive la conexión.",
    exito: "Conexión suspendida",
    peligro: true,
  },
  reactivate: {
    titulo: "Reactivar conexión",
    confirmar: "Reactivar",
    descripcion: "Si el cliente ya autorizó la conexión, las claves vuelven a funcionar; si no, queda esperando su autorización.",
    exito: "Conexión reactivada",
    peligro: false,
  },
  disconnect: {
    titulo: "Desconectar conexión",
    confirmar: "Desconectar",
    descripcion: "Es definitivo: las claves dejan de funcionar y, para volver a conectar la tienda, hay que crear otra conexión.",
    exito: "Conexión desconectada",
    peligro: true,
  },
};

function textosPendiente(p: Pendiente) {
  if (p.tipo === "revocar") {
    return {
      titulo: "Revocar clave",
      confirmar: "Revocar",
      descripcion: `La clave ${claveCorta(p.clave)} deja de funcionar desde la siguiente llamada. No se puede deshacer.`,
      peligro: true,
    };
  }
  return TEXTOS_ESTADO[p.accion];
}

function ConfirmarDialog({
  pendiente,
  guardando,
  onConfirm,
  onClose,
}: {
  pendiente: Pendiente;
  guardando: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = textosPendiente(pendiente);
  return (
    <AlertDialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && !guardando) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t.titulo}</AlertDialogTitle>
          <AlertDialogDescription>{`${nombreTienda(pendiente.conexion)}: ${t.descripcion}`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
          <button
            type="button"
            onClick={onConfirm}
            disabled={guardando}
            className={`rounded-lg px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50 ${t.peligro ? "bg-red-600" : "bg-pc-primary"}`}
          >
            {guardando ? "Guardando…" : t.confirmar}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ConectarDialog({
  tiendas,
  guardando,
  onConfirm,
  onClose,
}: {
  tiendas: Tienda[];
  guardando: boolean;
  onConfirm: (storeId: string, readScope: PartnerReadScope) => void;
  onClose: () => void;
}) {
  const [storeId, setStoreId] = useState(tiendas.length === 1 ? tiendas[0].id : "");
  // Sin alcance elegido de entrada: es una decisión de privacidad y se toma a conciencia.
  const [readScope, setReadScope] = useState<PartnerReadScope | "">("");
  return (
    <DialogoAccion
      titulo="Conectar Wizybot"
      descripcion="Elige la tienda que va a usar Wizybot y qué pedidos puede ver. El cliente tiene que autorizarlo antes de que las claves funcionen."
      guardando={guardando}
      onClose={onClose}
    >
      <Campo id="partner-tienda" label="Tienda">
        <select id="partner-tienda" value={storeId} onChange={(e) => setStoreId(e.target.value)} disabled={guardando} className={ESTILO_CAMPO}>
          {tiendas.length !== 1 && <option value="">Elige una tienda</option>}
          {tiendas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Campo>
      <SelectorAlcance valor={readScope} vacio="Elige qué pedidos" guardando={guardando} onChange={setReadScope} />
      <Botones
        onClose={onClose}
        onConfirm={() => readScope && onConfirm(storeId, readScope)}
        guardando={guardando}
        deshabilitado={!storeId || !readScope}
      />
    </DialogoAccion>
  );
}

/** Cambiar qué pedidos ve Wizybot en una conexión. Ampliar pide que el cliente vuelva a autorizar; achicar no pide nada. */
function AlcanceDialog({
  conexion,
  guardando,
  onConfirm,
  onClose,
}: {
  conexion: PartnerConnection;
  guardando: boolean;
  onConfirm: (readScope: PartnerReadScope) => void;
  onClose: () => void;
}) {
  const [readScope, setReadScope] = useState<PartnerReadScope>(conexion.readScope);
  const amplia = conexion.readScope === "partner_orders" && readScope === "all_store_orders";
  const achica = conexion.readScope === "all_store_orders" && readScope === "partner_orders";
  return (
    <DialogoAccion
      titulo="Pedidos que ve Wizybot"
      descripcion={`Conexión de Wizybot con ${nombreTienda(conexion)}.`}
      guardando={guardando}
      onClose={onClose}
    >
      <SelectorAlcance valor={readScope} guardando={guardando} onChange={(a) => a && setReadScope(a)} />
      {amplia && (
        <Nota tono="warn">
          El cliente tiene que volver a autorizar la conexión con el texto nuevo. Hasta que lo haga, las claves responden 403 y Wizybot no puede leer nada.
        </Nota>
      )}
      {achica && (
        <Nota>
          Wizybot deja de ver los pedidos que no cerró desde la próxima llamada, y deja de recibir sus webhooks. No hace falta una nueva autorización.
        </Nota>
      )}
      <Botones onClose={onClose} onConfirm={() => onConfirm(readScope)} guardando={guardando} deshabilitado={readScope === conexion.readScope} />
    </DialogoAccion>
  );
}

/** La clave completa, una sola vez. Al cerrarse el diálogo el componente se desmonta y la clave se pierde. */
function ClaveNuevaDialog({ clave, tienda, onClose }: { clave: string; tienda: string; onClose: () => void }) {
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(clave);
      toast.success("Clave copiada");
    } catch {
      toast.error("No se pudo copiar la clave. Selecciónala y cópiala a mano.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(abierto) => {
        if (!abierto) onClose();
      }}
    >
      {/* Sin la clave a la vista no hay cómo recuperarla: ni un clic afuera, ni Escape, ni la X la cierran; solo «Cerrar». */}
      <DialogContent
        className="sm:max-w-md"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Clave nueva</DialogTitle>
          <DialogDescription>{`Conexión de Wizybot con ${tienda}`}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <Nota tono="warn">{AVISO_CLAVE_NUEVA}</Nota>
          <Campo id="partner-clave-nueva" label="Clave">
            <div className="flex gap-2">
              <input
                id="partner-clave-nueva"
                readOnly
                value={clave}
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
          <Botones onClose={onClose} guardando={false} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Claves({
  conexion,
  now,
  ocupado,
  onRevocar,
}: {
  conexion: PartnerConnection;
  now: Date;
  ocupado: boolean;
  onRevocar: (clave: PartnerApiKey) => void;
}) {
  // El backend manda también las revocadas: no se listan, y no cuentan para el tope.
  const activas = conexion.keys.filter((k) => k.status === "active");
  if (activas.length === 0) return <p className="text-[13px] text-pc-text-muted">Sin claves activas.</p>;
  return (
    <ul className="space-y-1.5">
      {activas.map((k) => (
        <li key={k.id} className="flex items-start justify-between gap-2 text-[13px]">
          <span className="min-w-0">
            <span className="font-mono">{claveCorta(k)}</span>
            {k.name && <span className="text-pc-text-muted">{` · ${k.name}`}</span>}
            <span className="block text-[12px] text-pc-text-muted">
              {`Creada ${haceTexto(k.createdAt, now)} · Último uso ${haceTexto(k.lastUsedAt, now)}`}
            </span>
          </span>
          {conexion.status !== "disconnected" && (
            <button type="button" disabled={ocupado} aria-label={`Revocar clave ${claveCorta(k)}`} onClick={() => onRevocar(k)} className={BOTON}>
              Revocar
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Conexion({
  conexion,
  now,
  ocupado,
  onGenerar,
  onRevocar,
  onEstado,
  onAlcance,
}: {
  conexion: PartnerConnection;
  now: Date;
  ocupado: boolean;
  onGenerar: () => void;
  onRevocar: (clave: PartnerApiKey) => void;
  onEstado: (accion: PartnerConnectionAction) => void;
  onAlcance: () => void;
}) {
  const estado = ESTADO[conexion.status];
  const vigente = conexion.status !== "disconnected";
  const activas = conexion.keys.filter((k) => k.status === "active").length;
  const sinCupo = activas >= MAX_CLAVES_ACTIVAS;
  return (
    <section aria-label={`${conexion.partnerLabel} · ${nombreTienda(conexion)}`} className="space-y-2 rounded-lg border border-pc-border-soft p-3">
      <dl className="space-y-1">
        <Dato label="Partner">{conexion.partnerLabel}</Dato>
        <Dato label="Tienda">{nombreTienda(conexion)}</Dato>
        <Dato label="Pedidos que ve">{PARTNER_READ_SCOPE_LABEL[conexion.readScope]}</Dato>
        <Dato label="Estado">
          <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>
        </Dato>
      </dl>
      <Claves conexion={conexion} now={now} ocupado={ocupado} onRevocar={onRevocar} />
      {vigente && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado || sinCupo} onClick={onGenerar} className={BOTON}>
              Generar clave
            </button>
            <button type="button" disabled={ocupado} onClick={onAlcance} className={BOTON}>
              Cambiar alcance
            </button>
            {conexion.status === "suspended" ? (
              <button type="button" disabled={ocupado} onClick={() => onEstado("reactivate")} className={BOTON}>
                Reactivar
              </button>
            ) : (
              <button type="button" disabled={ocupado} onClick={() => onEstado("suspend")} className={BOTON}>
                Suspender
              </button>
            )}
            <button type="button" disabled={ocupado} onClick={() => onEstado("disconnect")} className={BOTON}>
              Desconectar
            </button>
          </div>
          {sinCupo && <p className="text-[12px] text-pc-text-muted">{`Ya tiene ${MAX_CLAVES_ACTIVAS} claves activas: revoca una para generar otra.`}</p>}
        </>
      )}
      <PartnerWebhookSection conexion={conexion} now={now} />
    </section>
  );
}

export function PartnersFicha({ companyId, stores, now }: { companyId: string; stores: Tienda[]; now?: Date }) {
  const lista = useAdminPartnerConnections(companyId);
  const [conectando, setConectando] = useState(false);
  // Solo el id: el diálogo lee la conexión de la lista, que se vuelve a pedir después de cada acción.
  const [alcanceDe, setAlcanceDe] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [claveNueva, setClaveNueva] = useState<{ clave: string; tienda: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);
  const ahora = now ?? new Date();

  /** Una acción a la vez. Salga como salga, vuelve a pedir la lista: si falló sin respuesta clara, pudo haberse hecho. */
  const correr = async <T,>(fn: () => Promise<T>, exito: string | null): Promise<{ valor: T } | undefined> => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setOcupado(true);
    try {
      const valor = await fn();
      if (exito) toast.success(exito);
      return { valor };
    } catch (e) {
      toast.error(mensajeErrorPartner(e));
      return undefined;
    } finally {
      enCurso.current = false;
      setOcupado(false);
      void lista.refetch();
    }
  };

  const conexiones = lista.data;
  // Una tienda con conexión viva no admite otra (409); las desconectadas sí pueden volver a conectarse.
  const conectadas = new Set((conexiones ?? []).filter((c) => c.status !== "disconnected").map((c) => c.storeId));
  const disponibles = stores.filter((s) => !conectadas.has(s.id));
  const conexionDeAlcance = alcanceDe ? conexiones?.find((c) => c.id === alcanceDe) : undefined;

  const conectar = async (storeId: string, readScope: PartnerReadScope) => {
    if (await correr(() => adminCreateConnection({ companyId, partner: "wizybot", storeId, readScope }), "Conexión creada")) setConectando(false);
  };

  const cambiarAlcance = async (c: PartnerConnection, readScope: PartnerReadScope) => {
    if (await correr(() => adminSetReadScope(c.id, readScope), "Alcance actualizado")) setAlcanceDe(null);
  };

  const generar = async (c: PartnerConnection) => {
    // La clave pasa directo al estado: no por `useMutation`, que la dejaría en la caché de React Query.
    const r = await correr(() => adminGenerateKey(c.id), null);
    if (r) setClaveNueva({ clave: r.valor.key, tienda: nombreTienda(c) });
  };

  const confirmar = async () => {
    if (!pendiente) return;
    const hecho =
      pendiente.tipo === "revocar"
        ? await correr(() => adminRevokeKey(pendiente.conexion.id, pendiente.clave.id), "Clave revocada")
        : await correr(() => adminSetConnectionState(pendiente.conexion.id, pendiente.accion), TEXTOS_ESTADO[pendiente.accion].exito);
    if (hecho) setPendiente(null);
  };

  return (
    <Seccion titulo="Integraciones con partners">
      {lista.isError && !conexiones ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-pc-bad">No se pudieron leer las integraciones con partners.</p>
          <button type="button" onClick={() => void lista.refetch()} className={BOTON}>
            Reintentar
          </button>
        </div>
      ) : !conexiones ? (
        <p className="text-[13px] text-pc-text-muted">Cargando…</p>
      ) : (
        <>
          {conexiones.length === 0 ? (
            <p className="text-[13px] text-pc-text-muted">Sin integraciones con partners</p>
          ) : (
            <div className="space-y-3">
              {conexiones.map((c) => (
                <Conexion
                  key={c.id}
                  conexion={c}
                  now={ahora}
                  ocupado={ocupado}
                  onGenerar={() => void generar(c)}
                  onRevocar={(clave) => setPendiente({ tipo: "revocar", conexion: c, clave })}
                  onEstado={(accion) => setPendiente({ tipo: "estado", conexion: c, accion })}
                  onAlcance={() => setAlcanceDe(c.id)}
                />
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={ocupado || disponibles.length === 0} onClick={() => setConectando(true)} className={BOTON}>
              Conectar Wizybot
            </button>
            {disponibles.length === 0 && (
              <span className="text-[12px] text-pc-text-muted">
                {stores.length === 0 ? "La empresa no tiene tiendas." : "Todas sus tiendas ya tienen una conexión."}
              </span>
            )}
          </div>
        </>
      )}

      {conectando && (
        <ConectarDialog
          tiendas={disponibles}
          guardando={ocupado}
          onConfirm={(storeId, readScope) => void conectar(storeId, readScope)}
          onClose={() => setConectando(false)}
        />
      )}
      {conexionDeAlcance && (
        <AlcanceDialog
          conexion={conexionDeAlcance}
          guardando={ocupado}
          onConfirm={(readScope) => void cambiarAlcance(conexionDeAlcance, readScope)}
          onClose={() => setAlcanceDe(null)}
        />
      )}
      {pendiente && <ConfirmarDialog pendiente={pendiente} guardando={ocupado} onConfirm={() => void confirmar()} onClose={() => setPendiente(null)} />}
      {claveNueva && <ClaveNuevaDialog clave={claveNueva.clave} tienda={claveNueva.tienda} onClose={() => setClaveNueva(null)} />}
    </Seccion>
  );
}
