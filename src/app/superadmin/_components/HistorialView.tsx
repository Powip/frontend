"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { useConEspera } from "@/hooks/useConEspera";
import { ESPERA_FILTRO_URL_MS } from "@/hooks/useFiltrosUrl";
import { useAdminClients, usePlatformAdmins, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { useHistorial } from "@/hooks/useSuperadminListas";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, horaLima } from "@/lib/superadmin/fechas";
import { cuentaDeLaAccion, TIPOS_ACCION, textoAccion } from "@/lib/superadmin/historial";
import { fullName } from "@/lib/superadmin/model";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type { AdminAction, FiltroHistorial } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { Nota } from "./acciones/ui";
import { Bloque, BotonExcel, MasFiltros, Tarjeta } from "./ui";

// FEAT-37 tanda 2 — quién hizo qué desde el panel, lo más nuevo primero. La E2 suma a la misma tabla las acciones
// sobre usuarios (fuente "usuarios": alta de la cuenta, links); si una de las dos fuentes no responde, se ve la otra
// con un aviso. T5-7: cada fuente se pide de a 50 con su cursor y «Cargar más» trae lo que sigue (antes se cortaba en
// 500 sin avisar). La acción, el autor, el cliente y la búsqueda (en el motivo) los filtra el servidor.
// T6-2b (B5): la tarjeta «Registro de auditoría» del mockup. El buscador queda a la vista; Acción, Quién y Cliente, que el
// mockup no tiene, van en «Más filtros». Columnas: las del mockup (Fecha, Usuario, Acción, Entidad) y después Motivo.
// Antes, Después e IP no están: la tabla de hoy tampoco las mostraba y `AdminAction` no las guarda. El Excel no cambia.

const claseControl =
  "h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

interface Fila {
  accion: AdminAction;
  quien: string;
  texto: string;
  cliente: { key: string; nombre: string } | null;
}

