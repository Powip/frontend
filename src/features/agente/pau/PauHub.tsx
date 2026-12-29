"use client";
import { Bot } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { useAgenteAcceso } from "../useAgenteAcceso";
import { Barra, BOTON_BORDE, Cargando, Fallo, TARJETA, usePanelQuery } from "./comun";
import { Consumo, GUIA_LLAVE } from "./Consumo";
import { Historial } from "./Historial";
import { LoQuePauSabe } from "./LoQuePauSabe";
import { PrimerosPasos } from "./PrimerosPasos";
import { getResumen, type Resumen } from "./panelApi";
import { QuePuedeHacer } from "./QuePuedeHacer";
import { pedirAPau, ponerRanura } from "./ranuraChat";

const PESTANAS = [
  { id: "chat", nombre: "Chat con Pau" },
  { id: "pasos", nombre: "Primeros pasos" },
  { id: "sabe", nombre: "Lo que Pau sabe" },
  { id: "permisos", nombre: "Qué puede hacer" },
  { id: "consumo", nombre: "Consumo y llave de IA" },
  { id: "historial", nombre: "Historial de acciones" },
] as const;

type Pestana = (typeof PESTANAS)[number]["id"];

const ROLES: Record<string, string> = {
  OWNER: "Dueño",
  ADMIN: "Administrador",
  ADMINISTRADOR: "Administrador",
  SUPERADMIN: "Superadministrador",
  VENTAS: "Ventas",
  VENDEDOR: "Ventas",
};

function estadoDe(r: Resumen): { texto: string; variante: "tag" | "success" | "warning" | "error" } {
  if (r.apagada) return { texto: "Pau apagada", variante: "error" };
  if (r.modo.modo === "basica") return { texto: "Pau básica · sin IA", variante: "warning" };
  if (r.modo.modo === "prueba" && r.prueba) {
    const dia = Math.min(r.prueba.dias, Math.max(1, r.prueba.dias - r.prueba.diasRestantes + 1));
    return { texto: `Prueba · día ${dia} de ${r.prueba.dias}`, variante: "tag" };
  }
  if (r.modo.origen === "propia") return { texto: "Pau completa · tu llave", variante: "success" };
  if (r.modo.origen === "creditos") return { texto: "Pau completa · créditos POWIP", variante: "success" };
  return { texto: "Pau completa", variante: "success" };
}

/** Pantalla de la Pau principal. La ve solo quien ya usa Pau (lo decide ms-agente). */
export function PauHub({ inicial = "chat" }: { inicial?: Pestana }) {
  const { acceso, permitido, cargando, fallo, reintentar } = useAgenteAcceso();
  if (cargando) return <Cargando />;
  if (fallo) {
    return (
      <main className="flex-1 p-4 md:p-6">
        <div className="mx-auto max-w-xl">
          <Fallo error={new Error("No pudimos comprobar tu acceso a Pau. Intenta de nuevo en un momento.")} onReintentar={reintentar} />
        </div>
      </main>
    );
  }
  if (!acceso || !permitido) {
    return (
      <main className="flex-1 p-4 md:p-6">
        <p role="alert" className={cn(TARJETA, "mx-auto max-w-xl text-center text-sm")}>
          Tu cuenta no tiene acceso a Pau.
        </p>
      </main>
    );
  }
  return <Contenido inicial={inicial} />;
}

