"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useGuardarCod } from "@/hooks/useCodConfig";
import { type CambiosConfigCod, type ConfigCod, type ContextoCod, getConfigCod, guardarConfigCod } from "@/services/codService";
import { CodConfigEstados } from "./CodConfigEstados";
import { CodConfigPromos } from "./CodConfigPromos";
import { EquipoReparto, ReglasConfirmar, ReglasIntentos, ReglasReparto } from "./CodConfigReglas";

export type SeccionConfig = "estados" | "reparto" | "confirmar" | "intentos" | "promos" | "credito";
const SECCIONES: { id: SeccionConfig; nombre: string }[] = [
  { id: "estados", nombre: "Estados del lead" }, { id: "reparto", nombre: "Reparto de leads" }, { id: "confirmar", nombre: "Reglas para confirmar" },
  { id: "intentos", nombre: "Intentos y alertas" }, { id: "promos", nombre: "Promos del día (upsell)" }, { id: "credito", nombre: "Crédito de la venta" },
];
/** Lo que una tienda puede tener distinto del negocio. */
const POR_TIENDA: Partial<Record<SeccionConfig, (keyof ConfigCod)[]>> = {
  reparto: ["repartoModo", "soloConectadas", "recurrenteMismaAsesora", "reasignarActivo", "reasignarMin", "reasignarDestino", "reasignarMax"],
  confirmar: ["reqReferencia", "reqAdelanto", "adelantoMonto", "reqComprobante", "permitirPagoPorValidar", "reqAgencia", "reqRegistroCourier"],
};

/** Configuración de Gestión COD: solo supervisora y administración. Cada cambio se guarda solo. */
export function CodConfiguracion({ contexto, seccion, onSeccion }: { contexto: ContextoCod; seccion: SeccionConfig; onSeccion: (seccion: SeccionConfig) => void }) {
  const { guardar, ocupado } = useGuardarCod();
  const comun = { contexto, guardar, ocupado };
  return (
    <div className="cfg">
      <nav className="cnav card" aria-label="Secciones de configuración">
        {SECCIONES.map((s) => <button type="button" key={s.id} className={s.id === seccion ? "on" : ""} aria-current={s.id === seccion ? "true" : undefined} onClick={() => onSeccion(s.id)}>{s.nombre}</button>)}
      </nav>
      <div className="col">
        {seccion === "estados" ? <CodConfigEstados {...comun} /> : seccion === "promos" ? <CodConfigPromos {...comun} /> : seccion === "credito" ? <Credito /> : <Reglas key={seccion} {...comun} seccion={seccion} />}
        {seccion === "reparto" ? <EquipoReparto {...comun} /> : null}
      </div>
    </div>
  );
}

function Reglas({ contexto, seccion, guardar, ocupado }: { contexto: ContextoCod; seccion: "reparto" | "confirmar" | "intentos" } & ReturnType<typeof useGuardarCod>) {
  const claves = POR_TIENDA[seccion];
  const [tienda, setTienda] = useState("");
  const { data, isError, refetch } = useQuery({ queryKey: ["cod-config", tienda], queryFn: ({ signal }) => getConfigCod(tienda, signal), retry: false });
  const poner = (cambios: CambiosConfigCod) => guardar(() => guardarConfigCod(tienda, cambios));
  const propias = claves?.filter((clave) => tienda && data?.propias.includes(clave)) ?? [];
  return (
    <>
      {claves && contexto.tiendas.length > 1 ? (
        <div className="bar">
          <label htmlFor="cod-aplica">Aplica a</label>
          <select id="cod-aplica" className="sel" value={tienda} onChange={(e) => setTienda(e.target.value)}>
            <option value="">Todo el negocio</option>{contexto.tiendas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
          {tienda && data ? (propias.length
            ? <><span className="tag t-p">Esta tienda tiene reglas propias</span><button type="button" className="btn sm" disabled={ocupado} onClick={() => void poner(Object.fromEntries(propias.map((clave) => [clave, null])))}>Volver a la regla del negocio</button></>
            : <span className="mut xs">Usa las reglas del negocio. Lo que cambies aquí vale solo para esta tienda.</span>) : null}
        </div>
      ) : null}
      {!data ? <div className="card empty">{isError ? <><p>No se pudo cargar la configuración.</p><button type="button" className="btn" onClick={() => void refetch()}>Reintentar</button></> : "Cargando…"}</div>
        : seccion === "reparto" ? <ReglasReparto config={data.efectiva} poner={poner} ocupado={ocupado} />
        : seccion === "confirmar" ? <ReglasConfirmar config={data.efectiva} poner={poner} ocupado={ocupado} />
        : <ReglasIntentos config={data.efectiva} poner={poner} ocupado={ocupado} contexto={contexto} />}
    </>
  );
}

const CREDITO = [
  ["Pedido de Shopify u otra integración al llegar", "Sin vendedor: no es venta todavía"],
  ["La asesora confirma", "La asesora"],
  ["El supervisor confirma un lead de una asesora", "El supervisor. En el historial quedan los dos"],
  ["Lead anulado o nunca confirmado", "Nadie. Suma en «gestionados»"],
  ["Productos agregados al pedido", "Upsell de quien confirmó la venta"],
];
function Credito() {
  return (
    <div className="card caja">
      <h2>¿A quién se le cuenta la venta?</h2>
      <div className="note g"><span>Regla fija: <b>la venta es de quien la confirma.</b> Si el lead estaba asignado a otra persona, en el historial quedan las dos, pero la venta, el upsell y la comisión van para quien tocó «Confirmar venta».</span></div>
      <table><thead><tr><th>Caso</th><th>Cuenta para</th></tr></thead><tbody>{CREDITO.map(([caso, quien]) => <tr key={caso}><td>{caso}</td><td className="b">{quien}</td></tr>)}</tbody></table>
    </div>
  );
}
