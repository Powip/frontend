"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, ChevronDown, ChevronRight, Plus, Search } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { allDistricts, LIMA_GROUPS, normalizePlace, regionOf, type DistrictRef } from "./ubigeo";

/**
 * FEAT-39 — selección masiva de distritos: buscador sin tildes, casilla por departamento y por provincia, y atajos
 * que suman a lo elegido. Un distrito que ya está en otra zona (`takenBy`) se ve atenuado; si se marca, se avisa que
 * se va a mover.
 */
export interface DistrictMultiSelectProps {
  value: string[];
  onChange: (keys: string[]) => void;
  /** Clave de distrito → nombre de la zona donde ya está. */
  takenBy?: Record<string, string>;
  disabled?: boolean;
  /** Alto de la lista de departamentos (tiene su propio scroll). */
  listClassName?: string;
}

const ALL = allDistricts();
const HAYSTACK = new Map(ALL.map((d) => [d.key, normalizePlace(`${d.department} ${d.province} ${d.district}`)]));
const byRegion = (region: ReturnType<typeof regionOf>) =>
  ALL.filter((d) => regionOf(d.department, d.province) === region).map((d) => d.key);

const SHORTCUTS: { label: string; keys: string[] }[] = [
  { label: "Toda Lima Metropolitana", keys: byRegion("LIMA") },
  { label: "Lima Centro", keys: LIMA_GROUPS.LIMA_CENTRO },
  { label: "Lima Norte", keys: LIMA_GROUPS.LIMA_NORTE },
  { label: "Lima Sur", keys: LIMA_GROUPS.LIMA_SUR },
  { label: "Lima Este", keys: LIMA_GROUPS.LIMA_ESTE },
  { label: "Callao", keys: byRegion("CALLAO") },
  { label: "Todas las provincias", keys: byRegion("PROVINCIA") },
];

/** Con una búsqueda se muestran a lo más estos distritos (las casillas de grupo igual actúan sobre todos los que coinciden). */
const SEARCH_LIMIT = 400;

type Groups = Map<string, Map<string, DistrictRef[]>>;

function group(districts: DistrictRef[]): Groups {
  const groups: Groups = new Map();
  for (const d of districts) {
    const provinces = groups.get(d.department) ?? new Map<string, DistrictRef[]>();
    provinces.set(d.province, [...(provinces.get(d.province) ?? []), d]);
    groups.set(d.department, provinces);
  }
  return groups;
}

export default function DistrictMultiSelect({
  value,
  onChange,
  takenBy = {},
  disabled = false,
  listClassName = "max-h-[50vh]",
}: DistrictMultiSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const selected = useMemo(() => new Set(value), [value]);
  const q = normalizePlace(query);
  const searching = q.length > 0;

  const matches = useMemo(() => (searching ? ALL.filter((d) => HAYSTACK.get(d.key)!.includes(q)) : ALL), [q, searching]);
  const groups = useMemo(() => group(matches), [matches]);
  const moving = value.filter((key) => takenBy[key]).length;

  const add = (keys: string[]) => onChange([...new Set([...value, ...keys])]);
  const remove = (keys: string[]) => {
    const drop = new Set(keys);
    onChange(value.filter((key) => !drop.has(key)));
  };
  const setMany = (keys: string[], checked: boolean) => (checked ? add(keys) : remove(keys));
  const state = (keys: string[]): boolean | "indeterminate" => {
    const on = keys.filter((key) => selected.has(key)).length;
    return on === 0 ? false : on === keys.length ? true : "indeterminate";
  };
  const toggleOpen = (department: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(department)) next.delete(department);
      else next.add(department);
      return next;
    });

  let shown = 0;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1.5 text-xs text-muted-foreground">Atajos: suman a lo que ya elegiste</p>
        <div className="flex flex-wrap gap-1.5">
          {SHORTCUTS.map((shortcut) => (
            <button
              key={shortcut.label}
              type="button"
              disabled={disabled}
              aria-label={`Sumar ${shortcut.label}`}
              onClick={() => add(shortcut.keys)}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-50"
            >
              <Plus className="size-3" aria-hidden />
              {shortcut.label}
            </button>
          ))}
          <button
            type="button"
            disabled={disabled || value.length === 0}
            onClick={() => onChange([])}
            className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50"
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Buscar distrito, provincia o departamento"
          placeholder="Buscar distrito, provincia o departamento…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="pl-8"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">{value.length} distritos elegidos</span>
        {moving > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300" role="status">
            <ArrowRightLeft className="size-3" aria-hidden />
            Se moverán {moving} distritos desde otras zonas
          </span>
        )}
      </div>

      <div className={`${listClassName} overflow-auto rounded-lg border px-3 py-1`}>
        {groups.size === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados</p>}
        {[...groups.entries()].map(([department, provinces]) => {
          const departmentKeys = [...provinces.values()].flat().map((d) => d.key);
          const expanded = searching || open.has(department);
          return (
            <div key={department} className="border-b py-2 last:border-b-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Ver ${department}`}
                  aria-expanded={expanded}
                  onClick={() => toggleOpen(department)}
                  disabled={searching}
                  className="text-muted-foreground disabled:opacity-40"
                >
                  {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                </button>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    aria-label={`Todo ${department}`}
                    checked={state(departmentKeys)}
                    disabled={disabled}
                    onCheckedChange={(checked) => setMany(departmentKeys, checked === true)}
                  />
                  {department}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({searching ? `${departmentKeys.length} que coinciden` : `todo el departamento · ${departmentKeys.length}`})
                  </span>
                </label>
              </div>
              {expanded &&
                [...provinces.entries()].map(([province, districts]) => {
                  const provinceKeys = districts.map((d) => d.key);
                  // El tope es para la búsqueda (puede traer cientos); al abrir departamentos se ve todo lo abierto.
                  const visible = searching ? districts.slice(0, Math.max(0, SEARCH_LIMIT - shown)) : districts;
                  shown += visible.length;
                  return (
                    <div key={province} className="ml-6 mt-2">
                      <label className="flex items-center gap-2 text-[13px] text-foreground/80">
                        <Checkbox
                          aria-label={`Provincia ${province}`}
                          checked={state(provinceKeys)}
                          disabled={disabled}
                          onCheckedChange={(checked) => setMany(provinceKeys, checked === true)}
                        />
                        Provincia {province} <span className="text-xs text-muted-foreground">({provinceKeys.length})</span>
                      </label>
                      <div role="group" aria-label={`Distritos de ${department} / ${province}`} className="ml-6 mt-1.5 flex flex-wrap gap-1.5">
                        {visible.map((d) => {
                          const zone = takenBy[d.key];
                          return (
                            <label
                              key={d.key}
                              title={zone ? `Ya está en ${zone}: si lo marcas, se mueve a esta zona` : undefined}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
                                selected.has(d.key) ? "border-primary bg-primary/5" : ""
                              } ${zone && !selected.has(d.key) ? "opacity-50" : ""}`}
                            >
                              <Checkbox
                                aria-label={d.district}
                                checked={selected.has(d.key)}
                                disabled={disabled}
                                onCheckedChange={(checked) => setMany([d.key], checked === true)}
                                className="size-3.5"
                              />
                              {d.district}
                              {zone && <span className="text-[10px] text-muted-foreground">en {zone}</span>}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          );
        })}
        {searching && matches.length > SEARCH_LIMIT && (
          <p className="py-2 text-xs text-muted-foreground">
            Se muestran {SEARCH_LIMIT} de {matches.length} distritos: escribe más para acotar.
          </p>
        )}
      </div>
    </div>
  );
}
