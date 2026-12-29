"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { mensajeDeError } from "../agenteApi";
import { BOTON_BORDE, Cargando, Encabezado, Fallo, TARJETA, usePanelQuery } from "./comun";
import { aprobarFicha, borrarFicha, crearFicha, type DatosFicha, editarFicha, type Ficha, type Fichas, getFichas } from "./panelApi";

const MAXIMO = 600;

type Edicion = DatosFicha & { ficha: Ficha | null };

export function LoQuePauSabe() {
  const queryClient = useQueryClient();
  const consulta = usePanelQuery("fichas", getFichas);
  const [filtro, setFiltro] = useState("todas");
  const [soloSinIa, setSoloSinIa] = useState(false);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");

  if (consulta.isError) return <Fallo error={consulta.error} onReintentar={() => void consulta.refetch()} />;
  if (!consulta.data) return <Cargando />;

  const datos: Fichas = consulta.data;
  const propuestas = datos.fichas.filter((f) => f.estado === "propuesta").length;
  const visibles = datos.fichas.filter(
    (f) =>
      (filtro === "todas" || (filtro === "propuestas" ? f.estado === "propuesta" : f.categoria === filtro)) &&
      (!soloSinIa || f.sinIa),
  );
  const filtros = [
    { id: "todas", nombre: "Todas" },
    { id: "propuestas", nombre: `Propuestas (${propuestas})` },
    ...datos.categorias,
  ];
  const sinCorregir = (contenido: string) => contenido.includes(datos.huecoCorreccion);

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ["pau-panel"] });
  const hacer = async (id: string, accion: () => Promise<unknown>, aviso: string) => {
    if (ocupado) return;
    setOcupado(id);
    try {
      await accion();
      toast.success(aviso);
      await refrescar();
    } catch (err) {
      toast.error(mensajeDeError(err));
      await refrescar();
    } finally {
      setOcupado("");
    }
  };

  const abrir = (ficha: Ficha | null) => {
    setError("");
    setEdicion({
      ficha,
      categoria: ficha?.categoria ?? (datos.categorias.some((c) => c.id === filtro) ? filtro : "faq"),
      contenido: ficha?.contenido ?? "",
      sinIa: ficha?.sinIa ?? false,
    });
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!edicion || ocupado) return;
    const { ficha, ...campos } = edicion;
    if (!campos.contenido.trim()) {
      setError("Escribe el contenido.");
      return;
    }
    setOcupado("guardar");
    setError("");
    try {
      if (ficha) await editarFicha(ficha.id, campos);
      else await crearFicha(campos);
      toast.success(ficha?.estado === "aprobada" ? "Ficha guardada." : "Ficha aprobada: Pau ya la usa.");
      setEdicion(null);
      await refrescar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado("");
    }
  };

  return (
    <section className={TARJETA}>
      <Encabezado
        titulo="Lo que Pau sabe de tu negocio"
        detalle="Matriz de aprendizaje: Pau propone, tú apruebas. Solo usa fichas aprobadas. Se guarda en POWIP, no en la IA."
      >
        <Button
          type="button"
          size="sm"
          onClick={() => abrir(null)}
          disabled={!datos.puedeGestionar}
          title={datos.puedeGestionar ? undefined : "Solo el dueño o un administrador agrega fichas"}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Agregar ficha
        </Button>
      </Encabezado>
      {!datos.puedeGestionar ? (
        <p className="mt-2 text-xs text-muted-foreground">Solo el dueño o un administrador aprueba, edita, borra o agrega fichas.</p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {filtros.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFiltro(f.id)}
            aria-pressed={filtro === f.id}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              filtro === f.id ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-primary/5",
            )}
          >
            {f.nombre}
          </button>
        ))}
        <label htmlFor="solo-sin-ia" className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <Switch id="solo-sin-ia" checked={soloSinIa} onCheckedChange={setSoloSinIa} />
          Solo lo que funciona sin IA
        </label>
      </div>

      {visibles.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No hay fichas en este filtro.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibles.map((f) => {
            const propuesta = f.estado === "propuesta";
            return (
              <li
                key={f.id}
                data-testid="ficha"
                className={cn("flex flex-col gap-2 rounded-xl border p-3", propuesta && "border-dashed border-primary/60 bg-primary/5")}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="tag">{f.nombreCategoria}</Badge>
                  <Badge variant={f.sinIa ? "success" : "secondary"}>{f.sinIa ? "Sin IA ✓" : "Necesita IA"}</Badge>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">{f.contenido}</p>
                <p className="mt-auto text-xs text-muted-foreground">
                  {propuesta ? "Pau propone · " : ""}Fuente: {f.fuente}
                  {f.aprobadaPor ? ` · aprobada por ${f.aprobadaPor}` : ""}
                </p>
                {datos.puedeGestionar ? (
                  <div className="flex flex-wrap gap-1.5">
                    {propuesta ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        disabled={ocupado !== ""}
                        onClick={() =>
                          sinCorregir(f.contenido)
                            ? abrir(f)
                            : void hacer(f.id, () => aprobarFicha(f.id), "Ficha aprobada: Pau ya la usa.")
                        }
                      >
                        {ocupado === f.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                        {sinCorregir(f.contenido) ? "Completar y aprobar" : "Aprobar"}
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" className={cn(BOTON_BORDE, "h-7 px-2 text-xs")} disabled={ocupado !== ""} onClick={() => abrir(f)}>
                      Editar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs text-red-600 dark:text-red-400"
                      disabled={ocupado !== ""}
                      onClick={() =>
                        void hacer(f.id, () => borrarFicha(f.id), propuesta ? "Propuesta descartada." : "Ficha borrada: Pau ya no la usa.")
                      }
                    >
                      {propuesta ? "Descartar" : "Borrar"}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={edicion !== null} onOpenChange={(abierto) => !abierto && setEdicion(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{edicion?.ficha ? "Editar ficha" : "Nueva ficha"}</DialogTitle>
            <DialogDescription>Pau usará esta ficha en sus respuestas y acciones.</DialogDescription>
          </DialogHeader>
          {edicion ? (
            <form onSubmit={guardar} className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="ficha-categoria" className="block text-sm font-medium">
                  Categoría
                </label>
                <select
                  id="ficha-categoria"
                  value={edicion.categoria}
                  onChange={(e) => setEdicion({ ...edicion, categoria: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {datos.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ficha-contenido" className="block text-sm font-medium">
                  Contenido
                </label>
                <Textarea
                  id="ficha-contenido"
                  rows={4}
                  maxLength={MAXIMO}
                  value={edicion.contenido}
                  onChange={(e) => setEdicion({ ...edicion, contenido: e.target.value })}
                />
                <p className="text-right text-xs text-muted-foreground">
                  {edicion.contenido.length} de {MAXIMO}
                </p>
              </div>
              <label htmlFor="ficha-sin-ia" className="flex items-center gap-2 text-sm">
                <Switch id="ficha-sin-ia" checked={edicion.sinIa} onCheckedChange={(sinIa) => setEdicion({ ...edicion, sinIa })} />
                Usar también sin IA (respuesta, regla o plantilla)
              </label>
              {error ? (
                <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              ) : null}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdicion(null)} disabled={ocupado !== ""}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={ocupado !== ""}>
                  {ocupado === "guardar" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  {edicion.ficha?.estado === "aprobada" ? "Guardar" : "Guardar y aprobar"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
