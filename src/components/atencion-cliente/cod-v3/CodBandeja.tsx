"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "./toastCod";
import { useAhora, useLeadsCod, useRefrescarCod, useResumenCod } from "@/hooks/useCod";
import { apiErrorMessage } from "@/lib/orderStock";
import { asignarLeadsCod, cambiarEstadoLeadsCod, type ContextoCod, type EstadoCod, type LeadCod, type OrdenCod, tomarLeadCod, type VistaCod } from "@/services/codService";
import { FechaDialogo, WhatsAppDialogo } from "./CodDialogos";
import { AlertaCod, AvisosCod, EquipoCod, KpisCod, RepartoCod } from "./CodResumen";
import { CodTabla } from "./CodTabla";
import { useAvisosCod } from "./useAvisosCod";

/** El servidor acepta hasta 100 por acción. */
const MAX_EN_GRUPO = 100;
const MIN_BUSQUEDA = 2;
const leads = (n: number) => (n === 1 ? "1 lead" : `${n} leads`);

interface Filtro { vista: VistaCod; estado: string; asesora: string; orden: OrdenCod; anteriores: boolean; pagina: number }

export function CodBandeja({ contexto, tienda, onAbrirLead, onConfigurarReparto, onCorrecciones, criticos = 0, visible = true }: {
  contexto: ContextoCod; tienda: string; onAbrirLead: (id: string) => void; onConfigurarReparto?: () => void;
  /** Cuántos leads tienen datos por corregir: el número de la pestaña. */
  onCorrecciones?: (cuantos: number) => void;
  /** Al subir, muestra los abiertos más antiguos primero (lo pide Movimientos). */
  criticos?: number;
  /** Oculta detrás de otra pestaña: siguen los números y los avisos; la lista descansa. */
  visible?: boolean;
}) {
  const gestor = contexto.rol === "gestor";
  const base: VistaCod = gestor ? "equipo" : "mios";
  const [f, setF] = useState<Filtro>({ vista: base, estado: "abiertos", asesora: "", orden: "prioridad", anteriores: false, pagina: 1 });
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [elegidos, setElegidos] = useState<ReadonlyMap<string, LeadCod>>(new Map());
  const [ocupado, setOcupado] = useState(false);
  const [asignarA, setAsignarA] = useState("");
  const [estadoId, setEstadoId] = useState("");
  const [dialogo, setDialogo] = useState<"fecha" | "whatsapp" | null>(null);
  const ahora = useAhora();
  const refrescar = useRefrescarCod();

  useEffect(() => {
    const espera = setTimeout(() => setQ(texto.trim().length >= MIN_BUSQUEDA ? texto.trim() : ""), 400);
    return () => clearTimeout(espera);
  }, [texto]);
  // Lo elegido es de lo que se ve: con otro filtro se empieza de nuevo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: son los filtros que la disparan, no valores que use.
  useEffect(() => { setElegidos(new Map()); setF((v) => (v.pagina === 1 ? v : { ...v, pagina: 1 })); }, [tienda, q, f.vista, f.estado, f.asesora, f.anteriores]);
  const filtrar = (cambio: Partial<Filtro>) => setF((v) => ({ ...v, pagina: 1, ...cambio }));

  useEffect(() => {
    if (!criticos) return;
    setTexto("");
    setF({ vista: base, estado: "abiertos", asesora: "", orden: "antiguos", anteriores: false, pagina: 1 });
  }, [criticos, base]);

  const alcance = { tienda: tienda || undefined, vista: f.vista, asesora: f.asesora || undefined, anteriores: f.anteriores || undefined } as const;
  const numeros = useResumenCod(alcance);
  const resumen = numeros.data;
  const verAgenda = () => filtrar({ vista: "agenda", asesora: "", estado: "abiertos" });
  const esperandoPago = contexto.estados.find((e) => e.codigo === "esperando_pago")?.id ?? "abiertos";
  useAvisosCod({ sonar: resumen?.avisos.sonar, gestor, onAbrir: onAbrirLead, onAgenda: verAgenda });
  const lista = useLeadsCod({ ...alcance, estado: f.estado, q: q || undefined, orden: f.orden, pagina: f.pagina }, visible);
  const filas = lista.data?.items ?? [];
  // Si la página quedó vacía (los leads salieron), se vuelve a la última que existe.
  const paginas = lista.data?.paginas ?? 1;
  useEffect(() => { if (!lista.isPlaceholderData && f.pagina > Math.max(1, paginas)) setF((v) => ({ ...v, pagina: Math.max(1, paginas) })); }, [paginas, f.pagina, lista.isPlaceholderData]);
  // Si el reparto deja de ser «bandeja común», «Disponibles» ya no existe para la asesora.
  const sinLibres = !!resumen && f.vista === "libres" && resumen.vistas.libres === undefined;
  useEffect(() => { if (sinLibres) setF((v) => ({ ...v, vista: base })); }, [sinLibres, base]);

  const nombres = useMemo(() => new Map(contexto.tiendas.map((t) => [t.id, t.nombre])), [contexto.tiendas]);
  const tiendaDe = (id: string) => nombres.get(id) ?? "Tienda";
  const asesoras = (resumen?.equipo ?? []).filter((a) => a.recibeLeads);

  /** Corre la acción y refresca siempre: si falló, puede que otra persona haya movido el lead. */
  const hacer = async (accion: () => Promise<void>, error: string) => {
    setOcupado(true);
    try { await accion(); } catch (e) { toast.error(apiErrorMessage(e, error)); } finally { setOcupado(false); void refrescar(); }
  };
  const tomar = (l: LeadCod) => hacer(async () => {
    await tomarLeadCod(l.id);
    toast.success(`Tomaste ${l.numero}. Ahora está en «Mis leads».`);
  }, "No se pudo tomar el lead");
  const asignar = (ids: string[], asesoraId: string) => hacer(async () => {
    const r = await asignarLeadsCod(ids, asesoraId);
    if (r.asignados) toast.success(`${leads(r.asignados)} para ${asesoras.find((a) => a.id === asesoraId)?.nombre ?? "la asesora"}`);
    if (r.omitidos) toast.warning(`${leads(r.omitidos)} no se movieron: ya no están abiertos.`);
    setElegidos(new Map());
    setAsignarA("");
  }, "No se pudo asignar");
  const estado = contexto.estados.find((e) => e.id === estadoId);
  const cambiar = (e: EstadoCod, venceAt?: string, nota?: string) => hacer(async () => {
    setDialogo(null);
    const r = await cambiarEstadoLeadsCod({ ids: [...elegidos.keys()], estadoId: e.id, venceAt, nota });
    const bien = r.cambiados + r.cerrados;
    if (bien) toast.success(`${leads(bien)} ${bien === 1 ? "pasó" : "pasaron"} a «${e.nombre}»`);
    if (r.errores.length) toast.warning(`No se pudo con ${leads(r.errores.length)}`, { description: r.errores.slice(0, 5).map((x) => `${x.numero}: ${x.motivo}`).join(" · ") });
    setElegidos(new Map());
    setEstadoId("");
  }, "No se pudo cambiar el estado");

  const elegir = (cuales: LeadCod[], si: boolean) => setElegidos((v) => {
    const n = new Map(v);
    for (const l of cuales) if (si) n.set(l.id, l); else n.delete(l.id);
    return n;
  });

  const vistas: { id: VistaCod; nombre: string; n?: number; vencidos?: number }[] = [
    ...(gestor ? [] : [{ id: "mios" as const, nombre: "Mis leads", n: resumen?.vistas.mios }]),
    ...(gestor || resumen?.vistas.libres !== undefined ? [{ id: "libres" as const, nombre: resumen?.reparto.modo === "bandeja" || !gestor ? "Disponibles" : "Sin asignar", n: resumen?.vistas.libres }] : []),
    ...(gestor ? [{ id: "equipo" as const, nombre: "Todo el equipo", n: resumen?.vistas.equipo }] : []),
    { id: "agenda", nombre: gestor ? "Agenda del equipo" : "Mi agenda", n: resumen?.vistas.agenda, vencidos: resumen?.vistas.agendaVencidos },
  ];
  const porCorregir = resumen?.correcciones;
  useEffect(() => { if (porCorregir !== undefined) onCorrecciones?.(porCorregir); }, [porCorregir, onCorrecciones]);
  const chips = [
    { id: "abiertos", nombre: "Abiertos", n: resumen?.chips.abiertos, color: "var(--p)" },
    ...contexto.estados.filter((e) => e.tipo === "entrada" || e.tipo === "gestion").map((e) => ({ id: e.id, nombre: e.nombre, n: resumen?.chips.estados[e.id] ?? 0, color: e.color })),
    ...(f.vista === "libres" || f.vista === "agenda" ? [] : [
      { id: "confirmados", nombre: "Confirmados", n: resumen?.chips.confirmados, color: "var(--ok)" },
      { id: "perdidos", nombre: "Perdidos", n: resumen?.chips.perdidos, color: "var(--mut)" },
    ]),
  ];
  const vacio = q ? `No hay leads para «${q}».` : f.vista === "libres" ? "No hay leads sin asignar. 👍" : f.vista === "agenda" ? "No hay seguimientos pendientes." : "No hay leads en este estado.";

  return (
    <>
      {numeros.isError || (lista.isError && lista.data) ? (
        <div className="note w" role="status">
          <span aria-hidden="true">⚠</span>
          <div>No se pudo actualizar. {resumen ? "Lo que ves puede tener unos minutos; se reintenta solo." : "Se reintenta solo."}</div>
          <button type="button" className="btn sm" disabled={numeros.isFetching} onClick={() => { void numeros.refetch(); void lista.refetch(); }}>{lista.isError && !lista.data ? "Actualizar números" : "Reintentar"}</button>
        </div>
      ) : null}
      <KpisCod kpis={resumen?.kpis} gestor={gestor} />
      {resumen ? (
        <>
          <EquipoCod resumen={resumen} activa={f.vista === "libres" ? "libres" : f.asesora || null}
            onLibres={() => filtrar({ vista: "libres", asesora: "", estado: "abiertos" })}
            onAsesora={(id) => filtrar({ vista: "equipo", asesora: id, estado: "abiertos" })}
            onTodas={() => filtrar({ vista: "equipo", asesora: "", estado: "abiertos" })} />
          <RepartoCod reparto={resumen.reparto} onCambiar={gestor ? onConfigurarReparto : undefined} />
          <AlertaCod alertas={resumen.alertas} gestor={gestor} ahora={ahora} onAbrir={onAbrirLead} onAgenda={verAgenda} />
          <AvisosCod avisos={resumen.avisos} onLibres={() => filtrar({ vista: "libres", asesora: "", estado: "abiertos" })}
            onPagos={() => filtrar({ vista: base, asesora: "", estado: esperandoPago })} />
        </>
      ) : null}

      <div className="bar">
        <div className="seg">
          {vistas.map((v) => (
            <button type="button" key={v.id} className={f.vista === v.id ? "on" : ""} aria-pressed={f.vista === v.id}
              onClick={() => filtrar({ vista: v.id, estado: "abiertos", ...(v.id === "libres" ? { asesora: "" } : {}) })}>
              {v.nombre}{v.vencidos ? <span className="venc" title="Vencidos">{v.vencidos}</span> : null}<span className="n">{v.n ?? ""}</span>
            </button>
          ))}
        </div>
        <input type="search" className="search" placeholder="Buscar cliente, teléfono u orden" aria-label="Buscar cliente, teléfono u orden" maxLength={80} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select className="sel" aria-label="Orden" value={f.orden} disabled={f.vista === "agenda"} onChange={(e) => filtrar({ orden: e.target.value as OrdenCod })}>
          <option value="prioridad">Orden: prioridad</option><option value="recientes">Más recientes</option><option value="antiguos">Más antiguos</option>
        </select>
        {gestor && f.vista !== "libres" ? (
          <select className="sel" aria-label="Asesora" value={f.asesora} onChange={(e) => filtrar({ asesora: e.target.value })}>
            <option value="">Todas las asesoras</option>
            {(resumen?.equipo ?? []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        ) : null}
      </div>

      <div className="bar">
        <div className="chips">
          {chips.map((c) => (
            <button type="button" key={c.id} className={`chip ${f.estado === c.id ? "on" : ""}`} aria-pressed={f.estado === c.id} onClick={() => filtrar({ estado: c.id })}>
              <span className="dot" style={{ background: c.color }} />{c.nombre}<span className="n">{c.n ?? "…"}</span>
            </button>
          ))}
        </div>
        {f.anteriores
          ? <button type="button" className="btn sm o der-bar" onClick={() => filtrar({ anteriores: false, estado: "abiertos" })}>Volver a los recientes</button>
          : resumen?.anteriores && f.vista !== "agenda" ? <button type="button" className="btn sm der-bar" title="La Bandeja muestra los últimos 30 días. La búsqueda encuentra todos." onClick={() => filtrar({ anteriores: true, estado: "abiertos" })}>{`Ver ${resumen.anteriores} de más de 30 días`}</button> : null}
      </div>

      {elegidos.size ? (
        <section className="bulk" aria-label="Acciones en grupo">
          <span><b>{elegidos.size}</b> seleccionados</span>
          {gestor ? (
            <>
              <select aria-label="Asignar a" value={asignarA} onChange={(e) => setAsignarA(e.target.value)}>
                <option value="">Asignar a…</option>{asesoras.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
              <button type="button" className="btn sm" disabled={ocupado || !asignarA || elegidos.size > MAX_EN_GRUPO} onClick={() => asignar([...elegidos.keys()], asignarA)}>Asignar</button>
            </>
          ) : null}
          <select aria-label="Estado" value={estadoId} onChange={(e) => setEstadoId(e.target.value)}>
            <option value="">Estado…</option>
            {contexto.estados.filter((e) => e.tipo === "gestion" || e.tipo === "perdido").map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
          <button type="button" className="btn sm" disabled={ocupado || !estado || elegidos.size > MAX_EN_GRUPO} onClick={() => { if (estado?.pideFecha) setDialogo("fecha"); else if (estado) void cambiar(estado); }}>Cambiar estado</button>
          <button type="button" className="btn sm wa" onClick={() => setDialogo("whatsapp")}>WhatsApp masivo</button>
          {elegidos.size > MAX_EN_GRUPO ? <span className="xs">Hasta {MAX_EN_GRUPO} por vez.</span> : null}
          <button type="button" className="btn sm der-bar" onClick={() => setElegidos(new Map())}>Quitar selección</button>
        </section>
      ) : null}

      <div className={`card tbl-card ${lista.isPlaceholderData ? "viejo" : ""}`}>
        {lista.isError && !lista.data
          ? <div className="empty" role="alert"><p>No se pudieron cargar los leads.</p><button type="button" className="btn" onClick={() => { void lista.refetch(); if (numeros.isError) void numeros.refetch(); }}>Reintentar</button></div>
          : lista.isPending ? <div className="empty">Cargando leads…</div>
          : filas.length
            ? <CodTabla leads={filas} agenda={f.vista === "agenda"} libres={f.vista === "libres"} gestor={gestor} ahora={ahora} asesoras={asesoras} elegidos={elegidos} ocupado={ocupado} tiendaDe={tiendaDe}
                onElegir={elegir} onAbrir={onAbrirLead} onTomar={tomar} onAsignar={(l, id) => { if (id) void asignar([l.id], id); }} />
            : <div className="empty">{vacio}</div>}
      </div>
      {paginas > 1 ? (
        <nav className="paginas" aria-label="Páginas">
          <span className="mut xs">{`${lista.data?.total} leads · página ${f.pagina} de ${paginas}`}</span>
          <button type="button" className="btn sm" disabled={f.pagina <= 1} onClick={() => setF((v) => ({ ...v, pagina: v.pagina - 1 }))}>Anterior</button>
          <button type="button" className="btn sm" disabled={f.pagina >= paginas} onClick={() => setF((v) => ({ ...v, pagina: v.pagina + 1 }))}>Siguiente</button>
        </nav>
      ) : null}

      {dialogo === "fecha" && estado ? <FechaDialogo estado={estado.nombre} cantidad={elegidos.size} onCerrar={() => setDialogo(null)} onGuardar={(cuando, nota) => void cambiar(estado, cuando, nota)} /> : null}
      {dialogo === "whatsapp" ? <WhatsAppDialogo leads={[...elegidos.values()]} tiendaDe={tiendaDe} onCerrar={() => setDialogo(null)} /> : null}
    </>
  );
}
