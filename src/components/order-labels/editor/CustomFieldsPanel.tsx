"use client";

/**
 * FEAT-40 F4 — panel «Campos propios» del editor de etiquetas (mockup `vEtq`, `custRow` y `addCust`): hasta 10 campos
 * que el negocio agrega y que se imprimen en la posición del bloque «Campos propios».
 *
 * - **Texto:** con «Insertar dato del pedido», que pone `{clave}` en el cursor (o en lugar de la selección; sin tocar
 *   el campo, al final) y devuelve el foco con el cursor después del dato. Si pasaría de 120 caracteres, avisa.
 * - **Imagen:** el archivo elegido lo prepara la pantalla (`onPickImage`); aquí solo se ve la miniatura y el tamaño. Sin
 *   imagen, «Usar ejemplo “Frágil”» (mockup L733) manda por el mismo `onPickImage` el sello del mockup ya pasado a PNG
 *   (`fragileSampleFile`, que todavía se está armando): queda pendiente y se sube al guardar, como un archivo elegido.
 * - **Dato del pedido:** el dato y su título; la ayuda muestra cómo sale en el pedido de la vista previa, o por qué no
 *   sale (no cumple «Mostrar en»; está vacío y la plantilla oculta los vacíos), con la misma regla del renderer.
 * - **Alineación:** el recuadro y el destacado se imprimen siempre centrados (`custom.ts`), así que con ellos el
 *   selector queda deshabilitado y lo guardado no se toca. La imagen siempre respeta la alineación.
 * - Con el bloque «Campos propios» apagado en «Contenido de la etiqueta», un aviso dice que nada de esto se imprime.
 *
 * No guarda nada: cada cambio pide una edición de la plantilla con `onChange`. Cambiar de tipo usa
 * `changeCustomFieldType` (conserva lo escrito en el tipo anterior). Se deshabilita con el `<fieldset>` de la pantalla.
 */
