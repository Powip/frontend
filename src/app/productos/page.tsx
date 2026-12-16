"use client";

import BusinessProductCatalog from "@/components/products/BusinessProductCatalog";
import { Button } from "@/components/ui/button";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import LazyFallback from "@/components/shared/LazyFallback";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/config/permissions.config";

// El listado no necesita el alta ni los asistentes (Excel trae ~250 kB de librería): cada uno baja al elegirlo.
// Crear producto v2 reemplaza al selector «Elige cómo cargar»; el formulario anterior queda solo para editar (`?edit=`).
const CreateProductV2 = dynamic(() => import("./create-product-v2/CreateProductV2"), { loading: LazyFallback });
const ProductCreateForm = dynamic(() => import("./create-product/create-product"), { loading: LazyFallback });
const ExcelImportWizard = dynamic(() => import("@/components/excel/ExcelImportWizard"), { loading: LazyFallback });
const ShopifySyncWizard = dynamic(() => import("./shopify-sync-wizard"), { loading: LazyFallback });

function ProductosContent() {
  const searchParams = useSearchParams();
  const editVariantId = searchParams.get("edit");
  // FEAT-24 SEC (sec6b): sincronizar con Shopify es solo de un administrador (ms-integrations da 403).
  const { auth } = useAuth();
  const canSyncShopify = hasAdminAccess(auth?.user?.role);
  const [mode, setMode] = useState<"list" | "create" | "excel" | "shopify">("list");

  /* Editar sigue en el formulario anterior. */
  if (editVariantId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <div className="w-full p-6"><Link href="/productos"><Button type="button" variant="outline" onClick={() => setMode("list")}>Volver al catálogo</Button></Link></div>
        <ProductCreateForm editVariantId={editVariantId} />
      </div>
    );
  }

  if (mode === "create") {
    return (
      <CreateProductV2
        onBack={() => setMode("list")}
        onExcel={() => setMode("excel")}
        onShopify={canSyncShopify ? () => setMode("shopify") : undefined}
      />
    );
  }

  if (mode === "excel") {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <ExcelImportWizard onBack={() => setMode("list")} />
      </div>
    );
  }

  if (mode === "shopify" && canSyncShopify) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <ShopifySyncWizard onBack={() => setMode("list")} />
      </div>
    );
  }

  return <BusinessProductCatalog onCreate={() => setMode("create")} />;
}

export default function Productos() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          Cargando...
        </div>
      }
    >
      <ProductosContent />
    </Suspense>
  );
}
