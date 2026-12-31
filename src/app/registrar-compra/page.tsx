"use client";

import { MAX_ITEM_UNITS, MAX_ITEM_UNITS_MESSAGE, largeQuantityConfirmText, needsQuantityConfirmation } from "@/lib/stockLimits";
import { attributeTexts, matchesSearch } from "@/lib/productSearch";
import { IGV_RATE, previewOrder } from "@/lib/purchaseOrders";
import { roundCost } from "@/lib/purchaseCosts";
import { writtenCost } from "@/lib/catalog/productCost";
import { getInventoryRules } from "@/services/warehousesService";
import { getVariantCosts } from "@/services/purchasesService";
import { formatVariantLabel } from "@/lib/variantAttributes";
import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { toast } from "sonner";
import { canCorrectTrackingRequest, createTrackedPurchase, isTracked, parseUnitCodes, purchaseLinePayload, trackingError, validateUnitCodes, type InventoryUnit, type TrackingMode } from "@/services/inventoryTrackingService";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  Search,
  ShoppingCart,
  Package,
  AlertTriangle,
  Loader2,
  Calendar,
  FileText,
  CreditCard,
  Users,
} from "lucide-react";

import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { IgvModeSelector } from "@/components/compras/IgvModeSelector";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";

interface Supplier {
  id: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  isActive: boolean;
}

interface ProductVariant {
  trackingMode?: TrackingMode;
  inventoryItemId: string;
  variantId: string;
  productName: string;
  sku: string;
  price: number;
  priceBase: number;
  priceVta: number;
  /** Costo promedio de Inventario, sin IGV. `null` = no tiene o no se pudo leer. */
  averageCost?: number | null;
  attributes: Record<string, string>;
  availableStock: number;
  supplierId: string | null;
  supplierName: string | null;
  brandId: string | null;
  brandName: string | null;
  physicalStock: number;
}

interface CartItem {
  trackingMode?: TrackingMode;
  codesText: string;
  units?: InventoryUnit[];
  id: string;
  inventoryItemId: string;
  variantId: string;
  productName: string;
  sku: string;
  attributes: Record<string, string>;
  quantity: number;
  /** `null` = falta escribirlo. */
  unitCost: number | null;
  /** Promedio (sin IGV) del que salió `unitCost`. Falta si se escribió a mano o vino del costo escrito al crear. */
  sourceAverage?: number;
  supplierId: string;
  supplierName: string;
  brandName: string;
  currentStock: number;
}

const RECEIPT_TYPES = [
  { value: "FACTURA", label: "Factura Electrónica" },
  { value: "BOLETA", label: "Boleta de Venta" },
  { value: "NOTA_CREDITO", label: "Nota de Crédito" },
  { value: "GUIA_REMISION", label: "Guía de Remisión" },
];

const PAYMENT_METHODS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TRANSFERENCIA", label: "Transferencia Bancaria" },
  { value: "TARJETA", label: "Tarjeta de Crédito/Débito" },
  { value: "CREDITO", label: "Crédito" },
];

export default function RegistrarCompraPage() {
  const { auth } = useAuth();
  return <RegistrarCompraForm key={`${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}`} />;
}

function RegistrarCompraForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // FEAT-24 H0: una compra recibida no se edita; el enlace viejo ?edit= solo avisa.
  const editPurchaseId = searchParams.get("edit");

  const { auth } = useAuth();
  const warehouseQuery = useBusinessInventories();
  const inventories = warehouseQuery.inventories;

  const companyId = auth?.company?.id;

  // Step control
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);

  const [confirmLargeQuantity, setConfirmLargeQuantity] = useState(false);
  const [quantityError, setQuantityError] = useState("");

  // Step 1 fields
  const [receiptType, setReceiptType] = useState("FACTURA");
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [notes, setNotes] = useState("");

  // Inventory selection
  const [selectedInventoryId, setSelectedInventoryId] = useState<string>("");

  // Products
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<ProductVariant[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsPage, setProductsPage] = useState(1);
  const [productsMeta, setProductsMeta] = useState<{
    total: number;
    totalPages: number;
  } | null>(null);

  // Suppliers
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [suppliersLoading, setSuppliersLoading] = useState(false);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
  const [bulkCost, setBulkCost] = useState("");
  // Filtro del carrito: mismas reglas de palabras sueltas que el buscador de productos.
  const [cartFilter, setCartFilter] = useState("");
  // IGV: por defecto los precios se escriben SIN IGV; con el interruptor se escriben CON IGV y el costo se guarda sin IGV.
  const [pricesIncludeIgv, setPricesIncludeIgv] = useState(false);
  const [igvAffected, setIgvAffected] = useState(true);

  // Submitting
  const [isSubmitting, setIsSubmitting] = useState(false);
  const active = useRef(true);
  const searchVersion = useRef(0);
  useEffect(() => { active.current = true; return () => { active.current = false; searchVersion.current++; }; }, []);
  const [pendingTracked, setPendingTracked] = useState<Record<string, unknown> | null>(null);
  const pendingTrackedRef = useRef<Record<string, unknown> | null>(null);
  const [canCorrect, setCanCorrect] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const recoveryKey = `powip:tracked-purchase:v1:${companyId}:${auth?.user?.id}`;
  const clearRecovery = () => {
    try { sessionStorage.removeItem(recoveryKey); } catch { /* Storage may be disabled in this browser. */ }
  };
  useEffect(() => {
    if (!companyId || !auth?.user?.id) return;
    try {
      const raw = sessionStorage.getItem(recoveryKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { request?: Record<string, unknown>; cart?: CartItem[] };
      if (!saved.request || typeof saved.request.operationId !== "string" || !Array.isArray(saved.request.items) || !Array.isArray(saved.cart)) return;
      pendingTrackedRef.current = saved.request;
      setPendingTracked(saved.request); setCart(saved.cart);
      setSelectedInventoryId(String(saved.request.inventoryId ?? ""));
      setSelectedSupplierId(String(saved.request.supplierId ?? ""));
      setReceiptType(String(saved.request.receiptType ?? "FACTURA"));
      setPaymentMethod(String(saved.request.paymentMethod ?? "EFECTIVO"));
      setPurchaseDate(String(saved.request.purchaseDate ?? ""));
      setNotes(String(saved.request.notes ?? ""));
      setPricesIncludeIgv(saved.request.pricesIncludeIgv === true);
      setCurrentStep(2);
      setSubmitError("Recuperé una solicitud pendiente. Reintenta la misma compra para confirmar su resultado sin duplicarla.");
    } catch { /* Invalid or unavailable storage must not alter the current form. */ }
  }, [recoveryKey, companyId, auth?.user?.id]);
  // La regla «empresa afecta al IGV» sale de las reglas de inventario; si no carga, se asume afecta (igual que Nueva compra).
  useEffect(() => {
    if (!companyId) return;
    let alive = true;
    getInventoryRules()
      .then((rules) => { if (alive && typeof rules?.igvAffected === "boolean") setIgvAffected(rules.igvAffected); })
      .catch(() => { /* sin reglas se mantiene el valor por defecto */ });
    return () => { alive = false; };
  }, [companyId]);
  const formLocked = isSubmitting || !!pendingTracked;
  const codeError = validateUnitCodes(cart.map((item) => ({ trackingMode: item.trackingMode, quantity: item.quantity, codes: parseUnitCodes(item.codesText), label: item.productName })));

  // Create supplier modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [isCreatingSupplier, setIsCreatingSupplier] = useState(false);

  // Set default inventory
  useEffect(() => {
    if (inventories.length === 1 && !selectedInventoryId) {
      setSelectedInventoryId(inventories[0].id);
    }
  }, [inventories, selectedInventoryId]);

  const fetchSuppliers = useCallback(async () => {
    if (!companyId) return;
    setSuppliersLoading(true);
    try {
      const res = await axiosAuth.get<Supplier[]>(
        `${(process.env.NEXT_PUBLIC_API_INVENTORY || GATEWAY.logistics)}/suppliers/company/${companyId}`,
      );
      if (active.current) setSuppliers(res.data.filter((s) => s.isActive));
    } catch (error) {
      console.error("Error fetching suppliers", error);
      toast.error("Error al cargar proveedores");
    } finally {
      setSuppliersLoading(false);
    }
  }, [companyId]);

  // Load suppliers
  useEffect(() => {
    if (companyId) {
      fetchSuppliers();
    }
  }, [companyId, fetchSuppliers]);

  const handleCreateSupplier = async () => {
    if (!newSupplierName.trim()) {
      toast.error("El nombre del proveedor es requerido");
      return;
    }

    setIsCreatingSupplier(true);
    try {
      const res = await axiosAuth.post(
        `${(process.env.NEXT_PUBLIC_API_INVENTORY || GATEWAY.logistics)}/suppliers`,
        { name: newSupplierName.trim(), companyId },
      );

      toast.success("Proveedor creado exitosamente");

      // Reload suppliers
      await fetchSuppliers();

      // Select the new supplier
      setSelectedSupplierId(res.data.id);

      // Close modal and reset
      setSupplierModalOpen(false);
      setNewSupplierName("");
    } catch (error) {
      console.error("Error creating supplier", error);
      toast.error("Error al crear proveedor");
    } finally {
      setIsCreatingSupplier(false);
    }
  };

  const searchProducts = useCallback(async (page = 1) => {
    if (!selectedInventoryId) return;

    const version = ++searchVersion.current;
    setProductsLoading(true);
    try {
      const res = await axiosAuth.get(
        `${(process.env.NEXT_PUBLIC_API_INVENTORY || GATEWAY.logistics)}/inventory-item/search`,
        {
          params: {
            inventoryId: selectedInventoryId,
            companyId,
            q: productQuery || undefined,
            page,
            limit: 10,
          },
        },
      );

      const found: ProductVariant[] = res.data.data;
      // Si no se pueden leer los promedios, se propone el costo escrito al crear.
      const averages = new Map(
        (await getVariantCosts(found.map((product) => product.variantId)).catch(() => [])).map((row) => [row.variantId, row.averageCost]),
      );

      if (!active.current || version !== searchVersion.current) return;
      setProducts(found.map((product) => ({ ...product, averageCost: averages.get(product.variantId) ?? null })));
      setProductsMeta({
        total: res.data.meta.total,
        totalPages: res.data.meta.totalPages,
      });
      setProductsPage(page);
    } catch (error) {
      if (!active.current || version !== searchVersion.current) return;
      console.error("Error searching products", error);
      toast.error("Error al buscar productos");
    } finally {
      if (active.current && version === searchVersion.current) setProductsLoading(false);
    }
  }, [selectedInventoryId, productQuery, companyId]);

  // Auto-search when entering step 2
  useEffect(() => {
    if (currentStep === 2 && selectedInventoryId) {
      searchProducts(1);
    }
  }, [currentStep, selectedInventoryId, searchProducts]);

  const includesIgv = igvAffected && pricesIncludeIgv;
  const igvFactor = includesIgv ? 1 + IGV_RATE : 1;
  /** El promedio (sin IGV: se le suma si los precios se escriben con IGV); si no, el escrito al crear; si no, vacío. */
  const proposedCost = (product: ProductVariant): Pick<CartItem, "unitCost" | "sourceAverage"> =>
    typeof product.averageCost === "number" && product.averageCost > 0
      ? { unitCost: roundCost(product.averageCost * igvFactor), sourceAverage: product.averageCost }
      : { unitCost: writtenCost(product) };

  useEffect(() => {
    // Al cambiar «Con IGV / Sin IGV» se recalculan solo las líneas que siguen con el promedio propuesto. Una compra
    // ya enviada y pendiente de confirmar no se toca.
    if (pendingTrackedRef.current) return;
    setCart((prev) =>
      prev.map((item) => (item.sourceAverage === undefined ? item : { ...item, unitCost: roundCost(item.sourceAverage * igvFactor) })),
    );
  }, [igvFactor]);

  const addToCart = (product: ProductVariant) => {
    if (formLocked) return;

    const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId);

    const newItem: CartItem = {
      id: crypto.randomUUID(),
      inventoryItemId: product.inventoryItemId,
      variantId: product.variantId,
      productName: product.productName,
      sku: product.sku,
      attributes: product.attributes,
      quantity: 1,
      ...proposedCost(product),
      supplierId: product.supplierId || selectedSupplierId,
      supplierName: product.supplierName || selectedSupplier?.name || "",
      brandName: product.brandName || "",
      currentStock: product.physicalStock ?? product.availableStock,
      trackingMode: product.trackingMode ?? "NONE",
      codesText: "",
    };

    setCart((prev) => {
      const existing = prev.find((item) => item.variantId === product.variantId);
      if (!existing) return [...prev, newItem];
      if (!isTracked(existing.trackingMode)) return prev;
      return prev.map((item) => item.id === existing.id
        ? { ...item, quantity: item.quantity + 1 }
        : item);
    });
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
    setSelectedLineIds((prev) => prev.filter((id) => id !== cartItemId));
  };

  const updateCartItem = (
    cartItemId: string,
    field: "quantity" | "unitCost",
    value: number | null,
  ) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== cartItemId) return item;
        return { ...item, [field]: value, ...(field === "unitCost" ? { sourceAverage: undefined } : {}) };
      }),
    );
  };

  // Con filtro puesto, solo se ven (y solo cuentan) las líneas que coinciden: no se quita ni se cambia lo que no se ve.
  const visibleCart = cart.filter((item) =>
    matchesSearch(cartFilter, [item.productName, item.sku, item.brandName, ...attributeTexts(item.attributes)]),
  );
  const selectedInCart = visibleCart.filter((item) => selectedLineIds.includes(item.id));
  const allSelected = visibleCart.length > 0 && selectedInCart.length === visibleCart.length;
  const filtering = cartFilter.trim() !== "";

  const toggleLine = (cartItemId: string, checked: boolean) => {
    setSelectedLineIds((prev) =>
      checked
        ? prev.includes(cartItemId) ? prev : [...prev, cartItemId]
        : prev.filter((id) => id !== cartItemId),
    );
  };

  const toggleAllLines = (checked: boolean) => {
    const visibleIds = new Set(visibleCart.map((item) => item.id));
    setSelectedLineIds((prev) =>
      checked
        ? Array.from(new Set([...prev, ...visibleIds]))
        : prev.filter((id) => !visibleIds.has(id)),
    );
  };

  const removeSelected = () => {
    if (formLocked || selectedInCart.length === 0) return;
    const ids = new Set(selectedInCart.map((item) => item.id));
    setCart((prev) => prev.filter((item) => !ids.has(item.id)));
    setSelectedLineIds((prev) => prev.filter((id) => !ids.has(id)));
    toast.success(`Se quitaron ${ids.size} línea${ids.size === 1 ? "" : "s"} del carrito`);
  };

  const applyBulkCost = () => {
    if (formLocked) return;
    const raw = bulkCost.trim().replace(",", ".");
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value) || value < 0) {
      toast.error("Escribe un costo válido (0 o más)");
      return;
    }
    if (selectedInCart.length === 0) {
      toast.error("Elige al menos una línea o marca «Seleccionar todas»");
      return;
    }
    const cost = Math.round(value * 100) / 100;
    const ids = new Set(selectedInCart.map((item) => item.id));
    setCart((prev) =>
      prev.map((item) => (ids.has(item.id) ? { ...item, unitCost: cost, sourceAverage: undefined } : item)),
    );
    toast.success(`Costo ${cost.toFixed(2)} aplicado a ${ids.size} línea${ids.size === 1 ? "" : "s"}`);
  };

  const handleCreateProduct = () => {
    router.push("/productos");
  };

  const preview = previewOrder({
    lines: cart.map((item) => ({ purchaseQuantity: item.quantity, purchaseFactor: 1, unitPrice: item.unitCost ?? 0 })),
    pricesIncludeIgv: includesIgv,
    igvAffected,
    expenses: 0,
  });
  const calculateTotal = () => preview.total;

  const canProceedToStep2 = () => {
    return (
      selectedSupplierId &&
      inventories.some((inv) => inv.id === selectedInventoryId) &&
      receiptType &&
      paymentMethod &&
      purchaseDate
    );
  };

  const canSubmit = () => {
    if (cart.length === 0 || codeError) return false;
    if (!inventories.some((inv) => inv.id === selectedInventoryId)) return false;
    return cart.every((item) => item.quantity > 0 && item.unitCost !== null && Number.isFinite(item.unitCost) && item.unitCost >= 0);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!pendingTrackedRef.current && !canSubmit()) {
      toast.error(codeError || "Completa todos los campos del carrito");
      return;
    }

    // FEAT-24 H0: máximo por línea y confirmación de cargas grandes (el backend vuelve a validar).
    if (!pendingTrackedRef.current) {
      const largest = Math.max(0, ...cart.map((item) => Number(item.quantity) || 0));
      if (largest > MAX_ITEM_UNITS) {
        setQuantityError(MAX_ITEM_UNITS_MESSAGE);
        toast.error(MAX_ITEM_UNITS_MESSAGE);
        return;
      }
      setQuantityError("");
      if (needsQuantityConfirmation(largest) && !confirmLargeQuantity) {
        setConfirmLargeQuantity(true);
        return;
      }
    }
    setConfirmLargeQuantity(false);

    setIsSubmitting(true); setSubmitError(""); setCanCorrect(false);
    try {
      const selectedSupplier = suppliers.find(
        (s) => s.id === selectedSupplierId,
      );

      // Seguridad (FEAT-24): toda compra va por la fachada autenticada (`/tracking/purchases`): la empresa y el
      // usuario salen del token, no de este cuerpo. La ruta pública de logística (`/purchase`) se cierra después.
      const payload = {
        storeId: inventories.find((inv) => inv.id === selectedInventoryId)?.storeId,
        inventoryId: selectedInventoryId,
        notes: notes || null,
        receiptType,
        paymentMethod,
        purchaseDate,
        supplierId: selectedSupplierId,
        supplierName: getSelectedSupplierName(),
        pricesIncludeIgv: includesIgv,
        items: cart.map((item) => purchaseLinePayload({ ...item, unitCost: item.unitCost ?? 0, codes: parseUnitCodes(item.codesText) })),
      };

      const hasTracked = !!pendingTrackedRef.current || cart.some((item) => isTracked(item.trackingMode));
      if (hasTracked) {
        let request = pendingTrackedRef.current;
        if (!request) {
          request = { ...payload, operationId: crypto.randomUUID() };
          pendingTrackedRef.current = request;
          setPendingTracked(request);
          try { sessionStorage.setItem(recoveryKey, JSON.stringify({ request, cart })); } catch { /* In-memory retry remains available. */ }
        }
        await createTrackedPurchase(request);
        clearRecovery();
        if (!active.current) return;
        pendingTrackedRef.current = null; setPendingTracked(null);
        toast.success("Compra registrada con sus unidades");
      } else {
        await createTrackedPurchase(payload);
        toast.success("Compra registrada correctamente");
        setCart([]);
        setNotes("");
      }

      if (active.current) router.push("/compras");
    } catch (error) {
      if (!active.current) return;
      const message = trackingError(error, "Error al registrar la compra");
      setSubmitError(message); setCanCorrect(canCorrectTrackingRequest(error));
      toast.error(message);
    } finally {
      if (active.current) setIsSubmitting(false);
    }
  };

  const clearCart = () => {
    setCart([]);
    setSelectedLineIds([]);
    toast.info("Carrito vaciado");
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: "PEN",
    }).format(amount);
  };

  const getSelectedSupplierName = () => {
    const supplier = suppliers.find((s) => s.id === selectedSupplierId);
    return supplier?.name || "";
  };

  if (!auth) return null;

  return (
    <div className="flex flex-col lg:flex-row min-h-screen lg:h-screen w-full bg-background overflow-hidden">
      {/* Main content */}
      <main className={`flex-1 p-4 lg:p-6 space-y-4 md:space-y-6 overflow-y-auto ${formLocked ? "pointer-events-none" : ""}`}>
        <fieldset disabled={formLocked} className="contents">
        {/* Header */}
        <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
          <Link href="/compras">
            <Button variant="outline" size="sm" className="hidden md:flex">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Volver
            </Button>
            <Button variant="outline" size="icon" className="md:hidden">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-xl md:text-2xl font-bold text-foreground">
              Nueva Compra
            </h1>
            <p className="text-xs md:text-sm text-muted-foreground">
              {currentStep === 1
                ? "Paso 1: Configura los datos de la compra"
                : "Paso 2: Agrega productos al carrito"}
            </p>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center gap-2 md:gap-4 overflow-x-auto pb-2 no-scrollbar">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 rounded-full whitespace-nowrap ${currentStep === 1 ? "bg-primary text-primary-foreground text-xs md:text-sm" : "bg-muted text-muted-foreground text-xs"}`}
          >
            <FileText className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span className="font-medium">1. Datos de Compra</span>
          </div>
          <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
          <div
            className={`flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 rounded-full whitespace-nowrap ${currentStep === 2 ? "bg-primary text-primary-foreground text-xs md:text-sm" : "bg-muted text-muted-foreground text-xs"}`}
          >
            <ShoppingCart className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span className="font-medium">2. Agregar Productos</span>
          </div>
        </div>

        {/* STEP 1: Purchase Data */}
        {currentStep === 1 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Datos de la Compra
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 md:space-y-6 p-4 md:p-6">
              {/* Row 1: Receipt Type, Payment Method, Date */}
              <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Tipo de Comprobante *
                  </Label>
                  <Select value={receiptType} onValueChange={setReceiptType}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                      {RECEIPT_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <CreditCard className="h-4 w-4" />
                    Forma de Pago *
                  </Label>
                  <Select
                    value={paymentMethod}
                    onValueChange={setPaymentMethod}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((method) => (
                        <SelectItem key={method.value} value={method.value}>
                          {method.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Fecha de Compra *
                  </Label>
                  <Input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Row 2: Supplier and Inventory */}
              <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    Proveedor *
                  </Label>
                  {suppliersLoading ? (
                    <Skeleton className="h-10 w-full" />
                  ) : (
                    <div className="flex gap-2">
                      <Select
                        value={selectedSupplierId}
                        onValueChange={setSelectedSupplierId}
                      >
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Seleccionar proveedor" />
                        </SelectTrigger>
                        <SelectContent>
                          {suppliers.map((supplier) => (
                            <SelectItem key={supplier.id} value={supplier.id}>
                              {supplier.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setSupplierModalOpen(true)}
                        title="Crear nuevo proveedor"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Package className="h-4 w-4" />
                    Almacén *
                  </Label>
                  {warehouseQuery.isPending ? <p>Cargando almacenes del negocio...</p> : warehouseQuery.isError ? <p role="alert">No se pudieron cargar los almacenes. <Button variant="outline" onClick={() => void warehouseQuery.refetch()}>Reintentar</Button></p> : null}
                  <Select
                    value={selectedInventoryId}
                    onValueChange={setSelectedInventoryId}
                    disabled={warehouseQuery.isPending || warehouseQuery.isError}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar almacén" />
                    </SelectTrigger>
                    <SelectContent>
                      {inventories.map((inv) => (
                        <SelectItem key={inv.id} value={inv.id}>
                          {inv.name}{inv.storeName ? ` · ${inv.storeName}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 3: Notes */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Observaciones</Label>
                <Textarea
                  placeholder="Notas adicionales sobre la compra..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                />
              </div>

              {/* Next Button */}
              <div className="flex justify-end pt-4">
                <Button
                  size="lg"
                  onClick={() => setCurrentStep(2)}
                  disabled={!canProceedToStep2()}
                >
                  <span>Agregar Productos</span>
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* STEP 2: Add Products */}
        {currentStep === 2 && (
          <>
            {/* Summary of Step 1 */}
            <Card className="bg-muted/30">
              <CardContent className="p-4">
                <div className="flex flex-wrap gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Proveedor:</span>{" "}
                    <Badge variant="secondary">
                      {getSelectedSupplierName()}
                    </Badge>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Comprobante:</span>{" "}
                    <span className="font-medium">
                      {
                        RECEIPT_TYPES.find((t) => t.value === receiptType)
                          ?.label
                      }
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Pago:</span>{" "}
                    <span className="font-medium">
                      {
                        PAYMENT_METHODS.find((m) => m.value === paymentMethod)
                          ?.label
                      }
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Fecha:</span>{" "}
                    <span className="font-medium">{purchaseDate}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setCurrentStep(1)}
                  >
                    <ArrowLeft className="h-4 w-4 mr-1" />
                    Editar
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Product Search */}
            <Card>
              <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4 md:p-6">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Productos de {getSelectedSupplierName()}
                </CardTitle>
                <Button
                  variant="outline"
                  onClick={handleCreateProduct}
                  className="w-full md:w-auto"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Crear Producto Nuevo
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Buscar por nombre, SKU o variante..."
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      className="pl-9"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          searchProducts(1);
                        }
                      }}
                    />
                  </div>
                  <Button
                    onClick={() => searchProducts(1)}
                    disabled={productsLoading}
                  >
                    {productsLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                  </Button>
                </div>

                {/* Products table */}
                <div className="rounded-md border max-h-[300px] overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead>SKU</TableHead>
                        <TableHead>Variantes</TableHead>
                        <TableHead className="text-center">
                          Stock Actual
                        </TableHead>
                        <TableHead className="text-right">Acción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {productsLoading ? (
                        [...Array(3)].map((_, i) => (
                          <TableRow key={i}>
                            <TableCell>
                              <Skeleton className="h-4 w-32" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-4 w-20" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-4 w-24" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-4 w-12 mx-auto" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-8 w-20 ml-auto" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : products.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={5}
                            className="text-center py-6 text-muted-foreground"
                          >
                            {productsMeta
                              ? "No se encontraron productos de este proveedor"
                              : "Busca productos para agregar al carrito"}
                          </TableCell>
                        </TableRow>
                      ) : (
                        products.map((product) => (
                          <TableRow key={product.variantId}>
                            <TableCell className="font-medium">
                              {product.productName}
                            </TableCell>
                            <TableCell>{product.sku}</TableCell>
                            <TableCell>
                              {formatVariantLabel(product.attributes, " / ") || "—"}
                            </TableCell>
                            <TableCell className="text-center">
                              {product.physicalStock < 0 ? (
                                <Badge variant="destructive" className="gap-1">
                                  <AlertTriangle className="h-3 w-3" />
                                  {product.physicalStock} (Reponer)
                                </Badge>
                              ) : product.physicalStock === 0 ? (
                                <Badge variant="outline">Sin stock</Badge>
                              ) : (
                                <span>{product.physicalStock}</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                onClick={() => addToCart(product)}
                                disabled={cart.some(
                                  (item) => item.variantId === product.variantId && !isTracked(item.trackingMode),
                                )}
                              >
                                <Plus className="h-4 w-4 mr-1" />
                                {cart.some((item) => item.variantId === product.variantId && isTracked(item.trackingMode))
                                  ? "Agregar otra unidad"
                                  : "Agregar"}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination */}
                {productsMeta && productsMeta.totalPages > 1 && (
                  <div className="flex justify-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={productsPage <= 1}
                      onClick={() => searchProducts(productsPage - 1)}
                    >
                      Anterior
                    </Button>
                    <span className="flex items-center text-sm text-muted-foreground">
                      Página {productsPage} de {productsMeta.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={productsPage >= productsMeta.totalPages}
                      onClick={() => searchProducts(productsPage + 1)}
                    >
                      Siguiente
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Shopping Cart */}
            <Card>
              <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4 md:p-6">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5" />
                  {`Carrito de Compra (${cart.length} productos)`}
                </CardTitle>
                {cart.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearCart}
                    className="w-full md:w-auto"
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    Vaciar
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {cart.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <ShoppingCart className="h-12 w-12 mx-auto mb-2 opacity-50" />
                    <p>El carrito está vacío</p>
                    <p className="text-sm">
                      Busca y agrega productos para comprar
                    </p>
                  </div>
                ) : (
                  <>
                  <div className="mb-4 rounded-md border bg-card p-3" data-testid="igv-bar">
                    <IgvModeSelector
                      id="compra-igv"
                      includesIgv={includesIgv}
                      igvAffected={igvAffected}
                      disabled={formLocked}
                      onChange={setPricesIncludeIgv}
                    />
                  </div>
                  <div className="mb-3 flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 p-3" data-testid="bulk-cost-bar">
                    <div className="relative w-full md:w-64">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={cartFilter}
                        onChange={(e) => setCartFilter(e.target.value)}
                        placeholder="Filtrar el carrito (ej. 128 purple)"
                        aria-label="Filtrar el carrito"
                        className="pl-9"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={(checked) => toggleAllLines(checked === true)}
                        id="bulk-select-all"
                        aria-label="Seleccionar todas las líneas"
                      />
                      <Label htmlFor="bulk-select-all" className="cursor-pointer">Seleccionar todas{filtering ? " las que se ven" : ""}</Label>
                    </div>
                    <span className="text-sm text-muted-foreground" aria-live="polite">
                      {selectedInCart.length} de {cart.length} elegidas{filtering ? ` · se ven ${visibleCart.length}` : ""}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={removeSelected}
                      disabled={formLocked || selectedInCart.length === 0}
                    >
                      <Trash2 className="h-4 w-4 mr-1" />
                      Quitar elegidas{selectedInCart.length > 0 ? ` (${selectedInCart.length})` : ""}
                    </Button>
                    <div className="ml-auto flex items-center gap-2">
                      <Label htmlFor="bulk-cost" className="whitespace-nowrap text-sm">Precio por unidad para todas</Label>
                      <div className="w-24">
                        <Input
                          id="bulk-cost"
                          type="number"
                          min={0}
                          step={0.01}
                          inputMode="decimal"
                          placeholder="0.00"
                          value={bulkCost}
                          onChange={(e) => setBulkCost(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              applyBulkCost();
                            }
                          }}
                          className="text-right"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={applyBulkCost}
                        disabled={selectedInCart.length === 0 || bulkCost.trim() === ""}
                      >
                        Aplicar a {selectedInCart.length} {selectedInCart.length === 1 ? "elegida" : "elegidas"}
                      </Button>
                    </div>
                  </div>
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-8 px-2"></TableHead>
                          <TableHead>Producto</TableHead>
                          <TableHead>SKU</TableHead>
                          <TableHead className="hidden 2xl:table-cell">Marca</TableHead>
                          <TableHead className="hidden 2xl:table-cell">Stock Actual</TableHead>
                          <TableHead className="text-center">
                            Cantidad
                          </TableHead>
                          <TableHead className="text-right">
                            Costo Unit.
                            {igvAffected ? (
                              <span className="block text-[11px] font-normal text-muted-foreground">
                                {includesIgv ? "con IGV" : "sin IGV"}
                              </span>
                            ) : null}
                          </TableHead>
                          <TableHead className="text-right">Subtotal</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {visibleCart.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={9} className="py-6 text-center text-muted-foreground">
                              Ninguna línea del carrito coincide con «{cartFilter.trim()}».
                            </TableCell>
                          </TableRow>
                        ) : null}
                        {visibleCart.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>
                              <Checkbox
                                checked={selectedLineIds.includes(item.id)}
                                onCheckedChange={(checked) => toggleLine(item.id, checked === true)}
                                aria-label={`Elegir ${item.productName}`}
                              />
                            </TableCell>
                            <TableCell>
                              <div>
                                <p className="font-medium">
                                  {item.productName}
                                </p>
                                {isTracked(item.trackingMode) ? <div className="mt-2 min-w-52 space-y-1">
                                  <Label htmlFor={`codes-${item.id}`}>{item.trackingMode} · un código por unidad</Label>
                                  <Textarea id={`codes-${item.id}`} value={item.codesText} rows={3} spellCheck={false} autoComplete="off" placeholder="Pega un código por línea" onChange={(event) => setCart((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, codesText: event.target.value } : entry))} />
                                  <p className="text-xs">{parseUnitCodes(item.codesText).length} de {item.quantity} códigos</p>
                                  <p className="text-xs text-muted-foreground">Para ingresar otro equipo del mismo modelo, pulsa «Agregar otra unidad» y añade su código en una línea nueva.</p>
                                </div> : null}
                                <p className="text-xs text-muted-foreground 2xl:hidden">Stock: {item.currentStock}</p>
                                {formatVariantLabel(item.attributes) && (
                                  <p className="text-xs text-muted-foreground">
                                    {formatVariantLabel(item.attributes, " / ")}
                                  </p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>{item.sku}</TableCell>
                            <TableCell className="hidden 2xl:table-cell">{item.brandName || "—"}</TableCell>
                            <TableCell className="hidden 2xl:table-cell">
                              {item.currentStock < 0 ? (
                                <Badge variant="destructive">
                                  {item.currentStock}
                                </Badge>
                              ) : (
                                item.currentStock
                              )}
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={1}
                                value={item.quantity}
                                aria-label={`Cantidad de ${item.productName}`}
                                onChange={(e) =>
                                  updateCartItem(
                                    item.id,
                                    "quantity",
                                    parseInt(e.target.value) || 1,
                                  )
                                }
                                className="w-20 text-center"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step={0.01}
                                value={item.unitCost ?? ""}
                                onChange={(e) =>
                                  updateCartItem(
                                    item.id,
                                    "unitCost",
                                    e.target.value === "" ? null : parseFloat(e.target.value) || 0,
                                  )
                                }
                                aria-label={`Costo unitario de ${item.productName}`}
                                aria-invalid={item.unitCost === null || item.unitCost < 0}
                                className="w-24 text-right"
                              />
                              {item.unitCost === null ? (
                                <p className="mt-1 text-xs text-destructive">Falta el costo.</p>
                              ) : item.unitCost < 0 ? (
                                <p role="alert" className="mt-1 text-xs text-destructive">El costo no puede ser negativo.</p>
                              ) : item.unitCost === 0 ? (
                                <p className="mt-1 text-xs text-amber-600">Costo 0: revisa antes de registrar.</p>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              {item.unitCost === null ? "—" : formatCurrency(item.quantity * item.unitCost)}
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Quitar ${item.productName}`}
                                onClick={() => removeFromCart(item.id)}
                              >
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
        </fieldset>
      </main>

      {/* Summary Sidebar */}
      <aside className="w-full lg:w-80 border-t lg:border-l bg-muted/30 p-4 lg:p-6 flex flex-col shrink-0 overflow-y-auto">
        {editPurchaseId ? <p role="status" className="mb-3 text-sm">Las compras recibidas no se editan. Anúlala y registra una nueva.</p> : null}
        {quantityError ? <p role="alert" className="mb-3 text-sm text-destructive">{quantityError}</p> : null}
        {confirmLargeQuantity ? (
          <div className="mb-3 rounded-md border border-amber-300 p-3 text-sm">
            <p>{largeQuantityConfirmText(Math.max(0, ...cart.map((item) => Number(item.quantity) || 0)))}</p>
            <Button size="sm" className="mt-2" onClick={() => void handleSubmit()} disabled={isSubmitting}>Sí, confirmar</Button>
          </div>
        ) : null}
        {codeError ? <p role="alert" className="mb-3 text-sm text-destructive">{codeError}</p> : null}
        {submitError ? <p role="alert" className="mb-3 text-sm text-destructive">{submitError}</p> : null}
        {pendingTracked && submitError ? <div className="mb-3 space-y-2 text-sm"><p>Conservé la solicitud y sus códigos. Reintentar evita registrar la misma compra dos veces.</p><Button onClick={() => void handleSubmit()} disabled={isSubmitting}>Reintentar misma solicitud</Button>{canCorrect ? <Button variant="outline" onClick={() => { clearRecovery(); pendingTrackedRef.current = null; setPendingTracked(null); setSubmitError(""); setCanCorrect(false); }}>Corregir datos</Button> : null}</div> : null}
        <h2 className="font-semibold text-lg mb-4">
          Resumen de Compra
        </h2>

        <div className="space-y-3 flex-1">
          {currentStep === 2 && (
            <>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Proveedor:</span>
                <span className="font-medium">{getSelectedSupplierName()}</span>
              </div>
              <hr />
            </>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Productos:</span>
            <span>{cart.length}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Unidades totales:</span>
            <span>{cart.reduce((sum, item) => sum + item.quantity, 0)}</span>
          </div>
          <hr />
          {igvAffected ? (
            <>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Subtotal (sin IGV):</span>
                <span data-testid="compra-subtotal">{formatCurrency(preview.subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{`IGV ${Math.round(IGV_RATE * 100)}%:`}</span>
                <span data-testid="compra-igv">{formatCurrency(preview.igvAmount)}</span>
              </div>
            </>
          ) : null}
          <div className="flex justify-between font-semibold text-lg">
            <span>Total:</span>
            <span data-testid="compra-total">{formatCurrency(calculateTotal())}</span>
          </div>
        </div>

        <div className="space-y-2 mt-6">
          {currentStep === 2 && (
            <Button
              className="w-full"
              size="lg"
              onClick={handleSubmit}
              disabled={!canSubmit() || isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Registrando...
                </>
              ) : (
                <>
                  <ShoppingCart className="h-4 w-4 mr-2" />
                  Registrar Compra
                </>
              )}
            </Button>
          )}

          {currentStep === 1 && (
            <p className="text-xs text-muted-foreground text-center">
              Completa los datos y selecciona un proveedor para continuar
            </p>
          )}

          {currentStep === 2 && !canSubmit() && cart.length > 0 && (
            <p className="text-xs text-muted-foreground text-center">
              Asegúrate de poner la cantidad y el costo de cada producto
            </p>
          )}
        </div>
      </aside>

      {/* Create Supplier Modal */}
      <Dialog open={supplierModalOpen} onOpenChange={setSupplierModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo Proveedor</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="new-supplier-name">Nombre del Proveedor *</Label>
              <Input
                id="new-supplier-name"
                value={newSupplierName}
                onChange={(e) => setNewSupplierName(e.target.value)}
                placeholder="Ingrese el nombre"
                disabled={isCreatingSupplier}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSupplierModalOpen(false);
                setNewSupplierName("");
              }}
              disabled={isCreatingSupplier}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleCreateSupplier}
              disabled={isCreatingSupplier}
            >
              {isCreatingSupplier ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creando...
                </>
              ) : (
                "Crear Proveedor"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
