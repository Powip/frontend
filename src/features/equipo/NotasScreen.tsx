"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Info, Loader2, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { EquipoArea, Nota, NotaAlcance, NotaTipo } from "@/services/equipoService";
import { enviarNota, getNotas } from "@/services/equipoService";
import {
  Avatar,
  EQUIPO_KEYS,
  EquipoFrame,
  errorTexto,
  Pastilla,
  Seccion,
  SubTabs,
  usePersonasEmpresa,
  Vacio,
} from "./EquipoUi";
import { AREA_LABEL, areaDeRol, autorTexto, type PersonaEmpresa } from "./equipoFormat";

export const NOTA_TIPO: Record<NotaTipo, { icono: string; label: string }> = {
  nota_meta: { icono: "📌", label: "Nota en meta" },
  mensaje: { icono: "💬", label: "Mensaje" },
  alerta: { icono: "⚡", label: "Alerta urgente" },
};

const RAPIDOS: Array<[string, string]> = [
  ["💪 Motivar", "¡Excelente semana! Sigan así, el equipo está rompiendo récords."],
  ["⏰ Cierre", "El período cierra mañana. Den todo hoy y registren cada pedido."],
  ["📋 Registrar", "Recuerden registrar todos sus pedidos al día en el sistema."],
];

const PLANTILLAS_BASE: Array<{ icono: string; nombre: string; texto: string }> = [
  {
    icono: "💪",
    nombre: "Motivar al equipo",
    texto: "¡Excelente semana! Sigan así, el equipo está rompiendo récords.",
  },
  {
    icono: "⏰",
    nombre: "Recordar cierre",
    texto: "El período cierra mañana. Den todo hoy y registren cada pedido.",
  },
  {
    icono: "🎯",
    nombre: "Felicitar meta cumplida",
    texto: "¡Completaste tu meta! Gracias por el esfuerzo de este mes.",
  },
  {
    icono: "📋",
    nombre: "Recordar registro",
    texto: "Registra tus pedidos hoy para que cuenten en tu meta.",
  },
];

const CLAVE_PLANTILLAS = "powip.equipo.plantillas";

function leerPlantillas(): Array<{ icono: string; nombre: string; texto: string }> {
  try {
    const crudo = window.localStorage.getItem(CLAVE_PLANTILLAS);
    const lista = crudo
      ? (JSON.parse(crudo) as Array<{ icono: string; nombre: string; texto: string }>)
      : [];
    return Array.isArray(lista) ? lista.filter((p) => typeof p?.texto === "string") : [];
  } catch {
    return [];
  }
}

type Alcance = NotaAlcance;
const AREAS: EquipoArea[] = ["ventas", "call", "operaciones"];

/** Destinatarios según el alcance elegido (todos, uno o más roles, o personas sueltas). */
export function destinatarios(
  personas: PersonaEmpresa[],
  alcance: Alcance,
  areas: EquipoArea[],
  ids: string[],
) {
  const activos = personas.filter((p) => p.activo);
  const elegidos =
    alcance === "todos"
      ? activos
      : alcance === "rol"
        ? activos.filter((p) => {
            const a = areaDeRol(p.rol);
            return a !== null && areas.includes(a);
          })
        : activos.filter((p) => ids.includes(p.userId));
  return elegidos.map((p) => ({ userId: p.userId, nombre: p.nombre }));
}

export const paraTexto = (n: Pick<Nota, "scope" | "scopeValue" | "recipients">) => {
  const total = n.recipients.length;
  if (n.scope === "todos") return `Todos (${total})`;
  if (n.scope === "rol") return `${n.scopeValue ?? "Rol"} (${total})`;
  return total === 1
    ? n.recipients[0].nombre
    : `${n.scopeValue === "campaña" ? "Campaña · " : ""}${total} personas`;
};

export const cuandoTexto = (iso: string) => {
  const fecha = new Date(iso);
  const hoy = new Date();
  const hora = fecha.toLocaleTimeString("es-PE", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Lima",
  });
  const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d);
  if (dia(fecha) === dia(hoy)) return `Hoy ${hora}`;
  return `${fecha.toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "America/Lima" })} ${hora}`;
};

export function NotaItem({ n, personas }: { n: Nota; personas?: PersonaEmpresa[] }) {
  const t = NOTA_TIPO[n.kind];
  return (
    <li className="flex gap-2.5 py-2.5">
      <Avatar nombre={autorTexto(n.createdByName, personas)} size={26} />
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center justify-between gap-2">
          <span className="truncate text-xs font-bold">→ {paraTexto(n)}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {cuandoTexto(n.createdAt)}
          </span>
        </div>
        <p className="text-[11px] font-bold text-primary">
          {t.icono} {t.label}
        </p>
        <p className="text-xs text-muted-foreground">{n.message}</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {n.channels.map((c) => (
            <Badge key={c} variant="outline" className="text-[10px]">
              {c === "in_app" ? "In-app" : "WhatsApp"}
            </Badge>
          ))}
          {n.whatsappStatus === "no_enviado_sin_canal_gratuito" && (
            <Badge variant="warning" className="text-[10px]">
              WhatsApp no enviado
            </Badge>
          )}
        </div>
      </div>
    </li>
  );
}

