"use client";

import { lazy, Suspense, useState } from "react";
import { toast } from "./toastCod";
import { useAhora, useLlamadasOps, useRefrescarCod } from "@/hooks/useCod";
import { apiErrorMessage } from "@/lib/orderStock";
import { type ContextoCod, type EstadoLlamadaOps, type LlamadaOps, resolverLlamadaOps } from "@/services/codService";
import { antiguedad, fechaHora, fechaLimaISO, valorFechaLima } from "./codFormat";

const CustomerServiceModal = lazy(() => import("@/components/modals/CustomerServiceModal"));

const ESTADOS: Record<EstadoLlamadaOps, { nombre: string; tono: string }> = {
  por_coordinar: { nombre: "Por coordinar", tono: "t-blue" }, no_contesta: { nombre: "No contesta", tono: "t-warn" },
  reprogramado: { nombre: "Reprogramado", tono: "t-warn" }, listo_ruta: { nombre: "Listo para ruta", tono: "t-ok" },
};
const ORDEN: EstadoLlamadaOps[] = ["por_coordinar", "no_contesta", "reprogramado", "listo_ruta"];
const INTENTOS = 3;
type Resolver = (llamada: LlamadaOps, resultado: Exclude<EstadoLlamadaOps, "por_coordinar">, rellamadaAt?: string) => Promise<void>;

