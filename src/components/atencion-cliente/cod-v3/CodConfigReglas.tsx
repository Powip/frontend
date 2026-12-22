"use client";

import { useQuery } from "@tanstack/react-query";
import type { GuardarCod } from "@/hooks/useCodConfig";
import { cadaCuanto } from "@/hooks/codRefresco";
import { type AsesoraCod, type CambiosConfigCod, type ConfigCod, type ContextoCod, editarAsesoraCod, getAsesorasCod, type TiendaCod } from "@/services/codService";
import { Interruptor, NumeroAjuste, Opcion } from "./CodAjustes";
import { iniciales } from "./codFormat";

export interface PropsReglas { config: ConfigCod; poner: (cambios: CambiosConfigCod) => Promise<boolean>; ocupado: boolean }
type Booleano = { [K in keyof ConfigCod]: ConfigCod[K] extends boolean ? K : never }[keyof ConfigCod];

function Si({ clave, titulo, ayuda, config, poner, ocupado }: PropsReglas & { clave: Booleano; titulo: string; ayuda?: string }) {
  return <Opcion titulo={titulo} ayuda={ayuda}><Interruptor nombre={titulo} valor={config[clave]} disabled={ocupado} onCambiar={(v) => void poner({ [clave]: v })} /></Opcion>;
}

const MODOS = [
  { id: "auto", icono: "⇄", nombre: "Automático", ayuda: "Powip reparte cada lead entre las asesoras conectadas, a la que tenga menos abiertos." },
  { id: "bandeja", icono: "☰", nombre: "Bandeja común", ayuda: "Todas ven los leads nuevos y la primera que toca «Tomar» se lo queda." },
  { id: "manual", icono: "✋", nombre: "Manual", ayuda: "El supervisor reparte los leads uno a uno o en bloque." },
] as const;