import { useId, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { AlertTriangle, Database, ImageIcon, Plus, Trash2, Type, Upload, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { passesCondition } from "@/lib/order-labels/custom";
import { DATA_FIELD_KEYS, DATA_FIELD_NAMES, dataFieldValue } from "@/lib/order-labels/dataFields";
import type { LabelRenderOrder } from "@/lib/order-labels/enrich";
import { isSafeImageUrl } from "@/lib/order-labels/format";
import type { CustomField, CustomFieldType, DataFieldKey, LabelTemplate } from "@/lib/order-labels/types";
import { isBlockVisible } from "@/lib/order-labels/visibility";
import { cn } from "@/lib/utils";
import {
  CUSTOM_TEXT_MAX,
  MAX_CUSTOM_FIELDS,
  addCustomField,
  changeCustomFieldType,
  insertVariable,
  removeCustomField,
  updateCustomField,
} from "./advancedEdits";
import { fragileSampleFile } from "./sampleImage";

export interface CustomFieldsPanelProps {
  template: LabelTemplate;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
  /** El pedido que muestra la vista previa (para la ayuda de «Dato del pedido»); null mientras no hay uno. */
  sampleOrder: LabelRenderOrder | null;
  /** Imagen del campo `index`: el archivo elegido, o el ejemplo «Frágil» mientras se arma (`fragileSampleFile`). */
  onPickImage(index: number, file: File | Promise<File>): void;
}

const TEXT_TOO_LONG = `El texto puede tener hasta ${CUSTOM_TEXT_MAX} caracteres.`;
const CENTERED_HELP = "El recuadro y el destacado van centrados.";
const NOT_PRINTED_COND = "No se imprime en el pedido de ejemplo (no cumple «Mostrar en»).";
const NOT_PRINTED_EMPTY = "No se imprime en el pedido de ejemplo: el dato está vacío.";
const BLOCK_OFF = "El bloque “Campos propios” está apagado en Contenido de la etiqueta: estos campos no se imprimen.";

const TYPES: { type: CustomFieldType; label: string; Icon: LucideIcon }[] = [
  { type: "text", label: "Texto", Icon: Type },
  { type: "img", label: "Imagen", Icon: ImageIcon },
  { type: "data", label: "Dato del pedido", Icon: Database },
];

const ADD_BUTTONS: { type: CustomFieldType; label: string; ariaLabel: string }[] = [
  { type: "text", label: "Texto", ariaLabel: "Agregar texto" },
  { type: "img", label: "Imagen", ariaLabel: "Agregar imagen" },
  { type: "data", label: "Dato del pedido", ariaLabel: "Agregar dato del pedido" },
];

const STYLE_OPTIONS: { value: CustomField["style"]; label: string }[] = [
  { value: "", label: "Texto normal" },
  { value: "box", label: "En recuadro" },
  { value: "dest", label: "Destacado (negro)" },
];
const ALIGN_OPTIONS: { value: CustomField["align"]; label: string }[] = [
  { value: "center", label: "Centrado" },
  { value: "left", label: "A la izquierda" },
];
const COND_OPTIONS: { value: CustomField["cond"]; label: string }[] = [
  { value: "all", label: "Todos los pedidos" },
  { value: "cod", label: "Solo con monto por cobrar" },
  { value: "paid", label: "Solo pagados" },
];
const SIZE_OPTIONS: { value: NonNullable<CustomField["img_size"]>; label: string }[] = [
  { value: "s", label: "Pequeña" },
  { value: "m", label: "Mediana" },
  { value: "l", label: "Grande" },
];
/** «Dato del pedido»: los de contratos §4, en su orden. */
const DATA_OPTIONS: { value: DataFieldKey; label: string }[] = DATA_FIELD_KEYS.map((key) => ({ value: key, label: DATA_FIELD_NAMES[key] }));

const LABEL = "mb-1 block text-[11.5px] font-semibold text-muted-foreground";
const CONTROL = "w-full rounded-[9px] border bg-background px-2.5 py-2 text-[13px] disabled:cursor-not-allowed disabled:opacity-60";
const GRID = "grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5";
const HINT = "text-xs text-muted-foreground";
const SMALL_BUTTON =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] border bg-background px-[11px] py-1.5 text-[12.5px] font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45";
/** `.btn.ghost.sm` del mockup: sin borde ni fondo, en el color principal. */
const GHOST_SMALL_BUTTON =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-transparent bg-transparent px-[11px] py-1.5 text-[12.5px] font-medium text-primary hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45";

const isDataKey = (value: string): value is DataFieldKey => (DATA_FIELD_KEYS as readonly string[]).includes(value);

/** El valor elegido en un `<select>` de opciones fijas, o `undefined` si no es una de ellas. */
const pick = <T extends string>(options: { value: T }[], value: string): T | undefined =>
  options.find((option) => option.value === value)?.value;

interface FieldProps {
  field: CustomField;
  index: number;
  sampleOrder: LabelRenderOrder | null;
  /** `opts.hideEmpty` de la plantilla: un dato vacío no se imprime. */
  hideEmpty: boolean;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
  onPickImage(index: number, file: File | Promise<File>): void;
}

/** Un `<select>` con su rótulo (`.lbf`) y, si hace falta, una ayuda debajo que lo describe. */
function SelectField<T extends string>({
  label,
  value,
  options,
  onSelect,
  disabled = false,
  help,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onSelect(value: T): void;
  disabled?: boolean;
  help?: string;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={help ? helpId : undefined}
        onChange={(event) => {
          const chosen = pick(options, event.target.value);
          if (chosen !== undefined) onSelect(chosen);
        }}
        className={CONTROL}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {help && (
        <p id={helpId} className={cn(HINT, "mt-1")}>
          {help}
        </p>
      )}
    </div>
  );
}

function TextBody({ field, index, onChange }: FieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const text = field.text ?? "";
  // Dónde dejar el cursor después de insertar un dato. Un objeto nuevo por inserción: el efecto corre una sola vez
  // por cada una, después del render que ya trae el texto nuevo, y no en renders posteriores (no roba el foco).
  const [caret, setCaret] = useState<{ at: number } | null>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!caret || !input) return;
    input.focus();
    input.setSelectionRange(caret.at, caret.at);
  }, [caret]);

  const insert = (event: ChangeEvent<HTMLSelectElement>) => {
    const key = event.target.value;
    if (!isDataKey(key)) return;
    const input = inputRef.current;
    // Un campo que nunca tuvo el foco tiene el cursor al final (el navegador lo deja ahí al poner el valor).
    const result = insertVariable(text, key, input ? input.selectionStart : null, input ? input.selectionEnd : null);
    if (!result) {
      toast.error(TEXT_TOO_LONG);
      return;
    }
    onChange((t) => updateCustomField(t, index, { text: result.text }));
    setCaret({ at: result.caret });
  };

  return (
    <>
      <label htmlFor={id} className={LABEL}>
        Texto que se imprime
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={text}
        maxLength={CUSTOM_TEXT_MAX}
        placeholder="Ej. FRÁGIL · Revisa tu producto antes de pagar"
        onChange={(event) => {
          const value = event.target.value;
          onChange((t) => updateCustomField(t, index, { text: value }));
        }}
        className={CONTROL}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2.5">
        {/* Siempre en la opción vacía: elegir un dato lo inserta y el selector vuelve a «+ Insertar…». */}
        <select aria-label="Insertar dato del pedido" value="" onChange={insert} className={cn(CONTROL, "w-auto")}>
          <option value="">+ Insertar dato del pedido…</option>
          {DATA_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className={HINT}>{"Ej. “Cobrar {cobrar} con {metodo}” se completa con los datos de cada pedido."}</span>
      </div>
    </>
  );
}

