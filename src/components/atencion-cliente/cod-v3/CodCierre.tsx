"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "./toastCod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAdvertisingSummaryV11 } from "@/hooks/useAdvertisingV11";
import { useAhora, useCierreCod, useRefrescarCod } from "@/hooks/useCod";
import { apiErrorMessage } from "@/lib/orderStock";
import { type CierreCod, type ContextoCod, type GastoCod, guardarCierreCod, type PlataformaCod, type RegularizacionCod } from "@/services/codService";
import { AvisoRango, Espera, Fechas, Seg, Tarjeta } from "./CodPiezas";
import { descargarCierre } from "./codExcel";
import { fechaHora, soles } from "./codFormat";
import { diaCorto, errorDeRango, etiquetaPeriodo, hoyLima, mesAnterior, nombreMes, type PeriodoCod, pct, periodoDelMes, redondear, rentabilidad } from "./codPeriodos";

type Modo = "dia" | "rango" | "mes";
const MODOS: { id: Modo; nombre: string }[] = [{ id: "dia", nombre: "Día" }, { id: "rango", nombre: "Rango" }, { id: "mes", nombre: "Mes" }];
const PLATAFORMAS: { id: PlataformaCod; nombre: string; integra: boolean }[] = [
  { id: "meta", nombre: "Meta Ads", integra: true }, { id: "tiktok", nombre: "TikTok Ads", integra: true }, { id: "google", nombre: "Google Ads", integra: false },
];
interface Plataforma { id: PlataformaCod; nombre: string; integra: boolean; conectada: boolean; /** null = no se puede saber en soles. */ monto: number | null; otraMoneda: string[] }

