"use client";

import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { dateTimeLabel, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { useSolicitudes, useSolicitudesResumen } from "@/hooks/useGuiasT4";
import { useCambios, useDevoluciones } from "@/hooks/useCambios";
import type { Cambio } from "@/services/cambiosService";
import { cn } from "@/lib/utils";
import type { Solicitud, TipoSolicitud } from "@/services/solicitudesService";
import { NuevaSolicitudDialog } from "./NuevaSolicitudDialog";
import { Chip, Indicadores, Pildora } from "./piezas";
import { CambioDialog } from "./CambioDialog";
import { cambioAbierto, esperaAlNegocio, grupoCambio, type GrupoCambio, GRUPOS_CAMBIO, listaRecoge, loReporto, seEntrega, TIPO_CAMBIO, tonoCambio } from "./cambios";
import { DevolucionesPorLlegar } from "./DevolucionesPorLlegar";
import { DestinoVista } from "./DestinoVista";
import { ReporteCliente } from "./ReporteCliente";
import { type AbrirCaso, SiguientePaso } from "./SiguientePaso";
import { type PermisosCambio, usePermisosCambio } from "./useAccionCambio";
import { abrirCaptura, SolicitudDialog } from "./SolicitudDialog";
import { abierta, ESTADOS, resumenSolicitud, TIPOS, TIPOS_ORDEN } from "./solicitudes";

const CustomerServiceModal = lazy(() => import("@/components/modals/CustomerServiceModal"));

type Vista = "abiertas" | "devoluciones" | "hechas";

export function SolicitudesTab({ vistaInicial = "abiertas" }: { vistaInicial?: Vista }) {
  const { data, isError, refetch } = useSolicitudes();
  const { data: resumen } = useSolicitudesResumen();
  const [tipo, setTipo] = useState<TipoSolicitud | "cambio" | "">("");
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<string | null>(null);
  const { data: cambios, isError: errorCambios, refetch: releerCambios } = useCambios();
  const [caso, setCaso] = useState<AbrirCaso | null>(null);
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const hechas = vista === "hechas";
  const [grupo, setGrupo] = useState<GrupoCambio | "">("");
  const { data: devoluciones } = useDevoluciones();
  const permisos = usePermisosCambio();
  const [detalle, setDetalle] = useState<Solicitud | null>(null);

  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
        No se pudieron cargar las solicitudes.
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  if (!data?.items) return <PowipPulseLoader label="Cargando solicitudes..." />;

  const cola = data.items.filter(abierta);
  const cerradas = data.items.filter((s) => !abierta(s));
  const lista = hechas ? cerradas : cola;
  const casos = (cambios?.items ?? []).filter((c) => c.estado !== "anulado");
  const casosDe = (cerrados: boolean) => casos.filter((c) => cambioAbierto(c) !== cerrados);
  const listaCasos = casosDe(hechas);
  const conGrupo = !hechas && tipo === "cambio" ? grupo : "";
  const grupos = GRUPOS_CAMBIO.map((g) => [g, listaCasos.filter((c) => grupoCambio(c) === g).length] as const).filter(([g, n]) => n > 0 || g === grupo);
  // Las dos listas juntas: por hacer, primero lo que más espera; hechas, primero lo último que se cerró.
  const visibles = [
    ...(tipo === "cambio" ? [] : lista.filter((s) => !tipo || s.tipo === tipo).map((s) => ({ fecha: hechas ? (s.resueltoEn ?? s.createdAt) : s.createdAt, s, c: undefined }))),
    ...(tipo && tipo !== "cambio" ? [] : listaCasos.filter((c) => !conGrupo || grupoCambio(c) === conGrupo).map((c) => ({ fecha: hechas ? (c.cerradoEn ?? c.creadoEn) : c.creadoEn, s: undefined, c }))),
  ].sort((a, b) => (Date.parse(a.fecha) - Date.parse(b.fecha)) * (hechas ? -1 : 1));
  const inicioMes = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 7);
  const costoCambios = casos
    .filter((c) => c.pagaEnvio === "negocio" && !c.cerradoSinCambio && new Date(c.creadoEn).toLocaleDateString("en-CA", { timeZone: "America/Lima" }).startsWith(inicioMes))
    .reduce((n, c) => n + c.costoEnvio, 0);
  // Lo que espera a alguien del negocio; lo demás está en manos del courier.
  const casosPorRevisar = casosDe(false).filter(esperaAlNegocio).length;

  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Solicitudes de cambio">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-[1_1_300px]">
          <h2 className="text-xl font-extrabold">Solicitudes de cambio</h2>
          <p className="text-sm text-muted-foreground">
            Ventas elige un pedido y pide el cambio. El administrador lo hace en el courier y lo cierra aquí.
          </p>
        </div>
        <Button onClick={() => setNueva(true)}>＋ Nueva solicitud</Button>
      </div>
      <div className="mt-4 flex gap-1 border-b" role="group" aria-label="Qué solicitudes ver">
        {([
          ["abiertas", "Solicitudes", cola.length + casosDe(false).length], ["devoluciones", "Devoluciones por llegar", devoluciones?.total ?? 0],
          ["hechas", "Hechas", cerradas.length + casosDe(true).length],
        ] as const).map(([valor, titulo, n]) => (
          <button key={titulo} type="button" aria-pressed={vista === valor} onClick={() => setVista(valor)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-semibold", vista === valor ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {titulo} ({n})
          </button>
        ))}
      </div>
      {vista === "devoluciones" ? <DevolucionesPorLlegar onAbrir={setCaso} /> : (<>
      <div className="mt-4 flex flex-wrap gap-2">
        <Chip activo={!tipo} cantidad={lista.length + listaCasos.length} onClick={() => setTipo("")}>Todas</Chip>
        {TIPOS_ORDEN.map((t) => (
          <Chip key={t} activo={tipo === t} cantidad={lista.filter((s) => s.tipo === t).length} onClick={() => setTipo(t)}>{TIPOS[t].titulo}</Chip>
        ))}
        <Chip activo={tipo === "cambio"} cantidad={listaCasos.length} onClick={() => setTipo("cambio")}>📦 Faltante o cambio</Chip>
      </div>
      {!hechas && tipo === "cambio" && grupos.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="En qué va el cambio">
          <Chip activo={!grupo} cantidad={listaCasos.length} onClick={() => setGrupo("")}>En cualquier etapa</Chip>
          {grupos.map(([g, n]) => <Chip key={g} activo={grupo === g} cantidad={n} onClick={() => setGrupo(g)}>{g}</Chip>)}
        </div>
      )}
      <Indicadores
        items={[
          { titulo: "Por revisar", valor: resumen ? resumen.porRevisar + casosPorRevisar : "—", nota: "solicitudes y cambios", rojo: !!resumen && resumen.porRevisar + casosPorRevisar > 0 },
          { titulo: "En proceso", valor: resumen ? resumen.enProceso + casosDe(false).length - casosPorRevisar : "—", nota: "esperando al courier" },
          { titulo: "Destinos por error nuestro", valor: resumen?.destinosNegocioMes ?? "—", nota: "este mes" },
          // El rol Ventas no ve montos del negocio: ms-ventas los manda en null.
          ...(resumen && resumen.costoExtraMes === null ? [] : [{ titulo: "Costo extra", valor: resumen ? soles((resumen.costoExtraMes ?? 0) + costoCambios) : "—", nota: "lo asumió el negocio" }]),
        ]}
      />
      <div className="space-y-3.5">
        {errorCambios && (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">No se pudieron cargar los faltantes y cambios.
            <Button variant="outline" size="sm" onClick={() => void releerCambios()}>Reintentar</Button></p>
        )}
        {visibles.map(({ s, c }) => s
          ? <Tarjeta key={s.id} s={s} administra={data.puedeResolver} onVer={() => setVer(s.orderId)} onDetalle={() => setDetalle(s)} />
          : <TarjetaCambio key={c.id} c={c} permisos={permisos} onAbrir={setCaso} onVer={() => setVer(c.orderId)} onDetalle={() => setCaso({ orderId: c.orderId, cambioId: c.id })} />)}
        {!visibles.length && <p className="rounded-xl border border-dashed py-9 text-center text-sm text-muted-foreground">{hechas ? "Todavía no hay solicitudes hechas." : "No hay solicitudes."}</p>}
      </div>
      </>)}

      {detalle && <SolicitudDialog id={detalle.id} orderId={detalle.orderId} onClose={() => setDetalle(null)} />}
      {caso && <CambioDialog {...caso} onClose={() => setCaso(null)} />}
      {nueva && <NuevaSolicitudDialog onClose={() => setNueva(false)} />}
      {ver && (
        <Suspense fallback={null}>
          <CustomerServiceModal open orderId={ver} onClose={() => setVer(null)} hideCallManagement isOperaciones showTracking />
        </Suspense>
      )}
    </section>
  );
}

