"use client";

import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import type { Campana, MiembroResumen, MiResumen } from "@/services/equipoService";
import { getMiResumen } from "@/services/equipoService";
import { avanceCampana, Premio } from "./CampanasScreen";
import { MiComision } from "./comp/MiComision";
import {
  Avatar,
  Barra,
  EQUIPO_KEYS,
  EquipoFrame,
  errorTexto,
  Kpi,
  PeriodoSelect,
  Posicion,
  periodoActual,
  Seccion,
  SubTabs,
  usePersonasEmpresa,
  Vacio,
} from "./EquipoUi";
import {
  AREA_LABEL,
  autorTexto,
  comparaHoyAyer,
  ESTADO_META,
  FUNCIONES,
  formatDia,
  formatMetrica,
  formatNumero,
  formatPct,
  formatPeriodo,
  formatSoles,
  METRICA_CORTA,
  METRICA_LABEL,
  type PersonaEmpresa,
} from "./equipoFormat";
import { cuandoTexto, NOTA_TIPO } from "./NotasScreen";

type SeccionId = "metas" | "campanas" | "comisiones" | "perfil";
const SUB: Record<SeccionId, Array<{ id: string; label: string }>> = {
  metas: [
    { id: "hoy", label: "Hoy" },
    { id: "semana", label: "Esta semana" },
    { id: "mes", label: "Mes completo" },
    { id: "ranking", label: "Ranking" },
  ],
  campanas: [
    { id: "activas", label: "Activas" },
    { id: "historial", label: "Historial" },
  ],
  comisiones: [
    { id: "actual", label: "Período actual" },
    { id: "historial", label: "Historial" },
  ],
  perfil: [
    { id: "perfil", label: "Perfil" },
    { id: "funciones", label: "Funciones" },
  ],
};

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export function MiRendimientoScreen() {
  const params = useSearchParams();
  const [periodo, setPeriodo] = useState(periodoActual);
  const [seccion, setSeccion] = useState<SeccionId>("metas");
  const [sub, setSub] = useState("hoy");
  return (
    <EquipoFrame
      titulo="Mi rendimiento"
      descripcion="Tus metas, campañas y comisiones con tus pedidos reales."
      acciones={<PeriodoSelect value={periodo} onChange={setPeriodo} />}
    >
      {(acceso) => {
        // El administrador puede ver la pantalla de una colaboradora con ?userId=…
        const userId = acceso.esAdmin ? (params.get("userId") ?? undefined) : undefined;
        return (
          <Contenido
            userId={userId}
            periodo={periodo}
            seccion={seccion}
            sub={sub}
            onSeccion={(s) => {
              setSeccion(s);
              setSub(SUB[s][0].id);
            }}
            onSub={setSub}
            esAdmin={acceso.esAdmin}
          />
        );
      }}
    </EquipoFrame>
  );
}