export function NotasScreen() {
  const [tab, setTab] = useState<"nueva" | "historial">("nueva");
  return (
    <EquipoFrame
      titulo="Notas al equipo"
      descripcion="Mensajes que el equipo ve dentro de Powip, en su pantalla «Mi rendimiento»."
      soloAdmin
    >
      <SubTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "nueva", label: "Nueva nota" },
          { id: "historial", label: "Historial" },
        ]}
      />
      {tab === "nueva" ? <NuevaNota /> : <HistorialNotas />}
    </EquipoFrame>
  );
}

function HistorialNotas() {
  const notas = useQuery({ queryKey: EQUIPO_KEYS.notas, queryFn: getNotas });
  const personas = usePersonasEmpresa();
  return (
    <Seccion titulo="Historial completo de notas">
      {notas.isLoading && <Skeleton className="h-32 w-full" />}
      {notas.isError && <Vacio texto={errorTexto(notas.error, "No se pudo leer el historial.")} />}
      {notas.data?.length === 0 && <Vacio texto="Aún no enviaste notas." />}
      <ul className="divide-y">
        {notas.data?.map((n) => (
          <NotaItem key={n.id} n={n} personas={personas.data} />
        ))}
      </ul>
    </Seccion>
  );
}

function NuevaNota() {
  const qc = useQueryClient();
  const personas = usePersonasEmpresa();
  const notas = useQuery({ queryKey: EQUIPO_KEYS.notas, queryFn: getNotas });
  const [tipo, setTipo] = useState<NotaTipo>("nota_meta");
  const [alcance, setAlcance] = useState<Alcance>("todos");
  const [areas, setAreas] = useState<EquipoArea[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [inApp, setInApp] = useState(true);
  const [whatsapp, setWhatsapp] = useState(false);
  const [propias, setPropias] = useState<Array<{ icono: string; nombre: string; texto: string }>>(
    [],
  );

  useEffect(() => setPropias(leerPlantillas()), []);

  const activos = useMemo(() => (personas.data ?? []).filter((p) => p.activo), [personas.data]);
  const para = destinatarios(personas.data ?? [], alcance, areas, ids);
  const porArea = (a: EquipoArea) => activos.filter((p) => areaDeRol(p.rol) === a).length;
  const mesActual = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" })
    .format(new Date())
    .slice(0, 7);
  const delMes = (notas.data ?? [])
    .filter((n) => n.createdAt.slice(0, 7) === mesActual)
    .slice(0, 6);

  const enviar = useMutation({
    mutationFn: () =>
      enviarNota({
        kind: tipo,
        scope: alcance,
        scopeValue: alcance === "rol" ? areas.map((a) => AREA_LABEL[a]).join(", ") : undefined,
        recipients: para,
        message: texto.trim(),
        channels: [
          ...(inApp ? (["in_app"] as const) : []),
          ...(whatsapp ? (["whatsapp"] as const) : []),
        ],
      }),
    onSuccess: (nota) => {
      toast.success(
        `Nota enviada a ${nota.recipients.length} colaborador${nota.recipients.length === 1 ? "" : "es"}`,
      );
      if (nota.whatsappStatus === "no_enviado_sin_canal_gratuito")
        toast.info("WhatsApp quedó registrado, pero no se envió.");
      setTexto("");
      qc.invalidateQueries({ queryKey: EQUIPO_KEYS.notas });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo enviar la nota.")),
  });

  const intentarEnviar = () => {
    if (!texto.trim()) return toast.error("Escribe un mensaje primero.");
    if (para.length === 0) return toast.error("Elige a quién enviarla.");
    if (!inApp && !whatsapp) return toast.error("Elige al menos un canal.");
    enviar.mutate();
  };

  const guardarPlantilla = () => {
    if (!texto.trim()) return toast.error("Escribe la nota antes de guardarla.");
    const nueva = { icono: "⭐", nombre: texto.trim().slice(0, 32), texto: texto.trim() };
    const lista = [nueva, ...propias.filter((p) => p.texto !== nueva.texto)].slice(0, 10);
    setPropias(lista);
    try {
      window.localStorage.setItem(CLAVE_PLANTILLAS, JSON.stringify(lista));
    } catch {
      // Sin almacenamiento del navegador: la plantilla vive solo en esta sesión.
    }
    toast.success("Plantilla guardada en este navegador");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Seccion
        titulo="Nueva nota / mensaje"
        extra={
          <div className="flex flex-wrap gap-1">
            {(Object.keys(NOTA_TIPO) as NotaTipo[]).map((k) => (
              <Pastilla key={k} activa={tipo === k} onClick={() => setTipo(k)}>
                {NOTA_TIPO[k].icono} {NOTA_TIPO[k].label}
              </Pastilla>
            ))}
          </div>
        }
      >
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
          Enviar a
        </p>
        <SubTabs
          value={alcance}
          onChange={setAlcance}
          items={[
            { id: "todos", label: `Todos (${activos.length})` },
            { id: "rol", label: "Por rol" },
            { id: "persona", label: "Persona específica" },
          ]}
        />
        <div className="mt-2 mb-3">
          {personas.isLoading && <Skeleton className="h-10 w-full" />}
          {alcance === "todos" && personas.data && (
            <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-bold text-primary">
              👥 Se enviará a todos los colaboradores ({activos.length})
            </p>
          )}
          {alcance === "rol" && (
            <div className="flex flex-wrap gap-1.5">
              {AREAS.map((a) => (
                <Pastilla
                  key={a}
                  activa={areas.includes(a)}
                  onClick={() =>
                    setAreas(areas.includes(a) ? areas.filter((x) => x !== a) : [...areas, a])
                  }
                >
                  {a === "operaciones" ? "Ops" : AREA_LABEL[a]} ({porArea(a)})
                </Pastilla>
              ))}
            </div>
          )}
          {alcance === "persona" && (
            <ul className="max-h-36 divide-y overflow-y-auto rounded-lg border">
              {activos.map((p) => {
                const sel = ids.includes(p.userId);
                return (
                  <li key={p.userId}>
                    <button
                      type="button"
                      aria-pressed={sel}
                      onClick={() =>
                        setIds(sel ? ids.filter((i) => i !== p.userId) : [...ids, p.userId])
                      }
                      className={cn(
                        "flex w-full items-center gap-2 px-2.5 py-1.5 text-left",
                        sel && "bg-primary/5",
                      )}
                    >
                      <Avatar nombre={p.nombre} size={20} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold">{p.nombre}</span>
                        <span className="block text-[10px] text-muted-foreground">
                          {p.rol ?? "Sin rol"}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded border",
                          sel
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border",
                        )}
                      >
                        {sel && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <label htmlFor="nota-texto" className="text-xs font-semibold text-muted-foreground">
          Mensaje
        </label>
        <Textarea
          id="nota-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escribe tu nota o mensaje aquí…"
          className="mt-1 h-24 resize-none"
          maxLength={1000}
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {RAPIDOS.map(([l, m]) => (
            <Button
              key={l}
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setTexto(m)}
            >
              {l}
            </Button>
          ))}
        </div>

        <p className="mt-3 mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
          Vista previa — como lo verá el colaborador
        </p>
        <div className="min-h-10 rounded-lg border bg-muted/40 p-3 text-xs">
          {texto.trim() ? (
            <div
              className={cn(
                "rounded-lg border p-3",
                tipo === "alerta"
                  ? "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40"
                  : "border-primary/30 bg-primary/5",
              )}
            >
              <p
                className={cn(
                  "mb-1 text-[10px] font-bold uppercase tracking-wide",
                  tipo === "alerta" ? "text-red-700 dark:text-red-300" : "text-primary",
                )}
              >
                {NOTA_TIPO[tipo].icono} {NOTA_TIPO[tipo].label} · Ahora mismo
              </p>
              <p className="text-sm leading-relaxed text-foreground">{texto}</p>
            </div>
          ) : (
            <span className="italic text-muted-foreground">El mensaje aparecerá aquí…</span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Enviar por
            </p>
            <div className="flex gap-1.5">
              <Pastilla activa={inApp} onClick={() => setInApp(!inApp)}>
                🔔 In-app
              </Pastilla>
              <Pastilla activa={whatsapp} onClick={() => setWhatsapp(!whatsapp)}>
                💬 WhatsApp
              </Pastilla>
            </div>
          </div>
          <Button onClick={intentarEnviar} disabled={enviar.isPending}>
            {enviar.isPending ? <Loader2 className="animate-spin" /> : <Send />} Enviar nota
          </Button>
        </div>
        {whatsapp && (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-[11px] text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            WhatsApp aún no se envía: cada mensaje fuera de la ventana de 24 h cobra plantilla de
            Meta. La nota queda registrada y sí llega en la app.
          </p>
        )}
      </Seccion>

      <div className="flex flex-col gap-4">
        <Seccion titulo="Historial enviado" extra={<Badge variant="secondary">Este mes</Badge>}>
          {notas.isLoading && <Skeleton className="h-24 w-full" />}
          {notas.isError && (
            <Vacio texto={errorTexto(notas.error, "No se pudo leer el historial.")} />
          )}
          {notas.data && delMes.length === 0 && <Vacio texto="Este mes aún no enviaste notas." />}
          <ul className="divide-y">
            {delMes.map((n) => (
              <NotaItem key={n.id} n={n} personas={personas.data} />
            ))}
          </ul>
        </Seccion>
        <Seccion titulo="Plantillas rápidas">
          <ul className="divide-y">
            {[...propias, ...PLANTILLAS_BASE].map((p) => (
              <li key={`${p.nombre}-${p.texto}`} className="flex items-center gap-2 py-2">
                <span className="text-base">{p.icono}</span>
                <span className="min-w-0 flex-1 truncate text-xs font-bold">{p.nombre}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setTexto(p.texto)}
                >
                  Usar
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            className="mt-2 w-full border border-dashed text-xs"
            onClick={guardarPlantilla}
          >
            + Guardar nota actual como plantilla
          </Button>
        </Seccion>
      </div>
    </div>
  );
}
