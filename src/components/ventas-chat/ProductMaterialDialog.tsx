"use client";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Sheet } from "@/types/crmContent";
import GuionMaterialList from "./GuionMaterialList";
import { materialSummary } from "./productMaterial";

export const GUION_HREF = "/comercial/ventas-chat/guion";

/**
 * «Material de venta» de un producto desde Productos en venta (v16, capítulo 16):
 * el mismo material de su ficha en Guion y material, sin salir de la lista.
 */
export default function ProductMaterialDialog({
  name,
  sheet,
  onClose,
}: {
  name: string;
  sheet: Sheet | null;
  onClose: () => void;
}) {
  const items = sheet ? sheet.materials.filter((m) => !m.payment) : [];
  const summary = materialSummary(items);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="product-material-dialog">
        <DialogHeader>
          <DialogTitle>Material de venta · {name}</DialogTitle>
          <DialogDescription>
            Fotos, videos, tabla de medidas y testimonios que la vendedora envía con un clic y que Pau usa en el chat.
          </DialogDescription>
        </DialogHeader>
        {sheet ? (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground" data-testid="product-material-summary">
              {summary || "Aún no tiene material."}
            </p>
            <GuionMaterialList
              sheetId={sheet.id}
              items={items}
              label={`Material de venta de ${name}`}
              catalogPhotos={sheet.coreProductId ? (sheet.catalogPhotos ?? []) : undefined}
              productName={name}
            />
          </div>
        ) : (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground" data-testid="product-material-no-sheet">
            Este producto aún no tiene ficha de venta. Créala en «Guion y material» (Productos · fichas), vinculada a
            este producto, y ahí sube su material.
          </p>
        )}
        <div className="flex justify-end">
          <Button asChild variant="outline" size="sm">
            <Link href={GUION_HREF}>
              <ExternalLink /> Abrir en Guion y material
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
