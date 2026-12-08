"use client";
import axios from "axios";
import { History, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getUserChanges, type UserChange, type UserChangePage } from "./userChangesService";
import { formatLastAccess } from "./usersCsv";

const PAGE_SIZE = 20;

const FIELD_LABELS: Record<string, string> = {
  name: "Nombre",
  surname: "Apellido",
  address: "Dirección",
  city: "Departamento",
  province: "Provincia",
  district: "Distrito",
  phoneNumber: "Teléfono",
  role: "Rol",
  status: "Estado",
};

const ACTION_LABELS: Record<string, { label: string; className: string }> = {
  USER_CREATED: { label: "Alta", className: "bg-green-100 text-green-700 hover:bg-green-100" },
  USER_UPDATED: { label: "Datos", className: "bg-blue-100 text-blue-700 hover:bg-blue-100" },
  ROLE_CHANGED: { label: "Rol", className: "bg-violet-100 text-violet-700 hover:bg-violet-100" },
  STATUS_CHANGED: {
    label: "Estado",
    className: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  },
  PASSWORD_RESET: {
    label: "Contraseña",
    className: "bg-slate-100 text-slate-700 hover:bg-slate-100",
  },
};

function describeChange(change: UserChange): string {
  const field = FIELD_LABELS[change.field ?? ""] ?? change.field ?? "";
  if (change.action === "USER_CREATED")
    return `Se creó el usuario${change.newValue ? ` con el rol ${change.newValue}` : ""}.`;
  if (change.action === "PASSWORD_RESET")
    return change.newValue === "TEMPORARY"
      ? "El administrador puso una contraseña temporal."
      : "El administrador envió un enlace para restablecer la contraseña.";
  const before = change.oldValue || "vacío";
  const after = change.newValue || "vacío";
  return `${field}: ${before} → ${after}`;
}

function errorMessage(cause: unknown): string {
  if (axios.isAxiosError(cause) && cause.response?.status === 403)
    return "Tu cuenta no tiene permiso para ver el historial de cambios.";
  return "No se pudo cargar el historial. Inténtalo de nuevo.";
}

export default function UserChangesPanel() {
  const [data, setData] = useState<UserChangePage | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (target: number, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const result = await getUserChanges({ page: target, size: PAGE_SIZE }, signal);
      if (!signal?.aborted) setData(result);
    } catch (cause) {
      if (!signal?.aborted) setError(errorMessage(cause));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    void load(page, abort.signal);
    return () => abort.abort();
  }, [load, page]);

  const total = data?.total ?? 0;
  const lastPage = Math.max(Math.ceil(total / PAGE_SIZE) - 1, 0);

  return (
    <section className="space-y-4" aria-label="Historial de cambios de usuarios">
      <div>
        <h2 className="text-lg font-semibold">Historial de cambios</h2>
        <p className="text-sm text-muted-foreground">
          Altas, cambios de datos, de rol y de estado de los usuarios del negocio. Lo más reciente
          primero.
        </p>
      </div>
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
          <Button variant="ghost" size="sm" onClick={() => void load(page)}>
            Reintentar
          </Button>
        </div>
      ) : null}
      {loading && !data ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando historial…
        </p>
      ) : null}
      {data && data.items.length === 0 && !error ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border p-8 text-center text-sm text-muted-foreground">
          <History className="h-6 w-6" />
          Aún no hay cambios registrados.
        </div>
      ) : null}
      {data && data.items.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-card" aria-busy={loading}>
          {data.items.map((change) => {
            const action = ACTION_LABELS[change.action] ?? {
              label: change.action,
              className: "",
            };
            return (
              <li
                key={change.id}
                className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-start sm:gap-4"
              >
                <div className="flex items-center gap-2 sm:w-56 sm:shrink-0 sm:flex-col sm:items-start">
                  <Badge className={action.className}>{action.label}</Badge>
                  <time className="text-xs text-muted-foreground" dateTime={change.createdAt}>
                    {formatLastAccess(change.createdAt)}
                  </time>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{describeChange(change)}</p>
                  <p className="break-all text-xs text-muted-foreground">
                    Usuario: {change.targetEmail || "—"} · Hecho por:{" "}
                    {change.actorEmail || "Sistema"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {data && total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={loading || page === 0}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <span className="text-muted-foreground">
            Página {page + 1} de {lastPage + 1} · {total} cambios
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={loading || page >= lastPage}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </Button>
        </div>
      ) : null}
    </section>
  );
}
