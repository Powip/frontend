"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { useAdminActions, useAdminClients, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, horaLima } from "@/lib/superadmin/fechas";
import { cuentaDeLaAccion, TIPOS_ACCION, textoAccion } from "@/lib/superadmin/historial";
import { fullName } from "@/lib/superadmin/model";
import type { AdminAction } from "@/lib/superadmin/types";
import { Nota } from "./acciones/ui";
import { Bloque, BotonExcel } from "./ui";

// FEAT-37 tanda 2 — quién hizo qué desde el panel, lo más nuevo primero. La E2 suma a la misma tabla las acciones
// sobre usuarios (fuente "usuarios": alta de la cuenta, links); si una de las dos fuentes no responde, se ve la otra
// con un aviso.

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
  const acciones = useAdminActions({ limit: 500 });
  const users = useUsersSummary();
  const companies = useSuperadminCompanies();
  const clients = useAdminClients();
  const [tipo, setTipo] = useState("");
  const [busqueda, setBusqueda] = useState("");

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
    return [...(acciones.data ?? [])]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((a) => ({
        accion: a,
        quien: (a.actorUserId && nombreUsuario.get(a.actorUserId)) || "—",
        // Una acción de Usuarios sobre una cuenta que no es la del dueño de ese cliente dice de quién es.
        texto: textoAccion(a, cuentaDeLaAccion(a, dueñoDelCliente(a), (id) => nombreUsuario.get(id))),
        cliente: cliente(a),
      }));
  }, [acciones.data, users.data, companies.data, clients.data]);

  const grupo = TIPOS_ACCION.find((t) => t.id === tipo) ?? null;
  const q = busqueda.trim().toLowerCase();
  const visibles = filas.filter(
    (f) =>
      (!grupo || grupo.acciones.includes(f.accion.action)) &&
      (!q || [f.cliente?.nombre, f.quien, f.texto, f.accion.reason].some((v) => v?.toLowerCase().includes(q))),
  );

  const fecha = (a: AdminAction) => `${diaCorto(a.createdAt, true)} ${horaLima(new Date(a.createdAt))}`;

  const columnas: ColumnaTabla<Fila>[] = [
    { id: "fecha", header: "Fecha", align: "left", cell: (f) => fecha(f.accion), sortValue: (f) => f.accion.createdAt },
    { id: "quien", header: "Quién", align: "left", cell: (f) => f.quien, sortValue: (f) => f.quien },
    { id: "accion", header: "Acción", align: "left", cell: (f) => f.texto, sortValue: (f) => f.texto },
    {
      id: "cliente",
      header: "Cliente",
      align: "left",
      cell: (f) =>
        f.cliente ? (
          <button
            type="button"
            onClick={() => router.push(`/superadmin/clientes?ficha=${encodeURIComponent(f.cliente!.key)}`)}
            className="max-w-[16rem] truncate text-left font-semibold text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            {f.cliente.nombre}
          </button>
        ) : (
          "—"
        ),
      sortValue: (f) => f.cliente?.nombre ?? "",
    },
    { id: "motivo", header: "Motivo", align: "left", cell: (f) => f.accion.reason || "—", sortValue: (f) => f.accion.reason },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Historial",
      filtros: [
        ["Acción", grupo?.label ?? "Todas"],
        ["Búsqueda", busqueda || "—"],
      ],
      hoja: "Historial",
      columnas: [
        { header: "Fecha", key: "fecha", width: 18 },
        { header: "Quién", key: "quien", width: 24 },
        { header: "Acción", key: "accion", width: 48 },
        { header: "Cliente", key: "cliente", width: 28 },
        { header: "Motivo", key: "motivo", width: 40 },
      ],
      filas: visibles.map((f) => ({
        fecha: fecha(f.accion),
        quien: f.quien,
        accion: f.texto,
        cliente: f.cliente?.nombre ?? "",
        motivo: f.accion.reason ?? "",
      })),
    });

  return (
    <Bloque query={acciones} nombre="el historial">
      {() => (
        <section className="space-y-3">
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
            <input
              type="search"
              aria-label="Buscar en el historial"
              placeholder="Buscar cliente, autor o motivo"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className={`${claseControl} min-w-[14rem]`}
            />
            <div className="ml-auto">
              <BotonExcel onClick={() => void exportar()} disabled={visibles.length === 0} />
            </div>
          </div>
          {acciones.aviso && <Nota tono="warn">{acciones.aviso}</Nota>}
          <AdminTable
            caption="Historial de acciones"
            columns={columnas}
            rows={visibles}
            getRowKey={(f) => f.accion.id}
            pageSize={25}
            itemName="acciones"
            emptyMessage="Ninguna acción con estos filtros"
          />
        </section>
      )}
    </Bloque>
  );
}