/** Ventas ya confirmadas que Operaciones pide llamar antes de salir a ruta. No son leads ni suman ventas. */
export function CodLlamadas({ contexto, tienda }: { contexto: ContextoCod; tienda: string }) {
  const [estado, setEstado] = useState<EstadoLlamadaOps>("por_coordinar");
  const [abierta, setAbierta] = useState<LlamadaOps | null>(null);
  const [verModal, setVerModal] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const ahora = useAhora();
  const refrescar = useRefrescarCod();
  const { data, isError, isPlaceholderData, refetch } = useLlamadasOps({ estado, ...(tienda ? { tienda } : {}) });
  const ver = (llamada: LlamadaOps) => { setAbierta(llamada); setVerModal(true); };

  const resolver: Resolver = async (llamada, resultado, rellamadaAt) => {
    setOcupado(true);
    try {
      const nueva = await resolverLlamadaOps(llamada.id, resultado, rellamadaAt);
      setAbierta((a) => (a?.id === nueva.id ? nueva : a));
      if (resultado === "listo_ruta") toast.success(`${llamada.numero} vuelve a Operaciones para salir a ruta`);
      else if (resultado === "no_contesta") toast.info(`${llamada.numero}: No contesta`, { description: `Intento ${nueva.intentos} registrado` });
      else if (rellamadaAt) toast.success(`Rellamada agendada: ${fechaHora(rellamadaAt)}`);
    } catch (e) { toast.error(apiErrorMessage(e, "No se pudo guardar el resultado de la llamada")); } finally { setOcupado(false); void refrescar(); }
  };

  return (
    <>
      <div className="note p"><span aria-hidden="true">☎</span><div><b>Llamadas pedidas por Operaciones.</b> No son leads: son ventas ya confirmadas que hay que llamar antes de salir a ruta (dirección no ubicada, horario, cambio de agencia). No suman ni restan ventas.</div></div>
      <div className="bar">
        <div className="chips">
          {ORDEN.map((e) => (
            <button type="button" key={e} className={`chip ${e === estado ? "on" : ""}`} aria-pressed={e === estado} onClick={() => setEstado(e)}>{ESTADOS[e].nombre} <span className="n">{data?.conteos[e] ?? "…"}</span></button>
          ))}
        </div>
        {estado === "listo_ruta" ? <span className="mut xs">De los últimos 7 días</span> : null}
      </div>
      <div className={`card tbl-card ${isPlaceholderData ? "viejo" : ""}`}>
        {!data ? (isError
          ? <div className="empty" role="alert"><p>No se pudieron cargar las llamadas.</p><button type="button" className="btn" onClick={() => void refetch()}>Reintentar</button></div>
          : <div className="empty">Cargando…</div>)
          : !data.items.length ? <div className="empty">{`Nada en «${ESTADOS[estado].nombre}».`}</div> : (
            <table>
              <thead><tr><th>Venta</th><th>Cliente</th><th>Motivo de Operaciones</th><th>Marcó</th><th>Estado</th><th className="der">Acción</th></tr></thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id} className="row" onClick={() => ver(l)}>
                    <td className="fijo"><div className="b">{l.numero}</div><div className="mut xs">Venta confirmada</div></td>
                    <td>{l.cliente ?? "Sin nombre"}<div className="mut xs">{l.telefono ?? "sin teléfono"}</div></td>
                    <td>{l.motivo}</td>
                    <td className="xs fijo">{`Operaciones · ${l.pidio ?? "sin nombre"}`}<div className="mut">{antiguedad(l.pedidoAt, ahora)}</div></td>
                    <td><EstadoLlamada llamada={l} ahora={ahora} /></td>
                    {/* biome-ignore lint/a11y/useKeyWithClickEvents: solo evita que los botones abran también la fila */}
                    <td className="der" onClick={(e) => e.stopPropagation()}>
                      {l.estado === "listo_ruta" ? <span className="mut xs">Devuelto a Operaciones </span> : (
                        <>
                          <button type="button" className="btn xs" disabled={ocupado} aria-label={`No contesta: ${l.numero}`} onClick={() => void resolver(l, "no_contesta")}>No contesta</button>{" "}
                          <button type="button" className="btn xs ok" disabled={ocupado} aria-label={`Listo para ruta: ${l.numero}`} onClick={() => void resolver(l, "listo_ruta")}>Listo para ruta</button>{" "}
                        </>
                      )}
                      <button type="button" className="btn sm o" aria-label={`Ver ${l.numero}`} onClick={() => ver(l)}><span aria-hidden="true">👁</span> Ver</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
      {abierta ? (
        <Suspense fallback={null}>
          <CustomerServiceModal open={verModal} orderId={abierta.pedidoId} onClose={() => setVerModal(false)} onOrderUpdated={() => void refrescar()} hideCallManagement
            renderGestion={({ anular }) => <PanelLlamada key={abierta.id} llamada={abierta} ocupado={ocupado} resolver={resolver} onAnular={contexto.rol === "gestor" ? anular : undefined} />} />
        </Suspense>
      ) : null}
    </>
  );
}

function EstadoLlamada({ llamada: l, ahora }: { llamada: LlamadaOps; ahora: Date }) {
  const { nombre, tono } = ESTADOS[l.estado];
  const paso = l.estado === "reprogramado" && l.rellamadaAt && new Date(l.rellamadaAt) <= ahora;
  return (
    <>
      <span className={`tag ${paso ? "t-bad" : tono}`}>{nombre}</span>
      {l.estado === "reprogramado" && l.rellamadaAt ? <div className="mut xs">{`${paso ? "Tocaba" : "Llamar"} ${fechaHora(l.rellamadaAt)}`}</div>
        : l.estado === "no_contesta" ? <div className="mut xs">{`${l.intentos} ${l.intentos === 1 ? "intento" : "intentos"}`}</div>
          : l.estado === "listo_ruta" && l.resolvio ? <div className="mut xs">{l.resolvio}</div> : null}
    </>
  );
}

/** «Gestión de llamada» dentro del detalle del pedido. Sin `onAnular`, la persona no puede anular. */
function PanelLlamada({ llamada: l, ocupado, resolver, onAnular }: { llamada: LlamadaOps; ocupado: boolean; resolver: Resolver; onAnular?: () => void }) {
  const [cuando, setCuando] = useState("");
  const agendar = () => {
    const at = fechaLimaISO(cuando);
    if (!at || new Date(at) <= new Date()) { toast.error("Elige una fecha y hora que todavía no pasó"); return; }
    void resolver(l, "reprogramado", at);
  };
  return (
    <div className="cod-v3">
    <section className="card caja" aria-label="Gestión de llamada">
      <div className="bar"><h2 className="crece">Gestión de llamada</h2><span className={`tag ${l.intentos >= INTENTOS ? "t-bad" : "t-gray"}`}>{`Intentos: ${l.intentos}${l.intentos <= INTENTOS ? `/${INTENTOS}` : ""}`}</span></div>
      <div className="note w"><span aria-hidden="true">☎</span><div>Pedido por Operaciones: <b>{l.motivo}</b></div></div>
      {l.estado === "listo_ruta" ? <div className="note g">✓ Cliente confirmó. Devuelto a Operaciones para salir a ruta.</div> : (
        <>
          <div className="gbtns">
            <button type="button" className="btn ok grande" disabled={ocupado} onClick={() => void resolver(l, "listo_ruta")}><span aria-hidden="true">☎</span> CONFIRMA ENTREGA</button>
            <button type="button" className="btn bad grande" disabled={ocupado} onClick={() => void resolver(l, "no_contesta")}><span aria-hidden="true">✆</span> {`NO CONTESTA${l.intentos < INTENTOS ? ` (${l.intentos + 1}/${INTENTOS})` : ""}`}</button>
          </div>
          <div className="agendar">
            <label htmlFor="llamada-cuando"><b>¿Programar rellamada?</b>{l.estado === "reprogramado" && l.rellamadaAt ? <span className="mut xs">{` · Programada: ${fechaHora(l.rellamadaAt)}`}</span> : null}</label>
            <div className="gbtns">
              <input id="llamada-cuando" type="datetime-local" className="sel" min={valorFechaLima(new Date())} value={cuando} onChange={(e) => setCuando(e.target.value)} />
              <button type="button" className="btn" disabled={ocupado} onClick={agendar}>Agendar</button>
            </div>
          </div>
          <button type="button" className="btn bad sm" disabled={!onAnular || ocupado} onClick={onAnular}>Anular pedido</button>
          {onAnular ? null : <p className="mut xs">Solo el supervisor o el administrador anulan una venta ya confirmada.</p>}
        </>
      )}
    </section>
    </div>
  );
}
