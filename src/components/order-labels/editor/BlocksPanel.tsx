"use client";

/**
 * FEAT-40 F3 — panel «Contenido de la etiqueta» del editor de etiquetas (mockup `vEtq`, tercer `card panel`, y
 * `blkRow`).
 *
 * Una fila por bloque de `config.blocks`, en su orden: flechas para ordenarlo, nombre con `<encendidos>/<total>
 * campos`, botón para desplegar sus campos y títulos, e interruptor. Interruptor y conteo salen de
 * `isFieldVisible`/`isBlockVisible` (F2, ruling R7a): un bloque apagado se ve apagado y cuenta 0, y un bloque con
 * requeridos queda trabado. El chip muestra lo guardado en su campo aunque el bloque esté apagado, como el mockup
 * (`on = rq || b.f[k]`, auditoría #36): un requerido se ve encendido y no se apaga, y tocar un chip cambia solo ese
 * campo (`toggleField`, mockup `togF`). «Campos propios» no se despliega y solo lleva su bajada: en el mockup
 * (`blkRow`) su cuerpo queda dentro de la parte desplegable, que ese bloque no puede abrir, así que nunca se ve.
 *
 * Un bloque que el catálogo del frontend no conoce (backend más nuevo) no se lista y se conserva tal cual (m5);
 * las flechas lo saltan. Qué bloques están abiertos es estado de la pantalla, no de la plantilla. No guarda
 * nada: cada cambio pide una edición de la plantilla con `onChange`.
 *
 * F4 — con `requiredBy` (el nombre del courier de una variante) cada chip lleva un candado para marcar el campo
 * como requerido por ese courier (`toggleRequired`), con la nota morada y el chip «Requerido» del bloque. Sin él
 * (picking y General) no hay candados: el backend rechaza `required` fuera de las variantes. Tras mover un bloque
 * con las flechas el foco vuelve a su flecha (React mueve el nodo y el navegador lo suelta).
 */
import { useId, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Lock, LockOpen, Pencil } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { LABEL_BLOCK_CATALOG, type LabelBlockDisplay } from "@/lib/order-labels/catalog";
import { DEFAULT_TITLES } from "@/lib/order-labels/titles";
import { BLOCK_TEXT_SCALE, type BlockTextSize, type LabelBlock, type LabelTemplate, type LabelTipo } from "@/lib/order-labels/types";
import { isBlockVisible, isFieldVisible } from "@/lib/order-labels/visibility";
import { cn } from "@/lib/utils";
import { toggleRequired } from "./advancedEdits";
import { blockHasRequired, isRequired, moveBlock, setBlockSize, setTitle, toggleBlock, toggleField } from "./templateEdits";

export interface BlocksPanelProps {
  tipo: LabelTipo;
  template: LabelTemplate;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
  /**
   * Nombre del courier cuando se edita su variante: activa los candados de «requerido». `null` o sin pasar
   * (picking, General, un courier sin variante): sin candados.
   */
  requiredBy?: string | null;
}

/** Ruling R1: solo picking, no bloquea el guardado. */
const NO_SCAN_WARNING = "Sin QR ni código de barras, el celular no puede abrir el pedido escaneando esta etiqueta";

const LOCK_TITLE = "Marcar como requerido por el courier";
const UNLOCK_TITLE = "Quitar requerido";

const MOVE_BUTTON =
  "grid h-[17px] w-6 place-items-center rounded-md border bg-background p-0 text-muted-foreground disabled:cursor-default disabled:opacity-30";

interface BlockRow {
  block: LabelBlock;
  /** Índice real en `config.blocks` (no el de la fila). */
  index: number;
  display: LabelBlockDisplay;
}

/** Bloques que el catálogo del frontend conoce, en el orden de `config.blocks` (m5). */
function listedBlocks(tipo: LabelTipo, t: LabelTemplate): BlockRow[] {
  const catalog = LABEL_BLOCK_CATALOG[tipo];
  const rows: BlockRow[] = [];
  t.config.blocks.forEach((block, index) => {
    // El catálogo es un diccionario sin prototipo: un id desconocido da `undefined` aunque el tipo no lo diga.
    const display: LabelBlockDisplay | undefined = catalog[block.id];
    if (display) rows.push({ block, index, display });
  });
  return rows;
}

