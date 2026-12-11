"use client";

import { useState } from "react";
import { useActivacionDe, useHabilitado } from "@/hooks/useSuperadminData";
import { codigoDeError } from "@/lib/superadmin/acciones";
import {
  ESTADO_ACTIVACION,
  ESTADOS_COLA,
  FUENTES_ACTIVACION,
  ICONO_PASO,
  motivoSinActivar,
  nombreDeFila,
  pasosDe,
} from "@/lib/superadmin/activacion";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { FilaActivacion, FuenteActivacion, PasoActivacion } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import {
  ActivarDialog,
  CapacitacionDialog,
  DescartarDialog,
  DesmarcarCapacitacionDialog,
  QuitarSinIntegracionDialog,
  ReasignarDialog,
  SinIntegracionDialog,
  TomarDialog,
} from "./acciones/ActivacionDialogs";
import { ReenviarLinkDialog } from "./acciones/ReenviarLinkDialog";
import { Seccion } from "./fichaUi";
import { FranjaFuente, Pastilla } from "./ui";

// FEAT-37 T5-3 — bloque «Activación» de la ficha (y del panel de Altas): los cuatro pasos tal como los deduce
// ms-subscription, el estado, los días, las alertas y el responsable, con sus acciones. «Activar» es administrativo: no
// toca el acceso. Las acciones no se ofrecen en una activación cerrada (activa, descartada o de antes del checklist):
// el backend no tiene cómo deshacerlas.

const BOTON =
  "rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-pc-border disabled:hover:text-inherit";

/** Si la cuenta no entró, «Reenviar link» tiene sentido: el link venció, se mandó y no entró, o nunca entró. */
const CUENTA_SIN_ENTRAR = ["LINK_EXPIRED", "LINK_SENT", "NEVER_SIGNED_IN"];

/** Días que la capacitación puede ir para atrás si el backend no lo informa (el suyo es 60). */
const DIAS_ATRAS_CAPACITACION = 60;

type Accion = "tomar" | "reasignar" | "capacitacion" | "desmarcar" | "sinIntegracion" | "quitarSinIntegracion" | "reenviar" | "activar" | "descartar";

const TONO_TEXTO = { ok: "text-pc-ok", warn: "text-pc-warn", bad: "text-pc-bad", info: "text-pc-info", neutro: "text-pc-text-muted" } as const;

/** Un paso con su ícono y su texto intermedio tal como viene del backend («cortesía hasta 15-12», «link vencido»…). */
export function Paso({ paso, nombre }: { paso: PasoActivacion; nombre?: string }) {
  const icono = ICONO_PASO[paso.status] ?? ICONO_PASO.NO_DATA;
  return (
    <span className="inline-flex items-start gap-1.5">
      <span role="img" aria-label={nombre ? `${nombre}: ${icono.texto}` : icono.texto} className={cn("font-bold", TONO_TEXTO[icono.tono])}>
        {icono.icono}
      </span>
      <span className={cn(paso.status === "DONE" ? "text-pc-text" : "text-pc-text-muted")}>
        {nombre && <span className="font-medium text-pc-text">{`${nombre}: `}</span>}
        {paso.text}
      </span>
    </span>
  );
}

