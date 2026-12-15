"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PacksProvider, usePacks } from "@/contexts/PacksContext";
import { errorTexto, Seccion, usePersonasEmpresa } from "@/features/equipo/EquipoUi";
import { gruposAlmacenesPos } from "@/features/pos/almacenesPos";
import { cn } from "@/lib/utils";
import {
  type PosAcceso,
  type PosProductoConfig,
  type PosPuntoVenta,
  type PosPuntoVentaInput,
  type PosRubro,
  type PosSurtidor,
  posApi,
} from "@/services/posService";
import { Campo, inputCls, POS_KEYS, PosFrame, RUBROS, rubroLabel, Tabla } from "./PosUi";
import {
  agruparPorProducto,
  type GrupoProducto,
  type ItemCatalogo,
  nombreItem,
  nombreVariante,
  useCatalogo,
  useProductoConfig,
} from "./vender/carrito";

const refrescar = (qc: ReturnType<typeof useQueryClient>) =>
  qc.invalidateQueries({ queryKey: ["pos"] });
const numero = (v: string) => (v.trim() === "" ? null : Number(v));

// ---------------------------------------------------------------- Punto de venta

const PV_VACIO = {
  nombre: "",
  rubro: "GENERAL" as PosRubro,
  storeId: "",
  inventoryId: "",
  direccion: "",
  serieBoleta: "B001",
  serieFactura: "F001",
  activo: true,
  cajeros: [] as string[],
};

