"use client";
import { useState, useEffect } from "react";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { useQuery } from "@tanstack/react-query";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { fetchBusinessInventoryItems, filterBusinessInventoryItems } from "@/services/businessInventoryItemsService";
import { resolveOrderInventory } from "@/services/orderInventoryService";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  X,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { InventoryItemForSale } from "@/interfaces/IProduct";

interface CartItem {
  id: string;
  inventoryItemId: string;
  variantId: string;
  productName: string;
  sku: string;
  attributes?: Record<string, string>;
  quantity: number;
  price: number;
  discountAmount: number;
}

interface Props {
  open: boolean;
  orderId: string;
  onClose: () => void;
  onProductsAdded?: () => void;
}

export default function AddProductsModal({
  open,
  orderId,
  onClose,
  onProductsAdded,
}: Props) {
  const { auth } = useAuth();
  const warehouses = useBusinessInventories();
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [page, setPage] = useState(1);
  const companyId = auth?.company?.id ?? "";
  const api = process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas;
  const origin = useQuery({
    queryKey: ["order-stock-origin", companyId, auth?.user?.id, orderId],
    queryFn: async ({ signal }) => {
      const { data } = await axiosAuth.get(`${api}/order-header/${orderId}`, { signal });
      return resolveOrderInventory(data, companyId, warehouses.inventories);
    },
    enabled: open && Boolean(orderId && auth?.accessToken && companyId) && warehouses.isSuccess,
    retry: false,
    staleTime: 0,
  });
  const inventoryId = origin.data?.id;
  const stock = useQuery({
    queryKey: ["order-stock-products", companyId, auth?.user?.id, orderId, inventoryId],
    queryFn: ({ signal }) => fetchBusinessInventoryItems({ inventories: origin.data ? [origin.data] : [], companyId, accessToken: auth?.accessToken ?? "", signal, excludeArchived: true }),
    enabled: open && Boolean(inventoryId) && origin.isSuccess, retry: false,
  });
  const allProducts = filterBusinessInventoryItems(stock.data ?? [], "all", query);
  const products = allProducts.slice(0, page * 20);
  const meta = { total: allProducts.length, totalPages: Math.ceil(allProducts.length / 20) };
  const loading = warehouses.isPending || (warehouses.isSuccess && origin.isPending) || (origin.isSuccess && stock.isPending);
  const loadError = warehouses.error || origin.error || stock.error;
  useEffect(() => { setCart([]); setQuery(""); setPage(1); }, [open, orderId, companyId, auth?.user?.id]);
  useEffect(() => { setPage(1); }, [query]);
  const handleLoadMore = () => setPage((previous) => previous + 1);

  const addToCart = (product: InventoryItemForSale) => {
    setCart((prev) => {
      const existing = prev.find(
        (p) =>
          p.inventoryItemId === product.inventoryItemId &&
          p.variantId === product.variantId,
      );
      if (existing) {
        return prev.map((p) =>
          p.id === existing.id ? { ...p, quantity: p.quantity + 1 } : p,
        );
      }
      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          inventoryItemId: product.inventoryItemId,
          variantId: product.variantId,
          productName: product.productName,
          sku: product.sku,
          attributes: product.attributes,
          quantity: 1,
          price: product.price,
          discountAmount: 0,
        },
      ];
    });
  };

  const updateQuantity = (cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === cartItemId
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  };

  const updateItemSubtotal = (cartItemId: string, newSubtotal: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id === cartItemId) {
          const basePrice = item.price * item.quantity;
          const discount = Math.max(0, basePrice - newSubtotal);
          return { ...item, discountAmount: discount };
        }
        return item;
      }),
    );
  };

  const updateGrandTotal = (newGrandTotal: number) => {
    const currentBaseTotal = cart.reduce(
      (acc, item) => acc + item.price * item.quantity,
      0,
    );
    if (currentBaseTotal === 0) return;

    const totalDiscountNeeded = Math.max(0, currentBaseTotal - newGrandTotal);

    setCart((prev) => {
      // Distribuir el descuento proporcionalmente basándose en el precio base de cada item
      return prev.map((item) => {
        const itemBasePrice = item.price * item.quantity;
        const itemProportion = itemBasePrice / currentBaseTotal;
        const itemDiscount = totalDiscountNeeded * itemProportion;
        return { ...item, discountAmount: itemDiscount };
      });
    });
  };

  const handleSubmit = async () => {
    if (!inventoryId || loadError || cart.length === 0) {
      toast.error("Agrega al menos un producto");
      return;
    }

    setSubmitting(true);
    try {
      // Primero obtener el pedido actual para tener los items existentes
      const orderRes = await axiosAuth.get(
        `${api}/order-header/${orderId}`,
      );
      const currentOrder = orderRes.data;
      const currentInventory = resolveOrderInventory(currentOrder, companyId, warehouses.inventories);
      if (currentInventory.id !== inventoryId) throw new Error("El origen del pedido cambió. Vuelve a cargarlo antes de agregar productos.");

      // Preparar los items existentes (sin modificar)
      const existingItems = currentOrder.items.map((item: any) => ({
        id: item.id,
        productVariantId: item.productVariantId || undefined,
        sku: item.sku,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice) || 0,
        discountType: item.discountType || "NONE",
        discountAmount: Number(item.discountAmount) || 0,
        attributes: item.attributes || {},
        isPromoItem: !!item.isPromoItem,
        addedByUserId: item.addedByUserId || undefined,
        addedAt: item.addedAt,
        imageUrl: item.imageUrl || undefined,
      }));

      // Preparar los nuevos items con flag de promo
      const newItems = cart.map((item) => ({
        productVariantId: item.variantId || undefined,
        sku: item.sku,
        productName: item.productName,
        quantity: item.quantity || 1,
        unitPrice: Number(item.price) || 0,
        discountType: item.discountAmount > 0 ? "FIXED" : "NONE",
        discountAmount: Number(item.discountAmount) || 0,
        attributes: item.attributes || {},
        isPromoItem: true,
        addedByUserId: auth?.user?.id || undefined,
        addedAt: new Date().toISOString(),
      }));

      // Combinar todos los items
      const allItems = [...existingItems, ...newItems];

      // Actualizar el pedido
      await axiosAuth.put(
        `${api}/order-header/${orderId}`,
        {
          items: allItems,
          userId: auth?.user?.id || undefined,
          sellerName: auth?.user?.name || undefined,
          userEmail: auth?.user?.email || undefined,
        },
      );

      toast.success("Productos agregados correctamente");
      setCart([]);
      setQuery("");
      onProductsAdded?.();
      onClose();
    } catch (err) {
      // El mensaje del servidor explica por qué no se pudo; el de axios es solo el código HTTP.
      const failure = err as {
        isAxiosError?: boolean;
        message?: string;
        response?: { data?: { message?: string | string[] } };
      };
      const serverMessage = failure.response?.data?.message;
      toast.error(
        (Array.isArray(serverMessage) ? serverMessage.join(", ") : serverMessage) ||
          (!failure.isAxiosError && failure.message) ||
          "No se pudieron agregar los productos. Vuelve a intentarlo.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setCart([]);
    setQuery("");
    onClose();
  };

  const cartBaseTotal = cart.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0,
  );

  const cartTotalDiscounts = cart.reduce(
    (acc, item) => acc + item.discountAmount,
    0,
  );

  const cartFinalTotal = cartBaseTotal - cartTotalDiscounts;

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => !o && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5" />
            Agregar productos - Promo del día
          </DialogTitle>
          <DialogDescription>
            Agrega productos adicionales a esta orden. Puedes ajustar cantidades y precios.
          </DialogDescription>
        </DialogHeader>
        {loadError ? <div role="alert" className="rounded border border-destructive p-3">{loadError instanceof Error ? loadError.message : "No se pudo cargar el almacén del pedido."} <Button variant="outline" onClick={() => { void warehouses.refetch(); if (warehouses.isSuccess) void origin.refetch(); if (origin.isSuccess) void stock.refetch(); }}>Reintentar</Button></div> : origin.data ? <p className="text-sm text-muted-foreground">Almacén de origen: {origin.data.name}{origin.data.storeName ? ` · ${origin.data.storeName}` : ""}</p> : null}
        <div className="flex-1 overflow-auto space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar productos por nombre o SKU..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Lista de productos */}
          {loading && products.length === 0 ? (
            <div className="flex items-center justify-center p-8 bg-muted/20 rounded-lg border border-dashed">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mr-2" />
              <p className="text-sm text-muted-foreground">
                Cargando productos...
              </p>
            </div>
          ) : products.length > 0 ? (
            <div className="border rounded-lg divide-y max-h-96 overflow-y-auto">
              {products.map((product) => (
                <div
                  key={`${product.inventoryItemId}-${product.variantId}`}
                  className="p-3 flex items-center justify-between hover:bg-muted/50"
                >
                  <div className="flex-1">
                    <p className="font-medium text-sm">{product.productName}</p>
                    <div className="flex gap-2 text-xs text-muted-foreground">
                      <span>SKU: {product.sku}</span>
                      <span>•</span>
                      <span>S/{product.price.toFixed(2)}</span>
                      {product.availableStock <= 0 && (
                        <>
                          <span>•</span>
                          <Badge variant="outline" className="text-xs">
                            Sin stock
                          </Badge>
                        </>
                      )}
                    </div>

                    {product.attributes && (
                      <div className="flex gap-1 mt-1">
                        {Object.entries(product.attributes).map(([k, v]) => (
                          <Badge
                            key={k}
                            variant="secondary"
                            className="text-xs"
                          >
                            {k}: {v}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => addToCart(product)}
                    disabled={product.availableStock <= 0}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-sm text-muted-foreground p-6">
              No se encontraron productos
            </div>
          )}

          {meta && page < meta.totalPages && (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={handleLoadMore}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Cargar más productos ({products.length} de {meta.total})
            </Button>
          )}

          {/* Carrito */}
          {cart.length > 0 && (
            <div className="border border-primary/30 rounded-lg p-3 bg-primary/5">
              <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                <ShoppingCart className="h-4 w-4" />
                Productos a agregar ({cart.length})
              </h4>
              <div className="space-y-2">
                {cart.map((item) => {
                  const itemSubtotal =
                    item.price * item.quantity - item.discountAmount;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between bg-background rounded p-2"
                    >
                      <div className="flex-1 mr-4">
                        <p className="text-sm font-medium">
                          {item.productName}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            S/{item.price.toFixed(2)} x {item.quantity} =
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground">
                              S/
                            </span>
                            <Input
                              type="number"
                              step="0.01"
                              value={itemSubtotal === 0 ? "" : itemSubtotal}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateItemSubtotal(
                                  item.id,
                                  val === "" ? 0 : Number(val),
                                );
                              }}
                              className="h-6 w-20 text-xs px-1"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.id, -1)}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-8 text-center text-sm">
                          {item.quantity}
                        </span>
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          onClick={() => updateQuantity(item.id, 1)}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          onClick={() => removeFromCart(item.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 pt-2 border-t flex justify-between items-center">
                <span className="font-semibold">Total Promo:</span>
                <div className="flex items-center gap-1">
                  <span className="font-bold text-lg">S/</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={cartFinalTotal === 0 ? "" : cartFinalTotal}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateGrandTotal(val === "" ? 0 : Number(val));
                    }}
                    className="h-9 w-28 font-bold text-lg text-right"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={handleClose} disabled={submitting}>
            <X className="h-4 w-4 mr-1" />
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={cart.length === 0 || submitting || loading || Boolean(loadError)}
          >
            {submitting ? "Agregando..." : "Confirmar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
