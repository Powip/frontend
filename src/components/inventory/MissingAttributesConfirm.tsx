"use client";

/** Confirmación para unir una variante sin talla ni color con otra que sí los tiene. */
export function MissingAttributesConfirm({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="font-semibold">Confirmo que son el mismo producto.</span> Una de las dos no tiene talla, color ni otra opción
        cargada: revisa que sea la pareja correcta, porque no se puede deshacer.
      </span>
    </label>
  );
}
