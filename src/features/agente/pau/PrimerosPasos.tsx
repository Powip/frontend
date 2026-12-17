"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Circle, HelpCircle, Loader2, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { mensajeDeError } from "../agenteApi";
import { storeIdsDe } from "../conversacion";
import { Barra, BOTON_BORDE, Cargando, Encabezado, Fallo, soles, TARJETA, usePanelQuery } from "./comun";
import { getCobrar, getPasos, getResumen, marcarPasos, type Paso, type Pasos } from "./panelApi";

/** Los tres días de la prueba y los pasos de cada uno. */
const DIAS = [
  { titulo: "Día 1 · Tu negocio", pasos: ["empresa", "tiendas", "productos"] },
  { titulo: "Día 2 · Cómo vendes", pasos: ["courier", "pago", "equipo", "sunat"] },
  { titulo: "Día 3 · En marcha", pasos: ["pedido", "despacho", "ia"] },
];

/** Marcas para quien no necesita ese paso. */
const MARCA: Record<string, { clave: keyof Pasos["marcas"]; texto: string }> = {
  equipo: { clave: "trabajoSolo", texto: "Trabajo sin equipo" },
  sunat: { clave: "sinSunat", texto: "No emito comprobantes desde Powip" },
};

export function PrimerosPasos({
  onPedir,
  onConsumo,
}: {
  onPedir: (texto: string) => void;
  onConsumo: () => void;
}) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const tiendas = storeIdsDe(auth?.company?.stores);
  const pasos = usePanelQuery("pasos", () => getPasos());
  const resumen = usePanelQuery("resumen", getResumen);
  const cobrar = usePanelQuery("cobrar", () => getCobrar(tiendas), { enabled: tiendas.length > 0 });
  const [ocupado, setOcupado] = useState<"" | "actualizar" | keyof Pasos["marcas"]>("");

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ["pau-panel"] });

  const actualizar = async () => {
    setOcupado("actualizar");
    try {
      await getPasos(true);
      await refrescar();
    } catch (error) {
      toast.error(mensajeDeError(error));
    } finally {
      setOcupado("");
    }
  };

  const marcar = async (clave: keyof Pasos["marcas"], valor: boolean) => {
    setOcupado(clave);
    try {
      await marcarPasos({ [clave]: valor });
      await refrescar();
    } catch (error) {
      toast.error(mensajeDeError(error));
    } finally {
      setOcupado("");
    }
  };

  if (pasos.isError) return <Fallo error={pasos.error} onReintentar={() => void pasos.refetch()} />;
  if (!pasos.data) return <Cargando texto="Revisando tu configuración…" />;

  const datos = pasos.data;
  const prueba = resumen.data?.modo.modo === "prueba" ? resumen.data.prueba : null;
  const diaActual = prueba ? Math.min(prueba.dias, Math.max(1, prueba.dias - prueba.diasRestantes + 1)) : null;
  const porId = new Map(datos.pasos.map((p) => [p.id, p]));
  const cobro = cobrar.data?.porCobrar;

  return (
    <div className="space-y-3">
      <section className={TARJETA}>
        <Encabezado
          titulo={prueba ? `Tu prueba de ${prueba.dias} días con Pau` : "Primeros pasos con Pau"}
          detalle="La calcula POWIP con tu configuración real. Funciona sin IA."
        >
          <div className="flex items-center gap-2">
            <Badge variant="tag">{datos.listo} % listo</Badge>
            <Button type="button" size="sm" variant="outline" className={BOTON_BORDE} onClick={() => void actualizar()} disabled={ocupado !== ""}>
              {ocupado === "actualizar" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              )}
              Volver a revisar
            </Button>
          </div>
        </Encabezado>
        <Barra porcentaje={datos.listo} etiqueta="Avance de la lista de activación" className="mt-3" />

        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {DIAS.map((dia, indice) => {
            const delDia = dia.pasos.map((id) => porId.get(id)).filter((p): p is Paso => Boolean(p));
            const hechos = delDia.filter((p) => p.estado === "hecho").length;
            const hoy = diaActual === indice + 1;
            return (
              <div key={dia.titulo} className={cn("rounded-xl border p-3", hoy && "border-primary ring-1 ring-primary/30")}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-heading text-sm font-bold">{dia.titulo}</h3>
                  <span className="text-xs text-muted-foreground">
                    {hoy ? "Hoy · " : ""}
                    {hechos} de {delDia.length}
                  </span>
                </div>
                <ul className="mt-2 space-y-3">
                  {delDia.map((paso) => (
                    <FilaPaso
                      key={paso.id}
                      paso={paso}
                      marcas={datos.marcas}
                      puedeMarcar={datos.puedeMarcar}
                      ocupado={ocupado !== ""}
                      onMarcar={marcar}
                      onPedir={onPedir}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className={TARJETA}>
        <Encabezado titulo="Lo logrado con Pau" />
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <Cifra titulo="Pasos configurados" valor={`${datos.hechos} de ${datos.total}`} />
          <Cifra titulo="Preguntas respondidas" valor={resumen.data ? String(resumen.data.logrado.preguntas) : "…"} />
          <Cifra
            titulo="Detectó por cobrar (30 días)"
            valor={cobrar.isLoading ? "…" : cobro ? soles(cobro.total) : "Sin dato"}
            detalle={cobro ? `${cobro.pedidos} ${cobro.pedidos === 1 ? "pedido" : "pedidos"}` : undefined}
          />
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Lo que Pau aprendió de tu negocio se queda en POWIP, aunque cambies de llave o de proveedor de IA.
        </p>
        <Button type="button" size="sm" className="mt-3" onClick={onConsumo}>
          Conectar llave de IA o comprar créditos
        </Button>
      </section>
    </div>
  );
}

function Cifra({ titulo, valor, detalle }: { titulo: string; valor: string; detalle?: string }) {
  return (
    <div className="rounded-xl border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className="font-heading text-lg font-bold text-foreground">{valor}</dd>
      {detalle ? <dd className="text-xs text-muted-foreground">{detalle}</dd> : null}
    </div>
  );
}

function FilaPaso({
  paso,
  marcas,
  puedeMarcar,
  ocupado,
  onMarcar,
  onPedir,
}: {
  paso: Paso;
  marcas: Pasos["marcas"];
  puedeMarcar: boolean;
  ocupado: boolean;
  onMarcar: (clave: keyof Pasos["marcas"], valor: boolean) => void;
  onPedir: (texto: string) => void;
}) {
  const hecho = paso.estado === "hecho";
  const marca = MARCA[paso.id];
  const Icono = hecho ? Check : paso.estado === "sin_comprobar" ? HelpCircle : Circle;
  const idMarca = `marca-${paso.id}`;
  return (
    <li className="flex gap-2" data-testid={`paso-${paso.id}`}>
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
          hecho ? "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300" : "bg-muted text-muted-foreground",
        )}
      >
        <Icono className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-5">
          {paso.titulo}
          <span className="sr-only">{hecho ? " (hecho)" : paso.estado === "sin_comprobar" ? " (sin comprobar)" : " (pendiente)"}</span>
        </p>
        <p className="text-xs text-muted-foreground">{paso.detalle}</p>
        {!hecho && (paso.enlace || paso.pedir) ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {paso.pedir ? (
              <Button type="button" size="sm" className="h-7 px-2 text-xs" onClick={() => onPedir(paso.pedir)}>
                <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" />
                Hacerlo con Pau
              </Button>
            ) : null}
            {paso.enlace ? (
              <Button asChild size="sm" variant="outline" className={cn(BOTON_BORDE, "h-7 px-2 text-xs")}>
                <Link href={paso.enlace}>Ir a la pantalla</Link>
              </Button>
            ) : null}
          </div>
        ) : null}
        {marca && puedeMarcar && (!hecho || marcas[marca.clave]) ? (
          <div className="mt-1.5 flex items-center gap-2">
            <Checkbox
              id={idMarca}
              checked={marcas[marca.clave]}
              disabled={ocupado}
              onCheckedChange={(valor) => onMarcar(marca.clave, valor === true)}
            />
            <label htmlFor={idMarca} className="text-xs text-muted-foreground">
              {marca.texto}
            </label>
          </div>
        ) : null}
      </div>
    </li>
  );
}
