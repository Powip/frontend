"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { allDistricts, findDistrict, normalizePlace, type DistrictRef } from "./ubigeo";

/** FEAT-39 — elegir UN distrito escribiendo (sin tildes): distrito, provincia o departamento. */
const ALL = allDistricts();
const HAYSTACK = new Map(ALL.map((d) => [d.key, normalizePlace(`${d.district} ${d.province} ${d.department}`)]));
const labelOf = (d: DistrictRef) => `${d.district}, ${d.province} (${d.department})`;

export default function DistrictPicker({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  /** Clave del distrito elegido. */
  value: string | null;
  onChange: (district: DistrictRef | null) => void;
  disabled?: boolean;
}) {
  const selected = value ? findDistrict(value) : null;
  const [query, setQuery] = useState<string | null>(null);
  const text = query ?? (selected ? labelOf(selected) : "");
  const q = normalizePlace(query ?? "");
  const matches = useMemo(() => (q.length < 2 ? [] : ALL.filter((d) => HAYSTACK.get(d.key)!.includes(q)).slice(0, 8)), [q]);

  return (
    <div className="relative space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={`${id}-options`}
        autoComplete="off"
        placeholder="Escribe el distrito…"
        value={text}
        disabled={disabled}
        onChange={(event) => setQuery(event.target.value)}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
      />
      {matches.length > 0 && (
        <ul id={`${id}-options`} role="listbox" className="absolute z-50 mt-1 w-full rounded-md border bg-popover p-1 text-sm shadow-md">
          {matches.map((d) => (
            <li
              key={d.key}
              role="option"
              aria-selected={d.key === value}
              className="cursor-pointer rounded px-2 py-1.5 hover:bg-muted"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(d);
                setQuery(null);
              }}
            >
              {labelOf(d)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