function Contenido({
  userId,
  periodo,
  seccion,
  sub,
  onSeccion,
  onSub,
  esAdmin,
}: {
  userId?: string;
  periodo: string;
  seccion: SeccionId;
  sub: string;
  onSeccion: (s: SeccionId) => void;
  onSub: (s: string) => void;
  esAdmin: boolean;
}) {
  const datos = useQuery({
    queryKey: EQUIPO_KEYS.miResumen(userId, periodo),
    queryFn: () => getMiResumen({ userId, periodo }),
  });
  const personas = usePersonasEmpresa(esAdmin);

  if (datos.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (datos.isError || !datos.data)
    return <Vacio texto={errorTexto(datos.error, "No se pudo leer tu rendimiento.")} />;
  const d = datos.data;

  return (
    <div className="space-y-4">
      {esAdmin && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-semibold text-primary">Vista previa como:</span>
          <Link
            href="/equipo/mi-rendimiento"
            className={cn(
              "rounded-full border px-2 py-0.5",
              !userId ? "border-primary bg-primary text-primary-foreground" : "bg-background",
            )}
          >
            Yo
          </Link>
          {(personas.data ?? [])
            .filter((p) => p.activo)
            .slice(0, 12)
            .map((p) => (
              <Link
                key={p.userId}
                href={`/equipo/mi-rendimiento?userId=${encodeURIComponent(p.userId)}`}
                className={cn(
                  "rounded-full border px-2 py-0.5",
                  userId === p.userId
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background",
                )}
              >
                {p.nombre.split(" ")[0]}
              </Link>
            ))}
        </div>
      )}
      <Hero
        d={d}
        nombre={(personas.data ?? []).find((p) => p.userId === d.yo.userId)?.nombre ?? d.yo.nombre}
        personas={personas.data}
      />
      <div className="flex flex-wrap items-center gap-3">
        <SubTabs
          value={seccion}
          onChange={onSeccion}
          items={[
            { id: "metas", label: "⭐ Mis metas" },
            { id: "campanas", label: "🏆 Mis campañas" },
            { id: "comisiones", label: "💰 Comisiones" },
            { id: "perfil", label: "👤 Mi perfil" },
          ]}
        />
        <SubTabs value={sub} onChange={onSub} items={SUB[seccion]} />
      </div>
      {seccion === "metas" && !d.yo.cuotasActivas ? (
        <Vacio texto="Tu administrador no activó cuotas para tu cuenta." />
      ) : (
        <>
          {seccion === "metas" && sub === "hoy" && <MetasHoy d={d} />}
          {seccion === "metas" && sub === "semana" && <MetasSemana d={d} />}
          {seccion === "metas" && sub === "mes" && <MetasMes d={d} />}
          {seccion === "metas" && sub === "ranking" && <Ranking d={d} />}
        </>
      )}
      {seccion === "campanas" && (
        <MisCampanas
          campanas={d.campanas.filter((c) =>
            sub === "activas" ? c.estado !== "historial" : c.estado === "historial",
          )}
          yo={d.yo.userId}
          historial={sub === "historial"}
        />
      )}
      {seccion === "comisiones" && <Comisiones d={d} historial={sub === "historial"} userId={userId} />}
      {seccion === "perfil" && (
        <Perfil
          yo={d.yo}
          funciones={sub === "funciones"}
          email={(personas.data ?? []).find((p) => p.userId === d.yo.userId)?.email ?? null}
        />
      )}
    </div>
  );
}

function Hero({
  d,
  nombre,
  personas,
}: {
  d: MiResumen;
  nombre: string;
  personas?: PersonaEmpresa[];
}) {
  const yo = d.yo;
  const m = yo.metricaPrincipal;
  const meta = yo.metas[m];
  const estado = ESTADO_META[yo.estado];
  const proyectado =
    yo.proyeccion !== null && meta ? Math.round((yo.proyeccion / 100) * meta) : null;
  const notaMeta = d.notas.find((n) => n.kind === "nota_meta");
  return (
    <>
      <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
        <Avatar nombre={nombre} size={46} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-montserrat text-lg font-bold">{nombre}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge variant="tag">{yo.rol ?? AREA_LABEL[yo.area]}</Badge>
            {yo.cuotasActivas && meta ? (
              <Badge variant={estado.variant}>
                {estado.label}
                {proyectado !== null
                  ? ` — proyecta ${formatMetrica(m, proyectado)}, meta es ${formatMetrica(m, meta)}`
                  : ""}
              </Badge>
            ) : null}
            <span className="text-[11px] text-muted-foreground">{formatPeriodo(d.periodo)}</span>
            {d.previsualizando && <Badge variant="outline">Vista previa del admin</Badge>}
          </div>
        </div>
        <div className="text-right">
          <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
            Avance mes
          </p>
          <p
            className={cn(
              "font-montserrat text-2xl font-bold",
              yo.estado === "en_riesgo"
                ? "text-red-600"
                : yo.estado === "atencion"
                  ? "text-yellow-600"
                  : "text-primary",
            )}
          >
            {formatPct(yo.avance)}
          </p>
        </div>
      </div>
      {notaMeta && (
        <div className="flex gap-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
          📝
          <span>
            <strong>Nota del admin:</strong> {notaMeta.message}
          </span>
        </div>
      )}
      {d.notas
        .filter((n) => n.kind !== "nota_meta")
        .slice(0, 3)
        .map((n) => (
          <div
            key={n.id}
            className={cn(
              "flex gap-2 rounded-lg border px-3 py-2 text-xs",
              n.kind === "alerta"
                ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100"
                : "border-primary/30 bg-primary/5",
            )}
          >
            <span>{NOTA_TIPO[n.kind].icono}</span>
            <span className="flex-1">
              <strong>{autorTexto(n.createdByName, personas)}:</strong> {n.message}
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {cuandoTexto(n.createdAt)}
            </span>
          </div>
        ))}
    </>
  );
}

