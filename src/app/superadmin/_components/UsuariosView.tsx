"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { useAdminClients, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, haceTexto, limaMonth, monthLabel, previousMonth } from "@/lib/superadmin/fechas";
import { fullName, isCustomRole, registradosSinPagar, roleLabel } from "@/lib/superadmin/model";
import type { UserSummary } from "@/lib/superadmin/types";
import { type MotivosDeFila, motivosDeFila } from "@/lib/superadmin/usuarios";
import { getRoles } from "@/services/userService";
import { EstadoDialog, LinkContrasenaDialog, PerfilDialog, RolDialog } from "./acciones/UsuarioDialogs";
import { NuevoUsuarioModal } from "./UsuarioModal";
import { Bloque, BotonExcel, Pastilla } from "./ui";

// FEAT-37 — Usuarios (tanda-1-diseno §6.4): rol, empresa, estado, alta y último ingreso; crear y, por fila, editar,
// cambiar el rol, desactivar o reactivar y mandar el link para cambiar la contraseña (T3-4, tanda-3-diseno §5.4).
// Lo que no se puede hacer se ve deshabilitado con su motivo; «Eliminar» sigue fuera.

const ROL_PROPIO = "__rol_propio__";
const SIN_EMPRESA = "__sin_empresa__";

const claseControl =
  "h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

/** Lo que de la lista vive en la URL. Un filtro nuevo es una clave más acá. */
const CLAVES_URL = ["rol", "empresa", "estado", "filtro", "mes", "q"] as const;

/** Valores del filtro «Estado» en la URL (`?estado=inactivo`). */
const ESTADOS = [
  { value: "activo", label: "Activo" },
  { value: "inactivo", label: "Inactivo" },
] as const;

type AccionUsuario = "editar" | "rol" | "estado" | "link";

interface Fila {
  user: UserSummary;
  empresa: string | null;
  sinPagar: { mes: string; intento: boolean } | null;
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
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold text-pc-primary outline-none hover:bg-pc-surface-muted focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          Acciones
          <ChevronDown className="size-3" aria-hidden="true" />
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

  const users = useUsersSummary();
  const companies = useSuperadminCompanies();
  const clients = useAdminClients();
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
  const estado = ESTADOS.some((e) => e.value === valores.estado) ? valores.estado : "";
  const sinPagar = valores.filtro === "sin-pagar";
  const mes = valores.mes || previousMonth(limaMonth(now.toISOString()));
  const busqueda = valores.q;
  const [accion, setAccion] = useState<{ tipo: AccionUsuario; user: UserSummary } | null>(null);
  const [creando, setCreando] = useState(false);

  const filas: Fila[] = useMemo(() => {
    const lista = users.data ?? [];
    const nombreEmpresa = new Map((companies.data ?? []).map((c) => [c.id, c.name]));
    const empresaDelDueño = new Map((companies.data ?? []).map((c) => [c.userId, c.name]));
    const registrados = new Map(
      registradosSinPagar(lista, companies.data ?? null, clients.data ?? null).map((r) => [r.user.id, r]),
    );
    return lista
      .map((u) => {
        const registrado = clients.data ? registrados.get(u.id) : undefined;
        return {
          user: u,
          empresa: (u.companyId ? nombreEmpresa.get(u.companyId) : undefined) ?? empresaDelDueño.get(u.id) ?? null,
          sinPagar: registrado ? { mes: registrado.mes, intento: registrado.intento } : null,
        };
      })
      .sort((a, b) => (b.user.createdAt ?? "").localeCompare(a.user.createdAt ?? ""));
  }, [users.data, companies.data, clients.data]);

  const rolesPresentes = useMemo(
    () => [...new Set(filas.map((f) => f.user.roleName).filter((r): r is string => !!r && !isCustomRole(r)))].sort(),
    [filas],
  );
  const mesesRegistro = useMemo(
    () => [...new Set(filas.filter((f) => f.sinPagar?.mes).map((f) => f.sinPagar!.mes))].sort().reverse(),
    [filas],
  );

  const texto = busqueda.trim().toLowerCase();
  const visibles = filas.filter((f) => {
    if (rol === ROL_PROPIO ? !isCustomRole(f.user.roleName) : rol && f.user.roleName !== rol) return false;
    if (empresa === SIN_EMPRESA ? f.user.companyId || f.empresa : empresa && f.user.companyId !== empresa) return false;
    if (estado === "activo" ? !f.user.status : estado === "inactivo" && f.user.status) return false;
    if (sinPagar && f.sinPagar?.mes !== mes) return false;
    if (texto && ![fullName(f.user), f.user.email, f.empresa].some((v) => v?.toLowerCase().includes(texto))) return false;
    return true;
  });

