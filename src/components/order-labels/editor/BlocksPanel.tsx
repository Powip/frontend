"use client";

/**
 * FEAT-40 F3 — panel «Contenido de la etiqueta» del editor de etiquetas (mockup `vEtq`, tercer `card panel`, y
 * `blkRow`).
 *
 * Una fila por bloque de `config.blocks`, en su orden: flechas para ordenarlo, nombre con `<encendidos>/<total>
 * campos`, botón para desplegar sus campos y títulos, e interruptor. Chip, interruptor y conteo salen de
 * `isFieldVisible`/`isBlockVisible` (F2, ruling R7a): el editor muestra lo mismo que se imprime, así que un campo
 * requerido por el courier se ve encendido y no se apaga, y un bloque con requeridos queda trabado.
 *
 * Un bloque que el catálogo del frontend no conoce (backend más nuevo) no se lista y se conserva tal cual (m5);
 * las flechas lo saltan. Qué bloques están abiertos es estado de la pantalla, no de la plantilla. No guarda
 * nada: cada cambio pide una edición de la plantilla con `onChange`.
 */
import { useId, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Pencil } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { LABEL_BLOCK_CATALOG, type LabelBlockDisplay } from "@/lib/order-labels/catalog";
import { DEFAULT_TITLES } from "@/lib/order-labels/titles";
import type { LabelBlock, LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { isBlockVisible, isFieldVisible } from "@/lib/order-labels/visibility";
import { cn } from "@/lib/utils";
import { blockHasRequired, isRequired, moveBlock, setTitle, toggleBlock, toggleField } from "./templateEdits";

export interface BlocksPanelProps {
  tipo: LabelTipo;
  template: LabelTemplate;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
}

/** Ruling R1: solo picking, no bloquea el guardado. */
const NO_SCAN_WARNING = "Sin QR ni código de barras, el celular no puede abrir el pedido escaneando esta etiqueta";

const MOVE_BUTTON =
  "grid h-[17px] w-6 place-items-center rounded-md border bg-white p-0 text-muted-foreground disabled:cursor-default disabled:opacity-30";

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
  onToggle(): void;
}

/** Chip de campo (`.fld`): un `span` con el botón del campo (F4 le agrega el candado al lado). */
function FieldChip({ name, on, required, onToggle }: FieldChipProps) {
  return (
    <span
      className={cn(
        "inline-flex select-none items-center rounded-full border bg-white text-[12.5px]",
        required ? "border-purple-300 bg-purple-50 text-purple-700" : on && "border-primary/40 bg-primary/10 text-primary",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        aria-disabled={required || undefined}
        onClick={required ? undefined : onToggle}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-2.5",
          required ? "cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-muted-foreground/50",
            required ? "border-purple-700 bg-purple-700" : on && "border-primary bg-primary",
          )}
        >
          {on && <span className="size-1.5 rounded-full bg-white" />}
        </span>
        {name}
      </button>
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
              className="w-full rounded-[9px] border bg-white px-[9px] py-1.5 text-[12.5px]"
            />
          </label>
        ))}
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
  onToggleOpen(): void;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
}

function BlockRowView({ tipo, template, row, first, last, open, fieldsId, onToggleOpen, onChange }: BlockRowViewProps) {
  const { block, display } = row;
  const id = block.id;
  const isCustom = id === "custom";
  const visible = isBlockVisible(template, id);
  const locked = blockHasRequired(template, id);
  const keys = isCustom ? [] : titleKeys(tipo, id);
  const move = (dir: -1 | 1) => onChange((t) => moveListed(tipo, t, id, dir));
  const subtitle = isCustom
    ? `${display.description} · ${template.config.custom.length} campo(s)`
    : `${display.description} · ${visibleFieldCount(template, row)}/${display.fields.length} campos`;

  return (
    <div data-block={id} className={cn("mb-2 rounded-[11px] border", visible ? "bg-white" : "bg-muted/40")}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <div className="flex flex-col gap-0.5">
          <button type="button" aria-label={`Subir ${display.name}`} disabled={first} onClick={() => move(-1)} className={MOVE_BUTTON}>
            <ChevronUp className="size-3" aria-hidden="true" />
          </button>
          <button type="button" aria-label={`Bajar ${display.name}`} disabled={last} onClick={() => move(1)} className={MOVE_BUTTON}>
            <ChevronDown className="size-3" aria-hidden="true" />
          </button>
        </div>
        <div className={cn("min-w-0 flex-1 text-[13.5px] font-semibold", !visible && "text-muted-foreground")}>
          {display.name}
          <small className="block text-[11.5px] font-normal text-muted-foreground">{subtitle}</small>
        </div>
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

      {open && !isCustom && (
        <div id={fieldsId}>
          <div className="flex flex-wrap gap-1.5 pb-3 pl-[46px] pr-3 pt-0.5">
            {display.fields.map((field) => (
              <FieldChip
                key={field.key}
                name={field.name}
                on={isFieldVisible(template, id, field.key)}
                required={isRequired(template, id, field.key)}
                onToggle={() => onChange((t) => toggleField(t, id, field.key))}
              />
            ))}
          </div>
          {keys.length > 0 && <TitleInputs tipo={tipo} keys={keys} labels={template.config.labels} onChange={onChange} />}
        </div>
      )}
    </div>
  );
}

export function BlocksPanel({ tipo, template, onChange }: BlocksPanelProps) {
  const baseId = useId();
  // Abiertos por `<tipo>.<bloque>` (mockup `S.openBlk[S.tab+b.id]`): cambiar de pestaña no abre el de la otra.
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({});
  const rows = listedBlocks(tipo, template);
  const noScan =
    tipo === "picking" && !isFieldVisible(template, "ident", "qr") && !isFieldVisible(template, "ident", "barras");

  const toggleOpen = (key: string) => setOpenBlocks((current) => ({ ...current, [key]: !current[key] }));

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Contenido de la etiqueta</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        Activa los bloques que quieres ver, ordénalos con las flechas y abre cada bloque para elegir sus campos.
      </p>

      {noScan && (
        <div className="mb-3 flex items-start gap-2.5 rounded-[10px] bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>{NO_SCAN_WARNING}</div>
        </div>
      )}

      <div>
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
              onToggleOpen={() => toggleOpen(key)}
              onChange={onChange}
            />
          );
        })}
      </div>
    </Card>
  );
}
