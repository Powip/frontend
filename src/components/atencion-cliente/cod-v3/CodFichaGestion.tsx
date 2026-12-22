"use client";

import { useState } from "react";
import { toast } from "./toastCod";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { toWhatsAppDigits } from "@/lib/phone";
import {
  agendarCod, agregarNotaCod, anotarRecordatorioCod, cambiarEstadoLeadsCod, cerrarSeguimientoCod, type ContextoCod, type EstadoCod, type FichaCod, type TipoSeguimiento,
} from "@/services/codService";
import { Seccion } from "./CodCampo";
import { atajosSeguimiento, type DatosWhatsApp, fechaHora, fechaLimaISO, linkRecordatorioPago, linkWhatsApp, primerNombre, relativoSeguimiento, SEGUIMIENTOS, soles, valorFechaLima } from "./codFormat";
import { textoEvento } from "./codHistorial";

const TIPOS: [TipoSeguimiento, string][] = [["tarde", "📞 Más tarde"], ["dia", "📅 Otro día"], ["pago", "💰 Espera pago"]];

export const datosWhatsApp = (f: FichaCod): DatosWhatsApp => ({
  numero: f.numero, externo: f.externo, total: f.montos.total, cliente: f.cliente,
  items: f.productos.map((p) => ({ nombre: p.variante ? `${p.nombre} ${p.variante}` : p.nombre, cantidad: p.cantidad })),
});

