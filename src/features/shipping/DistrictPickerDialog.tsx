"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DistrictMultiSelect from "./DistrictMultiSelect";

/**
 * FEAT-39 — elegir distritos en una ventana propia (alto fijo, scroll adentro) en vez de abrir la lista dentro del
 * formulario que la llama, que se estiraba hasta tapar la pantalla. Los cambios van directo a `onChange`; «Listo» cierra.
 */
export default function DistrictPickerDialog({
  title,
  description,
  value,
  onChange,
  onClose,
}: {
  title: string;
  description: string;
  value: string[];
  onChange: (keys: string[]) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-6 py-4 pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <DistrictMultiSelect value={value} onChange={onChange} listClassName="max-h-[45vh]" />
        </div>
        <DialogFooter className="border-t px-6 py-3">
          <Button type="button" onClick={onClose}>
            Listo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
