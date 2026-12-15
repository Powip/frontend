"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PAU_NOMBRE, pauFecha, pauResultadoLabel } from "./pauEstado";
import {
  getPauRegistro,
  type PauAgente,
  type PauFilaRegistro,
  pauSeguridadError,
} from "./pauSeguridadService";

const PAGINA = 25;

const AGENTES: { value: "" | PauAgente; label: string }[] = [
  { value: "", label: "Las dos" },
  { value: "interna", label: PAU_NOMBRE.interna },
  { value: "crm", label: PAU_NOMBRE.crm },
];

/** Lo que Pau hizo o intentó hacer en la empresa. Solo lectura: el registro no se borra ni se edita. */
export function PauRegistro({ version }: { version: number }) {
  const [agente, setAgente] = useState<"" | PauAgente>("");
  const [filas, setFilas] = useState<PauFilaRegistro[]>([]);
  const [siguiente, setSiguiente] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(
    async (antesDeId?: number, signal?: AbortSignal) => {
      setCargando(true);
      setError("");
      try {
        const page = await getPauRegistro(
          { agente: agente || undefined, antesDeId, limite: PAGINA },
          signal,
        );
        setFilas((prev) => (antesDeId ? [...prev, ...page.filas] : page.filas));
        setSiguiente(page.filas.length >= PAGINA ? page.siguiente : null);
      } catch (e) {
        if (!signal?.aborted) setError(pauSeguridadError(e, "No pudimos cargar el registro."));
      } finally {
        if (!signal?.aborted) setCargando(false);
      }
    },
    [agente],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: version recarga cuando cambia algo
  useEffect(() => {
    const controller = new AbortController();
    void cargar(undefined, controller.signal);
    return () => controller.abort();
  }, [cargar, version]);

  return (
    <section className="rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Lo que hace Pau</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada acción que Pau hace o intenta queda aquí, con fecha y resultado. No se puede borrar.
          </p>
        </div>
        <fieldset className="flex gap-2 border-0 p-0" aria-label="Filtrar por Pau">
          {AGENTES.map((a) => (
            <Button
              key={a.value || "todas"}
              size="sm"
              variant={agente === a.value ? "default" : "outline"}
              onClick={() => setAgente(a.value)}
            >
              {a.label}
            </Button>
          ))}
        </fieldset>
      </div>

      {error ? (
        <p role="alert" className="mt-4 text-sm font-medium text-red-600">
          {error}
        </p>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="pau-registro">
          <thead>
            <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Cuándo</th>
              <th className="py-2 pr-4 font-medium">Pau</th>
              <th className="py-2 pr-4 font-medium">Qué hizo</th>
              <th className="py-2 pr-4 font-medium">Resultado</th>
              <th className="py-2 font-medium">Motivo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const r = pauResultadoLabel(f.resultado);
              return (
                <tr key={f.id} className="border-b last:border-0">
                  <td className="whitespace-nowrap py-2 pr-4">{pauFecha(f.creadoEn)}</td>
                  <td className="py-2 pr-4">{PAU_NOMBRE[f.agente]}</td>
                  <td className="py-2 pr-4">{f.herramienta ?? (f.tipo === "seguridad" ? "Seguridad" : "—")}</td>
                  <td className="py-2 pr-4">
                    <Badge variant={r.tono}>{r.label}</Badge>
                  </td>
                  <td className="py-2 text-muted-foreground">{f.motivo ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!cargando && filas.length === 0 && !error ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Pau aún no hizo nada en tu empresa.</p>
        ) : null}
      </div>

      <div className="mt-4 flex items-center gap-3">
        {cargando ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Cargando" /> : null}
        {siguiente && !cargando ? (
          <Button variant="outline" size="sm" onClick={() => void cargar(siguiente)}>
            Ver más antiguos
          </Button>
        ) : null}
      </div>
    </section>
  );
}
