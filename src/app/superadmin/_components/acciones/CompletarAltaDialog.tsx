"use client";

import { textoEmpresaIncompleta } from "@/lib/superadmin/alta";
import type { AltaEmpresaBody } from "@/lib/superadmin/types";
import { crearEmpresaAlta } from "@/services/superadminAlta";
import { Botones, DialogoAccion, ErrorAccion, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 E2 — «Completar alta» de la ficha: un alta que murió después de crear la empresa (el dueño sin vincular o
// el almacén sin asociar) se completa repitiendo el paso de empresa para ese dueño. ms-company recupera la empresa por
// su dueño, ignora el cuerpo y repite lo que faltó (las dos cosas son idempotentes); no crea otra empresa. Se repite
// con los datos que la empresa tiene hoy, porque el cuerpo se valida igual. El paso no lleva requestId.

export function CompletarAltaDialog({
  body,
  faltan,
  onClose,
}: {
  /** null = a la empresa le falta algún dato que el backend exige (ver `faltan`). */
  body: AltaEmpresaBody | null;
  faltan: string[];
  onClose: () => void;
}) {
  const { ejecutar, guardando, error } = useAccion(
    () => crearEmpresaAlta(body as AltaEmpresaBody),
    "Alta completa",
    textoEmpresaIncompleta,
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo="Completar alta"
      descripcion="Vuelve a asociar el dueño y el almacén principal. No crea otra empresa."
      guardando={guardando}
      onClose={onClose}
    >
      {body && <Nota>{`Empresa: ${body.name}`}</Nota>}
      {!body && (
        <Nota tono="warn">{`Falta ${faltan.join(" y ")} de la empresa: el backend lo pide para repetir el alta. Cargalo en la empresa y volvé a probar.`}</Nota>
      )}
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!body}
        confirmar={error ? "Reintentar" : "Confirmar"}
      />
    </DialogoAccion>
  );
}
