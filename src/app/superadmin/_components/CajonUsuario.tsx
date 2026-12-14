"use client";

import { type ComponentProps, useId } from "react";
import { claseBotonSecundario } from "@/app/administracion/_components/ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdminActions, useUsersSummary } from "@/hooks/useSuperadminData";
import { diaCorto, haceTexto } from "@/lib/superadmin/fechas";
import { cuentaDeLaAccion, textoAccion } from "@/lib/superadmin/historial";
import { fullName, isCustomRole, roleLabel } from "@/lib/superadmin/model";
import type { UserSummary } from "@/lib/superadmin/types";
import { type MotivosDeFila, permisosDelRol, permisosQuePide } from "@/lib/superadmin/usuarios";
import { cn } from "@/lib/utils";
import { Nota } from "./acciones/ui";
import { Dato, Seccion } from "./fichaUi";
import { AvatarInicial, Pastilla } from "./ui";

// FEAT-37 T6-2b — el cajón de un usuario (`drawerUsr` del mockup): Perfil con los datos y las acciones de hoy, Permisos
// leídos de la configuración real del rol y Actividad con el historial de la cuenta. Los diálogos de las acciones NO se
// abren acá: este cajón solo avisa cuál se eligió (`onAccion`) y los abre quien lo muestra, con su estado y fuera del
// cajón, igual que el menú de la fila (un diálogo abierto desde adentro dejaría `pointer-events: none` en el body).

export type AccionUsuario = "editar" | "rol" | "estado" | "link";

type TonoPastilla = NonNullable<ComponentProps<typeof Pastilla>["tono"]>;

const tonoDelRol = (rol: string | null): TonoPastilla => {
  const r = (rol ?? "").trim().toUpperCase();
  if (r === "SUPERADMIN" || r === "SYSTEM") return "teal";
  if (r === "ADMINISTRADOR") return "ok";
  if (r === "VENTAS") return "info";
  return "neutro";
};

/** La insignia del rol (`.badge` de la columna Rol): el texto lo dice, el color solo acompaña. */
export function PastillaRol({ rol }: { rol: string | null }) {
  return <Pastilla tono={tonoDelRol(rol)}>{roleLabel(rol)}</Pastilla>;
}

/** «Activo» o «Inactivo» con texto, no solo color. */
export function PastillaEstadoUsuario({ activo }: { activo: boolean }) {
  return <Pastilla tono={activo ? "ok" : "neutro"}>{activo ? "Activo" : "Inactivo"}</Pastilla>;
}

/**
 * Una acción del Perfil. Deshabilitada sigue pudiendo recibir el foco (`aria-disabled`, no `disabled`) y dice por qué con
 * texto a la vista, que el botón lee como su descripción: el mismo motivo del menú de la fila.
 */
function BotonDeAccion({ texto, motivo, onElegir }: { texto: string; motivo: string | null; onElegir: () => void }) {
  const idMotivo = useId();
  return (
    <div className="space-y-1">
      <button
        type="button"
        aria-disabled={motivo ? true : undefined}
        aria-describedby={motivo ? idMotivo : undefined}
        onClick={() => {
          if (!motivo) onElegir();
        }}
        className={cn(
          claseBotonSecundario,
          "w-full justify-start",
          motivo && "cursor-not-allowed opacity-50 hover:border-pc-border hover:text-pc-text",
        )}
      >
        {texto}
      </button>
      {motivo && (
        <p id={idMotivo} className="text-[11px] text-pc-text-muted">
          {motivo}
        </p>
      )}
    </div>
  );
}

function ListaDeRutas({
  titulo,
  explicacion,
  rutas,
  detalle,
}: {
  titulo: string;
  explicacion: string;
  rutas: string[];
  /** Lo que se dice en chico junto a cada pantalla (el permiso que pide). */
  detalle?: (ruta: string) => string;
}) {
  if (rutas.length === 0) return null;
  return (
    <Seccion titulo={titulo} extra={explicacion}>
      <ul className="flex flex-wrap gap-1.5">
        {rutas.map((ruta) => (
          <li key={ruta} className="rounded-md bg-pc-surface-muted px-2 py-0.5 font-mono text-[11.5px] text-pc-text">
            {ruta}
            {detalle && <small className="ml-1.5 font-sans text-[10.5px] text-pc-text-muted">{detalle(ruta)}</small>}
          </li>
        ))}
      </ul>
    </Seccion>
  );
}

/** «Permisos del rol VENTAS»; un rol propio de la empresa no tiene un nombre que decir, y una cuenta sin rol tampoco. */
const tituloDePermisos = (rol: string | null): string =>
  isCustomRole(rol) ? "Permisos del rol propio" : rol ? `Permisos del rol ${roleLabel(rol)}` : "Permisos de una cuenta sin rol";

/** A qué pantallas entra el rol de la cuenta, tal como lo dice la configuración de rutas de la app. */
function PermisosDelUsuario({ rol }: { rol: string | null }) {
  const permisos = permisosDelRol(rol);
  return (
    <div className="space-y-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">{tituloDePermisos(rol)}</p>
      {permisos.nota && <Nota>{permisos.nota}</Nota>}
      <ListaDeRutas titulo="Entra" explicacion="por su rol; algunas pantallas piden más adentro" rutas={permisos.entra} />
      <ListaDeRutas
        titulo="Con permiso"
        explicacion="si su rol o la empresa le dio el permiso"
        rutas={permisos.conPermiso}
        detalle={(ruta) => permisosQuePide(ruta).join(" o ")}
      />
      <ListaDeRutas titulo="No entra" explicacion="el rol no las abre" rutas={permisos.noEntra} />
      <p className="text-[11.5px] text-pc-text-muted">
        Las pantallas de superadmin no dependen del rol: las abre la marca de superadmin de la cuenta.
      </p>
    </div>
  );
}

