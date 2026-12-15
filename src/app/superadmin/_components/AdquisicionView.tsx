"use client";

import { Activity, Banknote, CalendarDays, Eye, Flame, MessageCircle, Target, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { CrmPipelineView } from "@/components/superadmin/CrmPipelineView";
import { LeadDetailsModal } from "@/components/superadmin/LeadDetailsModal";
import { CRM_COMERCIAL_STATES, getStatusLabel, StatusBadge } from "@/components/superadmin/StatusBadge";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import { usePipelineSummary } from "@/hooks/usePipelineSummary";
import { useUnitEconomics } from "@/hooks/useSuperadminData";
import {
  CONVERSION_WEB_EJEMPLO,
  ONBOARDING_EJEMPLO,
  PAGOS_WEB_EJEMPLO,
  PAGOS_WEB_HOY_EJEMPLO,
  type PagoWebEjemplo,
} from "@/lib/superadmin/ejemplo/adquisicion";
import { ejemplosVisibles } from "@/lib/superadmin/ejemplo/flag";
import { diaCorto, diasEntre, haceTexto, horaLima, hoyLima, monthLabel } from "@/lib/superadmin/fechas";
import { cn } from "@/lib/utils";
import { InsigniaEjemplo, Proximamente, SoloEjemplo, todaviaNoDisponible } from "./ejemplo";
import { TablaCacPorCanal } from "./UnitEconomicsView";
import { AvatarInicial, FranjaFuente, Pastilla, SecHead, SuperKpi, Tarjeta } from "./ui";

// FEAT-37 T6-2b — Adquisición (`buildAdquisicion` del mockup) sobre el CRM de hoy. Lo real sale de `useLeads` (los leads que
// llegan por el `leads` de la página), del resumen del pipeline (`usePipelineSummary`) y de Unit Economics; lo que Powip
// todavía no mide (pagos web y conversión web) va de ejemplo, con su insignia. Regla de oro: no se calcula plata, porcentajes
// ni estados; solo se cuentan filas. Los campos del resumen que la ruta no manda (`demo_count`, `avg_cycle_time_days`,
// `uncontacted_24h`, `at_risk_7d`, `mrr_generated`, `targets`) no se usan nunca. Sin el resumen del CRM los números dicen «—»
// (y un aviso con Reintentar), nunca 0: un cero falso se tomaría por real.

/** Los campos de un lead que usa Adquisición (el resto los maneja `LeadDetailsModal` y el CRM de hoy). */
interface LeadCrm {
  id: string;
  contact_name?: string | null;
  business_name?: string | null;
  phone_whatsapp?: string | null;
  source?: string | null;
  pipeline_stage?: string | null;
  assigned_to?: string | null;
  created_at?: string | null;
  next_demo_date?: string | null;
}

export interface AdquisicionViewProps {
  leads: any[];
  plans?: any[];
  token?: string;
  auth?: any;
  /** Los leads todavía se están pidiendo. */
  isLoading?: boolean;
  /** Los leads no se pudieron leer: los bloques que salen de ellos dicen «—» y el aviso deja reintentar. */
  leadsError?: boolean;
  /** El error de la consulta de leads: con un 401 o 403 el aviso dice que la cuenta no tiene permiso, en vez de dejar reintentar. */
  leadsErrorCausa?: unknown;
  onReintentarLeads?: () => void;
  leadsReintentando?: boolean;
}

const SIN_DATO = "—";
const MAX_BANDEJA = 6;
const DEMOS_POR_PAGINA = 10;
/** La sección del pipeline: el buscador global (`?buscar=`) lleva a la tabla que está adentro. */
const ID_PIPELINE = "pipeline-de-leads";

const SOMBRA_SA = "shadow-[0_1px_2px_rgba(16,20,40,0.04),0_4px_16px_rgba(16,20,40,0.04)]";

const claseEnlace =
  "font-semibold text-pc-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary";
const claseBoton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary [&>svg]:size-[13px]";
const claseBotonWa =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[color:var(--sa-green)] px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary [&>svg]:size-[13px]";
const claseBotonPrimario =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-transparent bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary";

// ---------------------------------------------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------------------------------------------

/** Una sección: su encabezado del mockup y su contenido, como una región con el mismo nombre. */
function Seccion({
  id,
  numero,
  titulo,
  subtitulo,
  children,
}: {
  /** Para apuntar la sección con `#id` o llevarla a la vista. */
  id?: string;
  numero: ReactNode;
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={titulo} className="min-w-0">
      <SecHead numero={numero} titulo={titulo} subtitulo={subtitulo} />
      {children}
    </section>
  );
}

/** `.card .bd` del mockup sin cabecera: para los bloques que ya tienen su título en la sección. */
function Caja({ children }: { children: ReactNode }) {
  return <div className={cn("min-w-0 rounded-[14px] border border-pc-border bg-pc-card p-2.5", SOMBRA_SA)}>{children}</div>;
}

/** Lo que va donde un dato real no se pudo leer: un guion, nunca un cero ni una lista vacía. */
function SinDato() {
  return <p className="px-1 py-2 text-[13px] text-pc-text-muted">{SIN_DATO}</p>;
}

const textoCanal = (lead: LeadCrm): string => (lead.source ? String(lead.source).replace(/_/g, " ") : SIN_DATO);

/** El instante de un `timestamp` del lead, o `null` si falta o no se entiende. */
function instante(valor: string | null | undefined): number | null {
  if (!valor) return null;
  const t = Date.parse(valor);
  return Number.isNaN(t) ? null : t;
}

/** Fecha de la demo como se dice en el mockup: «Hoy», «Mañana», «Ayer» o el día. Siempre en hora de Lima. */
function textoFechaDemo(fecha: Date): string {
  const dia = hoyLima(fecha);
  const dif = diasEntre(hoyLima(), dia);
  if (dif === 0) return "Hoy";
  if (dif === 1) return "Mañana";
  if (dif === -1) return "Ayer";
  return diaCorto(dia, true);
}

// ---------------------------------------------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------------------------------------------

/** El resumen del CRM tal como lo da el hook: con él se decide qué mostrar mientras llega o si falla. */
type Resumen = ReturnType<typeof usePipelineSummary>;

function KpisAdquisicion({
  resumen,
  demosHoy,
  cargandoLeads,
  leadsError,
}: {
  resumen: Resumen;
  demosHoy: number;
  cargandoLeads: boolean;
  leadsError: boolean;
}) {
  // Sin resumen: el esqueleto mientras llega y, si falló, «—». Nunca un 0 que parezca real (ni un dato viejo tras un fallo).
  const datos = resumen.isError ? undefined : resumen.data;
  const cargandoResumen = !resumen.isError && !datos;
  const estados = datos?.states_count;
  const mesAnterior = datos?.leads_previous_month;
  // Las columnas siguen a los KPIs que se muestran: 3 reales y, con los ejemplos prendidos, 2 más.
  const columnas = ejemplosVisibles() ? "lg:grid-cols-5" : "lg:grid-cols-3";
  return (
    <div className={cn("grid grid-cols-2 gap-3.5", columnas)}>
      <SuperKpi
        label="Sin abordar"
        icono={Flame}
        tono="red"
        loading={cargandoResumen}
        value={estados ? formatNumber(estados.nuevo ?? 0) : SIN_DATO}
        sub={datos ? "requieren acción ya" : undefined}
        definicion="Leads que siguen en «Lead nuevo» en el CRM: todavía nadie los abordó."
      />
      <SuperKpi
        label="Demos hoy"
        icono={CalendarDays}
        tono="amber"
        loading={cargandoLeads}
        value={leadsError ? SIN_DATO : formatNumber(demosHoy)}
        sub={leadsError ? undefined : "agendadas para hoy"}
        definicion="Leads en «Demo agendada» cuya demo es hoy, en hora de Lima."
      />
      <SoloEjemplo>
        <SuperKpi
          label="Pagos web hoy"
          icono={Banknote}
          tono="green"
          value={formatNumber(PAGOS_WEB_HOY_EJEMPLO)}
          sub={<InsigniaEjemplo />}
        />
      </SoloEjemplo>
      <SuperKpi
        label="Leads este mes"
        icono={Users}
        tono="teal"
        loading={cargandoResumen}
        value={datos ? formatNumber(datos.leads_this_month) : SIN_DATO}
        sub={typeof mesAnterior === "number" ? `vs ${formatNumber(mesAnterior)} el mes anterior` : undefined}
        definicion="Leads que entraron al CRM en el mes en curso, contra el mes anterior."
      />
      <SoloEjemplo>
        <SuperKpi
          label="Conversión web"
          icono={TrendingUp}
          tono="blue"
          value={CONVERSION_WEB_EJEMPLO.valor}
          variacion={{ texto: CONVERSION_WEB_EJEMPLO.variacion, sube: true }}
          sub={<InsigniaEjemplo />}
        />
      </SoloEjemplo>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Dashboard de leads
// ---------------------------------------------------------------------------------------------------------------

const ORDEN_ESTADOS = new Map<string, number>(CRM_COMERCIAL_STATES.map((estado, i): [string, number] => [estado, i]));

/** Cada clave de `states_count` en el orden del pipeline (las que el pipeline no conoce, al final). */
function estadosEnOrden(conteo: Record<string, number>): { clave: string; cuenta: number }[] {
  return Object.entries(conteo)
    .filter(([, cuenta]) => typeof cuenta === "number" && Number.isFinite(cuenta))
    .map(([clave, cuenta]) => ({ clave, cuenta }))
    .sort((a, b) => (ORDEN_ESTADOS.get(a.clave) ?? Infinity) - (ORDEN_ESTADOS.get(b.clave) ?? Infinity));
}

function LeadsPorEstado({ resumen }: { resumen: Resumen }) {
  const conteo = resumen.data?.states_count;
  let cuerpo: ReactNode;
  if (resumen.isError) cuerpo = <SinDato />;
  else if (!resumen.data) cuerpo = <PanelSkeleton variant="tabla" label="los leads por estado" />;
  else {
    const filas = estadosEnOrden(conteo ?? {});
    // El ancho de la barra contra el mayor valor es solo visual: nunca se muestra como número.
    const mayor = Math.max(1, ...filas.map((f) => f.cuenta));
    cuerpo =
      filas.length === 0 ? (
        <p className="text-[13px] text-pc-text-muted">Todavía no hay leads.</p>
      ) : (
        <ul className="space-y-2.5">
          {filas.map(({ clave, cuenta }) => (
            <li key={clave} className="flex items-center gap-2.5 text-[12.5px]">
              <span className="w-[130px] shrink-0 text-pc-text">{getStatusLabel(clave)}</span>
              <span aria-hidden="true" className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-pc-border-soft">
                <span className="block h-full rounded-full bg-pc-primary" style={{ width: `${(cuenta / mayor) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right font-bold tabular-nums text-pc-text">{formatNumber(cuenta)}</span>
            </li>
          ))}
        </ul>
      );
  }
  return <Tarjeta titulo="Leads por estado de seguimiento">{cuerpo}</Tarjeta>;
}

function OrigenYCac() {
  const economia = useUnitEconomics(null);
  let cuerpo: ReactNode;
  if (economia.isError) {
    cuerpo = (
      <FranjaFuente
        nombre="unit economics"
        error={economia.error}
        onReintentar={() => void economia.refetch()}
        reintentando={!!economia.isFetching}
      />
    );
  } else if (!economia.data) cuerpo = <PanelSkeleton variant="tabla" label="Origen & CAC" />;
  else cuerpo = <TablaCacPorCanal data={economia.data} />;
  // Como en Unit Economics: de qué mes es la tabla y, si es el mes en curso, que sus nuevos e inversión son parciales.
  const mes = economia.isError ? undefined : economia.data;
  const subtitulo = mes ? (
    <>
      {monthLabel(mes.month)}
      {mes.current && " · Mes en curso: nuevos e inversión son del mes parcial"}
    </>
  ) : undefined;
  return (
    <Tarjeta titulo="Origen & CAC — de dónde vienen" subtitulo={subtitulo}>
      {cuerpo}
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Bandeja
// ---------------------------------------------------------------------------------------------------------------

/** Los leads sin abordar (etapa vacía o «nuevo»), de los más nuevos a los más viejos, hasta `MAX_BANDEJA`. */
function leadsPorAbordar(leads: LeadCrm[]): LeadCrm[] {
  return leads
    .filter((l) => !l.pipeline_stage || l.pipeline_stage === "nuevo")
    .sort((a, b) => (instante(b.created_at) ?? -Infinity) - (instante(a.created_at) ?? -Infinity))
    .slice(0, MAX_BANDEJA);
}

function TarjetaBandeja({ lead, onVer }: { lead: LeadCrm; onVer: (lead: LeadCrm) => void }) {
  const nombre = lead.contact_name || "Sin nombre";
  return (
    <li className={cn("flex min-w-0 flex-col gap-2.5 rounded-[14px] border border-pc-border bg-pc-card p-3.5", SOMBRA_SA)}>
      <div className="flex items-start gap-2.5">
        <AvatarInicial nombre={nombre} id={String(lead.id)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-pc-text">{nombre}</p>
          {lead.business_name && <p className="truncate text-[11.5px] text-pc-text-muted">{lead.business_name}</p>}
        </div>
        <span className="shrink-0 text-[11px] font-semibold text-pc-bad">
          {lead.created_at ? haceTexto(lead.created_at) : SIN_DATO}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-pc-text-muted">
        <Pastilla>{textoCanal(lead)}</Pastilla>
        <span>{lead.phone_whatsapp || SIN_DATO}</span>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <button type="button" title={`Escribir por WhatsApp a ${nombre}`} onClick={todaviaNoDisponible} className={claseBotonWa}>
          <MessageCircle aria-hidden="true" />
          WhatsApp
        </button>
        <button type="button" title={`Agendar una demo con ${nombre}`} onClick={todaviaNoDisponible} className={claseBoton}>
          <CalendarDays aria-hidden="true" />
          Demo
        </button>
        <button type="button" title={`Ver el detalle de ${nombre}`} onClick={() => onVer(lead)} className={claseBoton}>
          <Eye aria-hidden="true" />
          Ver
        </button>
      </div>
    </li>
  );
}

function Bandeja({
  leads,
  cargando,
  error,
  onVer,
}: {
  leads: LeadCrm[];
  cargando: boolean;
  error: boolean;
  onVer: (lead: LeadCrm) => void;
}) {
  if (cargando) return <PanelSkeleton variant="tabla" label="la bandeja" />;
  if (error) return <SinDato />;
  const nuevos = leadsPorAbordar(leads);
  if (nuevos.length === 0) {
    return (
      <Caja>
        <p className="px-1 py-3 text-center text-[13px] text-pc-text-muted">No hay leads sin abordar.</p>
      </Caja>
    );
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {nuevos.map((lead) => (
        <TarjetaBandeja key={lead.id} lead={lead} onVer={onVer} />
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Rendimiento por SDR
// ---------------------------------------------------------------------------------------------------------------

interface FilaSdr {
  ejecutiva: string;
  leads: number;
  cierres: number;
}

const COLUMNAS_SDR: ColumnaTabla<FilaSdr>[] = [
  {
    id: "ejecutiva",
    header: "Ejecutiva",
    align: "left",
    cell: (f) => (
      <span className="flex items-center gap-2">
        <AvatarInicial nombre={f.ejecutiva} id={f.ejecutiva} />
        <span className="font-semibold">{f.ejecutiva}</span>
      </span>
    ),
  },
  { id: "leads", header: "Leads", cell: (f) => formatNumber(f.leads) },
  { id: "cierres", header: "Cierres", cell: (f) => <span className="font-bold text-pc-ok">{formatNumber(f.cierres)}</span> },
];

/** Ejecutiva, Leads y Cierres tal como llegan en `salesperson_breakdown`. Sin efectividad, demos ni CPL: la ruta no los manda. */
function RendimientoSdr({ resumen }: { resumen: Resumen }) {
  if (resumen.isError) return <SinDato />;
  if (!resumen.data) return <PanelSkeleton variant="tabla" label="el rendimiento por SDR" />;
  const filas: FilaSdr[] = (resumen.data.salesperson_breakdown ?? []).map((s) => ({
    ejecutiva: s.salesperson,
    leads: s.managed_leads,
    cierres: s.closed_leads,
  }));
  return (
    <AdminTable
      caption="Rendimiento por SDR"
      rows={filas}
      getRowKey={(f) => f.ejecutiva}
      columns={COLUMNAS_SDR}
      ordenable={false}
      emptyMessage="No hay datos de vendedores asignados aún."
    />
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Demos agendadas
// ---------------------------------------------------------------------------------------------------------------

type EtapaDemo = "todas" | "demo_agendada" | "demo_realizada" | "cerrado" | "perdido";

const CHIPS_DEMOS: { id: EtapaDemo; texto: string }[] = [
  { id: "todas", texto: "Todas" },
  { id: "demo_agendada", texto: "Agendadas" },
  { id: "demo_realizada", texto: "Realizadas" },
  { id: "cerrado", texto: "Cerradas" },
  { id: "perdido", texto: "Perdidas" },
];

interface FilaDemo {
  lead: LeadCrm;
  fecha: Date;
}

/**
 * Los leads con `next_demo_date`: primero los que todavía vienen, del más cercano al más lejano, y después los que ya
 * pasaron, del más reciente al más viejo.
 */
function demosEnOrden(leads: LeadCrm[]): FilaDemo[] {
  const ahora = Date.now();
  const filas: FilaDemo[] = [];
  for (const lead of leads) {
    const t = instante(lead.next_demo_date);
    if (t !== null) filas.push({ lead, fecha: new Date(t) });
  }
  const vienen = filas.filter((f) => f.fecha.getTime() >= ahora).sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
  const pasadas = filas.filter((f) => f.fecha.getTime() < ahora).sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  return [...vienen, ...pasadas];
}

function columnasDemos(onVer: (lead: LeadCrm) => void): ColumnaTabla<FilaDemo>[] {
  return [
    {
      id: "negocio",
      header: "Negocio",
      align: "left",
      cell: ({ lead }) => {
        const principal = lead.business_name || lead.contact_name || "Sin nombre";
        return (
          <span className="flex items-center gap-2">
            <AvatarInicial nombre={principal} id={String(lead.id)} />
            <span className="min-w-0">
              <span className="block font-semibold">{principal}</span>
              {lead.business_name && lead.contact_name && (
                <span className="block text-[11px] font-normal text-pc-text-muted">{lead.contact_name}</span>
              )}
            </span>
          </span>
        );
      },
    },
    { id: "fecha", header: "Fecha", align: "left", cell: (f) => textoFechaDemo(f.fecha) },
    { id: "hora", header: "Hora", align: "left", cell: (f) => horaLima(f.fecha) },
    {
      id: "responsable",
      header: "Responsable",
      align: "left",
      cell: ({ lead }) => <span className="text-pc-text-muted">{lead.assigned_to || SIN_DATO}</span>,
    },
    { id: "canal", header: "Canal", align: "left", cell: ({ lead }) => <Pastilla>{textoCanal(lead)}</Pastilla> },
    { id: "etapa", header: "Etapa", align: "left", cell: ({ lead }) => <StatusBadge status={lead.pipeline_stage || "nuevo"} /> },
    {
      id: "ver",
      header: <span className="sr-only">Acciones</span>,
      cell: ({ lead }) => (
        <button
          type="button"
          title={`Ver el detalle de ${lead.business_name || lead.contact_name || "este lead"}`}
          onClick={() => onVer(lead)}
          className={claseBoton}
        >
          <Eye aria-hidden="true" />
          Ver
        </button>
      ),
    },
  ];
}

function DemosAgendadas({
  leads,
  cargando,
  error,
  onVer,
}: {
  leads: LeadCrm[];
  cargando: boolean;
  error: boolean;
  onVer: (lead: LeadCrm) => void;
}) {
  const [etapa, setEtapa] = useState<EtapaDemo>("todas");
  if (cargando) return <PanelSkeleton variant="tabla" label="las demos agendadas" />;
  if (error) return <SinDato />;
  const todas = demosEnOrden(leads);
  const filas = etapa === "todas" ? todas : todas.filter((f) => f.lead.pipeline_stage === etapa);
  return (
    <Caja>
      <div role="group" aria-label="Etapa de la demo" className="mb-2.5 flex flex-wrap gap-1">
        {CHIPS_DEMOS.map((chip) => {
          const activo = etapa === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={activo}
              onClick={() => setEtapa(chip.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
                activo ? "border-pc-primary bg-pc-primary text-white" : "border-pc-border bg-pc-card text-pc-text hover:border-pc-primary",
              )}
            >
              {chip.texto}
            </button>
          );
        })}
      </div>
      <AdminTable
        caption="Demos agendadas"
        rows={filas}
        getRowKey={(f) => String(f.lead.id)}
        columns={columnasDemos(onVer)}
        ordenable={false}
        pageSize={DEMOS_POR_PAGINA}
        itemName="demos"
        emptyMessage={etapa === "todas" ? "Todavía no hay demos agendadas." : "Sin demos en esta etapa."}
      />
    </Caja>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Pagos web (self-serve) — todo de ejemplo
// ---------------------------------------------------------------------------------------------------------------

const COLUMNAS_PAGOS: ColumnaTabla<PagoWebEjemplo>[] = [
  {
    id: "negocio",
    header: "Negocio",
    align: "left",
    cell: (p) => (
      <span className="flex items-center gap-2">
        <AvatarInicial nombre={p.negocio} id={p.negocio} />
        <span className="font-semibold">{p.negocio}</span>
      </span>
    ),
  },
  { id: "plan", header: "Plan", align: "left", cell: (p) => <Pastilla tono="teal">{p.plan}</Pastilla> },
  { id: "monto", header: "Monto", align: "left", cell: (p) => <span className="font-bold">{formatSoles(p.monto)}</span> },
  { id: "pago", header: "Pagó", align: "left", cell: (p) => <span className="text-pc-text-muted">{p.pago}</span> },
  {
    id: "estado",
    header: "Estado onboarding",
    align: "left",
    cell: (p) => <Pastilla tono={ONBOARDING_EJEMPLO[p.estado].tono}>{ONBOARDING_EJEMPLO[p.estado].texto}</Pastilla>,
  },
  {
    id: "pasar",
    header: <span className="sr-only">Acciones</span>,
    cell: () => (
      <button type="button" onClick={todaviaNoDisponible} className={claseBotonPrimario}>
        Pasar a Empresa
      </button>
    ),
  },
];

/** Una sección que es toda de ejemplo: con `off` queda su encabezado y la tarjeta «Próximamente». */
function PagosWeb() {
  const titulo = "Pagos web (self-serve)";
  const numero = <Banknote aria-hidden="true" />;
  const subtitulo = "Clientes que pagaron solos por web — confirma y pasan a Empresas";
  if (!ejemplosVisibles()) {
    return (
      <div className="min-w-0">
        <SecHead numero={numero} titulo={titulo} subtitulo={subtitulo} />
        <Proximamente titulo={titulo} />
      </div>
    );
  }
  return (
    <Seccion numero={numero} titulo={titulo} subtitulo={subtitulo}>
      <Tarjeta titulo="Pagos recibidos" insignia={<InsigniaEjemplo />}>
        <AdminTable
          caption="Pagos web de ejemplo"
          rows={[...PAGOS_WEB_EJEMPLO]}
          getRowKey={(p) => String(p.id)}
          columns={COLUMNAS_PAGOS}
          ordenable={false}
        />
      </Tarjeta>
    </Seccion>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// La vista
// ---------------------------------------------------------------------------------------------------------------

export function AdquisicionView({
  leads,
  plans,
  token,
  auth,
  isLoading = false,
  leadsError = false,
  leadsErrorCausa,
  onReintentarLeads,
  leadsReintentando = false,
}: AdquisicionViewProps) {
  const resumen = usePipelineSummary(token);
  const [leadAbierto, setLeadAbierto] = useState<LeadCrm | null>(null);
  const lista = leads as LeadCrm[];
  const hoy = hoyLima();
  // «Demos hoy»: las demos agendadas cuyo día, en Lima, es hoy.
  const demosHoy = lista.filter((l) => {
    const t = l.pipeline_stage === "demo_agendada" ? instante(l.next_demo_date) : null;
    return t !== null && hoyLima(new Date(t)) === hoy;
  }).length;
  // Sin sesión todavía (sin token) los leads no se pidieron: esperan, no «no hay ninguno».
  const cargandoLeads = (isLoading || !token) && !leadsError;

  // El buscador de la barra superior lleva a `/superadmin/crm?buscar=<nombre>` y la tabla que lo aplica es la del pipeline,
  // más abajo: una sola vez, cuando los leads ya no están cargando (antes, la bandeja de arriba crecería y la sacaría de la
  // vista), se baja hasta esa sección.
  // Se recuerda la última búsqueda a la que ya se bajó (no un sí/no): una `?buscar=` nueva en la misma página vuelve a bajar.
  const buscar = useSearchParams()?.get("buscar") || null;
  const yaBajoA = useRef<string | null>(null);
  useEffect(() => {
    if (!buscar) {
      yaBajoA.current = null;
      return;
    }
    if (cargandoLeads || yaBajoA.current === buscar) return;
    const seccion = document.getElementById(ID_PIPELINE);
    // jsdom no trae `scrollIntoView`.
    if (seccion && typeof seccion.scrollIntoView === "function") {
      seccion.scrollIntoView({ behavior: "smooth", block: "start" });
      yaBajoA.current = buscar;
    }
  }, [buscar, cargandoLeads]);

  return (
    <div className="min-w-0">
      <div
        role="note"
        className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-pc-border bg-pc-primary-soft px-4 py-[11px] text-[12.5px] text-pc-text"
      >
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-pc-primary" />
        <span>Esto no son tus empresas activas: son los leads y pagos que llegan por la web.</span>
        <Link href="/superadmin/clientes" className={claseEnlace}>
          Ver Empresas <span aria-hidden="true">→</span>
        </Link>
      </div>

      {(resumen.isError || leadsError) && (
        <div className="mb-4 space-y-2">
          {resumen.isError && (
            <FranjaFuente
              nombre="el resumen del CRM"
              error={resumen.error}
              onReintentar={() => void resumen.refetch()}
              reintentando={!!resumen.isFetching}
            />
          )}
          {leadsError && (
            <FranjaFuente
              nombre="la lista de leads"
              error={leadsErrorCausa}
              onReintentar={() => onReintentarLeads?.()}
              reintentando={leadsReintentando}
            />
          )}
        </div>
      )}

      <KpisAdquisicion resumen={resumen} demosHoy={demosHoy} cargandoLeads={cargandoLeads} leadsError={leadsError} />

      <Seccion numero={<Activity aria-hidden="true" />} titulo="Dashboard de leads" subtitulo="Estado de seguimiento y CAC por origen">
        <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
          <LeadsPorEstado resumen={resumen} />
          <OrigenYCac />
        </div>
      </Seccion>

      <Seccion numero={<Flame aria-hidden="true" />} titulo="Bandeja — abordar ahora" subtitulo="Lo más reciente que entró por web">
        <Bandeja leads={lista} cargando={cargandoLeads} error={leadsError} onVer={setLeadAbierto} />
      </Seccion>

      <Seccion numero={<Users aria-hidden="true" />} titulo="Rendimiento por SDR" subtitulo="Captación y cierres del equipo">
        <Caja>
          <RendimientoSdr resumen={resumen} />
        </Caja>
      </Seccion>

      <Seccion id={ID_PIPELINE} numero={<Target aria-hidden="true" />} titulo="Pipeline de Leads Web">
        <CrmPipelineView leads={leads} token={token} isLoading={isLoading} auth={auth} plans={plans} cabecera={false} />
      </Seccion>

      <Seccion
        numero={<CalendarDays aria-hidden="true" />}
        titulo="Demos agendadas"
        subtitulo="Resultado de cada demo · desde aquí se activa el negocio"
      >
        <DemosAgendadas leads={lista} cargando={cargandoLeads} error={leadsError} onVer={setLeadAbierto} />
      </Seccion>

      <PagosWeb />

      <LeadDetailsModal isOpen={leadAbierto !== null} onClose={() => setLeadAbierto(null)} lead={leadAbierto} token={token} />
    </div>
  );
}