function AvisoRiesgo({ yo }: { yo: MiembroResumen }) {
  const m = yo.metricaPrincipal;
  const meta = yo.metas[m];
  if (!meta || yo.proyeccion === null || yo.proyeccion >= 100) return null;
  const proyectado = Math.round((yo.proyeccion / 100) * meta);
  return (
    <div className="flex gap-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs font-bold text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
      ⚠ Proyectas {formatMetrica(m, proyectado)} {METRICA_CORTA[m]}. Te faltan{" "}
      {formatMetrica(m, Math.max(0, meta - yo.mes[m]))} para tu meta de {formatMetrica(m, meta)}.
    </div>
  );
}

function MetasHoy({ d }: { d: MiResumen }) {
  const yo = d.yo;
  const m = yo.metricaPrincipal;
  const fila = (clave: "pedidos" | "facturacion" | "upsell" | "confirmaciones", label: string) => {
    const c = comparaHoyAyer({ hoy: yo.hoy, ayer: yo.ayer, metricaPrincipal: clave });
    return (
      <Kpi
        key={clave}
        label={label}
        valor={formatMetrica(clave, yo.hoy[clave])}
        tono={c.tono === "sube" ? "ok" : c.tono === "baja" ? "bad" : "default"}
        detalle={`${c.tono === "igual" ? "= igual que ayer" : `${c.texto} vs ayer`} (${formatMetrica(clave, yo.ayer[clave])})`}
      />
    );
  };
  return (
    <div className="space-y-4">
      <AvisoRiesgo yo={yo} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fila("pedidos", "Pedidos hoy")}
        {fila("facturacion", "Facturación hoy")}
        {fila("upsell", "Upsell hoy")}
        {fila("confirmaciones", "Confirmaciones hoy")}
      </div>
      <Seccion titulo="Ritmo diario — lo que necesitas hoy">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              [
                "Necesitas por día",
                yo.necesitaPorDia !== null ? formatMetrica(m, yo.necesitaPorDia) : "—",
                `${METRICA_CORTA[m]} para llegar`,
                "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300",
              ],
              [
                "Tu promedio",
                formatMetrica(m, yo.promedioDiario),
                `${METRICA_CORTA[m]} / día`,
                "border-yellow-200 bg-yellow-50 text-yellow-700 dark:border-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-300",
              ],
              [
                "Llevas hoy",
                formatMetrica(m, yo.hoy[m]),
                yo.necesitaPorDia
                  ? `de ${formatMetrica(m, yo.necesitaPorDia)} necesarios`
                  : METRICA_CORTA[m],
                "border-primary/30 bg-primary/5 text-primary",
              ],
              [
                "Comisión estimada",
                yo.comisionesActivas ? formatSoles(yo.comision.monto) : "—",
                yo.comisionAprobada
                  ? "aprobada"
                  : yo.comisionesActivas
                    ? "pendiente de aprobación"
                    : "sin comisión",
                "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-300",
              ],
            ] as Array<[string, string, string, string]>
          ).map(([l, v, s, c]) => (
            <div key={l} className={cn("rounded-lg border p-3 text-center", c)}>
              <p className="text-[9px] font-bold uppercase tracking-wide">{l}</p>
              <p className="font-montserrat text-xl font-bold">{v}</p>
              <p className="text-[10px] font-semibold">{s}</p>
            </div>
          ))}
        </div>
      </Seccion>
    </div>
  );
}