export function ReglasReparto(p: PropsReglas) {
  const { config: c, poner, ocupado } = p;
  return (
    <div className="card caja">
      <h2>¿Cómo llegan los leads a las asesoras?</h2>
      <p className="mut xs">Se puede elegir uno por tienda. Lo que no tiene asesora siempre lo ve el supervisor en «Sin asignar».</p>
      <fieldset className="modes">
        <legend className="sr-only">Modo de reparto</legend>
        {MODOS.map((m) => (
          <label key={m.id} className={`mode ${c.repartoModo === m.id ? "on" : ""}`}>
            <input type="radio" className="sr-only" name="cod-modo" checked={c.repartoModo === m.id} disabled={ocupado} onChange={() => void poner({ repartoModo: m.id })} />
            <span className="ico" aria-hidden="true">{m.icono}</span><b>{m.nombre}</b><span className="mut xs">{m.ayuda}</span>
          </label>
        ))}
      </fieldset>
      {c.repartoModo === "auto" ? (
        <>
          <Si {...p} clave="soloConectadas" titulo="Solo a asesoras conectadas" ayuda="Si nadie está conectada, el lead queda en «Sin asignar» y se reparte cuando entra una." />
          <Si {...p} clave="recurrenteMismaAsesora" titulo="Cliente recurrente vuelve con su asesora" ayuda="Si ya compró, va a quien le vendió la última vez, si está disponible." />
        </>
      ) : null}
      <div className="sub">
        <Si {...p} clave="reasignarActivo" titulo="Lead sin gestionar se pasa a otra asesora" ayuda="Aplica en los 3 modos. «Gestionar» es registrar un contacto, editar el pedido, registrar un pago o confirmar." />
        {c.reasignarActivo ? (
          <>
            <Opcion titulo="Tiempo máximo sin gestionar" ayuda="Desde que se le asigna o lo toma.">
              <span><NumeroAjuste nombre="Tiempo máximo sin gestionar" valor={c.reasignarMin} min={1} max={1440} onGuardar={(reasignarMin) => poner({ reasignarMin })} /> min</span>
            </Opcion>
            <Opcion titulo="Al vencer, el lead" ayuda="En el historial queda quién lo tenía y por qué se movió.">
              <select className="sel" aria-label="Al vencer, el lead" value={c.reasignarDestino} disabled={ocupado} onChange={(e) => void poner({ reasignarDestino: e.target.value as ConfigCod["reasignarDestino"] })}>
                <option value="siguiente">Pasa a la asesora conectada con menos leads</option><option value="sin_asignar">Vuelve a «Sin asignar» para el supervisor</option>
              </select>
            </Opcion>
            <Opcion titulo="Máximo de reasignaciones por lead" ayuda="Después queda en «Sin asignar» y se avisa al supervisor.">
              <NumeroAjuste nombre="Máximo de reasignaciones por lead" valor={c.reasignarMax} min={0} max={20} onGuardar={(reasignarMax) => poner({ reasignarMax })} />
            </Opcion>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function EquipoReparto({ contexto, guardar, ocupado }: { contexto: ContextoCod; guardar: GuardarCod; ocupado: boolean }) {
  const { data, isError } = useQuery({ queryKey: ["cod-asesoras", contexto.usuarioId], queryFn: ({ signal }) => getAsesorasCod(signal), refetchInterval: cadaCuanto(60_000), retry: false });
  return (
    <div className="card tbl-card">
      <div className="caja-t"><b>Asesoras de Gestión COD</b> <span className="mut xs">· vale para todas las tiendas</span></div>
      {!data ? <div className="empty">{isError ? "No se pudo cargar el equipo." : "Cargando…"}</div>
        : !data.length ? <div className="empty">Todavía no hay asesoras con acceso a Atención al cliente.</div> : (
          <table>
            <thead><tr><th>Asesora</th><th>Estado ahora</th><th>Recibe leads</th><th>Tope de leads abiertos</th><th>Tiendas</th><th>Abiertos</th></tr></thead>
            <tbody>
              {data.map((a) => {
                const editar = (cambio: Parameters<typeof editarAsesoraCod>[1]) => guardar(() => editarAsesoraCod(a.id, cambio));
                return (
                  <tr key={a.id}>
                    <td><span className="quien"><span className="av sm">{iniciales(a.nombre)}</span>{a.nombre}{a.supervisora ? <span className="tag t-p">Supervisora</span> : null}</span></td>
                    <td className="fijo"><span className="quien"><span className={`conn ${a.conectada && !a.ausente ? "si" : ""}`} />{a.ausente ? "En pausa" : a.conectada ? "Conectada" : "Desconectada"}</span></td>
                    <td><Interruptor nombre={`${a.nombre} recibe leads`} valor={a.recibeLeads} disabled={ocupado} onCambiar={(recibeLeads) => void editar({ recibeLeads })} /></td>
                    <td><NumeroAjuste nombre={`Tope de ${a.nombre}`} valor={a.topeAbiertos} min={1} max={500} onGuardar={(topeAbiertos) => editar({ topeAbiertos })} /></td>
                    <td><TiendasDe asesora={a} tiendas={contexto.tiendas} ocupado={ocupado} onCambiar={(tiendas) => void editar({ tiendas })} /></td>
                    <td>{a.abiertos}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
    </div>
  );
}

function TiendasDe({ asesora: a, tiendas, ocupado, onCambiar }: { asesora: AsesoraCod; tiendas: TiendaCod[]; ocupado: boolean; onCambiar: (tiendas: string[] | null) => void }) {
  const suyas = tiendas.filter((t) => a.tiendas?.includes(t.id));
  const todas = !a.tiendas?.length;
  const cambiar = (id: string, si: boolean) => {
    const elegidas = tiendas.filter((t) => (t.id === id ? si : todas || a.tiendas?.includes(t.id))).map((t) => t.id);
    if (elegidas.length) onCambiar(elegidas.length === tiendas.length ? null : elegidas);
  };
  return (
    <details className="elige">
      <summary>{todas ? "Todas" : suyas.map((t) => t.nombre).join(", ") || "Ninguna activa"}</summary>
      {tiendas.map((t) => {
        const si = todas || !!a.tiendas?.includes(t.id);
        return (
          <label key={t.id}><input type="checkbox" checked={si} disabled={ocupado || (si && (todas ? tiendas.length : suyas.length) === 1)} onChange={(e) => cambiar(t.id, e.target.checked)} /> {t.nombre}</label>
        );
      })}
    </details>
  );
}

export function ReglasConfirmar(p: PropsReglas) {
  const { config: c, poner, ocupado } = p;
  return (
    <div className="card caja">
      <h2>Qué debe estar completo para «Confirmar venta»</h2>
      <p className="mut xs">El botón muestra exactamente lo que falta. El supervisor puede confirmar sin el adelanto, con motivo, y queda en el historial.</p>
      <Opcion titulo="DNI del cliente (8 dígitos)" ayuda="El despacho lo exige."><span className="mut xs">🔒 Siempre</span></Opcion>
      <Opcion titulo="Distrito y dirección" ayuda="El despacho los exige. En recojo en agencia, la agencia."><span className="mut xs">🔒 Siempre</span></Opcion>
      <Si {...p} clave="reqReferencia" titulo="Referencia" ayuda="Útil para entregas a domicilio." />
      <Opcion titulo="Adelanto mínimo" ayuda="Si el pedido cuesta menos, se pide el total.">
        {c.reqAdelanto ? <span>S/ <NumeroAjuste nombre="Monto del adelanto" valor={c.adelantoMonto} min={0} max={9999} decimales={2} onGuardar={(adelantoMonto) => poner({ adelantoMonto })} /></span> : null}
        <Interruptor nombre="Adelanto mínimo" valor={c.reqAdelanto} disabled={ocupado} onCambiar={(reqAdelanto) => void poner({ reqAdelanto })} />
      </Opcion>
      <Si {...p} clave="reqComprobante" titulo="Comprobante obligatorio en los pagos" ayuda="Yape, Plin o transferencia." />
      <Si {...p} clave="permitirPagoPorValidar" titulo="Permitir confirmar con el pago «por validar»" ayuda="La asesora confirma con el comprobante y Finanzas valida después. Si se apaga, espera la validación." />
      <Si {...p} clave="reqAgencia" titulo="Agencia de destino elegida (recojo en agencia)" />
      <Si {...p} clave="reqRegistroCourier" titulo="Pedido registrado en Shalom u Olva" ayuda="La asesora anota el código de registro antes de confirmar." />
    </div>
  );
}

export function ReglasIntentos(p: PropsReglas & { contexto: ContextoCod }) {
  const { config: c, poner, ocupado, contexto } = p;
  return (
    <div className="card caja">
      <h2>Intentos y alertas</h2>
      <Opcion titulo="Intentos máximos" ayuda="Solo suman los estados marcados «cuenta como intento».">
        <NumeroAjuste nombre="Intentos máximos" valor={c.maxIntentos} min={1} max={20} onGuardar={(maxIntentos) => poner({ maxIntentos })} />
      </Opcion>
      <Opcion titulo="Al agotar los intentos pasa a" ayuda="Se cierra solo como perdido.">
        <select className="sel" aria-label="Al agotar los intentos pasa a" value={c.estadoAlAgotar ?? ""} disabled={ocupado} onChange={(e) => void poner({ estadoAlAgotar: e.target.value })}>
          {c.estadoAlAgotar ? null : <option value="" disabled>Elige un estado</option>}
          {contexto.estados.filter((e) => e.tipo === "perdido").map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </Opcion>
      <Opcion titulo="Marcar como vencido después de" ayuda="Se pinta en rojo y suma en «Vencidos».">
        <span><NumeroAjuste nombre="Marcar como vencido después de" valor={c.alertaVencidoH} min={1} max={720} onGuardar={(alertaVencidoH) => poner({ alertaVencidoH })} /> h</span>
      </Opcion>
      <h3 className="tipo-h">Seguimientos agendados</h3>
      <Si {...p} clave="segAvisoAsesora" titulo="Aviso a la asesora a la hora acordada" ayuda="Sonido y aviso en la Bandeja." />
      <Opcion titulo="Avisar al supervisor si un seguimiento lleva vencido" ayuda="Aparece en la tarjeta de la asesora.">
        <span><NumeroAjuste nombre="Avisar al supervisor si un seguimiento lleva vencido" valor={c.segAvisoSupervisorMin} min={1} max={1440} onGuardar={(segAvisoSupervisorMin) => poner({ segAvisoSupervisorMin })} /> min</span>
      </Opcion>
      <h3 className="tipo-h">Leads esperando pago</h3>
      <Opcion titulo="Avisar si no paga en" ayuda="Aparece en la Bandeja para escribirle otra vez o cerrar el lead.">
        <span><NumeroAjuste nombre="Avisar si no paga en" valor={c.segPagoVenceH} min={1} max={720} onGuardar={(segPagoVenceH) => poner({ segPagoVenceH })} /> h</span>
      </Opcion>
      <Si {...p} clave="segPagoAnularAuto" titulo="Cerrar solo el lead que no pagó" ayuda="Al pasar ese tiempo se cierra como perdido. Apagado, solo avisa." />
      <h3 className="tipo-h">Llamadas de Operaciones</h3>
      <Si {...p} clave="llamadasOpsActivo" titulo="Operaciones puede pedir llamadas" ayuda="Para ventas ya confirmadas que hay que llamar antes de salir a ruta. Apagado, la pestaña y el botón de Operaciones no aparecen." />
    </div>
  );
}
