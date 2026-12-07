'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import axiosAuth from '@/lib/axiosAuth';
import { parseShopifySyncError } from '@/lib/shopifyStock';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

interface ShopifySyncConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopUrl: string;
  companyId: string;
  /**
   * Tienda de Powip ya vinculada a la tienda de Shopify ("" si no hay). FEAT-24 SEC (sec6b): antes iba siempre la
   * primera tienda de la empresa; ms-integrations usa la vinculada y, sin vínculo, exige una tienda de la empresa.
   */
  storeId: string;
  /** Tiendas de la empresa para elegir cuando no hay vínculo (con una sola, queda elegida). */
  storeOptions?: { id: string; name: string }[];
}

export function ShopifySyncConfigModal({
  isOpen,
  onClose,
  shopUrl,
  companyId,
  storeId,
  storeOptions = [],
}: ShopifySyncConfigModalProps) {
  const needsStoreChoice = !storeId;
  const onlyStoreId = storeOptions.length === 1 ? storeOptions[0].id : '';
  const [chosenStoreId, setChosenStoreId] = useState('');
  const selectedStoreId = chosenStoreId || onlyStoreId;
  const targetStoreId = storeId || selectedStoreId;
  const [productStrategy, setProductStrategy] = useState<'all' | 'from_orders'>('all');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleConfirm = async () => {
    if (!targetStoreId) {
      toast.error('Elige la tienda de Powip donde entran las ventas.');
      return;
    }
    setLoading(true);
    try {
      // FEAT-24 SEC: con la sesión (admin de la empresa de la tienda). ms-integrations toma la empresa del token;
      // `companyId` se sigue mandando para el backend anterior, que lo exige.
      await axiosAuth.post(
        `${process.env.NEXT_PUBLIC_API_INTEGRATIONS}/shopify/confirm-sync/${shopUrl}`,
        {
          companyId,
          storeId: targetStoreId,
          // Los carritos ya no se importan; el campo se sigue mandando porque la solicitud lo exige.
          checkouts: { enabled: false },
          products: { strategy: productStrategy },
        },
      );
      setSuccess(true);
      toast.success('Sincronización iniciada correctamente');
    } catch (err: unknown) {
      const fallback =
        err instanceof Error ? err.message : 'Error al iniciar sincronización';
      toast.error(parseShopifySyncError(err, fallback));
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSuccess(false);
    setProductStrategy('all');
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            {success ? 'Sincronización iniciada' : 'Configurar sincronización inicial'}
          </DialogTitle>
          {!success && (
            <p className="text-sm text-muted-foreground">Tienda: {shopUrl}</p>
          )}
        </DialogHeader>

        {success ? (
          <div className="py-4">
            <p className="text-gray-600">
              Los datos se están importando en segundo plano. Puedes cerrar esta ventana.
            </p>
          </div>
        ) : (
          <div className="space-y-5 py-2">
            {/* Tienda de Powip: solo si la tienda de Shopify todavía no está vinculada a una */}
            {needsStoreChoice && (
              <div>
                <label htmlFor="shopify-sync-store" className="text-sm font-medium text-gray-700 mb-1 block">
                  Tienda de Powip
                </label>
                {storeOptions.length === 0 ? (
                  <p className="text-sm text-red-600">
                    Tu empresa no tiene tiendas en Powip. Crea una antes de sincronizar.
                  </p>
                ) : (
                  <select
                    id="shopify-sync-store"
                    value={selectedStoreId}
                    onChange={(e) => setChosenStoreId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">Elige una tienda</option>
                    {storeOptions.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Ventas */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">Ventas</p>
              <p className="text-sm text-gray-600">
                Las ventas se sincronizarán a partir de hoy{' '}
                {new Date().toLocaleDateString('es-PE', {
                  timeZone: 'America/Lima',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
                .
              </p>
            </div>

            {/* Productos */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">
                Estrategia de productos
              </p>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input
                    type="radio"
                    name="productStrategy"
                    value="all"
                    checked={productStrategy === 'all'}
                    onChange={() => setProductStrategy('all')}
                  />
                  Importar todo el catálogo
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input
                    type="radio"
                    name="productStrategy"
                    value="from_orders"
                    checked={productStrategy === 'from_orders'}
                    onChange={() => setProductStrategy('from_orders')}
                  />
                  Solo productos de las ventas importadas
                </label>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          {success ? (
            <Button
              onClick={handleClose}
              className="w-full bg-teal-600 hover:bg-teal-700 text-white"
            >
              Cerrar
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleClose} disabled={loading}>
                Cancelar
              </Button>
              <Button
                onClick={handleConfirm}
                disabled={loading || !targetStoreId}
                className="bg-teal-600 hover:bg-teal-700 text-white min-w-[160px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Iniciando...
                  </>
                ) : (
                  'Iniciar sincronización'
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
