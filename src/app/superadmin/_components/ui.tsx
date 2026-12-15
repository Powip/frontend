"use client";

/**
 * Piezas visuales del superadmin (FEAT-37), con los tokens `pc-*` del Panel de control (que bajo `body.sa-tema` toman la
 * paleta del mockup, ver `src/styles/superadmin.css`). Cada bloque de datos carga y falla solo (`Bloque`); los estados
 * llevan texto, no solo color.
 */

import { Check, ChevronDown, EllipsisVertical, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useEffect, useId, useState } from "react";
import { PanelNoDisponible, PanelSkeleton, type SkeletonVariant } from "@/components/panel-control/PanelStates";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { blockProblem } from "@/lib/superadmin/model";
import type { ClientState, UsageState } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";

/** El «?» con la definición de un número, igual que el `InfoTip` del Panel pero con texto propio. */
export function Definicion({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Qué significa ${termino}`}
          onClick={(event) => event.stopPropagation()}
          className="inline-grid size-4 shrink-0 place-items-center rounded-full bg-pc-border-soft text-[10px] font-bold normal-case tracking-normal text-pc-text-muted outline-none hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          ?
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        <span className="font-semibold">{termino}: </span>
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export interface MetaKpi {
  actual: number;
  objetivo: number;
  formato: (n: number) => string;
}

/**
 * El avance de una meta, en porcentaje entero (`Math.round(actual / objetivo * 100)`), o `null` si no hay meta (`objetivo`
 * en 0 o menos). Es la cuenta de siempre del KPI de meta, sin cambios: el único cálculo de avance que hace el front.
 */
export function avanceMeta(actual: number, objetivo: number): number | null {
  return objetivo > 0 ? Math.round((actual / objetivo) * 100) : null;
}

/** Los cinco colores de acento del mockup (`.ic.violet|green|amber|red|blue`); «teal» es el primario. */
export type TonoSa = "teal" | "green" | "amber" | "red" | "blue";

/** Fondo y color del cuadrito de ícono de un KPI, por tono. */
const ICONO_KPI: Record<TonoSa, string> = {
  teal: "bg-pc-primary-soft text-pc-primary",
  green: "bg-[var(--sa-green-soft)] text-[color:var(--sa-green)]",
  amber: "bg-[var(--sa-amber-soft)] text-[color:var(--sa-amber)]",
  red: "bg-[var(--sa-red-soft)] text-[color:var(--sa-red)]",
  blue: "bg-[var(--sa-blue-soft)] text-[color:var(--sa-blue)]",
};

/** Sombra de las tarjetas del mockup (`--shadow`). Va literal: una `var()` ambigua la tomaría por color. */
const SOMBRA_SA = "shadow-[0_1px_2px_rgba(16,20,40,0.04),0_4px_16px_rgba(16,20,40,0.04)]";

export function SuperKpi({
  label,
  value,
  sub,
  definicion,
  meta,
  loading = false,
  icono: Icono,
  tono = "teal",
  variacion,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  definicion?: ReactNode;
  meta?: MetaKpi;
  loading?: boolean;
  /** Con ícono el KPI toma el aspecto del mockup: cuadrito de color, etiqueta chica y valor grande. */
  icono?: LucideIcon;
  tono?: TonoSa;
  /** La flecha y el texto que ya dijo el servidor («14%»): acá no se calcula nada. */
  variacion?: { texto: string; sube: boolean };
}) {
  const avance = meta ? avanceMeta(meta.actual, meta.objetivo) : null;
  const conIcono = !!Icono;
  const etiqueta = (
    <h3
      className={cn(
        "flex items-center gap-1.5 text-[11px] uppercase text-pc-text-muted",
        conIcono ? "font-semibold tracking-[0.3px]" : "font-bold tracking-[0.08em]",
      )}
    >
      <span className="break-words">{label}</span>
      {definicion && <Definicion termino={label}>{definicion}</Definicion>}
    </h3>
  );
  return (
    <section
      aria-label={label}
      className={cn(
        "flex min-w-0 flex-col border border-pc-border bg-pc-card",
        conIcono
          ? cn("rounded-[14px] px-4 py-[15px]", SOMBRA_SA)
          : "rounded-2xl p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)]",
      )}
    >
      {Icono ? (
        <div className="mb-[11px] flex items-center gap-[9px]">
          <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-[9px]", ICONO_KPI[tono])}>
            <Icono className="size-4" />
          </span>
          {etiqueta}
        </div>
      ) : (
        etiqueta
      )}
      {loading ? (
        <div className="mt-2 space-y-2" role="status" aria-busy="true" aria-label={`Cargando ${label}`}>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-40" />
        </div>
      ) : (
        <>
          <p
            className={cn(
              "break-words leading-tight tabular-nums text-pc-text",
              conIcono
                ? "text-[23px] font-extrabold tracking-[-0.6px]"
                : "mt-1.5 text-xl font-bold tracking-tight sm:text-2xl",
            )}
          >
            {value}
          </p>
          {(sub || variacion) && (
            <div className={cn("mt-1 text-pc-text-muted", conIcono ? "text-[11px]" : "text-[12px]")}>
              {variacion && (
                <span className={cn("mr-1 text-[11px] font-bold", variacion.sube ? "text-pc-ok" : "text-pc-bad")}>
                  {variacion.sube ? "▲" : "▼"} {variacion.texto}
                </span>
              )}
              {sub}
            </div>
          )}
          {meta && avance !== null && (
            <div className="mt-2">
              <div className="flex justify-between text-[11px] text-pc-text-muted">
                <span>meta {meta.formato(meta.objetivo)}</span>
                <span className="font-semibold tabular-nums">{avance}%</span>
              </div>
              <div
                className="mt-1 h-1.5 overflow-hidden rounded-full bg-pc-border-soft"
                role="progressbar"
                aria-label={`Avance de ${label} contra la meta`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(avance, 100)}
              >
                <div className="h-full rounded-full bg-pc-primary" style={{ width: `${Math.min(avance, 100)}%` }} />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export interface QueryBloque<T> {
  data?: T;
  isPending: boolean;
  isError: boolean;
  isFetching?: boolean;
  error: unknown;
  refetch: () => unknown;
}

/** Un bloque que carga y falla solo: esqueleto, «No se pudo leer …» con Reintentar, o falta de permiso. */
export function Bloque<T>({
  query,
  nombre,
  variante = "tabla",
  detalle,
  children,
}: {
  query: QueryBloque<T>;
  nombre: string;
  variante?: SkeletonVariant;
  /** Lo que el servidor dijo del error, si dijo algo: reemplaza el texto de siempre. */
  detalle?: (error: unknown) => string | undefined;
  children: (data: T) => ReactNode;
}) {
  if (query.isError) {
    if (blockProblem(query.error) === "permiso") {
      return (
        <PanelNoDisponible titulo={`Tu cuenta no tiene permiso para ver ${nombre}`} mensaje="El resto del panel funciona." />
      );
    }
    return (
      <PanelNoDisponible
        titulo={`No se pudo leer ${nombre}`}
        mensaje={detalle?.(query.error) ?? "El resto del panel sigue funcionando."}
        onRetry={() => void query.refetch()}
        reintentando={!!query.isFetching}
      />
    );
  }
  if (query.data === undefined) return <PanelSkeleton variant={variante} label={nombre} />;
  return <>{children(query.data)}</>;
}

/**
 * T5 — la franja de una fuente que no llegó, dentro de una tarjeta que muestra otras: «No se pudo leer …» con Reintentar
 * o, sin permiso, solo el aviso. El resto de la tarjeta sigue.
 */
export function FranjaFuente({
  nombre,
  error,
  detalle,
  onReintentar,
  reintentando = false,
}: {
  nombre: string;
  error?: unknown;
  /** Lo que dijo el servidor, si dijo algo. */
  detalle?: string;
  onReintentar: () => void;
  reintentando?: boolean;
}) {
  const sinPermiso = error !== undefined && blockProblem(error) === "permiso";
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-pc-bad/30 bg-pc-bad-soft px-3 py-2 text-[12.5px] text-pc-bad"
    >
      <span className="mr-auto">
        {sinPermiso ? `Tu cuenta no tiene permiso para ver ${nombre}.` : `No se pudo leer ${nombre}${detalle ? `: ${detalle}` : ""}.`}
      </span>
      {!sinPermiso && (
        <Button type="button" variant="outline" size="sm" disabled={reintentando} onClick={onReintentar}>
          {reintentando ? "Reintentando…" : "Reintentar"}
        </Button>
      )}
    </div>
  );
}

/** El texto que mandó una ruta del servidor (por ejemplo, que ms-auth no responde), si mandó uno. */
export function textoDelServidor(error: unknown): string | undefined {
  const texto = (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error;
  return typeof texto === "string" ? texto : undefined;
}

type Tono = "ok" | "warn" | "bad" | "info" | "neutro" | "teal";

/** Las insignias del mockup (`.b-green|amber|red|blue|gray|violet`): con `sa-tema`, `pc-*` ya trae sus colores. */
const TONO: Record<Tono, string> = {
  ok: "bg-pc-ok-soft text-pc-ok",
  warn: "bg-pc-warn-soft text-pc-warn",
  bad: "bg-pc-bad-soft text-pc-bad",
  info: "bg-pc-info-soft text-pc-info",
  neutro: "bg-[var(--sa-gray-soft,var(--pc-border-soft))] text-[color:var(--sa-gray-ink,var(--pc-text-muted))]",
  teal: "bg-pc-primary-soft text-pc-primary",
};

export function Pastilla({ tono = "neutro", children, className }: { tono?: Tono; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold",
        TONO[tono],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Una pastilla que dice por qué: las razones salen en un tooltip al pasar el mouse o al enfocarla con el teclado. No abre
 * la fila donde está.
 */
export function PastillaConRazones({ tono, razones, children }: { tono: Tono; razones: string[]; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          <Pastilla tono={tono}>{children}</Pastilla>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        <ul className="space-y-0.5">
          {razones.map((razon, i) => (
            <li key={`${i}-${razon}`}>{razon}</li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

export const ESTADO_CLIENTE: Record<ClientState, { texto: string; tono: Tono }> = {
  PAYING: { texto: "Activo", tono: "ok" },
  OVERDUE: { texto: "En mora", tono: "bad" },
  COURTESY: { texto: "Cortesía", tono: "info" },
  LOST: { texto: "Se fue", tono: "warn" },
  NEVER_PAID: { texto: "Sin pago", tono: "neutro" },
};

export function EstadoCliente({ state }: { state: ClientState | null }) {
  if (!state) return <span className="text-pc-text-soft">sin datos</span>;
  const { texto, tono } = ESTADO_CLIENTE[state];
  return <Pastilla tono={tono}>{texto}</Pastilla>;
}

export const ESTADO_USO: Record<UsageState, { texto: string; tono: Tono }> = {
  ACTIVA: { texto: "Activa", tono: "ok" },
  FRIA: { texto: "Fría", tono: "warn" },
  ABANDONADA: { texto: "Abandonada", tono: "bad" },
};

export function EstadoUso({ estado }: { estado: UsageState | null }) {
  if (!estado) return <span className="text-pc-text-soft">sin datos</span>;
  const { texto, tono } = ESTADO_USO[estado];
  return <Pastilla tono={tono}>{texto}</Pastilla>;
}

/** Botón «Excel» de una tabla. */
export function BotonExcel({ onClick, disabled, title }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50"
    >
      Excel
    </button>
  );
}

/** Una acción de encabezado: enlace si trae `href`, botón si trae `onClick`; sin ninguno, solo el texto. */
interface AccionEncabezado {
  texto: string;
  href?: string;
  onClick?: () => void;
}

function EnlaceAccion({ accion, className }: { accion: AccionEncabezado; className: string }) {
  const clase = cn("font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary", className);
  const texto = `${accion.texto} →`;
  if (accion.href) {
    return (
      <Link href={accion.href} className={clase}>
        {texto}
      </Link>
    );
  }
  if (accion.onClick) {
    return (
      <button type="button" onClick={accion.onClick} className={clase}>
        {texto}
      </button>
    );
  }
  return <span className={cn("font-semibold text-pc-primary", className)}>{texto}</span>;
}

/**
 * `.card` del mockup: encabezado con título, subtítulo, insignia y «texto →» a la derecha; cuerpo con su margen. Con
 * `herramientas` (un «Excel», un selector…) esas van a la derecha, antes de la `accion`; con `definicion` el título trae su
 * «?»; con `id` la tarjeta se puede apuntar con `#id`.
 */
export function Tarjeta({
  titulo,
  subtitulo,
  accion,
  insignia,
  herramientas,
  id,
  definicion,
  children,
  className,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  accion?: AccionEncabezado;
  insignia?: ReactNode;
  herramientas?: ReactNode;
  id?: string;
  /** La definición del título: se dice en el «?» que va junto a él. */
  definicion?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      aria-label={titulo}
      className={cn("min-w-0 rounded-[14px] border border-pc-border bg-pc-card", SOMBRA_SA, className)}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-pc-border px-[17px] py-3.5">
        <h3 className="text-[13px] font-bold text-pc-text">{titulo}</h3>
        {definicion && <Definicion termino={titulo}>{definicion}</Definicion>}
        {subtitulo && <span className="text-[11px] font-medium text-pc-text-muted">{subtitulo}</span>}
        {insignia}
        {(herramientas || accion) && (
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {herramientas}
            {accion && <EnlaceAccion accion={accion} className="text-[11px]" />}
          </div>
        )}
      </div>
      <div className="px-[17px] py-[15px]">{children}</div>
    </section>
  );
}

/** `.sec-head` del mockup: cuadrito numerado, título, subtítulo y, a la derecha, «texto →» o una barra de herramientas. */
export function SecHead({
  numero,
  titulo,
  subtitulo,
  accion,
  primero = false,
  children,
}: {
  /** El número de la sección o, como en el mockup, un ícono. */
  numero: ReactNode;
  titulo: string;
  subtitulo?: string;
  accion?: AccionEncabezado;
  /** El primero de la página va casi pegado al borde de arriba. */
  primero?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("mb-[13px] flex flex-wrap items-center gap-2.5", primero ? "mt-1" : "mt-[26px]")}>
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-pc-primary-soft text-[12px] font-extrabold text-pc-primary [&>svg]:size-[13px]"
      >
        {numero}
      </span>
      <h2 className="text-[14px] font-extrabold tracking-[-0.2px] text-pc-text">{titulo}</h2>
      {subtitulo && <span className="text-[11px] font-medium text-pc-text-muted">{subtitulo}</span>}
      {(accion || children) && (
        <div className="ml-auto flex items-center gap-3">
          {children}
          {accion && <EnlaceAccion accion={accion} className="text-[11.5px]" />}
        </div>
      )}
    </div>
  );
}

/** Los ocho colores fijos de las empresas del mockup (`AV`): el mismo `id` siempre cae en el mismo. */
const COLORES_AVATAR = ["#0891B2", "#7C3AED", "#027778", "#F5A623", "#94A3B8", "#12B886", "#EC4899", "#3B82F6"];

function colorDeAvatar(id: string): string {
  let suma = 0;
  for (let i = 0; i < id.length; i++) suma = (suma * 31 + id.charCodeAt(i)) >>> 0;
  return COLORES_AVATAR[suma % COLORES_AVATAR.length];
}

/** `.co .av` del mockup: cuadrito 26×26 con la inicial de la empresa en blanco y un color fijo por `id`. */
export function AvatarInicial({ nombre, id }: { nombre: string; id: string }) {
  const inicial = Array.from(nombre.trim())[0]?.toUpperCase() ?? "?";
  return (
    <span
      aria-hidden="true"
      className="grid size-[26px] shrink-0 place-items-center rounded-[7px] text-[11px] font-extrabold text-white"
      style={{ backgroundColor: colorDeAvatar(id) }}
    >
      {inicial}
    </span>
  );
}

export interface AccionMenuFila {
  texto: string;
  icono?: LucideIcon;
  onSelect: () => void;
  /** La acción destructiva va en rojo. */
  peligro?: boolean;
  /** Una línea fina antes de esta opción, para separar la zona de riesgo. */
  separadorAntes?: boolean;
}

/** `.kebab` + `.menu` del mockup: el botón de tres puntos de una fila y su menú de acciones (DropdownMenu de shadcn). */
export function MenuFila({ etiqueta, acciones }: { etiqueta: string; acciones: AccionMenuFila[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Acciones de ${etiqueta}`}
          onClick={(event) => event.stopPropagation()}
          className="grid size-7 place-items-center rounded-lg border border-transparent text-pc-text-muted outline-none hover:bg-[var(--sa-gray-soft,var(--pc-border-soft))] focus-visible:ring-2 focus-visible:ring-pc-primary data-[state=open]:bg-[var(--sa-gray-soft,var(--pc-border-soft))]"
        >
          <EllipsisVertical aria-hidden="true" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      {/* El `DropdownMenuContent` de la app no usa Portal: sus opciones son hijas de la fila y los eventos de React suben por
          el árbol igual. Sin esto, elegir «Suspender» también abriría la ficha de una fila con `onClick` o `onKeyDown`. */}
      <DropdownMenuContent
        className="min-w-[190px] p-1.5"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {acciones.map(({ texto, icono: Icono, onSelect, peligro, separadorAntes }) => (
          <Fragment key={texto}>
            {separadorAntes && <DropdownMenuSeparator className="mx-0.5 my-[5px] bg-pc-border" />}
            <DropdownMenuItem
              onSelect={() => onSelect()}
              className={cn(
                "items-center gap-[9px] rounded-lg px-2.5 py-2 text-[12.5px] font-medium",
                peligro ? "text-pc-bad hover:text-pc-bad focus:text-pc-bad" : "text-pc-text",
              )}
            >
              {Icono && <Icono aria-hidden="true" className={cn("size-[15px] shrink-0", peligro ? "text-pc-bad" : "text-pc-text-muted")} />}
              {texto}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * «Más filtros»: los filtros que el mockup no tiene y que no se quitan (§11.3) van acá, plegados. Arranca abierto si hay
 * alguno puesto (`activos > 0`) y el botón dice cuántos hay, así un filtro activo nunca queda escondido.
 */
export function MasFiltros({ activos, children }: { activos: number; children: ReactNode }) {
  const [abierto, setAbierto] = useState(activos > 0);
  // Un filtro que se pone con el grupo cerrado lo abre (nunca se cierra solo): uno activo no se queda escondido.
  useEffect(() => {
    if (activos > 0) setAbierto(true);
  }, [activos]);
  const idRegion = useId();
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idRegion}
        onClick={() => setAbierto((a) => !a)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
      >
        Más filtros{" "}
        {activos > 0 && <Pastilla tono="teal">({activos})</Pastilla>}
        <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", abierto && "rotate-180")} />
      </button>
      <div id={idRegion} role="group" aria-label="Más filtros" hidden={!abierto} className="mt-2">
        {children}
      </div>
    </div>
  );
}

export interface PasoStepper {
  etiqueta: string;
  estado: "hecho" | "actual" | "pendiente";
}

/**
 * `.stepper` del mockup (cajón de Activación): una lista de pasos con su círculo (✓ el hecho, el número el resto) y la
 * línea que los une. La etiqueta va debajo del círculo, centrada y entera (si no cabe, baja de renglón: nunca se corta).
 * El actual lleva `aria-current="step"` y el hecho lo dice con texto: ninguno se distingue solo por el color. Acá no se
 * decide qué paso es cuál: quien lo arma lo trae del servidor.
 */
export function Stepper({ pasos, etiqueta }: { pasos: PasoStepper[]; etiqueta: string }) {
  return (
    <ol aria-label={etiqueta} className="my-1 flex items-start">
      {pasos.map(({ etiqueta: nombre, estado }, i) => (
        <li
          key={nombre}
          title={nombre}
          aria-current={estado === "actual" ? "step" : undefined}
          className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
        >
          {/* La línea va del centro de este círculo al del siguiente, por detrás de los dos. */}
          {i < pasos.length - 1 && (
            <span
              aria-hidden="true"
              className={cn("absolute left-1/2 top-[12px] h-0.5 w-full", estado === "hecho" ? "bg-[var(--sa-green)]" : "bg-pc-border-soft")}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "relative z-10 grid size-[26px] shrink-0 place-items-center rounded-full text-[12px] font-extrabold",
              estado === "hecho" && "bg-[var(--sa-green)] text-white",
              estado === "actual" && "bg-pc-primary text-white",
              estado === "pendiente" && "bg-pc-border-soft text-pc-text-muted",
            )}
          >
            {estado === "hecho" ? <Check className="size-[13px]" /> : i + 1}
          </span>
          <span
            className={cn(
              "max-w-full break-words px-0.5 text-[11px] font-semibold leading-tight",
              estado === "pendiente" ? "text-pc-text-muted" : "text-pc-text",
            )}
          >
            {nombre}
            {estado === "hecho" && <span className="sr-only"> (hecho)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