/**
 * Sube (-1) o baja (1) el bloque un lugar entre los bloques listados. Si entre él y su vecino listado hay
 * bloques que el catálogo no conoce, los salta junto con el vecino (cambios de a uno con `moveBlock`, sobre el
 * índice real de `config.blocks`): así cada clic se ve en pantalla y los ocultos quedan del mismo lado de su
 * vecino. Se calcula sobre la plantilla que recibe la edición, no sobre la del render. En un extremo, sin cambio.
 */
function moveListed(tipo: LabelTipo, t: LabelTemplate, blockId: string, dir: -1 | 1): LabelTemplate {
  const rows = listedBlocks(tipo, t);
  const at = rows.findIndex((row) => row.block.id === blockId);
  if (at < 0) return t;
  const neighbour = rows[at + dir];
  if (!neighbour) return t;
  let next = t;
  for (let i = rows[at].index; i !== neighbour.index; i += dir) next = moveBlock(next, i, dir);
  return next;
}

/** Campos que se imprimen: 0 con el bloque apagado, salvo los requeridos (`isFieldVisible`). */
const visibleFieldCount = (t: LabelTemplate, row: BlockRow): number =>
  row.display.fields.filter((f) => isFieldVisible(t, row.block.id, f.key)).length;

/** Claves de `DEFAULT_TITLES[tipo]` del bloque, en su orden («dest.nombre», «dest.dni»…). */
const titleKeys = (tipo: LabelTipo, blockId: string): string[] =>
  Object.keys(DEFAULT_TITLES[tipo]).filter((key) => key.startsWith(`${blockId}.`));

interface FieldChipProps {
  name: string;
  on: boolean;
  required: boolean;
  /** Courier de la variante: con él el chip lleva su candado y el requerido se explica en el `title`. */
  requiredBy: string | null;
  onToggle(): void;
  onToggleRequired(): void;
}

/**
 * Chip de campo (`.fld`): un `span` con el botón del campo y, en una variante, el candado al lado (hermanos, nunca
 * un botón dentro de otro). Un requerido es morado, con el punto sólido (`.fld.req .dot`), y no se puede apagar.
 */
