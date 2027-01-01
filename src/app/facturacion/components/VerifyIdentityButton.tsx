"use client";

import { Loader2, Search } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  IDENTITY_LOOKUP_DOCUMENT_TYPES,
  type IdentityLookupDocumentType,
} from "@/features/identity-lookup/enums/identity-lookup.enums";
import { useLookupIdentity } from "@/features/identity-lookup/hooks/use-lookup-identity";
import type { IdentityLookupResult } from "@/features/identity-lookup/models/identity-lookup-result.model";
import { getIdentityLookupErrorMessage } from "@/features/identity-lookup/utils/identity-lookup-error.util";
import {
  isValidDniFormat,
  isValidRucFormat,
} from "@/features/identity-lookup/utils/identity-lookup-format.util";
import { cn } from "@/lib/utils";

interface VerifyIdentityButtonProps {
  /**
   * `null` means the currently selected document type has no lookup
   * provider at all (Carnet de Extranjería, Pasaporte) - see
   * toIdentityLookupDocumentType. This is a permanent, structural gap
   * (RENIEC/SUNAT simply don't expose a registry for those documents),
   * not a "coming soon" feature - so it's rendered as a disabled state
   * with an explanatory tooltip, not borrowed from ProximamenteButton
   * (whose whole premise is "not built yet").
   */
  documentType: IdentityLookupDocumentType | null;
  documentNumber: string | null | undefined;
  onVerified: (result: IdentityLookupResult) => void;
  className?: string;
  /**
   * Busca solo, sin clic, en cuanto el número tiene formato válido (DNI 8
   * dígitos, RUC 11). Una sola vez por número: re-renders, volver a escribir
   * el mismo número o un error no disparan otra búsqueda; para reintentar
   * queda el botón. Apagado por defecto en este componente: cada búsqueda
   * tiene costo, y quien lo usa decide cuándo encenderlo (las pantallas de
   * Powip lo prenden, salvo ajuste "off" o lista por empresa, y solo para
   * números que escribió la persona, no los que llegan precargados).
   */
  autoLookup?: boolean;
  /**
   * Números ya buscados (tipo:número). Si el padre lo pasa, la lista
   * sobrevive cuando este botón se desmonta y vuelve a montarse (cambiar
   * el tipo de documento, buscar otro cliente, reintentar una emisión) y
   * no se paga dos veces por el mismo número. Sin él, vive solo mientras
   * el botón está montado.
   */
  lookedUpKeys?: Set<string>;
}

/** Espera corta tras el último dígito, por si la persona sigue corrigiendo. */
export const AUTO_LOOKUP_DELAY_MS = 400;

/**
 * Presentational + self-contained data component: it owns its own
 * mutation and toast feedback, and only reports upward via `onVerified`.
 * Deliberately has no dependency on react-hook-form or any particular
 * modal, so it can be dropped into any future form that needs the same
 * "look this document up" action, and can be developed/tested in
 * isolation in Storybook.
 */
export function VerifyIdentityButton({
  documentType,
  documentNumber,
  onVerified,
  className,
  autoLookup = false,
  lookedUpKeys,
}: VerifyIdentityButtonProps) {
  const lookupIdentity = useLookupIdentity();
  // Números ya buscados (tipo:número), con clic o solos: la búsqueda
  // automática no repite ninguno.
  const ownKeysRef = useRef(new Set<string>());
  const lookedUpKeysRef = useRef(ownKeysRef.current);
  lookedUpKeysRef.current = lookedUpKeys ?? ownKeysRef.current;
  // Número en pantalla ahora: una respuesta que llega tarde, de un número
  // que ya cambió, no pisa los datos.
  const currentKeyRef = useRef<string | null>(null);
  // La última versión de runLookup, para que el efecto no dependa de
  // onVerified (los padres lo pasan como función nueva en cada render).
  const runLookupRef = useRef<(type: IdentityLookupDocumentType, number: string) => void>(
    () => {},
  );

  const normalizedNumber = (documentNumber ?? "").trim();

  const isFormatValid =
    documentType !== null &&
    (documentType === IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI
      ? isValidDniFormat(normalizedNumber)
      : isValidRucFormat(normalizedNumber));

  const isDisabled = documentType === null || !isFormatValid || lookupIdentity.isPending;

  const disabledReason =
    documentType === null
      ? "Este tipo de documento no tiene verificación automática disponible (solo DNI y RUC)."
      : !isFormatValid
        ? `Ingresa un ${documentType} válido (${documentType === IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI ? "8" : "11"} dígitos) para verificar.`
        : null;

  const lookupKey = documentType && isFormatValid ? `${documentType}:${normalizedNumber}` : null;
  currentKeyRef.current = lookupKey;

  function runLookup(type: IdentityLookupDocumentType, number: string) {
    const key = `${type}:${number}`;
    lookedUpKeysRef.current.add(key);

    lookupIdentity.mutate(
      { documentType: type, documentNumber: number },
      {
        onSuccess: (result) => {
          if (autoLookup && currentKeyRef.current !== key) return;
          onVerified(result);
          toast.success(`Datos encontrados: ${result.fullName}`);
        },
        onError: (error) => {
          if (autoLookup && currentKeyRef.current !== key) return;
          toast.error(getIdentityLookupErrorMessage(error));
        },
      },
    );
  }
  runLookupRef.current = runLookup;

  useEffect(() => {
    if (!autoLookup || !documentType || !lookupKey) return;
    if (lookedUpKeysRef.current.has(lookupKey)) return;
    const timer = setTimeout(() => {
      if (lookedUpKeysRef.current.has(lookupKey)) return;
      runLookupRef.current(documentType, normalizedNumber);
    }, AUTO_LOOKUP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [autoLookup, documentType, lookupKey, normalizedNumber]);

  function handleClick() {
    // Re-checking here (rather than relying on `isDisabled` alone) is what
    // lets TypeScript narrow `documentType` to non-null for the rest of
    // this function, with no cast/assertion needed - narrowing performed
    // in the component body above doesn't carry into this nested closure,
    // but a guard written directly inside it does.
    if (!documentType || !isFormatValid) {
      return;
    }

    runLookup(documentType, normalizedNumber);
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-block">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDisabled}
              onClick={handleClick}
              className={cn(isDisabled && "cursor-not-allowed opacity-60", className)}
            >
              {lookupIdentity.isPending ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Verificando...
                </>
              ) : (
                <>
                  <Search className="mr-2 h-3.5 w-3.5" />
                  Verificar RENIEC / SUNAT
                </>
              )}
            </Button>
          </span>
        </TooltipTrigger>

        <TooltipContent>
          {disabledReason ??
            `Buscar en ${documentType === IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI ? "RENIEC" : "SUNAT"} por ${documentType}.`}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
