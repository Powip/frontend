"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { MY_PARTNER_CONNECTIONS_KEY, useMyPartnerConnections } from "@/hooks/usePartnerConnections";
import {
  acceptConsent,
  consentVersionFor,
  disconnectMyConnection,
  mensajeErrorPartner,
  type PartnerApiKey,
  type PartnerConnection,
  type PartnerReadScope,
} from "@/services/partnerConnectionsService";

// FEAT-38 T1 — Wizybot en Configuración → Integraciones. Powip habilita la conexión de una tienda (superadmin); acá un
// administrador de la empresa lee qué datos se comparten y la autoriza (eso la activa), o la desconecta cuando quiera.
// La empresa sale siempre del token en el backend; esta pantalla solo muestra lo que `GET /partner-connections` devuelve.

const FECHA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "numeric", month: "long", year: "numeric" });
const FECHA_HORA = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "" si la fecha no sirve: mejor no mostrar nada que un «Invalid Date». */
function formatear(formato: Intl.DateTimeFormat, iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? "" : formato.format(fecha);
}

const nombreTienda = (c: PartnerConnection) => c.storeName ?? c.storeId;

/** Qué pedidos de la tienda ve Wizybot, según el alcance: la línea de la conexión activa. */
const PEDIDOS_QUE_VE: Record<PartnerReadScope, string> = {
  partner_orders: "los pedidos que cierre Wizybot",
  all_store_orders: "todos los pedidos de la tienda",
};

/** Qué pedidos se nombran en el texto que se acepta: el alcance abre la frase y toda la lista de datos cuelga de ella. */
const PEDIDOS_DEL_CONSENTIMIENTO: Record<PartnerReadScope, (tienda: string) => string> = {
  partner_orders: (tienda) => `de los pedidos que cierre Wizybot en la tienda ${tienda}`,
  all_store_orders: (tienda) => `de todos los pedidos de la tienda ${tienda}`,
};

/**
 * El texto que el comerciante acepta. Va junto con la versión `consentVersionFor(readScope)` que se manda al aceptar: el
 * único tramo que cambia entre alcances es de qué pedidos se comparten todos los datos (`PEDIDOS_DEL_CONSENTIMIENTO`). Si
 * cambia una palabra, cambia la versión (en el servicio y en el backend), salvo la v2: nunca se desplegó, así que este
 * texto es el de su primer despliegue.
 */
const textoConsentimiento = (tienda: string, readScope: PartnerReadScope) =>
  `Autorizo a Powip a compartir con Wizybot estos datos ${PEDIDOS_DEL_CONSENTIMIENTO[readScope](tienda)}: nombre y teléfono del cliente, dirección de entrega, productos y montos, y estado y seguimiento. Wizybot los usa para informar a mis clientes. Puedo desconectar Wizybot cuando quiera.`;

/** 409 del backend al autorizar: el texto que el comerciante leyó ya no es el vigente (Powip amplió el alcance). */
const esConflicto = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status === 409;

const TARJETA = "bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-xl p-5 space-y-4";
const INSIGNIA = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold";

/** Inicial en un círculo: mientras no haya logo de Wizybot en `public/integrations/`. */
function LogoWizybot() {
  return (
    <span
      aria-hidden="true"
      className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary dark:bg-primary/20"
    >
      WB
    </span>
  );
}

