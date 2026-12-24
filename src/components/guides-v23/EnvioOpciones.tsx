"use client";

import { cn } from "@/lib/utils";
import { ENVIO_OPCIONES, type EnvioModo } from "./envioVenta";

interface Props {
  value: EnvioModo | null;
  disabled?: boolean;
  /** false = el courier no acepta que pague el cliente (su ficha). */
  aceptaCliente?: boolean;
  /** En una columna (Registrar venta) o en tres (Gestión COD). */
  columnas?: 1 | 3;
  onChange: (modo: EnvioModo) => void;
}

/** «¿Quién paga el envío?»: Envío gratis, Cobrar envío o Cliente paga al recibir (§10.1). */
export function EnvioOpciones({ value, disabled, aceptaCliente = true, columnas = 1, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="¿Quién paga el envío?" className={cn("grid gap-2", columnas === 3 && "sm:grid-cols-3")}>
      {ENVIO_OPCIONES.map(({ modo, label, hint }) => {
        const rechaza = modo === "cliente" && !aceptaCliente;
        return (
          <label
            key={modo}
            className={cn(
              "flex cursor-pointer items-start gap-2 rounded-lg border bg-background p-3 text-sm",
              value === modo && "border-primary bg-primary/5",
              (disabled || rechaza) && "cursor-not-allowed opacity-60",
            )}
          >
            <input
              type="radio"
              name="quien-paga-envio"
              className="mt-0.5 accent-primary"
              checked={value === modo}
              disabled={disabled || rechaza}
              onChange={() => onChange(modo)}
            />
            <span>
              <span className="block font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{rechaza ? "Este courier no lo acepta" : hint}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