function Contenido({ inicial }: { inicial: Pestana }) {
  const { auth } = useAuth();
  const router = useRouter();
  const pedida = useSearchParams()?.get("tab");
  const pestana: Pestana = PESTANAS.find((p) => p.id === pedida)?.id ?? inicial;
  const resumen = usePanelQuery("resumen", getResumen);
  const datos = resumen.data;

  const ir = (id: Pestana) => router.replace(`/pau?tab=${id}`, { scroll: false });
  const pedir = (texto: string, respuesta?: string) => {
    ir("chat");
    pedirAPau(texto, respuesta);
  };

  const tiendas = (auth?.company?.stores ?? []).map((s) => s.name).filter(Boolean);
  const nombre = [auth?.user?.name, auth?.user?.surname].filter(Boolean).join(" ") || auth?.user?.email || "";
  const rol = datos?.rol ? (ROLES[datos.rol.toUpperCase()] ?? datos.rol) : "";
  const estado = datos ? estadoDe(datos) : null;
  const pendientes: Partial<Record<Pestana, number>> = {
    pasos: datos ? datos.total - datos.hechos : 0,
    sabe: datos?.propuestas ?? 0,
  };

  return (
    <main className="min-w-0 flex-1">
      <div className="mx-auto max-w-[1240px] space-y-3 p-3 md:p-4">
        <header className="flex flex-wrap items-center gap-3 rounded-2xl border bg-primary/10 px-4 py-3 dark:bg-primary/20">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-base font-bold leading-tight text-foreground">Pau · agente de tu negocio</h1>
            <p className="text-xs text-muted-foreground">
              {tiendas.length > 2 ? `${tiendas.slice(0, 2).join(", ")} y ${tiendas.length - 2} más` : tiendas.join(", ")}
              {tiendas.length ? " · " : ""}aprende tu negocio, te guía, consulta y ejecuta
            </p>
          </div>
          {estado ? <Badge variant={estado.variante}>{estado.texto}</Badge> : null}
          <p className="text-xs text-muted-foreground">
            Hablas como <span className="font-medium text-foreground">{nombre}</span>
            {rol ? ` · ${rol}` : ""}
          </p>
        </header>

        <nav aria-label="Secciones de Pau" className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
          {PESTANAS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => ir(p.id)}
              aria-current={pestana === p.id ? "page" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                pestana === p.id ? "bg-background text-primary shadow-sm dark:text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.nombre}
              {pendientes[p.id] ? (
                <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4 text-primary-foreground">{pendientes[p.id]}</span>
              ) : null}
            </button>
          ))}
        </nav>

        {pestana === "chat" ? (
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
            {/* El chat (el mismo del botón flotante) se dibuja aquí. */}
            <div ref={ponerRanura} className="min-w-0" />
            <Lateral resumen={datos} onIr={ir} onPedir={pedir} />
          </div>
        ) : pestana === "pasos" ? (
          <PrimerosPasos onPedir={pedir} onConsumo={() => ir("consumo")} />
        ) : pestana === "sabe" ? (
          <LoQuePauSabe />
        ) : pestana === "permisos" ? (
          <QuePuedeHacer />
        ) : pestana === "consumo" ? (
          <Consumo onGuia={() => pedir(GUIA_LLAVE.pregunta, GUIA_LLAVE.respuesta)} />
        ) : (
          <Historial />
        )}
      </div>
    </main>
  );
}

function Lateral({
  resumen,
  onIr,
  onPedir,
}: {
  resumen?: Resumen;
  onIr: (id: Pestana) => void;
  onPedir: (texto: string) => void;
}) {
  const router = useRouter();
  if (!resumen) return <aside className="hidden xl:block" />;
  const siguiente = resumen.siguiente;
  const usoTexto =
    resumen.modo.modo === "basica"
      ? "Sin IA activa"
      : `${resumen.modo.modo === "prueba" ? "Prueba" : "Este mes"}: ${resumen.porcentaje} % del tope`;
  const hacer = () => {
    if (!siguiente) return;
    if (siguiente.pedir) onPedir(siguiente.pedir);
    else if (siguiente.enlace) router.push(siguiente.enlace);
  };
  return (
    <aside className="hidden space-y-3 xl:block">
      <section className={TARJETA}>
        <h2 className="font-heading text-sm font-bold">Salud del negocio</h2>
        <p className="mt-1 font-heading text-2xl font-bold text-primary dark:text-foreground">
          {resumen.salud}
          <span className="text-sm font-medium text-muted-foreground"> /100</span>
        </p>
        <Barra porcentaje={resumen.salud} etiqueta="Salud del negocio" className="mt-1 [&>div]:bg-primary" />
        <p className="mt-2 text-xs text-muted-foreground">
          {siguiente ? `Siguiente paso: ${siguiente.titulo}` : "Todo configurado."}
        </p>
        <Button type="button" size="sm" className="mt-2" onClick={hacer} disabled={!siguiente || !(siguiente.pedir || siguiente.enlace)}>
          {siguiente ? (siguiente.pedir ? "Hacerlo con Pau" : "Ir a hacerlo") : "Todo configurado"}
        </Button>
      </section>

      <section className={TARJETA}>
        <h2 className="font-heading text-sm font-bold">Uso de IA</h2>
        <Barra porcentaje={resumen.modo.modo === "basica" ? 0 : resumen.porcentaje} etiqueta="Uso de IA" className="mt-2" />
        <p className="mt-1 text-xs text-muted-foreground">{usoTexto}</p>
        <Button type="button" size="sm" variant="outline" className={cn(BOTON_BORDE, "mt-2")} onClick={() => onIr("consumo")}>
          Ver consumo
        </Button>
      </section>

      <section className={TARJETA}>
        <h2 className="font-heading text-sm font-bold">Pau aprendió esta semana</h2>
        {resumen.aprendido.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">Nada nuevo todavía. Cuéntale una regla de tu negocio.</p>
        ) : (
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {resumen.aprendido.map((f) => (
              <li key={f.id}>
                {f.contenido}
                {f.estado === "propuesta" ? " (por aprobar)" : ""}
              </li>
            ))}
          </ul>
        )}
        <Button type="button" size="sm" variant="outline" className={cn(BOTON_BORDE, "mt-2")} onClick={() => onIr("sabe")}>
          Revisar
        </Button>
      </section>
    </aside>
  );
}
