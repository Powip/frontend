"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla, claseBotonPrimario, claseBotonSecundario } from "@/app/administracion/_components/ui";
import { useAdminClients, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { OrigenAlta } from "@/lib/superadmin/alta";
import { type ClientRow, fullName, gatewayLabel, pendientesDeAlta, type RegistradoSinPagar } from "@/lib/superadmin/model";
import type { UserSummary } from "@/lib/superadmin/types";
import { AltaDialog, type DestinoFicha, type PrefillAlta } from "./acciones/AltaDialog";
import { Bloque, EstadoCliente, Pastilla, type QueryBloque } from "./ui";

// FEAT-37 E2 — pestaña «Altas»: arriba «Nueva alta»; abajo, dos listas para retomar un alta que quedó a medias, de
// modo que cerrar el diálogo a mitad de camino deje al cliente en una de las dos (y nunca en las dos):
// «Con plan y sin empresa» (pagó, debe o está en cortesía; falta la empresa) abre el alta en el paso de la empresa;
// «Registrados sin pagar» (se registró solo, o su alta se cortó tras crear la cuenta) la abre con su cuenta. La
// selección está en `pendientesDeAlta`. Las listas salen de los mismos bloques `["superadmin", …]` que el alta
// invalida al terminar cada paso, así que se refrescan solas.

const POR_PAGINA = 10;

interface Dialogo {
  origen: OrigenAlta;
  prefill?: PrefillAlta;
}

/** Lo que ya se sabe de la persona, para que el alta no lo pida de nuevo. */
function prefillDe(usuario: UserSummary | null): PrefillAlta | undefined {
  if (!usuario) return undefined;
  return {
    email: usuario.email,
    nombre: usuario.name ?? undefined,
    apellido: usuario.surname ?? undefined,
    telefono: usuario.phoneNumber ?? undefined,
  };
}

/** Una lista que depende de varios bloques: espera a todos y, si alguno cae, avisa y reintenta solo ese. */
function juntar(consultas: QueryBloque<unknown>[]): QueryBloque<true> {
  const caida = consultas.find((q) => q.isError);
  return {
    data: consultas.every((q) => q.data !== undefined) ? true : undefined,
    isPending: consultas.some((q) => q.isPending),
    isError: !!caida,
    isFetching: consultas.some((q) => q.isFetching),
    error: caida?.error ?? null,
    refetch: () => consultas.filter((q) => q.isError).forEach((q) => void q.refetch()),
  };
}

function Lista({
  id,
  titulo,
  descripcion,
  query,
  cuenta,
  children,
}: {
  id: string;
  titulo: string;
  descripcion: string;
  query: QueryBloque<true>;
  cuenta: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-[14px] font-bold text-pc-text">
          {titulo}
        </h2>
        {query.data !== undefined && !query.isError && <Pastilla tono={cuenta > 0 ? "warn" : "neutro"}>{cuenta}</Pastilla>}
      </div>
      <p className="text-[12px] text-pc-text-muted">{descripcion}</p>
      <Bloque query={query} nombre={`la lista «${titulo}»`}>
        {() => children}
      </Bloque>
    </section>
  );
}

function Persona({ nombre, correo }: { nombre: string; correo: string | null }) {
  return (
    <div className="min-w-0">
      <p className="max-w-[16rem] truncate font-semibold text-pc-text">{nombre}</p>
      {correo && <p className="max-w-[16rem] truncate text-[11px] text-pc-text-muted">{correo}</p>}
    </div>
  );
}

export function AltasView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const router = useRouter();
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();
  const users = useUsersSummary();
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const pendientes = useMemo(() => {
    if (!clients.data || !companies.data) return { conPlanSinEmpresa: [], sinPlan: [] };
    const { conPlanSinEmpresa, sinPlan } = pendientesDeAlta({
      users: users.data ?? [],
      companies: companies.data,
      clients: clients.data,
      now,
    });
    return {
      conPlanSinEmpresa: [...conPlanSinEmpresa].sort((a, b) =>
        (b.client?.lastPaymentAt ?? "").localeCompare(a.client?.lastPaymentAt ?? ""),
      ),
      sinPlan: [...sinPlan].sort((a, b) => (b.user.createdAt ?? "").localeCompare(a.user.createdAt ?? "")),
    };
  }, [clients.data, companies.data, users.data, now]);
  const texto = busqueda.trim().toLowerCase();
  const sinPlanVisibles = texto
    ? pendientes.sinPlan.filter((r) => [fullName(r.user), r.user.name, r.user.surname, r.user.email].some((v) => v?.toLowerCase().includes(texto)))
    : pendientes.sinPlan;

  // Sin suscripciones ni empresas no se sabe quién pagó: una lista armada así mezclaría a todos.
  const consultaPago = juntar([clients, companies]);
  const consultaSinPagar = juntar([clients, companies, users]);

  const abrirFicha = ({ userId, companyId }: DestinoFicha) => {
    setDialogo(null);
    router.push(`/superadmin/clientes?ficha=${encodeURIComponent(companyId ?? `user:${userId}`)}`);
  };

  const columnasPago: ColumnaTabla<ClientRow>[] = [
    {
      id: "cliente",
      header: "Cliente",
      align: "left",
      cell: (r) => <Persona nombre={r.name} correo={r.owner?.email ?? null} />,
      sortValue: (r) => r.name.toLowerCase(),
    },
    { id: "estado", header: "Estado", align: "left", cell: (r) => <EstadoCliente state={r.state} />, sortValue: (r) => r.state },
    { id: "plan", header: "Plan", align: "left", cell: (r) => r.client?.plan ?? "—", sortValue: (r) => r.client?.plan ?? null },
    { id: "pago", header: "Pago", align: "left", cell: (r) => gatewayLabel(r.client?.gateway), sortValue: (r) => r.client?.gateway ?? null },
    { id: "vence", header: "Vence", cell: (r) => diaCorto(r.client?.endDate), sortValue: (r) => r.client?.endDate ?? null },
    {
      id: "accion",
      header: <span className="sr-only">Acción</span>,
      cell: (r) => (
        <button
          type="button"
          onClick={() => r.ownerId && setDialogo({ origen: { tipo: "empresa", userId: r.ownerId }, prefill: prefillDe(r.owner) })}
          disabled={!r.ownerId}
          className={claseBotonSecundario}
        >
          Crear empresa
        </button>
      ),
    },
  ];

  const columnasSinPagar: ColumnaTabla<RegistradoSinPagar>[] = [
    {
      id: "usuario",
      header: "Registrado",
      align: "left",
      cell: (r) => <Persona nombre={fullName(r.user)} correo={r.user.email} />,
      sortValue: (r) => fullName(r.user).toLowerCase(),
    },
    { id: "desde", header: "Se registró", cell: (r) => diaCorto(r.user.createdAt, true), sortValue: (r) => r.user.createdAt },
    { id: "telefono", header: "Teléfono", align: "left", cell: (r) => r.user.phoneNumber || "—", sortValue: (r) => r.user.phoneNumber },
    {
      id: "intento",
      header: "Flow",
      align: "left",
      cell: (r) => (r.intento ? <Pastilla tono="warn">Intentó pagar con Flow</Pastilla> : "—"),
      sortValue: (r) => (r.intento ? 1 : 0),
    },
    {
      id: "accion",
      header: <span className="sr-only">Acción</span>,
      cell: (r) => (
        <button
          type="button"
          onClick={() => setDialogo({ origen: { tipo: "cuenta", userId: r.user.id }, prefill: prefillDe(r.user) })}
          className={claseBotonSecundario}
        >
          Dar de alta (paga por fuera)
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto max-w-2xl text-[12px] text-pc-text-muted">
          Dar de alta a un cliente que paga por fuera de Flow, o retomar un alta que quedó a medias.
        </p>
        <button type="button" onClick={() => setDialogo({ origen: { tipo: "nueva" } })} className={claseBotonPrimario}>
          Nueva alta
        </button>
      </div>

      <Lista
        id="altas-con-plan-sin-empresa"
        titulo="Con plan y sin empresa"
        descripcion="Ya tiene cuenta y plan (con pago o en cortesía); falta crear su empresa con el almacén."
        query={consultaPago}
        cuenta={pendientes.conPlanSinEmpresa.length}
      >
        <AdminTable
          caption="Con plan y sin empresa"
          columns={columnasPago}
          rows={pendientes.conPlanSinEmpresa}
          getRowKey={(r) => r.key}
          pageSize={POR_PAGINA}
          itemName="clientes"
          emptyMessage="Nadie en esta lista"
        />
      </Lista>

      <Lista
        id="altas-registrados-sin-pagar"
        titulo="Registrados sin pagar"
        descripcion="Cuentas sin empresa, sin plan y sin ningún pago: se registraron solas o su alta se cortó tras crear la cuenta. Si pagan por fuera, se les da de alta desde acá."
        query={consultaSinPagar}
        cuenta={pendientes.sinPlan.length}
      >
        {pendientes.sinPlan.length > 0 && (
          <input
            type="search"
            aria-label="Buscar registrado"
            placeholder="Buscar por nombre o correo…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="mb-2 h-8 w-full rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
          />
        )}
        <AdminTable
          caption="Registrados sin pagar"
          columns={columnasSinPagar}
          rows={sinPlanVisibles}
          getRowKey={(r) => r.user.id}
          pageSize={POR_PAGINA}
          itemName="registrados"
          emptyMessage={texto ? "Nadie coincide con la búsqueda" : "Nadie en esta lista"}
        />
      </Lista>

      {dialogo && (
        <AltaDialog
          origen={dialogo.origen}
          prefill={dialogo.prefill}
          now={nowProp}
          onClose={() => setDialogo(null)}
          onAbrirFicha={abrirFicha}
        />
      )}
    </div>
  );
}