/** «Cierre del día» del mockup (`renderCierre`). Costos, publicidad y margen, solo con acceso a Finanzas: lo decide el servidor (`verCostos`). */
export function CodCierre({ contexto, tienda }: { contexto: ContextoCod; tienda: string }) {
  const hoy = hoyLima(useAhora());
  const [modo, setModo] = useState<Modo>("dia");
  // null = hoy: si la pantalla queda abierta de un día para otro, avanza sola.
  const [dia, setDia] = useState<string | null>(null);
  const [rango, setRango] = useState<PeriodoCod>({ desde: hoy, hasta: hoy });
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [manual, setManual] = useState<Record<string, string>>({});
  const [regularizando, setRegularizando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const refrescar = useRefrescarCod();
  const { auth } = useAuth();

  const gestor = contexto.rol === "gestor";
  const periodo = modo === "dia" ? { desde: dia ?? hoy, hasta: dia ?? hoy } : modo === "mes" ? periodoDelMes(mes, hoy) : rango;
  const error = errorDeRango(periodo);
  const filtro = { ...periodo, ...(tienda ? { tienda } : {}) };
  const { data, isError, isPlaceholderData, refetch } = useCierreCod(filtro, !error);
  const nombreTienda = contexto.tiendas.find((t) => t.id === tienda)?.nombre;
  const verCostos = !!data?.verCostos;
  const ads = useAdvertisingSummaryV11(
    { actorId: auth?.user?.id, companyId: auth?.company?.id, token: auth?.accessToken, enabled: verCostos && !error },
    { from: periodo.desde, to: periodo.hasta, storeId: tienda || "all", seriesBy: "account" },
  );

  const clave = (id: PlataformaCod) => `${periodo.desde}|${periodo.hasta}|${tienda}|${id}`;
  const guardada = (id: PlataformaCod) => data?.guardado?.publicidad?.find((g) => g.plataforma === id);
  const textoManual = (id: PlataformaCod) => { const g = guardada(id); return manual[clave(id)] ?? (g?.manual ? String(g.monto) : ""); };
  const plataformas = PLATAFORMAS.map((p): Plataforma => {
    const cuentas = (ads.data?.byAccount ?? []).filter((c) => c.provider === p.id);
    if (!cuentas.length) return { ...p, conectada: false, monto: Math.max(0, Number(textoManual(p.id)) || 0), otraMoneda: [] };
    const otras = new Map<string, number>();
    for (const c of cuentas) if (c.currency !== "PEN" && Number(c.spend)) otras.set(c.currency, (otras.get(c.currency) ?? 0) + Number(c.spend));
    const enSoles = redondear(cuentas.filter((c) => c.currency === "PEN").reduce((s, c) => s + Number(c.spend ?? 0), 0));
    return { ...p, conectada: true, monto: otras.size ? null : enSoles, otraMoneda: [...otras].map(([m, n]) => `${m} ${n.toFixed(2)}`) };
  });
  const totalAds = ads.data && plataformas.every((p) => p.monto !== null) ? redondear(plataformas.reduce((s, p) => s + (p.monto ?? 0), 0)) : null;
  const margen = rentabilidad(data?.facturacion ?? 0, data?.costo ?? null, totalAds);
  // Sin leer la publicidad no se guarda: quedaría una foto con S/ 0 que nunca fue.
  const listo = !!data && !error && !isPlaceholderData && (!verCostos || !!ads.data) && !guardando;

  const guardar = async (regularizacion?: RegularizacionCod) => {
    setGuardando(true);
    try {
      const publicidad: GastoCod[] = verCostos ? plataformas.flatMap((p) => (p.monto === null || (!p.conectada && !p.monto) ? [] : [{ plataforma: p.id, monto: redondear(p.monto), manual: !p.conectada }])) : [];
      await guardarCierreCod({ ...filtro, publicidad, ...(regularizacion ? { regularizacion } : {}) });
      toast.success("Cierre guardado. Queda como foto del periodo; si un pedido cambia después, verás la diferencia aquí.");
      setRegularizando(false);
    } catch (e) { toast.error(apiErrorMessage(e, "No se pudo guardar el cierre")); } finally { setGuardando(false); void refrescar(); }
  };
  const irAHoy = () => { setModo("dia"); setDia(null); };
  const esHoy = modo === "dia" && periodo.desde === hoy;
  const vacio = !!data && !data.ingresados && !data.ventas;
  const cambiarModo = (m: Modo) => { if (m === "rango") setRango(periodo); setModo(m); };

  return (
    <>
      <div className="card controles">
        <Seg nombre="Tipo de cierre" opciones={MODOS} valor={modo} onElegir={cambiarModo} />
        {modo === "dia" ? <input type="date" className="sel" aria-label="Fecha" max={hoy} value={dia ?? hoy} onChange={(e) => { if (e.target.value) setDia(e.target.value === hoy ? null : e.target.value); }} />
          : modo === "rango" ? <Fechas periodo={rango} hoy={hoy} onCambio={setRango} />
          : (
            <select className="sel" aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)}>
              {Array.from({ length: 12 }, (_, i) => mesAnterior(hoy.slice(0, 7), i)).map((m) => <option key={m} value={m}>{`${nombreMes(m)}${hoy.startsWith(m) ? " (al día de hoy)" : ""}`}</option>)}
            </select>
          )}
        <button type="button" className="btn sm o" disabled={esHoy} onClick={irAHoy}>Hoy</button>
        <span className="mut xs">{nombreTienda ?? "Todas las tiendas con Shopify COD"}</span>
        <div className="der-bar acciones">
          <button type="button" className="btn sm" disabled={!data || !!error || isPlaceholderData || (verCostos && ads.isLoading)}
            onClick={() => { if (data) descargarCierre({ datos: data, periodo: etiquetaPeriodo(periodo), tienda: nombreTienda ?? "Todas", publicidad: totalAds, ...margen }).catch(() => toast.error("No se pudo armar el Excel")); }}>⤓ Excel</button>
          {gestor ? <button type="button" className="btn sm p" disabled={!listo} onClick={() => void guardar()}>{guardando ? "Guardando…" : data?.guardado ? "Actualizar cierre" : "Guardar cierre"}</button> : null}
        </div>
      </div>
      {error ? <AvisoRango error={error} /> : !data ? <Espera error={isError} onReintentar={() => void refetch()} /> : (
        <div className={isPlaceholderData ? "viejo" : ""}>
          {data.guardado || !vacio ? <Foto d={data} esHoy={esHoy} gestor={gestor} /> : null}
          {data.guardado?.regularizacion ? <Regularizado r={data.guardado.regularizacion} onEditar={gestor ? () => setRegularizando(true) : undefined} /> : null}
          {vacio ? (
            <div className="card empty">
              <div className="buzon" aria-hidden="true">📭</div>
              <div className="b tinta">{`No entraron leads ni hubo confirmaciones ${modo === "dia" ? `el ${diaCorto(periodo.desde)}` : "en este rango"}`}</div>
              <div className="xs">{`Revisa que la integración de Shopify de ${nombreTienda ?? "tus tiendas"} esté conectada.${gestor ? " Si vendieron por fuera de POWIP, regulariza el día." : ""}`}</div>
              <div className="acciones centro">
                {esHoy ? null : <button type="button" className="btn o" onClick={irAHoy}>Ir a hoy</button>}
                {gestor && !data.guardado?.regularizacion ? <button type="button" className="btn p" disabled={!listo} onClick={() => setRegularizando(true)}>{`＋ Regularizar datos de ${modo === "dia" ? "este día" : "este rango"}`}</button> : null}
              </div>
            </div>
          ) : (
            <>
              <Resumen d={data} />
              {verCostos ? (
                <div className="dos">
                  <Publicidad d={data} plataformas={plataformas} total={totalAds} tienda={nombreTienda} texto={textoManual} ads={ads} editable={gestor}
                    onManual={(id, v) => setManual((m) => ({ ...m, [clave(id)]: v }))} />
                  <Rentabilidad d={data} total={totalAds} margen={margen} />
                </div>
              ) : null}
              <Productos d={data} />
            </>
          )}
        </div>
      )}
      {regularizando ? <RegularizarDialogo inicial={data?.guardado?.regularizacion ?? null} titulo={etiquetaPeriodo(periodo)} ocupado={!listo} onCerrar={() => setRegularizando(false)} onGuardar={(r) => void guardar(r)} /> : null}
    </>
  );
}