function Claves({ claves }: { claves: PartnerApiKey[] }) {
  // Solo las activas, y de cada una solo `prefijo…últimos 4` y su último uso: nunca el nombre, el id ni los permisos.
  const activas = claves.filter((k) => k.status === "active");
  return (
    <section aria-label="Claves de acceso" className="space-y-2">
      <h3 className="text-sm font-semibold dark:text-slate-100">Claves de acceso</h3>
      {activas.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-slate-400">Todavía no hay claves activas.</p>
      ) : (
        <ul className="space-y-1.5">
          {activas.map((k) => {
            const ultimoUso = k.lastUsedAt ? formatear(FECHA_HORA, k.lastUsedAt) : "";
            return (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 dark:bg-slate-900/40">
                <code className="text-sm dark:text-slate-100">{`${k.prefix}…${k.last4}`}</code>
                <span className="text-xs text-gray-500 dark:text-slate-400">
                  {ultimoUso ? `Último uso: ${ultimoUso}` : "Sin uso todavía"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ConexionWizybot({ conexion, esAdmin, userId }: { conexion: PartnerConnection; esAdmin: boolean; userId: string | undefined }) {
  const queryClient = useQueryClient();
  const [aceptado, setAceptado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  const recargar = () => queryClient.invalidateQueries({ queryKey: MY_PARTNER_CONNECTIONS_KEY });

  const autorizar = async () => {
    if (!aceptado || guardando) return;
    setGuardando(true);
    try {
      await acceptConsent(conexion.id, consentVersionFor(conexion.readScope));
      toast.success("Wizybot conectado");
      await recargar();
    } catch (error) {
      toast.error(mensajeErrorPartner(error));
      if (esConflicto(error)) {
        // El texto cambió: primero se desmarca la casilla (si no, con un clic se aceptaría el texto más amplio sin
        // leerlo, aunque la tarjeta no se reinicie) y después se pide la lista para mostrar el texto nuevo.
        setAceptado(false);
        await recargar();
      }
    } finally {
      setGuardando(false);
    }
  };

  const desconectar = async () => {
    if (guardando) return;
    setGuardando(true);
    try {
      await disconnectMyConnection(conexion.id);
      toast.success("Wizybot desconectado");
      setConfirmando(false);
      await recargar();
    } catch (error) {
      toast.error(mensajeErrorPartner(error));
    } finally {
      setGuardando(false);
    }
  };

  // Igual que el backend: el admin de la empresa desconecta en cualquier estado salvo la ya desconectada.
  const puedeDesconectar = esAdmin && conexion.status !== "disconnected";
  const consentimiento = conexion.consent;
  const fechaAutorizacion = consentimiento ? formatear(FECHA, consentimiento.acceptedAt) : "";

  return (
    <article className={TARJETA}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold dark:text-slate-100">{nombreTienda(conexion)}</h2>
        {conexion.status === "pending_consent" && (
          <span className={`${INSIGNIA} bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400`}>
            Pendiente de autorización
          </span>
        )}
        {conexion.status === "active" && (
          <span className={`${INSIGNIA} bg-green-100 text-green-700 dark:bg-emerald-900/40 dark:text-emerald-400`}>Conectado ●</span>
        )}
        {conexion.status === "suspended" && (
          <span className={`${INSIGNIA} bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400`}>Suspendida por Powip</span>
        )}
      </div>

      {conexion.status === "pending_consent" &&
        (esAdmin ? (
          <div className="space-y-4">
            <blockquote className="rounded-lg border-l-4 border-primary bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:bg-slate-900/40 dark:text-slate-200">
              <p>{textoConsentimiento(nombreTienda(conexion), conexion.readScope)}</p>
            </blockquote>
            <div className="flex items-start gap-2.5">
              <Checkbox
                id={`wizybot-acepto-${conexion.id}`}
                checked={aceptado}
                onCheckedChange={(valor) => setAceptado(valor === true)}
                disabled={guardando}
                className="mt-0.5"
              />
              <label htmlFor={`wizybot-acepto-${conexion.id}`} className="text-sm text-gray-700 dark:text-slate-200">
                Leí el texto y autorizo compartir estos datos con Wizybot.
              </label>
            </div>
            <Button type="button" onClick={autorizar} disabled={!aceptado || guardando}>
              Autorizar y conectar
            </Button>
          </div>
        ) : (
          <p className="text-sm text-gray-600 dark:text-slate-300">Un administrador de tu empresa tiene que autorizar la conexión</p>
        ))}

      {conexion.status === "active" && (
        <div className="space-y-4">
          {consentimiento && fechaAutorizacion && (
            <p className="text-sm text-gray-600 dark:text-slate-300">
              {`Autorizada el ${fechaAutorizacion}${userId && consentimiento.acceptedBy === userId ? " por ti" : ""}`}
            </p>
          )}
          <p className="text-sm text-gray-600 dark:text-slate-300">{`Pedidos que Wizybot puede ver: ${PEDIDOS_QUE_VE[conexion.readScope]}`}</p>
          <Claves claves={conexion.keys} />
        </div>
      )}

      {conexion.status === "suspended" && (
        <p className="text-sm text-gray-600 dark:text-slate-300">Wizybot no puede acceder a tus pedidos mientras la conexión esté suspendida.</p>
      )}

      {/* El texto de consentimiento promete «puedo desconectar Wizybot cuando quiera»: un administrador puede en cualquier
          estado (pendiente, activa o suspendida). Suspendida, `reactivate` volvería a activar el consentimiento viejo. */}
      {puedeDesconectar && (
        <div>
          <Button type="button" variant="destructive" onClick={() => setConfirmando(true)} disabled={guardando}>
            Desconectar Wizybot
          </Button>
        </div>
      )}

      {puedeDesconectar && (
        <AlertDialog
          open={confirmando}
          onOpenChange={(abierto) => {
            if (!abierto && !guardando) setConfirmando(false);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Desconectar Wizybot</AlertDialogTitle>
              <AlertDialogDescription>Wizybot dejará de acceder a tus pedidos de inmediato.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
              <Button type="button" variant="destructive" onClick={desconectar} disabled={guardando}>
                {guardando ? "Desconectando…" : "Desconectar"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </article>
  );
}

export default function WizybotPage() {
  const { auth } = useAuth();
  const esAdmin = hasAdminAccess(auth?.user?.role);
  const { data, isLoading, isError } = useMyPartnerConnections();

  // El backend ya no manda las desconectadas; si llegara alguna, no se muestra (para volver a conectar, Powip crea otra).
  const conexiones = (data ?? []).filter((c) => c.partner === "wizybot" && c.status !== "disconnected");

  return (
    <div className="max-w-xl mx-auto py-8 px-4 space-y-4">
      <div className="flex items-start gap-3">
        <LogoWizybot />
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold dark:text-slate-100">Integración Wizybot</h1>
            {!isLoading && !isError && conexiones.length === 0 && (
              <span className={`${INSIGNIA} bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400`}>
                <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                Sin conexión
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 dark:text-slate-400">Chatbot de ventas por WhatsApp</p>
        </div>
      </div>

      {isLoading && <div className="h-32 bg-gray-50 dark:bg-slate-800 rounded-xl animate-pulse" />}

      {isError && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-4 py-3 text-sm text-red-700 dark:text-red-400">
          No se pudo cargar la conexión con Wizybot.
        </div>
      )}

      {!isLoading && !isError && conexiones.length === 0 && (
        <div className={TARJETA}>
          <p className="text-sm text-gray-600 dark:text-slate-300">Para conectar Wizybot, escríbenos y lo habilitamos para tu tienda.</p>
        </div>
      )}

      {/* La clave incluye el alcance: si cambia (también con una recarga sola de la lista), la tarjeta se reinicia y la
          casilla de «autorizo» vuelve a quedar desmarcada. */}
      {conexiones.map((c) => (
        <ConexionWizybot key={`${c.id}:${c.readScope}`} conexion={c} esAdmin={esAdmin} userId={auth?.user?.id} />
      ))}
    </div>
  );
}
