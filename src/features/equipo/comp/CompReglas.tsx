"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getCompReglas, guardarCompReglas, type ReglasEmpresa } from "@/services/equipoCompService";
import { errorTexto, Seccion, Vacio } from "../EquipoUi";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { Monto, Nota, NumInput, selectClase } from "./CompUi";

/** Reglas generales de comisiones: aplican a todo el equipo (spec Comisiones v2, sección 9). */
export function CompReglas() {
  const qc = useQueryClient();
  const op = useCompOpciones();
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
        condiciones. Las marcadas «Próximamente» se guardan, pero Powip aún no las aplica al
        cálculo.
      </Nota>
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
              pronto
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
                ["prueba", "Pedidos de prueba", true],
                ["cancelados", "Cancelados antes de despachar", false],
                ["duplicados", "Duplicados (mismo cliente, mismo producto, mismo día)", true],
                ["canje", "Canjes con influencers o regalos (100% de descuento)", false],
                ["cambio", "Cambios de talla o producto (no son venta nueva)", false],
                ["reprog", "Reprogramaciones: una segunda visita no es otra entrega", false],
              ] as const
            ).map(([k, l, pronto]) => (
              <Fila key={k} titulo={l} pronto={pronto}>
                {sw(
                  g.excluir[k],
                  (x, v) => {
                    x.excluir[k] = v;
                  },
                  l,
                )}
              </Fila>
            ))}
          </Bloque>
          <Bloque
            n={4}
            titulo="A quién se le atribuye el pedido"
            detalle="Cuando más de una persona toca el mismo pedido."
          >
            <Fila
              titulo="La venta"
              detalle="Hoy: la vendedora del pedido."
              pronto={g.atrib.venta !== "registro"}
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
              detalle="Hoy: cuenta para quien tiene el pedido al cierre."
              pronto={g.atrib.reasig !== "final"}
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
              pronto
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
              pronto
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
              pronto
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
              titulo="Metas bloqueadas desde el día"
              detalle="Después de esta fecha no se pueden cambiar metas del mes en curso."
              pronto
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
              detalle="Del mes siguiente. Por ahora la aprobación siempre es manual."
              pronto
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
        </div>
      </div>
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
  pronto,
  children,
}: {
  titulo: string;
  detalle?: string;
  pronto?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t py-2.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold">
          {titulo}{" "}
          {pronto && (
            <Badge variant="secondary" className="ml-1 text-[10px]">
              Próximamente
            </Badge>
          )}
        </p>
        {detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}
      </div>
      <div className="shrink-0">{children}</div>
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
