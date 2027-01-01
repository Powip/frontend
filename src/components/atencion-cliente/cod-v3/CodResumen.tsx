"use client";

import type { ReactNode } from "react";
import type { ResumenCod } from "@/services/codService";
import { iniciales, primerNombre, relativoSeguimiento, SEGUIMIENTOS, soles } from "./codFormat";

function Kpi({ titulo, valor, children }: { titulo: string; valor: ReactNode; children: ReactNode }) {
  return <div className="card kpi"><div className="l">{titulo}</div><div className="v">{valor}</div><div className="s">{children}</div></div>;
}

export function KpisCod({ kpis: k, gestor }: { kpis?: ResumenCod["kpis"]; gestor: boolean }) {
  if (!k) return <div className="kpis" aria-busy="true">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="card kpi cargando" />)}</div>;
  return (
    <div className="kpis">
      <Kpi titulo="Por gestionar" valor={k.porGestionar}>
        {gestor ? "Del equipo" : "Tus leads abiertos"}{k.sinAsignar ? <> · <b className="malo">{k.sinAsignar} sin asignar</b></> : null}
      </Kpi>
      <Kpi titulo="Agenda de hoy" valor={<>{k.agendaHoy}{k.agendaVencidos ? <span className="aparte"> · {k.agendaVencidos} vencidos</span> : null}</>}>
        {`${k.esperandoAdelanto} esperando adelanto · ${k.vencidos} leads de +${k.alertaVencidoH} h`}
      </Kpi>
      <Kpi titulo={gestor ? "Confirmados hoy" : "Mis ventas hoy"} valor={<span className="bueno">{k.confirmadosHoy}</span>}>{`${soles(k.facturacionHoy)} facturado`}</Kpi>
      <Kpi titulo="Efectividad hoy" valor={`${k.efectividadHoy}%`}>{`${k.confirmadosHoy} de ${k.gestionadosHoy} gestionados`}</Kpi>
      <Kpi titulo="Upsell hoy" valor={soles(k.upsellHoy)}>Productos agregados al confirmar</Kpi>
    </div>
  );
}

