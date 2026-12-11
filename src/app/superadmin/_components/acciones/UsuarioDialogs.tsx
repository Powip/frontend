"use client";

import { useEffect, useState } from "react";
import { campoDeError, esRutaInexistente, mensajeError } from "@/lib/superadmin/acciones";
import { changedUserFields, fullName, roleLabel } from "@/lib/superadmin/model";
import type { PerfilBody, UserSummary } from "@/lib/superadmin/types";
import { cambiaAdministrador, esAdministrador, ROLES_GLOBALES } from "@/lib/superadmin/usuarios";
import { cambiarEstado, cambiarRol, editarPerfil, getPerfilUsuario, mandarLinkContrasena } from "@/services/superadminUsuarios";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 T3-4 — acciones del superadmin sobre una cuenta de Usuarios: desactivar o reactivar, cambiar el rol, mandar el
// link para cambiar la contraseña y editar el perfil. Todas usan `useAccion` con el contexto `"usuario"`: el requestId
// nace al abrir el diálogo y se conserva en los reintentos, así que un envío que llegó pero no contestó no se aplica dos
// veces. Las cuatro quedan en el historial de ms-auth con su motivo (el link no lleva motivo).

// ---------------------------------------------------------------------------------------------------------------------
// Desactivar o reactivar
// ---------------------------------------------------------------------------------------------------------------------

/** Pide el motivo (queda en el historial). Desactivar corta sus sesiones; reactivar no las devuelve. */
export function EstadoDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  // Lo que se hace se decide al abrir: una cuenta activa se desactiva y una inactiva se reactiva.
  const activar = !user.status;
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => cambiarEstado(user.id, { requestId, active: activar, reason: motivo.trim() }),
    activar ? "Usuario reactivado" : "Usuario desactivado",
    undefined,
    "usuario",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo={activar ? "Reactivar usuario" : "Desactivar usuario"}
      descripcion={`${fullName(user)} · ${user.email}`}
      guardando={guardando}
      onClose={onClose}
    >
      {activar ? (
        <Nota>Vuelve a poder entrar con su contraseña. Las sesiones que tenía antes no se recuperan.</Nota>
      ) : (
        <Nota tono="warn">Se cierran sus sesiones: no puede entrar hasta que se reactive.</Nota>
      )}
      <CamposAccion bloqueado={incierto}>
        <Motivo id="estado-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar={activar ? "Reactivar" : "Desactivar"}
        peligro={!activar}
      />
    </DialogoAccion>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Cambiar el rol
// ---------------------------------------------------------------------------------------------------------------------

/** Los dos avisos de «cambia quién administra la empresa»: el cálculo es el de `ownerChanged` de ms-auth. */
function avisoDeAdministrador(user: UserSummary): string {
  return esAdministrador(user.roleName)
    ? "Es quien administra su empresa: al cambiarle el rol, cambia quién administra la empresa y puede quedar sin ningún administrador."
    : "Va a administrar su empresa: cambia quién administra la empresa.";
}

