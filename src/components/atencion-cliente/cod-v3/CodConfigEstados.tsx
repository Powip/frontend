"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useResumenCod } from "@/hooks/useCod";
import type { GuardarCod } from "@/hooks/useCodConfig";
import { type ContextoCod, crearEstadoCod, editarEstadoCod, type EstadoCod, quitarEstadoCod, type TipoEstadoCod } from "@/services/codService";
import { CampoAjuste, Interruptor } from "./CodAjustes";

const TIPOS: { id: TipoEstadoCod; nombre: string; ayuda: string }[] = [
  { id: "entrada", nombre: "Entrada", ayuda: "así llega todo lead" },
  { id: "gestion", nombre: "En gestión", ayuda: "la asesora lo está trabajando" },
  { id: "ganado", nombre: "Ganado", ayuda: "pasó a ser venta" },
  { id: "perdido", nombre: "Perdido", ayuda: "se cerró sin venta" },
];
const nombreValido = (texto: string) => (texto ? null : "Escribe un nombre");

export function CodConfigEstados({ contexto, guardar, ocupado }: { contexto: ContextoCod; guardar: GuardarCod; ocupado: boolean }) {
  const [nuevo, setNuevo] = useState(false);
  const [quitar, setQuitar] = useState<EstadoCod | null>(null);
  const { data: resumen } = useResumenCod({ vista: "equipo" });
  const { estados } = contexto;
  return (
    <div className="card caja">
      <div className="caja-h">
        <div>
          <h2>Estados del lead</h2>
          <p className="mut xs">Cada negocio nombra y crea sus estados. Todos pertenecen a uno de 4 tipos fijos: así los reportes se pueden comparar.</p>
        </div>
        <button type="button" className="btn p sm" onClick={() => setNuevo(true)}>＋ Nuevo estado</button>
      </div>
      {TIPOS.map((t) => (
        <section key={t.id} aria-label={t.nombre}>
          <h3 className="tipo-h">{t.nombre} <span>· {t.ayuda}</span></h3>
          <div className="est cab" aria-hidden="true"><span /><span>Nombre</span><span>Cuenta como intento</span><span>Pide fecha</span><span>Leads ahora</span><span /></div>
          {estados.filter((e) => e.tipo === t.id).map((e) => {
            const editar = (cambio: Parameters<typeof editarEstadoCod>[1]) => guardar(() => editarEstadoCod(e.id, cambio));
            const abierto = t.id === "entrada" || t.id === "gestion";
            return (
              <div className="est" key={e.id}>
                <CampoAjuste type="color" nombre={`Color de ${e.nombre}`} valor={e.color.toLowerCase()} onGuardar={(color) => editar({ color })} />
                <CampoAjuste nombre={`Nombre de ${e.nombre}`} maxLength={60} valor={e.nombre} error={nombreValido} onGuardar={(nombre) => editar({ nombre })} />
                {t.id === "gestion" ? <Interruptor nombre={`${e.nombre} cuenta como intento`} valor={e.cuentaIntento} disabled={ocupado} onCambiar={(cuentaIntento) => void editar({ cuentaIntento })} /> : <span className="mut">—</span>}
                {t.id === "gestion" ? <Interruptor nombre={`${e.nombre} pide fecha`} valor={e.pideFecha} disabled={ocupado} onCambiar={(pideFecha) => void editar({ pideFecha })} /> : <span className="mut">—</span>}
                <span className="xs">{abierto && resumen ? resumen.chips.estados[e.id] ?? 0 : "—"}</span>
                {e.esSistema || !["gestion", "perdido"].includes(t.id)
                  ? <span className="mut xs" title="Powip lo necesita: puedes cambiarle el nombre y el color">🔒 Fijo</span>
                  : <button type="button" className="btn xs bad" aria-label={`Quitar ${e.nombre}`} disabled={ocupado} onClick={() => setQuitar(e)}>Quitar</button>}
              </div>
            );
          })}
        </section>
      ))}
      <div className="note p">Un lead de Shopify siempre entra como «{estados.find((e) => e.tipo === "entrada")?.nombre}». Al quitar un estado con leads, esos leads pasan al estado que elijas.</div>
      {nuevo ? <NuevoEstado ocupado={ocupado} onCerrar={() => setNuevo(false)}
        onCrear={async (estado) => { if (await guardar(() => crearEstadoCod(estado), `Estado «${estado.nombre}» creado`)) setNuevo(false); }} /> : null}
      {quitar ? <QuitarEstado estado={quitar} estados={estados} ocupado={ocupado} onCerrar={() => setQuitar(null)}
        onQuitar={async (destino) => {
          let movidos = 0;
          const bien = await guardar(async () => { movidos = (await quitarEstadoCod(quitar.id, destino.id)).movidos; },
            () => `Estado quitado${movidos ? ` · ${movidos === 1 ? "1 lead pasó" : `${movidos} leads pasaron`} a «${destino.nombre}»` : ""}`);
          if (bien) setQuitar(null);
        }} /> : null}
    </div>
  );
}

