"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { DURACION_PLAN_DIAS, esIncierto, esMontoValido, esPlanAnual, MEDIOS, mensajeError } from "@/lib/superadmin/acciones";
import { diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import type { AdminClient, ManualPaymentMethod, PlanPreview } from "@/lib/superadmin/types";
import { fetchPlans } from "@/services/onboardingService";
import { cambiarPlan, deshacerCambioDePlan, previsualizarPlan } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, IdsDeFlow, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 E3 — cambiar el plan de un cliente (manual o de Flow) y deshacer una bajada ya programada en Flow.
// Antes de confirmar se pide el preview al backend: en Flow, lo que Flow cobra hoy a la tarjeta (o desde cuándo rige
// una bajada). Sin ese texto a la vista no se confirma: nunca se sube un plan sin mostrar el importe.
// T5-3: en una manual el preview trae la diferencia sugerida (`suggestedDifference`) y los días que le quedan
// (`daysLeft` de `durationDays`), calculados por el backend; se muestran y «Usar la sugerencia» la pasa al monto, que
// sigue editable. No se precarga sola: un monto puesto obliga a anotar fecha y medio, y no siempre se cobró.

const CATALOGO_MS = 5 * 60_000;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const FALLO_CALCULO_FLOW = "No se pudo calcular lo que cobra Flow. Probá de nuevo";
const FALLO_CALCULO = "No se pudo calcular el cambio. Probá de nuevo";

const redondear = (n: number) => Math.round(n * 100) / 100;

/**
 * El texto de cada caso del preview (fijos del plan 9; el importe y las fechas los pone el backend). En un plan anual,
 * `nextTotal` es lo que paga por año: dice «por año» y no «por mes».
 */
export function textoDelCaso(p: PlanPreview, anual = false): string {
  const dia = diaCorto(p.effectiveOn, true);
  switch (p.kind) {
    case "UP":
      return `Flow le cobra ${formatSolesDecimales(p.chargeToday)} a la tarjeta hoy. Desde el ${dia} paga ${formatSolesDecimales(p.nextTotal)} por ${anual ? "año" : "mes"}`;
    case "DOWN":
      return `Rige desde el ${dia}. Hasta ahí sigue con el plan actual`;
    case "SCHEDULED":
      return `Se reemplaza la suscripción programada: el primer cobro de Flow es el ${dia} por ${formatSolesDecimales(p.nextTotal)}`;
    case "MANUAL":
      return "Rige en el acto. Si cobraste la diferencia, anotala abajo";
  }
}

const TIPOS_DE_PREVIEW: readonly string[] = ["UP", "DOWN", "SCHEDULED", "MANUAL"];
const esNumero = (valor: unknown): valor is number => typeof valor === "number" && Number.isFinite(valor);

/**
 * Un preview que se puede mostrar. Un tipo que este panel no conoce (el backend suma uno nuevo) o una subida o una programada sin
 * importe (nulo o ausente) se tratan como un preview fallido: no hay texto honesto que mostrar y no se confirma.
 */
function sePuedeMostrar(p: PlanPreview): boolean {
  if (!TIPOS_DE_PREVIEW.includes(p.kind)) return false;
  if (p.kind === "UP") return esNumero(p.chargeToday) && esNumero(p.nextTotal);
  // El texto de la programada también dice el importe del primer cobro de Flow.
  if (p.kind === "SCHEDULED") return esNumero(p.nextTotal);
  return true;
}

/**
 * «Diferencia sugerida: S/ 40,00 (le quedan 12 de 30 días)». null si el backend no sugiere nada (bajada, sin días o un
 * backend sin el dato).
 */
export function textoSugerencia(p: PlanPreview): string | null {
  if (p.kind !== "MANUAL" || !esNumero(p.suggestedDifference) || p.suggestedDifference <= 0) return null;
  const dias = esNumero(p.daysLeft)
    ? ` (le quedan ${p.daysLeft}${esNumero(p.durationDays) ? ` de ${p.durationDays}` : ""} ${p.daysLeft === 1 && !esNumero(p.durationDays) ? "día" : "días"})`
    : "";
  return `Diferencia sugerida: ${formatSolesDecimales(p.suggestedDifference)}${dias}`;
}

/** «Baja a Basic el 11-01-2027», o sin fecha «Baja a Basic en la próxima renovación». */
export function textoBajadaPendiente(pendingPlan: string, nextChargeDate: string | null): string {
  return nextChargeDate ? `Baja a ${pendingPlan} el ${diaCorto(nextChargeDate, true)}` : `Baja a ${pendingPlan} en la próxima renovación`;
}

function textoExito(nuevo: string, preview: PlanPreview | null): string {
  if (preview?.kind === "DOWN") return `Bajada a ${nuevo} programada para el ${diaCorto(preview.effectiveOn, true)}`;
  return `Plan cambiado a ${nuevo}`;
}

export function CambiarPlanDialog({ client, onClose, now }: { client: AdminClient; onClose: () => void; now?: Date }) {
  const hoy = hoyLima(now ?? new Date());
  const subscriptionId = client.subscriptionId ?? "";
  const duracion = client.durationDays ?? DURACION_PLAN_DIAS;
  // Una manual con Flow programada también termina cobrando Flow: el preview la trata aparte (SCHEDULED).
  const conFlow = client.gateway === "FLOW" || !!client.scheduled;

  // Después de una falla dudosa la ficha se refresca: si el cambio sí se aplicó, `client.plan` ya es el nuevo. La lista de
  // opciones sigue siendo la del plan con que se abrió el diálogo, para que el plan elegido no desaparezca del selector.
  const [planDeOrigen] = useState(client.plan);
  const [planId, setPlanId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState("");
  const [medio, setMedio] = useState<ManualPaymentMethod | "">("");
  const [operacion, setOperacion] = useState("");

  // Mismo catálogo y misma clave que el alta: se comparte la carga.
  const planesQ = useQuery({
    queryKey: ["alta", "planes"],
    queryFn: ({ signal }) => fetchPlans(signal),
    staleTime: CATALOGO_MS,
    retry: 1,
  });
  // Solo del mismo ciclo (mensual con mensual, anual con anual) y sin el que ya tiene.
  const planes = useMemo(
    () => (planesQ.data ?? []).filter((p) => p.durationInDays === duracion && p.name !== planDeOrigen),
    [planesQ.data, duracion, planDeOrigen],
  );

  // La clave no cuelga de «superadmin»: después de una falla dudosa la ficha se refresca y el preview no tiene que volver
  // a calcularse con el plan ya cambiado.
  const previewQ = useQuery({
    queryKey: ["plan-preview", subscriptionId, planId],
    queryFn: () => previsualizarPlan(subscriptionId, planId),
    enabled: !!planId && !!subscriptionId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    // Con el importe a la vista no se vuelve a calcular solo: recalcular después de una falla dudosa (ya cambiado el plan
    // en Flow, daría SAME_PLAN) taparía el importe que se estaba confirmando y trabaría el reintento idempotente.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const calculando = !!planId && previewQ.isFetching;
  const preview = !calculando && previewQ.isSuccess ? previewQ.data : null;
  const previewListo = preview !== null && sePuedeMostrar(preview);
  const previewFallido = !!planId && !calculando && (previewQ.isError || (preview !== null && !sePuedeMostrar(preview)));
  // Una falla sin respuesta clara (red, 5xx, Flow caído) pide probar de nuevo; un rechazo con código trae su propio texto.
  const textoFallido =
    previewQ.isError && !esIncierto(previewQ.error) ? mensajeError(previewQ.error, "plan") : conFlow ? FALLO_CALCULO_FLOW : FALLO_CALCULO;
  const sePuedeReintentar = previewFallido && (!previewQ.isError || esIncierto(previewQ.error));

  const esManual = preview?.kind === "MANUAL";
  const hayDiferencia = esManual && [monto, fecha, medio, operacion].some((v) => v.trim() !== "");
  const fechaFutura = FECHA.test(fecha) && fecha > hoy;
  const diferenciaCompleta = esMontoValido(monto) && FECHA.test(fecha) && !fechaFutura && medio !== "";
  const diferenciaOk = !hayDiferencia || diferenciaCompleta;
  const nuevo = planes.find((p) => p.id === planId)?.name ?? "el plan nuevo";

  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) =>
      cambiarPlan(subscriptionId, {
        requestId,
        planId,
        ...(hayDiferencia && medio !== ""
          ? { difference: { amount: redondear(Number(monto)), paidOn: fecha, method: medio, operation: operacion.trim() || null } }
          : {}),
        reason: motivo.trim(),
      }),
    () => textoExito(nuevo, preview),
    undefined,
    "plan",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  // Después de FLOW_REVIEW_NEEDED o PENDING_INVOICE no se ofrece confirmar otra vez en este diálogo (con el mismo requestId
  // el backend daría FLOW_REVIEW_NEEDED; ver `useAccion`).
  const sinConfirmar = !!revisionFlow || sinReintento;
  const valido = !!planId && previewListo && diferenciaOk && !!motivo.trim() && !!subscriptionId;

  return (
    <DialogoAccion
      titulo="Cambiar plan"
      descripcion={`Plan actual: ${client.plan ?? "—"} · vence el ${client.endDate ? diaCorto(client.endDate, true) : "—"}.`}
      guardando={guardando}
      onClose={onClose}
    >
      {/* Mientras guarda también se bloquea: con un cambio en pleno vuelo, una falla dejaría valores distintos de los enviados
          bajo el mismo requestId. */}
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Campo id="plan-nuevo" label="Plan nuevo">
          <select
            id="plan-nuevo"
            value={planId}
            disabled={planesQ.isPending}
            onChange={(e) => setPlanId(e.target.value)}
            className={ESTILO_CAMPO}
          >
            <option value="">{planesQ.isPending ? "Cargando…" : "Elegí un plan"}</option>
            {planes.map((p) => (
              <option key={p.id} value={p.id}>
                {`${p.name} · ${formatSolesDecimales(p.price)}`}
              </option>
            ))}
          </select>
        </Campo>
        {planesQ.isError && <Nota tono="warn">No se pudo cargar la lista de planes.</Nota>}
        {planesQ.isSuccess && planes.length === 0 && <Nota>No hay otros planes del mismo ciclo para elegir.</Nota>}

        {calculando && <p className="text-pc-text-muted">{conFlow ? "Calculando lo que cobra Flow…" : "Calculando el cambio…"}</p>}
        {previewFallido && (
          <Nota tono="warn">
            {textoFallido}
            {sePuedeReintentar && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => void previewQ.refetch()}
                  className="font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  Reintentar
                </button>
              </>
            )}
          </Nota>
        )}
        {previewListo && <p className="font-semibold text-pc-text">{textoDelCaso(preview, esPlanAnual(duracion))}</p>}

        {esManual && preview && textoSugerencia(preview) && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-pc-text">{textoSugerencia(preview)}</span>
            <button
              type="button"
              onClick={() => setMonto(String(preview.suggestedDifference))}
              className="rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
            >
              Usar la sugerencia
            </button>
          </div>
        )}
        {esManual && preview?.suggestedDifference === null && (
          <p className="text-[12px] text-pc-text-muted">Sin diferencia que sugerir: es una bajada o ya no le quedan días del plan actual.</p>
        )}
        {esManual && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Campo id="plan-dif-monto" label="Diferencia cobrada (S/)">
                <input id="plan-dif-monto" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} className={ESTILO_CAMPO} />
              </Campo>
              <Campo id="plan-dif-fecha" label="Fecha del cobro">
                <input
                  id="plan-dif-fecha"
                  type="date"
                  value={fecha}
                  max={hoy}
                  onChange={(e) => setFecha(e.target.value)}
                  className={ESTILO_CAMPO}
                />
              </Campo>
              <Campo id="plan-dif-medio" label="Medio">
                <select
                  id="plan-dif-medio"
                  value={medio}
                  onChange={(e) => setMedio(e.target.value as ManualPaymentMethod | "")}
                  className={ESTILO_CAMPO}
                >
                  <option value="">Elegí un medio</option>
                  {MEDIOS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo id="plan-dif-operacion" label="N.° de operación (opcional)">
                <input
                  id="plan-dif-operacion"
                  maxLength={100}
                  value={operacion}
                  onChange={(e) => setOperacion(e.target.value)}
                  className={ESTILO_CAMPO}
                />
              </Campo>
            </div>
            {fechaFutura && <Nota tono="warn">La fecha del cobro no puede ser futura.</Nota>}
            {hayDiferencia && !diferenciaCompleta && !fechaFutura && (
              <Nota tono="warn">
                Para anotar la diferencia faltan el monto, la fecha y el medio (con un monto válido). O dejá los cuatro campos vacíos.
              </Nota>
            )}
          </>
        )}
        <Motivo id="plan-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!valido}
      />
    </DialogoAccion>
  );
}

/** Deshace una bajada de plan ya programada en Flow: el cliente sigue con el plan de ahora. */
export function DeshacerCambioDePlanDialog({ client, onClose }: { client: AdminClient; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => deshacerCambioDePlan(client.subscriptionId ?? "", { requestId, reason: motivo.trim() }),
    "Se deshizo el cambio de plan",
    undefined,
    "plan",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  const sinConfirmar = !!revisionFlow || sinReintento;
  return (
    <DialogoAccion
      titulo="Deshacer cambio de plan"
      descripcion={`Si lo deshacés, el cliente sigue con ${client.plan ?? "el plan actual"}.`}
      guardando={guardando}
      onClose={onClose}
    >
      {client.pendingPlan && <p className="font-semibold text-pc-text">{textoBajadaPendiente(client.pendingPlan, client.nextChargeDate)}</p>}
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Motivo id="deshacer-plan-motivo" value={motivo} onChange={setMotivo} />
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