/** Un rol global, con el motivo. Avisa antes de confirmar si cambia quién administra la empresa de la cuenta. */
export function RolDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const [rol, setRol] = useState("");
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => cambiarRol(user.id, { requestId, roleName: rol, reason: motivo.trim() }),
    (r) => `Rol cambiado a ${r.role}${r.ownerChanged ? ". Cambió quién administra la empresa." : ""}`,
    undefined,
    "usuario",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  const mismoRol = rol !== "" && rol === (user.roleName ?? "").trim().toUpperCase();
  const avisa = rol !== "" && !mismoRol && cambiaAdministrador(user, rol);
  return (
    <DialogoAccion
      titulo="Cambiar rol"
      descripcion={`${fullName(user)} · Rol actual: ${roleLabel(user.roleName)}`}
      guardando={guardando}
      onClose={onClose}
    >
      <CamposAccion bloqueado={incierto}>
        <Campo id="rol-nuevo" label="Rol nuevo">
          <select id="rol-nuevo" value={rol} onChange={(e) => setRol(e.target.value)} className={ESTILO_CAMPO}>
            <option value="">Elegí un rol</option>
            {ROLES_GLOBALES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </Campo>
        <Motivo id="rol-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      {mismoRol && <Nota>Ya tiene ese rol.</Nota>}
      {avisa && <Nota tono="warn">{avisoDeAdministrador(user)}</Nota>}
      <Nota>Se le cierra la sesión para que el rol nuevo rija: tiene que volver a entrar.</Nota>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!rol || mismoRol || !motivo.trim()}
        confirmar="Cambiar rol"
      />
    </DialogoAccion>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Link para cambiar la contraseña
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Le manda a la cuenta el correo para cambiar su contraseña. El panel nunca ve el link: solo el correo enmascarado que
 * devuelve ms-auth (`j•••@dominio.com`). Ni antes ni después se muestra el correo entero. Mandar dos seguidos a la misma
 * cuenta da `TOO_SOON` («Esperá N s»); si el correo no salió se reintenta con el mismo requestId porque no quedó nada anotado.
 */
export function LinkContrasenaDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const [enviadoA, setEnviadoA] = useState<string | null>(null);
  const { ejecutar, guardando, error } = useAccion(
    (requestId) => mandarLinkContrasena(user.id, { requestId }),
    (r) => `Link enviado a ${destino(r.sentTo)}`,
    undefined,
    "usuario",
  );
  const confirmar = async () => {
    const resultado = await ejecutar();
    if (resultado) setEnviadoA(destino(resultado.sentTo));
  };
  // Nunca se lee otro campo de la respuesta: lo único que el panel muestra es `sentTo`.
  const nombre = [user.name, user.surname].filter((p) => p?.trim()).join(" ") || "esta cuenta";
  return (
    <DialogoAccion
      titulo="Mandar link para cambiar la contraseña"
      descripcion={nombre}
      guardando={guardando}
      onClose={onClose}
    >
      {enviadoA ? (
        <>
          <Nota>{`Link enviado a ${enviadoA}`}</Nota>
          <Botones onClose={onClose} guardando={false} />
        </>
      ) : (
        <>
          <Nota>Le llega un correo con un link para crear una contraseña nueva. Sirve una sola vez y vence a los 15 minutos.</Nota>
          <ErrorAccion error={error} />
          <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Mandar link" />
        </>
      )}
    </DialogoAccion>
  );
}

/** El correo enmascarado de la respuesta; si faltara (no pasa), no se inventa uno. */
const destino = (sentTo: unknown): string => (typeof sentTo === "string" && sentTo.trim() ? sentTo : "el correo de la cuenta");

// ---------------------------------------------------------------------------------------------------------------------
// Editar el perfil
// ---------------------------------------------------------------------------------------------------------------------

type ClavePerfil = "name" | "surname" | "phoneNumber" | "identityDocument" | "address" | "district";

/**
 * Los datos que ms-auth edita por `PUT /users/{id}/profile`. El departamento y la provincia ya no están: esa ruta no los
 * recibe, y ofrecerlos prometería algo que no se guarda. «Editar» tampoco cambia el rol: eso es «Cambiar rol».
 */
const CAMPOS: { clave: ClavePerfil; label: string }[] = [
  { clave: "name", label: "Nombre" },
  { clave: "surname", label: "Apellido" },
  { clave: "phoneNumber", label: "Teléfono" },
  { clave: "identityDocument", label: "Documento" },
  { clave: "address", label: "Dirección" },
  { clave: "district", label: "Distrito" },
];

const FALLO_LECTURA = "No se pudo leer el usuario completo: no se puede editar sin arriesgar sus datos.";

/**
 * Por qué no se pudo leer. Los 409 (`SELF`, `SUPERADMIN`, `PROTECTED`) y el 404 son respuestas de ms-auth con motivo
 * propio: se dicen como en el resto de las acciones de la cuenta. Cualquier otra falla (sin red, 5xx) no dice nada útil.
 */
function textoDeFalloLectura(error: unknown): string {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  // La ruta que todavía no existe (404 sin código, o el 500 de Spring «No static resource») dice «todavía no está disponible».
  return status === 409 || status === 404 || esRutaInexistente(error) ? mensajeError(error, "usuario") : FALLO_LECTURA;
}

