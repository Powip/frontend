"use client";

import { invitar } from "@/services/superadminAlta";
import { Botones, DialogoAccion, ErrorAccion, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 E2 — «Reenviar link» de la ficha: manda de nuevo al dueño el link de 72 horas para crear su contraseña.
// El diálogo nace con su requestId (`useAccion`), así que cada vez que se abre es una acción distinta y ms-auth manda
// el correo; si el correo no salió (502) se reintenta con el mismo, porque ms-auth no registró nada. Mandar dos
// seguidos a la misma cuenta da un 429: «Esperá un minuto».

export function ReenviarLinkDialog({ userId, correo, onClose }: { userId: string; correo: string | null; onClose: () => void }) {
  const { ejecutar, guardando, error } = useAccion(
    (requestId) => invitar(userId, { requestId }),
    (resultado) => `Link enviado a ${resultado.sentTo ?? correo ?? "su correo"}`,
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo="Reenviar link"
      descripcion="Le manda al dueño un link de 72 horas para que cree su contraseña."
      guardando={guardando}
      onClose={onClose}
    >
      {correo && <Nota>{`Se manda a ${correo}.`}</Nota>}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Reenviar" />
    </DialogoAccion>
  );
}