function PuntoVentaDialog({
  abierto,
  pv,
  onClose,
}: {
  abierto: boolean;
  pv: PosPuntoVenta | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { contexto } = useCatalogo(null);
  const personas = usePersonasEmpresa(abierto);
  const [f, setF] = useState(PV_VACIO);
  const [confirmaBorrar, setConfirmaBorrar] = useState(false);
  const [error, setError] = useState("");
  const tiendas = contexto.data?.stores ?? [];
  const grupos = useMemo(
    () => gruposAlmacenesPos(contexto.data, f.storeId),
    [contexto.data, f.storeId],
  );
  const hayAlmacenPropioOVinculado = grupos.propios.length + grupos.vinculados.length > 0;
  const nombreTienda = (storeId: string) => tiendas.find((t) => t.id === storeId)?.name;

  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia al abrir
  useEffect(() => {
    if (!abierto) return;
    setError("");
    setConfirmaBorrar(false);
    setF(
      pv
        ? {
            nombre: pv.nombre,
            rubro: pv.rubro,
            storeId: pv.storeId,
            inventoryId: pv.inventoryId,
            direccion: pv.direccion ?? "",
            serieBoleta: pv.serieBoleta,
            serieFactura: pv.serieFactura,
            activo: pv.activo,
            cajeros: pv.cajeros.map((c) => c.userId),
          }
        : PV_VACIO,
    );
  }, [abierto, pv?.id]);

  const guardar = useMutation({
    mutationFn: () => {
      const body: PosPuntoVentaInput = {
        nombre: f.nombre.trim(),
        rubro: f.rubro,
        storeId: f.storeId,
        inventoryId: f.inventoryId,
        storeName: tiendas.find((t) => t.id === f.storeId)?.name ?? pv?.storeName ?? undefined,
        inventoryName:
          (contexto.data?.inventories ?? []).find((i) => i.id === f.inventoryId)?.name ??
          pv?.inventoryName ??
          undefined,
        direccion: f.direccion.trim() || undefined,
        serieBoleta: f.serieBoleta.trim().toUpperCase(),
        serieFactura: f.serieFactura.trim().toUpperCase(),
        activo: f.activo,
        cajeros: f.cajeros.map((userId) => ({
          userId,
          userName: (personas.data ?? []).find((p) => p.userId === userId)?.nombre,
        })),
      };
      return pv ? posApi.editarPuntoVenta(pv.id, body) : posApi.crearPuntoVenta(body);
    },
    onSuccess: () => {
      toast.success("Punto de venta guardado.");
      refrescar(qc);
      onClose();
    },
    onError: (e) => setError(errorTexto(e, "No se pudo guardar el punto de venta.")),
  });
  const borrar = useMutation({
    mutationFn: () => posApi.borrarPuntoVenta((pv as PosPuntoVenta).id),
    onSuccess: () => {
      toast.success(
        "Punto de venta eliminado. Si tenía cajas, quedó inactivo para conservar su historial.",
      );
      refrescar(qc);
      onClose();
    },
    onError: (e) => setError(errorTexto(e, "No se pudo eliminar el punto de venta.")),
  });

  const confirmar = () => {
    if (f.nombre.trim().length < 2) return setError("Escribe el nombre del punto de venta.");
    if (!f.storeId || !f.inventoryId) return setError("Elige la tienda y el almacén vinculado.");
    if (!/^B[A-Z0-9]{3}$/i.test(f.serieBoleta.trim()))
      return setError("La serie de boleta empieza con B y tiene 4 caracteres.");
    if (!/^F[A-Z0-9]{3}$/i.test(f.serieFactura.trim()))
      return setError("La serie de factura empieza con F y tiene 4 caracteres.");
    setError("");
    guardar.mutate();
  };
  const alternarCajero = (id: string) =>
    setF((x) => ({
      ...x,
      cajeros: x.cajeros.includes(id) ? x.cajeros.filter((c) => c !== id) : [...x.cajeros, id],
    }));

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-montserrat">
            {pv ? "Editar punto de venta" : "Nuevo punto de venta"}
          </DialogTitle>
          <DialogDescription>
            Cada punto de venta descuenta stock de su almacén y lleva sus propias series.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Nombre" className="sm:col-span-2">
            <input
              data-testid="pos-pv-nombre"
              value={f.nombre}
              onChange={(e) => setF({ ...f, nombre: e.target.value })}
              placeholder="Caja Principal"
              className={inputCls}
            />
          </Campo>
          <Campo label="Tienda">
            <select
              data-testid="pos-pv-tienda"
              value={f.storeId}
              onChange={(e) => setF({ ...f, storeId: e.target.value, inventoryId: "" })}
              className={inputCls}
            >
              <option value="">Elige una tienda</option>
              {tiendas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Almacén">
            <select
              data-testid="pos-pv-almacen"
              value={f.inventoryId}
              onChange={(e) => setF({ ...f, inventoryId: e.target.value })}
              className={inputCls}
            >
              <option value="">Elige un almacén</option>
              {grupos.propios.length > 0 && (
                <optgroup label="De esta tienda">
                  {grupos.propios.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {grupos.vinculados.length > 0 && (
                <optgroup label="Vinculados a esta tienda">
                  {grupos.vinculados.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {grupos.otros.length > 0 && (
                <optgroup
                  label={f.storeId ? "Otros almacenes de la empresa" : "Todos los almacenes"}
                >
                  {grupos.otros.map((i) => (
                    <option key={i.id} value={i.id}>
                      {nombreTienda(i.storeId) ? `${i.name} (${nombreTienda(i.storeId)})` : i.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {f.storeId && !hayAlmacenPropioOVinculado && (
              <div className="mt-2 space-y-2 text-sm">
                <p data-testid="pos-pv-sin-almacen">
                  {grupos.otros.length > 0
                    ? "Esta tienda no tiene un almacén activo propio ni vinculado. Elige uno de otra tienda de la empresa o activa un almacén."
                    : "La empresa no tiene un almacén activo. Activa o crea un almacén para poder guardar el punto de venta."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    window.location.href = "/configuracion/usuarios-almacenes";
                  }}
                >
                  Ir a Usuarios y almacenes
                </Button>
              </div>
            )}
          </Campo>
          <Campo label="Rubro">
            <select
              data-testid="pos-pv-rubro"
              value={f.rubro}
              onChange={(e) => setF({ ...f, rubro: e.target.value as PosRubro })}
              className={inputCls}
            >
              {RUBROS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Estado">
            <select
              value={f.activo ? "1" : "0"}
              onChange={(e) => setF({ ...f, activo: e.target.value === "1" })}
              className={inputCls}
            >
              <option value="1">Activo</option>
              <option value="0">Inactivo</option>
            </select>
          </Campo>
          <Campo label="Dirección" className="sm:col-span-2">
            <input
              value={f.direccion}
              onChange={(e) => setF({ ...f, direccion: e.target.value })}
              className={inputCls}
            />
          </Campo>
          <Campo label="Serie de boleta">
            <input
              value={f.serieBoleta}
              maxLength={4}
              onChange={(e) => setF({ ...f, serieBoleta: e.target.value })}
              className={inputCls}
            />
          </Campo>
          <Campo label="Serie de factura">
            <input
              value={f.serieFactura}
              maxLength={4}
              onChange={(e) => setF({ ...f, serieFactura: e.target.value })}
              className={inputCls}
            />
          </Campo>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1 text-xs font-medium text-muted-foreground">
              Cajeros que pueden abrir caja aquí (el dueño siempre puede)
            </legend>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
              {(personas.data ?? [])
                .filter((p) => p.activo)
                .map((p) => (
                  <label key={p.userId} className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={f.cajeros.includes(p.userId)}
                      onChange={() => alternarCajero(p.userId)}
                    />
                    {p.nombre} <span className="text-xs text-muted-foreground">{p.rol}</span>
                  </label>
                ))}
              {!personas.data?.length && (
                <p className="text-xs text-muted-foreground">
                  {personas.isLoading ? "Cargando…" : "Sin colaboradores."}
                </p>
              )}
            </div>
          </fieldset>
        </div>
        {error && (
          <p data-testid="pos-pv-error" className="text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          {pv ? (
            <Button
              variant="destructive"
              disabled={borrar.isPending}
              onClick={() => (confirmaBorrar ? borrar.mutate() : setConfirmaBorrar(true))}
            >
              <Trash2 className="h-4 w-4" /> {confirmaBorrar ? "Confirmar: eliminar" : "Eliminar"}
            </Button>
          ) : (
            <span />
          )}
          <Button data-testid="pos-pv-guardar" onClick={confirmar} disabled={guardar.isPending}>
            {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar punto de
            venta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PuntosVenta({ puntos, cargando }: { puntos: PosPuntoVenta[]; cargando: boolean }) {
  const [edita, setEdita] = useState<{ pv: PosPuntoVenta | null } | null>(null);
  return (
    <Seccion
      titulo="Puntos de venta"
      extra={
        <Button size="sm" data-testid="pos-pv-nuevo" onClick={() => setEdita({ pv: null })}>
          <Plus className="h-4 w-4" /> Nuevo punto de venta
        </Button>
      }
    >
      {cargando ? (
        <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
      ) : (
        <Tabla
          minimo={860}
          filas={puntos}
          clave={(p) => p.id}
          vacio="Aún no hay puntos de venta. Crea el primero para empezar a vender."
          columnas={[
            { titulo: "Nombre", celda: (p) => <b data-testid="pos-pv-fila">{p.nombre}</b> },
            { titulo: "Tienda", celda: (p) => p.storeName ?? "—" },
            { titulo: "Almacén", celda: (p) => p.inventoryName ?? "—" },
            { titulo: "Rubro", celda: (p) => rubroLabel(p.rubro) },
            {
              titulo: "Series",
              celda: (p) => `${p.serieBoleta} · ${p.serieFactura} · ${p.serieNota}`,
            },
            { titulo: "Cajeros", celda: (p) => p.cajeros.length || "Solo dueño" },
            {
              titulo: "Caja",
              celda: (p) =>
                p.cajaAbierta ? (
                  <Badge variant="info">Abierta · {p.cajaAbierta.cajeroNombre}</Badge>
                ) : (
                  "Cerrada"
                ),
            },
            {
              titulo: "Estado",
              celda: (p) => (
                <Badge variant={p.activo ? "success" : "secondary"}>
                  {p.activo ? "Activo" : "Inactivo"}
                </Badge>
              ),
            },
            {
              titulo: "",
              derecha: true,
              celda: (p) => (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Editar ${p.nombre}`}
                  onClick={() => setEdita({ pv: p })}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              ),
            },
          ]}
        />
      )}
      <PuntoVentaDialog abierto={!!edita} pv={edita?.pv ?? null} onClose={() => setEdita(null)} />
    </Seccion>
  );
}

// ---------------------------------------------------------------- Reglas y supervisor

function Reglas({ acceso }: { acceso: PosAcceso }) {
  const qc = useQueryClient();
  const c = acceso.config;
  const [f, setF] = useState({
    nombreSupervisor: c.nombreSupervisor ?? "",
    pinSupervisor: "",
    descuentoMaxPct: String(c.descuentoMaxPct),
    diferenciaMaxCaja: String(c.diferenciaMaxCaja),
    montoReembolsoPin: String(c.montoReembolsoPin),
    diasDevolucion: String(c.diasDevolucion),
    permitirStockCero: c.permitirStockCero,
  });
  const guardar = useMutation({
    mutationFn: () =>
      posApi.guardarConfig({
        nombreSupervisor: f.nombreSupervisor.trim() || undefined,
        ...(f.pinSupervisor ? { pinSupervisor: f.pinSupervisor } : {}),
        descuentoMaxPct: Number(f.descuentoMaxPct),
        diferenciaMaxCaja: Number(f.diferenciaMaxCaja),
        montoReembolsoPin: Number(f.montoReembolsoPin),
        diasDevolucion: Math.round(Number(f.diasDevolucion)),
        permitirStockCero: f.permitirStockCero,
      }),
    onSuccess: () => {
      toast.success("Reglas del POS guardadas.");
      setF((x) => ({ ...x, pinSupervisor: "" }));
      refrescar(qc);
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudieron guardar las reglas.")),
  });
  const confirmar = () => {
    if (f.pinSupervisor && !/^\d{4}$/.test(f.pinSupervisor))
      return toast.error("El PIN debe tener 4 dígitos.");
    guardar.mutate();
  };
  const campo = (
    k: "descuentoMaxPct" | "diferenciaMaxCaja" | "montoReembolsoPin" | "diasDevolucion",
    label: string,
  ) => (
    <Campo label={label}>
      <input
        type="number"
        min="0"
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className={inputCls}
      />
    </Campo>
  );
  return (
    <Seccion titulo="Reglas y PIN de supervisor">
      <p className="-mt-1 mb-3 text-sm text-muted-foreground">
        El PIN autoriza descuentos altos, anulaciones, devoluciones grandes, diferencias de caja y
        ventas sin stock. Todo queda en Auditoría.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Nombre del supervisor">
          <input
            value={f.nombreSupervisor}
            onChange={(e) => setF({ ...f, nombreSupervisor: e.target.value })}
            className={inputCls}
          />
        </Campo>
        <Campo label={c.tienePin ? "Cambiar PIN (4 dígitos)" : "Crear PIN (4 dígitos)"}>
          <input
            data-testid="pos-pin-nuevo"
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoComplete="new-password"
            value={f.pinSupervisor}
            onChange={(e) => setF({ ...f, pinSupervisor: e.target.value.replace(/\D/g, "") })}
            placeholder={c.tienePin ? "••••" : "Sin PIN todavía"}
            className={inputCls}
          />
        </Campo>
        {campo("descuentoMaxPct", "Descuento máximo sin PIN (%)")}
        {campo("diferenciaMaxCaja", "Diferencia de caja sin PIN (S/)")}
        {campo("montoReembolsoPin", "Reembolso sin PIN hasta (S/)")}
        {campo("diasDevolucion", "Días para aceptar devoluciones")}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={f.permitirStockCero}
          onChange={(e) => setF({ ...f, permitirStockCero: e.target.checked })}
        />
        Permitir vender con stock 0 sin pedir PIN (la venta queda marcada «sin stock»)
      </label>
      <div className="mt-3 flex justify-end">
        <Button data-testid="pos-reglas-guardar" onClick={confirmar} disabled={guardar.isPending}>
          {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar reglas
        </Button>
      </div>
    </Seccion>
  );
}

// ---------------------------------------------------------------- Productos por rubro

const CFG_VACIA = {
  esCombustible: false,
  iscGalon: "",
  capacidadTanque: "",
  requiereReceta: false,
  principioActivo: "",
  pesable: false,
  unidadMedida: "",
  fechaVencimiento: "",
  stockMinimo: "",
  esInsumo: false,
  receta: [] as Array<{ variantId: string; nombre: string; cantidad: number }>,
};

function ProductoConfigDialog({
  item,
  cfg,
  catalogo,
  onClose,
}: {
  item: ItemCatalogo | null;
  cfg?: PosProductoConfig;
  catalogo: ItemCatalogo[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState(CFG_VACIA);
  const [insumo, setInsumo] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia con cada producto
  useEffect(() => {
    setInsumo("");
    setF({
      esCombustible: !!cfg?.esCombustible,
      iscGalon: cfg?.iscGalon?.toString() ?? "",
      capacidadTanque: cfg?.capacidadTanque?.toString() ?? "",
      requiereReceta: !!cfg?.requiereReceta,
      principioActivo: cfg?.principioActivo ?? "",
      pesable: !!cfg?.pesable,
      unidadMedida: cfg?.unidadMedida ?? "",
      fechaVencimiento: cfg?.fechaVencimiento?.slice(0, 10) ?? "",
      stockMinimo: cfg?.stockMinimo?.toString() ?? "",
      esInsumo: !!cfg?.esInsumo,
      receta: cfg?.receta ?? [],
    });
  }, [item?.variantId]);
  const guardar = useMutation({
    // El servidor reemplaza la ficha completa: se envían todos los campos.
    mutationFn: () =>
      posApi.guardarProductoConfig({
        variantId: (item as ItemCatalogo).variantId,
        esCombustible: f.esCombustible,
        iscGalon: numero(f.iscGalon),
        capacidadTanque: numero(f.capacidadTanque),
        requiereReceta: f.requiereReceta,
        principioActivo: f.principioActivo.trim() || null,
        pesable: f.pesable,
        unidadMedida: f.unidadMedida.trim() || null,
        fechaVencimiento: f.fechaVencimiento || null,
        stockMinimo: numero(f.stockMinimo),
        esInsumo: f.esInsumo,
        receta: f.receta.length ? f.receta : null,
      }),
    onSuccess: () => {
      toast.success("Ficha del producto guardada.");
      refrescar(qc);
      onClose();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar la ficha.")),
  });
  const check = (k: "esCombustible" | "requiereReceta" | "pesable" | "esInsumo", label: string) => (
    <label className="flex items-center gap-2 text-sm text-foreground">
      <input
        type="checkbox"
        checked={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.checked })}
      />{" "}
      {label}
    </label>
  );
  const texto = (
    k:
      | "iscGalon"
      | "capacidadTanque"
      | "principioActivo"
      | "unidadMedida"
      | "fechaVencimiento"
      | "stockMinimo",
    label: string,
    type = "text",
  ) => (
    <Campo label={label}>
      <input
        type={type}
        min={type === "number" ? "0" : undefined}
        step="any"
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className={inputCls}
      />
    </Campo>
  );
  const agregarInsumo = () => {
    const i = catalogo.find((x) => x.variantId === insumo);
    if (!i || f.receta.some((r) => r.variantId === i.variantId)) return;
    setF({
      ...f,
      receta: [...f.receta, { variantId: i.variantId, nombre: nombreItem(i), cantidad: 1 }],
    });
    setInsumo("");
  };
  return (
    <Dialog open={!!item} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Ficha POS del producto</DialogTitle>
          <DialogDescription>
            {item ? nombreItem(item) : ""} · {item?.sku}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {texto("stockMinimo", "Stock mínimo (alerta)", "number")}
            {texto("fechaVencimiento", "Fecha de vencimiento", "date")}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            {check("esCombustible", "Grifo: es combustible (se despacha por galones)")}
            {f.esCombustible && (
              <div className="grid gap-3 sm:grid-cols-2">
                {texto("iscGalon", "ISC por galón (S/)", "number")}
                {texto("capacidadTanque", "Capacidad del tanque (gal)", "number")}
              </div>
            )}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            {check("requiereReceta", "Farmacia: se vende con receta médica")}
            {texto("principioActivo", "Principio activo (para buscar equivalentes)")}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            {check("pesable", "Minimarket: se vende por peso o medida")}
            {f.pesable && texto("unidadMedida", "Unidad (kg, g, l, m…)")}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            {check("esInsumo", "Restaurante: es insumo (no se vende en mostrador)")}
            <p className="text-xs font-medium text-muted-foreground">
              Receta del plato: insumos que descuenta cada venta
            </p>
            {f.receta.map((r) => (
              <div key={r.variantId} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-foreground">{r.nombre}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  aria-label={`Cantidad de ${r.nombre}`}
                  value={r.cantidad}
                  onChange={(e) =>
                    setF({
                      ...f,
                      receta: f.receta.map((x) =>
                        x.variantId === r.variantId
                          ? { ...x, cantidad: Number(e.target.value) }
                          : x,
                      ),
                    })
                  }
                  className={cn(inputCls, "w-24")}
                />
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Quitar ${r.nombre}`}
                  onClick={() =>
                    setF({ ...f, receta: f.receta.filter((x) => x.variantId !== r.variantId) })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex gap-2">
              <select
                aria-label="Insumo"
                value={insumo}
                onChange={(e) => setInsumo(e.target.value)}
                className={inputCls}
              >
                <option value="">Agregar insumo…</option>
                {catalogo
                  .filter((x) => x.variantId !== item?.variantId)
                  .map((x) => (
                    <option key={x.variantId} value={x.variantId}>
                      {nombreItem(x)}
                    </option>
                  ))}
              </select>
              <Button size="sm" variant="outline" onClick={agregarInsumo} disabled={!insumo}>
                Agregar
              </Button>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            data-testid="pos-ficha-guardar"
            onClick={() => guardar.mutate()}
            disabled={guardar.isPending}
          >
            {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar ficha
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const marcas = (c?: PosProductoConfig) =>
  [
    c?.esCombustible && "Combustible",
    c?.requiereReceta && "Con receta",
    c?.pesable && `Por ${c.unidadMedida || "peso"}`,
    c?.esInsumo && "Insumo",
    c?.receta?.length && "Con receta de cocina",
    c?.stockMinimo != null && `Mín. ${c.stockMinimo}`,
    c?.fechaVencimiento && `Vence ${c.fechaVencimiento.slice(0, 10)}`,
  ].filter(Boolean) as string[];

function ProductosPos({ catalogo, cargando }: { catalogo: ItemCatalogo[]; cargando: boolean }) {
  const cfg = useProductoConfig();
  const [q, setQ] = useState("");
  const [edita, setEdita] = useState<ItemCatalogo | null>(null);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const buscando = !!q.trim();
  const grupos = useMemo(() => {
    const t = q.trim().toLowerCase();
    const lista = t
      ? catalogo.filter((i) =>
          `${nombreItem(i)} ${i.sku} ${i.companySku ?? ""}`.toLowerCase().includes(t),
        )
      : catalogo;
    const porProducto = agruparPorProducto(lista);
    // Sin búsqueda se listan primero los productos que ya tienen alguna ficha.
    const conFicha = (g: GrupoProducto) => g.variantes.some((v) => cfg.mapa.has(v.variantId));
    return (
      t ? porProducto : [...porProducto].sort((a, b) => Number(conFicha(b)) - Number(conFicha(a)))
    ).slice(0, 30);
  }, [catalogo, q, cfg.mapa]);
  const alternar = (clave: string) =>
    setAbiertos((prev) => {
      const sig = new Set(prev);
      if (!sig.delete(clave)) sig.add(clave);
      return sig;
    });
  const fichas = (v: ItemCatalogo) => {
    const m = marcas(cfg.mapa.get(v.variantId));
    return m.length ? (
      <span className="flex flex-wrap gap-1">
        {m.map((x) => (
          <Badge key={x} variant="tag">
            {x}
          </Badge>
        ))}
      </span>
    ) : (
      <span className="text-muted-foreground">Sin ficha</span>
    );
  };
  return (
    <Seccion titulo="Productos: ficha por rubro">
      <p className="-mt-1 mb-3 text-sm text-muted-foreground">
        Los productos se crean en Inventario. Aquí se marca lo propio del mostrador: combustible,
        receta médica, venta por peso, vencimiento, stock mínimo e insumos de cocina. Abre un
        producto para elegir su variante.
      </p>
      <input
        aria-label="Buscar producto"
        placeholder="Buscar por nombre o SKU"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className={cn(inputCls, "mb-3 max-w-sm")}
      />
      {cargando ? (
        <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
      ) : !grupos.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin productos.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 640 }}>
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2 font-semibold">Producto</th>
                <th className="px-2 py-2 font-semibold">SKU</th>
                <th className="px-2 py-2 font-semibold">Ficha POS</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const unica = g.variantes.length === 1 ? g.variantes[0] : null;
                const abre = buscando || abiertos.has(g.clave);
                if (unica)
                  return (
                    <tr
                      key={g.clave}
                      onClick={() => setEdita(unica)}
                      className="cursor-pointer border-b last:border-0 hover:bg-muted/50"
                    >
                      <td className="px-2 py-2.5 text-foreground">
                        <span data-testid="pos-ficha-fila">{nombreItem(unica)}</span>
                      </td>
                      <td className="px-2 py-2.5 text-foreground">{unica.sku}</td>
                      <td className="px-2 py-2.5 text-foreground">{fichas(unica)}</td>
                    </tr>
                  );
                const marcadas = g.variantes.filter((v) => cfg.mapa.has(v.variantId)).length;
                return [
                  <tr
                    key={g.clave}
                    data-testid="pos-ficha-producto"
                    onClick={() => alternar(g.clave)}
                    aria-expanded={abre}
                    className="cursor-pointer border-b hover:bg-muted/50"
                  >
                    <td className="px-2 py-2.5 font-medium text-foreground">
                      <span className="flex items-center gap-1.5">
                        <ChevronDown
                          className={cn("h-4 w-4 transition-transform", !abre && "-rotate-90")}
                        />
                        {g.productName}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {g.variantes.length} variantes
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">
                      {marcadas ? `${marcadas} con ficha` : "Sin ficha"}
                    </td>
                  </tr>,
                  ...(abre
                    ? g.variantes.map((v) => (
                        <tr
                          key={v.inventoryItemId}
                          onClick={() => setEdita(v)}
                          className="cursor-pointer border-b bg-muted/20 last:border-0 hover:bg-muted/50"
                        >
                          <td className="py-2.5 pr-2 pl-8 text-foreground">
                            <span data-testid="pos-ficha-fila">{nombreVariante(v)}</span>
                          </td>
                          <td className="px-2 py-2.5 text-foreground">{v.sku}</td>
                          <td className="px-2 py-2.5 text-foreground">{fichas(v)}</td>
                        </tr>
                      ))
                    : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      <ProductoConfigDialog
        item={edita}
        cfg={edita ? cfg.mapa.get(edita.variantId) : undefined}
        catalogo={catalogo}
        onClose={() => setEdita(null)}
      />
    </Seccion>
  );
}

// ---------------------------------------------------------------- Surtidores (grifo)

function Surtidores({
  pv,
  catalogo,
  combustibles,
}: {
  pv: PosPuntoVenta;
  catalogo: ItemCatalogo[];
  combustibles: Set<string>;
}) {
  const qc = useQueryClient();
  const surtidores = useQuery({
    queryKey: POS_KEYS.surtidores(pv.id),
    queryFn: () => posApi.surtidores(pv.id),
  });
  const [nombre, setNombre] = useState("");
  const [grados, setGrados] = useState<string[]>([]);
  const opciones = catalogo.filter((i) => combustibles.has(i.variantId));
  const listo = {
    onSuccess: () => refrescar(qc),
    onError: (e: unknown) => toast.error(errorTexto(e, "No se pudo guardar el surtidor.")),
  };
  const crear = useMutation({
    mutationFn: () =>
      posApi.crearSurtidor({
        puntoVentaId: pv.id,
        nombre: nombre.trim(),
        grados: opciones
          .filter((i) => grados.includes(i.variantId))
          .map((i) => ({ variantId: i.variantId, nombre: nombreItem(i) })),
      }),
    ...listo,
    onSuccess: () => {
      setNombre("");
      setGrados([]);
      refrescar(qc);
    },
  });
  const alternar = useMutation({
    mutationFn: (s: PosSurtidor) =>
      posApi.editarSurtidor(s.id, {
        puntoVentaId: s.puntoVentaId,
        nombre: s.nombre,
        grados: s.grados,
        activo: !s.activo,
      }),
    ...listo,
  });
  const borrar = useMutation({ mutationFn: (id: string) => posApi.borrarSurtidor(id), ...listo });
  return (
    <Seccion titulo={`Surtidores · ${pv.nombre}`}>
      <Tabla
        minimo={480}
        filas={surtidores.data ?? []}
        clave={(s) => s.id}
        vacio="Sin surtidores. Agrega el primero abajo."
        columnas={[
          { titulo: "Surtidor", celda: (s) => <b>{s.nombre}</b> },
          { titulo: "Grados", celda: (s) => s.grados.map((g) => g.nombre).join(" · ") || "—" },
          {
            titulo: "Estado",
            celda: (s) => (
              <button
                type="button"
                onClick={() => alternar.mutate(s)}
                aria-label={`Cambiar estado de ${s.nombre}`}
              >
                <Badge variant={s.activo ? "success" : "secondary"}>
                  {s.activo ? "Activo" : "Inactivo"}
                </Badge>
              </button>
            ),
          },
          {
            titulo: "",
            derecha: true,
            celda: (s) => (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Eliminar ${s.nombre}`}
                onClick={() => borrar.mutate(s.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ),
          },
        ]}
      />
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Campo label="Nuevo surtidor" className="w-48">
          <input
            data-testid="pos-surtidor-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Surtidor 1"
            className={inputCls}
          />
        </Campo>
        <div className="flex flex-wrap gap-3 pb-2 text-sm text-foreground">
          {opciones.map((i) => (
            <label key={i.variantId} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={grados.includes(i.variantId)}
                onChange={() =>
                  setGrados((g) =>
                    g.includes(i.variantId)
                      ? g.filter((x) => x !== i.variantId)
                      : [...g, i.variantId],
                  )
                }
              />
              {nombreItem(i)}
            </label>
          ))}
          {!opciones.length && (
            <span className="text-xs text-muted-foreground">
              Marca primero un producto como combustible en «Productos: ficha por rubro».
            </span>
          )}
        </div>
        <Button
          data-testid="pos-surtidor-crear"
          size="sm"
          onClick={() => crear.mutate()}
          disabled={!nombre.trim() || !grados.length || crear.isPending}
        >
          <Plus className="h-4 w-4" /> Agregar surtidor
        </Button>
      </div>
    </Seccion>
  );
}

// ---------------------------------------------------------------- Promociones por punto de venta

function PromosPorPunto({ puntos }: { puntos: PosPuntoVenta[] }) {
  const qc = useQueryClient();
  const { packs, loading } = usePacks();
  const promos = useQuery({ queryKey: POS_KEYS.promos, queryFn: posApi.promosPuntosVenta });
  const mapa = useMemo(
    () => new Map((promos.data ?? []).map((p) => [p.promoId, p.puntoVentaIds])),
    [promos.data],
  );
  const guardar = useMutation({
    mutationFn: ({ promoId, ids }: { promoId: string; ids: string[] }) =>
      posApi.guardarPromoPuntosVenta(promoId, ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: POS_KEYS.promos }),
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar la promoción.")),
  });
  const activas = packs.filter((p) => p.active);
  return (
    <Seccion titulo="Promociones por punto de venta">
      <p className="-mt-1 mb-3 text-sm text-muted-foreground">
        Las promociones se crean en Promociones (canal «Tienda física»). Sin marcar ninguna caja, la
        promoción vale en todos los puntos de venta.
      </p>
      {loading ? (
        <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
      ) : (
        <Tabla
          minimo={480}
          filas={activas}
          clave={(p) => p.id}
          vacio="Sin promociones activas."
          columnas={[
            { titulo: "Promoción", celda: (p) => p.name },
            {
              titulo: "Canales",
              celda: (p) => (p.channels?.length ? p.channels.join(", ") : "Todos"),
            },
            {
              titulo: "Vale en",
              celda: (p) => {
                const ids = mapa.get(p.id) ?? [];
                return (
                  <span className="flex flex-wrap gap-3">
                    {puntos.map((pv) => (
                      <label key={pv.id} className="flex items-center gap-1 text-foreground">
                        <input
                          type="checkbox"
                          checked={ids.includes(pv.id)}
                          disabled={guardar.isPending}
                          onChange={() =>
                            guardar.mutate({
                              promoId: p.id,
                              ids: ids.includes(pv.id)
                                ? ids.filter((x) => x !== pv.id)
                                : [...ids, pv.id],
                            })
                          }
                        />
                        {pv.nombre}
                      </label>
                    ))}
                    {!ids.length && <span className="text-xs text-muted-foreground">(todos)</span>}
                  </span>
                );
              },
            },
          ]}
        />
      )}
    </Seccion>
  );
}

// ---------------------------------------------------------------- Pantalla

function Contenido({ acceso }: { acceso: PosAcceso }) {
  const puntos = useQuery({ queryKey: POS_KEYS.puntosVenta, queryFn: posApi.puntosVenta });
  const { items, filas } = useCatalogo(null, true);
  const cfg = useProductoConfig();
  // El catálogo trae una fila por almacén: la ficha es por producto.
  const catalogo = useMemo(
    () => [...new Map(filas.map((i) => [i.variantId, i])).values()],
    [filas],
  );
  const combustibles = useMemo(
    () => new Set((cfg.data ?? []).filter((c) => c.esCombustible).map((c) => c.variantId)),
    [cfg.data],
  );
  const lista = puntos.data ?? [];
  return (
    <div className="space-y-4">
      <PuntosVenta puntos={lista} cargando={puntos.isLoading} />
      <Reglas acceso={acceso} />
      <ProductosPos catalogo={catalogo} cargando={items.isLoading} />
      {lista
        .filter((p) => p.rubro === "GRIFO")
        .map((p) => (
          <Surtidores key={p.id} pv={p} catalogo={catalogo} combustibles={combustibles} />
        ))}
      <PromosPorPunto puntos={lista} />
    </div>
  );
}

export function PuntosVentaScreen() {
  return (
    <PacksProvider>
      <PosFrame
        titulo="Puntos de Venta"
        descripcion="Cajas del negocio, reglas del supervisor y lo propio de cada rubro."
        soloAdmin
      >
        {(acceso) => <Contenido acceso={acceso} />}
      </PosFrame>
    </PacksProvider>
  );
}