  const columnas: ColumnaTabla<Fila>[] = [
    {
      id: "nombre",
      header: "Nombre",
      align: "left",
      cell: (f) => (
        <span className="flex items-center gap-1.5">
          {fullName(f.user)}
          {f.sinPagar?.intento && <Pastilla tono="warn">Intentó pagar</Pastilla>}
        </span>
      ),
      sortValue: (f) => fullName(f.user).toLowerCase(),
    },
    { id: "correo", header: "Correo", align: "left", cell: (f) => f.user.email, sortValue: (f) => f.user.email },
    { id: "rol", header: "Rol", align: "left", cell: (f) => roleLabel(f.user.roleName), sortValue: (f) => roleLabel(f.user.roleName) },
    { id: "empresa", header: "Empresa", align: "left", cell: (f) => f.empresa ?? "—", sortValue: (f) => f.empresa },
    { id: "alta", header: "Alta", cell: (f) => diaCorto(f.user.createdAt, true), sortValue: (f) => f.user.createdAt },
    {
      id: "ingreso",
      header: "Últ. ingreso",
      align: "left",
      cell: (f) => haceTexto(f.user.lastSignInAt, now),
      sortValue: (f) => (f.user.lastSignInAt ? new Date(f.user.lastSignInAt).getTime() : 0),
    },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (f) => <Pastilla tono={f.user.status ? "ok" : "neutro"}>{f.user.status ? "Activo" : "Inactivo"}</Pastilla>,
      sortValue: (f) => (f.user.status ? 0 : 1),
    },
    {
      id: "acciones",
      header: "",
      align: "right",
      cell: (f) => <MenuDeFila user={f.user} motivos={motivosDeFila(f.user, auth?.user?.id)} onElegir={(tipo) => setAccion({ tipo, user: f.user })} />,
    },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Usuarios",
      filtros: [
        ["Rol", rol === ROL_PROPIO ? "Rol propio" : rol || "Todos"],
        ["Empresa", empresa === SIN_EMPRESA ? "Sin empresa" : (companies.data?.find((c) => c.id === empresa)?.name ?? "Todas")],
        ["Estado", ESTADOS.find((e) => e.value === estado)?.label ?? "Todos"],
        ["Registrados sin pagar", sinPagar ? monthLabel(mes) : "No"],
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
        { header: "Intentó pagar", key: "intento", width: 12 },
      ],
      filas: visibles.map((f) => ({
        nombre: fullName(f.user),
        correo: f.user.email,
        telefono: f.user.phoneNumber ?? "",
        rol: roleLabel(f.user.roleName),
        empresa: f.empresa ?? "",
        alta: f.user.createdAt ? diaCorto(f.user.createdAt, true) : "",
        ingreso: f.user.lastSignInAt ? diaCorto(f.user.lastSignInAt, true) : "nunca",
        estado: f.user.status ? "Activo" : "Inactivo",
        intento: f.sinPagar ? (f.sinPagar.intento ? "Sí" : "No") : "",
      })),
    });

  return (
    <Bloque query={users} nombre="usuarios">
      {() => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por rol"
              value={rol}
              onChange={(e) => cambiar({ rol: e.target.value })}
              className={claseControl}
            >
              <option value="">Todos los roles</option>
              {rolesPresentes.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value={ROL_PROPIO}>Rol propio</option>
            </select>
            <select
              aria-label="Filtrar por empresa"
              value={empresa}
              onChange={(e) => cambiar({ empresa: e.target.value })}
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
              onChange={(e) => cambiar({ estado: e.target.value })}
              className={claseControl}
            >
              <option value="">Todos los estados</option>
              {ESTADOS.map((e) => (
                <option key={e.value} value={e.value}>
                  {e.label}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-[12px]">
              <input
                type="checkbox"
                checked={sinPagar}
                disabled={!clients.data && !sinPagar}
                // Desmarcar solo quita el filtro: el mes elegido queda en la URL y volver a marcar lo restaura.
                onChange={(e) => cambiar(e.target.checked ? { filtro: "sin-pagar", mes } : { filtro: null })}
                className="size-4 accent-[var(--pc-primary)]"
              />
              Registrados sin pagar
            </label>
            {sinPagar && (
              <select
                aria-label="Mes de registro"
                value={mes}
                onChange={(e) => cambiar({ mes: e.target.value })}
                className={claseControl}
              >
                {[...new Set([mes, ...mesesRegistro])].map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            )}
            <input
              type="search"
              aria-label="Buscar usuario"
              placeholder="Buscar nombre, correo o empresa…"
              value={busqueda}
              onChange={(e) => cambiar({ q: e.target.value })}
              className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
            />
            <div className="ml-auto flex gap-2">
              <BotonExcel onClick={() => void exportar()} disabled={visibles.length === 0} />
              <button
                type="button"
                onClick={() => setCreando(true)}
                className="rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary"
              >
                Nuevo usuario
              </button>
            </div>
          </div>
          {!clients.data && clients.isError && (
            <p className="text-[12px] text-pc-bad">No se pudo leer suscripciones: no se sabe quién pagó.</p>
          )}
          <p className="text-[12px] text-pc-text-muted">{`${visibles.length} de ${filas.length} usuarios`}</p>
          {/* Sin `key` por filtro: la tabla conserva el orden de columna; al cambiar las filas vuelve sola a la primera página. */}
          <AdminTable
            caption="Usuarios"
            columns={columnas}
            rows={visibles}
            getRowKey={(f) => f.user.id}
            pageSize={25}
            itemName="usuarios"
            emptyMessage="Ningún usuario con estos filtros"
          />
          {accion?.tipo === "editar" && <PerfilDialog user={accion.user} onClose={() => setAccion(null)} />}
          {accion?.tipo === "rol" && <RolDialog user={accion.user} onClose={() => setAccion(null)} />}
          {accion?.tipo === "estado" && <EstadoDialog user={accion.user} onClose={() => setAccion(null)} />}
          {accion?.tipo === "link" && <LinkContrasenaDialog user={accion.user} onClose={() => setAccion(null)} />}
          {creando && <NuevoUsuarioModal roles={rolesAsignables} companies={companies.data ?? []} onClose={() => setCreando(false)} />}
        </div>
      )}
    </Bloque>
  );
}
