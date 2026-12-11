"use client";

import { type FormEvent, useState } from "react";
import { mensajeError } from "@/lib/superadmin/acciones";
import type { CuentaEncontrada } from "@/lib/superadmin/types";
import { buscarCuentas } from "@/services/superadminAlta";
import { Campo, ErrorAccion, ESTILO_CAMPO, Nota } from "./ui";

// FEAT-37 E2, paso 0 — buscar si la persona ya tiene cuenta (correo, DNI/RUC o teléfono, coincidencia exacta).
// Sin coincidencias se sigue con una cuenta nueva; una cuenta sin empresa se usa tal cual; una con empresa ya es
// cliente y se abre su ficha.

const MINIMO = 3;
const BOTON = "rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold";

const nombreDe = (c: CuentaEncontrada) => [c.name, c.surname].filter(Boolean).join(" ") || c.email;

export function AltaBuscar({
  inicial,
  onSinCoincidencias,
  onUsar,
  onNueva,
  onAbrirFicha,
  conPlan,
}: {
  inicial: string;
  onSinCoincidencias: () => void;
  onUsar: (cuenta: CuentaEncontrada) => void;
  onNueva: () => void;
  onAbrirFicha: (destino: { userId: string; companyId: string | null }) => void;
  /** Las cuentas que ya tienen un plan vivo (paga, debe o cortesía): el alta nueva no sirve, falta solo la empresa. */
  conPlan?: ReadonlySet<string>;
}) {
  const [q, setQ] = useState(inicial);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [encontradas, setEncontradas] = useState<CuentaEncontrada[] | null>(null);

  const puede = q.trim().length >= MINIMO && !buscando;

  const buscar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!puede) return;
    setBuscando(true);
    setError(null);
    try {
      const filas = await buscarCuentas(q.trim());
      if (filas.length === 0) onSinCoincidencias();
      else setEncontradas(filas);
    } catch (err) {
      setEncontradas(null);
      setError(mensajeError(err, "alta"));
    } finally {
      setBuscando(false);
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={(e) => void buscar(e)} className="flex items-end gap-2">
        <div className="flex-1">
          <Campo id="alta-buscar" label="Buscar cuenta">
            <input
              id="alta-buscar"
              value={q}
              placeholder="Correo, DNI/RUC o teléfono"
              onChange={(e) => setQ(e.target.value)}
              className={ESTILO_CAMPO}
            />
          </Campo>
        </div>
        <button type="submit" disabled={!puede} className="h-9 rounded-lg bg-pc-primary px-3 text-[13px] font-semibold text-white disabled:opacity-50">
          {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      <ErrorAccion error={error} />
      {encontradas && (
        <>
          <ul className="space-y-2">
            {encontradas.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 rounded-lg border border-pc-border-soft p-2.5">
                <div className="min-w-0">
                  <p className="font-medium">{nombreDe(c)}</p>
                  <p className="text-pc-text-muted">{`${c.email} · ${c.roleName ?? "Sin rol"}`}</p>
                  {c.companyId && <p className="font-medium text-pc-text">Ya es cliente</p>}
                  {!c.active && <p className="text-amber-900">Cuenta desactivada: reactivala en Usuarios</p>}
                </div>
                {c.companyId ? (
                  <button type="button" onClick={() => onAbrirFicha({ userId: c.id, companyId: c.companyId })} className={BOTON}>
                    Abrir ficha
                  </button>
                ) : conPlan?.has(c.id) ? (
                  // El paso del plan daría ALREADY_HAS_PLAN: lo que le falta es la empresa, que se crea desde Altas.
                  c.active && <p className="max-w-[14rem] text-right text-[12px] font-medium text-amber-900">Ya tiene plan: creale la empresa desde Altas</p>
                ) : (
                  c.active && (
                    <button type="button" onClick={() => onUsar(c)} className={BOTON}>
                      Usar esta cuenta
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
          <Nota>Si no es ninguna de estas, podés crear una cuenta nueva con otros datos.</Nota>
          <button type="button" onClick={onNueva} className={BOTON}>
            Crear una cuenta nueva
          </button>
        </>
      )}
    </div>
  );
}
