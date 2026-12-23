"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import axios from "axios";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Download, Plus, Search, Edit, UserCheck, UserX, Loader2, ShieldCheck, User as UserIcon, Mail, KeyRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import UserModal from "@/components/modals/UserModal";
import { User } from "@/interfaces/IUser";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { getUsersByCompany, updateUserStatus } from "@/services/userService";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AgenteCostoAviso from "@/features/agente/AgenteCostoAviso";
import RolesPanel from "@/features/users/RolesPanel";
import { useCompanyRoles } from "@/features/users/useCompanyRoles";
import UserChangesPanel from "@/features/users/UserChangesPanel";
import { buildUsersCsv, downloadCsv, formatLastAccess } from "@/features/users/usersCsv";
import { useUsersMockupAccess } from "@/features/users/useUsersMockupAccess";
import {
  getUsersPage,
  type Invitation,
  listInvitations,
  PAGE_SIZES,
  type PageSize,
  type StatusFilter,
  type UsersPageCounts,
} from "@/features/users/usersMockupService";
import InviteUserDialog from "@/features/users/InviteUserDialog";
import InvitationsPanel from "@/features/users/InvitationsPanel";
import ResetPasswordDialog from "@/features/users/ResetPasswordDialog";

const ITEMS_PER_PAGE = 10;

