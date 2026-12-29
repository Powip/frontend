"use client";

import { useEffect, useId, useRef, useState } from "react";
import ProofDropzone from "@/components/modals/ProofDropzone";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { toast } from "./toastCod";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { adjuntarCapturaCod, type FichaCod, type MetodoPagoCod, registrarPagoCod } from "@/services/codService";
import { Seccion } from "./CodCampo";
import { soles } from "./codFormat";
import { nombreMetodo } from "./codHistorial";

const METODOS: Record<MetodoPagoCod, string> = { YAPE: "Yape", PLIN: "Plin", BCP: "Transferencia BCP", INTERBANK: "Transferencia Interbank" };
const ESTADOS = { por_validar: ["Por validar", "t-warn"], validado: ["Validado", "t-ok"], rechazado: ["Rechazado", "t-bad"] } as const;
const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
/** Por qué no sirve una captura, con los mismos límites que ms-ventas. */
export const errorCaptura = (archivo: File) => (!TIPOS.includes(archivo.type) ? "La captura tiene que ser JPG, PNG, WEBP o PDF."
  : archivo.size > 5 * 1024 * 1024 ? "La captura pesa más de 5 MB." : null);

export function CodFichaPago({ ficha, editable, lista, acciones, captura, onCaptura }: {
  ficha: FichaCod; editable: boolean; lista?: boolean; acciones: AccionesFicha; captura: File | null; onCaptura: (archivo: File | null) => void;
}) {
  const { total } = ficha.montos;
  const { adelantoRequerido, adelantoPagado } = ficha.checklist;
  // Lo que falta validar ya cuenta: si Finanzas lo rechaza, el courier vuelve a cobrarlo.
  const pagado = ficha.pagado + ficha.porValidar;
  const cobra = Math.max(0, total - pagado);
  const adjuntar = (pagoId: string, archivo: File | undefined) => {
    const mal = archivo ? errorCaptura(archivo) : null;
    if (mal) toast.error(mal);
    else if (archivo) void acciones.accion(() => adjuntarCapturaCod(ficha.id, pagoId, archivo), "No se pudo subir la captura.");
  };
  return (
    <Seccion titulo="3 · Pago" lista={lista}
      ayuda={adelantoRequerido > 0 ? <>Adelanto mínimo para confirmar: <b>{soles(adelantoRequerido)}</b></> : "Esta tienda no pide adelanto"}>
      <div className="grid3 montos">
        <div className="card"><div className="mut xs">Total</div><b>{soles(total)}</b></div>
        <div className="card verde"><div className="mut xs">Pagado</div><b>{soles(pagado)}</b>{ficha.porValidar > 0 ? <div className="mut xs">{soles(ficha.porValidar)} por validar</div> : null}</div>
        <div className="card ambar"><div className="mut xs">Cobra el courier al entregar</div><b>{soles(cobra)}</b></div>
      </div>
      {ficha.pagos.length ? (
        <div className="tbl-card">
          <table className="pagos">
            <thead><tr><th>Monto</th><th>Método</th><th>N° operación</th><th>Comprobante</th><th>Estado</th></tr></thead>
            <tbody>
              {ficha.pagos.map((p) => (
                <tr key={p.id}>
                  <td className="b">{soles(p.monto)}</td><td>{nombreMetodo(p.metodo)}</td><td className="xs">{p.operacion ?? "—"}</td>
                  <td className="xs">
                    {p.comprobanteUrl ? <a className="enlace" href={p.comprobanteUrl} target="_blank" rel="noopener noreferrer">📎 Ver captura</a>
                      : editable ? <label className="btn xs archivo">📎 Subir<input type="file" className="sr-only" accept={TIPOS.join(",")} disabled={acciones.ocupado}
                          aria-label={`Subir la captura del pago de ${soles(p.monto)}`} onChange={(e) => adjuntar(p.id, e.target.files?.[0])} /></label>
                      : <span className="malo">Falta</span>}
                  </td>
                  <td><span className={`tag ${ESTADOS[p.estado][1]}`}>{ESTADOS[p.estado][0]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {ficha.sinAdelanto ? <div className="note w">Confirmación sin adelanto autorizada: {ficha.sinAdelanto}.</div> : null}
      {editable && cobra > 0
        ? <NuevoPago key={ficha.pagos.length} ficha={ficha} sugerido={Math.min(cobra, Math.max(0, adelantoRequerido - adelantoPagado))} maximo={cobra}
            acciones={acciones} captura={captura} onCaptura={onCaptura} />
        : null}
    </Seccion>
  );
}

function NuevoPago({ ficha, sugerido, maximo, acciones, captura, onCaptura }: {
  ficha: FichaCod; sugerido: number; maximo: number; acciones: AccionesFicha; captura: File | null; onCaptura: (archivo: File | null) => void;
}) {
  const id = useId();
  // Mismo ajuste del administrador que en Validar pagos: un perfil exento registra sin captura (el servidor decide igual).
  const { exempt: sinCaptura } = usePaymentProofPolicy();
  const [monto, setMonto] = useState<string | null>(null);
  const [metodo, setMetodo] = useState<MetodoPagoCod>("YAPE");
  const [operacion, setOperacion] = useState("");
  const [error, setError] = useState("");
  // El mismo id en cada reintento: si la respuesta se perdió, el pago no se registra dos veces.
  const intento = useRef("");
  useEffect(() => { if (captura) { intento.current = ""; setError(""); } }, [captura]);
  const texto = monto ?? (sugerido ? String(Number(sugerido.toFixed(2))) : "");

  const registrar = async () => {
    const valor = Math.round(Number(texto) * 100) / 100;
    const mal = !(valor > 0) ? "Escribe el monto que pagó."
      : valor > maximo + 0.001 ? `El pago no puede pasar de ${soles(maximo)}, lo que falta cobrar.`
      : !operacion.trim() ? "Falta el N° de operación."
      : !captura && !sinCaptura ? "Falta la captura del pago." : captura ? errorCaptura(captura) : null;
    setError(mal ?? "");
    if (mal) return;
    intento.current ||= crypto.randomUUID();
    const pago = { capturaId: intento.current, monto: valor, metodo, operacion: operacion.trim(), captura };
    if (!(await acciones.accion(() => registrarPagoCod(ficha.id, pago), "No se pudo registrar el pago. Intenta de nuevo."))) return;
    intento.current = "";
    setMonto(null); setOperacion(""); onCaptura(null);
    toast.success(`Pago de ${soles(valor)} registrado. Finanzas lo valida.`);
  };
  /** Otro dato = otro pago: el reintento con el id anterior devolvería el de antes. */
  const editar = (cambio: () => void) => { intento.current = ""; setError(""); cambio(); };

  return (
    <form className="grid3 pie" onSubmit={(e) => { e.preventDefault(); void registrar(); }} noValidate>
      <div className="f"><label htmlFor={`${id}m`}>Monto</label>
        <input id={`${id}m`} type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00" value={texto} onChange={(e) => editar(() => setMonto(e.target.value))} /></div>
      <div className="f"><label htmlFor={`${id}t`}>Método</label>
        <select id={`${id}t`} value={metodo} onChange={(e) => editar(() => setMetodo(e.target.value as MetodoPagoCod))}>
          {Object.entries(METODOS).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
        </select></div>
      <div className="f"><label htmlFor={`${id}o`}>N° de operación</label>
        <input id={`${id}o`} maxLength={40} autoComplete="off" placeholder="Único por pago" value={operacion} onChange={(e) => editar(() => setOperacion(e.target.value))} /></div>
      <div className="f span2">
        <span className="rot">{sinCaptura ? "Comprobante (opcional)" : "Comprobante"}</span>
        <ProofDropzone variant="full" testId="cod-zona-captura" inputLabel="Subir la captura del pago" file={captura} accept={TIPOS.join(",")}
          validate={(archivo) => { const mal = errorCaptura(archivo); if (mal) toast.error(mal); return !mal; }}
          onFile={(archivo) => editar(() => onCaptura(archivo))} />
      </div>
      <button type="submit" className="btn p" disabled={acciones.ocupado}>Registrar pago</button>
      {error ? <p className="e span3" role="alert">{error}</p> : null}
      <p className="h span3">{sinCaptura ? "Tu perfil puede registrar sin captura; Finanzas revisa el N° de operación. " : ""}Las capturas las valida Finanzas.</p>
    </form>
  );
}