function Foto({ d, esHoy, gestor }: { d: CierreCod; esHoy: boolean; gestor: boolean }) {
  const g = d.guardado;
  if (!g) return <div className="note p"><div>{`Calculado en vivo desde los pedidos COD.${esHoy ? " El día aún no termina." : ""}${gestor ? " Al guardar queda la foto del cierre." : ""}`}</div></div>;
  const cambio = g.ingresados !== d.ingresados || g.ventas !== d.ventas || Math.abs(g.facturacion - d.facturacion) >= 0.01;
  return (
    <div className="note g">
      <span aria-hidden="true">✓</span>
      <div>
        {`Cierre guardado por ${g.por ?? "tu equipo"} · ${fechaHora(g.at)}. Los números de abajo están en vivo.`}
        {cambio ? <div className="xs aviso">{`Cambió desde entonces. Al guardar: ${g.ingresados} leads · ${g.ventas} ventas · ${soles(g.facturacion)}. Ahora: ${d.ingresados} leads · ${d.ventas} ventas · ${soles(d.facturacion)}.`}</div> : null}
      </div>
    </div>
  );
}

function Regularizado({ r, onEditar }: { r: RegularizacionCod; onEditar?: () => void }) {
  return (
    <div className="note w">
      <span className="tag t-warn">Manual</span>
      <div className="crece">{`Vendido fuera de POWIP: ${r.leads} leads · ${r.ventas} ventas · ${soles(r.facturacion)}. No se suma a las ventas de abajo.${r.nota ? ` ${r.nota}` : ""}`}</div>
      {onEditar ? <button type="button" className="btn xs" onClick={onEditar}>Editar</button> : null}
    </div>
  );
}

