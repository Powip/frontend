"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mensajeDeError } from "../agenteApi";
import { ClaveAgente } from "../ClaveAgente";
import { Barra, BOTON_BORDE, Cargando, Encabezado, Fallo, soles, TARJETA, usePanelQuery } from "./comun";
import { comprarCreditos, type Consumo as DatosConsumo, fijarTope, getConsumo, type NivelTope, type Paquete } from "./panelApi";

const ESTADOS = [
  {
    modo: "prueba",
    nombre: "Prueba",
    texto: "POWIP paga la IA con tope.",
  },
  {
    modo: "completa",
    nombre: "Pau completa",
    texto: "Con tu llave de IA o créditos POWIP. Todo, según tu plan y permisos.",
  },
  {
    modo: "basica",
    nombre: "Pau básica",
    texto: "Sin llave ni créditos. Resumen con tus datos, fichas aprobadas y guía. Sin conversación libre.",
  },
] as const;

const NIVELES: { id: NivelTope; nombre: string }[] = [
  { id: "bajo", nombre: "Bajo" },
  { id: "medio", nombre: "Medio" },
  { id: "alto", nombre: "Alto" },
];

export const GUIA_LLAVE = {
  pregunta: "Guíame paso a paso para conectar mi llave de IA",
  respuesta: [
    "Son 4 pasos:",
    "1. Crea una cuenta en tu proveedor de IA (Claude, OpenAI o Gemini).",
    "2. Pon un medio de pago y un tope de gasto mensual en esa cuenta.",
    "3. Crea una llave (API key) y cópiala.",
    "4. Pégala en la pestaña «Consumo y llave de IA» y toca «Probar y guardar».",
    "Si prefieres no hacerlo, puedes comprar créditos POWIP en soles.",
  ].join("\n"),
};

