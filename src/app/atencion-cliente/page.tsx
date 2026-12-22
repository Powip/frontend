"use client";

import { useEffect, useState } from "react";
import { CodV3View } from "@/components/atencion-cliente/cod-v3/CodV3View";
import { OrderDetailModalProvider, useOrderDetailModal } from "@/components/orders/OrderDetailModal";
import { Button } from "@/components/ui/button";
import { useContextoCod } from "@/hooks/useCod";
import type { ContextoCod } from "@/services/codService";
import { AtencionClienteClasica } from "./AtencionClienteClasica";

/** Gestión COD v3 (FEAT-42) en las empresas que la tienen; en las demás, la pantalla de siempre. */
export default function AtencionClientePage() {
  const contexto = useContextoCod();
  const [clasica, setClasica] = useState(false);
  useEffect(() => {
    // Enlaces de otras pantallas (`?tab=correcciones`, `?vista=mesa`) que por ahora solo entiende la clásica.
    const params = new URLSearchParams(window.location.search);
    if (params.has("tab") || params.has("vista")) setClasica(true);
  }, []);

  if (!contexto) return <AtencionClienteClasica />;
  if (clasica) {
    return (
      <>
        <div className="px-6 pt-4"><Button variant="outline" size="sm" onClick={() => setClasica(false)}>Volver a Gestión COD</Button></div>
        <AtencionClienteClasica />
      </>
    );
  }
  return (
    <OrderDetailModalProvider editLeadInPlace>
      <CodV3 contexto={contexto} onOtrasColas={() => setClasica(true)} />
    </OrderDetailModalProvider>
  );
}

function CodV3(props: { contexto: ContextoCod; onOtrasColas: () => void }) {
  const { openOrderDetail } = useOrderDetailModal();
  return <CodV3View {...props} onAbrirLead={openOrderDetail} />;
}
