"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { horaLima } from "@/lib/superadmin/fechas";
import {
  type AltaDosPasos,
  agruparSecreto,
  CANTIDAD_CODIGOS_RESPALDO,
  credencialDe,
  esCodigoDeApp,
  type EstadoDosPasos,
  mensajeDosPasos,
  normalizarCodigoDeApp,
  pareceCodigoDeRespaldo,
  POCOS_CODIGOS,
  textoCodigos,
} from "@/lib/superadmin/seguridad";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import {
  activarDosPasos,
  desactivarDosPasos,
  getEstadoDosPasos,
  iniciarDosPasos,
  regenerarCodigos,
} from "@/services/superadminSeguridad";
import { Campo, ErrorAccion, ESTILO_CAMPO, Nota } from "./acciones/ui";
import { Bloque, Pastilla } from "./ui";

// FEAT-37 T5-8 — Seguridad del superadmin: la verificación en dos pasos (TOTP) que piden las acciones con dinero cuando
// ms-subscription está en `MONEY_2FA_MODE=enforce`. Activar (QR generado acá desde el `otpauth://`, el secreto en texto y
// el primer código), los 10 códigos de respaldo (copiar, descargar y «Los guardé» antes de cerrar), regenerarlos y
// desactivar. El secreto y los códigos viven solo en el estado de esta pantalla: no pasan por React Query, no se
// guardan en el navegador y no se loguean.

export const CLAVE_ESTADO_DOS_PASOS = ["superadmin", "2fa"] as const;

const BOTON = "rounded-lg px-3 py-1.5 text-[13px] font-semibold disabled:opacity-50";
const PRIMARIO = `${BOTON} bg-pc-primary text-white`;
const SECUNDARIO = `${BOTON} border border-pc-border`;
const ENLACE = "text-[12px] font-semibold text-pc-primary underline-offset-2 hover:underline disabled:opacity-50";
const TARJETA = "min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5";
const NOMBRE_ARCHIVO = "powip-codigos-de-respaldo.txt";

type Fase =
  | { tipo: "estado" }
  | { tipo: "alta"; alta: AltaDosPasos }
  | { tipo: "pedir"; accion: "regenerar" | "desactivar" };

/** Los códigos recién dados, con por qué: se muestran una sola vez. */
interface CodigosNuevos {
  codigos: string[];
  titulo: string;
}

function Tarjeta({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className={TARJETA}>
      <header className="mb-3">
        <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
        {descripcion && <p className="mt-0.5 text-xs text-pc-text-muted">{descripcion}</p>}
      </header>
      <div className="space-y-3 text-[13px]">{children}</div>
    </section>
  );
}

/** Un código de la app o uno de respaldo, con el enlace para cambiar entre los dos. */
function CampoCodigo({
  id,
  valor,
  onChange,
  deRespaldo,
  onAlternar,
  conRespaldo,
  deshabilitado,
}: {
  id: string;
  valor: string;
  onChange: (valor: string) => void;
  deRespaldo: boolean;
  onAlternar?: () => void;
  conRespaldo: boolean;
  deshabilitado: boolean;
}) {
  return (
    <div className="space-y-1">
      <Campo id={id} label={deRespaldo ? "Código de respaldo" : "Código de 6 dígitos de la app"}>
        <input
          id={id}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={deRespaldo ? "off" : "one-time-code"}
          inputMode={deRespaldo ? "text" : "numeric"}
          maxLength={deRespaldo ? 13 : 7}
          placeholder={deRespaldo ? "xxxxx-xxxxx" : "123456"}
          spellCheck={false}
          disabled={deshabilitado}
          className={`${ESTILO_CAMPO} max-w-[14rem] font-mono tracking-widest`}
        />
      </Campo>
      {conRespaldo && onAlternar && (
        <button type="button" onClick={onAlternar} disabled={deshabilitado} className={ENLACE}>
          {deRespaldo ? "Usar el código de la app" : "Usar un código de respaldo"}
        </button>
      )}
    </div>
  );
}