export function EquipoCod({ resumen, activa, onLibres, onAsesora, onTodas }: {
  resumen: ResumenCod; activa: string | null; onLibres: () => void; onAsesora: (id: string) => void; onTodas: () => void;
}) {
  const { equipo, kpis } = resumen;
  if (!equipo) return null;
  return (
    <section aria-label="Bandeja de cada asesora">
      <div className="equipo-h">
        <span>Bandeja de cada asesora · toca una para verla</span>
        {activa && activa !== "libres" ? <button type="button" className="btn xs" onClick={onTodas}>Ver todo el equipo</button> : null}
      </div>
      <div className="equipo">
        <button type="button" className={`card carta ${activa === "libres" ? "on" : ""}`} aria-pressed={activa === "libres"} onClick={onLibres}>
          <span className="quien"><span className="av sm rojo">!</span><b>Sin asignar</b></span>
          <span className="datos">
            <span><b>{kpis.sinAsignar}</b> abiertos</span>
            {kpis.sinAsignarVencidos ? <span className="malo"><b className="n">{kpis.sinAsignarVencidos}</b> vencidos</span> : null}
          </span>
        </button>
        {equipo.map((a) => (
          <button type="button" key={a.id} className={`card carta ${activa === a.id ? "on" : ""}`} aria-pressed={activa === a.id} onClick={() => onAsesora(a.id)}>
            <span className="quien">
              <span className="av sm">{iniciales(a.nombre)}</span><b>{a.nombre}</b>
              <span className={`conn ${a.conectada ? "si" : ""}`} title={a.conectada ? "Conectada" : "Desconectada"} />
            </span>
            <span className="datos">
              <span><b>{a.abiertos}</b> abiertos</span>
              {a.vencidos ? <span className="malo"><b className="n">{a.vencidos}</b> vencidos</span> : null}
              {a.seguimientosVencidos ? <span className="aviso" title="Seguimientos vencidos">⏰ {a.seguimientosVencidos} seg.</span> : null}
              <span className="bueno"><b className="n">{a.confirmadosHoy}</b> hoy · {a.efectividadHoy}%</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function RepartoCod({ reparto: r, onCambiar }: { reparto: ResumenCod["reparto"]; onCambiar?: () => void }) {
  const conectadas = r.conectadas.map(primerNombre).join(", ") || "ninguna conectada";
  const regla = r.reasignar
    ? <>Lead asignado que no se gestiona en <b>{r.reasignarMin} min</b> {r.reasignarDestino === "siguiente" ? "pasa a otra asesora conectada" : "vuelve a «Sin asignar»"}.</>
    : "Reasignación automática apagada.";
  return (
    <div className="note p">
      <span aria-hidden="true">⇄</span>
      <div className="crece">
        {r.modo === "auto" ? <><b>Reparto automático activo.</b> Cada lead nuevo va a la asesora conectada con menos leads abiertos ({conectadas}). </> : null}
        {r.modo === "bandeja" ? <><b>Bandeja común.</b> Los leads nuevos quedan en «Disponibles»; la asesora que toca «Tomar» se lo queda. </> : null}
        {r.modo === "manual" ? <><b>Reparto manual.</b> El supervisor asigna los leads desde «Sin asignar». </> : null}
        {regla}
      </div>
      {onCambiar ? <button type="button" className="btn sm o" onClick={onCambiar}>Cambiar</button> : null}
    </div>
  );
}

export function AlertaCod({ alertas, gestor, ahora, onAbrir, onAgenda }: {
  alertas: ResumenCod["alertas"]; gestor: boolean; ahora: Date; onAbrir: (id: string) => void; onAgenda: () => void;
}) {
  if (!alertas.total) return null;
  return (
    <div className="note n" role="status">
      <span aria-hidden="true">🔔</span>
      <div className="crece">
        <b>{alertas.total} seguimiento{alertas.total > 1 ? "s" : ""} para ahora{gestor ? " en el equipo" : ""}:</b>{" "}
        {alertas.items.map((s, i) => (
          <span key={s.id}>
            {i ? " · " : ""}
            <button type="button" className="enlace" onClick={() => onAbrir(s.id)}>
              {primerNombre(s.cliente)} ({SEGUIMIENTOS[s.tipo].nombre.toLowerCase()}, {relativoSeguimiento(s.venceAt, ahora).texto.toLowerCase()}{gestor && s.asesora ? ` · ${primerNombre(s.asesora)}` : ""})
            </button>
          </span>
        ))}
      </div>
      <button type="button" className="btn sm" onClick={onAgenda}>Ver agenda</button>
    </div>
  );
}

/** Lo que se está quedando: leads sin asesora y pagos que no llegan. */
export function AvisosCod({ avisos: a, onLibres, onPagos }: { avisos: ResumenCod["avisos"]; onLibres: () => void; onPagos: () => void }) {
  const varios = (n: number, uno: string, muchos: string) => (n === 1 ? `1 lead ${uno}` : `${n} leads ${muchos}`);
  return (
    <>
      {a.sinAsignar ? (
        <div className="note w" role="status">
          <span className="crece">{varios(a.sinAsignar, "lleva", "llevan")} más de 15 min sin asesora.</span>
          <button type="button" className="btn sm" onClick={onLibres}>Ver sin asignar</button>
        </div>
      ) : null}
      {a.pagosVencidos ? (
        <div className="note w" role="status">
          <span className="crece">{varios(a.pagosVencidos, "espera", "esperan")} el pago hace más de {a.pagoVenceH} h. Escríbeles otra vez o cierra el lead.</span>
          <button type="button" className="btn sm" onClick={onPagos}>Ver esperando pago</button>
        </div>
      ) : null}
    </>
  );
}
