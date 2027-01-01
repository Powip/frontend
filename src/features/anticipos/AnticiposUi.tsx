"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Info, Loader2, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { getAnticiposAcceso } from "@/services/anticiposService";
import { iniciales } from "./anticiposFormat";

export const ANTICIPOS_KEYS = {
  all: ["anticipos"] as const,
  acceso: (userId?: string, companyId?: string) =>
    ["anticipos", "acceso", userId, companyId] as const,
  lista: (params: unknown) => ["anticipos", "lista", params] as const,
  detalle: (id?: string | null) => ["anticipos", "detalle", id] as const,
  reglas: (storeId?: string | null) => ["anticipos", "reglas", storeId] as const,
  vendedoras: () => ["anticipos", "vendedoras"] as const,
  almacenes: (storeId?: string | null) => ["anticipos", "almacenes", storeId] as const,
  finanzas: (storeId?: string | null) => ["anticipos", "finanzas", storeId] as const,
  metricas: (storeId?: string | null) => ["anticipos", "metricas", storeId] as const,
  ficha: (telefono?: string | null) => ["anticipos", "ficha", telefono] as const,
};

/** Acceso al módulo: lo decide ms-ventas (ANTICIPOS_ACCESS_EMAILS). Sin variable pública. */
export function useAnticiposAcceso(enabled = true) {
  const { auth } = useAuth();
  return useQuery({
    queryKey: ANTICIPOS_KEYS.acceso(auth?.user.id, auth?.company?.id),
    queryFn: getAnticiposAcceso,
    enabled: enabled && !!auth?.accessToken,
    retry: false,
    staleTime: 60_000,
  });
}

/** Contador del menú: anticipos que llegaron a su meta y esperan pasar a pedido. */
export function AnticiposMetaBadge() {
  const { data } = useAnticiposAcceso();
  const total = data?.acceso ? (data.meta_alcanzada ?? 0) : 0;
  if (total <= 0) return null;
  return (
    <span
      role="status"
      aria-label={`${total} anticipos con meta alcanzada`}
      title={`${total} anticipos con meta alcanzada`}
      className="ml-auto shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground"
    >
      {total > 99 ? "99+" : total}
    </span>
  );
}

/** Nombre visible del usuario de la sesión (ms-ventas no lo recibe en el token). */
export function useNombreUsuario() {
  const { auth } = useAuth();
  const u = auth?.user as
    | { name?: string | null; surname?: string | null; email?: string }
    | undefined;
  return [u?.name, u?.surname].filter(Boolean).join(" ").trim() || u?.email || "";
}

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
export const btnOutline =
  "inline-flex items-center justify-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
export const btnDanger =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-background px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50";
export const btnSm =
  "inline-flex items-center justify-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
export const btnSmPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50";
export const fieldCls =
  "block w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground";

export function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Barra({
  pct,
  className,
  tone = "primary",
}: {
  pct: number;
  className?: string;
  tone?: "primary" | "emerald" | "amber";
}) {
  const color =
    tone === "emerald" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : "bg-primary";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn("h-full rounded-full transition-all", color)}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

export function Avatar({
  nombre,
  className,
}: {
  nombre: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary",
        className,
      )}
      aria-hidden
    >
      {iniciales(nombre)}
    </span>
  );
}

export function Caja({
  titulo,
  extra,
  children,
  className,
}: {
  titulo?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      {(titulo || extra) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {titulo && <h3 className="text-sm font-semibold">{titulo}</h3>}
          {extra}
        </div>
      )}
      {children}
    </section>
  );
}

export function Nota({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warn" | "danger" | "ok";
  children: ReactNode;
  className?: string;
}) {
  const styles = {
    info: "border-primary/20 bg-primary/5 text-foreground",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    danger: "border-red-200 bg-red-50 text-red-800",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tone];
  const Icon = tone === "info" || tone === "ok" ? Info : AlertTriangle;
  return (
    <div
      className={cn(
        "flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
        styles,
        className,
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Kv({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-sm">
      <span className="shrink-0 text-muted-foreground">{k}</span>
      <span className="min-w-0 break-words text-right font-medium">{v}</span>
    </div>
  );
}

export function Campo({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega como hijo
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      <div className="w-full">{children}</div>
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function Segmentado<T extends string>({
  value,
  onChange,
  options,
  disabled,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: ReactNode; disabled?: boolean }>;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn("inline-flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1", className)}
      role="radiogroup"
    >
      {options.map((o) => (
        // biome-ignore lint/a11y/useSemanticElements: botón segmentado con rol de radio, como el resto del panel
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled || o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
            value === o.value
              ? "bg-background text-primary shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Paso({
  value,
  onChange,
  min,
  max,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
}) {
  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border">
      <button
        type="button"
        className="px-2.5 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        aria-label="Menos"
      >
        −
      </button>
      <span className="min-w-8 px-2 text-center text-sm font-semibold tabular-nums">{value}</span>
      <button
        type="button"
        className="px-2.5 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        aria-label="Más"
      >
        +
      </button>
    </div>
  );
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {texto}
    </div>
  );
}

export function SinAcceso({ mensaje }: { mensaje?: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border bg-card p-8 text-center">
      <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
      <h2 className="font-montserrat text-lg font-bold">Módulo no habilitado</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {mensaje || "Anticipos está en prueba y aún no está activo para tu cuenta."}
      </p>
    </div>
  );
}
