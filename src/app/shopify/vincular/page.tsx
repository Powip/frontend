"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import ShopifyBillingClaimNotice from "@/components/onboarding/ShopifyBillingClaimNotice";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/config/permissions.config";
import { useShopifyBillingClaim } from "@/hooks/useShopifyBillingClaim";
import { loginUrl } from "@/lib/sessionExpiry";
import { clearLinkCode, linkErrorMessage, takeLinkCode } from "@/lib/shopifyLinkCode";
import { linkShopifyApp } from "@/services/shopifyService";
import { listWarehouses, type CompanyWarehouses } from "@/services/warehousesService";
import { ShopifySyncConfigModal } from "../components/shopify-sync-config-modal";

const PAGE_PATH = "/shopify/vincular";

// Texto a revisar (Octa)
const TITLE = "Vincular tienda de Shopify";
// Texto a revisar (Octa)
const INTRO =
  "Elige la tienda y el almacén de Powip para tu tienda de Shopify. Los pedidos nuevos entrarán a esa tienda y el stock se tomará de ese almacén.";
// Texto a revisar (Octa): no viene en la tabla de textos; dice a qué empresa se vincula.
const companyLine = (companyName: string) => `Se vinculará con la empresa ${companyName}.`;
// Texto a revisar (Octa)
const STORE_LABEL = "Tienda de Powip";
// Texto a revisar (Octa)
const WAREHOUSE_LABEL = "Almacén";
// Texto a revisar (Octa)
const SUBMIT_LABEL = "Vincular tienda";
// Texto a revisar (Octa)
const SUBMITTING_LABEL = "Vinculando…";
// Texto a revisar (Octa)
const NO_CODE_MESSAGE =
  "No encontramos el código de vinculación. Abre la app de Powip en el admin de Shopify y toca «Vincular con mi cuenta de Powip».";
// Texto a revisar (Octa)
const NOT_ADMIN_MESSAGE =
  "Solo un administrador de la empresa puede vincular una tienda de Shopify. Pídele a un administrador que abra la app de Powip en Shopify.";
// Texto a revisar (Octa)
const NO_COMPANY_MESSAGE =
  "Tu usuario todavía no tiene una empresa en Powip. Termina de crearla y vuelve a tocar «Vincular con mi cuenta de Powip» en Shopify.";
// Texto a revisar (Octa)
const GO_TO_POWIP_LABEL = "Ir a Powip";
// Texto a revisar (Octa)
const NO_WAREHOUSES_MESSAGE =
  "Tu empresa todavía no tiene almacenes. Crea uno en Configuración › Almacenes y vuelve a intentarlo.";
// Texto a revisar (Octa): no viene en la tabla de textos; mismo tono que «sin almacenes».
const NO_STORES_MESSAGE = "Tu empresa todavía no tiene tiendas. Crea una en Configuración › Tiendas y vuelve a intentarlo.";
// Texto a revisar (Octa): no viene en la tabla de textos.
const WAREHOUSES_FAILED_MESSAGE = "No pudimos cargar los almacenes de tu empresa. Recarga la página para intentarlo de nuevo.";
// Texto a revisar (Octa): no vienen en la tabla de textos; son los de las listas del asistente que ya existe.
const STORE_PLACEHOLDER = "Elige una tienda";
const WAREHOUSE_PLACEHOLDER = "Elige un almacén";
// Texto a revisar (Octa)
const SYNC_LABEL = "Configurar sincronización";
// Texto a revisar (Octa)
const linkedMessage = (shopUrl: string, storeName: string) =>
  `¡Listo! ${shopUrl} quedó vinculada a ${storeName}. Puedes volver a Shopify: la app ya muestra el estado de la conexión. Ahora configura la primera sincronización.`;

const SELECT_CLASS =
  "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500";

interface LinkedStore {
  shopUrl: string;
  storeId: string;
  storeName: string;
}

