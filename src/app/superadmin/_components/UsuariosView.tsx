"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useAdminClients, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, haceTexto, limaMonth, monthLabel, previousMonth } from "@/lib/superadmin/fechas";
import { fullName, isCustomRole, registradosSinPagar, roleLabel } from "@/lib/superadmin/model";
import type { UserSummary } from "@/lib/superadmin/types";
import { getRoles } from "@/services/userService";
import { EditarUsuarioModal, NuevoUsuarioModal } from "./UsuarioModal";
import { Bloque, BotonExcel, Pastilla } from "./ui";

// FEAT-37 — Usuarios (tanda-1-diseno §6.4): rol, empresa, alta y último ingreso; crear y editar.
// Salen «Eliminar», «Desactivar» y «Recuperar contraseña» hasta que funcionen (tandas 2 y 3).

const ROL_PROPIO = "__rol_propio__";
const SIN_EMPRESA = "__sin_empresa__";

const claseControl =
  "h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

interface Fila {
  user: UserSummary;
  empresa: string | null;
  sinPagar: { mes: string; intento: boolean } | null;
}

export function UsuariosView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "/superadmin/usuarios";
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

  const [rol, setRol] = useState(params?.get("rol") ?? "");
  const [empresa, setEmpresa] = useState(params?.get("empresa") ?? "");
  const [sinPagar, setSinPagar] = useState(params?.get("filtro") === "sin-pagar");
  const [mes, setMes] = useState(params?.get("mes") ?? previousMonth(limaMonth(now.toISOString())));
  const [busqueda, setBusqueda] = useState(params?.get("q") ?? "");
  const [editando, setEditando] = useState<UserSummary | null>(null);
  const [creando, setCreando] = useState(false);

  const sincronizarUrl = (cambios: Record<string, string | null>) => {
    const siguiente = new URLSearchParams(params?.toString() ?? "");
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor) siguiente.set(clave, valor);
      else siguiente.delete(clave);
    }
    const query = siguiente.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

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
      cell: (f) =>
        isCustomRole(f.user.roleName) ? null : (
          <button
            type="button"
            onClick={() => setEditando(f.user)}
            aria-label={`Editar ${fullName(f.user)}`}
            className="rounded-md px-2 py-1 text-[12px] font-semibold text-pc-primary outline-none hover:bg-pc-surface-muted focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            Editar
          </button>
        ),
    },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Usuarios",
      filtros: [
        ["Rol", rol === ROL_PROPIO ? "Rol propio" : rol || "Todos"],
        ["Empresa", empresa === SIN_EMPRESA ? "Sin empresa" : (companies.data?.find((c) => c.id === empresa)?.name ?? "Todas")],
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
              onChange={(e) => {
                setRol(e.target.value);
                sincronizarUrl({ rol: e.target.value || null });
              }}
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
              onChange={(e) => {
                setEmpresa(e.target.value);
                sincronizarUrl({ empresa: e.target.value || null });
              }}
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
            <label className="flex items-center gap-1.5 text-[12px]">
              <input
                type="checkbox"
                checked={sinPagar}
                disabled={!clients.data && !sinPagar}
                onChange={(e) => {
                  setSinPagar(e.target.checked);
                  sincronizarUrl({ filtro: e.target.checked ? "sin-pagar" : null, mes: e.target.checked ? mes : null });
                }}
                className="size-4 accent-[var(--pc-primary)]"
              />
              Registrados sin pagar
            </label>
            {sinPagar && (
              <select
                aria-label="Mes de registro"
                value={mes}
                onChange={(e) => {
                  setMes(e.target.value);
                  sincronizarUrl({ mes: e.target.value });
                }}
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
              onChange={(e) => {
                setBusqueda(e.target.value);
                sincronizarUrl({ q: e.target.value || null });
              }}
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
          <AdminTable
            key={`${rol}|${empresa}|${sinPagar}|${mes}|${texto}`}
            caption="Usuarios"
            columns={columnas}
            rows={visibles}
            getRowKey={(f) => f.user.id}
            pageSize={25}
            itemName="usuarios"
            emptyMessage="Ningún usuario con estos filtros"
          />
          {editando && <EditarUsuarioModal user={editando} roles={rolesAsignables} onClose={() => setEditando(null)} />}
          {creando && <NuevoUsuarioModal roles={rolesAsignables} companies={companies.data ?? []} onClose={() => setCreando(false)} />}
        </div>
      )}
    </Bloque>
  );
}