function Estado({
  estado,
  ocupado,
  error,
  onActivar,
  onRegenerar,
  onDesactivar,
}: {
  estado: EstadoDosPasos;
  ocupado: boolean;
  error: string | null;
  onActivar: () => void;
  onRegenerar: () => void;
  onDesactivar: () => void;
}) {
  const bloqueadaHasta = estado.lockedUntil ? new Date(estado.lockedUntil) : null;
  return (
    <Tarjeta
      titulo="Verificación en dos pasos"
      descripcion="Un código de 6 dígitos de una app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…) para confirmar las acciones con dinero del panel."
    >
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Estado:</span>
        {estado.enabled ? <Pastilla tono="ok">Activa</Pastilla> : <Pastilla tono="warn">Desactivada</Pastilla>}
      </p>
      {estado.enabled && (
        <p className={estado.backupCodesLeft <= POCOS_CODIGOS ? "text-pc-warn" : "text-pc-text-muted"}>
          {`Te ${estado.backupCodesLeft === 1 ? "queda 1 código" : `quedan ${estado.backupCodesLeft} códigos`} de respaldo de ${CANTIDAD_CODIGOS_RESPALDO}.`}
          {estado.backupCodesLeft <= POCOS_CODIGOS && " Conviene regenerarlos."}
        </p>
      )}
      {bloqueadaHasta && !Number.isNaN(bloqueadaHasta.getTime()) && (
        <Nota tono="warn">{`Bloqueada por códigos incorrectos hasta las ${horaLima(bloqueadaHasta)}.`}</Nota>
      )}
      {!estado.enabled && estado.pending && (
        <Nota tono="warn">Quedó una activación a medias. Tocá «Activar» para empezar de nuevo: el QR anterior deja de servir.</Nota>
      )}
      <ErrorAccion error={error} />
      <div className="flex flex-wrap gap-2">
        {estado.enabled ? (
          <>
            <button type="button" onClick={onRegenerar} disabled={ocupado} className={SECUNDARIO}>
              Regenerar códigos
            </button>
            <button type="button" onClick={onDesactivar} disabled={ocupado} className={`${BOTON} border border-red-300 text-red-700`}>
              Desactivar
            </button>
          </>
        ) : (
          <button type="button" onClick={onActivar} disabled={ocupado} className={PRIMARIO}>
            {ocupado ? "Generando…" : "Activar"}
          </button>
        )}
      </div>
    </Tarjeta>
  );
}

/** El QR del `otpauth://`, generado en el navegador (nunca se manda a otro servicio). */
function Qr({ uri }: { uri: string }) {
  const [imagen, setImagen] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vigente = true;
    setImagen(null);
    setFallo(false);
    QRCode.toDataURL(uri, { width: 192, margin: 1, errorCorrectionLevel: "M" })
      .then((url) => vigente && setImagen(url))
      // Sin log: el error podría traer el enlace con el secreto.
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, [uri]);
  if (fallo) return <Nota tono="warn">No se pudo dibujar el QR: cargá el secreto a mano en la app.</Nota>;
  if (!imagen) return <div className="size-48 animate-pulse rounded-lg bg-pc-border-soft" aria-label="Generando el QR" />;
  // Data URL generado en el navegador: next/image no aporta nada acá.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imagen} alt="Código QR para la app de autenticación" width={192} height={192} className="rounded-lg border border-pc-border" />;
}

