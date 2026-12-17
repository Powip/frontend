"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { esMontoValido, pasarelaQueCobra } from "@/lib/superadmin/acciones";
import { diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import type { AdminClient, AdminClientAddOn } from "@/lib/superadmin/types";
import {
  agregarAddOn,
  getCatalogoAddOnsAdmin,
  previsualizarAddOn,
  previsualizarQuitarAddOn,
  quitarAddOn,
} from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, IdsDeFlow, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";
import { EstadoVistaPrevia, useVistaPrevia } from "./useVistaPrevia";

// FEAT-37 tanda 2 (E1) — add-ons desde el panel. En una manual: con monto pactado o de cortesía. En Flow: de cortesía
// o pago en Flow (E3: sin monto ni fecha de fin, el backend usa el precio del catálogo y Flow lo suma a la próxima
// factura). En Shopify o Mercado Pago: solo de cortesía.
// D5-6: lo que suma Flow, el monto de catálogo del ciclo (vacío = ese) y hasta cuándo rige al quitarlo los da la vista
// previa del backend (`add-ons/preview` y `remove-preview`), con las mismas funciones que la acción.
// Los add-ons que no están a la venta (`active: false`, como el CRM con CRM_ADDONS_ACTIVE=false) salen del catálogo del
// panel y solo se pueden dar de cortesía: el backend rechaza el monto pactado y el pago en Flow (409 ADDON_NOT_FOR_SALE).

type Modo = "pactado" | "cortesia" | "flow";

const CATALOGO_MS = 5 * 60_000;

const redondear = (n: number) => Math.round(n * 100) / 100;

export function AddOnDialog({ client, onClose, now }: { client: AdminClient; onClose: () => void; now?: Date }) {
  const hoy = hoyLima(now ?? new Date());
  const manual = client.gateway === "MANUAL";
  const enFlow = client.gateway === "FLOW";
  const catalogo = useQuery({
    queryKey: ["superadmin", "add-ons", "catalogo"],
    queryFn: ({ signal }) => getCatalogoAddOnsAdmin(signal),
    staleTime: CATALOGO_MS,
    retry: 1,
  });
  const addOns = catalogo.data ?? [];

  const [code, setCode] = useState("");
  const [modo, setModo] = useState<Modo>(manual ? "pactado" : "cortesia");
  const [monto, setMonto] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");

  const cortesia = modo === "cortesia";
  const pagoFlow = modo === "flow";
  const soloCortesia = addOns.find((a) => a.code === code)?.active === false;
  // Con la renovación de Flow apagada (la baja también la apaga) el backend rechaza sumar add-ons pagos: SUBSCRIPTION_CANCELING.
  const puedePagarEnFlow = enFlow && client.autoRenewal !== false && !soloCortesia;
  const yaLoTiene = client.addOns.find((a) => a.code === code) ?? null;
  // Un add-on pago de Flow con fecha de fin ya se está quitando (Flow lo deja hasta el fin de la suscripción): no cuenta como
  // activo, y volver a agregarlo con «Pago en Flow» deshace la quita. De cortesía el backend lo rechaza (sigue activo).
  const seEstaQuitando = !manual && !!yaLoTiene && !yaLoTiene.manual && !!yaLoTiene.endDate;
  const yaLoPagaEnFlow = !manual && !!yaLoTiene && !yaLoTiene.manual && !yaLoTiene.endDate;
  const hastaValida = !cortesia || !hasta || hasta >= hoy;
  const valido =
    !!code &&
    !!motivo.trim() &&
    (cortesia || pagoFlow || monto.trim() === "" || esMontoValido(monto)) &&
    hastaValida &&
    !yaLoPagaEnFlow &&
    (!seEstaQuitando || pagoFlow) &&
    !!client.subscriptionId;
  const subscriptionId = client.subscriptionId ?? "";
  // Pactado: el monto vacío es el de catálogo del ciclo del plan. Flow: lo que guarda Flow. Cortesía: sin plata.
  const vista = useVistaPrevia({
    clave: ["add-on", subscriptionId],
    cuerpo: { code, courtesy: false, amount: modo === "pactado" && esMontoValido(monto) ? redondear(Number(monto)) : null },
    pedir: (cuerpo, signal) => previsualizarAddOn(subscriptionId, cuerpo, signal),
    habilitada: !!code && !!client.subscriptionId && (modo === "pactado" || pagoFlow),
  });
  const previa = vista.vigente;
  const avisos = previa?.warnings ?? [];
  const bloqueadoPorPrevia = avisos.some((a) => a.blocking);

  // Pago en Flow: sin monto ni fecha de fin (el backend cobra el precio del catálogo). FLOW_REVIEW_NEEDED trae los ids de Flow.
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) =>
      agregarAddOn(client.subscriptionId ?? "", {
        requestId,
        code,
        // Vacío = el de catálogo del ciclo (lo pone el backend).
        amount: modo === "pactado" && monto.trim() !== "" ? redondear(Number(monto)) : null,
        courtesy: cortesia,
        until: cortesia && hasta ? hasta : null,
        reason: motivo.trim(),
      }),
    cortesia ? "Add-on de cortesía agregado" : "Add-on agregado",
    undefined,
    "plan",
  );

  const elegir = (nuevo: string) => {
    setCode(nuevo);
    setMonto("");
    if (addOns.find((a) => a.code === nuevo)?.active === false) setModo("cortesia");
  };

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo={manual || enFlow ? "Agregar add-on" : "Regalar add-on"}
      descripcion={
        manual
          ? "Con el monto pactado con el cliente o de cortesía."
          : enFlow
            ? puedePagarEnFlow
              ? "De cortesía, sin cobro, o pago en Flow."
              : "De cortesía, sin cobro."
            : "Sin cobro, hasta la fecha que elijas o sin fecha."
      }
      guardando={guardando}
      onClose={onClose}
    >
      {/* Mientras guarda también se bloquea: con un cambio en pleno vuelo, una falla dejaría valores distintos de los enviados
          bajo el mismo requestId. */}
      <CamposAccion bloqueado={incierto || guardando}>
        <Campo id="addon-codigo" label="Add-on">
          <select
            id="addon-codigo"
            value={code}
            disabled={catalogo.isPending}
            onChange={(e) => elegir(e.target.value)}
            className={ESTILO_CAMPO}
          >
            <option value="">{catalogo.isPending ? "Cargando…" : "Elegí un add-on"}</option>
            {addOns.map((a) => (
              <option key={a.code} value={a.code}>
                {a.active === false ? `${a.name} (solo cortesía)` : a.name}
              </option>
            ))}
          </select>
        </Campo>
        {catalogo.isError && <Nota tono="warn">No se pudo cargar el catálogo de add-ons.</Nota>}
        {soloCortesia && <Nota>No está a la venta: solo se puede regalar de cortesía. Los clientes no lo ven en su plan.</Nota>}
        {/* Texto a revisar (Octa): nombra la pasarela de la suscripción (Shopify o, si no, Flow). */}
        {yaLoPagaEnFlow && <Nota tono="warn">{`Ese add-on ya lo paga con ${pasarelaQueCobra(client.gateway)}.`}</Nota>}
        {seEstaQuitando && yaLoTiene?.endDate && (
          <Nota>{`Ese add-on se está quitando: rige hasta el ${diaCorto(yaLoTiene.endDate, true)}. Si lo agregás con Pago en Flow, se deshace la baja.`}</Nota>
        )}
        {yaLoTiene && !yaLoPagaEnFlow && !seEstaQuitando && <Nota>Ya lo tiene: se reemplazan el monto y la fecha.</Nota>}
        {(manual || enFlow) && !soloCortesia && (
          <fieldset className="flex gap-4">
            <legend className="sr-only">Cómo se da</legend>
            {manual && (
              <label className="flex items-center gap-2">
                <input type="radio" name="addon-modo" checked={modo === "pactado"} onChange={() => setModo("pactado")} />
                <span>Monto pactado</span>
              </label>
            )}
            <label className="flex items-center gap-2">
              <input type="radio" name="addon-modo" checked={cortesia} onChange={() => setModo("cortesia")} />
              <span>Cortesía</span>
            </label>
            {puedePagarEnFlow && (
              <label className="flex items-center gap-2">
                <input type="radio" name="addon-modo" checked={pagoFlow} onChange={() => setModo("flow")} />
                <span>Pago en Flow</span>
              </label>
            )}
          </fieldset>
        )}
        {pagoFlow && (
          <Nota>
            {previa && previa.amount > 0
              ? `Flow suma ${formatSolesDecimales(previa.amount)}${previa.annual ? " por año" : ""} a la próxima factura`
              : "Flow lo suma a la próxima factura"}
          </Nota>
        )}
        {modo === "pactado" && (
          <>
            <Campo id="addon-monto" label="Monto pactado (S/)">
              <input
                id="addon-monto"
                inputMode="decimal"
                value={monto}
                placeholder={previa && previa.catalogAmount > 0 ? String(previa.catalogAmount) : undefined}
                onChange={(e) => setMonto(e.target.value)}
                className={ESTILO_CAMPO}
              />
            </Campo>
            {previa && previa.catalogAmount > 0 && (
              <p className="text-[12px] text-pc-text-muted">
                {`Vacío = ${formatSolesDecimales(previa.catalogAmount)}${previa.annual ? " por año" : ""}, el de catálogo.`}
              </p>
            )}
          </>
        )}
        {(modo === "pactado" || pagoFlow) && !!code && <EstadoVistaPrevia vista={vista} />}
        {(modo === "pactado" || pagoFlow) &&
          avisos.map((aviso) => (
            <Nota key={aviso.code} tono="warn">
              {aviso.message}
            </Nota>
          ))}
        {cortesia && (
          <Campo id="addon-hasta" label="Hasta (opcional)">
            <input id="addon-hasta" type="date" value={hasta} min={hoy} onChange={(e) => setHasta(e.target.value)} className={ESTILO_CAMPO} />
          </Campo>
        )}
        {!hastaValida && <Nota tono="warn">La fecha de fin ya pasó.</Nota>}
        <Motivo id="addon-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={revisionFlow || sinReintento ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!valido || bloqueadoPorPrevia}
      />
    </DialogoAccion>
  );
}

