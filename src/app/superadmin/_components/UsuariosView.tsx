"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, EllipsisVertical, Plus, ShieldCheck, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminTable, type ColumnaTabla, claseBotonPrimario } from "@/app/administracion/_components/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Pagination } from "@/components/ui/pagination";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useConEspera } from "@/hooks/useConEspera";
import { ESPERA_FILTRO_URL_MS, useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { usePlatformAdmins, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { useUsuariosPagina } from "@/hooks/useSuperadminListas";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, haceTexto } from "@/lib/superadmin/fechas";
import { fullName, isCustomRole, roleLabel } from "@/lib/superadmin/model";
import type { ParamsUsuarios, UserSummary } from "@/lib/superadmin/types";
import { kpisUsuarios, type MotivosDeFila, motivosDeFila, ROLES_GLOBALES } from "@/lib/superadmin/usuarios";
import { cn } from "@/lib/utils";
import { getTodosLosUsuarios } from "@/services/superadminListas";
import { getRoles } from "@/services/userService";
import { Nota } from "./acciones/ui";
import { EstadoDialog, LinkContrasenaDialog, PerfilDialog, RolDialog } from "./acciones/UsuarioDialogs";
import { type AccionUsuario, CajonUsuario, PastillaEstadoUsuario, PastillaRol } from "./CajonUsuario";
import { NuevoUsuarioModal } from "./UsuarioModal";
import { AvatarInicial, Bloque, BotonExcel, FranjaFuente, MasFiltros, SuperKpi, Tarjeta } from "./ui";

// FEAT-37 — Usuarios (tanda-1-diseno §6.4): rol, empresa, estado, alta y último ingreso; crear y, por fila, editar,
// cambiar el rol, desactivar o reactivar y mandar el link para cambiar la contraseña (T3-4, tanda-3-diseno §5.4).
// Lo que no se puede hacer se ve deshabilitado con su motivo; «Eliminar» sigue fuera.
// T5-7: la lista la pagina y la filtra ms-auth (`admin/users`, de a 25, lo más nuevo primero); «Registrados sin pagar»
// se fue a Altas.
// T6-2b: como el mockup: KPIs, «Directorio de Usuarios» con el buscador y el rol a la vista, empresa y estado en «Más
// filtros», la fila abre el cajón (Perfil, Permisos y Actividad) y el kebab es de tres puntos. «Nuevo usuario» se queda
// con el modal de hoy, que no ofrece SUPERADMIN.

const ROL_PROPIO = "__rol_propio__";
const SIN_EMPRESA = "__sin_empresa__";

const claseControl =
  "h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

/** Lo que de la lista vive en la URL. Un filtro nuevo es una clave más acá. `filtro` solo se lee para avisar a un enlace
 * viejo de «Registrados sin pagar» que eso ahora está en Altas. `buscar` es la búsqueda con la que llega un enlace de otra
 * pantalla (el buscador global de la barra superior: `?buscar=<correo>`): abre la caja con ese texto y se va de la URL en
 * cuanto se escribe algo propio, que pasa a `q`. */
const CLAVES_URL = ["rol", "empresa", "estado", "filtro", "q", "buscar", "pagina"] as const;

const POR_PAGINA = 25;
/** La lista de Altas donde viven ahora los registrados sin pagar. */
const ALTAS_SIN_PAGAR = "/superadmin/altas#altas-registrados-sin-pagar";

/** Valores del filtro «Estado» en la URL (`?estado=inactivo`). */
const ESTADOS = [
  { value: "activo", label: "Activo" },
  { value: "inactivo", label: "Inactivo" },
] as const;

interface Fila {
  user: UserSummary;
  empresa: string | null;
}

function ItemDeMenu({ texto, motivo, onElegir }: { texto: string; motivo: string | null; onElegir: () => void }) {
  // Deshabilitado sin `disabled` de Radix: así sigue pudiendo recibir el foco y el puntero, y el tooltip dice por qué.
  const item = (
    <DropdownMenuItem
      aria-disabled={motivo ? true : undefined}
      className={motivo ? "cursor-not-allowed opacity-50" : undefined}
      onSelect={(e) => {
        if (motivo) e.preventDefault();
      }}
      onClick={() => {
        if (!motivo) onElegir();
      }}
    >
      {texto}
    </DropdownMenuItem>
  );
  if (!motivo) return item;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      <TooltipContent side="left" className="max-w-xs text-xs">
        {motivo}
      </TooltipContent>
    </Tooltip>
  );
}