function NuevoEstado({ ocupado, onCerrar, onCrear }: { ocupado: boolean; onCerrar: () => void; onCrear: (estado: Parameters<typeof crearEstadoCod>[0]) => void }) {
  const [estado, setEstado] = useState({ nombre: "", tipo: "gestion" as "gestion" | "perdido", color: "#0ea5e9", cuentaIntento: false, pideFecha: false });
  const poner = (cambio: Partial<typeof estado>) => setEstado((e) => ({ ...e, ...cambio }));
  const gestion = estado.tipo === "gestion";
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-md">
        <DialogHeader><DialogTitle>Nuevo estado</DialogTitle><DialogDescription>Aparece como botón en la ficha y como filtro en la Bandeja.</DialogDescription></DialogHeader>
        <div className="f"><label htmlFor="cod-e-nombre">Nombre</label><input id="cod-e-nombre" maxLength={60} value={estado.nombre} onChange={(e) => poner({ nombre: e.target.value })} /></div>
        <div className="f"><label htmlFor="cod-e-tipo">Tipo</label>
          <select id="cod-e-tipo" value={estado.tipo} onChange={(e) => poner({ tipo: e.target.value as "gestion" | "perdido" })}>
            <option value="gestion">En gestión: el lead sigue abierto</option><option value="perdido">Perdido: cierra el lead sin venta</option>
          </select></div>
        <div className="fila"><label htmlFor="cod-e-color">Color</label><input id="cod-e-color" type="color" value={estado.color} onChange={(e) => poner({ color: e.target.value })} /></div>
        {gestion ? (
          <div className="fila">
            <Interruptor nombre="Cuenta como intento" valor={estado.cuentaIntento} onCambiar={(cuentaIntento) => poner({ cuentaIntento })} /><span>Cuenta como intento</span>
            <Interruptor nombre="Pide fecha" valor={estado.pideFecha} onCambiar={(pideFecha) => poner({ pideFecha })} /><span>Pide fecha</span>
          </div>
        ) : null}
        <DialogFooter>
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn p" disabled={ocupado || !estado.nombre.trim()}
            onClick={() => onCrear({ ...estado, nombre: estado.nombre.trim(), cuentaIntento: gestion && estado.cuentaIntento, pideFecha: gestion && estado.pideFecha })}>Crear estado</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function QuitarEstado({ estado, estados, ocupado, onCerrar, onQuitar }: {
  estado: EstadoCod; estados: EstadoCod[]; ocupado: boolean; onCerrar: () => void; onQuitar: (destino: EstadoCod) => void;
}) {
  // Un lead cerrado no se reabre ni uno abierto se cierra por quitar un estado.
  const destinos = estados.filter((e) => e.id !== estado.id && (estado.tipo === "perdido" ? e.tipo === "perdido" : e.tipo === "gestion" || e.tipo === "entrada"));
  const [id, setId] = useState(destinos[0]?.id ?? "");
  const destino = destinos.find((e) => e.id === id);
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-md">
        <DialogHeader><DialogTitle>{`¿Quitar «${estado.nombre}»?`}</DialogTitle><DialogDescription>El historial de cada lead no cambia.</DialogDescription></DialogHeader>
        <div className="f"><label htmlFor="cod-e-destino">Sus leads pasan a</label>
          <select id="cod-e-destino" value={id} onChange={(e) => setId(e.target.value)}>{destinos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></div>
        <DialogFooter>
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn bad" disabled={ocupado || !destino} onClick={() => { if (destino) onQuitar(destino); }}>Quitar estado</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