/**
 * Se ofrece para cortesías, para add-ons pagos de una manual y (E3) para los pagos de una suscripción de Flow. En Mercado
 * Pago, solo las cortesías. Un pago de Flow con fecha de fin ya se está quitando: no se ofrece otra vez (el backend daría 404).
 */
export function sePuedeQuitar(addOn: AdminClientAddOn, client: AdminClient): boolean {
  if (!addOn.code || !client.subscriptionId) return false;
  if (client.gateway === "FLOW" && !addOn.manual) return !addOn.endDate;
  return addOn.manual || client.gateway === "MANUAL" || client.gateway === "FLOW";
}

export function QuitarAddOnDialog({
  client,
  addOn,
  onClose,
}: {
  client: AdminClient;
  addOn: AdminClientAddOn;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const subscriptionId = client.subscriptionId ?? "";
  // Hasta cuándo rige: lo calcula el backend con la misma regla que la quita (D5-6).
  const vista = useVistaPrevia({
    clave: ["quitar-add-on", subscriptionId, addOn.code],
    cuerpo: null,
    pedir: (_cuerpo, signal) => previsualizarQuitarAddOn(subscriptionId, addOn.code, signal),
    habilitada: !!client.subscriptionId && !!addOn.code,
  });
  const previa = vista.vigente;
  const cuando = previa
    ? previa.immediate || !previa.lastDay
      ? "Se quita hoy."
      : `Rige hasta el ${diaCorto(previa.lastDay, true)}.`
    : vista.calculando
      ? "Calculando hasta cuándo rige…"
      : "No se pudo calcular hasta cuándo rige.";
  // Un add-on pago en Flow se quita de su suscripción: Flow lo saca de la próxima factura. FLOW_REVIEW_NEEDED trae los ids de Flow.
  const pagoEnFlow = client.gateway === "FLOW" && !addOn.manual;
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => quitarAddOn(client.subscriptionId ?? "", addOn.code, { requestId, reason: motivo.trim() }),
    "Add-on quitado",
    undefined,
    "plan",
  );
  // Después de FLOW_REVIEW_NEEDED o PENDING_INVOICE no se ofrece quitar otra vez en este diálogo (ver `useAccion`).
  const sinConfirmar = !!revisionFlow || sinReintento;

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <AlertDialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && !guardando) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Quitar ${addOn.name}`}</AlertDialogTitle>
          <AlertDialogDescription>{cuando}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-3 text-[13px]">
          <CamposAccion bloqueado={incierto || sinReintento || guardando}>
            <Motivo id="quitar-motivo" value={motivo} onChange={setMotivo} />
          </CamposAccion>
          {vista.fallo && <EstadoVistaPrevia vista={vista} />}
          {pagoEnFlow && <Nota>Flow lo saca de la próxima factura. Lo ya cobrado no se devuelve</Nota>}
          <ErrorAccion error={error} />
          <IdsDeFlow revision={revisionFlow} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={guardando}>{sinConfirmar ? "Cerrar" : "Cancelar"}</AlertDialogCancel>
          {!sinConfirmar && (
            <button
              type="button"
              onClick={() => void confirmar()}
              disabled={guardando || !motivo.trim()}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Quitar"}
            </button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
