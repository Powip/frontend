"use client";

import { ExternalOrderNumberCell, ExternalOrderNumberHead } from "@/components/orders/ExternalOrderNumberColumn";
import { hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { DollarSign, AlertTriangle, UserPen, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { CcPedidoPrevioAviso } from "./CcPedidoPrevioAviso";
import { CcFlujosAviso } from "./CcFlujosAviso";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { WhatsAppLastNoticeIndicator } from "@/components/whatsapp/WhatsAppLastNoticeIndicator";
import { parseWhatsAppLastNotice } from "@/features/whatsapp/utils/last-notice.util";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OrderHeader, SubEstadoCc, TipoGestionCC } from "@/interfaces/IOrder";
import AliclikStatusBadge from "@/components/aliclik/AliclikStatusBadge";
import EvaStatusBadge from "@/components/eva/EvaStatusBadge";
import { StockStateBadge } from "@/components/orders/StockStateBadge";
import SendToEvaButton from "@/components/eva/SendToEvaButton";
import { guideOrderBalance } from "@/utils/guideOrderBalance";
import { isEvaCourier } from "@/utils/courierNormalizer";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  resolveStoreName,
  resolvePowipStoreName,
  getPedidoMontos,
  getUpsellCount,
  isDniFaltante,
  effectiveSubEstadoCc,
  type PowipStore,
} from "./ccPedidoFields";

/* ---------- Sub-estado chip ---------- */
const SUB_ESTADO_STYLES: Record<SubEstadoCc, { label: string; cls: string }> = {
  por_confirmar:        { label: "Por confirmar",  cls: "bg-red-100 text-red-700 border border-red-200" },
  contactado:           { label: "Contactado",     cls: "bg-blue-100 text-blue-700 border border-blue-200" },
  no_contesta:          { label: "No contesta",    cls: "bg-amber-100 text-amber-700 border border-amber-200" },
  anulado_cc:           { label: "Anulado CC",     cls: "bg-gray-100 text-gray-600 border border-gray-200" },
  confirmado:           { label: "Confirmado",     cls: "bg-green-100 text-green-700 border border-green-200" },
  reprogramado:         { label: "Reprogramado",   cls: "bg-primary/10 text-primary border border-primary/25" },
  entrega_lima:         { label: "Entrega Lima",   cls: "bg-teal-100 text-teal-700 border border-teal-200" },
  carrito_sin_contactar:{ label: "Sin contactar",  cls: "bg-primary/10 text-primary border border-primary/20" },
  carrito_contactado:   { label: "Contactado",     cls: "bg-blue-100 text-blue-700 border border-blue-200" },
  carrito_recuperado:   { label: "Recuperado ✓",   cls: "bg-green-100 text-green-700 border border-green-200" },
};

/* ---------- Canal chip ---------- */
const CANAL_COLORS: Record<string, string> = {
  releasit:           "bg-orange-100 text-orange-700",
  shopify_cod:        "bg-green-100 text-green-700",
  shopify_pagado:     "bg-emerald-100 text-emerald-700",
  flujos_cod:         "bg-teal-100 text-teal-700",
  flujos:             "bg-teal-50 text-teal-700",
  tiktok_live:        "bg-pink-100 text-pink-700",
  catalogo_cod:       "bg-indigo-100 text-indigo-700",
  google_sheets:      "bg-yellow-100 text-yellow-700",
  whatsapp_manual:    "bg-green-100 text-green-700",
  carrito_abandonado: "bg-primary/10 text-primary",
};

function IntentoDots({ intentos, max = 3 }: { intentos: number; max?: number }) {
  return (
    <div className="flex gap-0.5 items-center">
      {Array.from({ length: max }).map((_, i) => (
        <span
          key={i}
          className={`w-2 h-2 rounded-full ${i < intentos ? "bg-red-500" : "bg-gray-200 dark:bg-slate-600"}`}
        />
      ))}
    </div>
  );
}

interface Props {
  data: OrderHeader[];
  tipoGestion: TipoGestionCC;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[]) => void;
  onWhatsApp: (order: OrderHeader) => void;
  onGestionarPago: (order: OrderHeader) => void;
  onReassignSeller?: (order: OrderHeader) => void;
  onRecuperar?: (order: OrderHeader) => void;
  onEvaSent?: (order: OrderHeader) => void;
  page?: number;
  totalPages?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  /** Contenido de la fila vacía (p. ej. "sin resultados" de una búsqueda). */
  emptyMessage?: ReactNode;
  /** Tiendas de Powip del negocio: con 2 o más, la columna «Tienda» muestra la tienda de cada pedido. */
  stores?: readonly PowipStore[];
  /** Columna «Asesora»: nombre de cada asesora por id (incluye pausadas, para mostrar quién lo tiene). */
  asesoraNombres?: ReadonlyMap<string, string>;
  /** Solo gestores: asesoras que pueden recibir pedidos. Con `onAsignarAsesora`, la columna es un selector. */
  asesorasActivas?: readonly { id: string; nombre: string | null }[];
  onAsignarAsesora?: (order: OrderHeader, nuevoAgenteId: string | null) => void;
  /** Pedido cuya asesora se está guardando (deshabilita su selector). */
  asignandoId?: string | null;
}