function MenuDeFila({ user, motivos, onElegir }: { user: UserSummary; motivos: MotivosDeFila; onElegir: (accion: AccionUsuario) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Acciones de ${fullName(user)}`}
          className="grid size-7 place-items-center rounded-lg border border-transparent text-pc-text-muted outline-none hover:bg-[var(--sa-gray-soft,var(--pc-border-soft))] focus-visible:ring-2 focus-visible:ring-pc-primary data-[state=open]:bg-[var(--sa-gray-soft,var(--pc-border-soft))]"
        >
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1 text-[13px]">
        <ItemDeMenu texto="Editar" motivo={motivos.editar} onElegir={() => onElegir("editar")} />
        <ItemDeMenu texto="Cambiar rol" motivo={motivos.rol} onElegir={() => onElegir("rol")} />
        <ItemDeMenu texto={user.status ? "Desactivar" : "Reactivar"} motivo={motivos.estado} onElegir={() => onElegir("estado")} />
        <ItemDeMenu texto="Mandar link para cambiar la contraseña" motivo={motivos.link} onElegir={() => onElegir("link")} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UsuariosView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const { auth } = useAuth();

  const companies = useSuperadminCompanies();
  const roles = useQuery({
    queryKey: ["superadmin", "roles"],
    queryFn: () => getRoles(auth?.accessToken as string),
    enabled: !!auth?.accessToken,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const rolesAsignables = useMemo(
    () => (roles.data ?? []).map((r) => r.name).filter((n) => !isCustomRole(n) && n !== "SUPERADMIN"),
    [roles.data],
  );

  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/usuarios" });
  const rol = valores.rol;
  const empresa = valores.empresa;
  // Un valor desconocido en la URL (un enlace viejo o escrito a mano) se ve como «Todos los estados».
  const estado = ESTADOS.some((e) => e.value === valores.estado) ? (valores.estado as "activo" | "inactivo") : "";
  const enlaceViejoSinPagar = valores.filtro === "sin-pagar";
  // La búsqueda de un enlace (`?buscar=`) manda mientras esté en la URL; al teclear pasa a `q` y `buscar` se quita.
  const busqueda = valores.buscar || valores.q;
  // La caja cambia con cada tecla; al servidor va cuando se deja de escribir.
  const busquedaPedida = useConEspera(busqueda.trim(), ESPERA_FILTRO_URL_MS);
  const pagina = Math.max(1, Number.parseInt(valores.pagina, 10) || 1);
  const [accion, setAccion] = useState<{ tipo: AccionUsuario; user: UserSummary } | null>(null);
  /** La cuenta del cajón, tal como estaba al abrirlo: si sigue en la página se lee de ahí (para que lo que cambió se vea). */
  const [abierto, setAbierto] = useState<UserSummary | null>(null);
  const [creando, setCreando] = useState(false);
  const [exportando, setExportando] = useState(false);

  const filtros: Omit<ParamsUsuarios, "page" | "pageSize" | "q"> = {
    rol: rol === ROL_PROPIO ? "propio" : rol || null,
    estado: estado || null,
    companyId: empresa === SIN_EMPRESA ? "none" : empresa || null,
  };
  const usuarios = useUsuariosPagina({ ...filtros, page: pagina, pageSize: POR_PAGINA, q: busquedaPedida });
  const total = usuarios.data?.meta.total;

  /** Cambiar un filtro vuelve a la primera página. */
  const filtrar = (cambios: Partial<Record<(typeof CLAVES_URL)[number], string | null>>) => cambiar({ ...cambios, pagina: null });

  // Una página que quedó más allá del final (otro filtro, menos usuarios) vuelve a la última que existe.
  const vieja = usuarios.isPlaceholderData;
  useEffect(() => {
    if (total === undefined || vieja) return;
    const ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
    if (pagina > ultima) cambiar({ pagina: ultima > 1 ? String(ultima) : null });
  }, [total, vieja, pagina, cambiar]);

  const nombreEmpresa = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c.name])), [companies.data]);
  const empresaDelDueño = useMemo(() => new Map((companies.data ?? []).map((c) => [c.userId, c.name])), [companies.data]);
  const aFila = (u: UserSummary): Fila => ({
    user: u,
    empresa: (u.companyId ? nombreEmpresa.get(u.companyId) : undefined) ?? empresaDelDueño.get(u.id) ?? null,
  });
  const filas = (usuarios.data?.data ?? []).map(aFila);

  // Los KPIs salen de `users/summary` (todas las cuentas, no la página) y de los superadmins. Una fuente que carga o falló
  // se ve «—» (también si falló un refresco y todavía guarda lo de antes) y la que falló lo dice arriba, con Reintentar:
  // nunca un 0 ni un número viejo que parezca real.
  const resumen = useUsersSummary();
  const superadmins = usePlatformAdmins(true);
  const kpis = resumen.data && !resumen.isError ? kpisUsuarios(resumen.data, now) : null;
  const totalSuperadmins = superadmins.isError ? undefined : superadmins.data?.length;

  // La cuenta del cajón se lee de lo más al día: la página; si el filtro la sacó de ahí (la reactivaste con «Inactivos» puesto,
  // le cambiaste el rol con ese rol filtrado), `users/summary`, que `useAccion` refresca junto con la página. Si ninguna la
  // tiene queda la que se abrió, y el cajón avisa que no es la de ahora (también mientras el resumen se está refrescando).
  const dePagina = abierto ? filas.find((f) => f.user.id === abierto.id)?.user : undefined;
  const deResumen = abierto && !dePagina ? resumen.data?.find((u) => u.id === abierto.id) : undefined;
  const delCajon = abierto ? (dePagina ?? deResumen ?? abierto) : null;
  const cajonDesactualizado = !!abierto && !dePagina && (!deResumen || resumen.isFetching || resumen.isError);

  // Los roles globales del sistema (no los propios de cada empresa), y el de la URL aunque no esté entre ellos.
  const opcionesRol = useMemo(() => {
    const delSistema = (roles.data ?? []).map((r) => r.name).filter((n) => !isCustomRole(n));
    const base = delSistema.length > 0 ? delSistema : [...ROLES_GLOBALES];
    return [...new Set([...base, ...(rol && rol !== ROL_PROPIO ? [rol] : [])])].sort();
  }, [roles.data, rol]);

  // Las del mockup: Usuario (avatar, nombre y correo), Empresa, Rol, Registro, Último acceso y Estado, y el kebab. Lo de hoy
  // (nombre, correo, rol, empresa, alta, último ingreso y estado) ya está en ellas: no queda nada que sumar después.
  const columnas: ColumnaTabla<Fila>[] = [
    {
      id: "usuario",
      header: "Usuario",
      align: "left",
      cell: (f) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarInicial nombre={fullName(f.user)} id={f.user.id} />
          {/* El acceso por teclado a la fila: el clic de este botón sube a la fila y abre el cajón. */}
          <button
            type="button"
            className="min-w-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            <span className="block max-w-[16rem] truncate font-semibold text-pc-text">{fullName(f.user)}</span>
            {fullName(f.user) !== f.user.email && (
              <span className="block max-w-[16rem] truncate text-[11px] font-normal text-pc-text-muted">{f.user.email}</span>
            )}
          </button>
        </div>
      ),
    },
    { id: "empresa", header: "Empresa", align: "left", cell: (f) => f.empresa ?? "—" },
    { id: "rol", header: "Rol", align: "left", cell: (f) => <PastillaRol rol={f.user.roleName} /> },
    { id: "registro", header: "Registro", align: "left", cell: (f) => diaCorto(f.user.createdAt, true) },
    { id: "ingreso", header: "Último acceso", align: "left", cell: (f) => haceTexto(f.user.lastSignInAt, now) },
    { id: "estado", header: "Estado", align: "left", cell: (f) => <PastillaEstadoUsuario activo={f.user.status} /> },
    {
      id: "acciones",
      header: <span className="sr-only">Acciones</span>,
      align: "right",
      // Todo lo que hay en esta celda es del menú: un clic acá (el kebab, sus opciones, algo que se sume) no abre la fila.
      cell: (f) => (
        <div onClick={(e) => e.stopPropagation()}>
          <MenuDeFila user={f.user} motivos={motivosDeFila(f.user, auth?.user?.id)} onElegir={(tipo) => setAccion({ tipo, user: f.user })} />
        </div>
      ),
    },
  ];

  // El Excel trae del servidor TODO lo filtrado (de a 100), con la búsqueda que dice la caja.
  const exportar = async () => {
    setExportando(true);
    try {
      const todos = (await getTodosLosUsuarios({ ...filtros, q: busqueda.trim() })).map(aFila);
      await descargarTabla({
        titulo: "Superadmin - Usuarios",
        filtros: [
          ["Rol", rol === ROL_PROPIO ? "Rol propio" : rol || "Todos"],
          ["Empresa", empresa === SIN_EMPRESA ? "Sin empresa" : (companies.data?.find((c) => c.id === empresa)?.name ?? "Todas")],
          ["Estado", ESTADOS.find((e) => e.value === estado)?.label ?? "Todos"],
          ["Búsqueda", busqueda || "—"],
        ],
        hoja: "Usuarios",
        columnas: [
          { header: "Nombre", key: "nombre", width: 28 },
          { header: "Correo", key: "correo", width: 30 },
          { header: "Teléfono", key: "telefono", width: 16 },
          { header: "Rol", key: "rol", width: 16 },
          { header: "Empresa", key: "empresa", width: 28 },
          { header: "Alta", key: "alta", width: 12 },
          { header: "Último ingreso", key: "ingreso", width: 14 },
          { header: "Estado", key: "estado", width: 10 },
        ],
        filas: todos.map((f) => ({
          nombre: fullName(f.user),
          correo: f.user.email,
          telefono: f.user.phoneNumber ?? "",
          rol: roleLabel(f.user.roleName),
          empresa: f.empresa ?? "",
          alta: f.user.createdAt ? diaCorto(f.user.createdAt, true) : "",
          ingreso: f.user.lastSignInAt ? diaCorto(f.user.lastSignInAt, true) : "nunca",
          estado: f.user.status ? "Activo" : "Inactivo",
        })),
      });
    } catch {
      toast.error("No se pudo armar el Excel de usuarios");
    } finally {
      setExportando(false);
    }
  };

  // Los filtros que están puestos dentro de «Más filtros» (con el estado ya normalizado): arranca abierto si hay alguno y
  // dice cuántos. El rol va junto a la búsqueda, siempre a la vista, y no cuenta acá.
  const filtrosPuestos = [empresa, estado].filter(Boolean).length;
  const cuenta = (n: number | undefined) => (n === undefined ? "—" : n);

  return (
    <div className="space-y-4">
      {(resumen.isError || superadmins.isError) && (
        <div className="space-y-2">
          {resumen.isError && (
            <FranjaFuente
              nombre="el resumen de usuarios"
              error={resumen.error}
              onReintentar={() => void resumen.refetch()}
              reintentando={!!resumen.isFetching}
            />
          )}
          {superadmins.isError && (
            <FranjaFuente
              nombre="la lista de Super Admins"
              error={superadmins.error}
              onReintentar={() => void superadmins.refetch()}
              reintentando={!!superadmins.isFetching}
            />
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <SuperKpi label="Usuarios totales" value={cuenta(kpis?.total)} sub="en la plataforma" icono={Users} tono="teal" />
        <SuperKpi label="Super Admins" value={cuenta(totalSuperadmins)} sub="control total" icono={ShieldCheck} tono="red" />
        <SuperKpi label="Admins vinculados" value={cuenta(kpis?.adminsVinculados)} sub="a empresas" icono={Building2} tono="green" />
        <SuperKpi label="Nuevos (7d)" value={cuenta(kpis?.nuevos7d)} sub="crecimiento" icono={UserPlus} tono="blue" />
      </div>

      <Tarjeta
        titulo="Directorio de Usuarios"
        herramientas={
          <div className="flex flex-wrap items-center gap-2">
            <BotonExcel
              onClick={() => void exportar()}
              disabled={exportando || !total}
              title={exportando ? "Armando el Excel con todos los usuarios filtrados…" : undefined}
            />
            <button type="button" onClick={() => setCreando(true)} className={claseBotonPrimario}>
              <Plus aria-hidden="true" className="size-3.5" />
              Nuevo usuario
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Buscar usuario"
              placeholder="Buscar nombre o correo…"
              value={busqueda}
              maxLength={100}
              onChange={(e) => filtrar({ q: e.target.value, buscar: null })}
              className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
            />
            {/* Como en el mockup, el rol va junto a la búsqueda; empresa y estado, en «Más filtros». */}
            <select aria-label="Filtrar por rol" value={rol} onChange={(e) => filtrar({ rol: e.target.value })} className={claseControl}>
              <option value="">Todos los roles</option>
              {opcionesRol.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value={ROL_PROPIO}>Rol propio</option>
            </select>
            <Link
              href={ALTAS_SIN_PAGAR}
              className="text-[12px] font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
            >
              Registrados sin pagar → Altas
            </Link>
          </div>
          <MasFiltros activos={filtrosPuestos}>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por empresa"
                value={empresa}
                onChange={(e) => filtrar({ empresa: e.target.value })}
                className={claseControl}
              >
                <option value="">Todas las empresas</option>
                <option value={SIN_EMPRESA}>Sin empresa</option>
                {[...(companies.data ?? [])]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Filtrar por estado"
                value={estado}
                onChange={(e) => filtrar({ estado: e.target.value })}
                className={claseControl}
              >
                <option value="">Todos los estados</option>
                {ESTADOS.map((e) => (
                  <option key={e.value} value={e.value}>
                    {e.label}
                  </option>
                ))}
              </select>
            </div>
          </MasFiltros>
          {enlaceViejoSinPagar && (
            <Nota tono="warn">
              «Registrados sin pagar» ahora está en Altas.{" "}
              <Link href={ALTAS_SIN_PAGAR} className="font-semibold underline">
                Ir a Altas
              </Link>
            </Nota>
          )}
          <Bloque query={usuarios} nombre="usuarios">
            {() => (
              <div className="space-y-3">
                <p className="text-[12px] text-pc-text-muted">{`${total ?? 0} ${total === 1 ? "usuario" : "usuarios"}`}</p>
                {/* Mientras llega la página nueva se ve la anterior, atenuada. */}
                <div aria-busy={vieja || undefined} className={cn("transition-opacity", vieja && "opacity-60")}>
                  <AdminTable
                    caption="Usuarios"
                    columns={columnas}
                    rows={filas}
                    getRowKey={(f) => f.user.id}
                    ordenable={false}
                    itemName="usuarios"
                    onRowClick={(f) => setAbierto(f.user)}
                    emptyMessage="Ningún usuario con estos filtros"
                  />
                </div>
                {!!total && (
                  <Pagination
                    currentPage={Math.min(pagina, Math.max(1, Math.ceil(total / POR_PAGINA)))}
                    totalPages={Math.max(1, Math.ceil(total / POR_PAGINA))}
                    totalItems={total}
                    itemsPerPage={POR_PAGINA}
                    onPageChange={(p) => cambiar({ pagina: p > 1 ? String(p) : null })}
                    itemName="usuarios"
                  />
                )}
              </div>
            )}
          </Bloque>
        </div>
      </Tarjeta>

      {delCajon && (
        <CajonUsuario
          user={delCajon}
          empresa={aFila(delCajon).empresa}
          motivos={motivosDeFila(delCajon, auth?.user?.id)}
          now={now}
          desactualizado={cajonDesactualizado}
          onAccion={(tipo) => setAccion({ tipo, user: delCajon })}
          onClose={() => setAbierto(null)}
        />
      )}
      {/* Los diálogos de las acciones (los del menú de la fila y los del cajón) se abren con el estado de acá, fuera del menú y
          del cajón: abiertos desde adentro, Radix dejaría `pointer-events: none` en el body al cerrarse lo que los abrió. */}
      {accion?.tipo === "editar" && <PerfilDialog user={accion.user} onClose={() => setAccion(null)} />}
      {accion?.tipo === "rol" && <RolDialog user={accion.user} onClose={() => setAccion(null)} />}
      {accion?.tipo === "estado" && <EstadoDialog user={accion.user} onClose={() => setAccion(null)} />}
      {accion?.tipo === "link" && <LinkContrasenaDialog user={accion.user} onClose={() => setAccion(null)} />}
      {creando && <NuevoUsuarioModal roles={rolesAsignables} companies={companies.data ?? []} onClose={() => setCreando(false)} />}
    </div>
  );
}
