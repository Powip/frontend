"use client";

import { type Alta, LINEAS_ALTA, type LineaAlta, type PasoAlta, pasoActual } from "@/lib/superadmin/alta";

// FEAT-37 E2 — las líneas del alta con su ✓ o ✗. El almacén es una línea propia, pero se repite desde el paso de la
// empresa: «Reintentar» está solo en la línea del paso que falló.

const TITULOS: Record<LineaAlta, string> = {
  cuenta: "Cuenta del dueño",
  plan: "Plan y pago",
  empresa: "Empresa y tienda",
  almacen: "Almacén",
  link: "Link para crear la contraseña",
};

const MARCAS = {
  ok: { simbolo: "✓", nombre: "Hecho", color: "text-green-700" },
  fallo: { simbolo: "✗", nombre: "Falló", color: "text-red-700" },
  salteado: { simbolo: "–", nombre: "Salteado", color: "text-pc-text-muted" },
  pendiente: { simbolo: "·", nombre: "Pendiente", color: "text-pc-text-muted" },
} as const;

export function AltaPasos({
  alta,
  enCurso,
  notas,
  ocupado,
  onReintentar,
}: {
  alta: Alta;
  /** El paso que se está llamando ahora. */
  enCurso: PasoAlta | null;
  /** Qué quedó hecho, para las líneas en ✓ (por ejemplo, a quién se le mandó el link). */
  notas: Partial<Record<LineaAlta, string>>;
  ocupado: boolean;
  onReintentar: () => void;
}) {
  const actual = pasoActual(alta);
  return (
    <ol aria-label="Pasos del alta" className="space-y-1.5 rounded-lg border border-pc-border-soft bg-pc-bg p-3">
      {LINEAS_ALTA.map((linea) => {
        const { estado, detalle } = alta.pasos[linea];
        const corriendo = enCurso === linea;
        const marca = MARCAS[estado];
        // El motivo del almacén ya lo dice la línea de la empresa.
        const texto = estado === "ok" ? notas[linea] : linea === "almacen" ? undefined : detalle;
        return (
          <li key={linea} className="flex items-start gap-2">
            {corriendo ? (
              <span role="img" aria-label="En curso" className="w-4 animate-pulse text-center text-pc-text-muted">
                …
              </span>
            ) : (
              <span role="img" aria-label={marca.nombre} className={`w-4 text-center font-semibold ${marca.color}`}>
                {marca.simbolo}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{TITULOS[linea]}</p>
              {texto && <p className={estado === "fallo" ? "text-red-800" : "text-pc-text-muted"}>{texto}</p>}
            </div>
            {estado === "fallo" && linea === actual && (
              <button
                type="button"
                onClick={onReintentar}
                disabled={ocupado}
                className="rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold disabled:opacity-50"
              >
                Reintentar
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