export function CodFichaGestion({ ficha, contexto, ahora, acciones, onEstado }: {
  ficha: FichaCod; contexto: ContextoCod; ahora: Date; acciones: AccionesFicha; onEstado: () => Promise<unknown>;
}) {
  const { ocupado, accion, ejecutar } = acciones;
  const [agenda, setAgenda] = useState<{ tipo: TipoSeguimiento; estado?: EstadoCod } | null>(null);
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const whatsapp = linkWhatsApp(datosWhatsApp(ficha), ficha.tiendaNombre);
  const digitos = toWhatsAppDigits(ficha.cliente.telefono);
  const siguiente = Math.min(ficha.intentos + 1, ficha.maxIntentos);

  const cambiarEstado = (estado: EstadoCod, extra: { venceAt?: string; nota?: string } = {}) => ejecutar(async () => {
    const { errores, cerrados } = await cambiarEstadoLeadsCod({ ids: [ficha.id], estadoId: estado.id, ...extra });
    if (errores.length) throw { response: { data: { message: errores[0].motivo } } };
    await onEstado();
    if (estado.tipo === "perdido") toast.success(`${ficha.numero} cerrado como «${estado.nombre}». No cuenta como venta.`);
    else if (cerrados) toast.warning(`${ficha.numero} llegó a ${ficha.maxIntentos} intentos y se cerró sin venta.`);
    else toast.success(`${ficha.numero} quedó en «${estado.nombre}».`);
  }, "No se pudo cambiar el estado.");

  const agendar = async (venceAt: string, texto?: string) => {
    if (!agenda) return;
    const extra = texto ? { nota: texto } : {};
    const bien = agenda.estado ? await cambiarEstado(agenda.estado, { venceAt, ...extra })
      : await accion(() => agendarCod(ficha.id, { tipo: agenda.tipo, venceAt, ...extra }), "No se pudo agendar.");
    if (!bien) return;
    if (!agenda.estado) toast.success(`${SEGUIMIENTOS[agenda.tipo].icono} Agendado para ${relativoSeguimiento(venceAt, new Date()).texto.toLowerCase()}. Te avisamos.`);
    setAgenda(null);
  };
  const guardarNota = async () => {
    const texto = nota.trim();
    if (texto && !ocupado && await accion(() => agregarNotaCod(ficha.id, texto), "No se pudo guardar la nota.")) setNota("");
  };

  return (
    <Seccion titulo="Registrar gestión" ayuda={`Intentos ${ficha.intentos}/${ficha.maxIntentos}`}>
      <div className="fila contacto">
        {whatsapp ? <a className="btn wa" href={whatsapp} target="_blank" rel="noopener noreferrer">✆ WhatsApp</a> : <button type="button" className="btn wa" disabled>✆ WhatsApp</button>}
        {digitos ? <a className="btn" href={`tel:+${digitos}`}>☎ Llamar</a> : <button type="button" className="btn" disabled>☎ Llamar</button>}
      </div>
      <p className="mut xs">Resultado del contacto</p>
      <div className="gbtns">
        {contexto.estados.filter((e) => e.tipo === "gestion").map((e) => (
          <button key={e.id} type="button" className="btn sm estado" style={{ "--c": e.color } as React.CSSProperties} disabled={ocupado} aria-pressed={ficha.estado?.id === e.id}
            onClick={() => { if (e.pideFecha) setAgenda({ tipo: "dia", estado: e }); else void cambiarEstado(e); }}>
            {e.cuentaIntento ? `${e.nombre} (${siguiente}/${ficha.maxIntentos})` : e.nombre}
          </button>
        ))}
      </div>

      {ficha.seguimiento && !agenda ? <Seguimiento ficha={ficha} ahora={ahora} acciones={acciones} onCambiar={() => setAgenda({ tipo: ficha.seguimiento?.tipo ?? "tarde" })} /> : null}
      {ficha.seguimiento && !agenda ? null : (
        <div className="agendar">
          <p className="mut xs">{agenda?.estado ? `¿Cuándo volver a llamar? · ${agenda.estado.nombre}` : "¿Cuándo le vuelves a escribir?"}</p>
          {agenda?.estado ? null : (
            <div className="seg">
              {TIPOS.map(([tipo, nombre]) => (
                <button key={tipo} type="button" className={agenda?.tipo === tipo ? "on" : ""} aria-pressed={agenda?.tipo === tipo} onClick={() => setAgenda({ tipo })}>{nombre}</button>
              ))}
            </div>
          )}
          {agenda ? <Agenda key={agenda.estado?.id ?? agenda.tipo} tipo={agenda.tipo} guardar={agenda.estado ? `Guardar «${agenda.estado.nombre}»` : "Agendar"} ocupado={ocupado}
            ahora={ahora} onGuardar={agendar} onCancelar={() => setAgenda(null)} /> : null}
        </div>
      )}

      <div className="f">
        <textarea rows={2} aria-label="Nota interna" maxLength={500} placeholder="Nota interna (Enter para guardar)" value={nota} onChange={(e) => setNota(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void guardarNota(); } }} />
        {nota.trim() ? <button type="button" className="btn xs" disabled={ocupado} onClick={() => void guardarNota()}>Guardar nota</button> : null}
      </div>
      <details className="script">
        <summary>Script sugerido</summary>
        <p>
          Hola {primerNombre(ficha.cliente.nombre)}, te saluda {contexto.nombre ? `${primerNombre(contexto.nombre)} de ` : ""}{ficha.tiendaNombre}. Recibimos tu pedido
          de <b>{ficha.productos[0]?.nombre ?? "nuestra tienda"}</b> por {soles(ficha.montos.total)}.{" "}
          {ficha.envio.metodo === "agencia" ? `¿Me confirmas tu DNI y la agencia ${ficha.envio.courier ?? ""} donde lo recoges?` : "¿Me confirmas tu DNI y tu dirección de entrega?"}
          {ficha.checklist.adelantoRequerido > ficha.checklist.adelantoPagado ? ` Para enviarlo hoy necesitamos un adelanto de ${soles(ficha.checklist.adelantoRequerido)}.` : ""}
        </p>
      </details>
      <div className="fila cierre">
        <select className="sel xs crece" aria-label="Motivo del cierre" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
          <option value="">Motivo…</option>
          {contexto.estados.filter((e) => e.tipo === "perdido").map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
        <button type="button" className="btn sm bad" disabled={!motivo || ocupado}
          onClick={() => { const estado = contexto.estados.find((e) => e.id === motivo); if (estado) void cambiarEstado(estado); }}>Cerrar sin venta</button>
      </div>
    </Seccion>
  );
}

