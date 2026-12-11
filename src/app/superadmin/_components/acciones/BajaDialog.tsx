"use client";

import { useState } from "react";
import { nombreCoincide } from "@/lib/superadmin/acciones";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { AdminClient, BajaDeshecha } from "@/lib/superadmin/types";
import { cortarAhora, deshacerBaja, previsualizarBaja, programarBaja } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, IdsDeFlow, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";
import { EstadoVistaPrevia, useVistaPrevia } from "./useVistaPrevia";

// FEAT-37 E3 — dar de baja al final de lo pagado, deshacer esa baja (solo una manual) y cortar el acceso ahora.
// Los tres usan el contexto «baja» de `mensajeError`. Con `FLOW_ERROR` o `FLOW_REVIEW_NEEDED` nunca se reintenta con un
// requestId nuevo solo: «Reintentar» conserva el mismo y, si Flow pudo haber aplicado el cambio, se ofrece solo cerrar.
// D5-6: si la baja rige hoy (sin días pagados) y cuántos días pagados se pierden al cortar los da la vista previa del
// backend (`cancel-preview`), con las mismas funciones que la baja y el corte.

/** Una suscripción de Flow, o una manual con una Flow programada (FEAT-25): la baja y el corte también la cancelan. */
const conFlow = (client: AdminClient) => client.gateway === "FLOW" || !!client.scheduled;

/** RUC extra que se están renovando: son los que la baja deja de renovar. */
const rucsQueRenuevan = (client: AdminClient) => client.extraRucs.filter((r) => r.renewing).length;

/** La vista previa de la baja: la comparten «Dar de baja» y «Cortar ahora». */
function useVistaPreviaBaja(client: AdminClient) {
  const subscriptionId = client.subscriptionId ?? "";
  return useVistaPrevia({
    clave: ["baja", subscriptionId],
    cuerpo: null,
    pedir: (_cuerpo, signal) => previsualizarBaja(subscriptionId, signal),
    habilitada: !!client.subscriptionId,
  });
}

/**
 * Lo que dice el diálogo de baja (textos fijos del plan 9; solo se suman los agregados que corresponden). Cada línea va
 * aparte: la primera siempre, «Flow no le cobra más» si hay Flow, y los RUC extra si renuevan. `sinDiasPagados` lo dice
 * el backend (`immediate` de la vista previa): true = ya venció y la baja corre hoy; false = sigue con acceso hasta el
 * fin; null = no se sabe (sin vista previa): solo se nombra el último día pagado.
 */
export function textoDeBaja(client: AdminClient, sinDiasPagados: boolean | null = false): string[] {
  const fin = diaCorto(client.endDate, true);
  const lineas = [
    sinDiasPagados === true
      ? `Ya venció el ${fin}: la baja corre hoy. Queda como "Se fue"`
      : sinDiasPagados === false
        ? `Sigue con acceso hasta el ${fin}. Desde el día siguiente queda como "Se fue"`
        : `Último día pagado: ${fin}. Después queda como "Se fue"`,
  ];
  if (conFlow(client)) lineas.push("Flow no le cobra más");
  const rucs = rucsQueRenuevan(client);
  if (rucs === 1) lineas.push("Su RUC extra deja de renovarse");
  else if (rucs > 1) lineas.push(`Sus ${rucs} RUC extra dejan de renovarse`);
  return lineas;
}

/**
 * Texto fijo del plan 9 para «Cortar ahora». «Flow no le cobra más» solo si hay Flow (la suscripción o una programada), igual
 * que en el texto de la baja. `dias` = días pagados que se pierden (`lostDays` de la vista previa, también en un anual);
 * null = no se sabe (sin vista previa).
 */
export function textoCortarAhora(dias: number | null, hayFlow: boolean): string {
  const pierde =
    dias === null ? "Pierde los días que ya pagó." : `Pierde ${dias === 1 ? "1 día pagado" : `${dias} días pagados`}.`;
  return `Pierde el acceso hoy. ${pierde}${hayFlow ? " Flow no le cobra más." : ""} No hay devolución`;
}

const cuenta = (valor: unknown): number => (typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? Math.floor(valor) : 0);