function FieldChip({ name, on, required, requiredBy, onToggle, onToggleRequired }: FieldChipProps) {
  const lockable = requiredBy !== null;
  const lockTitle = required ? UNLOCK_TITLE : LOCK_TITLE;
  return (
    <span
      className={cn(
        "inline-flex select-none items-center rounded-full border bg-background text-[12.5px]",
        required ? "border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300" : on && "border-primary/40 bg-primary/10 text-primary dark:border-primary dark:bg-primary/25 dark:text-foreground",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-disabled={required || undefined}
        title={required && lockable ? `Requerido por ${requiredBy}` : undefined}
        onClick={required ? undefined : onToggle}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full py-1 pl-1.5",
          lockable ? "pr-1" : "pr-2.5",
          required ? "cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-muted-foreground/50",
            required ? "border-purple-700 bg-purple-700 dark:border-purple-400 dark:bg-purple-400" : on && "border-primary bg-primary",
          )}
        >
          {on && !required && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        {name}
      </button>
      {lockable && (
        <button
          type="button"
          title={lockTitle}
          aria-label={`${lockTitle}: ${name}`}
          onClick={onToggleRequired}
          className={cn(
            "grid cursor-pointer place-items-center rounded-full py-1 pl-0.5 pr-2.5",
            required ? "text-purple-700 dark:text-purple-300" : "text-muted-foreground",
          )}
        >
          {required ? <Lock className="size-[13px]" aria-hidden="true" /> : <LockOpen className="size-[13px]" aria-hidden="true" />}
        </button>
      )}
    </span>
  );
}

interface TitleInputsProps {
  tipo: LabelTipo;
  keys: string[];
  labels: Record<string, string>;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
}

/** «Títulos que se imprimen» (`.ttl`): vacío = el de POWIP (`labelTitle`; `toTemplateInput` no lo guarda). */
function TitleInputs({ tipo, keys, labels, onChange }: TitleInputsProps) {
  const defaults = DEFAULT_TITLES[tipo];
  return (
    <div className="mx-3 mb-3 ml-[46px] mt-1 border-t border-dashed pt-2.5">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Pencil className="size-[13px]" aria-hidden="true" />
        Títulos que se imprimen <span className="font-normal">· deja vacío para usar el de POWIP</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
        {keys.map((key) => (
          <label key={key} className="block">
            <span className="mb-[3px] block text-[11px] text-muted-foreground">{defaults[key]}</span>
            <input
              type="text"
              value={labels[key] ?? ""}
              placeholder={defaults[key]}
              maxLength={120}
              onChange={(event) => {
                const value = event.target.value;
                onChange((t) => setTitle(t, key, value));
              }}
              className="w-full rounded-[9px] border bg-background px-[9px] py-1.5 text-[12.5px]"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

const TEXT_SIZES: { value: BlockTextSize | null; label: string }[] = [
  { value: null, label: "Normal" },
  { value: "l", label: "Grande" },
  { value: "xl", label: "Muy grande" },
];

interface TextSizeControlProps {
  name: string;
  value: BlockTextSize | null;
  onPick(size: BlockTextSize | null): void;
}

/** «Tamaño del texto» del bloque: Normal (como siempre) / Grande (×1.25) / Muy grande (×1.5). Agranda todo el texto del bloque. */
function TextSizeControl({ name, value, onPick }: TextSizeControlProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-2.5 pl-[46px] pr-3">
      <span className="text-[11.5px] font-semibold text-muted-foreground">Tamaño del texto</span>
      <div role="radiogroup" aria-label={`Tamaño del texto de ${name}`} className="inline-flex overflow-hidden rounded-full border">
        {TEXT_SIZES.map((opt) => {
          const checked = opt.value === value;
          return (
            <button
              key={opt.label}
              type="button"
              role="radio"
              aria-checked={checked}
              data-size={opt.value ?? "n"}
              title={opt.value ? `Texto ×${BLOCK_TEXT_SCALE[opt.value]}` : "Tamaño de siempre"}
              onClick={() => onPick(opt.value)}
              className={cn("px-2.5 py-1 text-[12px]", checked ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted")}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface BlockRowViewProps {
  tipo: LabelTipo;
  template: LabelTemplate;
  row: BlockRow;
  first: boolean;
  last: boolean;
  open: boolean;
  fieldsId: string;
  requiredBy: string | null;
  onToggleOpen(): void;
  onMove(dir: -1 | 1): void;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
}

function BlockRowView({ tipo, template, row, first, last, open, fieldsId, requiredBy, onToggleOpen, onMove, onChange }: BlockRowViewProps) {
  const { block, display } = row;
  const id = block.id;
  const isCustom = id === "custom";
  const visible = isBlockVisible(template, id);
  const locked = blockHasRequired(template, id);
  const keys = isCustom ? [] : titleKeys(tipo, id);
  // «Campos propios»: solo la bajada del mockup, sin cantidad.
  const subtitle = isCustom
    ? display.description
    : `${display.description} · ${visibleFieldCount(template, row)}/${display.fields.length} campos`;

  return (
    <div data-block={id} className={cn("mb-2 rounded-[11px] border", visible ? "bg-background" : "bg-muted/40")}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <div className="flex flex-col gap-0.5">
          <button type="button" data-move="up" aria-label={`Subir ${display.name}`} disabled={first} onClick={() => onMove(-1)} className={MOVE_BUTTON}>
            <ChevronUp className="size-3" aria-hidden="true" />
          </button>
          <button type="button" data-move="down" aria-label={`Bajar ${display.name}`} disabled={last} onClick={() => onMove(1)} className={MOVE_BUTTON}>
            <ChevronDown className="size-3" aria-hidden="true" />
          </button>
        </div>
        <div className={cn("min-w-0 flex-1 text-[13.5px] font-semibold", !visible && "text-muted-foreground")}>
          {display.name}
          <small className="block text-[11.5px] font-normal text-muted-foreground">{subtitle}</small>
        </div>
        {requiredBy !== null && locked && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-2 py-0.5 text-[11.5px] font-semibold text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
            <Lock className="size-3" aria-hidden="true" />
            Requerido
          </span>
        )}
        {!isCustom && (
          <button
            type="button"
            aria-label={`Campos y títulos de ${display.name}`}
            title="Campos y títulos"
            aria-expanded={open}
            aria-controls={open ? fieldsId : undefined}
            onClick={onToggleOpen}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          >
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
          </button>
        )}
        <Switch
          aria-label={`Mostrar ${display.name}`}
          checked={visible}
          disabled={locked}
          onCheckedChange={() => onChange((t) => toggleBlock(t, id))}
        />
      </div>

      {visible && <TextSizeControl name={display.name} value={block.size ?? null} onPick={(size) => onChange((t) => setBlockSize(t, id, size))} />}

      {open && !isCustom && (
        <div id={fieldsId}>
          <div className="flex flex-wrap gap-1.5 pb-3 pl-[46px] pr-3 pt-0.5">
            {display.fields.map((field) => (
              <FieldChip
                key={field.key}
                name={field.name}
                on={isRequired(template, id, field.key) || block.fields?.[field.key] === true}
                required={isRequired(template, id, field.key)}
                requiredBy={requiredBy}
                onToggle={() => onChange((t) => toggleField(t, id, field.key))}
                onToggleRequired={() => onChange((t) => toggleRequired(t, id, field.key))}
              />
            ))}
          </div>
          {keys.length > 0 && <TitleInputs tipo={tipo} keys={keys} labels={template.config.labels} onChange={onChange} />}
        </div>
      )}
    </div>
  );
}

/** Un bloque recién movido con una flecha, para devolverle el foco cuando el cambio ya se dibujó. */
interface PendingFocus {
  tipo: LabelTipo;
  blockId: string;
  dir: -1 | 1;
  /** Su lugar entre los bloques listados cuando se tocó la flecha. */
  position: number;
}

export function BlocksPanel({ tipo, template, onChange, requiredBy = null }: BlocksPanelProps) {
  const baseId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<PendingFocus | null>(null);
  // Abiertos por `<tipo>.<bloque>` (mockup `S.openBlk[S.tab+b.id]`): cambiar de pestaña no abre el de la otra.
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({});
  const rows = listedBlocks(tipo, template);
  const noScan =
    tipo === "picking" && !isFieldVisible(template, "ident", "qr") && !isFieldVisible(template, "ident", "barras");

  const toggleOpen = (key: string) => setOpenBlocks((current) => ({ ...current, [key]: !current[key] }));

  const move = (blockId: string, dir: -1 | 1, position: number) => {
    pendingFocus.current = { tipo, blockId, dir, position };
    onChange((t) => moveListed(tipo, t, blockId, dir));
  };

  // Al reordenar, React mueve el nodo de la fila y el navegador suelta el foco del botón tocado: se lo devuelve a la
  // misma flecha (o a la otra del bloque, si en un extremo esa quedó deshabilitada). Solo cuando el bloque ya cambió
  // de lugar: una edición que no se aplicó no le quita el foco a nadie en un render posterior.
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    const position = pending.tipo === tipo ? rows.findIndex((row) => row.block.id === pending.blockId) : -1;
    if (position < 0) {
      pendingFocus.current = null;
      return;
    }
    if (position === pending.position) return;
    pendingFocus.current = null;
    const arrow = pending.dir === -1 ? (position === 0 ? "down" : "up") : position === rows.length - 1 ? "up" : "down";
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-block]") ?? []).find((el) => el.dataset.block === pending.blockId);
    row?.querySelector<HTMLElement>(`[data-move="${arrow}"]`)?.focus();
  });

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Contenido de la etiqueta</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        Activa los bloques que quieres ver, ordénalos con las flechas y abre cada bloque para elegir sus campos.
      </p>

      {noScan && (
        <div className="mb-3 flex items-start gap-2.5 rounded-[10px] bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>{NO_SCAN_WARNING}</div>
        </div>
      )}

      {requiredBy !== null && (
        <div className="mb-3 flex items-start gap-2.5 rounded-[10px] bg-purple-50 p-3 text-[12.5px] leading-relaxed text-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            Los campos en morado son <b>requeridos por {requiredBy}</b>: no se pueden desactivar en esta variante. Marca o desmarca un
            campo como requerido con el candado.
          </div>
        </div>
      )}

      <div ref={listRef}>
        {rows.map((row, position) => {
          const key = `${tipo}.${row.block.id}`;
          return (
            <BlockRowView
              key={key}
              tipo={tipo}
              template={template}
              row={row}
              first={position === 0}
              last={position === rows.length - 1}
              open={openBlocks[key] === true}
              fieldsId={`${baseId}-${row.block.id}`}
              requiredBy={requiredBy}
              onToggleOpen={() => toggleOpen(key)}
              onMove={(dir) => move(row.block.id, dir, position)}
              onChange={onChange}
            />
          );
        })}
      </div>
    </Card>
  );
}