/** Lo guardado a mano: capacitación, «no necesita», activación y descarte, con quién y cuándo. */
function Marcas({ fila }: { fila: FilaActivacion }) {
  const lineas: string[] = [];
  if (fila.training) {
    lineas.push(
      `Capacitación del ${diaCorto(fila.training.date, true)}${fila.training.byName ? ` · ${fila.training.byName}` : ""}${fila.training.note ? ` · ${fila.training.note}` : ""}`,
    );
  }
  if (fila.integrationWaiver) {
    lineas.push(
      `No necesita integración${fila.integrationWaiver.reason ? `: ${fila.integrationWaiver.reason}` : ""}${fila.integrationWaiver.byName ? ` · ${fila.integrationWaiver.byName}` : ""}`,
    );
  }
  if (fila.activated) lineas.push(`Activada el ${diaCorto(fila.activated.at, true)}${fila.activated.byName ? ` por ${fila.activated.byName}` : ""}`);
  if (fila.discarded) {
    lineas.push(
      `Descartada el ${diaCorto(fila.discarded.at, true)}${fila.discarded.byName ? ` por ${fila.discarded.byName}` : ""}${fila.discarded.reason ? `: ${fila.discarded.reason}` : ""}`,
    );
  }
  if (lineas.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-[12px] text-pc-text-muted">
      {lineas.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

/**
 * El contenido del bloque para una fila ya leída. `nombre` es el que se muestra en los diálogos; `fuentes` las que el
 * backend no pudo leer; `onReintentar` vuelve a pedir la ficha.
 */
export function ContenidoActivacion({
  fila,
  nombre,
  since,
  fuentes,
  diasAtras = DIAS_ATRAS_CAPACITACION,
  now,
  onReintentar,
}: {
  fila: FilaActivacion;
  nombre: string;
  since?: string | null;
  fuentes: FuenteActivacion[];
  diasAtras?: number;
  now?: Date;
  onReintentar: () => void;
}) {
  const { auth } = useHabilitado();
  const yo = auth?.user?.id ?? null;
  const [abierta, setAbierta] = useState<Accion | null>(null);
  const estado = ESTADO_ACTIVACION[fila.state] ?? { texto: fila.state, tono: "neutro" as const };
  const enCola = ESTADOS_COLA.includes(fila.state) || fila.state === "OLD_UNPAID";
  const sinActivar = motivoSinActivar(fila);
  const cerrar = () => setAbierta(null);
  const boton = (accion: Accion, texto: string, deshabilitado = false, title?: string) => (
    <button type="button" onClick={() => setAbierta(accion)} disabled={deshabilitado} title={title} className={BOTON}>
      {texto}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>
        <span className="text-pc-text-muted">{`${fila.days === 1 ? "1 día" : `${fila.days} días`} · entró el ${diaCorto(fila.entryDate, true)}`}</span>
      </div>
      {fila.state === "LEGACY" && (
        <p className="text-[12px] text-pc-text-muted">
          {`Ya pagaba y tenía empresa antes del ${since ? diaCorto(since, true) : "corte"}: no entra a la cola de Activación.`}
        </p>
      )}
      {fuentes.length > 0 && (
        <FranjaFuente nombre={fuentes.map((f) => FUENTES_ACTIVACION[f] ?? f).join(", ")} detalle="esos pasos dicen «sin datos»" onReintentar={onReintentar} />
      )}
      <ul className="space-y-1 text-[13px]" aria-label="Pasos de la activación">
        {pasosDe(fila).map((p) => (
          <li key={p.clave}>
            <Paso paso={p.paso} nombre={p.nombre} />
          </li>
        ))}
      </ul>
      {fila.alerts.length > 0 && (
        <ul className="space-y-0.5 text-[12.5px] text-pc-bad" aria-label="Alertas de la activación">
          {fila.alerts.map((a) => (
            <li key={a.code}>{`● ${a.text}`}</li>
          ))}
        </ul>
      )}
      <p className="text-[13px]">
        <span className="text-pc-text-muted">Responsable: </span>
        <span className="font-medium">{fila.responsible ? (fila.responsible.name ?? "sin nombre") : "nadie"}</span>
        {fila.responsible?.since && <span className="text-pc-text-muted">{` · desde el ${diaCorto(fila.responsible.since, true)}`}</span>}
      </p>
      <Marcas fila={fila} />

      {enCola && (
        <>
          <div className="flex flex-wrap gap-2">
            {yo && fila.responsible?.userId !== yo && boton("tomar", "Tomar")}
            {boton("reasignar", "Reasignar")}
            {fila.training ? boton("desmarcar", "Desmarcar capacitación") : boton("capacitacion", "Marcar capacitación")}
            {fila.integrationWaiver
              ? boton("quitarSinIntegracion", "Quitar «no necesita integración»")
              : fila.steps.integration.status !== "DONE" && boton("sinIntegracion", "No necesita integración")}
            {CUENTA_SIN_ENTRAR.includes(fila.steps.account.code) && boton("reenviar", "Reenviar link")}
            {boton("activar", "Activar", sinActivar !== null, sinActivar ?? undefined)}
            {boton("descartar", "Descartar")}
          </div>
          <p className="text-[12px] text-pc-text-muted">{sinActivar ?? "Lista para activar. Activar no cambia el acceso: lo sigue decidiendo el pago."}</p>
        </>
      )}

      {abierta === "tomar" && yo && <TomarDialog fila={fila} nombre={nombre} yo={yo} onClose={cerrar} />}
      {abierta === "reasignar" && <ReasignarDialog fila={fila} nombre={nombre} onClose={cerrar} />}
      {abierta === "capacitacion" && <CapacitacionDialog fila={fila} nombre={nombre} now={now} diasAtras={diasAtras} onClose={cerrar} />}
      {abierta === "desmarcar" && <DesmarcarCapacitacionDialog fila={fila} nombre={nombre} onClose={cerrar} />}
      {abierta === "sinIntegracion" && <SinIntegracionDialog fila={fila} nombre={nombre} onClose={cerrar} />}
      {abierta === "quitarSinIntegracion" && <QuitarSinIntegracionDialog fila={fila} nombre={nombre} onClose={cerrar} />}
      {abierta === "reenviar" && <ReenviarLinkDialog userId={fila.userId} correo={fila.email} onClose={cerrar} />}
      {abierta === "activar" && <ActivarDialog fila={fila} nombre={nombre} onClose={cerrar} />}
      {abierta === "descartar" && <DescartarDialog fila={fila} nombre={nombre} onClose={cerrar} />}
    </div>
  );
}

/** Las fuentes que el backend no pudo leer (las que dejan pasos «sin datos»). */
export function fuentesCaidas(sources: Partial<Record<FuenteActivacion, string>> | undefined): FuenteActivacion[] {
  return (Object.entries(sources ?? {}) as [FuenteActivacion, string][]).filter(([, estado]) => estado === "ERROR").map(([f]) => f);
}

/** El bloque «Activación» de la ficha: pide la activación del dueño (`GET admin/onboarding/{userId}`). */
export function ActivacionFicha({ userId, nombreEmpresa, now }: { userId: string; nombreEmpresa?: string | null; now?: Date }) {
  const consulta = useActivacionDe(userId);
  const data = consulta.data;
  return (
    <Seccion titulo="Activación">
      {consulta.isError ? (
        codigoDeError(consulta.error) === "NOT_FOUND" ? (
          <p className="text-pc-text-muted">Este dueño no está en la Activación.</p>
        ) : (
          <FranjaFuente
            nombre="la activación"
            error={consulta.error}
            onReintentar={() => void consulta.refetch()}
            reintentando={consulta.isFetching}
          />
        )
      ) : !data ? (
        <p className="text-pc-text-muted">Cargando…</p>
      ) : (
        <ContenidoActivacion
          fila={data.row}
          nombre={nombreDeFila(data.row, nombreEmpresa)}
          since={data.since}
          fuentes={fuentesCaidas(data.sources)}
          diasAtras={data.thresholds?.trainingMaxDaysBack ?? DIAS_ATRAS_CAPACITACION}
          now={now}
          onReintentar={() => void consulta.refetch()}
        />
      )}
    </Seccion>
  );
}