function forgetCode() {
  try {
    clearLinkCode(window.sessionStorage);
  } catch {
    // Sin almacenamiento no hay nada que borrar.
  }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center p-10 mt-20">
      <Card className="w-full max-w-2xl shadow-xl border-t-4 border-t-teal-500">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">{TITLE}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">{children}</CardContent>
      </Card>
    </div>
  );
}

export default function ShopifyVincularPage() {
  const router = useRouter();
  const { auth, loading, refreshSession } = useAuth();
  // `undefined` = todavía no se leyó; `null` = no hay código.
  const [code, setCode] = useState<string | null | undefined>(undefined);
  // Mensaje que reemplaza al de «sin código» cuando el código se gastó o venció en esta página.
  const [spentMessage, setSpentMessage] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<CompanyWarehouses | null>(null);
  const [warehousesFailed, setWarehousesFailed] = useState(false);
  const [chosenStoreId, setChosenStoreId] = useState("");
  const [chosenWarehouseId, setChosenWarehouseId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linked, setLinked] = useState<LinkedStore | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const company = auth?.company ?? null;
  const isAdmin = hasAdminAccess(auth?.user?.role);
  const canLink = !!code && !!company && isAdmin;

  // Sin empresa, el plan que la tienda contrató en Shopify se asocia a la cuenta para que pueda crear la empresa.
  // «Sin empresa» es el mismo criterio que el guard de rutas: ni `company` cargada ni `user.companyId`.
  // Renovar la sesión no cambia el código ni la empresa, así que el aviso se mantiene.
  const { state: claim, retry: retryClaim } = useShopifyBillingClaim({
    code: code ?? null,
    enabled: !!code && !!auth && !company && !auth.user?.companyId,
    onActivated: refreshSession,
  });

  // Primero se lee el código (queda guardado y sale de la URL); recién después puede mandar al login.
  useEffect(() => {
    setCode(takeLinkCode(window));
  }, []);

  useEffect(() => {
    if (!loading && !auth) router.replace(loginUrl(PAGE_PATH));
  }, [loading, auth, router]);

  useEffect(() => {
    if (!canLink) return;
    let cancelled = false;
    listWarehouses()
      .then((data) => {
        if (!cancelled) setWarehouses(data);
      })
      .catch(() => {
        if (!cancelled) setWarehousesFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [canLink]);

  const stores = company?.stores ?? [];
  const activeWarehouses = warehouses?.warehouses.filter((warehouse) => warehouse.status) ?? [];
  const storeId = chosenStoreId || (stores.length === 1 ? stores[0].id : "");
  const defaultWarehouseId =
    warehouses?.links.find(
      (link) => link.store_id === storeId && link.is_default && activeWarehouses.some((w) => w.id === link.inventory_id),
    )?.inventory_id ?? "";
  const warehouseId = chosenWarehouseId ?? defaultWarehouseId;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code || !storeId || !warehouseId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await linkShopifyApp({ code, storeId, inventoryId: warehouseId });
      forgetCode();
      const linkedStoreId = result.storeId || storeId;
      setLinked({
        shopUrl: result.shopUrl,
        storeId: linkedStoreId,
        storeName: stores.find((store) => store.id === linkedStoreId)?.name ?? "",
      });
      setModalOpen(true);
    } catch (err) {
      // El mensaje sale de los textos propios, no del error de la solicitud.
      const message = linkErrorMessage(err);
      if ((err as { response?: { status?: unknown } } | null)?.response?.status === 410) {
        forgetCode();
        setCode(null);
        setSpentMessage(message);
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !auth || code === undefined) {
    return <PowipPulseLoader label="Cargando..." />;
  }

  // Una vez vinculada, la pantalla de éxito manda sobre cualquier otro estado (por ejemplo, una respuesta tardía de otro envío).
  if (linked && company) {
    return (
      <Shell>
        <div className="flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50 p-6 dark:border-teal-800 dark:bg-teal-900/20">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-6 w-6 shrink-0 text-green-500" />
          <p className="text-sm text-teal-700 dark:text-teal-400">{linkedMessage(linked.shopUrl, linked.storeName)}</p>
        </div>
        <Button
          onClick={() => setModalOpen(true)}
          className="w-full bg-teal-600 hover:bg-teal-700 text-white shadow-md transition active:scale-95"
        >
          <Settings2 className="mr-2 h-4 w-4" />
          {SYNC_LABEL}
        </Button>
        <ShopifySyncConfigModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          shopUrl={linked.shopUrl}
          companyId={company.id}
          storeId={linked.storeId}
          storeOptions={stores}
        />
      </Shell>
    );
  }

  if (!code) {
    return (
      <Shell>
        <p className="text-gray-600 dark:text-gray-300">{spentMessage ?? NO_CODE_MESSAGE}</p>
      </Shell>
    );
  }

  if (!company) {
    // El código vencido no se puede reintentar: el aviso es solo el mensaje (el hook ya lo borró).
    if (claim.kind === "error" && claim.expired) {
      return (
        <Shell>
          <p role="alert" className="text-gray-600 dark:text-gray-300">
            {claim.message}
          </p>
        </Shell>
      );
    }
    if (claim.kind !== "idle" && claim.kind !== "not_required") {
      return (
        <Shell>
          <ShopifyBillingClaimNotice state={claim} onRetry={retryClaim} />
        </Shell>
      );
    }
    return (
      <Shell>
        <p className="text-gray-600 dark:text-gray-300">{NO_COMPANY_MESSAGE}</p>
        <Button onClick={() => router.push("/dashboard")} className="bg-teal-600 hover:bg-teal-700 text-white">
          {GO_TO_POWIP_LABEL}
        </Button>
      </Shell>
    );
  }

  if (!isAdmin) {
    return (
      <Shell>
        <p className="text-gray-600 dark:text-gray-300">{NOT_ADMIN_MESSAGE}</p>
      </Shell>
    );
  }

  if (warehousesFailed) {
    return (
      <Shell>
        <p role="alert" className="text-sm text-red-600">
          {WAREHOUSES_FAILED_MESSAGE}
        </p>
      </Shell>
    );
  }

  if (stores.length === 0) {
    return (
      <Shell>
        <p className="text-gray-600 dark:text-gray-300">{NO_STORES_MESSAGE}</p>
      </Shell>
    );
  }

  if (!warehouses) {
    return <PowipPulseLoader label="Cargando..." />;
  }

  if (activeWarehouses.length === 0) {
    return (
      <Shell>
        <p className="text-gray-600 dark:text-gray-300">{NO_WAREHOUSES_MESSAGE}</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="text-gray-600 dark:text-gray-300">{INTRO}</p>
      {company.name && <p className="text-sm font-medium text-gray-700 dark:text-gray-200">{companyLine(company.name)}</p>}
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="shopify-link-store" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
            {STORE_LABEL}
          </label>
          <select
            id="shopify-link-store"
            value={storeId}
            onChange={(e) => {
              setChosenStoreId(e.target.value);
              // Al cambiar de tienda vuelve el almacén por defecto de la nueva.
              setChosenWarehouseId(null);
              setError(null);
            }}
            className={SELECT_CLASS}
          >
            <option value="">{STORE_PLACEHOLDER}</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="shopify-link-warehouse" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
            {WAREHOUSE_LABEL}
          </label>
          <select
            id="shopify-link-warehouse"
            value={warehouseId}
            onChange={(e) => {
              setChosenWarehouseId(e.target.value);
              setError(null);
            }}
            className={SELECT_CLASS}
          >
            <option value="">{WAREHOUSE_PLACEHOLDER}</option>
            {activeWarehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <Button
          type="submit"
          disabled={!storeId || !warehouseId || submitting}
          className="w-full bg-teal-600 hover:bg-teal-700 text-white shadow-md transition active:scale-95"
        >
          {submitting ? SUBMITTING_LABEL : SUBMIT_LABEL}
        </Button>
      </form>
    </Shell>
  );
}