export function HistorialView() {
  const router = useRouter();
  const users = useUsersSummary();
  const companies = useSuperadminCompanies();
  const clients = useAdminClients();
  // Todos los superadmins de ms-auth (T5-3), para poder filtrar por uno que todavía no apareció en lo cargado.
  const admins = usePlatformAdmins(true);
  const [tipo, setTipo] = useState("");
  const [actorId, setActorId] = useState("");
  const [empresaId, setEmpresaId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  // Lo que se ve en la caja cambia con cada tecla; al servidor va cuando se deja de escribir.
  const busquedaPedida = useConEspera(busqueda.trim(), ESPERA_FILTRO_URL_MS);

  const grupo = TIPOS_ACCION.find((t) => t.id === tipo) ?? null;
  const empresa = (companies.data ?? []).find((c) => c.id === empresaId) ?? null;
  // El cliente es su empresa y su dueño: el servidor junta lo de los dos, como en la ficha.
  const filtro = useMemo<FiltroHistorial>(
    () => ({
      acciones: grupo?.acciones ?? [],
      actorId: actorId || null,
      userId: empresa?.userId ?? null,
      companyId: empresa?.id ?? null,
      q: busquedaPedida,
    }),
    [grupo, actorId, empresa, busquedaPedida],
  );
  const acciones = useHistorial(filtro);

  // Los autores que se ofrecen: los superadmins de ms-auth más los que aparecieron en lo cargado en esta visita (una
  // cuenta que dejó de ser superadmin sigue en el historial). Se acumulan: filtrar por uno no hace desaparecer a los demás.
  const [autores, setAutores] = useState<string[]>([]);
  useEffect(() => {
    const nuevos = (acciones.data ?? []).map((a) => a.actorUserId).filter((id): id is string => !!id);
    setAutores((antes) => {
      const faltan = [...new Set(nuevos)].filter((id) => !antes.includes(id));
      return faltan.length > 0 ? [...antes, ...faltan] : antes;
    });
  }, [acciones.data]);

  const filas = useMemo<Fila[]>(() => {
    const nombreUsuario = new Map((users.data ?? []).map((u) => [u.id, fullName(u)]));
    // Solo hacen falta los nombres: la empresa de la acción o, si no, la del dueño (la última, como la ficha que abre).
    const porEmpresa = new Map((companies.data ?? []).map((c) => [c.id, c]));
    const porDueño = new Map((companies.data ?? []).filter((c) => c.userId).map((c) => [c.userId, c]));
    const empresaDelCliente = (a: AdminAction) =>
      (a.companyId && porEmpresa.get(a.companyId)) || (a.targetUserId && porDueño.get(a.targetUserId)) || null;
    // Quien tiene suscripción y ninguna empresa es un cliente por sí mismo (su ficha es `user:<id>`): es su propio dueño.
    const conSuscripcion = new Set((clients.data?.clients ?? []).filter((c) => c.state !== "NEVER_PAID").map((c) => c.userId));
    const dueñoDelCliente = (a: AdminAction): string | undefined => {
      const empresa = empresaDelCliente(a);
      if (empresa) return empresa.userId;
      return a.targetUserId && conSuscripcion.has(a.targetUserId) ? a.targetUserId : undefined;
    };
    const cliente = (a: AdminAction): Fila["cliente"] => {
      const empresa = empresaDelCliente(a);
      if (empresa) return { key: empresa.id, nombre: empresa.name };
      if (a.companyId) return { key: a.companyId, nombre: `Empresa ${a.companyId.slice(0, 8)}` };
      if (a.targetUserId) return { key: `user:${a.targetUserId}`, nombre: nombreUsuario.get(a.targetUserId) ?? `Usuario ${a.targetUserId.slice(0, 8)}` };
      return null;
    };
    // Ya vienen mezcladas en el orden de los dos servidores (`createdAt desc, id desc`).
    return (acciones.data ?? []).map((a) => ({
      accion: a,
      quien: (a.actorUserId && nombreUsuario.get(a.actorUserId)) || "—",
      // Una acción de Usuarios sobre una cuenta que no es la del dueño de ese cliente dice de quién es.
      texto: textoAccion(a, cuentaDeLaAccion(a, dueñoDelCliente(a), (id) => nombreUsuario.get(id))),
      cliente: cliente(a),
    }));
  }, [acciones.data, users.data, companies.data, clients.data]);

  const nombreUsuario = (id: string) => {
    const u = users.data?.find((x) => x.id === id);
    if (u) return fullName(u);
    return admins.data?.find((a) => a.id === id)?.name?.trim() || `Usuario ${id.slice(0, 8)}`;
  };
  const superadmins = (admins.data ?? []).map((a) => a.id);
  const opcionesAutor = [...new Set([...superadmins, ...autores, ...(actorId ? [actorId] : [])])]
    .map((id) => ({ id, nombre: nombreUsuario(id) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  const empresas = [...(companies.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  const fecha = (a: AdminAction) => `${diaCorto(a.createdAt, true)} ${horaLima(new Date(a.createdAt))}`;

  const columnas: ColumnaTabla<Fila>[] = [
    { id: "fecha", header: "Fecha", align: "left", cell: (f) => fecha(f.accion) },
    { id: "quien", header: "Usuario", align: "left", cell: (f) => f.quien },
    { id: "accion", header: "Acción", align: "left", cell: (f) => f.texto },
    {
      id: "cliente",
      header: "Entidad",
      align: "left",
      cell: (f) =>
        f.cliente ? (
          <button
            type="button"
            onClick={() => router.push(hrefPerfil(f.cliente!.key))}
            className="max-w-[16rem] truncate text-left font-semibold text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            {f.cliente.nombre}
          </button>
        ) : (
          "—"
        ),
    },
    { id: "motivo", header: "Motivo", align: "left", cell: (f) => f.accion.reason || "—" },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Historial",
      filtros: [
        ["Acción", grupo?.label ?? "Todas"],
        ["Quién", actorId ? nombreUsuario(actorId) : "Todos"],
        ["Cliente", empresa?.name ?? "Todos"],
        ["Motivo contiene", busqueda || "—"],
        ["Acciones", `${filas.length} cargadas${acciones.hayMas ? " (hay más: «Cargar más» en la pantalla)" : ""}`],
      ],
      hoja: "Historial",
      columnas: [
        { header: "Fecha", key: "fecha", width: 18 },
        { header: "Quién", key: "quien", width: 24 },
        { header: "Acción", key: "accion", width: 48 },
        { header: "Cliente", key: "cliente", width: 28 },
        { header: "Motivo", key: "motivo", width: 40 },
      ],
      filas: filas.map((f) => ({
        fecha: fecha(f.accion),
        quien: f.quien,
        accion: f.texto,
        cliente: f.cliente?.nombre ?? "",
        motivo: f.accion.reason ?? "",
      })),
    });

  const filtrosPuestos = [tipo, actorId, empresaId].filter(Boolean).length;

  return (
    <Tarjeta titulo="Registro de auditoría" herramientas={<BotonExcel onClick={() => void exportar()} disabled={filas.length === 0} />}>
      <div className="space-y-3">
        <input
          type="search"
          aria-label="Buscar en el historial"
          aria-describedby="historial-busqueda-ayuda"
          placeholder="Buscar en el motivo…"
          value={busqueda}
          maxLength={100}
          onChange={(e) => setBusqueda(e.target.value)}
          className={`${claseControl} min-w-[14rem]`}
        />
        <p id="historial-busqueda-ayuda" className="text-[12px] text-pc-text-muted">
          La búsqueda mira solo el motivo. Para ver lo de un cliente o de un autor, abrí «Más filtros».
        </p>
        <MasFiltros activos={filtrosPuestos}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-[12px]">
              <span className="font-medium">Acción</span>
              <select aria-label="Acción" value={tipo} onChange={(e) => setTipo(e.target.value)} className={claseControl}>
                <option value="">Todas</option>
                {TIPOS_ACCION.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <select aria-label="Quién" value={actorId} onChange={(e) => setActorId(e.target.value)} className={claseControl}>
              <option value="">Todos los autores</option>
              {opcionesAutor.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
            <select aria-label="Cliente" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} className={claseControl}>
              <option value="">Todos los clientes</option>
              {empresas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </MasFiltros>
        <Bloque query={acciones} nombre="el historial">
          {() => (
            <div className="space-y-3">
              {acciones.aviso && <Nota tono="warn">{acciones.aviso}</Nota>}
              {/* Mientras llega lo de otro filtro se ve lo anterior, atenuado. */}
              <div aria-busy={acciones.isPlaceholderData || undefined} className={cn("transition-opacity", acciones.isPlaceholderData && "opacity-60")}>
                <AdminTable
                  caption="Historial de acciones"
                  columns={columnas}
                  rows={filas}
                  getRowKey={(f) => `${f.accion.source}:${f.accion.id}`}
                  ordenable={false}
                  itemName="acciones"
                  emptyMessage="Ninguna acción con estos filtros"
                />
              </div>
              {filas.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-[12px] text-pc-text-muted">
                  <span>{`${filas.length} ${filas.length === 1 ? "acción" : "acciones"}${acciones.hayMas ? "" : " · no hay más"}`}</span>
                  {acciones.hayMas && (
                    <button
                      type="button"
                      onClick={() => void acciones.cargarMas()}
                      disabled={acciones.cargandoMas || acciones.isPlaceholderData}
                      className="rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50"
                    >
                      {acciones.cargandoMas ? "Cargando…" : "Cargar más"}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </Bloque>
      </div>
    </Tarjeta>
  );
}