/** Lo que la baja había cancelado y no vuelve al deshacerla. Un campo ausente o vacío cuenta como cero. */
export function avisosDeBajaDeshecha(resultado: Partial<BajaDeshecha> | null | undefined): string[] {
  const avisos: string[] = [];
  const rucs = cuenta(resultado?.rucsNotRestored);
  if (rucs === 1) avisos.push("1 RUC extra no vuelve: el cliente lo compra de nuevo");
  else if (rucs > 1) avisos.push(`${rucs} RUC extra no vuelven: el cliente los compra de nuevo`);
  const programadas = Array.isArray(resultado?.scheduledFlowsNotRestored) ? resultado.scheduledFlowsNotRestored.length : 0;
  if (programadas === 1) avisos.push("1 suscripción programada de Flow no vuelve");
  else if (programadas > 1) avisos.push(`${programadas} suscripciones programadas de Flow no vuelven`);
  return avisos;
}

/** Programa la baja al final del período pagado. */
export function BajaDialog({ client, onClose }: { client: AdminClient; onClose: () => void }) {
  const vista = useVistaPreviaBaja(client);
  const vencida = vista.vigente ? vista.vigente.immediate : null;
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => programarBaja(client.subscriptionId ?? "", { requestId, reason: motivo.trim() }),
    // Lo que pasó lo dice la respuesta: sin días pagados, la baja ya quedó CANCELED.
    (r) =>
      r.subscription.status === "CANCELED"
        ? `Baja aplicada hoy: ya venció el ${diaCorto(client.endDate, true)} y queda como "Se fue"`
        : client.endDate
          ? `Baja programada: sigue con acceso hasta el ${diaCorto(client.endDate, true)}`
          : "Baja programada",
    undefined,
    "baja",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  // Después de FLOW_REVIEW_NEEDED o PENDING_INVOICE no se ofrece confirmar otra vez en este diálogo (ver `useAccion`).
  const sinConfirmar = !!revisionFlow || sinReintento;
  return (
    <DialogoAccion
      titulo="Dar de baja"
      descripcion={
        vencida
          ? `Da de baja ${client.plan ?? "la suscripción"}: no quedan días pagados.`
          : `Programa la baja de ${client.plan ?? "la suscripción"} al final del período pagado.`
      }
      guardando={guardando}
      onClose={onClose}
    >
      {vista.calculando ? (
        <EstadoVistaPrevia vista={vista} />
      ) : (
        <ul className="list-inside list-disc space-y-0.5 font-semibold text-pc-text">
          {textoDeBaja(client, vencida).map((linea) => (
            <li key={linea}>{linea}</li>
          ))}
        </ul>
      )}
      {vista.fallo && <EstadoVistaPrevia vista={vista} />}
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Motivo id="baja-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim() || !client.subscriptionId}
      />
    </DialogoAccion>
  );
}

/**
 * Deshace una baja programada (solo una manual; la ficha no ofrece el botón en Flow). Si la baja ya había cancelado RUC
 * extra o una Flow programada, no vuelven: el aviso queda a la vista hasta que se cierre el diálogo.
 */
export function DeshacerBajaDialog({ client, onClose }: { client: AdminClient; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [avisos, setAvisos] = useState<string[] | null>(null);
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => deshacerBaja(client.subscriptionId ?? "", { requestId, reason: motivo.trim() }),
    "Se deshizo la baja",
    undefined,
    "baja",
  );

  const confirmar = async () => {
    const resultado = await ejecutar();
    if (!resultado) return;
    const noVuelve = avisosDeBajaDeshecha(resultado);
    if (noVuelve.length === 0) onClose();
    else setAvisos(noVuelve);
  };

  // Igual que en los otros dos: después de FLOW_REVIEW_NEEDED o PENDING_INVOICE no se ofrece confirmar otra vez.
  const sinConfirmar = !!revisionFlow || sinReintento;
  return (
    <DialogoAccion
      titulo="Deshacer baja"
      descripcion="La baja programada se anula y el cliente sigue con su plan."
      guardando={guardando}
      onClose={onClose}
    >
      {avisos ? (
        <>
          <Nota>Se deshizo la baja.</Nota>
          {avisos.map((aviso) => (
            <Nota key={aviso} tono="warn">
              {aviso}
            </Nota>
          ))}
          <Botones onClose={onClose} guardando={false} />
        </>
      ) : (
        <>
          <CamposAccion bloqueado={incierto || sinReintento || guardando}>
            <Motivo id="deshacer-baja-motivo" value={motivo} onChange={setMotivo} />
          </CamposAccion>
          <ErrorAccion error={error} />
          <IdsDeFlow revision={revisionFlow} />
          <Botones
            onClose={onClose}
            onConfirm={sinConfirmar ? undefined : () => void confirmar()}
            guardando={guardando}
            deshabilitado={!motivo.trim() || !client.subscriptionId}
          />
        </>
      )}
    </DialogoAccion>
  );
}