function Seguimiento({ ficha, ahora, acciones: { ocupado, accion }, onCambiar }: { ficha: FichaCod; ahora: Date; acciones: AccionesFicha; onCambiar: () => void }) {
  const s = ficha.seguimiento;
  if (!s) return null;
  const cuando = relativoSeguimiento(s.venceAt, ahora);
  const falta = ficha.checklist.adelantoRequerido - ficha.checklist.adelantoPagado;
  const recordar = s.tipo === "pago" ? linkRecordatorioPago(datosWhatsApp(ficha), ficha.tiendaNombre, falta) : null;
  return (
    <div className={`seguimiento ${cuando.tono}`}>
      <div className="fila"><b>{SEGUIMIENTOS[s.tipo].icono} {SEGUIMIENTOS[s.tipo].nombre}</b><span className={`tag seg der-bar ${cuando.tono}`}>{cuando.texto}</span></div>
      <p className="xs mut">{fechaHora(s.venceAt)}{s.nota ? ` · “${s.nota}”` : ""}</p>
      <div className="gbtns">
        <button type="button" className="btn xs ok" disabled={ocupado} onClick={() => void accion(() => cerrarSeguimientoCod(ficha.id, "hecho"))}>✓ Hecho</button>
        <button type="button" className="btn xs" disabled={ocupado} onClick={onCambiar}>Cambiar</button>
        {recordar ? <a className="btn xs wa" href={recordar} target="_blank" rel="noopener noreferrer" onClick={() => void accion(() => anotarRecordatorioCod(ficha.id))}>Enviar recordatorio ahora</a> : null}
        <button type="button" className="btn xs" disabled={ocupado} onClick={() => void accion(() => cerrarSeguimientoCod(ficha.id, "cancelado"))}>Quitar</button>
      </div>
    </div>
  );
}

function Agenda({ tipo, guardar, ocupado, ahora, onGuardar, onCancelar }: {
  tipo: TipoSeguimiento; guardar: string; ocupado: boolean; ahora: Date; onGuardar: (venceAt: string, nota?: string) => void; onCancelar: () => void;
}) {
  const [atajo, setAtajo] = useState("");
  const [fecha, setFecha] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const enviar = () => {
    // El atajo se calcula al guardar: «En 30 min» es desde ahora, no desde que se eligió.
    const venceAt = atajo ? atajosSeguimiento(tipo, new Date()).find((a) => a.nombre === atajo)?.venceAt : fechaLimaISO(fecha);
    if (!venceAt) setError("Elige cuándo.");
    else if (new Date(venceAt) <= new Date()) setError("Elige una fecha que todavía no pasó.");
    else { setError(""); onGuardar(venceAt, nota.trim() || undefined); }
  };
  return (
    <>
      <div className="gbtns">
        {atajosSeguimiento(tipo, ahora).map((a) => (
          <button key={a.nombre} type="button" className={`btn xs ${atajo === a.nombre ? "o" : ""}`} aria-pressed={atajo === a.nombre}
            onClick={() => { setAtajo(a.nombre); setFecha(""); setError(""); }}>{a.nombre}</button>
        ))}
      </div>
      <div className="f"><input type="datetime-local" aria-label="Otra fecha y hora" min={valorFechaLima(ahora)} value={fecha} onChange={(e) => { setFecha(e.target.value); setAtajo(""); setError(""); }} /></div>
      <div className="f"><input aria-label="Nota del seguimiento" maxLength={300} placeholder={tipo === "pago" ? "Ej.: yapea cuando salga del trabajo" : "Nota (opcional)"} value={nota} onChange={(e) => setNota(e.target.value)} /></div>
      {error ? <p className="e" role="alert">{error}</p> : null}
      <div className="fila"><button type="button" className="btn sm p crece" disabled={ocupado} onClick={enviar}>{guardar}</button><button type="button" className="btn sm" onClick={onCancelar}>Cancelar</button></div>
    </>
  );
}

export function CodHistorial({ ficha }: { ficha: FichaCod }) {
  return (
    <Seccion titulo="Historial">
      <ol className="tl">
        {ficha.historial.map((e, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: los eventos no traen id y dos pueden tener la misma hora
          <li key={`${e.at}-${i}`} className={`ev ${e.quien ? "" : "s"}`}>
            <p className="xs">{textoEvento(e)}</p><p className="mut hora">{fechaHora(e.at)} · {e.quien ?? "Sistema"}</p>
          </li>
        ))}
      </ol>
    </Seccion>
  );
}
