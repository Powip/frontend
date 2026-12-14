"use client";

import { CalendarDays, Download, Users } from "lucide-react";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useAvisosPanel } from "@/hooks/useAvisosPanel";
import { usePipelineSummary } from "@/hooks/usePipelineSummary";
import {
  useActivacion,
  useAdminInsights,
  useAdminOverview,
  useMonitor,
  useServicios,
  useSuperadminCompanies,
} from "@/hooks/useSuperadminData";
import { exportarEmpresas } from "@/lib/superadmin/exportarEmpresas";
import { hoyLima } from "@/lib/superadmin/fechas";
import { blockProblem } from "@/lib/superadmin/model";
import { rangoDelMes } from "@/lib/superadmin/panel";
import type { FuenteInsights } from "@/lib/superadmin/types";
import { CanalesDeLaRed } from "./CanalesDeLaRed";
import {
  ActividadEjemplo,
  AlertasImportantes,
  CobranzaYCierre,
  ComposicionClientes,
  EmbudoComercial,
  IngresoNuevoRecurrente,
  InfraestructuraEjemplo,
  KpisEjemplo,
  KpisNegocio,
  ListaCentroDeAccion,
  MovimientoPorMes,
  ProductoEjemplo,
  RiesgoEjemplo,
  RiesgoReal,
  SaludPlataforma,
  SeccionDashboard,
  SeccionEjemplo,
  SoporteEjemplo,
  TablaEmpresas,
  Tendencias,
} from "./dashboard/BloquesDashboard";
import { Bloque, SecHead } from "./ui";

// FEAT-37 — Dashboard (antes «Resumen»; T6-2a: los bloques del `buildDashboard` del mockup). Lo real sale de
// `admin/overview`, `admin/insights`, el monitor de integraciones, los servicios de Powip, la cola de Activación, el resumen
// del CRM y las empresas (cuestionario); lo que Powip todavía no mide va de ejemplo con su insignia. El Centro de Acción es
// la lista de «Qué atender hoy»: desde T5-1 los avisos llegan armados en `alerts` de `admin/insights`; el navegador solo
// suma el de servicios de Powip caídos (D5-4) y, desde T5-3, «N altas fuera de plazo» (`outOfTime` de la cola de
// Activación, con enlace a Altas filtrada). Lo de hoy que el mockup no tiene («Cobranza y cierre» y «Movimiento por mes»)
// va al final (§11.3).

/** Cómo se nombra cada fuente que el backend no pudo leer, y qué se pierde sin ella. */
const FUENTES: Record<FuenteInsights, { nombre: string; soloRiesgo?: boolean; riesgo?: boolean }> = {
  subscriptions: { nombre: "suscripciones" },
  companies: { nombre: "empresas" },
  users: { nombre: "usuarios", riesgo: true },
  usage: { nombre: "uso", riesgo: true },
  sunat: { nombre: "comprobantes de SUNAT", soloRiesgo: true },
  sunatProblems: { nombre: "problemas de SUNAT" },
  integrations: { nombre: "integraciones" },
};
/** Las fuentes con las que el servidor arma las filas de Clientes: sin ellas, una lista vacía no dice «no hay empresas». */
const FUENTES_DE_FILAS: FuenteInsights[] = ["subscriptions", "companies"];
const NOTA_RIESGO = "el aviso de riesgo cuenta sin esa regla";
const SE_PIERDEN = "los avisos que dependen de eso no se muestran";

/** Una fuente que no llegó: una consulta caída (con su permiso) o una fuente que el backend marcó en ERROR. */
interface Caida {
  clave: string;
  nombre: string;
  consecuencia: string;
  /** Además de sus avisos, el de riesgo cuenta sin la regla que la usa. */
  riesgo: boolean;
  permiso: boolean;
  refetch: () => unknown;
}

const BOTON_PRIMARIO =
  "inline-flex items-center gap-1.5 rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50";

