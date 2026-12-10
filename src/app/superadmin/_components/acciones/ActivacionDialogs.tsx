"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { usePlatformAdmins } from "@/hooks/useSuperadminData";
import { codigoDeError } from "@/lib/superadmin/acciones";
import { addDays, hoyLima } from "@/lib/superadmin/fechas";
import type { AdminOnboardingDetail, FilaActivacion } from "@/lib/superadmin/types";
import { activar, cambiarActivacion, descartar } from "@/services/superadminActivacion";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 T5-3 — las acciones del bloque «Activación». Cada una es un diálogo: nace con su requestId (`useAccion`), así
// que cada vez que se abre es una acción distinta, y un reintento después de una falla usa el mismo (el backend no la
// aplica dos veces). La respuesta es la ficha de la activación, que se guarda en el acto; además `useAccion` vuelve a pedir
// todo lo de «superadmin» (la cola de Altas y el aviso del Resumen incluidos).

/** Lo que ya trae la ficha: no se vuelve a pedir el preview ni nada al abrir. */
interface PropsDialogo {
  fila: FilaActivacion;
  /** El nombre que se muestra del cliente (empresa o dueño). */
  nombre: string;
  onClose: () => void;
}

const LARGO_NOTA = 500;
const LARGO_NOMBRE = 120;

const claveFicha = (userId: string) => ["superadmin", "onboarding-detail", userId] as const;

/**
 * `useAccion` con lo propio de la Activación: guarda la ficha que devuelve el backend y, ante un 409 `CHECKLIST_INCOMPLETE`
 * (otro superadmin cambió algo, o un paso dejó de estar hecho), vuelve a pedirla para que el bloque muestre cómo quedó.
 */
function useAccionActivacion(userId: string, fn: (requestId: string) => Promise<AdminOnboardingDetail>, exito: string) {
  const queryClient = useQueryClient();
  return useAccion(
    async (requestId) => {
      try {
        const detalle = await fn(requestId);
        queryClient.setQueryData(claveFicha(userId), detalle);
        return detalle;
      } catch (e) {
        if (codigoDeError(e) === "CHECKLIST_INCOMPLETE") void queryClient.invalidateQueries({ queryKey: claveFicha(userId) });
        throw e;
      }
    },
    exito,
    undefined,
    "activacion",
  );
}

/** «Tomar»: queda como responsable quien tiene la sesión (el nombre lo pone el backend, del token). */
export function TomarDialog({ fila, nombre, yo, onClose }: PropsDialogo & { yo: string }) {
  const { ejecutar, guardando, error } = useAccionActivacion(
    fila.userId,
    (requestId) => cambiarActivacion(fila.userId, { requestId, responsible: { userId: yo } }),
    "Quedaste como responsable",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion titulo="Tomar" descripcion={`Quedás como responsable de la activación de ${nombre}.`} guardando={guardando} onClose={onClose}>
      {fila.responsible?.name && <Nota>{`Hoy es responsable ${fila.responsible.name}.`}</Nota>}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Tomar" />
    </DialogoAccion>
  );
}

const SIN_RESPONSABLE = "__ninguno__";

/** «Reasignar» a otro superadmin de la lista de ms-auth, o dejarla sin responsable. */
export function ReasignarDialog({ fila, nombre, onClose }: PropsDialogo) {
  const admins = usePlatformAdmins(true);
  const [elegido, setElegido] = useState("");
  const admin = admins.data?.find((a) => a.id === elegido) ?? null;
  const { ejecutar, guardando, error, incierto } = useAccionActivacion(
    fila.userId,
    (requestId) =>
      cambiarActivacion(fila.userId, {
        requestId,
        responsible:
          elegido === SIN_RESPONSABLE ? { userId: null } : { userId: elegido, name: admin?.name?.trim().slice(0, LARGO_NOMBRE) ?? null },
      }),
    elegido === SIN_RESPONSABLE ? "Quedó sin responsable" : `Responsable: ${admin?.name ?? "reasignado"}`,
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  const valido = elegido === SIN_RESPONSABLE ? !!fila.responsible : !!admin?.name?.trim() && admin.id !== fila.responsible?.userId;
  return (
    <DialogoAccion titulo="Reasignar" descripcion={`Quién se ocupa de la activación de ${nombre}.`} guardando={guardando} onClose={onClose}>
      <CamposAccion bloqueado={incierto || guardando}>
        <Campo id="activacion-responsable" label="Responsable">
          <select
            id="activacion-responsable"
            value={elegido}
            disabled={!admins.data}
            onChange={(e) => setElegido(e.target.value)}
            className={ESTILO_CAMPO}
          >
            <option value="">{admins.data ? "Elegí un superadmin" : admins.isError ? "No se pudo leer la lista" : "Cargando…"}</option>
            {(admins.data ?? []).map((a) => (
              // El backend pide el nombre para reasignar: una cuenta sin nombre no se puede elegir.
              <option key={a.id} value={a.id} disabled={!a.name?.trim()}>
                {a.name?.trim() || `Superadmin ${a.id.slice(0, 8)} (sin nombre)`}
              </option>
            ))}
            {fila.responsible && <option value={SIN_RESPONSABLE}>Sin responsable</option>}
          </select>
        </Campo>
      </CamposAccion>
      {admins.isError && <Nota tono="warn">No se pudo leer la lista de superadmins. Cerrá y probá de nuevo.</Nota>}
      {fila.responsible?.name && <Nota>{`Hoy es responsable ${fila.responsible.name}.`}</Nota>}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} deshabilitado={!valido} />
    </DialogoAccion>
  );
}