function Resumen({ d }: { d: CierreCod }) {
  const u = d.upsell;
  return (
    <>
      <div className="card verdoso cabecera">
        <div><div className="xs may">Leads ingresados</div><div className="enorme">{d.ingresados}</div><div className="xs">Creados en el periodo</div></div>
        <div className="corte"><div className="xs">Tasa de confirmación</div><div className="grande">{pct(d.confirmadosDeIngresados, d.ingresados)}</div><div className="xs">{`${d.confirmadosDeIngresados} de ${d.ingresados}`}</div></div>
        <div><div className="xs">Tasa de pérdida</div><div className="grande">{pct(d.perdidos, d.ingresados)}</div><div className="xs">{`${d.perdidos} anulados/perdidos`}</div></div>
        <div><div className="xs">Siguen en gestión</div><div className="grande">{pct(d.enGestion, d.ingresados)}</div><div className="xs">{`${d.enGestion} leads`}</div></div>
        <div className="fact"><div className="xs">Facturación confirmada en el periodo</div><div className="total">{soles(d.facturacion)}</div><div className="xs">{`${d.ventas} ventas (incluye leads de días anteriores confirmados en este periodo)`}</div></div>
      </div>
      {d.estados.length ? (
        <>
          <h2 className="titulo may">{`¿Cómo están hoy los ${d.ingresados} leads que ingresaron?`}</h2>
          <div className="estados">
            {d.estados.map((e) => (
              <div className="card" key={e.nombre} style={{ "--c": e.color } as React.CSSProperties}>
                <div className="xs mut may">{e.nombre}</div><div className="n">{e.n}</div><div className="barrita"><i style={{ width: `${(e.n / d.ingresados) * 100}%` }} /></div><div className="xs mut">{pct(e.n, d.ingresados)}</div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <h2 className="titulo may">Upsell · productos agregados al confirmar</h2>
      <div className="kpis cuatro">
        <Tarjeta morada tono="morado" nombre="Pedidos con upsell" valor={u.pedidos} detalle={`de ${d.ventas} confirmados · ${pct(u.pedidos, d.ventas)}`} />
        <Tarjeta morada tono="morado" nombre="Ingreso extra por upsell" valor={soles(u.monto)} detalle={`${pct(u.monto, d.facturacion - u.monto)} sobre la venta base`} />
        <Tarjeta nombre="Ticket sin upsell" valor={soles(u.ticketSin)} detalle="Promedio del pedido original" />
        <Tarjeta nombre="Ticket con upsell" valor={soles(u.ticketCon)} detalle="Lo que realmente se vendió" />
      </div>
    </>
  );
}

function Publicidad({ d, plataformas, total, tienda, texto, ads, onManual, editable }: {
  d: CierreCod; plataformas: Plataforma[]; total: number | null; tienda?: string; texto: (id: PlataformaCod) => string;
  ads: ReturnType<typeof useAdvertisingSummaryV11>; onManual: (id: PlataformaCod, valor: string) => void; editable: boolean;
}) {
  const parcial = plataformas.some((p) => p.conectada) && ads.data?.currencies.some((c) => c.coverage !== "complete");
  const otras = plataformas.some((p) => p.otraMoneda.length);
  return (
    <section className="card caja">
      <div className="cab-r"><h2 className="b">Gasto de publicidad</h2><span className="tag t-ok">Traído de las integraciones</span></div>
      <div className="mut xs sep">{`${tienda ? `Gasto de las campañas asignadas a ${tienda} en Publicidad.` : "Suma de todas las tiendas."} No se escribe a mano: se actualiza solo.`}</div>
      {!ads.data ? (ads.isError || ads.isAccessDenied
        ? <div className="note w" role="alert"><div className="crece">No se pudo leer el gasto de publicidad. Sin ese dato no se calcula el margen neto ni se guarda el cierre.</div><button type="button" className="btn xs" onClick={() => void ads.refetch()}>Reintentar</button></div>
        : <div className="mut xs cargando">Leyendo el gasto…</div>) : (
        <>
          {plataformas.map((p) => (
            <div className="optrow" key={p.id}>
              <div className="tx"><b>{p.nombre}</b><span>{p.conectada ? "✓ Conectado" : !p.integra ? "Sin integración todavía" : tienda ? "Sin campañas asignadas a esta tienda" : "No conectado"}</span></div>
              {p.conectada ? <b>{p.otraMoneda.length ? p.otraMoneda.join(" + ") : soles(p.monto ?? 0)}</b> : (
                <>
                  {p.integra ? <><Link className="btn xs o" href="/configuracion/integraciones/publicidad">{tienda ? "Asignar" : "Conectar"}</Link><span className="mut xs">o</span></> : null}
                  <input className="num manual" type="number" min={0} step="0.01" placeholder="S/ manual" aria-label={`${p.nombre}: monto manual en soles`} disabled={!editable}
                    title="Solo si no tienes la integración; queda marcado como manual" value={texto(p.id)} onChange={(e) => onManual(p.id, e.target.value)} />
                </>
              )}
            </div>
          ))}
          <div className="tot big"><span>Total publicidad</span><span>{total === null ? "—" : soles(total)}</span></div>
          <div className="xs mut">Costo por venta confirmada: <b>{total !== null && d.ventas ? soles(total / d.ventas) : "—"}</b> · costo por lead: <b>{total !== null && d.ingresados ? soles(total / d.ingresados) : "—"}</b></div>
          {otras ? <div className="xs aviso">Hay gasto en otra moneda: no se suma a soles, así que no se calcula el margen neto.</div> : null}
          {parcial ? <div className="xs aviso">Parcial: la plataforma todavía no terminó de informar el gasto de estos días.</div> : null}
        </>
      )}
    </section>
  );
}

function Rentabilidad({ d, total, margen }: { d: CierreCod; total: number | null; margen: ReturnType<typeof rentabilidad> }) {
  const con = (n: number | null) => (n === null ? "—" : `${soles(n)} · ${pct(n, d.facturacion)}`);
  return (
    <section className="card verdoso caja">
      <h2 className="b may titulo-r">Rentabilidad del periodo</h2>
      <div className="tot"><span>Ingreso bruto (ventas confirmadas)</span><b>{soles(d.facturacion)}</b></div>
      <div className="tot"><span>Costo de producto</span><b>{d.costo === null ? "— (hay productos sin costo)" : `− ${soles(d.costo)}`}</b></div>
      <div className="tot"><span>Publicidad</span><b>{total === null ? "—" : `− ${soles(total)}`}</b></div>
      <div className="tot raya"><span>Margen bruto (sin publicidad)</span><b>{con(margen.bruto)}</b></div>
      <div className="tot neto"><span>✓ Margen neto</span><b>{con(margen.neto)}</b></div>
      {d.costo === null ? <div className="xs">{`${d.ventasSinCosto} ${d.ventasSinCosto === 1 ? "venta tiene" : "ventas tienen"} productos sin costo. Completa el costo en Productos para ver el margen. POWIP no inventa un margen con costos vacíos.`}</div> : null}
      <div className="xs">No incluye el costo del envío.</div>
    </section>
  );
}

const UNIDADES = ["porConfirmar", "enGestion", "confirmadas", "despachadas", "entregadas", "perdidas", "upsell"] as const;
const TONO: Partial<Record<(typeof UNIDADES)[number], string>> = { confirmadas: "b bueno", perdidas: "malo", upsell: "morado" };

function Productos({ d }: { d: CierreCod }) {
  return (
    <div className="card tbl-card">
      <div className="tbl-t cab-r"><b>Rendimiento por producto</b><span className="xs mut">{`${d.productos.length} productos · unidades de los leads ingresados`}</span></div>
      <table aria-label="Rendimiento por producto">
        <thead><tr>{["Producto", "Por conf.", "En gestión", "Confirm.", "Desp.", "Entreg.", "Perdidos", "Upsell", "Ingreso", ...(d.verCostos ? ["Costo", "Margen", "% Mg."] : [])].map((t) => <th key={t} className={t === "Upsell" ? "morado" : ""}>{t}</th>)}</tr></thead>
        <tbody>
          {d.productos.map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: dos productos de una tienda pueden llamarse igual.
            <tr key={`${p.tienda}-${p.producto}-${i}`}>
              <td><div className="b">{p.producto}</div><div className="mut xs">{p.tienda}</div></td>
              {UNIDADES.map((u) => <td key={u} className={TONO[u]}>{p[u] || "·"}</td>)}
              <td className="b fijo">{soles(p.ingreso)}</td>
              {d.verCostos ? <><td className="fijo">{p.costo === null ? "—" : soles(p.costo)}</td><td className="fijo">{p.costo === null ? "—" : soles(p.ingreso - p.costo)}</td><td>{p.costo === null || !p.ingreso ? "—" : pct(p.ingreso - p.costo, p.ingreso)}</td></> : null}
            </tr>
          ))}
          <tr className="total">
            <td className="b">TOTAL</td>
            {UNIDADES.map((u) => <td key={u} className="b">{d.productos.reduce((s, p) => s + p[u], 0)}</td>)}
            <td className="b fijo">{soles(d.productos.reduce((s, p) => s + p.ingreso, 0))}</td>
            {d.verCostos ? <td colSpan={3} className="xs mut">Ingreso por producto = solo unidades confirmadas de estos leads</td> : null}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function RegularizarDialogo({ inicial, titulo, ocupado, onCerrar, onGuardar }: { inicial: RegularizacionCod | null; titulo: string; ocupado: boolean; onCerrar: () => void; onGuardar: (r: RegularizacionCod) => void }) {
  const [v, setV] = useState({ leads: String(inicial?.leads ?? ""), ventas: String(inicial?.ventas ?? ""), facturacion: String(inicial?.facturacion ?? ""), nota: inicial?.nota ?? "" });
  const entero = (t: string) => /^\d{1,6}$/.test(t) && Number(t) <= 100_000;
  const valido = entero(v.leads) && entero(v.ventas) && /^\d{1,7}(\.\d{1,2})?$/.test(v.facturacion);
  const campo = (id: "leads" | "ventas" | "facturacion", nombre: string, paso: string) => (
    <div className="f"><label htmlFor={`cod-reg-${id}`}>{nombre}</label><input id={`cod-reg-${id}`} type="number" min={0} step={paso} value={v[id]} onChange={(e) => setV({ ...v, [id]: e.target.value })} /></div>
  );
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Regularizar · ${titulo}`}</DialogTitle>
          <DialogDescription>Lo que vendieron por fuera de POWIP. Queda marcado como manual y no se suma a las ventas ni a las comisiones.</DialogDescription>
        </DialogHeader>
        {campo("leads", "Leads", "1")}{campo("ventas", "Ventas confirmadas", "1")}{campo("facturacion", "Facturación (S/)", "0.01")}
        <div className="f"><label htmlFor="cod-reg-nota">Nota (opcional)</label><input id="cod-reg-nota" maxLength={200} value={v.nota} onChange={(e) => setV({ ...v, nota: e.target.value })} /></div>
        <DialogFooter>
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn p" disabled={!valido || ocupado} onClick={() => onGuardar({ leads: Number(v.leads), ventas: Number(v.ventas), facturacion: Number(v.facturacion), ...(v.nota.trim() ? { nota: v.nota.trim() } : {}) })}>Guardar</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
