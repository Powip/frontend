"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Gift, Loader2, Plus, Trophy, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type {
  Campana,
  CampanaAlcance,
  CampanaInput,
  CampanaMetrica,
  CampanaModo,
  EquipoArea,
} from "@/services/equipoService";
import { crearCampana, enviarNota, getCampanas, terminarCampana } from "@/services/equipoService";
import {
  Avatar,
  Barra,
  EQUIPO_KEYS,
  EquipoFrame,
  errorTexto,
  hoyLima,
  Pastilla,
  Posicion,
  Seccion,
  SubTabs,
  usePersonasEmpresa,
  Vacio,
} from "./EquipoUi";
import {
  AREA_LABEL,
  areaDeRol,
  formatDia,
  formatMetrica,
  formatPct,
  formatSoles,
  METRICA_CORTA,
  METRICA_LABEL,
} from "./equipoFormat";

type Tab = "activa" | "proxima" | "historial";

const MODO_LABEL: Record<CampanaModo, string> = {
  ranking: "Ranking",
  primero: "Carrera",
  todos: "Todos ganan",
};

const MODO_LARGO: Record<CampanaModo, string> = {
  ranking: "El que más acumule al cierre",
  primero: "El primero en llegar a la meta",
  todos: "Todos los que lleguen ganan",
};

const ALCANCE_LABEL: Record<CampanaAlcance, string> = {
  individual: "Individual",
  equipo: "Equipo",
  ambos: "Individual + Equipo",
};

export const premioTexto = (c: Pick<Campana, "prizeType" | "prizeAmount" | "prizeDescription">) =>
  c.prizeType === "dinero" ? formatSoles(c.prizeAmount) : (c.prizeDescription ?? "Premio");

export function Premio({
  c,
  className,
}: {
  c: Pick<Campana, "prizeType" | "prizeAmount" | "prizeDescription">;
  className?: string;
}) {
  const Icono = c.prizeType === "dinero" ? Wallet : Gift;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold",
        c.prizeType === "dinero"
          ? "border-yellow-300 bg-yellow-50 text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100"
          : "border-brand-accent/40 bg-brand-surface/40 text-brand-accent",
        className,
      )}
    >
      <Icono className="h-3.5 w-3.5" /> {premioTexto(c)}
    </span>
  );
}

/** % que se muestra en la tarjeta: el del equipo o el promedio de los participantes contra la meta para ganar. */
export function avanceCampana(c: Campana): number | null {
  if (c.scope === "equipo" || !c.porPersonaDisponible) return c.equipoPct;
  if (!c.goal || c.ranking.length === 0) return c.equipoPct;
  const promedio =
    c.ranking.reduce((s, p) => s + Math.min(100, (p.valor / (c.goal as number)) * 100), 0) /
    c.ranking.length;
  return Math.round(promedio * 10) / 10;
}

export function CampanasScreen() {
  const [tab, setTab] = useState<Tab>("activa");
  const [detalle, setDetalle] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const campanas = useQuery({ queryKey: EQUIPO_KEYS.campanas, queryFn: getCampanas });
  const lista = (campanas.data ?? []).filter((c) => c.estado === tab);
  const seleccionada = lista.find((c) => c.id === detalle) ?? null;

  return (
    <EquipoFrame
      titulo="Campañas"
      descripcion="Retos con premio por tiempo limitado, medidos con los pedidos reales."
      soloAdmin
      acciones={
        <Button onClick={() => setNueva(true)}>
          <Plus /> Nueva campaña
        </Button>
      }
    >
      <SubTabs
        value={tab}
        onChange={(t) => {
          setTab(t);
          setDetalle(null);
        }}
        items={[
          {
            id: "activa",
            label: `Activas${campanas.data ? ` (${campanas.data.filter((c) => c.estado === "activa").length})` : ""}`,
          },
          { id: "proxima", label: "Próximas" },
          { id: "historial", label: "Historial" },
        ]}
      />
      {campanas.isLoading && <Skeleton className="h-48 w-full rounded-xl" />}
      {campanas.isError && (
        <Vacio texto={errorTexto(campanas.error, "No se pudieron cargar las campañas.")} />
      )}
      {campanas.data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            {lista.length === 0 && (
              <Vacio
                texto={
                  tab === "activa"
                    ? "No hay campañas en curso. Crea una con «Nueva campaña»."
                    : tab === "proxima"
                      ? "No hay campañas programadas."
                      : "Aún no hay campañas terminadas."
                }
              />
            )}
            {lista.map((c) => (
              <TarjetaCampana
                key={c.id}
                c={c}
                activa={c.id === detalle}
                onClick={() => setDetalle(c.id)}
              />
            ))}
          </div>
          <div>
            {seleccionada ? (
              <DetalleCampana c={seleccionada} />
            ) : (
              <Seccion className="flex h-56 items-center justify-center">
                <div className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
                  <Trophy className="h-8 w-8 text-primary" />
                  Haz clic en una campaña
                  <br />
                  para ver el detalle y el ranking
                </div>
              </Seccion>
            )}
          </div>
        </div>
      )}
      <NuevaCampanaDialog open={nueva} onOpenChange={setNueva} />
    </EquipoFrame>
  );
}

