"use client";

import dynamic from "next/dynamic";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import LazyFallback from "@/components/shared/LazyFallback";

// El asistente trae la librería de Excel (~250 kB): solo se descarga al abrir el modal.
const ExcelImportWizard = dynamic(() => import("@/components/excel/ExcelImportWizard"), { loading: LazyFallback });

interface ImportExcelModalProps {
  open: boolean;
  onClose: () => void;
  inventoryId: string;
  onSuccess: () => void;
}

export default function ImportExcelModal({
  open,
  onClose,
  inventoryId,
  onSuccess,
}: ImportExcelModalProps) {
  const handleBack = () => {
    onSuccess();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar Productos desde Excel</DialogTitle>
          <DialogDescription>
            Usa el asistente para importar productos de forma masiva.
          </DialogDescription>
        </DialogHeader>
        <ExcelImportWizard onBack={handleBack} inventoryId={inventoryId || undefined} />
      </DialogContent>
    </Dialog>
  );
}
