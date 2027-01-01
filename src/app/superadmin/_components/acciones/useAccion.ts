"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  AVISO_INCIERTO,
  type ContextoError,
  codigoDeError,
  esIncierto,
  esRevisionDeFlow,
  mensajeError,
  type RevisionDeFlow,
  revisionDeFlow,
} from "@/lib/superadmin/acciones";
import { conTokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { usePedirCodigo } from "./StepUpDialog";

/**
 * FEAT-37 tanda 2 — una acción del superadmin dentro de un diálogo. El requestId nace al abrir el diálogo y se
 * conserva entre reintentos: si la primera vez el pedido llegó pero la respuesta no, el backend devuelve el mismo
 * resultado en vez de aplicarlo dos veces. Mientras guarda no acepta otro clic. Después de una falla sin respuesta
 * clara (`incierto`) el diálogo bloquea los campos: con datos distintos y el mismo requestId el backend devolvería
 * lo de antes sin aplicar lo nuevo.
 *
 * `falla` es para una respuesta 200 que trae un paso sin hacer (la empresa del alta con el almacén en `failed`): si
 * devuelve un texto, no es un éxito. Se muestra como error, el diálogo sigue abierto para reintentar, y las listas se
 * refrescan porque algo sí se guardó.
 *
 * `contexto` es el de `mensajeError` (ver `ContextoError`): `"plan"` en cambiar plan, deshacer el cambio y los add-ons de Flow;
 * `"baja"` en programar la baja, deshacerla y cortar ahora (E3); `"usuario"` en las acciones sobre una cuenta de Usuarios
 * (T3-4). Sin contexto, el de «Registrar pago» y «Extender».
 *
 * FEAT-37 E3 — `FLOW_REVIEW_NEEDED`: Flow pudo haber aplicado el cambio. Cuenta como `incierto` (campos bloqueados, el
 * requestId no cambia: nunca se reintenta con uno nuevo solo), pero no lleva el aviso de «reintentá sin cambiar nada»:
 * con el mismo requestId el backend repite el 409 sin volver a llamar a Flow. En su lugar `revisionFlow` trae los ids de
 * Flow para mostrarlos; el diálogo tiene que dejar de ofrecer «Confirmar» y pedir que se mire Flow y se abra uno nuevo.
 *
 * `errorOriginal` (T3-4): el error tal cual lo tiró `fn`, para que un formulario pueda marcar el campo al que apunta
 * (`campoDeError`: `INVALID_FIELD` con `details.field` y `DOCUMENT_IN_USE`). null si no falló o ya se reintentó.
 *
 * `PENDING_INVOICE` (409): Flow marcó la suscripción ANTES de contestar que tiene un cobro pendiente, y la marca no se
 * limpia. No es una falla dudosa (no se bloquean los campos), pero con el mismo requestId el backend daría
 * `FLOW_REVIEW_NEEDED`: `sinReintento` avisa al diálogo que no ofrezca «Confirmar» otra vez (el texto ya dice que se cierre
 * y se abra de nuevo).
 *
 * FEAT-37 T5-8 — 2FA de las acciones con dinero: si ms-subscription responde 403 `STEP_UP_REQUIRED`, se abre el diálogo
 * del código (`StepUpDialog`, vía `usePedirCodigo`), se guarda el token de paso y `fn` se corre UNA vez más con el MISMO
 * requestId (el servicio suma el header `X-Step-Up`). Mientras tanto sigue en «Guardando…». Si se cancela, o fuera del
 * panel (sin `StepUpProvider`), queda el texto de `mensajeError` para ese 403; no es una falla dudosa. Un 403 nunca
 * dispara la renovación de sesión de `axiosAuth` (solo el 401).
 */
/**
 * Códigos tras los que el diálogo no ofrece «Confirmar» otra vez: con el mismo requestId el backend no vuelve a llamar a
 * Flow y el texto ya pide cerrar y revisar. Los de «no cobrar» dejan la marca (Flow no confirmó) o Flow ya no tiene el
 * cupón.
 */
const CODIGOS_SIN_REINTENTO = new Set(["PENDING_INVOICE", "FLOW_SKIP_UNCONFIRMED", "FLOW_UNDO_UNCONFIRMED", "SKIP_NOT_IN_FLOW"]);

export function useAccion<T>(
  fn: (requestId: string) => Promise<T>,
  exito: string | ((resultado: T) => string),
  falla?: (resultado: T) => string | null,
  contexto?: ContextoError,
) {
  const queryClient = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incierto, setIncierto] = useState(false);
  const [revisionFlow, setRevisionFlow] = useState<RevisionDeFlow | null>(null);
  const [sinReintento, setSinReintento] = useState(false);
  const [errorOriginal, setErrorOriginal] = useState<unknown>(null);
  const pedirCodigo = usePedirCodigo();
  const enCurso = useRef(false);

  const ejecutar = async (): Promise<T | undefined> => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    setErrorOriginal(null);
    setRevisionFlow(null);
    setSinReintento(false);
    try {
      const resultado = await conTokenDePaso(() => fn(requestId), pedirCodigo);
      const incompleto = falla?.(resultado) ?? null;
      if (incompleto) {
        setIncierto(false);
        setError(incompleto);
        void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
        return undefined;
      }
      toast.success(typeof exito === "function" ? exito(resultado) : exito);
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      return resultado;
    } catch (e) {
      const dudoso = esIncierto(e);
      const mensaje = mensajeError(e, contexto);
      setIncierto(dudoso);
      setErrorOriginal(e);
      setRevisionFlow(revisionDeFlow(e));
      setSinReintento(CODIGOS_SIN_REINTENTO.has(codigoDeError(e) ?? ""));
      // Con FLOW_REVIEW_NEEDED el texto ya dice qué hacer: no se suma el de «reintentá sin cambiar nada».
      setError(dudoso && !esRevisionDeFlow(e) ? `${mensaje.endsWith(".") ? mensaje : `${mensaje}.`} ${AVISO_INCIERTO}` : mensaje);
      // Si se guardó, la ficha y el historial lo muestran.
      if (dudoso) void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      return undefined;
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  };

  return { requestId, ejecutar, guardando, error, errorOriginal, incierto, revisionFlow, sinReintento };
}