function TarjetaCampana({
  c,
  activa,
  onClick,
}: {
  c: Campana;
  activa: boolean;
  onClick: () => void;
}) {
  const avance = avanceCampana(c);
  const ganador = c.ranking.find((p) => p.gana);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/60",
        activa && "border-primary ring-1 ring-primary",
        c.estado === "proxima" && "opacity-80",
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="font-montserrat text-sm font-bold">{c.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge variant={c.scope === "equipo" ? "tag" : "info"}>{ALCANCE_LABEL[c.scope]}</Badge>
            <Badge variant="secondary">{MODO_LABEL[c.winnerMode]}</Badge>
            {c.estado === "activa" && (
              <Badge variant="warning">
                Cierra en {c.diasRestantes} día{c.diasRestantes === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
        </div>
        <Premio c={c} />
      </div>
      {c.estado !== "proxima" && (
        <div className="mb-1.5">
          <div className="mb-1 flex justify-between text-[11px] font-semibold text-muted-foreground">
            <span>{METRICA_LABEL[c.metric]}</span>
            <span>{formatPct(avance)}</span>
          </div>
          <Barra pct={avance} />
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        {formatDia(c.startDate)} → {formatDia(c.endDate)} ·{" "}
        {c.scope === "equipo" && c.teamGoal
          ? `${formatMetrica(c.metric, c.equipoValor)} de ${formatMetrica(c.metric, c.teamGoal)} ${METRICA_CORTA[c.metric]}`
          : `${c.participants.length} participantes`}
        {c.estado === "historial" && ganador ? ` · Ganador: ${ganador.nombre}` : ""}
      </p>
    </button>
  );
}

function DetalleCampana({ c }: { c: Campana }) {
  const qc = useQueryClient();
  const terminar = useMutation({
    mutationFn: () => terminarCampana(c.id),
    onSuccess: () => {
      toast.success("Campaña terminada");
      qc.invalidateQueries({ queryKey: ["equipo"] });
    },
    onError: (e) => toast.error(errorTexto(e)),
  });
  const [confirmar, setConfirmar] = useState(false);
  const individual = c.scope !== "equipo" && c.porPersonaDisponible;
  const lider = c.ranking[0];

  return (
    <Seccion>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="font-montserrat text-base font-bold">{c.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge variant={c.scope === "equipo" ? "tag" : "info"}>{ALCANCE_LABEL[c.scope]}</Badge>
            <Badge variant="secondary">{METRICA_LABEL[c.metric]}</Badge>
            {c.estado === "activa" && (
              <Badge variant="warning">
                Cierra en {c.diasRestantes} día{c.diasRestantes === 1 ? "" : "s"}
              </Badge>
            )}
            {c.estado === "historial" && <Badge variant="outline">Terminada</Badge>}
          </div>
        </div>
        {c.estado !== "historial" &&
          (confirmar ? (
            <div className="flex gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
                No
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={terminar.isPending}
                onClick={() => terminar.mutate()}
              >
                {terminar.isPending && <Loader2 className="animate-spin" />} Sí, terminar
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="border-red-300 text-red-600 hover:bg-red-50"
              onClick={() => setConfirmar(true)}
            >
              Terminar
            </Button>
          ))}
      </div>

      {c.note && (
        <p className="mb-3 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-xs font-semibold text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
          {c.note}
        </p>
      )}

      <div
        className={cn(
          "mb-4 grid gap-2",
          c.scope === "ambos" && c.teamPrize ? "sm:grid-cols-2" : "",
        )}
      >
        {c.scope !== "equipo" || !c.teamPrize ? (
          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="text-[10px] font-semibold uppercase text-muted-foreground">
              {c.scope === "equipo" ? "Premio de equipo" : "Premio individual"}
            </p>
            <p className="mt-1 font-montserrat text-lg font-bold">{premioTexto(c)}</p>
            <p className="text-xs text-muted-foreground">
              {c.prizeApplies === "top3"
                ? "Al top 3"
                : c.prizeApplies === "todos"
                  ? "Todos los que lleguen"
                  : "Al ganador"}{" "}
              · {MODO_LARGO[c.winnerMode]}
              {c.goal ? ` · meta ${formatMetrica(c.metric, c.goal)}` : ""}
            </p>
          </div>
        ) : null}
        {c.teamPrize && (
          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="text-[10px] font-semibold uppercase text-muted-foreground">
              Premio de equipo
            </p>
            <p className="mt-1 font-montserrat text-lg font-bold">{c.teamPrize}</p>
            {c.teamGoal ? (
              <p className="text-xs text-muted-foreground">
                Meta del equipo: {formatMetrica(c.metric, c.teamGoal)}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {(c.scope !== "individual" || !c.porPersonaDisponible) && (
        <div className="mb-4">
          <div className="mb-1 flex justify-between text-xs font-bold">
            <span>Progreso del equipo</span>
            <span>
              {formatMetrica(c.metric, c.equipoValor)}
              {c.teamGoal
                ? ` / ${formatMetrica(c.metric, c.teamGoal)} · ${formatPct(c.equipoPct)}`
                : ""}
            </span>
          </div>
          <Barra pct={c.equipoPct} />
          {c.teamGoal && c.equipoValor < c.teamGoal ? (
            <p className="mt-1 text-[11px] font-semibold text-yellow-700 dark:text-yellow-300">
              Faltan {formatMetrica(c.metric, c.teamGoal - c.equipoValor)} {METRICA_CORTA[c.metric]}{" "}
              entre todo el equipo.
            </p>
          ) : null}
          {!c.porPersonaDisponible && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Los despachos se registran por empresa, no por persona: se mide solo el total del
              equipo.
            </p>
          )}
        </div>
      )}

      {individual && c.estado !== "proxima" && (
        <>
          <p className="mb-2 text-xs font-bold">
            {c.estado === "historial" ? "Resultado final" : "Ranking en tiempo real"}
          </p>
          <ul className="divide-y">
            {c.ranking.map((p) => {
              const pct = c.goal ? Math.round((p.valor / c.goal) * 1000) / 10 : null;
              return (
                <li key={p.userId} className="flex items-center gap-2 py-2">
                  <Posicion n={p.posicion} />
                  <Avatar nombre={p.nombre} size={24} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="truncate font-semibold">{p.nombre}</span>
                      <span className="font-semibold text-muted-foreground">
                        {formatMetrica(c.metric, p.valor)}
                        {pct !== null ? ` · ${formatPct(pct)}` : ""}
                      </span>
                    </div>
                    <Barra
                      pct={pct ?? (lider?.valor ? (p.valor / lider.valor) * 100 : 0)}
                      className="h-1.5"
                    />
                  </div>
                  {p.gana && (
                    <Badge variant="warning">{c.estado === "historial" ? "Ganó" : "Ganando"}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
          {lider && lider.valor > 0 && c.estado === "activa" && (
            <p className="mt-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary">
              {lider.nombre} lidera con {formatMetrica(c.metric, lider.valor)}{" "}
              {METRICA_CORTA[c.metric]}.
            </p>
          )}
        </>
      )}
    </Seccion>
  );
}

// ---------- Nueva campaña (4 pasos) ----------

const METRICAS_CAMPANA: CampanaMetrica[] = [
  "pedidos",
  "facturacion",
  "unidades",
  "confirmaciones",
  "upsell",
  "despachos",
];
const PASOS = ["Datos", "Premio", "Participantes", "Confirmar"] as const;

interface Borrador {
  name: string;
  startDate: string;
  endDate: string;
  metric: CampanaMetrica;
  scope: CampanaAlcance;
  winnerMode: CampanaModo;
  note: string;
  prizeType: "dinero" | "regalo";
  prizeAmount: string;
  prizeApplies: "ganador" | "top3" | "todos";
  prizeDescription: string;
  goal: string;
  teamGoal: string;
  teamPrize: string;
  participantes: string[];
}

const borradorInicial = (): Borrador => {
  const hoy = hoyLima();
  const [a, m] = hoy.split("-").map(Number);
  const fin = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return {
    name: "",
    startDate: hoy,
    endDate: fin,
    metric: "pedidos",
    scope: "individual",
    winnerMode: "ranking",
    note: "",
    prizeType: "dinero",
    prizeAmount: "",
    prizeApplies: "ganador",
    prizeDescription: "",
    goal: "",
    teamGoal: "",
    teamPrize: "",
    participantes: [],
  };
};

/** Errores del paso, en el mismo orden que valida ms-ventas. Vacío = se puede avanzar. */
export function erroresPaso(paso: number, b: Borrador): string[] {
  const errores: string[] = [];
  if (paso === 0) {
    if (b.name.trim().length < 2) errores.push("Escribe el nombre de la campaña.");
    if (!b.startDate || !b.endDate) errores.push("Elige las fechas.");
    else if (b.endDate < b.startDate) errores.push("La fecha de fin es anterior al inicio.");
  }
  if (paso === 1) {
    if (b.prizeType === "dinero" && !(Number(b.prizeAmount) > 0))
      errores.push("El premio en dinero necesita un monto.");
    if (b.prizeType === "regalo" && !b.prizeDescription.trim()) errores.push("Describe el regalo.");
    if (
      b.scope !== "equipo" &&
      (b.winnerMode === "primero" || b.winnerMode === "todos") &&
      !(Number(b.goal) > 0)
    )
      errores.push("Esta modalidad necesita una meta para ganar.");
    if (b.scope !== "individual" && !(Number(b.teamGoal) > 0))
      errores.push("Pon la meta del equipo.");
  }
  if (paso === 2 && b.participantes.length === 0) errores.push("Elige al menos un participante.");
  return errores;
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control va como hijo
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

const selectClase =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none";

function NuevaCampanaDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const personas = usePersonasEmpresa(open);
  const [paso, setPaso] = useState(0);
  const [b, setB] = useState<Borrador>(borradorInicial);
  const [filtro, setFiltro] = useState<"todos" | EquipoArea>("todos");
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) =>
    setB((prev) => ({ ...prev, [k]: v }));
  const activos = useMemo(() => (personas.data ?? []).filter((p) => p.activo), [personas.data]);
  const visibles =
    filtro === "todos" ? activos : activos.filter((p) => areaDeRol(p.rol) === filtro);
  const errores = erroresPaso(paso, b);

  const cerrar = (v: boolean) => {
    onOpenChange(v);
    if (!v) {
      setPaso(0);
      setB(borradorInicial());
      setFiltro("todos");
    }
  };

  const crear = useMutation({
    mutationFn: async () => {
      const elegidos = activos.filter((p) => b.participantes.includes(p.userId));
      const equipo = b.scope !== "individual";
      const input: CampanaInput = {
        name: b.name.trim(),
        startDate: b.startDate,
        endDate: b.endDate,
        metric: b.metric,
        scope: b.scope,
        winnerMode: b.scope === "equipo" ? "todos" : b.winnerMode,
        prizeType: b.prizeType,
        prizeAmount: b.prizeType === "dinero" ? Number(b.prizeAmount) : undefined,
        prizeDescription: b.prizeType === "regalo" ? b.prizeDescription.trim() : undefined,
        prizeApplies: b.prizeType === "dinero" ? b.prizeApplies : undefined,
        goal: Number(b.goal) > 0 ? Number(b.goal) : undefined,
        teamGoal: equipo && Number(b.teamGoal) > 0 ? Number(b.teamGoal) : undefined,
        teamPrize: b.scope === "ambos" && b.teamPrize.trim() ? b.teamPrize.trim() : undefined,
        participants: elegidos.map((p) => ({
          userId: p.userId,
          nombre: p.nombre,
          area: areaDeRol(p.rol) ?? undefined,
        })),
        note: b.note.trim() || undefined,
      };
      const campana = await crearCampana(input);
      // Aviso in-app a los participantes (WhatsApp no: no hay canal gratuito sin tocar clientes reales).
      await enviarNota({
        kind: "mensaje",
        scope: "persona",
        scopeValue: "campaña",
        recipients: input.participants.map((p) => ({ userId: p.userId, nombre: p.nombre })),
        message: `Nueva campaña «${input.name}» del ${formatDia(input.startDate)} al ${formatDia(input.endDate)}: ${METRICA_LABEL[input.metric]}. Premio: ${premioTexto(
          {
            prizeType: input.prizeType,
            prizeAmount: input.prizeAmount ?? null,
            prizeDescription: input.prizeDescription ?? null,
          },
        )}.`,
        channels: ["in_app"],
      }).catch(() => toast.warning("La campaña se creó, pero no se pudo avisar al equipo."));
      return campana;
    },
    onSuccess: () => {
      toast.success("Campaña creada — el equipo fue notificado en la app");
      qc.invalidateQueries({ queryKey: ["equipo"] });
      cerrar(false);
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo crear la campaña.")),
  });

  const siguiente = () => {
    if (errores.length) {
      toast.error(errores[0]);
      return;
    }
    if (paso < 3) setPaso(paso + 1);
    else crear.mutate();
  };

  const resumen: Array<[string, string]> = [
    ["Nombre", b.name || "—"],
    ["Período", `${formatDia(b.startDate)} → ${formatDia(b.endDate)}`],
    ["Métrica", METRICA_LABEL[b.metric]],
    ["Alcance", ALCANCE_LABEL[b.scope]],
    ...(b.scope !== "equipo"
      ? ([["Modalidad", MODO_LARGO[b.winnerMode]]] as Array<[string, string]>)
      : []),
    [
      "Premio",
      b.prizeType === "dinero"
        ? `${formatSoles(Number(b.prizeAmount) || 0)} · ${b.prizeApplies === "top3" ? "al top 3" : b.prizeApplies === "todos" ? "todos los que lleguen" : "al ganador"}`
        : b.prizeDescription || "—",
    ],
    ...(Number(b.goal) > 0
      ? ([
          [
            "Meta para ganar",
            `${formatMetrica(b.metric, Number(b.goal))} ${METRICA_CORTA[b.metric]}`,
          ],
        ] as Array<[string, string]>)
      : []),
    ...(b.scope !== "individual"
      ? ([
          [
            "Meta del equipo",
            `${formatMetrica(b.metric, Number(b.teamGoal) || 0)} ${METRICA_CORTA[b.metric]}`,
          ],
        ] as Array<[string, string]>)
      : []),
    ...(b.teamPrize ? ([["Premio de equipo", b.teamPrize]] as Array<[string, string]>) : []),
    ["Participantes", `${b.participantes.length} colaboradores seleccionados`],
  ];

  return (
    <Dialog open={open} onOpenChange={cerrar}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nueva campaña — Paso {paso + 1} de 4</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-[3px]">
          {PASOS.map((t, i) => (
            <button
              key={t}
              type="button"
              onClick={() =>
                i <= paso || erroresPaso(paso, b).length === 0
                  ? setPaso(Math.min(i, paso + 1))
                  : null
              }
              className={cn(
                "flex-1 rounded-md px-2 py-1.5 text-xs font-semibold",
                i === paso ? "bg-background text-primary shadow-sm" : "text-muted-foreground",
              )}
            >
              {i + 1}. {t}
            </button>
          ))}
        </div>

        {paso === 0 && (
          <div className="space-y-3">
            <Campo label="Nombre de la campaña">
              <Input
                value={b.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="Ej: Sprint de diciembre"
                maxLength={150}
              />
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Fecha inicio">
                <Input
                  type="date"
                  value={b.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                />
              </Campo>
              <Campo label="Fecha fin">
                <Input
                  type="date"
                  value={b.endDate}
                  onChange={(e) => set("endDate", e.target.value)}
                />
              </Campo>
            </div>
            <Campo label="Métrica a medir">
              <select
                className={selectClase}
                value={b.metric}
                onChange={(e) => set("metric", e.target.value as CampanaMetrica)}
              >
                {METRICAS_CAMPANA.map((m) => (
                  <option key={m} value={m}>
                    {METRICA_LABEL[m]}
                  </option>
                ))}
              </select>
            </Campo>
            {b.metric === "despachos" && (
              <p className="text-[11px] text-muted-foreground">
                Despachos solo se mide como total del equipo (Powip no guarda quién despachó).
              </p>
            )}
            <div className="space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Alcance</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    ["individual", "Individual", "Cada uno compite por su propio premio"],
                    ["equipo", "Equipo", "El equipo trabaja hacia una meta colectiva"],
                    ["ambos", "Ambos", "Premio individual y de equipo"],
                  ] as Array<[CampanaAlcance, string, string]>
                ).map(([v, l, d]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={b.scope === v}
                    onClick={() => set("scope", v)}
                    className={cn(
                      "rounded-lg border p-2.5 text-left",
                      b.scope === v
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/40",
                    )}
                  >
                    <p className={cn("text-sm font-bold", b.scope === v && "text-primary")}>{l}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{d}</p>
                  </button>
                ))}
              </div>
            </div>
            {b.scope !== "equipo" && (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  Modalidad de ganador
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(MODO_LARGO) as CampanaModo[]).map((m) => (
                    <Pastilla
                      key={m}
                      activa={b.winnerMode === m}
                      onClick={() => set("winnerMode", m)}
                    >
                      {MODO_LARGO[m]}
                    </Pastilla>
                  ))}
                </div>
              </div>
            )}
            <Campo label="Nota visible para participantes (opcional)">
              <Textarea
                value={b.note}
                onChange={(e) => set("note", e.target.value)}
                placeholder="Ej: Esta campaña es solo para ventas orgánicas."
                className="h-16 resize-none"
                maxLength={1000}
              />
            </Campo>
          </div>
        )}

        {paso === 1 && (
          <div className="space-y-3">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">Tipo de premio</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["dinero", "Bono en S/", Wallet],
                    ["regalo", "Premio físico / gift card", Gift],
                  ] as const
                ).map(([v, l, Icono]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={b.prizeType === v}
                    onClick={() => set("prizeType", v)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border p-3 text-sm font-bold",
                      b.prizeType === v
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border",
                    )}
                  >
                    <Icono className="h-4 w-4" /> {l}
                  </button>
                ))}
              </div>
            </div>
            {b.prizeType === "dinero" ? (
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Monto S/">
                  <Input
                    type="number"
                    min={0}
                    value={b.prizeAmount}
                    onChange={(e) => set("prizeAmount", e.target.value)}
                    placeholder="200"
                  />
                </Campo>
                <Campo label="Aplica a">
                  <select
                    className={selectClase}
                    value={b.prizeApplies}
                    onChange={(e) =>
                      set("prizeApplies", e.target.value as Borrador["prizeApplies"])
                    }
                  >
                    <option value="ganador">Al ganador</option>
                    <option value="top3">Al top 3</option>
                    <option value="todos">Todos los que lleguen</option>
                  </select>
                </Campo>
              </div>
            ) : (
              <Campo label="Descripción del premio">
                <Input
                  value={b.prizeDescription}
                  onChange={(e) => set("prizeDescription", e.target.value)}
                  placeholder="Ej: Gift card S/ 150, cena de equipo…"
                  maxLength={500}
                />
              </Campo>
            )}
            {b.scope !== "equipo" && (
              <Campo label={`Meta para ganar${b.winnerMode === "ranking" ? " (opcional)" : ""}`}>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    value={b.goal}
                    onChange={(e) => set("goal", e.target.value)}
                    placeholder="60"
                  />
                  <span className="text-sm font-semibold text-muted-foreground">
                    {METRICA_CORTA[b.metric]}
                  </span>
                </div>
              </Campo>
            )}
            {b.scope !== "individual" && (
              <Campo label="Meta del equipo">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    value={b.teamGoal}
                    onChange={(e) => set("teamGoal", e.target.value)}
                    placeholder="300"
                  />
                  <span className="text-sm font-semibold text-muted-foreground">
                    {METRICA_CORTA[b.metric]}
                  </span>
                </div>
              </Campo>
            )}
            {b.scope === "ambos" && (
              <>
                <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary">
                  Elegiste alcance «Ambos». Puedes agregar un premio de equipo además del premio
                  individual.
                </p>
                <Campo label="Premio de equipo (opcional)">
                  <Input
                    value={b.teamPrize}
                    onChange={(e) => set("teamPrize", e.target.value)}
                    placeholder="Ej: Almuerzo de equipo"
                    maxLength={500}
                  />
                </Campo>
              </>
            )}
          </div>
        )}

        {paso === 2 && (
          <div className="space-y-2">
            <span className="text-xs font-semibold text-muted-foreground">
              Seleccionar participantes
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(["todos", "ventas", "call", "operaciones"] as const).map((f) => (
                <Pastilla
                  key={f}
                  activa={filtro === f}
                  onClick={() => {
                    setFiltro(f);
                    const ids = (
                      f === "todos" ? activos : activos.filter((p) => areaDeRol(p.rol) === f)
                    ).map((p) => p.userId);
                    set("participantes", ids);
                  }}
                >
                  {f === "todos" ? "Todos" : f === "operaciones" ? "Ops" : AREA_LABEL[f]}
                </Pastilla>
              ))}
            </div>
            {personas.isLoading && <Skeleton className="h-32 w-full" />}
            {personas.isError && <Vacio texto="No se pudo leer la lista de usuarios." />}
            <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
              {visibles.map((p) => {
                const sel = b.participantes.includes(p.userId);
                return (
                  <li key={p.userId}>
                    <button
                      type="button"
                      aria-pressed={sel}
                      onClick={() =>
                        set(
                          "participantes",
                          sel
                            ? b.participantes.filter((id) => id !== p.userId)
                            : [...b.participantes, p.userId],
                        )
                      }
                      className={cn(
                        "flex w-full items-center gap-2 px-3 py-2 text-left",
                        sel && "bg-primary/5",
                      )}
                    >
                      <Avatar nombre={p.nombre} size={24} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{p.nombre}</p>
                        <p className="text-[11px] text-muted-foreground">{p.rol ?? "Sin rol"}</p>
                      </div>
                      <span
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded border",
                          sel
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border",
                        )}
                      >
                        {sel && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  </li>
                );
              })}
              {visibles.length === 0 && !personas.isLoading && (
                <li className="p-3 text-sm text-muted-foreground">Nadie en este filtro.</li>
              )}
            </ul>
            <p className="text-xs font-semibold text-muted-foreground">
              {b.participantes.length} colaboradores seleccionados
            </p>
          </div>
        )}

        {paso === 3 && (
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/40 p-4">
              <p className="mb-2 font-montserrat text-sm font-bold">Resumen de la campaña</p>
              <dl className="divide-y">
                {resumen.map(([l, v]) => (
                  <div key={l} className="flex justify-between gap-4 py-1.5 text-xs">
                    <dt className="font-semibold text-muted-foreground">{l}</dt>
                    <dd className="text-right font-bold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <p className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-xs font-semibold text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-200">
              Al crear, los participantes recibirán una notificación en la app con los detalles y el
              premio.
            </p>
          </div>
        )}

        <DialogFooter className="gap-2">
          {paso > 0 && (
            <Button variant="ghost" onClick={() => setPaso(paso - 1)} disabled={crear.isPending}>
              Atrás
            </Button>
          )}
          <Button onClick={siguiente} disabled={crear.isPending}>
            {crear.isPending && <Loader2 className="animate-spin" />}
            {paso === 3 ? "Crear campaña" : "Siguiente"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