function Activacion({
  alta,
  onActivada,
  onCancelar,
}: {
  alta: AltaDosPasos;
  onActivada: (codigos: string[]) => void;
  onCancelar: () => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const confirmar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!esCodigoDeApp(codigo) || enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      const { backupCodes } = await activarDosPasos(normalizarCodigoDeApp(codigo));
      onActivada(backupCodes ?? []);
    } catch (e) {
      setCodigo("");
      setError(mensajeDosPasos(e));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Tarjeta titulo="Activar la verificación en dos pasos" descripcion="Se muestra una sola vez: si cerrás esta pantalla, hay que empezar de nuevo.">
      <ol className="list-inside list-decimal space-y-1 text-pc-text-muted">
        <li>Abrí la app de autenticación del teléfono y agregá una cuenta nueva.</li>
        <li>Escaneá el QR o, si no podés, cargá el secreto a mano (tipo «basado en tiempo»).</li>
        <li>Escribí el código de 6 dígitos que muestra la app.</li>
      </ol>
      <div className="flex flex-wrap items-start gap-4">
        <Qr uri={alta.otpauthUri} />
        <div className="min-w-0 space-y-2">
          <p className="font-medium">Secreto para cargar a mano</p>
          <p className="break-all rounded-lg border border-pc-border-soft bg-pc-bg px-3 py-2 font-mono text-[13px] tracking-wider" aria-label="Secreto">
            {agruparSecreto(alta.secret)}
          </p>
          <a href={alta.otpauthUri} className={ENLACE}>
            Abrir en la app de autenticación (desde el teléfono)
          </a>
        </div>
      </div>
      <form onSubmit={(e) => void confirmar(e)} className="space-y-3">
        <CampoCodigo id="activar-codigo" valor={codigo} onChange={setCodigo} deRespaldo={false} conRespaldo={false} deshabilitado={enviando} />
        <ErrorAccion error={error} />
        <div className="flex gap-2">
          <button type="button" onClick={onCancelar} disabled={enviando} className={SECUNDARIO}>
            Cancelar
          </button>
          <button type="submit" disabled={enviando || !esCodigoDeApp(codigo)} className={PRIMARIO}>
            {enviando ? "Verificando…" : "Confirmar y activar"}
          </button>
        </div>
      </form>
    </Tarjeta>
  );
}

/** Regenerar los códigos o desactivar: las dos piden un código de la app o uno de respaldo. */
function ConCodigo({
  accion,
  onHecho,
  onCancelar,
}: {
  accion: "regenerar" | "desactivar";
  onHecho: (resultado: { codigos?: string[] }) => void;
  onCancelar: () => void;
}) {
  const [deRespaldo, setDeRespaldo] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);
  const valido = deRespaldo ? pareceCodigoDeRespaldo(codigo) : esCodigoDeApp(codigo);
  const desactivar = accion === "desactivar";

  const confirmar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!valido || enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      const credencial = credencialDe(codigo, deRespaldo);
      if (desactivar) {
        await desactivarDosPasos(credencial);
        onHecho({});
      } else {
        const { backupCodes } = await regenerarCodigos(credencial);
        onHecho({ codigos: backupCodes ?? [] });
      }
    } catch (e) {
      setCodigo("");
      setError(mensajeDosPasos(e));
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Tarjeta
      titulo={desactivar ? "Desactivar la verificación en dos pasos" : "Regenerar los códigos de respaldo"}
      descripcion={
        desactivar
          ? "Cuando el panel la exija, sin ella no vas a poder hacer acciones con dinero. Tus códigos de respaldo dejan de servir."
          : "Se generan 10 códigos nuevos y los anteriores dejan de servir."
      }
    >
      <form onSubmit={(e) => void confirmar(e)} className="space-y-3">
        <CampoCodigo
          id="seguridad-codigo"
          valor={codigo}
          onChange={setCodigo}
          deRespaldo={deRespaldo}
          conRespaldo
          onAlternar={() => {
            setDeRespaldo((actual) => !actual);
            setCodigo("");
            setError(null);
          }}
          deshabilitado={enviando}
        />
        <ErrorAccion error={error} />
        <div className="flex gap-2">
          <button type="button" onClick={onCancelar} disabled={enviando} className={SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={enviando || !valido}
            className={desactivar ? `${BOTON} bg-red-600 text-white` : PRIMARIO}
          >
            {enviando ? "Verificando…" : desactivar ? "Desactivar" : "Regenerar"}
          </button>
        </div>
      </form>
    </Tarjeta>
  );
}

