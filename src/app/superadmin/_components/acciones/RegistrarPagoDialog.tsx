"use client";

import { useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { AVISO_MANUAL, coberturaManual, DURACION_PLAN_DIAS, esMontoValido, MEDIOS } from "@/lib/superadmin/acciones";
import { addDays, diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import type { AdminClient, ManualPaymentMethod } from "@/lib/superadmin/types";
import { registrarPago } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, ConFlowCobrando, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 tanda 2 (E1) — registrar el pago de un cliente manual (Yape, transferencia…) y, si se elige, renovar
// su período. Con una Flow que le va a cobrar no se registra nada a mano.

const DIAS_ATRAS = 60;

const redondear = (n: number) => Math.round(n * 100) / 100;

export function RegistrarPagoDialog({ client, onClose, now }: { client: AdminClient; onClose: () => void; now?: Date }) {
  const hoy = hoyLima(now ?? new Date());
  const esperado = redondear(client.nextAmount ?? client.mrr);
  const [monto, setMonto] = useState(esperado > 0 ? String(esperado) : "");
  const [fecha, setFecha] = useState(hoy);
  const [medio, setMedio] = useState<ManualPaymentMethod>("YAPE");
  const [operacion, setOperacion] = useState("");
  const [renovar, setRenovar] = useState(true);

  const montoValido = esMontoValido(monto);
  const desde = addDays(hoy, -DIAS_ATRAS);
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= hoy && fecha >= desde;
  const duracion = client.durationDays ?? DURACION_PLAN_DIAS;
  const cobertura = renovar && fechaValida ? coberturaManual(client.endDate, fecha, duracion) : null;
  // Con períodos de más de un mes, sin el año la fecha se confunde.
  const conAnio = duracion > 31;
  const montoDistinto = montoValido && esperado > 0 && redondear(Number(monto)) !== esperado;

  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) =>
      registrarPago(client.subscriptionId ?? "", {
        requestId,
        amount: redondear(Number(monto)),
        paidOn: fecha,
        method: medio,
        operation: operacion.trim() || null,
        renew: renovar,
      }),
    (r) => (r.subscription.endDate ? `Pago registrado. Vence el ${diaCorto(r.subscription.endDate, true)}` : "Pago registrado"),
    client.gateway,
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  if (client.flowCharging) {
    return (
      <ConFlowCobrando
        titulo="Registrar pago"
        cuando={client.flowCharging.nextChargeDate}
        queNo="No se registra a mano."
        gateway={client.gateway}
        onClose={onClose}
      />
    );
  }

  return (
    <DialogoAccion
      titulo="Registrar pago"
      descripcion={`Vencimiento actual: ${client.endDate ? diaCorto(client.endDate, true) : "sin fecha"}.`}
      guardando={guardando}
      onClose={onClose}
    >
      <CamposAccion bloqueado={incierto}>
        <div className="grid grid-cols-2 gap-3">
          <Campo id="pago-monto" label="Monto (S/)">
            <input
              id="pago-monto"
              inputMode="decimal"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={ESTILO_CAMPO}
            />
          </Campo>
          <Campo id="pago-fecha" label="Fecha del pago">
            <input
              id="pago-fecha"
              type="date"
              value={fecha}
              min={desde}
              max={hoy}
              onChange={(e) => setFecha(e.target.value)}
              className={ESTILO_CAMPO}
            />
          </Campo>
          <Campo id="pago-medio" label="Medio">
            <select
              id="pago-medio"
              value={medio}
              onChange={(e) => setMedio(e.target.value as ManualPaymentMethod)}
              className={ESTILO_CAMPO}
            >
              {MEDIOS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id="pago-operacion" label="N.° de operación (opcional)">
            <input
              id="pago-operacion"
              maxLength={100}
              value={operacion}
              onChange={(e) => setOperacion(e.target.value)}
              className={ESTILO_CAMPO}
            />
          </Campo>
        </div>
        {!fechaValida && <Nota tono="warn">La fecha no puede ser futura ni de hace más de {DIAS_ATRAS} días.</Nota>}
        {montoDistinto && <Nota tono="warn">El próximo cobro es {formatSolesDecimales(esperado)}. Se registra el monto que pongas.</Nota>}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={renovar} onChange={(e) => setRenovar(e.target.checked)} />
          <span>Renovar el período</span>
        </label>
      </CamposAccion>
      {cobertura && (
        <p className="font-semibold text-pc-text">{`Cubre del ${diaCorto(cobertura.from, conAnio)} al ${diaCorto(cobertura.until, conAnio)}`}</p>
      )}
      {!renovar && <p className="text-pc-text-muted">Solo se registra el pago: el período no cambia.</p>}
      <Nota>{AVISO_MANUAL}</Nota>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!montoValido || !fechaValida || !client.subscriptionId}
      />
    </DialogoAccion>
  );
}