function MetasSemana({ d }: { d: MiResumen }) {
  const m = d.semana.metrica;
  const dias = d.semana.dias;
  const esta = dias.reduce((s, x) => s + (x.actual ?? 0), 0);
  const pasada = dias.reduce((s, x) => s + x.anterior, 0);
  const max = Math.max(1, ...dias.map((x) => Math.max(x.actual ?? 0, x.anterior)));
  const cambio = pasada ? Math.round(((esta - pasada) / pasada) * 100) : null;
  const conDato = dias.filter((x) => x.actual !== null);
  const mejor = conDato.reduce<(typeof dias)[number] | null>(
    (a, x) => (!a || (x.actual ?? 0) > (a.actual ?? 0) ? x : a),
    null,
  );
  return (
    <Seccion
      titulo={`${METRICA_LABEL[m]} por día — semana actual`}
      extra={
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Esta semana: <strong className="text-foreground">{formatMetrica(m, esta)}</strong>
          </span>
          <span>
            Sem. pasada: <strong className="text-foreground">{formatMetrica(m, pasada)}</strong>
          </span>
          {cambio !== null && (
            <Badge
              variant={cambio >= 0 ? "success" : "error"}
            >{`${cambio >= 0 ? "↑ +" : "↓ "}${cambio} %`}</Badge>
          )}
        </div>
      }
    >
      <div className="mb-2 flex items-center gap-3 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="h-2 w-4 rounded-sm bg-muted-foreground/30" /> Semana pasada
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-4 rounded-sm bg-primary" /> Esta semana
        </span>
      </div>
      <div className="flex h-36 items-end gap-2">
        {dias.map((x, i) => {
          const hoy = x.dia === d.hoy;
          return (
            <div key={x.dia} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] font-bold text-muted-foreground">
                {x.actual ? formatNumero(x.actual) : ""}
              </span>
              <div className="flex h-24 w-full items-end gap-0.5">
                <div
                  className="flex-1 rounded-t bg-muted-foreground/25"
                  style={{ height: `${(x.anterior / max) * 100}%` }}
                  title={`Semana pasada: ${x.anterior}`}
                />
                <div
                  className={cn(
                    "flex-1 rounded-t",
                    hoy
                      ? "bg-primary ring-2 ring-primary ring-offset-1"
                      : x.actual === null
                        ? "bg-transparent"
                        : "bg-primary/70",
                  )}
                  style={{ height: `${((x.actual ?? 0) / max) * 100}%` }}
                />
              </div>
              <span
                className={cn(
                  "text-[10px]",
                  hoy ? "font-bold text-primary" : "text-muted-foreground",
                )}
              >
                {DIAS[i]}
                {hoy ? " · hoy" : ""}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 border-t pt-2 text-xs text-muted-foreground">
        <span>
          Promedio:{" "}
          <strong className="text-foreground">{formatMetrica(m, d.yo.promedioDiario)}/día</strong>
        </span>
        {mejor && (mejor.actual ?? 0) > 0 && (
          <span>
            Mejor día:{" "}
            <strong className="text-green-700 dark:text-green-300">{`${DIAS[dias.indexOf(mejor)]} (${formatMetrica(m, mejor.actual)})`}</strong>
          </span>
        )}
        {d.yo.necesitaPorDia !== null && (
          <span>
            Necesitas:{" "}
            <strong className="text-red-600">{formatMetrica(m, d.yo.necesitaPorDia)}/día</strong>
          </span>
        )}
      </div>
    </Seccion>
  );
}

function ListaRanking({ d }: { d: MiResumen }) {
  if (d.ranking.length === 0)
    return (
      <Vacio
        texto={
          d.yo.rankingVisible
            ? "Aún nadie de tu área tiene meta este mes."
            : "Tu administrador ocultó el ranking para tu cuenta."
        }
      />
    );
  return (
    <ul className="space-y-1">
      {d.ranking.map((r) => (
        <li
          key={r.userId}
          className={cn("flex items-center gap-2 rounded-md px-1.5 py-1.5", r.yo && "bg-primary/5")}
        >
          <Posicion n={r.posicion} />
          <Avatar nombre={r.nombre} size={24} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-bold">{r.nombre}</span>
              {r.yo && <Badge className="h-4 px-1.5 text-[9px]">tú</Badge>}
            </div>
            <Barra pct={r.avance} className="mt-1 h-1.5" />
          </div>
          <span className="text-xs font-bold text-muted-foreground">{formatPct(r.avance)}</span>
        </li>
      ))}
    </ul>
  );
}

function MetasMes({ d }: { d: MiResumen }) {
  const yo = d.yo;
  const notaMeta = d.notas.find((n) => n.kind === "nota_meta");
  const yoPos = d.ranking.find((r) => r.yo);
  const arriba = yoPos ? d.ranking.find((r) => r.posicion === yoPos.posicion - 1) : undefined;
  return (
    <div className="space-y-3">
      {!notaMeta && <AvisoRiesgo yo={yo} />}
      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion
          titulo={`Avance de ${formatPeriodo(d.periodo)}`}
          extra={
            <Badge variant={ESTADO_META[yo.estado].variant}>{ESTADO_META[yo.estado].label}</Badge>
          }
        >
          {yo.avances.length === 0 && <Vacio texto="Aún no tienes metas para este mes." />}
          {yo.avances.map((a) => {
            const inversa = a.metrica === "devoluciones";
            return (
              <div key={a.metrica} className="mb-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {METRICA_LABEL[a.metrica]}
                    {inversa ? ` (máx ${formatNumero(a.meta)})` : ""}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    {formatMetrica(a.metrica, a.valor)} / {formatMetrica(a.metrica, a.meta)}
                    <Badge
                      variant={
                        inversa
                          ? a.cumple
                            ? "success"
                            : "error"
                          : a.pct >= 80
                            ? "success"
                            : a.pct >= 50
                              ? "warning"
                              : "error"
                      }
                    >
                      {inversa ? (a.cumple ? "Bien" : "Pasó el máximo") : formatPct(a.pct)}
                    </Badge>
                  </span>
                </div>
                <Barra
                  pct={inversa ? Math.max(0, ((a.meta - a.valor) / a.meta) * 100) : a.pct}
                  estado={a.cumple ? "completada" : yo.estado}
                />
              </div>
            );
          })}
          {yo.comisionesActivas && (
            <div className="mt-3 rounded-lg bg-muted/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                Comisión estimada
              </p>
              <p className="font-montserrat text-xl font-bold">{formatSoles(yo.comision.monto)}</p>
              <p
                className={cn(
                  "text-[10px] font-bold",
                  yo.comisionAprobada ? "text-green-700" : "text-yellow-700",
                )}
              >
                {yo.comisionAprobada
                  ? "Aprobada por el admin"
                  : "Pendiente de aprobación del admin"}
              </p>
            </div>
          )}
        </Seccion>
        <Seccion
          titulo="Ranking del equipo"
          extra={
            yoPos ? (
              <span className="text-xs text-muted-foreground">{`${yoPos.posicion}° de ${d.ranking.length}`}</span>
            ) : undefined
          }
        >
          <ListaRanking d={d} />
          {arriba && yoPos && (
            <p className="mt-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
              Te faltan {formatPct(Math.max(0, (arriba.avance ?? 0) - (yoPos.avance ?? 0)))} de
              avance para superar a {arriba.nombre}.
            </p>
          )}
        </Seccion>
      </div>
    </div>
  );
}

function Ranking({ d }: { d: MiResumen }) {
  return (
    <Seccion titulo={`Ranking ${AREA_LABEL[d.yo.area]}`}>
      <ListaRanking d={d} />
      <p className="mt-2 text-[11px] text-muted-foreground">
        Solo se compara tu área. Quien no tiene meta no aparece.
      </p>
    </Seccion>
  );
}

function MisCampanas({
  campanas,
  yo,
  historial,
}: {
  campanas: Campana[];
  yo: string;
  historial: boolean;
}) {
  if (campanas.length === 0)
    return (
      <Vacio
        texto={
          historial ? "Aún no participaste en campañas terminadas." : "No tienes campañas activas."
        }
      />
    );
  if (historial)
    return (
      <Seccion titulo="Historial de campañas">
        <ul className="divide-y">
          {campanas.map((c) => {
            const mio = c.ranking.find((r) => r.userId === yo);
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{c.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatDia(c.startDate)} – {formatDia(c.endDate)}
                  </p>
                </div>
                <Badge variant="outline">
                  {c.scope === "equipo"
                    ? c.teamGoal && c.equipoValor >= c.teamGoal
                      ? "El equipo llegó"
                      : "El equipo no llegó"
                    : mio
                      ? `${mio.posicion}° lugar`
                      : "—"}
                </Badge>
                {mio?.gana ||
                (c.scope === "equipo" && c.teamGoal && c.equipoValor >= c.teamGoal) ? (
                  <Premio c={c} />
                ) : (
                  <Badge variant="secondary">No ganaste</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </Seccion>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {campanas.map((c) => {
        const mio = c.ranking.find((r) => r.userId === yo);
        const arriba = mio ? c.ranking.find((r) => r.posicion === mio.posicion - 1) : undefined;
        const equipo = c.scope === "equipo" || !c.porPersonaDisponible;
        return (
          <div
            key={c.id}
            className={cn(
              "rounded-xl border p-4",
              equipo
                ? "border-primary/30 bg-primary/5"
                : "border-violet-300 bg-violet-50 dark:border-violet-800 dark:bg-violet-950/30",
            )}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="font-montserrat text-sm font-bold text-primary">{c.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {METRICA_LABEL[c.metric]} ·{" "}
                  {c.estado === "proxima"
                    ? `empieza el ${formatDia(c.startDate)}`
                    : `cierra en ${c.diasRestantes} día${c.diasRestantes === 1 ? "" : "s"}`}
                </p>
              </div>
              <Premio c={c} />
            </div>
            {c.note && <p className="mb-2 text-xs font-semibold text-muted-foreground">{c.note}</p>}
            {!equipo && mio && (
              <div className="mb-3 rounded-lg bg-background/70 p-3">
                <div className="mb-1 flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Tu avance</span>
                  <span>
                    {formatMetrica(c.metric, mio.valor)}
                    {c.goal
                      ? ` / ${formatMetrica(c.metric, c.goal)} · ${formatPct(Math.round((mio.valor / c.goal) * 1000) / 10)}`
                      : ""}
                  </span>
                </div>
                <Barra pct={c.goal ? (mio.valor / c.goal) * 100 : avanceCampana(c)} />
                <p className="mt-1 text-[10px] font-bold text-yellow-700 dark:text-yellow-300">
                  {mio.gana
                    ? "¡Vas ganando!"
                    : arriba
                      ? `Estás en ${mio.posicion}° lugar. Te faltan ${formatMetrica(c.metric, Math.max(0, arriba.valor - mio.valor) + (c.metric === "facturacion" ? 0.01 : 1))} ${METRICA_CORTA[c.metric]} para superar a ${arriba.nombre}.`
                      : `Estás en ${mio.posicion}° lugar.`}
                </p>
              </div>
            )}
            {!equipo && (
              <>
                <p className="mb-1 text-xs font-bold text-primary">Ranking actual</p>
                <ul>
                  {c.ranking.slice(0, 5).map((r) => (
                    <li
                      key={r.userId}
                      className="flex items-center gap-2 border-b border-primary/10 py-1.5 last:border-b-0"
                    >
                      <Posicion n={r.posicion} />
                      <Avatar nombre={r.nombre} size={22} />
                      <span className="flex-1 truncate text-xs font-bold">
                        {r.nombre}{" "}
                        {r.userId === yo && (
                          <Badge className="ml-1 h-4 px-1.5 text-[9px]">tú</Badge>
                        )}
                      </span>
                      <span className="text-xs font-bold text-muted-foreground">
                        {formatMetrica(c.metric, r.valor)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(equipo || c.scope === "ambos") && (
              <div className="mt-2 rounded-lg bg-background/70 p-3">
                <div className="mb-1 flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Progreso del equipo</span>
                  <span className="text-primary">
                    {formatMetrica(c.metric, c.equipoValor)}
                    {c.teamGoal ? ` / ${formatMetrica(c.metric, c.teamGoal)}` : ""}
                  </span>
                </div>
                <Barra pct={c.equipoPct} />
                {c.teamGoal && c.equipoValor < c.teamGoal ? (
                  <p className="mt-1 text-[10px] font-bold text-primary">
                    Faltan {formatMetrica(c.metric, c.teamGoal - c.equipoValor)}{" "}
                    {METRICA_CORTA[c.metric]} entre todos. ¡Si llegan, todo el equipo gana!
                  </p>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Comisiones({ d, historial, userId }: { d: MiResumen; historial: boolean; userId?: string }) {
  const yo = d.yo;
  const total = d.historialComisiones.reduce((s, h) => s + h.monto, 0);
  const actual = (
    <Seccion titulo={`Período actual — ${formatPeriodo(d.periodo)}`}>
      {yo.comisionesActivas ? (
        <>
          <div className="mb-3 rounded-lg bg-muted/50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Comisión calculada
            </p>
            <p className="font-montserrat text-2xl font-bold">{formatSoles(yo.comision.monto)}</p>
            <p className="text-xs text-muted-foreground">{yo.comision.detalle}</p>
            <Badge variant={yo.comisionAprobada ? "success" : "warning"} className="mt-2">
              {yo.comisionAprobada
                ? `Aprobada · ${formatSoles(yo.comisionAprobada.monto)}`
                : "Pendiente de aprobación"}
            </Badge>
          </div>
          <p className="flex gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Se calcula con tus pedidos del mes. Tu administrador la aprueba al cierre; el pago lo
            coordina tu empresa.
          </p>
        </>
      ) : (
        <Vacio texto="Tu administrador no activó comisiones para tu cuenta." />
      )}
    </Seccion>
  );
  const lista = (
    <Seccion titulo="Historial de comisiones">
      {d.historialComisiones.length === 0 && <Vacio texto="Aún no tienes comisiones aprobadas." />}
      <ul className="divide-y">
        {d.historialComisiones.map((h) => (
          <li key={h.periodo} className="flex items-center justify-between gap-2 py-2 text-xs">
            <span className="font-semibold text-muted-foreground">{formatPeriodo(h.periodo)}</span>
            <span className="font-bold">{formatSoles(h.monto)}</span>
            <Badge variant="success">Aprobada</Badge>
          </li>
        ))}
      </ul>
      {d.historialComisiones.length > 0 && (
        <div className="flex justify-between border-t pt-2 text-xs font-bold">
          <span className="text-muted-foreground">Total aprobado</span>
          <span>{formatSoles(total)}</span>
        </div>
      )}
    </Seccion>
  );
  if (historial) return lista;
  // Con esquema de Comisiones v2 se muestra el detalle nuevo; si no, la vista anterior.
  return (
    <MiComision
      periodo={d.periodo}
      userId={userId}
      propio={!userId}
      sinEsquema={
        <div className="grid gap-4 lg:grid-cols-2">
          {actual}
          {lista}
        </div>
      }
    />
  );
}

function Perfil({
  yo,
  funciones,
  email,
}: {
  yo: MiembroResumen;
  funciones: boolean;
  email: string | null;
}) {
  const { auth } = useAuth();
  const propio = auth?.user?.id === yo.userId;
  if (funciones)
    return (
      <Seccion titulo="Funciones activas en tu cuenta">
        <p className="mb-3 text-xs text-muted-foreground">
          Configuradas por el administrador. Pídele acceso si necesitas otra.
        </p>
        {FUNCIONES.map((f) => {
          const on = yo.funciones.includes(f.id);
          return (
            <div
              key={f.id}
              className="flex items-center justify-between gap-3 border-b py-2.5 last:border-b-0"
            >
              <div>
                <p className={cn("text-sm font-bold", !on && "text-muted-foreground")}>
                  {f.nombre}
                </p>
                <p className="text-xs text-muted-foreground">{f.detalle}</p>
              </div>
              <Badge variant={on ? "success" : "outline"}>{on ? "✓ Activa" : "Inactiva"}</Badge>
            </div>
          );
        })}
      </Seccion>
    );
  return (
    <Seccion titulo="Datos personales">
      {(
        [
          ["Nombre", propio ? (auth?.user?.name ?? yo.nombre) : yo.nombre],
          ["Correo", (propio ? auth?.user?.email : null) ?? email ?? yo.email ?? "—"],
          ["Rol", yo.rol ?? "—"],
          ["Área", AREA_LABEL[yo.area]],
          ["Cuotas", yo.cuotasActivas ? "Activas" : "Inactivas"],
          ["Comisiones", yo.comisionesActivas ? "Activas" : "Inactivas"],
        ] as Array<[string, string]>
      ).map(([l, v]) => (
        <div key={l} className="flex gap-3 border-b py-2 text-xs last:border-b-0">
          <span className="w-24 font-bold text-muted-foreground">{l}</span>
          <span className="font-bold">{v}</span>
        </div>
      ))}
      <p className="mt-3 text-[11px] text-muted-foreground">
        Para cambiar tus datos o tu contraseña usa «Mi cuenta» de Powip.
      </p>
    </Seccion>
  );
}
