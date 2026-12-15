"use client";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useGeneralMaterials, useScript } from "@/hooks/useCrmContent";
import ContentAdminGate from "./ContentAdminGate";
import { ContentError, ContentLoading } from "./ContentStatus";
import GuionCatalogBox from "./GuionCatalogBox";
import GuionEditor from "./GuionEditor";
import GuionMaterialList from "./GuionMaterialList";
import GuionPlaybook from "./GuionPlaybook";
import GuionProductMaterial from "./GuionProductMaterial";
import { FichaObjections } from "./FichaProduct";
import GuionReads from "./GuionReads";
import GuionSheetsManager from "./GuionSheetsManager";
import GuionTestimonies from "./GuionTestimonies";

function GuionBody() {
  const { isAdmin } = useCrmMe();
  const script = useScript(isAdmin);
  const general = useGeneralMaterials(isAdmin);
  const payments = general.data?.filter((m) => m.payment) ?? [];
  const others = general.data?.filter((m) => !m.payment) ?? [];

  return (
    <div className="space-y-4">
      {script.isLoading && <ContentLoading label="Cargando guion…" />}
      {script.isError && <ContentError error={script.error} onRetry={() => script.refetch()} />}
      {isAdmin && <GuionEditor />}
      {script.data && <GuionPlaybook script={script.data} editable={isAdmin} />}
      <GuionReads enabled={isAdmin} />

      <section aria-labelledby="guion-material" className="space-y-3 rounded-md border bg-card p-4">
        <div>
          <h2 id="guion-material" className="text-base font-semibold">
            Material del negocio
          </h2>
          <p className="text-sm text-muted-foreground">
            Catálogo, métodos de pago y políticas: enlaces que las vendedoras copian al chat desde «Respuestas».
          </p>
        </div>
        {isAdmin && <GuionCatalogBox />}
        {general.isLoading && <ContentLoading />}
        {general.isError && <ContentError error={general.error} onRetry={() => general.refetch()} />}
        {general.data && (
          <>
            <GuionMaterialList items={others} label="Material del negocio" />
            <div className="space-y-2 border-t pt-3">
              <h3 className="text-sm font-semibold">Métodos de pago</h3>
              <p className="text-xs text-muted-foreground">
                Yape, Plin, cuentas o POWIP Link. Pau los usa para responder «¿cómo pago?».
              </p>
              <GuionMaterialList items={payments} label="Métodos de pago" payment />
            </div>
          </>
        )}
      </section>

      {isAdmin && <GuionTestimonies />}
      {isAdmin && <GuionProductMaterial />}
      {isAdmin && <FichaObjections />}

      <GuionSheetsManager />
    </div>
  );
}

/**
 * La vendedora no edita el guion: ve el material de venta de los productos y agrega el suyo
 * (fotos del catálogo, archivos desde la PC o enlaces). Solo cambia o quita lo que agregó.
 */
function SellerMaterialBody() {
  return (
    <div className="space-y-4">
      <p role="note" className="rounded-md border bg-muted p-3 text-sm text-muted-foreground">
        Agrega fotos, videos, audios o tablas de medidas a los productos de tus tiendas. Las fotos del catálogo ya
        están listas para enviar. El guion lo edita la administradora.
      </p>
      <GuionProductMaterial />
    </div>
  );
}

export default function GuionView() {
  const { isAdmin } = useCrmMe();
  if (!isAdmin) return <SellerMaterialBody />;
  return (
    <ContentAdminGate>
      <GuionBody />
    </ContentAdminGate>
  );
}