export default function UsuariosPage() {
  const { auth, hasPermission } = useAuth();
  const canSeeHistory = hasPermission?.("MANAGE_USERS") === true;
  const roleState = useCompanyRoles();
  const [tab, setTab] = useState("users");
  const [searchQuery, setSearchQuery] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [statusUpdatingIds, setStatusUpdatingIds] = useState<Set<string>>(() => new Set());
  const pendingStatusIds = useRef(new Set<string>());
  // Funciones nuevas del mockup: solo para las cuentas en prueba (USERS_MOCKUP_ACCESS_EMAILS en ms-auth).
  const mockupAccess = useUsersMockupAccess();
  const mockup = mockupAccess.enabled;
  const [pageSize, setPageSize] = useState<PageSize>(50);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [serverTotals, setServerTotals] = useState<{ total: number; totalPages: number; counts: UsersPageCounts } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const usersRequest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchUsers = useCallback(async (showLoading = true) => {
    if (!auth?.company?.id || !auth?.accessToken) {
      setLoading(false);
      return;
    }
    if (mockupAccess.loading) return;
    const sequence = ++usersRequest.current;

    if (showLoading) setLoading(true);
    try {
      if (mockup) {
        const result = await getUsersPage({
          page: currentPage,
          pageSize,
          q: debouncedQuery,
          status: statusFilter,
          roleId: roleFilter || undefined,
        });
        if (sequence !== usersRequest.current) return;
        setUsers(result.items);
        setServerTotals({ total: result.total, totalPages: result.totalPages, counts: result.counts });
      } else {
        const usersData = await getUsersByCompany(auth.company.id, auth.accessToken);
        if (sequence !== usersRequest.current) return;
        setUsers(usersData);
      }
    } catch (error) {
      console.error("Error al cargar usuarios:", error);
      toast.error("Error al cargar usuarios");
    } finally {
      if (showLoading && sequence === usersRequest.current) setLoading(false);
    }
  }, [auth?.company?.id, auth?.accessToken, mockupAccess.loading, mockup, currentPage, pageSize, debouncedQuery, statusFilter, roleFilter]);

  const fetchInvitations = useCallback(async () => {
    if (!mockup) return setInvitations([]);
    try {
      setInvitations(await listInvitations());
    } catch {
      setInvitations([]);
    }
  }, [mockup]);

  useEffect(() => {
    void fetchInvitations();
  }, [fetchInvitations]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Con el mockup el servidor ya filtra y pagina; sin él, se filtra aquí como siempre.
  const filtered = mockup ? users : users.filter((u) => {
    const q = searchQuery.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.surname.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.identityDocument.toLowerCase().includes(q) ||
      (
        roleState.roles
          .find((role) => role.id === u.role?.id || role.assignmentName === u.role?.name)
          ?.name.toLowerCase() ??
        u.role?.name.toLowerCase() ??
        ""
      ).includes(q)
    );
  });

  const roleLabel = (u: User) =>
    roleState.roles.find((role) => role.id === u.role?.id || role.assignmentName === u.role?.name)
      ?.name ||
    u.role?.name ||
    "Sin rol";

  const activeCount = mockup && serverTotals ? serverTotals.counts.active : users.filter((u) => u.status).length;
  const totalCount = mockup && serverTotals ? serverTotals.counts.total : users.length;
  const inactiveCount = mockup && serverTotals ? serverTotals.counts.inactive : users.length - activeCount;
  const customRolesCount = serverTotals?.counts.customRoles ?? roleState.roles.filter((role) => role.isCustom).length;

  /** Con paginación del servidor, el CSV pide todas las páginas con los mismos filtros. */
  const exportRows = async () => {
    if (!mockup) return filtered;
    const rows: User[] = [];
    for (let page = 1; ; page += 1) {
      const result = await getUsersPage({
        page,
        pageSize: 50,
        q: debouncedQuery,
        status: statusFilter,
        roleId: roleFilter || undefined,
      });
      rows.push(...result.items);
      if (page >= result.totalPages) break;
    }
    return rows;
  };

  const handleExport = async () => {
    let rows: User[];
    try {
      rows = await exportRows();
    } catch {
      toast.error("No se pudo preparar el CSV. Inténtalo de nuevo.");
      return;
    }
    if (!rows.length) {
      toast.error("No hay usuarios para exportar.");
      return;
    }
    const date = new Date().toISOString().slice(0, 10);
    downloadCsv(`usuarios-${date}.csv`, buildUsersCsv(rows, roleLabel));
  };

  // Pagination
  const itemsPerPage = mockup ? pageSize : ITEMS_PER_PAGE;
  const totalItems = mockup ? (serverTotals?.total ?? 0) : filtered.length;
  const totalPages = mockup ? (serverTotals?.totalPages ?? 0) : Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedUsers = mockup ? users : filtered.slice(startIndex, endIndex);

  // Reset to page 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, pageSize, statusFilter, roleFilter]);

  const handleUserSaved = () => {
    setOpenModal(false);
    setSelectedUser(null);
    fetchUsers(); // Refrescar lista de usuarios
    void roleState.refresh();
    toast.success("Usuario guardado correctamente");
  };

  const statusProtection = (user: User) => {
    if (user.id === auth?.user.id) return "No puedes cambiar tu propio estado.";
    if (user.role?.name.trim().toUpperCase() === "ADMINISTRADOR")
      return "No se puede cambiar el estado de un administrador.";
    return undefined;
  };

  const handleToggleStatus = async (user: User) => {
    if (!auth?.accessToken || statusProtection(user) || pendingStatusIds.current.has(user.id))
      return;

    pendingStatusIds.current.add(user.id);
    setStatusUpdatingIds(new Set(pendingStatusIds.current));
    try {
      const result = await updateUserStatus(
        user.id,
        { status: !user.status, expectedStatus: user.status },
        auth.accessToken,
      );
      setUsers((prev) =>
        prev.map((entry) => (entry.id === result.userId ? { ...entry, status: result.status } : entry)),
      );
      toast.success(`Usuario ${result.status ? "activado" : "desactivado"} correctamente`);
      await fetchUsers(false);
    } catch (error: unknown) {
      const response = axios.isAxiosError<{ message?: unknown }>(error) ? error.response : undefined;
      const message = response?.data?.message;
      toast.error(
        typeof message === "string"
          ? message
          : response?.status === 409
            ? "El estado del usuario cambió. Revisa el estado actualizado e inténtalo de nuevo."
            : response?.status === 403
              ? "Tu cuenta no tiene permiso para cambiar el estado de este usuario."
              : error instanceof Error
                ? error.message
                : "No se pudo cambiar el estado del usuario.",
      );
      if (response?.status === 409) await fetchUsers(false);
    } finally {
      pendingStatusIds.current.delete(user.id);
      setStatusUpdatingIds(new Set(pendingStatusIds.current));
    }
  };

  const getRoleBadge = (roleName?: string) => {
    const name = roleName?.toUpperCase() || "SIN ROL";
    switch (name) {
      case "ADMIN":
        return (
          <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100 gap-1">
            <ShieldCheck className="w-3 h-3" /> ADMIN
          </Badge>
        );
      case "VENDEDOR":
        return <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">AGENTE</Badge>;
      default:
        return (
          <Badge variant="outline" className="text-muted-foreground">
            {roleName || "Sin rol"}
          </Badge>
        );
    }
  };

  if (!auth) return null;

  return (
    <div className="flex h-screen w-full overflow-hidden">
      <main className="flex-1 p-4 md:p-6 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="relative mb-4 flex flex-col gap-3 sm:block">
          <div className="text-center">
            <HeaderConfig
              title="Usuarios y roles"
              description="Administración de acceso y perfiles de usuario"
            />
          </div>
          {tab === "users" ? (
            <div className="flex gap-2 self-center sm:absolute sm:right-0 sm:top-1/2 sm:-translate-y-1/2">
              {mockup ? (
                <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
                  <Mail className="mr-2 h-4 w-4" />
                  Invitar por email
                </Button>
              ) : null}
              <Button
                size="sm"
                onClick={() => {
                  setSelectedUser(null);
                  setOpenModal(true);
                }}
              >
                <Plus className="mr-2 h-4 w-4" />
                Nuevo usuario
              </Button>
            </div>
          ) : null}
        </div>

        <AgenteCostoAviso className="mb-3 shrink-0" />

        <Tabs
          value={tab}
          onValueChange={setTab}
          className="flex flex-1 min-h-0 flex-col overflow-hidden"
        >
          <TabsList aria-label="Gestión de usuarios y roles" className="mb-3 shrink-0">
            <TabsTrigger value="users">
              {mockup ? `👥 Usuarios (${loading ? "…" : totalCount})` : "Usuarios"}
            </TabsTrigger>
            <TabsTrigger value="roles">
              {mockup ? `🔑 Roles y permisos (${roleState.loading ? "…" : roleState.roles.length})` : "Roles y permisos"}
            </TabsTrigger>
            {canSeeHistory ? <TabsTrigger value="history">Historial</TabsTrigger> : null}
          </TabsList>
          <TabsContent
            value="users"
            className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
          >
            <Card className="min-h-0 flex-1 overflow-hidden">
              <CardContent className="p-4 flex flex-col h-full">
                {/* Conteo */}
                <div
                  className={`mb-4 grid gap-2 sm:gap-3 ${mockup ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}
                  data-testid="users-summary"
                >
                  {[
                    { label: mockup ? "Total usuarios" : "Total", value: totalCount, tone: "text-foreground" },
                    { label: mockup ? "Activos ahora" : "Activos", value: activeCount, tone: "text-green-700" },
                    { label: "Inactivos", value: inactiveCount, tone: "text-gray-600" },
                    ...(mockup
                      ? [{ label: "Roles personalizados", value: customRolesCount, tone: "text-primary" }]
                      : []),
                  ].map((card) => (
                    <div key={card.label} className="rounded-xl border bg-card px-3 py-2 sm:px-4 sm:py-3">
                      <p className="text-xs text-muted-foreground">{card.label}</p>
                      <p className={`text-xl font-semibold sm:text-2xl ${card.tone}`}>
                        {loading ? "—" : card.value}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Search + export */}
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative w-full md:w-80">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Buscar por nombre, email o documento..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                    {mockup ? (
                      <>
                        <select
                          aria-label="Filtrar por rol"
                          value={roleFilter}
                          onChange={(event) => setRoleFilter(event.target.value)}
                          className="h-10 rounded-md border bg-background px-3 text-sm"
                        >
                          <option value="">Todos los roles</option>
                          {roleState.roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Filtrar por estado"
                          value={statusFilter}
                          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                          className="h-10 rounded-md border bg-background px-3 text-sm"
                        >
                          <option value="all">Todos los estados</option>
                          <option value="active">Activos</option>
                          <option value="inactive">Inactivos</option>
                        </select>
                      </>
                    ) : null}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleExport()}
                    disabled={loading || filtered.length === 0}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Exportar CSV
                  </Button>
                </div>

                {mockup ? (
                  <InvitationsPanel invitations={invitations} onChanged={() => void fetchInvitations()} />
                ) : null}

                {/* Table */}
                <div className="rounded-md border overflow-y-auto max-h-[calc(100vh-350px)]">
                  <Table className="w-full">
                    <TableHeader className="sticky top-0 bg-background z-10">
                      <TableRow>
                        <TableHead className="border-r w-16">N°</TableHead>
                        <TableHead className="border-r">Nombre completo</TableHead>
                        <TableHead className="border-r">Email</TableHead>
                        <TableHead className="border-r">Documento</TableHead>
                        <TableHead className="border-r">Ubicación</TableHead>
                        <TableHead className="border-r">Rol</TableHead>
                        <TableHead className="border-r w-24">Estado</TableHead>
                        <TableHead className="border-r whitespace-nowrap">Último acceso</TableHead>
                        <TableHead className="text-center w-28">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {loading ? (
                        [...Array(5)].map((_, i) => (
                          <TableRow key={i}>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-8" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-32" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-40" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-20" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-24" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-5 w-24" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-5 w-16" />
                            </TableCell>
                            <TableCell className="border-r">
                              <Skeleton className="h-4 w-28" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-8 w-16 mx-auto" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : paginatedUsers.length > 0 ? (
                        paginatedUsers.map((u, index) => (
                          <TableRow key={u.id} className="hover:bg-muted/50">
                            <TableCell className="border-r font-medium text-muted-foreground">
                              {startIndex + index + 1}
                            </TableCell>
                            <TableCell className="border-r">
                              <div className="flex items-center gap-2">
                                <div
                                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                                    mockup ? "bg-primary/10 text-primary" : "bg-teal-100 text-teal-700"
                                  }`}
                                >
                                  <UserIcon className="w-4 h-4" />
                                </div>
                                <span>
                                  {u.name} {u.surname}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="border-r text-muted-foreground">
                              {u.email}
                            </TableCell>
                            <TableCell className="border-r">{u.identityDocument}</TableCell>
                            <TableCell className="border-r text-xs text-muted-foreground whitespace-nowrap">
                              {u.district}, {u.province}
                            </TableCell>
                            <TableCell className="border-r">
                              {getRoleBadge(
                                roleState.roles.find(
                                  (role) =>
                                    role.id === u.role?.id || role.assignmentName === u.role?.name,
                                )?.name || u.role?.name,
                              )}
                            </TableCell>

                            <TableCell className="border-r">
                              <Badge
                                className={
                                  u.status
                                    ? "bg-green-100 text-green-700 hover:bg-green-100"
                                    : "bg-gray-100 text-gray-600 hover:bg-gray-100"
                                }
                              >
                                {u.status ? "Activo" : "Inactivo"}
                              </Badge>
                            </TableCell>

                            <TableCell className="border-r whitespace-nowrap text-xs text-muted-foreground">
                              {formatLastAccess(u.lastSignInAt)}
                            </TableCell>

                            <TableCell>
                              <div className="flex justify-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  aria-label={`Editar ${u.name} ${u.surname}`}
                                  onClick={() => {
                                    setSelectedUser(u);
                                    setOpenModal(true);
                                  }}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                {mockup ? (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label={`Restablecer contraseña de ${u.name} ${u.surname}`}
                                    title="Restablecer contraseña"
                                    disabled={u.id === auth?.user.id}
                                    onClick={() => setResetUser(u)}
                                  >
                                    <KeyRound className="h-4 w-4" />
                                  </Button>
                                ) : null}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 hover:text-red-600"
                                  aria-label={`${u.status ? "Desactivar" : "Activar"} ${u.name} ${u.surname}`}
                                  aria-busy={statusUpdatingIds.has(u.id)}
                                  disabled={statusUpdatingIds.has(u.id) || !!statusProtection(u)}
                                  title={statusProtection(u)}
                                  onClick={() => {
                                    void handleToggleStatus(u);
                                  }}
                                >
                                  {statusUpdatingIds.has(u.id) ? (
                                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                                  ) : u.status ? (
                                    <UserX aria-hidden="true" className="h-4 w-4" />
                                  ) : (
                                    <UserCheck aria-hidden="true" className="h-4 w-4" />
                                  )}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center py-6 text-muted-foreground">
                            No se encontraron usuarios.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>

              {!loading && (
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  itemName="usuarios"
                />
              )}
              {mockup ? (
                <div className="flex items-center justify-end gap-2 px-4 pb-3 text-xs text-muted-foreground">
                  <label htmlFor="users-page-size">Por página</label>
                  <select
                    id="users-page-size"
                    value={pageSize}
                    onChange={(event) => setPageSize(Number(event.target.value) as PageSize)}
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </Card>
          </TabsContent>
          <TabsContent value="roles" className="min-h-0 flex-1 overflow-y-auto pb-6">
            <RolesPanel
              key={`${auth.user.id}:${auth.company?.id || ""}`}
              state={roleState}
              onViewUsers={
                mockup
                  ? (role) => {
                      setRoleFilter(role.id);
                      setStatusFilter("all");
                      setSearchQuery("");
                      setTab("users");
                    }
                  : undefined
              }
            />
          </TabsContent>
          {canSeeHistory ? (
            <TabsContent value="history" className="min-h-0 flex-1 overflow-y-auto pb-6">
              <UserChangesPanel key={`${auth.user.id}:${auth.company?.id || ""}`} />
            </TabsContent>
          ) : null}
        </Tabs>
      </main>

      <UserModal
        open={openModal}
        onClose={() => {
          setOpenModal(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
        onUserSaved={handleUserSaved}
        mockup={mockup}
      />
      {mockup ? (
        <>
          <InviteUserDialog
            open={inviteOpen}
            onClose={() => setInviteOpen(false)}
            roles={roleState.roles}
            companyName={auth.company?.name}
            onInvited={() => {
              setInviteOpen(false);
              void fetchInvitations();
            }}
          />
          <ResetPasswordDialog key={resetUser?.id ?? "none"} user={resetUser} onClose={() => setResetUser(null)} />
        </>
      ) : null}
    </div>
  );
}