/** Una empresa del dueño entre las que se puede cortar, con lo que cambia el aviso de exención. */
export interface EmpresaDelCorte {
  id: string;
  name: string;
  exempt: boolean;
  suspended: boolean;
}

/**
 * Corta el acceso hoy, sin devolución. Pide escribir el nombre de la empresa (el botón se habilita igual que lo compara
 * el backend) y, si el dueño tiene varias, elegir primero cuál. Lo escrito solo viaja en el cuerpo del pedido: no se guarda
 * ni se registra en ningún lado.
 */
export function CortarAhoraDialog({
  client,
  empresas,
  onClose,
}: {
  client: AdminClient;
  empresas: EmpresaDelCorte[];
  onClose: () => void;
}) {
  const vista = useVistaPreviaBaja(client);
  const dias = vista.vigente ? vista.vigente.lostDays : null;
  // Con una sola empresa queda elegida; con varias, la persona elige (sin ninguna por defecto).
  const [empresaId, setEmpresaId] = useState(empresas.length === 1 ? empresas[0].id : "");
  const [escrito, setEscrito] = useState("");
  const [motivo, setMotivo] = useState("");
  const empresa = empresas.find((e) => e.id === empresaId) ?? null;
  // La exención gana sobre el corte, salvo una suspensión (que ya deja a la empresa sin acceso).
  const sigueEntrando = !!empresa && empresa.exempt && !empresa.suspended;

  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) =>
      cortarAhora(client.subscriptionId ?? "", { requestId, reason: motivo.trim(), companyId: empresaId, confirmation: escrito }),
    "Acceso cortado",
    undefined,
    "baja",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  const sinConfirmar = !!revisionFlow || sinReintento;
  const valido = !!empresa && nombreCoincide(escrito, empresa.name) && !!motivo.trim() && !!client.subscriptionId;
  return (
    <DialogoAccion
      titulo="Cortar ahora"
      descripcion="Corta el acceso de este cliente hoy, sin esperar al fin de lo pagado."
      guardando={guardando}
      onClose={onClose}
    >
      <Nota tono="warn">{textoCortarAhora(dias, conFlow(client))}</Nota>
      <EstadoVistaPrevia vista={vista} />
      {sigueEntrando && <Nota tono="warn">Esta empresa está exenta: aunque cortes, sigue entrando hasta que se quite la exención</Nota>}
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        {empresas.length > 1 && (
          <Campo id="cortar-empresa" label="Empresa">
            <select
              id="cortar-empresa"
              value={empresaId}
              onChange={(e) => {
                // Lo escrito era el nombre de la otra empresa: no se arrastra.
                setEmpresaId(e.target.value);
                setEscrito("");
              }}
              className={ESTILO_CAMPO}
            >
              <option value="">Elegí la empresa</option>
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo id="cortar-nombre" label="Nombre de la empresa">
          <input
            id="cortar-nombre"
            value={escrito}
            disabled={!empresa}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setEscrito(e.target.value)}
            className={ESTILO_CAMPO}
          />
        </Campo>
        <p className="text-[12px] text-pc-text-muted">
          {empresa ? (
            <>
              Para confirmar, escribí el nombre de la empresa: <strong className="text-pc-text">{empresa.name}</strong>
            </>
          ) : (
            "Elegí primero la empresa y escribí su nombre para confirmar."
          )}
        </p>
        <Motivo id="cortar-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!valido}
        confirmar="Cortar ahora"
        peligro
      />
    </DialogoAccion>
  );
}
