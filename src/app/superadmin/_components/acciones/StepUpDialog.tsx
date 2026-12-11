"use client";

import Link from "next/link";
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  credencialDe,
  esCodigoDeApp,
  esSinDosPasos,
  mensajeDosPasos,
  pareceCodigoDeRespaldo,
  SIN_ACTIVAR,
} from "@/lib/superadmin/seguridad";
import { type PedirCodigo, tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { pedirTokenDePaso } from "@/services/superadminSeguridad";
import { Campo, ErrorAccion, ESTILO_CAMPO } from "./ui";

// FEAT-37 T5-8 — el código de la 2FA para una acción con dinero. Cuando ms-subscription responde 403
// `STEP_UP_REQUIRED`, `useAccion` (y el alta) llaman a `usePedirCodigo()`: se abre este diálogo encima del de la acción,
// se cambia el código por un token de paso en ms-auth (queda en memoria, `tokenDePaso`) y la acción se reintenta con el
// mismo requestId. Un solo diálogo para todo el panel: `StepUpProvider` va en el layout del superadmin.

export const RUTA_SEGURIDAD = "/superadmin/seguridad";

const Contexto = createContext<PedirCodigo | null>(null);

/** La función que abre el diálogo del código; null fuera del panel del superadmin (la acción muestra el 403 como error). */
export const usePedirCodigo = (): PedirCodigo | null => useContext(Contexto);

export function StepUpProvider({ children }: { children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const pendiente = useRef<Promise<boolean> | null>(null);
  const resolver = useRef<((listo: boolean) => void) | null>(null);

  // Si dos acciones lo piden a la vez, comparten el mismo diálogo y el mismo token.
  const pedir = useCallback<PedirCodigo>(() => {
    if (pendiente.current) return pendiente.current;
    pendiente.current = new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
    setAbierto(true);
    return pendiente.current;
  }, []);

  const terminar = useCallback((listo: boolean) => {
    resolver.current?.(listo);
    resolver.current = null;
    pendiente.current = null;
    setAbierto(false);
  }, []);

  // Al salir del panel con el diálogo abierto, la acción que esperaba no queda colgada.
  useEffect(() => () => resolver.current?.(false), []);

  return (
    <Contexto.Provider value={pedir}>
      {children}
      {abierto && <StepUpDialog onListo={() => terminar(true)} onCancelar={() => terminar(false)} />}
    </Contexto.Provider>
  );
}

const BOTON = "rounded-lg px-3 py-1.5 text-[13px] font-semibold disabled:opacity-50";
const ENLACE = "font-semibold text-pc-primary underline-offset-2 hover:underline";

export function StepUpDialog({ onListo, onCancelar }: { onListo: () => void; onCancelar: () => void }) {
  const [deRespaldo, setDeRespaldo] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sinDosPasos, setSinDosPasos] = useState(false);
  const enCurso = useRef(false);

  const valido = deRespaldo ? pareceCodigoDeRespaldo(codigo) : esCodigoDeApp(codigo);

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!valido || enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      const { stepUpToken, expiresAt } = await pedirTokenDePaso(credencialDe(codigo, deRespaldo));
      tokenDePaso.guardar(stepUpToken, expiresAt);
      onListo();
    } catch (e) {
      // El código no se deja escrito: con un error ya no sirve (o era incorrecto).
      setCodigo("");
      setSinDosPasos(esSinDosPasos(e));
      setError(mensajeDosPasos(e));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  const alternar = () => {
    setDeRespaldo((actual) => !actual);
    setCodigo("");
    setError(null);
  };

  return (
    <Dialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && !enviando) onCancelar();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Confirmá con tu código</DialogTitle>
          <DialogDescription>
            Esta acción mueve dinero y pide la verificación en dos pasos. El código vale para tus acciones de los próximos 10 minutos.
          </DialogDescription>
        </DialogHeader>
        {sinDosPasos ? (
          <div className="space-y-3 text-[13px]">
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
              {SIN_ACTIVAR}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onCancelar} className={`${BOTON} border border-pc-border`}>
                Cerrar
              </button>
              <Link href={RUTA_SEGURIDAD} onClick={onCancelar} className={`${BOTON} bg-pc-primary text-white`}>
                Ir a Seguridad
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void enviar(e)} className="space-y-3 text-[13px]">
            <Campo id="step-up-codigo" label={deRespaldo ? "Código de respaldo" : "Código de 6 dígitos de la app"}>
              <input
                id="step-up-codigo"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                autoComplete={deRespaldo ? "off" : "one-time-code"}
                inputMode={deRespaldo ? "text" : "numeric"}
                maxLength={deRespaldo ? 13 : 7}
                placeholder={deRespaldo ? "xxxxx-xxxxx" : "123456"}
                spellCheck={false}
                disabled={enviando}
                className={`${ESTILO_CAMPO} font-mono tracking-widest`}
              />
            </Campo>
            <button type="button" onClick={alternar} disabled={enviando} className={`text-[12px] ${ENLACE}`}>
              {deRespaldo ? "Usar el código de la app" : "Usar un código de respaldo"}
            </button>
            <ErrorAccion error={error} />
            <p className="text-[12px] text-pc-text-muted">
              ¿Todavía no la activaste?{" "}
              <Link href={RUTA_SEGURIDAD} onClick={onCancelar} className={ENLACE}>
                Activala en Seguridad
              </Link>
              .
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onCancelar} disabled={enviando} className={`${BOTON} border border-pc-border`}>
                Cancelar
              </button>
              <button type="submit" disabled={enviando || !valido} className={`${BOTON} bg-pc-primary text-white`}>
                {enviando ? "Verificando…" : "Confirmar"}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