/** «Marcar capacitación»: fecha (hoy por defecto; no futura ni de hace más de N días) y una nota opcional. */
export function CapacitacionDialog({ fila, nombre, now, diasAtras, onClose }: PropsDialogo & { now?: Date; diasAtras: number }) {
  const hoy = hoyLima(now ?? new Date());
  const desde = addDays(hoy, -diasAtras);
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState("");
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= hoy && fecha >= desde;
  const { ejecutar, guardando, error, incierto } = useAccionActivacion(
    fila.userId,
    (requestId) => cambiarActivacion(fila.userId, { requestId, training: { done: true, date: fecha, note: nota.trim() || null } }),
    "Capacitación marcada",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion titulo="Marcar capacitación" descripcion={`La capacitación de ${nombre} ya se hizo.`} guardando={guardando} onClose={onClose}>
      <CamposAccion bloqueado={incierto || guardando}>
        <Campo id="activacion-capacitacion-fecha" label="Fecha">
          <input
            id="activacion-capacitacion-fecha"
            type="date"
            value={fecha}
            min={desde}
            max={hoy}
            onChange={(e) => setFecha(e.target.value)}
            className={ESTILO_CAMPO}
          />
        </Campo>
        <Campo id="activacion-capacitacion-nota" label="Nota (opcional)">
          <textarea
            id="activacion-capacitacion-nota"
            rows={2}
            maxLength={LARGO_NOTA}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            className="w-full rounded-lg border border-pc-border bg-pc-card px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
          />
        </Campo>
      </CamposAccion>
      {!fechaValida && <Nota tono="warn">{`La fecha no puede ser futura ni de hace más de ${diasAtras} días.`}</Nota>}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} deshabilitado={!fechaValida} />
    </DialogoAccion>
  );
}

/** «Desmarcar capacitación»: borra la fecha, quién y la nota. */
export function DesmarcarCapacitacionDialog({ fila, nombre, onClose }: PropsDialogo) {
  const { ejecutar, guardando, error } = useAccionActivacion(
    fila.userId,
    (requestId) => cambiarActivacion(fila.userId, { requestId, training: { done: false } }),
    "Capacitación desmarcada",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo="Desmarcar capacitación"
      descripcion={`La capacitación de ${nombre} vuelve a quedar pendiente.`}
      guardando={guardando}
      onClose={onClose}
    >
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Desmarcar" />
    </DialogoAccion>
  );
}

/** «No necesita integración», con su motivo: el paso Integración queda hecho. */
export function SinIntegracionDialog({ fila, nombre, onClose }: PropsDialogo) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccionActivacion(
    fila.userId,
    (requestId) => cambiarActivacion(fila.userId, { requestId, integrationWaiver: { waived: true, reason: motivo.trim() } }),
    "Marcado: no necesita integración",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo="No necesita integración"
      descripcion={`${nombre} no conecta ninguna integración: el paso queda hecho con este motivo.`}
      guardando={guardando}
      onClose={onClose}
    >
      <CamposAccion bloqueado={incierto || guardando}>
        <Motivo id="activacion-sin-integracion-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} deshabilitado={!motivo.trim()} />
    </DialogoAccion>
  );
}

/** Quita la marca «no necesita integración»: el paso vuelve a depender de lo conectado. */
export function QuitarSinIntegracionDialog({ fila, nombre, onClose }: PropsDialogo) {
  const { ejecutar, guardando, error } = useAccionActivacion(
    fila.userId,
    (requestId) => cambiarActivacion(fila.userId, { requestId, integrationWaiver: { waived: false } }),
    "Se quitó «no necesita integración»",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo="Quitar «no necesita integración»"
      descripcion={`El paso Integración de ${nombre} vuelve a depender de lo que tenga conectado.`}
      guardando={guardando}
      onClose={onClose}
    >
      {fila.integrationWaiver?.reason && <Nota>{`Motivo de hoy: ${fila.integrationWaiver.reason}`}</Nota>}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Quitar" />
    </DialogoAccion>
  );
}

/** Texto fijo: «Activar» cierra la activación y no toca el acceso (lo decide el pago). */
export const ACTIVAR_NO_CAMBIA_ACCESO = "No cambia el acceso: el acceso lo sigue decidiendo el pago.";

/** «Activar»: cierra la activación. Ante un 409 `CHECKLIST_INCOMPLETE` el error dice qué pasos faltan. */
export function ActivarDialog({ fila, nombre, onClose }: PropsDialogo) {
  const { ejecutar, guardando, error } = useAccionActivacion(fila.userId, (requestId) => activar(fila.userId, { requestId }), "Activación cerrada");
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion titulo="Activar" descripcion={`Cierra la activación de ${nombre}.`} guardando={guardando} onClose={onClose}>
      <Nota>{ACTIVAR_NO_CAMBIA_ACCESO}</Nota>
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Activar" />
    </DialogoAccion>
  );
}

/** «Descartar»: sale de la cola con un motivo. Vuelve sola si paga después. */
export function DescartarDialog({ fila, nombre, onClose }: PropsDialogo) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccionActivacion(
    fila.userId,
    (requestId) => descartar(fila.userId, { requestId, reason: motivo.trim() }),
    "Activación descartada",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion titulo="Descartar" descripcion={`${nombre} sale de la cola de Activación.`} guardando={guardando} onClose={onClose}>
      <Nota>No cambia el acceso. Si paga más adelante, vuelve sola a la cola.</Nota>
      <CamposAccion bloqueado={incierto || guardando}>
        <Motivo id="activacion-descartar-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar="Descartar"
        peligro
      />
    </DialogoAccion>
  );
}