/**
 * Lee antes el usuario con la ruta del superadmin (sirve con cualquier rol, también el propio de una empresa) y manda solo
 * lo que cambió (un campo mandado en blanco da 400 `INVALID_FIELD`: el dato es obligatorio). El error de un campo,
 * `INVALID_FIELD` o `DOCUMENT_IN_USE`, sale junto a ese campo y no arriba, y se va cuando la persona edita ese campo.
 */
export function PerfilDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const [original, setOriginal] = useState<Record<string, string | null> | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [falloLectura, setFalloLectura] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  // El error de un campo que la persona ya editó (se guarda el error): su marca se va hasta el próximo intento.
  const [errorEditado, setErrorEditado] = useState<unknown>(null);

  useEffect(() => {
    let vigente = true;
    // La lectura del superadmin sirve con cualquier rol de la cuenta (la de `/auth/user/{id}` le da 404 con un `CUSTOM_…`).
    getPerfilUsuario(user.id).then(
      (perfil) => {
        if (!vigente) return;
        const leido: Record<ClavePerfil, string | null> = {
          name: perfil.name ?? null,
          surname: perfil.surname ?? null,
          phoneNumber: perfil.phoneNumber ?? null,
          identityDocument: perfil.identityDocument ?? null,
          address: perfil.address ?? null,
          district: perfil.district ?? null,
        };
        setOriginal(leido);
        setForm(Object.fromEntries(Object.entries(leido).map(([k, v]) => [k, v ?? ""])));
      },
      (e: unknown) => {
        if (vigente) setFalloLectura(textoDeFalloLectura(e));
      },
    );
    return () => {
      vigente = false;
    };
  }, [user.id]);

  const cambios = original && form ? changedUserFields(original, form) : {};
  const hayCambios = Object.keys(cambios).length > 0;
  const { ejecutar, guardando, error, errorOriginal, incierto } = useAccion(
    (requestId) => editarPerfil(user.id, { requestId, reason: motivo.trim(), ...cambios } as PerfilBody),
    "Usuario actualizado",
    undefined,
    "usuario",
  );
  const confirmar = async () => {
    // Un intento nuevo empieza sin campos «ya editados»: si vuelve a fallar en el mismo campo, se vuelve a marcar.
    setErrorEditado(null);
    if (await ejecutar()) onClose();
  };
  const campoConError = errorOriginal ? campoDeError(errorOriginal) : null;
  const errorEnUnCampo = !!campoConError && CAMPOS.some((c) => c.clave === campoConError);
  const errorEditadoYa = errorOriginal !== null && errorEditado === errorOriginal;

  return (
    <DialogoAccion
      titulo="Editar usuario"
      descripcion={`${fullName(user)} · ${user.email}`}
      guardando={guardando}
      onClose={onClose}
      ancho="sm:max-w-lg"
    >
      {falloLectura ? (
        <p role="alert" className="text-pc-bad">
          {falloLectura}
        </p>
      ) : !form ? (
        <p className="text-pc-text-muted">Cargando usuario…</p>
      ) : (
        <CamposAccion bloqueado={incierto}>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS.map(({ clave, label }) => {
              const conError = errorEnUnCampo && campoConError === clave && !errorEditadoYa;
              return (
                <Campo key={clave} id={`perfil-${clave}`} label={label}>
                  <input
                    id={`perfil-${clave}`}
                    value={form[clave]}
                    onChange={(e) => {
                      setForm((f) => (f ? { ...f, [clave]: e.target.value } : f));
                      if (campoConError === clave) setErrorEditado(errorOriginal);
                    }}
                    aria-invalid={conError || undefined}
                    aria-describedby={conError ? `perfil-${clave}-error` : undefined}
                    className={ESTILO_CAMPO}
                  />
                  {conError && (
                    <p id={`perfil-${clave}-error`} className="text-[12px] text-pc-bad">
                      {error}
                    </p>
                  )}
                </Campo>
              );
            })}
          </div>
          <Motivo id="perfil-motivo" value={motivo} onChange={setMotivo} />
        </CamposAccion>
      )}
      <ErrorAccion error={errorEnUnCampo ? null : error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!form || !hayCambios || !motivo.trim()}
        confirmar="Guardar"
      />
    </DialogoAccion>
  );
}