function TarjetaCambio({ c, permisos, onAbrir, onVer, onDetalle }: { c: Cambio; permisos: PermisosCambio; onAbrir: (a: AbrirCaso) => void; onVer: () => void; onDetalle: () => void }) {
  const entrega = seEntrega(c);
  const recoge = listaRecoge(c);
  const hecho = c.estado === "cerrado" && !c.cerradoSinCambio;
  return (
    <article className="rounded-xl border px-4 py-4" data-testid={`caso-${c.codigo}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pildora tono="morado">{TIPO_CAMBIO[c.tipo].icono} {TIPO_CAMBIO[c.tipo].nombre}</Pildora>
        <b>{c.estado === "por_definir" ? c.orderNumber : c.codigo}</b>
        <span className="text-sm text-muted-foreground">{[c.cliente, c.vinculadoCourier].filter(Boolean).join(" · ")}</span>
        <span className="flex-1" />
        <Pildora tono={tonoCambio(c)}>{c.estadoTexto}</Pildora>
        <Button size="sm" variant="outline" onClick={onVer} aria-label={`Ver ${c.orderNumber}`}>Ver</Button>
      </div>
      <div className="my-3 text-sm">
        {c.estado === "por_definir"
          ? c.reporte ? <ReporteCliente c={c} /> : c.faltan?.map((x) => <p key={x.itemId}>No llegó: <b>{x.cantidad} × {x.nombre}</b></p>)
          : <>
            {entrega.length > 0 && <p><b>Entrega</b> {entrega.join(", ")}</p>}
            {recoge && <p><b>Vuelve</b> {recoge}</p>}
            {!entrega.length && !recoge && "No hay envío. Solo se ajustó el pedido."}
          </>}
      </div>
      {c.aviso && <p className="mb-3 text-sm font-semibold text-destructive">{c.aviso}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {c.estado === "por_definir"
          ? <p className="text-muted-foreground">{loReporto(c)}, {dateTimeLabel(c.creadoEn)}</p>
          : <p><b>{c.causa === "negocio" ? "Error nuestro" : "Lo pidió el cliente"}: </b>{c.motivo}{" · "}
            <span className="text-muted-foreground">Registró: {c.creadoNombre ?? "Ventas"}, {dateTimeLabel(c.creadoEn)}</span></p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
        <span className="text-muted-foreground">¿Se hizo?</span>
        <Pildora tono={hecho ? "verde" : c.cerradoSinCambio ? "gris" : "rojo"}>{hecho ? "✓ Sí" : c.cerradoSinCambio ? "No procede" : "No"}</Pildora>
        <span className="flex-1" />
        <Button size="sm" variant="outline" onClick={onDetalle} aria-label={`Ver cambio ${c.codigo}`}>Ver cambio</Button>
        <SiguientePaso c={c} permisos={permisos} onAbrir={onAbrir} />
      </div>
    </article>
  );
}

function Tarjeta({ s, administra, onVer, onDetalle }: { s: Solicitud; administra: boolean; onVer: () => void; onDetalle: () => void }) {
  const estado = ESTADOS[s.estado];
  return (
    <article className="rounded-xl border px-4 py-4" data-testid={`solicitud-${s.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pildora tono="morado">{TIPOS[s.tipo].titulo}</Pildora>
        <b>{s.orderNumber}</b>
        <span className="text-sm text-muted-foreground">{[s.cliente, s.courier].filter(Boolean).join(" · ")}</span>
        <span className="flex-1" />
        <Pildora tono={estado.tono}>{estado.titulo}</Pildora>
        <Button size="sm" variant="outline" onClick={onVer} aria-label={`Ver ${s.orderNumber}`}>Ver</Button>
      </div>
      {s.tipo === "destino" ? (
        <div className="my-3 grid gap-2 sm:grid-cols-2">
          <DestinoVista titulo="Va a" destino={s.datos.antes} />
          <DestinoVista nuevo titulo="Debe ir a" destino={s.datos.destino} />
        </div>
      ) : (
        <p className="my-3 text-sm">{resumenSolicitud(s)}</p>
      )}
      <p className="text-sm">
        {s.causa && <b>{s.causa === "negocio" ? "Error nuestro" : "El cliente cambió de opinión"}: </b>}
        {s.motivo}{" · "}
        <span className="text-muted-foreground">Pidió: {s.creadoNombre ?? "Ventas"}, {dateTimeLabel(s.createdAt)}</span>
      </p>
      {s.tieneCaptura && <Button size="sm" variant="link" className="h-auto px-0" onClick={() => void abrirCaptura(s.id)}>Ver captura</Button>}
      {!abierta(s) && (
        <p className="mt-2 text-sm text-muted-foreground">
          {s.estado === "rechazada" ? `Motivo: ${s.respuesta ?? "—"}` : s.respuesta}
          {!!s.costoExtra && ` Costo extra: ${soles(s.costoExtra)}, ${s.causa === "cliente" ? "lo paga el cliente" : "lo asumió el negocio"}.`}
          {s.resueltoNombre && ` · Confirmó ${s.resueltoNombre}, ${dateTimeLabel(s.resueltoEn)}`}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
        <span className="text-muted-foreground">¿Se hizo?</span>
        <Pildora tono={s.estado === "resuelta" ? "verde" : s.estado === "rechazada" ? "gris" : "rojo"}>
          {s.estado === "resuelta" ? "✓ Sí" : s.estado === "rechazada" ? "No procede" : "No"}
        </Pildora>
        <span className="flex-1" />
        {abierta(s) && administra ? (
          <Button size="sm" onClick={onDetalle} aria-label={`Resolver ${s.orderNumber}`}>Resolver</Button>
        ) : (
          <>
            {abierta(s) && <span className="text-muted-foreground">Lo resuelve el administrador.</span>}
            <Button size="sm" variant="link" className="h-auto px-0" onClick={onDetalle} aria-label={`Ver detalle de ${s.orderNumber}`}>Ver detalle</Button>
          </>
        )}
      </div>
    </article>
  );
}