/** Los códigos de respaldo recién dados. No se cierra hasta tildar «Los guardé». */
function CodigosDeRespaldo({ nuevos, onCerrar }: { nuevos: CodigosNuevos; onCerrar: () => void }) {
  const [guardados, setGuardados] = useState(false);
  const texto = textoCodigos(nuevos.codigos);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(nuevos.codigos.join("\n"));
      toast.success("Códigos copiados");
    } catch {
      toast.error("No se pudieron copiar: descargalos o anotalos a mano");
    }
  };

  const descargar = () => {
    const url = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = NOMBRE_ARCHIVO;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && guardados) onCerrar();
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{nuevos.titulo}</DialogTitle>
          <DialogDescription>
            Guardalos en un lugar seguro: no se vuelven a mostrar. Cada uno sirve una sola vez si no tenés el teléfono.
          </DialogDescription>
        </DialogHeader>
        <ul aria-label="Códigos de respaldo" className="grid grid-cols-2 gap-1.5 rounded-lg border border-pc-border-soft bg-pc-bg p-3 font-mono text-[13px]">
          {nuevos.codigos.map((codigo) => (
            <li key={codigo} className="tabular-nums">
              {codigo}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copiar()} className={SECUNDARIO}>
            Copiar
          </button>
          <button type="button" onClick={descargar} className={SECUNDARIO}>
            Descargar .txt
          </button>
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={guardados} onChange={(e) => setGuardados(e.target.checked)} />
          Los guardé en un lugar seguro
        </label>
        <div className="flex justify-end">
          <button type="button" onClick={onCerrar} disabled={!guardados} className={PRIMARIO}>
            Listo
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SeguridadView() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: CLAVE_ESTADO_DOS_PASOS,
    queryFn: getEstadoDosPasos,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [fase, setFase] = useState<Fase>({ tipo: "estado" });
  const [codigos, setCodigos] = useState<CodigosNuevos | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refrescar = () => void queryClient.invalidateQueries({ queryKey: CLAVE_ESTADO_DOS_PASOS });

  const activar = async () => {
    if (iniciando) return;
    setIniciando(true);
    setError(null);
    try {
      setFase({ tipo: "alta", alta: await iniciarDosPasos() });
    } catch (e) {
      setError(mensajeDosPasos(e));
      // TWO_FACTOR_ALREADY_ENABLED: otra pestaña ya la activó.
      refrescar();
    } finally {
      setIniciando(false);
    }
  };

  return (
    <div className="space-y-5">
      <h2 className="text-base font-bold text-pc-text">Seguridad</h2>
      <Bloque query={query} nombre="el estado de la verificación en dos pasos" variante="tabla" detalle={mensajeDosPasos}>
        {(estado) => (
          <>
            {fase.tipo === "estado" && (
              <Estado
                estado={estado}
                ocupado={iniciando}
                error={error}
                onActivar={() => void activar()}
                onRegenerar={() => {
                  setError(null);
                  setFase({ tipo: "pedir", accion: "regenerar" });
                }}
                onDesactivar={() => {
                  setError(null);
                  setFase({ tipo: "pedir", accion: "desactivar" });
                }}
              />
            )}
            {fase.tipo === "alta" && (
              <Activacion
                alta={fase.alta}
                onCancelar={() => {
                  setFase({ tipo: "estado" });
                  refrescar();
                }}
                onActivada={(nuevos) => {
                  setFase({ tipo: "estado" });
                  setCodigos({ codigos: nuevos, titulo: "Verificación activada: tus códigos de respaldo" });
                  toast.success("Verificación en dos pasos activada");
                  refrescar();
                }}
              />
            )}
            {fase.tipo === "pedir" && (
              <ConCodigo
                accion={fase.accion}
                onCancelar={() => setFase({ tipo: "estado" })}
                onHecho={({ codigos: nuevos }) => {
                  setFase({ tipo: "estado" });
                  if (fase.accion === "desactivar") {
                    // El token de paso que hubiera ya no corresponde a una 2FA activa.
                    tokenDePaso.limpiar();
                    toast.success("Verificación en dos pasos desactivada");
                  } else {
                    setCodigos({ codigos: nuevos ?? [], titulo: "Tus códigos de respaldo nuevos" });
                  }
                  refrescar();
                }}
              />
            )}
          </>
        )}
      </Bloque>
      {codigos && <CodigosDeRespaldo nuevos={codigos} onCerrar={() => setCodigos(null)} />}
    </div>
  );
}