export function Consumo({ onGuia }: { onGuia: () => void }) {
  const queryClient = useQueryClient();
  const consulta = usePanelQuery("consumo", getConsumo);
  const [elegido, setElegido] = useState<Paquete | null>(null);
  const [ocupado, setOcupado] = useState<"" | "compra" | NivelTope>("");
  const [error, setError] = useState("");

  if (consulta.isError) return <Fallo error={consulta.error} onReintentar={() => void consulta.refetch()} />;
  if (!consulta.data) return <Cargando />;
  const datos: DatosConsumo = consulta.data;

  const refrescar = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["pau-panel"] }),
      queryClient.invalidateQueries({ queryKey: ["agente-acceso"] }),
    ]);

  const comprar = async () => {
    if (!elegido || ocupado) return;
    setOcupado("compra");
    setError("");
    try {
      await comprarCreditos(elegido.id);
      toast.success(`Créditos POWIP ${elegido.nombre} contratados.`);
      setElegido(null);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      await refrescar();
      setOcupado("");
    }
  };

  const cambiarTope = async (nivel: NivelTope) => {
    if (ocupado || nivel === datos.nivel) return;
    setOcupado(nivel);
    try {
      await fijarTope(nivel);
      toast.success("Tope actualizado.");
    } catch (err) {
      toast.error(mensajeDeError(err));
    } finally {
      await refrescar();
      setOcupado("");
    }
  };

  const conectada = datos.modo.origen === "propia" && !datos.faltaModelo;

  return (
    <div className="space-y-3">
      <section className={TARJETA}>
        <Encabezado titulo="Estado de Pau" />
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {ESTADOS.map((estado) => {
            const actual = datos.modo.modo === estado.modo;
            return (
              <li
                key={estado.modo}
                aria-current={actual ? "true" : undefined}
                className={cn("rounded-xl border p-3", actual && "border-primary bg-primary/5 ring-1 ring-primary/30 dark:bg-primary/15")}
              >
                <p className="flex items-center justify-between gap-2 font-heading text-sm font-bold">
                  {estado.nombre}
                  {actual ? <Badge variant="tag">Tu estado</Badge> : null}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {estado.modo === "prueba" && datos.prueba ? `${datos.prueba.dias} días. ` : ""}
                  {estado.texto}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid items-start gap-3 xl:grid-cols-2">
        <section className={TARJETA}>
          <Encabezado titulo="Tu llave de IA" detalle="Se guarda cifrada y nunca se muestra. Tus datos viajan al proveedor de IA bajo tu propia cuenta.">
            <Badge variant={conectada ? "success" : "warning"}>
              {conectada ? "Conectada" : datos.modo.origen === "propia" ? "Falta elegir el modelo" : "Sin conectar"}
            </Badge>
          </Encabezado>
          <Button type="button" size="sm" variant="outline" className={cn(BOTON_BORDE, "mt-3")} onClick={onGuia}>
            <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Pau me guía paso a paso
          </Button>
          <div className="mt-3">
            <ClaveAgente incrustada />
          </div>
        </section>

        <section className={TARJETA} data-testid="creditos">
          <Encabezado titulo="Créditos POWIP" detalle="Sin tarjeta en dólares: pagas en soles dentro de tu plan." />
          <ul className="mt-3 space-y-2">
            {datos.paquetes.map((paquete) => (
              <li key={paquete.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3" data-testid={`paquete-${paquete.id}`}>
                <div className="min-w-0">
                  <p className="font-heading text-sm font-bold">Paquete {paquete.nombre}</p>
                  <p className="text-xs text-muted-foreground">{paquete.incluye}</p>
                  {paquete.motivo ? <p className="mt-1 text-xs text-muted-foreground">{paquete.motivo}</p> : null}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium">
                    {paquete.precio === null ? "Precio por definir" : `${soles(paquete.precio, paquete.moneda)} al mes`}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!paquete.comprable || ocupado !== ""}
                    onClick={() => {
                      setError("");
                      setElegido(paquete);
                    }}
                  >
                    Comprar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={TARJETA}>
        <Encabezado titulo="Consumo y topes" detalle="Avisamos al 80 %. Al llegar al tope, Pau pasa a básica hasta el siguiente periodo." />
        <div className="mt-3 flex items-center justify-between text-sm">
          <span>{datos.modo.modo === "prueba" ? "Uso de la prueba" : "Uso de este mes"}</span>
          <span className="font-medium">{datos.porcentaje} %</span>
        </div>
        <Barra porcentaje={datos.porcentaje} etiqueta="Uso del tope de IA" className="mt-1" />
        {datos.porcentaje >= 100 ? (
          <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-200">
            Se alcanzó el tope de uso. Pau pasó a básica.
          </p>
        ) : datos.aviso80 ? (
          <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Llegaste al 80 % del tope. Pau seguirá funcionando hasta el 100 %.
          </p>
        ) : null}
        <p className="mt-2 text-xs text-muted-foreground">
          {datos.uso.preguntasHoy} preguntas hoy de {datos.tope.preguntasDia} · {datos.uso.preguntasMes} este mes
          {datos.modo.origen === "propia"
            ? ` · costo estimado US$ ${datos.uso.costoMesUsd.toFixed(2)} de US$ ${datos.tope.usdMes}`
            : ""}
        </p>
        {datos.limiteDia ? (
          <div className="mt-3" data-testid="limite-dia">
            <div className="flex items-center justify-between text-sm">
              <span>Límite de hoy</span>
              <span className="font-medium">
                Hoy llevas US$ {datos.limiteDia.gastadoUsd.toFixed(2)} de US$ {datos.limiteDia.usd.toFixed(2)}
              </span>
            </div>
            <Barra porcentaje={datos.limiteDia.porcentaje} etiqueta="Uso del límite de hoy" className="mt-1" />
            {datos.limiteDia.lleno ? (
              <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-200">
                Llegaste al límite de hoy; vuelve mañana. Pau sigue en modo básico hasta que empiece el día (hora de Lima).
              </p>
            ) : datos.limiteDia.aviso80 ? (
              <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                Llevas el 80 % del límite de hoy. Al llegar al 100 % Pau seguirá sin IA hasta mañana.
              </p>
            ) : null}
          </div>
        ) : null}

        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Tope diario y mensual</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {NIVELES.map((nivel) => (
              <button
                key={nivel.id}
                type="button"
                aria-pressed={datos.nivel === nivel.id}
                disabled={!datos.puedeCambiarTope || ocupado !== ""}
                onClick={() => void cambiarTope(nivel.id)}
                className={cn(
                  "rounded-xl border p-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  datos.nivel === nivel.id ? "border-primary bg-primary/10 dark:bg-primary/25" : "hover:bg-primary/5",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {ocupado === nivel.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  {nivel.nombre}
                </span>
                <span className="text-muted-foreground">
                  {datos.niveles[nivel.id].preguntasDia} preguntas al día · US$ {datos.niveles[nivel.id].usdMes} al mes
                </span>
              </button>
            ))}
          </div>
          {!datos.puedeCambiarTope ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {datos.esAdmin ? "El tope se elige cuando usas tu propia llave de IA." : "Solo el dueño o un administrador cambia el tope."}
            </p>
          ) : null}
        </fieldset>

        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2 font-medium">Uso por tipo</th>
                <th scope="col" className="px-2 py-2 font-medium">Modelo</th>
                <th scope="col" className="px-2 py-2 font-medium">Preguntas del mes</th>
                <th scope="col" className="px-2 py-2 font-medium">% del consumo</th>
              </tr>
            </thead>
            <tbody>
              {datos.porTipo.map((fila) => (
                <tr key={fila.uso} className="border-t">
                  <th scope="row" className="px-2 py-2 font-medium">{fila.uso}</th>
                  <td className="px-2 py-2 text-muted-foreground">{fila.modelo}</td>
                  <td className="px-2 py-2">{fila.preguntas}</td>
                  <td className="px-2 py-2">{fila.porcentaje} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AlertDialog open={elegido !== null} onOpenChange={(abierto) => !abierto && ocupado === "" && setElegido(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Comprar créditos {elegido?.nombre}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm text-muted-foreground">
                <p>Se agregará a tu próxima factura de POWIP:</p>
                <p className="font-medium text-foreground">
                  Paquete {elegido?.nombre} · {elegido?.precio != null ? `${soles(elegido.precio, elegido.moneda)} al mes` : ""}
                </p>
                <p>Pago con la tarjeta registrada en Flow.</p>
                <p>Pau pasa a completa al confirmar.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado !== ""}>Cancelar</AlertDialogCancel>
            <Button type="button" onClick={() => void comprar()} disabled={ocupado !== ""}>
              {ocupado === "compra" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Confirmar compra
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