const SIN_ASESORA = "";

function AsesoraCell({
  order,
  nombres,
  activas,
  onAsignar,
  saving,
}: {
  order: OrderHeader;
  nombres?: ReadonlyMap<string, string>;
  activas?: readonly { id: string; nombre: string | null }[];
  onAsignar?: (order: OrderHeader, nuevoAgenteId: string | null) => void;
  saving: boolean;
}) {
  const actual = order.ccAgenteId ?? null;
  const nombreActual = actual ? (nombres?.get(actual) ?? "Asesora sin nombre") : null;
  if (!onAsignar || !activas) {
    return nombreActual ? (
      <span className="text-xs">{nombreActual}</span>
    ) : (
      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
        Sin asesora
      </span>
    );
  }
  const actualEsActiva = !actual || activas.some((a) => a.id === actual);
  return (
    <select
      aria-label={`Asesora del pedido ${order.orderNumber}`}
      data-testid="cc-asesora-select"
      value={actual ?? SIN_ASESORA}
      disabled={saving}
      onChange={(e) => onAsignar(order, e.target.value === SIN_ASESORA ? null : e.target.value)}
      className={`max-w-[150px] px-2 py-1 border rounded-lg text-xs bg-white outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer disabled:opacity-50 ${
        actual ? "border-gray-200 text-gray-700" : "border-amber-200 text-amber-700"
      }`}
    >
      <option value={SIN_ASESORA}>Sin asesora</option>
      {!actualEsActiva && actual && (
        <option value={actual} disabled>
          {nombreActual} (pausada)
        </option>
      )}
      {activas.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nombre ?? nombres?.get(a.id) ?? a.id.slice(0, 8)}
        </option>
      ))}
    </select>
  );
}