/** Miniatura `.cimg`: solo una URL que la etiqueta acepta (la misma regla del renderer); si no carga, «Sin imagen». */
function ImageThumb({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  const showImage = src !== null && src !== "" && !broken;
  return (
    <div
      className={cn(
        "grid h-11 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed",
        // Detrás de la imagen, siempre blanco: es como sale impresa.
        showImage ? "bg-white" : "bg-background",
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL o imagen de otro dominio, sin optimizar
        <img src={src} alt="Imagen del campo" className="max-h-full max-w-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <span className="text-[11.5px] text-muted-foreground">Sin imagen</span>
      )}
    </div>
  );
}

function ImageBody({ field, index, onChange, onPickImage }: FieldProps) {
  const labelId = useId();
  const src = isSafeImageUrl(field.img_url) ? field.img_url : null;
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Se limpia para que elegir otra vez el mismo archivo vuelva a avisar (m7).
    event.target.value = "";
    if (file) onPickImage(index, file);
  };

  return (
    <>
      <span id={labelId} className={LABEL}>
        Imagen
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap items-center gap-2.5">
        <ImageThumb key={src ?? ""} src={src} />
        <label
          className={cn(
            SMALL_BUTTON,
            "cursor-pointer focus-within:ring-2 focus-within:ring-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-45",
          )}
        >
          <Upload className="size-4" aria-hidden="true" />
          {src ? "Cambiar imagen" : "Subir imagen"}
          <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={choose} />
        </label>
        {!src && (
          <button type="button" onClick={() => onPickImage(index, fragileSampleFile())} className={GHOST_SMALL_BUTTON}>
            Usar ejemplo “Frágil”
          </button>
        )}
        <select
          aria-label="Tamaño de la imagen"
          value={field.img_size ?? "m"}
          onChange={(event) => {
            const size = pick(SIZE_OPTIONS, event.target.value);
            if (size) onChange((t) => updateCustomField(t, index, { img_size: size }));
          }}
          className={cn(CONTROL, "w-auto")}
        >
          {SIZE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <p className={cn(HINT, "mt-1.5")}>
        Ej. sello “Frágil”, logo del courier, QR de Yape del negocio. Se imprime en blanco y negro. PNG o JPG.
      </p>
    </>
  );
}

function DataBody({ field, index, sampleOrder, hideEmpty, onChange }: FieldProps) {
  const titleId = useId();
  const key = field.field && isDataKey(field.field) ? field.field : null;
  // Ausente = el nombre del dato; "" = sin título (contratos §1).
  const title = field.label ?? (key ? DATA_FIELD_NAMES[key] : "");
  // Lo mismo que imprime el renderer (`custom.ts`): título recortado y «—» si el dato está vacío.
  const shownTitle = title.trim();
  const raw = sampleOrder && key ? dataFieldValue(key, sampleOrder) : "";
  const value = raw || "—";
  const example = shownTitle ? `${shownTitle}: ${value}` : value;
  // Primero la condición y después «ocultar vacíos», en el orden del renderer; sin pedido de ejemplo no hay qué decir.
  let help = `Se imprime como “${example}” en el pedido de ejemplo.`;
  if (sampleOrder && !passesCondition(field, sampleOrder)) help = NOT_PRINTED_COND;
  else if (sampleOrder && key && raw === "" && hideEmpty) help = NOT_PRINTED_EMPTY;

  return (
    <>
      <div className={GRID}>
        <SelectField
          label="Dato del pedido"
          value={key ?? ""}
          options={DATA_OPTIONS}
          onSelect={(chosen) => {
            if (isDataKey(chosen)) onChange((t) => updateCustomField(t, index, { field: chosen }));
          }}
        />
        <div>
          <label htmlFor={titleId} className={LABEL}>
            Título (opcional)
          </label>
          <input
            id={titleId}
            type="text"
            value={title}
            maxLength={CUSTOM_TEXT_MAX}
            placeholder="Sin título"
            onChange={(event) => {
              const label = event.target.value;
              onChange((t) => updateCustomField(t, index, { label }));
            }}
            className={CONTROL}
          />
        </div>
      </div>
      <p className={cn(HINT, "mt-1.5")}>{help}</p>
    </>
  );
}

/** Tarjeta `.cfc` de un campo propio. */
function CustomFieldCard(props: FieldProps) {
  const { field, index, onChange } = props;
  const isImage = field.type === "img";
  // Lo mismo que hace el renderer (`alignOf`): con recuadro o destacado el texto sale centrado; la imagen respeta la alineación.
  const centered = !isImage && (field.style === "box" || field.style === "dest");

  return (
    <div role="group" aria-label={`Campo propio ${index + 1}`} className="mb-2.5 rounded-xl border bg-muted/30 px-3.5 py-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div role="group" aria-label="Tipo de campo" className="flex flex-wrap gap-1 rounded-[9px] border bg-background p-[3px]">
          {TYPES.map(({ type, label, Icon }) => {
            const selected = field.type === type;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange((t) => changeCustomFieldType(t, index, type))}
                className={cn(
                  "flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[12.5px] disabled:cursor-not-allowed disabled:opacity-45",
                  selected ? "bg-primary text-white" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="Eliminar campo"
          title="Eliminar campo"
          onClick={() => onChange((t) => removeCustomField(t, index))}
          className="grid size-[34px] shrink-0 place-items-center rounded-[9px] border bg-background text-muted-foreground hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:hover:text-red-400"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      {field.type === "text" ? <TextBody {...props} /> : isImage ? <ImageBody {...props} /> : <DataBody {...props} />}

      <div className={cn(GRID, "mt-2.5")}>
        {!isImage && (
          <SelectField
            label="Estilo"
            value={field.style ?? ""}
            options={STYLE_OPTIONS}
            onSelect={(style) => onChange((t) => updateCustomField(t, index, { style }))}
          />
        )}
        <SelectField
          label="Alineación"
          // Deshabilitada muestra lo que se imprime (centrado); lo guardado no se toca y vuelve a valer con «Texto normal».
          value={!centered && field.align === "left" ? "left" : "center"}
          options={ALIGN_OPTIONS}
          onSelect={(align) => onChange((t) => updateCustomField(t, index, { align }))}
          disabled={centered}
          help={centered ? CENTERED_HELP : undefined}
        />
        <SelectField
          label="Mostrar en"
          value={field.cond ?? "all"}
          options={COND_OPTIONS}
          onSelect={(cond) => onChange((t) => updateCustomField(t, index, { cond }))}
        />
      </div>
    </div>
  );
}

export function CustomFieldsPanel({ template, onChange, sampleOrder, onPickImage }: CustomFieldsPanelProps) {
  const custom = template.config.custom ?? [];
  const full = custom.length >= MAX_CUSTOM_FIELDS;
  const hideEmpty = template.config.opts?.hideEmpty === true;

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Campos propios</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        Agrega información que POWIP no trae por defecto: un <b>texto</b> (puede incluir datos del pedido), una <b>imagen</b> o
        un <b>dato del pedido</b>. Se imprimen en la posición del bloque <b>Campos propios</b>; muévelo con las flechas.
      </p>

      {!isBlockVisible(template, "custom") && (
        <div className="mb-3 flex items-start gap-2.5 rounded-[10px] bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>{BLOCK_OFF}</div>
        </div>
      )}

      {custom.length === 0 ? (
        <p className="mb-2.5 text-[13px] text-muted-foreground">Aún no agregas campos propios.</p>
      ) : (
        // Sin id propio: la posición es la identidad del campo (la misma que usan las ediciones).
        custom.map((field, index) => (
          <CustomFieldCard
            key={index}
            field={field}
            index={index}
            sampleOrder={sampleOrder}
            hideEmpty={hideEmpty}
            onChange={onChange}
            onPickImage={onPickImage}
          />
        ))
      )}

      <div className="flex flex-wrap gap-2">
        {ADD_BUTTONS.map(({ type, label, ariaLabel }) => (
          <button
            key={type}
            type="button"
            aria-label={ariaLabel}
            disabled={full}
            onClick={() => onChange((t) => addCustomField(t, type))}
            className={SMALL_BUTTON}
          >
            <Plus className="size-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {full && <p className={cn(HINT, "mt-2")}>{`Máximo ${MAX_CUSTOM_FIELDS} campos propios.`}</p>}
    </Card>
  );
}
