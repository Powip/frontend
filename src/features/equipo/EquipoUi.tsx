"use client";

import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Loader2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { getCompRol } from "@/services/equipoCompService";
import type { EstadoMeta } from "@/services/equipoService";
import { getEquipoAcceso } from "@/services/equipoService";
import { getUsersByCompany } from "@/services/userService";
import { ESTADO_META, iniciales, personasDeUsuarios } from "./equipoFormat";

export const EQUIPO_KEYS = {
  acceso: (userId?: string, companyId?: string) => ["equipo", "acceso", userId, companyId] as const,
  personas: (companyId?: string) => ["equipo", "personas", companyId] as const,
  resumen: (periodo: string) => ["equipo", "resumen", periodo] as const,
  colaboradores: (periodo: string) => ["equipo", "colaboradores", periodo] as const,
  historial: ["equipo", "historial"] as const,
  notas: ["equipo", "notas"] as const,
  campanas: ["equipo", "campanas"] as const,
  miResumen: (userId: string | undefined, periodo: string) =>
    ["equipo", "mi-resumen", userId ?? "yo", periodo] as const,
};

/**
 * Quién puede usar Equipo lo decide ms-ventas (empresa del usuario; 403 = no). El menú lo usa
 * también, así que la clave va por usuario y empresa para no mostrar el acceso de otra sesión.
 */
export function useEquipoAcceso(enabled = true) {
  const { auth } = useAuth();
  return useQuery({
    queryKey: EQUIPO_KEYS.acceso(auth?.user.id, auth?.company?.id),
    queryFn: getEquipoAcceso,
    enabled: enabled && !!auth?.accessToken,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/** Colaboradores de la empresa (lectura de ms-auth, la misma lista de Usuarios y roles). */
export function usePersonasEmpresa(enabled = true) {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  return useQuery({
    queryKey: EQUIPO_KEYS.personas(companyId),
    queryFn: async () =>
      personasDeUsuarios(await getUsersByCompany(companyId as string, auth?.accessToken as string)),
    enabled: enabled && !!companyId && !!auth?.accessToken,
    staleTime: 60_000,
  });
}

/** Nombre visible de cada colaborador: el de Usuarios y roles; si no está, el que guardó ms-ventas. */
export function useNombres(enabled = true) {
  const personas = usePersonasEmpresa(enabled);
  const mapa = new Map((personas.data ?? []).map((p) => [p.userId, p.nombre]));
  return (userId: string, porDefecto: string) => mapa.get(userId) ?? porDefecto;
}

/** Botón tipo pastilla para filtros y selecciones (Todos / Ventas / Call / Ops…). */
export function Pastilla({
  activa,
  onClick,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
        activa
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-muted-foreground hover:border-primary/50",
      )}
    >
      {children}
    </button>
  );
}

export const errorTexto = (error: unknown, porDefecto = "No se pudo completar la acción.") => {
  if (isAxiosError(error)) {
    const mensaje = (error.response?.data as { message?: string | string[] } | undefined)?.message;
    if (Array.isArray(mensaje)) return mensaje.join(" · ");
    if (mensaje) return mensaje;
  }
  return porDefecto;
};

interface FrameProps {
  titulo: string;
  descripcion?: string;
  /** Pantallas del administrador: a una colaboradora se le muestra el aviso y el enlace a «Mi rendimiento». */
  soloAdmin?: boolean;
  /** Con soloAdmin: también entra quien el admin marcó como aprobador (Reglas generales). */
  permiteAprobador?: boolean;
  acciones?: ReactNode;
  children:
    | ReactNode
    | ((acceso: { userId: string; esAdmin: boolean; esAprobador: boolean }) => ReactNode);
}

/** Rol en Comisiones (admin / aprobador) según ms-ventas. */
export function useCompRol(enabled = true) {
  const { auth } = useAuth();
  return useQuery({
    queryKey: ["equipo", "comp", "rol", auth?.user.id, auth?.company?.id],
    queryFn: getCompRol,
    enabled: enabled && !!auth?.accessToken,
    retry: false,
    staleTime: 60_000,
  });
}

/** Marco común: valida el acceso con ms-ventas, muestra el cambio Administrador/Colaborador y las acciones. */
export function EquipoFrame({
  titulo,
  descripcion,
  soloAdmin,
  permiteAprobador,
  acciones,
  children,
}: FrameProps) {
  const acceso = useEquipoAcceso();
  const pathname = usePathname();
  const pideRol = !!permiteAprobador && !!acceso.data && !acceso.data.esAdmin;
  const rol = useCompRol(pideRol);
  const esAprobador = !!acceso.data?.esAdmin || (pideRol && !!rol.data?.esAprobador);

  if (acceso.isLoading || (pideRol && rol.isLoading)) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando módulo Equipo…
      </div>
    );
  }
  if (acceso.isError || !acceso.data) {
    const prohibido = isAxiosError(acceso.error) && acceso.error.response?.status === 403;
    return (
      <AvisoCentro
        titulo={prohibido ? "Módulo no habilitado" : "No se pudo abrir el módulo"}
        texto={
          prohibido
            ? "El módulo Equipo no está habilitado para tu cuenta."
            : errorTexto(acceso.error)
        }
      />
    );
  }
  if (soloAdmin && !acceso.data.esAdmin && !esAprobador) {
    return (
      <AvisoCentro
        titulo="Solo para administradores"
        texto="Esta pantalla la usa el dueño o un administrador."
      >
        <Button asChild>
          <Link href="/equipo/mi-rendimiento">Ver mi rendimiento</Link>
        </Button>
      </AvisoCentro>
    );
  }

  const enColaborador = pathname.startsWith("/equipo/mi-rendimiento");
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="font-montserrat text-xl font-bold text-foreground md:text-2xl">
            {titulo}
          </h1>
          {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {esAprobador && (
            // biome-ignore lint/a11y/useSemanticElements: grupo de enlaces, no de campos de formulario
            <div
              className="inline-flex rounded-lg border bg-muted p-[3px]"
              role="group"
              aria-label="Vista"
            >
              <Link
                href="/equipo/cuotas"
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-semibold",
                  !enColaborador
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Administrador
              </Link>
              <Link
                href="/equipo/mi-rendimiento"
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-semibold",
                  enColaborador
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Colaborador
              </Link>
            </div>
          )}
          {acciones}
        </div>
      </div>
      {typeof children === "function" ? children({ ...acceso.data, esAprobador }) : children}
    </div>
  );
}