/** Las acciones sobre esta cuenta, con el texto del historial de la ficha. Se pide al abrir la pestaña, no antes. */
function ActividadDelUsuario({ user }: { user: UserSummary }) {
  const acciones = useAdminActions({ userId: user.id });
  const users = useUsersSummary();
  const nombreDe = (id: string | null): string | null => {
    const u = id ? users.data?.find((x) => x.id === id) : undefined;
    return u ? fullName(u) : null;
  };
  if (acciones.isError) return <p className="text-[13px] text-pc-text-muted">No se pudo leer el historial</p>;
  if (!acciones.data) return <p className="text-[13px] text-pc-text-muted">Cargando…</p>;
  return (
    <div className="space-y-2">
      {acciones.aviso && <Nota tono="warn">{acciones.aviso}</Nota>}
      {acciones.data.length === 0 ? (
        <p className="text-[13px] text-pc-text-muted">Sin acciones desde el panel.</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">
          {[...acciones.data]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((a) => (
              <li key={a.id}>
                <span className="tabular-nums text-pc-text-muted">{diaCorto(a.createdAt, true)}</span>
                {` · ${textoAccion(a, cuentaDeLaAccion(a, user.id, nombreDe))} · ${nombreDe(a.actorUserId) ?? "—"}`}
                {a.reason && <span className="block text-[12px] text-pc-text-muted">{a.reason}</span>}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

const claseTab =
  "h-auto flex-none rounded-none border-0 border-b-2 border-transparent px-3 py-2 text-[12.5px] font-semibold text-pc-text-muted shadow-none data-[state=active]:border-pc-primary data-[state=active]:bg-transparent data-[state=active]:text-pc-primary data-[state=active]:shadow-none";

export const AVISO_DESACTUALIZADO = "No está en esta lista; puede haber cambiado.";

/**
 * El cajón de una cuenta. `motivos` son las razones de deshabilitado de la fila (`motivosDeFila`); elegir una acción llama
 * a `onAccion` y el cajón sigue abierto debajo del diálogo, que lo abre quien lo muestra. `desactualizado` es que la cuenta
 * que se muestra no se pudo leer de ninguna lista al día (se quedó la que se abrió, o `users/summary` se está refrescando):
 * el cajón lo dice en vez de dar su rol y su estado por los de ahora.
 */
export function CajonUsuario({
  user,
  empresa = null,
  motivos,
  now,
  desactualizado = false,
  onAccion,
  onClose,
}: {
  user: UserSummary;
  /** El nombre de su empresa, si se conoce. */
  empresa?: string | null;
  motivos: MotivosDeFila;
  now?: Date;
  desactualizado?: boolean;
  onAccion: (accion: AccionUsuario) => void;
  onClose: () => void;
}) {
  const nombre = fullName(user);
  return (
    <Sheet open onOpenChange={(abierto) => !abierto && onClose()}>
      <SheetContent className="w-full overflow-y-auto bg-pc-card text-pc-text sm:max-w-md">
        <div className="space-y-4 p-4">
          <SheetHeader className="flex-row items-center gap-3 space-y-0 pr-8 text-left sm:text-left">
            <AvatarInicial nombre={nombre} id={user.id} />
            <div className="min-w-0">
              <SheetTitle className="truncate text-[15px] font-extrabold text-pc-text">{nombre}</SheetTitle>
              <SheetDescription className="truncate text-[11.5px] text-pc-text-muted">{user.email}</SheetDescription>
            </div>
          </SheetHeader>
          {desactualizado && <Nota tono="warn">{AVISO_DESACTUALIZADO}</Nota>}
          <Tabs defaultValue="perfil" className="gap-4">
            <TabsList aria-label="Secciones del usuario" className="h-auto w-full justify-start gap-1 rounded-none border-b border-pc-border bg-transparent p-0">
              <TabsTrigger value="perfil" className={claseTab}>
                Perfil
              </TabsTrigger>
              <TabsTrigger value="permisos" className={claseTab}>
                Permisos
              </TabsTrigger>
              <TabsTrigger value="actividad" className={claseTab}>
                Actividad
              </TabsTrigger>
            </TabsList>
            <TabsContent value="perfil" className="space-y-4">
              <dl className="space-y-2.5">
                <Dato label="Empresa">{empresa ?? "—"}</Dato>
                <Dato label="Rol">
                  <PastillaRol rol={user.roleName} />
                </Dato>
                <Dato label="Registro">{diaCorto(user.createdAt, true)}</Dato>
                <Dato label="Último acceso">{haceTexto(user.lastSignInAt, now)}</Dato>
                <Dato label="Estado">
                  <PastillaEstadoUsuario activo={user.status} />
                </Dato>
              </dl>
              <Seccion titulo="Acciones">
                <div className="grid gap-2">
                  <BotonDeAccion texto="Editar" motivo={motivos.editar} onElegir={() => onAccion("editar")} />
                  <BotonDeAccion texto="Cambiar rol" motivo={motivos.rol} onElegir={() => onAccion("rol")} />
                  <BotonDeAccion texto={user.status ? "Desactivar" : "Reactivar"} motivo={motivos.estado} onElegir={() => onAccion("estado")} />
                  <BotonDeAccion texto="Mandar link para cambiar la contraseña" motivo={motivos.link} onElegir={() => onAccion("link")} />
                </div>
              </Seccion>
            </TabsContent>
            <TabsContent value="permisos">
              <PermisosDelUsuario rol={user.roleName} />
            </TabsContent>
            <TabsContent value="actividad">
              <ActividadDelUsuario user={user} />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
