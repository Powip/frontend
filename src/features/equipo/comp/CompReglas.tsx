"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  getCompReglas,
  getPedidosPrueba,
  guardarCompReglas,
  marcarPedidoPrueba,
  type ReglasEmpresa,
} from "@/services/equipoCompService";
import { errorTexto, Seccion, usePersonasEmpresa, Vacio } from "../EquipoUi";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { Monto, Nota, NumInput, selectClase } from "./CompUi";
import { soles } from "./compFormat";

/** Reglas generales de comisiones: aplican a todo el equipo (spec Comisiones v2, sección 9). */
export function CompReglas({ soloLectura = false }: { soloLectura?: boolean }) {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const personas = usePersonasEmpresa();
  const q = useQuery({ queryKey: COMP_KEYS.reglas, queryFn: getCompReglas });
  const [g, setG] = useState<ReglasEmpresa | null>(null);
  useEffect(() => {
    if (q.data) setG(structuredClone(q.data));
  }, [q.data]);

  const guardar = useMutation({
    mutationFn: (r: ReglasEmpresa) => guardarCompReglas(r),
    onSuccess: () => {
      toast.success("Reglas generales guardadas");
      qc.invalidateQueries({ queryKey: ["equipo", "comp"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudieron guardar las reglas.")),
  });

  if (q.isLoading || op.isLoading || !g) {
    if (q.isError) return <Vacio texto={errorTexto(q.error, "No se pudieron leer las reglas.")} />;
    return <Skeleton className="h-96 w-full rounded-xl" />;
  }
  const set = (fn: (x: ReglasEmpresa) => void) =>
    setG((prev) => {
      const x = structuredClone(prev as ReglasEmpresa);
      fn(x);
      return x;
    });
  const sw = (on: boolean, fn: (x: ReglasEmpresa, v: boolean) => void, label: string) => (
    <Switch aria-label={label} checked={on} onCheckedChange={(v) => set((x) => fn(x, v))} />
  );
  const sucio = JSON.stringify(g) !== JSON.stringify(q.data);

  return (
    <div className="space-y-4">
      <Nota tono="blue">
        Estas reglas aplican a <b>todos los colaboradores</b> y resuelven los casos que en un Excel
        se discuten a mano cada fin de mes. Cada colaborador puede tener además sus propias
        condiciones. Los cambios valen para el mes abierto y los meses aún no aprobados; lo ya
        aprobado no cambia.
        {soloLectura && (
          <>
            {" "}
            <b>Solo lectura:</b> las reglas las cambia el administrador.
          </>
        )}
      </Nota>
      <fieldset disabled={soloLectura} className="m-0 min-w-0 border-0 p-0">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Bloque
              n={1}
              titulo="Qué pedido cuenta y en qué mes"
              detalle="Los pedidos COD se venden un mes y se entregan otro."
            >
              <Fila
                titulo="Un pedido cuenta en el mes de…"
                detalle="Si se vende el 29 nov y se entrega el 3 dic, entra en diciembre."
              >
                <Sel
                  value={g.mes}
                  onChange={(v) =>
                    set((x) => {
                      x.mes = v as ReglasEmpresa["mes"];
                    })
                  }
                  opciones={[
                    ["entrega", "su entrega"],
                    ["venta", "su venta"],
                    ["confirmacion", "su confirmación"],
                  ]}
                />
              </Fila>
              <Fila
                titulo="Pedidos en ruta al cierre"
                detalle="Lo que aún no se entrega el último día del mes."
              >
                <Sel
                  value={g.transito}
                  onChange={(v) =>
                    set((x) => {
                      x.transito = v as ReglasEmpresa["transito"];
                    })
                  }
                  opciones={[
                    ["siguiente", "se pagan el mes siguiente"],
                    ["nunca", "no se pagan"],
                  ]}
                />
              </Fila>
              <Fila
                titulo="Courier: pagar solo entregas liquidadas"
                detalle="No se paga la entrega hasta que el courier deposite lo cobrado."
              >
                {sw(
                  g.liquidado,
                  (x, v) => {
                    x.liquidado = v;
                  },
                  "Solo entregas liquidadas",
                )}
              </Fila>
            </Bloque>
            <Bloque
              n={2}
              titulo="Cómo se mide la facturación"
              detalle="Para que «ventas» signifique lo mismo para todos."
            >
              <Fila titulo="Sin IGV" detalle="La facturación se calcula sin el 18% de IGV.">
                {sw(
                  g.sinIgv,
                  (x, v) => {
                    x.sinIgv = v;
                  },
                  "Sin IGV",
                )}
              </Fila>
              <Fila
                titulo="Sin costo de envío"
                detalle="El envío cobrado al cliente no suma como venta."
              >
                {sw(
                  g.sinEnvio,
                  (x, v) => {
                    x.sinEnvio = v;
                  },
                  "Sin costo de envío",
                )}
              </Fila>
              <Fila
                titulo="Neta de descuentos"
                detalle="Si la vendedora regala descuento, la venta cuenta por lo que realmente se cobró."
              >
                {sw(
                  g.netoDesc,
                  (x, v) => {
                    x.netoDesc = v;
                  },
                  "Neta de descuentos",
                )}
              </Fila>
            </Bloque>
            <Bloque
              n={3}
              titulo="Pedidos que no cuentan"
              detalle="No suman a comisiones ni a metas. Los anulados nunca cuentan."
            >
              {(
                [
                  ["prueba", "Pedidos de prueba", "Los que marques abajo con su código."],
                  ["cancelados", "Cancelados antes de despachar", undefined],
                  [
                    "duplicados",
                    "Duplicados (mismo cliente, mismo producto, mismo día)",
                    "También los marcados «duplicado» en Gestión CC. Cuenta solo el primero.",
                  ],
                  ["canje", "Canjes con influencers o regalos (100% de descuento)", undefined],
                  ["cambio", "Cambios de talla o producto (no son venta nueva)", undefined],
                  ["reprog", "Reprogramaciones: una segunda visita no es otra entrega", undefined],
                ] as const
              ).map(([k, l, detalle]) => (
                <Fragment key={k}>
                  <Fila titulo={l} detalle={detalle}>
                    {sw(
                      g.excluir[k],
                      (x, v) => {
                        x.excluir[k] = v;
                      },
                      l,
                    )}
                  </Fila>
                  {k === "prueba" && <PedidosPrueba soloLectura={soloLectura} />}
                </Fragment>
              ))}
            </Bloque>
            <Bloque
              n={4}
              titulo="A quién se le atribuye el pedido"
              detalle="Cuando más de una persona toca el mismo pedido."
            >
              <Fila
                titulo="La venta"
                detalle="Asignada: quien tiene el pedido en Gestión CC. Cupón: el código de cada vendedora en Config. colaboradores. Si no hay, cuenta la vendedora del pedido."
              >
                <Sel
                  value={g.atrib.venta}
                  onChange={(v) =>
                    set((x) => {
                      x.atrib.venta = v as ReglasEmpresa["atrib"]["venta"];
                    })
                  }
                  opciones={[
                    ["registro", "a la vendedora del pedido"],
                    ["asignado", "a la vendedora asignada al chat"],
                    ["cupon", "al código de vendedora del cupón"],
                  ]}
                />
              </Fila>
              <Fila titulo="La confirmación COD">
                <Sel
                  value={g.atrib.conf}
                  onChange={(v) =>
                    set((x) => {
                      x.atrib.conf = v as ReglasEmpresa["atrib"]["conf"];
                    })
                  }
                  opciones={[
                    ["confirmo", "a quien confirmó en Gestión CC"],
                    ["vendedora", "a la vendedora del pedido"],
                  ]}
                />
              </Fila>
              <Fila titulo="El upsell">
                <Sel
                  value={g.atrib.upsell}
                  onChange={(v) =>
                    set((x) => {
                      x.atrib.upsell = v as ReglasEmpresa["atrib"]["upsell"];
                    })
                  }
                  opciones={[
                    ["agrego", "a quien lo agregó"],
                    ["vendedora", "a la vendedora del pedido"],
                  ]}
                />
              </Fila>
              <Fila
                titulo="Pedido reasignado (vendedora sale o se pasa el chat)"
                detalle="Si se cambia la vendedora del pedido. Con 50% / 50% cada una suma la mitad de la venta, los pedidos y las unidades."
              >
                <Sel
                  value={g.atrib.reasig}
                  onChange={(v) =>
                    set((x) => {
                      x.atrib.reasig = v as ReglasEmpresa["atrib"]["reasig"];
                    })
                  }
                  opciones={[
                    ["original", "queda con la primera"],
                    ["final", "pasa a quien cerró"],
                    ["mitad", "50% / 50%"],
                  ]}
                />
              </Fila>
            </Bloque>
          </div>
          <div className="space-y-4">
            <Bloque
              n={5}
              titulo="Devoluciones y reversiones"
              detalle="Cuando el dinero ya se pagó y el pedido vuelve."
            >
              <Fila
                titulo="Descontar devoluciones de pedidos ya pagados"
                detalle="Se descuentan en la siguiente liquidación."
              >
                {sw(
                  g.devolDesc,
                  (x, v) => {
                    x.devolDesc = v;
                  },
                  "Descontar devoluciones",
                )}
              </Fila>
              <Fila
                titulo="Ventana"
                detalle="Devoluciones dentro de estos días después de la entrega."
              >
                <span className="flex items-center gap-1 text-xs">
                  <NumInput
                    ariaLabel="Días de ventana"
                    value={g.devolDias}
                    onChange={(v) =>
                      set((x) => {
                        x.devolDias = v;
                      })
                    }
                    className="w-16"
                  />{" "}
                  días
                </span>
              </Fila>
              <Fila
                titulo="Upsell revertido"
                detalle="Si el cliente rechaza solo el adicional, no se paga ese upsell."
              >
                {sw(
                  g.upsellRev,
                  (x, v) => {
                    x.upsellRev = v;
                  },
                  "Upsell revertido",
                )}
              </Fila>
            </Bloque>
            <Bloque
              n={6}
              titulo="Rechazos: ¿de quién es la culpa?"
              detalle="Solo los motivos marcados cuentan contra el courier. El resto es del cliente o de ventas."
            >
              {(op.data?.motivosRechazo ?? []).map((m) => (
                <Fila key={m.id} titulo={m.label}>
                  {sw(
                    g.motivosCuentan.includes(m.id),
                    (x, v) => {
                      x.motivosCuentan = v
                        ? [...x.motivosCuentan, m.id]
                        : x.motivosCuentan.filter((y) => y !== m.id);
                    },
                    m.label,
                  )}
                </Fila>
              ))}
            </Bloque>
            <Bloque
              n={7}
              titulo="Ingresos, salidas, vacaciones y descansos"
              detalle="Para no castigar a quien no estuvo todo el mes."
            >
              <Fila
                titulo="Prorratear por días"
                detalle="Metas de cantidad, tramos de volumen y básico según días trabajados."
              >
                {sw(
                  g.prorrateo,
                  (x, v) => {
                    x.prorrateo = v;
                  },
                  "Prorratear por días",
                )}
              </Fila>
              <Fila titulo="Días laborables del mes">
                <NumInput
                  ariaLabel="Días laborables"
                  value={g.lab}
                  onChange={(v) =>
                    set((x) => {
                      x.lab = v;
                    })
                  }
                  className="w-16"
                />
              </Fila>
              <Fila
                titulo="Vacaciones y descanso médico bajan la meta"
                detalle="Las faltas justificadas por estos motivos no cuentan como faltas."
              >
                {sw(
                  g.ausMeta,
                  (x, v) => {
                    x.ausMeta = v;
                  },
                  "Vacaciones bajan la meta",
                )}
              </Fila>
              <Fila
                titulo="Al cerrar el mes, las metas del mes siguiente…"
                detalle="Si no publicaste metas nuevas a tiempo."
              >
                <Sel
                  value={g.renovacion}
                  onChange={(v) =>
                    set((x) => {
                      x.renovacion = v as ReglasEmpresa["renovacion"];
                    })
                  }
                  opciones={[
                    ["copiar", "se copian las del mes que cierra (renovación automática)"],
                    ["esperar", "quedan sin meta hasta que las publiques"],
                  ]}
                />
              </Fila>
              <Fila
                titulo="Planificar metas del próximo mes desde el día"
                detalle="Se habilita Config. colaboradores › Metas por mes."
              >
                <NumInput
                  ariaLabel="Día para planificar metas"
                  value={g.planDesde}
                  onChange={(v) =>
                    set((x) => {
                      x.planDesde = v;
                    })
                  }
                  className="w-16"
                />
              </Fila>
              <Fila
                titulo="Metas bloqueadas desde el día"
                detalle="Después de esta fecha cambiar una meta del mes en curso pide un motivo (queda en historial)."
              >
                <NumInput
                  ariaLabel="Día de bloqueo"
                  value={g.bloqueoMeta}
                  onChange={(v) =>
                    set((x) => {
                      x.bloqueoMeta = v;
                    })
                  }
                  className="w-16"
                />
              </Fila>
            </Bloque>
            <Bloque n={8} titulo="Pago y aprobación">
              <Fila
                titulo="Tope máximo de comisión por persona"
                detalle="0 = sin tope. Evita pagos fuera de presupuesto en campañas grandes."
              >
                <Monto
                  ariaLabel="Tope de comisión"
                  value={g.tope}
                  onChange={(v) =>
                    set((x) => {
                      x.tope = v;
                    })
                  }
                />
              </Fila>
              <Fila
                titulo="Descontar adelantos de comisión"
                detalle="Lo que se adelantó a mitad de mes se resta al liquidar."
              >
                {sw(
                  g.adelantos,
                  (x, v) => {
                    x.adelantos = v;
                  },
                  "Descontar adelantos",
                )}
              </Fila>
              <Fila
                titulo="El colaborador puede observar su liquidación"
                detalle="Antes de aprobarse. Queda registro de lo que escribió."
              >
                {sw(
                  g.observaciones,
                  (x, v) => {
                    x.observaciones = v;
                  },
                  "Puede observar",
                )}
              </Fila>
              <Fila
                titulo="Aprobar hasta el día"
                detalle="Del mes siguiente. Después se aprueba sola con lo calculado (0 = nunca sola)."
              >
                <NumInput
                  ariaLabel="Día límite de aprobación"
                  value={g.plazoAprob}
                  onChange={(v) =>
                    set((x) => {
                      x.plazoAprob = v;
                    })
                  }
                  className="w-16"
                />
              </Fila>
            </Bloque>
            <Bloque
              n={9}
              titulo="Conexión con Administración y Planilla"
              detalle="Para que Equipo, Costos, Resultados y Caja muestren el mismo número."
            >
              <Fila
                titulo="El costo entra en el mes…"
                detalle="Noviembre se aprueba en diciembre, pero es costo de noviembre."
              >
                <Badge variant="info">trabajado (devengado)</Badge>
              </Fila>
              <Fila
                titulo="Mes en curso: provisión estimada"
                detalle="Resultados del mes en curso muestra la comisión estimada hasta que se apruebe, para no inflar la utilidad."
              >
                {sw(
                  g.provision,
                  (x, v) => {
                    x.provision = v;
                  },
                  "Provisión estimada",
                )}
              </Fila>
              <Fila
                titulo="Reparto entre tiendas"
                detalle="Cómo se divide el costo de quien trabaja para varias tiendas."
              >
                <Sel
                  value={g.reparto}
                  onChange={(v) =>
                    set((x) => {
                      x.reparto = v as ReglasEmpresa["reparto"];
                    })
                  }
                  opciones={[
                    ["ventas", "según ventas de cada tienda"],
                    ["pedidos", "según pedidos"],
                    ["igual", "en partes iguales"],
                  ]}
                />
              </Fila>
              <Fila titulo="Día de pago" detalle="Se programa en Caja › Cuentas por pagar.">
                <NumInput
                  ariaLabel="Día de pago"
                  value={g.diaPago}
                  onChange={(v) =>
                    set((x) => {
                      x.diaPago = v;
                    })
                  }
                  className="w-16"
                />
              </Fila>
              <Fila
                titulo="Régimen laboral"
                detalle="Define las provisiones de CTS y gratificación. Valida los % con tu contador."
              >
                <Sel
                  value={g.regimen}
                  onChange={(v) =>
                    set((x) => {
                      x.regimen = v as ReglasEmpresa["regimen"];
                    })
                  }
                  opciones={[
                    ["mype", "Microempresa (REMYPE)"],
                    ["pequena", "Pequeña empresa"],
                    ["general", "Régimen general"],
                  ]}
                />
              </Fila>
              <Fila
                titulo="EsSalud (empleador)"
                detalle="Sobre sueldo + comisiones de quien está en planilla."
              >
                <span className="flex items-center gap-1 text-xs">
                  <NumInput
                    ariaLabel="EsSalud %"
                    step={0.01}
                    value={g.essalud}
                    onChange={(v) =>
                      set((x) => {
                        x.essalud = v;
                      })
                    }
                    className="w-16"
                  />{" "}
                  %
                </span>
              </Fila>
              <Fila
                titulo="Retención 4ta categoría"
                detalle="Recibos por honorarios: se retiene y se paga a SUNAT (no es costo extra)."
              >
                <span className="flex items-center gap-1 text-xs">
                  <NumInput
                    ariaLabel="Retención 4ta %"
                    step={0.01}
                    value={g.ret4ta}
                    onChange={(v) =>
                      set((x) => {
                        x.ret4ta = v;
                      })
                    }
                    className="w-16"
                  />{" "}
                  %
                </span>
              </Fila>
              <Fila
                titulo="Monto mínimo para retener 4ta"
                detalle="Recibos por debajo de este monto no tienen retención. Valida con tu contador."
              >
                <Monto
                  ariaLabel="Monto mínimo para retener 4ta"
                  value={g.ret4taMin}
                  onChange={(v) =>
                    set((x) => {
                      x.ret4taMin = v;
                    })
                  }
                />
              </Fila>
              <Fila
                titulo="Tipo de cambio USD"
                detalle="Para colaboradores pagados en dólares. Se guarda el TC usado al aprobar."
              >
                <NumInput
                  ariaLabel="Tipo de cambio USD"
                  step={0.01}
                  value={g.tc}
                  onChange={(v) =>
                    set((x) => {
                      x.tc = v;
                    })
                  }
                  className="w-20"
                />
              </Fila>
            </Bloque>
            <Bloque
              n={10}
              titulo="Quién aprueba comisiones"
              detalle="Además del administrador. Pueden ver la configuración y todas las liquidaciones, registrar asistencia, valores manuales y ajustes, aprobar y responder observaciones. No cambian reglas, no revierten ni marcan pagos."
            >
              {personas.isLoading ? (
                <Skeleton className="h-16 w-full" />
              ) : (personas.data ?? []).filter((p) => p.activo).length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  No hay usuarios activos en la empresa.
                </p>
              ) : (
                <div className="grid gap-1 py-1 sm:grid-cols-2">
                  {(personas.data ?? [])
                    .filter((p) => p.activo)
                    .map((p) => (
                      <label key={p.userId} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={(g.aprobadores ?? []).includes(p.userId)}
                          onChange={(e) =>
                            set((x) => {
                              const xs = x.aprobadores ?? [];
                              x.aprobadores = e.target.checked
                                ? [...xs, p.userId]
                                : xs.filter((y) => y !== p.userId);
                            })
                          }
                        />
                        <span className="truncate">{p.nombre}</span>
                      </label>
                    ))}
                </div>
              )}
            </Bloque>
          </div>
        </div>
      </fieldset>
      {!soloLectura && (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={!sucio}
            onClick={() => q.data && setG(structuredClone(q.data))}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!sucio || guardar.isPending}
            onClick={() => guardar.mutate(g)}
          >
            {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar reglas
          </Button>
        </div>
      )}
    </div>
  );
}

function Bloque({
  n,
  titulo,
  detalle,
  children,
}: {
  n: number;
  titulo: string;
  detalle?: string;
  children: ReactNode;
}) {
  return (
    <Seccion>
      <div className="flex items-center gap-2">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
          {n}
        </span>
        <h4 className="text-xs font-bold uppercase tracking-wide">{titulo}</h4>
      </div>
      {detalle && <p className="mb-1 mt-1 text-xs text-muted-foreground">{detalle}</p>}
      <div>{children}</div>
    </Seccion>
  );
}

function Fila({
  titulo,
  detalle,
  children,
}: {
  titulo: string;
  detalle?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t py-2.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{titulo}</p>
        {detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Pedidos de prueba: se marcan por código y salen del cálculo al momento (sin «Guardar reglas»). */
function PedidosPrueba({ soloLectura }: { soloLectura: boolean }) {
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState("");
  const q = useQuery({ queryKey: COMP_KEYS.pruebas, queryFn: getPedidosPrueba });
  const marcar = useMutation({
    mutationFn: (v: { codigo: string; prueba: boolean }) => marcarPedidoPrueba(v.codigo, v.prueba),
    onSuccess: (data, v) => {
      qc.setQueryData(COMP_KEYS.pruebas, data);
      // Recalcula liquidaciones y metas, sin releer las reglas que se están editando.
      qc.invalidateQueries({
        predicate: (x) =>
          x.queryKey[0] === "equipo" &&
          x.queryKey[1] === "comp" &&
          x.queryKey[2] !== "reglas" &&
          x.queryKey[2] !== "pruebas",
      });
      if (v.prueba) setCodigo("");
      toast.success(
        v.prueba ? `Pedido ${v.codigo} marcado como prueba` : `Pedido ${v.codigo} vuelve a contar`,
      );
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo marcar el pedido.")),
  });
  const pedidos = q.data?.pedidos ?? [];

  return (
    <div className="space-y-2 pb-2.5">
      {!soloLectura && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const c = codigo.trim();
            if (c) marcar.mutate({ codigo: c, prueba: true });
          }}
        >
          <Input
            aria-label="Código del pedido de prueba"
            placeholder="Código del pedido, ej. ORD-000123"
            value={codigo}
            maxLength={100}
            onChange={(e) => setCodigo(e.target.value)}
            className="h-8 text-xs"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={!codigo.trim() || marcar.isPending}
          >
            {marcar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Marcar como prueba
          </Button>
        </form>
      )}
      {q.isLoading ? (
        <Skeleton className="h-8 w-full" />
      ) : q.isError ? (
        <p className="text-xs text-destructive">
          {errorTexto(q.error, "No se pudieron leer los pedidos de prueba.")}
        </p>
      ) : !q.data?.disponible ? (
        <Nota tono="amber">Falta preparar la base para pedidos de prueba. Avisa a soporte.</Nota>
      ) : pedidos.length === 0 ? (
        <p className="text-xs text-muted-foreground">No hay pedidos marcados como prueba.</p>
      ) : (
        <ul className="max-h-48 divide-y overflow-y-auto rounded-md border text-xs">
          {pedidos.map((p) => (
            <li key={p.orderId} className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="min-w-0 truncate">
                <b>{p.codigo ?? p.orderId.slice(0, 8)}</b> · {p.cliente ?? "Sin cliente"} ·{" "}
                {soles(p.total)}
              </span>
              {!soloLectura && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 shrink-0"
                  aria-label={`Quitar ${p.codigo ?? "pedido"} de pruebas`}
                  disabled={marcar.isPending}
                  onClick={() => marcar.mutate({ codigo: p.codigo ?? p.orderId, prueba: false })}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Sel({
  value,
  onChange,
  opciones,
}: {
  value: string;
  onChange: (v: string) => void;
  opciones: Array<[string, string]>;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(selectClase, "max-w-[220px] text-xs")}
    >
      {opciones.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