export function CcPedidosTable({
  data,
  tipoGestion,
  selectedIds,
  onToggle,
  onToggleAll,
  onWhatsApp,
  onGestionarPago,
  onReassignSeller,
  onRecuperar,
  onEvaSent,
  page = 1,
  totalPages = 1,
  total,
  onPageChange,
  emptyMessage = "No hay pedidos en esta categoría",
  stores,
  asesoraNombres,
  asesorasActivas,
  onAsignarAsesora,
  asignandoId,
}: Props) {
  const showAsesora = !!asesoraNombres;
  const showAdelanto = tipoGestion === "cod";
  const showIntentos = tipoGestion === "cod" || tipoGestion === "carrito";

  const allSelected = data.length > 0 && data.every((o) => selectedIds.has(o.id));
  // FEAT-31: «N° Externo» solo se dibuja si algún pedido de la tabla lo trae.
  const showExternalCol = hasExternalOrderNumbers(data);

  const showPagination = onPageChange && totalPages > 1;

  return (
    <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => onToggleAll(data.map((o) => o.id))}
                className="cursor-pointer"
              />
            </TableHead>
            <TableHead>N° Orden</TableHead>
            {showExternalCol && <ExternalOrderNumberHead />}
            <TableHead>Fecha</TableHead>
            {/* Junto al número y la fecha: a 1366 px queda a la vista sin desplazar la tabla. */}
            {showAsesora && <TableHead className="min-w-[130px]">Asesora</TableHead>}
            <TableHead>Cliente</TableHead>
            <TableHead>Teléfono</TableHead>
            <TableHead>Tienda</TableHead>
            <TableHead>Canal</TableHead>
            <TableHead>Sub-estado</TableHead>
            <TableHead>Aliclik</TableHead>
            <TableHead>EVA</TableHead>
            {showAdelanto && <TableHead>Adelanto</TableHead>}
            {showAdelanto && <TableHead>Por cobrar</TableHead>}
            <TableHead>Total</TableHead>
            <TableHead>Upsell</TableHead>
            {showIntentos && <TableHead>Intentos</TableHead>}
            <TableHead>Vendedor</TableHead>
            <TableHead>Región</TableHead>
            <TableHead className="sticky right-[112px] z-20 w-[90px] min-w-[90px] bg-white dark:bg-slate-800">Resumen</TableHead>
            <TableHead className="sticky right-0 z-20 w-[112px] min-w-[112px] bg-white text-right dark:bg-slate-800">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((order) => {
            const clientName = order.customer?.fullName ?? "—";
            const phone = order.customer?.phoneNumber ?? "—";
            const { grandTotal, totalPaid, porCobrar } = getPedidoMontos(order);

            const subEstado = effectiveSubEstadoCc(order);
            const subStyle = subEstado ? SUB_ESTADO_STYLES[subEstado] : null;
            const canalStyle = order.canalOrigen
              ? (CANAL_COLORS[order.canalOrigen] ?? "bg-gray-100 text-gray-600")
              : "bg-gray-100 text-gray-600";

            const dniFaltante = isDniFaltante(order);
            const moneyPrefix = order.currency === "PEN" ? "S/" : order.currency || "Moneda no informada";

            return (
              <TableRow key={order.id}>
                <TableCell>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(order.id)}
                    onChange={() => onToggle(order.id)}
                    className="cursor-pointer"
                  />
                </TableCell>

                <TableCell className="font-mono text-xs font-semibold">
                  {order.orderNumber}
                    {order.commercialStage === "LEAD" && <span className="block text-xs">Lead · compra pendiente</span>}
                    <StockStateBadge state={order.stockState} className="mt-1 flex w-fit font-sans" />
                </TableCell>

                {showExternalCol && <ExternalOrderNumberCell value={order.externalOrderNumber} />}

                {/* Fecha de creación */}
                <TableCell className="text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                  {order.created_at
                    ? format(new Date(order.created_at), "dd/MM/yy", { locale: es })
                    : "—"}
                </TableCell>

                {showAsesora && (
                  <TableCell>
                    <AsesoraCell
                      order={order}
                      nombres={asesoraNombres}
                      activas={asesorasActivas}
                      onAsignar={onAsignarAsesora}
                      saving={asignandoId === order.id}
                    />
                  </TableCell>
                )}

                {/* Cliente + badge DNI faltante */}
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm">{clientName}</span>
                    {dniFaltante && (
                      <span
                        title="DNI faltante — requerido para courier"
                        className="text-red-500 flex-shrink-0"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <CcPedidoPrevioAviso previo={order.ccPedidoPrevio} />
                  <CcFlujosAviso confirmation={order.flujosConfirmation} />
                </TableCell>

                <TableCell className="text-xs">{phone}</TableCell>

                {/* Tienda: con 2+ tiendas, la tienda de Powip del pedido (+ marca del producto como dato
                    secundario); con una sola, como siempre: vendor de Shopify o canal de origen. */}
                <TableCell>
                  {(() => {
                    const powipStore = resolvePowipStoreName(order, stores);
                    const label = resolveStoreName(order);
                    if (!powipStore) {
                      return label ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300 uppercase tracking-wide">
                          {label}
                        </span>
                      ) : (
                        <span className="text-gray-300 text-xs">—</span>
                      );
                    }
                    const secondary = label && label.toLowerCase() !== powipStore.toLowerCase() ? label : null;
                    return (
                      <div className="flex flex-col items-start gap-0.5">
                        <span
                          data-testid="cc-tienda-powip"
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300 uppercase tracking-wide"
                        >
                          {powipStore}
                        </span>
                        {secondary && (
                          <span
                            data-testid="cc-tienda-vendor"
                            title="Marca del producto"
                            className="text-[10px] text-gray-400 dark:text-slate-500 uppercase tracking-wide px-2"
                          >
                            {secondary}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </TableCell>

                {/* Canal chip */}
                <TableCell>
                  {order.canalOrigen ? (
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${canalStyle}`}>
                      {order.canalOrigen}
                    </span>
                  ) : (
                    <span className="text-gray-400 text-xs">—</span>
                  )}
                </TableCell>

                {/* Sub-estado chip */}
                <TableCell>
                  {order.ccEtiqueta === "compra_confirmada_pendiente_despacho" ? (
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200"
                      title="La compra ya está confirmada en Ventas. Falta confirmar el despacho desde Call Center."
                    >
                      Compra confirmada · falta despacho
                    </span>
                  ) : subStyle ? (
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${subStyle.cls}`}>
                      {subStyle.label}
                    </span>
                  ) : (
                    <span className="text-gray-400 text-xs">—</span>
                  )}
                </TableCell>

                {/* Aliclik badge */}
                <TableCell>
                  <AliclikStatusBadge
                    aliclikDispatchStatus={order.aliclikDispatchStatus}
                    aliclikSyncedAt={order.aliclikSyncedAt}
                  />
                </TableCell>

                {/* EVA badge + envío */}
                <TableCell>
                  <div className="flex flex-col gap-1 items-start">
                    <EvaStatusBadge
                      evaStatus={order.evaStatus}
                      evaSyncedAt={order.evaSyncedAt}
                    />
                    {isEvaCourier(order.courier) && !order.evaStatus && (
                      <SendToEvaButton
                        orderId={order.id}
                        recipientName={clientName}
                        recipientPhone={order.customer?.phoneNumber ?? ""}
                        district={order.customer?.district ?? ""}
                        address={order.customer?.address ?? ""}
                        amount={porCobrar}
                        orderNumber={order.orderNumber}
                        awaitingApprovalAmount={guideOrderBalance(order).awaitingApproval}
                        items={order.items}
                        onSuccess={() => onEvaSent?.(order)}
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-[10px]"
                        label="Enviar"
                      />
                    )}
                  </div>
                </TableCell>

                {showAdelanto && (
                  <TableCell className="text-green-600 text-sm font-medium">
                    {moneyPrefix} {totalPaid.toFixed(2)}
                  </TableCell>
                )}
                {showAdelanto && (
                  <TableCell className="text-red-600 text-sm font-medium">
                    {moneyPrefix} {porCobrar.toFixed(2)}
                  </TableCell>
                )}

                <TableCell className="text-sm">{moneyPrefix} {grandTotal.toFixed(2)}</TableCell>

                {/* Upsell */}
                <TableCell className="text-center">
                  {(() => {
                    const count = getUpsellCount(order);
                    return count > 0 ? (
                      <span className="text-[11px] font-bold text-orange-600 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800 px-2 py-0.5 rounded-full">
                        +{count}
                      </span>
                    ) : (
                      <span className="text-gray-300 text-xs">—</span>
                    );
                  })()}
                </TableCell>

                {showIntentos && (
                  <TableCell>
                    <IntentoDots intentos={order.callAttempts ?? 0} />
                  </TableCell>
                )}

                <TableCell className="text-xs">
                  <span className="inline-flex items-center gap-1">
                    <span>{order.sellerName ?? "—"}</span>
                    {onReassignSeller && (
                      <button
                        title="Reasignar vendedor"
                        className="text-muted-foreground hover:text-foreground transition-colors"
                        onClick={() => onReassignSeller(order)}
                      >
                        <UserPen className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                </TableCell>

                <TableCell className="text-xs text-gray-500 dark:text-slate-400">{order.salesRegion}</TableCell>

                {/* Ver pedido */}
                <TableCell className="sticky right-[112px] z-10 w-[90px] min-w-[90px] border-l bg-white dark:bg-slate-800">
                  <OrderDetailButton orderId={order.id} orderNumber={order.orderNumber} />
                </TableCell>

                {/* Acciones */}
                <TableCell className="sticky right-0 z-10 w-[112px] min-w-[112px] border-l bg-white text-right dark:bg-slate-800">
                  <div className="flex gap-1 justify-end">
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7 bg-amber-50 hover:bg-amber-100 text-amber-600"
                      onClick={() => onGestionarPago(order)}
                      title="Gestionar pagos"
                    >
                      <DollarSign className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="relative h-7 w-7 bg-green-500 hover:bg-green-600 text-white border-green-600"
                      onClick={() => onWhatsApp(order)}
                      title="WhatsApp"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5" />
                      <WhatsAppLastNoticeIndicator notice={parseWhatsAppLastNotice(order.waLastNotice)} orderId={order.id} />
                    </Button>
                    {order.commercialStage !== "LEAD" && subEstado === "anulado_cc" && onRecuperar && (
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-7 w-7 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border-indigo-300"
                        onClick={() => onRecuperar(order)}
                        title="Recuperar venta"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {data.length === 0 && (
            <TableRow>
              <TableCell colSpan={19 + (showExternalCol ? 1 : 0) + (showAsesora ? 1 : 0)} className="text-center text-gray-400 dark:text-slate-500 py-8 text-sm">
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {/* Paginación */}
      {showPagination && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/50">
          <p className="text-xs text-gray-500 dark:text-slate-400">
            Página {page} de {totalPages}
            {total != null && ` — ${total} pedidos en total`}
          </p>
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              className="h-7 w-7"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>

            {/* Números de página: ventana de 5 alrededor de la actual */}
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 2)
              .reduce<(number | "…")[]>((acc, p, idx, arr) => {
                if (idx > 0 && p - (arr[idx - 1] as number) > 1) acc.push("…");
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === "…" ? (
                  <span key={`ellipsis-${i}`} className="px-1.5 text-xs text-gray-400">…</span>
                ) : (
                  <Button
                    key={p}
                    size="sm"
                    variant={p === page ? "default" : "outline"}
                    className="h-7 min-w-[28px] text-xs px-2"
                    onClick={() => onPageChange(p as number)}
                  >
                    {p}
                  </Button>
                ),
              )}

            <Button
              size="icon"
              variant="outline"
              className="h-7 w-7"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