function AvisoCentro({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <Card className="max-w-md rounded-xl">
        <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
          <ShieldAlert className="h-8 w-8 text-primary" />
          <h2 className="font-montserrat text-lg font-bold">{titulo}</h2>
          <p className="text-sm text-muted-foreground">{texto}</p>
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

/** Sub-pestañas tipo segmento (las del mockup bajo el título). */
export function SubTabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (value: T) => void;
  items: Array<{ id: T; label: string }>;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-[3px]" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            value === item.id
              ? "bg-background text-primary shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Seccion({
  titulo,
  extra,
  children,
  className,
}: {
  titulo?: string;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("rounded-xl", className)}>
      <CardContent className="p-4">
        {(titulo || extra) && (
          <div className="mb-3 flex items-center justify-between gap-2">
            {titulo && (
              <h3 className="font-montserrat text-sm font-bold text-foreground">{titulo}</h3>
            )}
            {extra}
          </div>
        )}
        {children}
      </CardContent>
    </Card>
  );
}

export function Kpi({
  label,
  valor,
  detalle,
  tono = "default",
}: {
  label: string;
  valor: ReactNode;
  detalle?: ReactNode;
  tono?: "default" | "ok" | "warn" | "bad" | "brand";
}) {
  const color = {
    default: "text-foreground",
    ok: "text-green-700 dark:text-green-300",
    warn: "text-yellow-700 dark:text-yellow-300",
    bad: "text-red-700 dark:text-red-300",
    brand: "text-primary",
  }[tono];
  return (
    <Card className="rounded-xl">
      <CardContent className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p className={cn("mt-1 font-montserrat text-2xl font-bold", color)}>{valor}</p>
        {detalle && <p className="mt-0.5 text-xs text-muted-foreground">{detalle}</p>}
      </CardContent>
    </Card>
  );
}

const TONO_BARRA: Record<EstadoMeta, string> = {
  completada: "bg-green-600",
  en_ruta: "bg-primary",
  atencion: "bg-yellow-500",
  en_riesgo: "bg-red-500",
  sin_meta: "bg-muted-foreground/40",
};

export function Barra({
  pct,
  estado,
  className,
}: {
  pct: number | null;
  estado?: EstadoMeta;
  className?: string;
}) {
  const ancho = Math.max(0, Math.min(pct ?? 0, 100));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn("h-full rounded-full", estado ? TONO_BARRA[estado] : "bg-primary")}
        style={{ width: `${ancho}%` }}
      />
    </div>
  );
}

export function EstadoBadge({ estado }: { estado: EstadoMeta }) {
  const e = ESTADO_META[estado];
  return <Badge variant={e.variant}>{e.label}</Badge>;
}

export function Avatar({ nombre, size = 28 }: { nombre: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {iniciales(nombre)}
    </span>
  );
}

/** Mini-gráfico de los últimos 7 días (columnas). */
export function Sparkline({ valores, className }: { valores: number[]; className?: string }) {
  const max = Math.max(...valores, 1);
  return (
    <div className={cn("flex h-6 items-end gap-[2px]", className)} title={valores.join(" · ")}>
      {valores.map((valor, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: los 7 días tienen posición fija
          key={i}
          className={cn(
            "w-1.5 rounded-sm",
            i === valores.length - 1 ? "bg-primary" : "bg-primary/35",
          )}
          style={{ height: `${Math.max(8, Math.round((valor / max) * 100))}%` }}
        />
      ))}
    </div>
  );
}

const MEDALLAS = ["text-yellow-500", "text-gray-400", "text-amber-700"];

export function Posicion({ n }: { n: number }) {
  return (
    <span
      className={cn(
        "w-5 text-center font-montserrat text-sm font-bold",
        MEDALLAS[n - 1] ?? "text-muted-foreground",
      )}
    >
      {n}
    </span>
  );
}

export function PeriodoSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (periodo: string) => void;
}) {
  return (
    <input
      type="month"
      aria-label="Periodo"
      value={value}
      onChange={(e) => e.target.value && onChange(e.target.value)}
      className="h-9 rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none"
    />
  );
}

export function Vacio({ texto }: { texto: string }) {
  return (
    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      {texto}
    </p>
  );
}

/** Mes actual en hora Lima (AAAA-MM). */
export const periodoActual = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit" })
    .format(new Date())
    .slice(0, 7);

/** Hoy en hora Lima (AAAA-MM-DD). */
export const hoyLima = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