export function ResumenView({ now }: { now?: Date } = {}) {
  const ahora = now ?? new Date();
  const { auth } = useAuth();
  const overview = useAdminOverview();
  const insights = useAdminInsights();
  // No es una fuente crítica del Dashboard: si no llega, el aviso de servicios caídos no sale (y se dice).
  const servicios = useServicios();
  // T5-3: «N altas fuera de plazo» sale de la cola de Activación (`outOfTime`). Tampoco es crítica.
  const activacion = useActivacion();
  const monitor = useMonitor();
  const pipeline = usePipelineSummary(auth?.accessToken);
  const companies = useSuperadminCompanies();

  // La lista vive en `useAvisosPanel` (la comparten el menú lateral y la campana); acá se siguen leyendo las tres consultas
  // para las franjas de error y el estado «cargando» de abajo (react-query las comparte: no se piden dos veces).
  const { avisos, esperando, incompleto } = useAvisosPanel();

  const [exportando, setExportando] = useState(false);
  // El mismo Excel que el «Exportar» de Empresas, sin filtros; con las empresas que ya se leyeron (para el teléfono).
  const exportar = async () => {
    setExportando(true);
    try {
      await exportarEmpresas({}, { empresas: companies.data });
    } finally {
      setExportando(false);
    }
  };

  const caidos: Caida[] = [];
  if (insights.isError)
    caidos.push({
      clave: "insights",
      nombre: "clientes y suscripciones",
      consecuencia: SE_PIERDEN,
      riesgo: false,
      permiso: blockProblem(insights.error) === "permiso",
      refetch: insights.refetch,
    });
  for (const [fuente, estado] of Object.entries(insights.data?.sources ?? {}) as [FuenteInsights, string][]) {
    const f = FUENTES[fuente];
    if (estado !== "ERROR" || !f) continue;
    caidos.push({
      clave: fuente,
      nombre: f.nombre,
      consecuencia: f.soloRiesgo ? NOTA_RIESGO : SE_PIERDEN,
      riesgo: !!f.riesgo,
      permiso: false,
      refetch: insights.refetch,
    });
  }
  if (servicios.isError)
    caidos.push({
      clave: "servicios",
      nombre: "servicios de Powip",
      consecuencia: SE_PIERDEN,
      riesgo: false,
      permiso: blockProblem(servicios.error) === "permiso",
      refetch: servicios.refetch,
    });
  if (activacion.isError)
    caidos.push({
      clave: "activacion",
      nombre: "la cola de Activación",
      consecuencia: "el aviso de altas fuera de plazo no se muestra",
      riesgo: false,
      permiso: blockProblem(activacion.error) === "permiso",
      refetch: activacion.refetch,
    });

  // Sin un estado «cargando» por regla: mientras insights no llega, esqueleto. Tampoco se afirma «Nada pendiente»
  // mientras los servicios todavía no respondieron.
  const cargandoAvisos =
    (insights.data === undefined && !insights.isError) ||
    (avisos.length === 0 && servicios.data === undefined && !servicios.isError) ||
    (avisos.length === 0 && activacion.data === undefined && !activacion.isError);

  return (
    <div className="min-w-0">
      {/* 1. Business Overview: el mes en curso, sin selector, como el mockup. */}
      <SecHead numero={1} titulo="Business Overview" primero>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text">
          <CalendarDays aria-hidden="true" className="size-3.5 text-pc-text-muted" />
          {rangoDelMes(overview.data?.today ?? hoyLima(ahora))}
        </span>
        <button
          type="button"
          onClick={() => void exportar()}
          disabled={exportando}
          title={exportando ? "Armando el Excel con todas las empresas…" : "Excel de empresas"}
          className={BOTON_PRIMARIO}
        >
          <Download aria-hidden="true" className="size-3.5" />
          Exportar
        </button>
      </SecHead>
      <Bloque query={overview} nombre="suscripciones" variante="kpis">
        {(data) => <KpisNegocio overview={data} />}
      </Bloque>
      <KpisEjemplo />

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr_1.15fr]">
        {overview.data && <Tendencias overview={overview.data} />}
        <AlertasImportantes avisos={avisos} esperando={esperando} incompleto={incompleto} />
      </div>

      {overview.data && (
        <>
          <SecHead numero={<Users aria-hidden="true" />} titulo="Composición de clientes" subtitulo="Nuevos, recurrentes y el resto de tu base" />
          <div className="grid gap-4 lg:grid-cols-2">
            <ComposicionClientes overview={overview.data} enRiesgo={insights.data?.filterCounts["en-riesgo"]} />
            <IngresoNuevoRecurrente overview={overview.data} />
          </div>
        </>
      )}

      <div className="mt-[26px] grid gap-4 lg:grid-cols-[1fr_1fr_1.3fr]">
        <SeccionDashboard numero={2} titulo="Salud de la Plataforma">
          <Bloque query={monitor} nombre="el monitor de integraciones">
            {(data) => <SaludPlataforma monitor={data.monitor} servicios={servicios} />}
          </Bloque>
          <InfraestructuraEjemplo />
        </SeccionDashboard>
        <SeccionEjemplo numero={3} titulo="Actividad en tiempo real">
          <ActividadEjemplo />
        </SeccionEjemplo>
        <SeccionDashboard numero={4} titulo="Clientes (Empresas)" accion={{ texto: "Ver todos", href: "/superadmin/clientes" }}>
          <Bloque query={insights} nombre="clientes y suscripciones">
            {(data) => (
              <TablaEmpresas
                rows={data.rows.slice(0, 6)}
                now={ahora}
                faltan={FUENTES_DE_FILAS.filter((f) => data.sources[f] === "ERROR").map((f) => FUENTES[f].nombre)}
                onReintentar={() => void insights.refetch()}
                reintentando={insights.isFetching}
              />
            )}
          </Bloque>
        </SeccionDashboard>
      </div>

      <div className="mt-[26px] grid gap-4 lg:grid-cols-3">
        <SeccionDashboard numero={5} titulo="Clientes en Riesgo" accion={{ texto: "Ver todos", href: "/superadmin/clientes?filtro=en-riesgo" }}>
          <Bloque query={insights} nombre="clientes y suscripciones">
            {(data) => <RiesgoReal data={data} />}
          </Bloque>
          <RiesgoEjemplo />
        </SeccionDashboard>
        <SeccionDashboard numero={6} titulo="Embudo Comercial">
          <EmbudoComercial pipeline={pipeline} activacion={activacion} />
        </SeccionDashboard>
        <SeccionEjemplo numero={7} titulo="KPIs de Producto">
          <ProductoEjemplo />
        </SeccionEjemplo>
      </div>

      <div className="mt-[26px] grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        <SeccionEjemplo numero={8} titulo="Soporte & Experiencia">
          <SoporteEjemplo />
        </SeccionEjemplo>

        {/* El ancla del menú lateral («Centro de Acción: N tareas pendientes») y de «Ver todas» de Alertas importantes. */}
        <section id="centro-de-accion" aria-label="Centro de Acción" className="min-w-0 scroll-mt-20">
          <SecHead numero="★" titulo="Centro de Acción" primero />
          <div className="rounded-[14px] border border-pc-border bg-pc-card p-4">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">Qué atender hoy</h3>
            {cargandoAvisos ? (
              <div className="mt-3 space-y-2" role="status" aria-label="Cargando avisos">
                <Skeleton className="h-5 w-80 max-w-full" />
                <Skeleton className="h-5 w-64 max-w-full" />
              </div>
            ) : avisos.length === 0 ? (
              <p className="mt-3 text-pc-text-muted">{caidos.length > 0 ? "Sin avisos con los datos que llegaron" : "Nada pendiente"}</p>
            ) : (
              <ListaCentroDeAccion avisos={avisos} />
            )}
            {caidos.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-pc-border-soft pt-3 text-[12px] text-pc-bad">
                {caidos.map((c) => (
                  <li key={c.clave} className="flex flex-wrap items-center gap-2">
                    {c.permiso ? (
                      <span>
                        Tu cuenta no tiene permiso para ver {c.nombre}: {c.consecuencia}.
                      </span>
                    ) : (
                      <>
                        <span>
                          No se pudo leer {c.nombre}: {c.consecuencia}.
                        </span>
                        <button
                          type="button"
                          onClick={() => void c.refetch()}
                          className="font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
                        >
                          Reintentar
                        </button>
                      </>
                    )}
                    {c.riesgo && <span>El aviso de riesgo cuenta sin esa regla.</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <SeccionDashboard
        numero={9}
        titulo="Canales de venta de la red"
        subtitulo="Por dónde venden tus negocios — para decidir integraciones"
        accion={{ texto: "Ver detalle", href: "/superadmin/oportunidades" }}
        primero={false}
      >
        <CanalesDeLaRed />
      </SeccionDashboard>

      {overview.data && (
        <>
          <CobranzaYCierre overview={overview.data} />
          <MovimientoPorMes overview={overview.data} />
        </>
      )}
    </div>
  );
}
