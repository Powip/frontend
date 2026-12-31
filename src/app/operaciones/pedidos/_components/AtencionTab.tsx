"use client";
import { CambiosPorAtender } from "@/components/guides-v23/CambiosPorAtender";
import { EtiquetasPedido } from "@/components/guides-v23/EtiquetasPedido";
import { ExternalOrderNumberCell, ExternalOrderNumberHead } from "@/components/orders/ExternalOrderNumberColumn";
import { hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { FinancialStatusBadge } from "@/components/shared/FinancialStatusBadge";
import { StockStateBadge } from "@/components/orders/StockStateBadge";

import { OrderOriginLabel } from "../../_shared/OrderOriginLabel";

import { WhatsAppLastNoticeIndicator } from "@/components/whatsapp/WhatsAppLastNoticeIndicator";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { OperationsTabHeading } from "./OperationsTabsHeader";
import {
  Clock3,
  Copy,
  PackageX,
  Send,
  Undo2,
} from "lucide-react";
import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import { OPS_PERMISSIONS } from "@/config/operationsPermissions";
import { ReturnToPreparedDialog } from "./ReturnToPreparedDialog";
import { previewReturnToPrepared, releaseSalesToPrepared } from "./returnToPrepared";
import ShalomManualRegisterForm from "@/components/shalom/ShalomManualRegisterForm";
import { ShalomRetrySend } from "./ShalomRetrySend";
import { saveManualShalomGuide } from "./shalomAlertActions";
import {
  SalesTableFilters,
  SalesFilters,
  emptySalesFilters,
  applyFilters,
  buildProductFilterOptions,
} from "@/components/ventas/SalesTableFilters";
import {
  ITEMS_PER_PAGE,
  PedidosActions,
  Sale,
  money,
  daysSince,
} from "./types";
import {
  FailureBadge,
  DiasBadge,
  WhatsAppIcon,
  formatDateTime,
  guessFailureReason,
  isShalomRegistrationError,
} from "./shared";

type AtencionSubView = "trabados" | "registro-shalom" | "reprogramados" | "devoluciones";

/** FEAT-48: su retorno se sigue en Guías y envíos › Por recoger, no desde aquí. */
const enRetorno = (sale: Sale) => sale.status === "EN_RETORNO" || sale.status === "DEVUELTO_POR_RESOLVER";

/**
 * Clasificación de sub-vista dentro de "Necesita Atención".
 *
 * No existe hoy un campo estructurado de "motivo de reprogramación de
 * entrega" separado de `callbackAt` (ver operations-pedidos-tabs.ts) — acá
 * se usa la misma señal: si tiene `callbackAt` seteado y no es una
 * devolución, se considera "reprogramado". Devoluciones = shalomStatus
 * DEVUELTO. Los registros fallidos en Shalom (shalomStatus FALLIDO con
 * mensaje de Shalom) van aparte en "Error al registrar en Shalom": no son
 * entregas fallidas. Todo lo demás con error de courier cae en "Trabados".
 */
function classify(sale: Sale): AtencionSubView {
  if (enRetorno(sale) || sale.shalomStatus === "DEVUELTO") return "devoluciones";
  if (isShalomRegistrationError(sale)) return "registro-shalom";
  if (sale.callbackAt) return "reprogramados";
  return "trabados";
}

function isVencido(sale: Sale): boolean {
  if (!sale.callbackAt) return false;
  return new Date(sale.callbackAt).getTime() < Date.now();
}

const SUB_VIEWS: { value: AtencionSubView; label: string }[] = [
  { value: "trabados", label: "Trabados" },
  { value: "registro-shalom", label: "Error al registrar en Shalom" },
  { value: "reprogramados", label: "Reprogramados" },
  { value: "devoluciones", label: "Devoluciones" },
];

export function AtencionTab({
  sales,
  actions,
  initialSearch,
  initialQf,
  total,
  onResolved,
}: {
  sales: Sale[];
  actions: PedidosActions;
  initialSearch?: string;
  initialQf?: string;
  /** Alertas que hay en total en el servidor; si superan las cargadas se avisa. */
  total?: number;
  /** Se llama tras resolver una alerta de Shalom, para recargar la lista. */
  onResolved?: () => void;
}) {
  const [filters, setFilters] = useState<SalesFilters>({
    ...emptySalesFilters,
    search: initialSearch ?? "",
  });
  const [subView, setSubView] = useState<AtencionSubView>(
    initialQf === "fallidos"
      ? "devoluciones"
      : initialQf === "errores-agencia"
        ? sales.some(isShalomRegistrationError)
          ? "registro-shalom"
          : "trabados"
        : "trabados",
  );
  const [motivoChip, setMotivoChip] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [retrySale, setRetrySale] = useState<Sale | null>(null);
  // «Devolver a Preparado»: foto de los pedidos elegidos al abrir el diálogo.
  const [returnSales, setReturnSales] = useState<Sale[] | null>(null);
  // Estable: el diálogo consulta a ms-ventas una sola vez al abrir (Despachados con el stock salido).
  const returnPreview = useCallback(
    (toCheck: Parameters<typeof previewReturnToPrepared>[0]) => previewReturnToPrepared(toCheck, axiosAuth, API.ventas ?? ""),
    [],
  );
  const canReturnToPrepared = actions.can(OPS_PERMISSIONS.MANAGE_GUIDES);
  // FEAT-31: «N° Externo» solo se dibuja si algún pedido de la pestaña lo trae.
  const showExternalCol = hasExternalOrderNumbers(sales);

  const bySubView = useMemo(
    () => sales.filter((s) => classify(s) === subView),
    [sales, subView],
  );

  const statusOptions = useMemo(() => {
    const set = new Set<Sale["status"]>();
    for (const s of sales) set.add(s.status);
    return Array.from(set);
  }, [sales]);

  const channelOptions = useMemo(() => {
    const set = new Set<string>(actions.salesChannels);
    for (const s of sales) if (s.salesChannel) set.add(s.salesChannel);
    return Array.from(set).sort();
  }, [sales, actions.salesChannels]);

  const productOptions = useMemo(() => buildProductFilterOptions(sales), [sales]);

  const motivoOptions = useMemo(() => {
    if (subView !== "trabados") return [];
    const set = new Set<string>();
    for (const s of bySubView) set.add(guessFailureReason(s));
    return Array.from(set);
  }, [bySubView, subView]);

  const byMotivo = useMemo(
    () =>
      subView === "trabados" && motivoChip
        ? bySubView.filter((s) => guessFailureReason(s) === motivoChip)
        : bySubView,
    [bySubView, subView, motivoChip],
  );

  const filtered = useMemo(
    () => applyFilters(byMotivo, filters),
    [byMotivo, filters],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const paged = filtered.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE,
  );

  const enJuego = useMemo(
    () => bySubView.reduce((sum, s) => sum + s.total, 0),
    [bySubView],
  );

  // Contra `sales` (todo lo de esta pestaña) y no contra `filtered` — si no,
  // cambiar de sub-vista (Trabados/Reprogramados/Devoluciones) o de motivo
  // descartaría en silencio lo seleccionado en otra vista.
  const selectedSales = sales.filter((s) => selectedIds.has(s.id));
  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAllPage = () => {
    setSelectedIds((prev) => {
      const allSelected = paged.every((s) => prev.has(s.id));
      const next = new Set(prev);
      paged.forEach((s) => (allSelected ? next.delete(s.id) : next.add(s.id)));
      return next;
    });
  };

  const changeSubView = (v: AtencionSubView) => {
    setSubView(v);
    setMotivoChip("");
    setSelectedIds(new Set());
    setPage(1);
  };

  return (
    <div className="space-y-3">
      <OperationsTabHeading tab="atencion" total={total ?? sales.length} />
      <CambiosPorAtender />
      {total !== undefined && total > sales.length && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Se muestran las {sales.length} alertas más recientes de {total}. Resuelve algunas para ver las siguientes.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {SUB_VIEWS.map((v) => {
          const count = sales.filter((s) => classify(s) === v.value).length;
          return (
            <button
              key={v.value}
              onClick={() => changeSubView(v.value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                subView === v.value
                  ? "border-red-500 bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                  : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
              }`}
            >
              {v.label} ({count})
            </button>
          );
        })}
      </div>

      {subView === "trabados" && bySubView.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <span>💰</span>
          <div>
            <b>{money(enJuego)} en juego</b> — valor total de los{" "}
            {bySubView.length} pedidos trabados en agencia o con error del
            courier.
          </div>
        </div>
      )}

      {subView === "registro-shalom" && bySubView.length > 0 && (
        <div
          className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
          data-testid="shalom-registration-info"
        >
          <span>⚠️</span>
          <div>
            <b>{bySubView.length} pedidos no se registraron en Shalom.</b> No son entregas
            fallidas: Shalom rechazó el registro del envío y el paquete no tiene orden de
            servicio. Si ya lo registraste a mano en Shalom Pro, usa «Ya lo registré en Shalom» y
            guarda la guía: no vuelvas a enviarlo, porque se crearía una guía duplicada. Si
            todavía no está en Shalom, usa «Reintentar envío».
          </div>
        </div>
      )}

      {subView === "trabados" && motivoOptions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMotivoChip("")}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${motivoChip === "" ? "border-primary bg-primary/10 text-primary dark:bg-primary/15" : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"}`}
          >
            Todos los motivos
          </button>
          {motivoOptions.map((m) => (
            <button
              key={m}
              onClick={() => setMotivoChip(motivoChip === m ? "" : m)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${motivoChip === m ? "border-primary bg-primary/10 text-primary dark:bg-primary/15" : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"}`}
            >
              {m} ({bySubView.filter((s) => guessFailureReason(s) === m).length}
              )
            </button>
          ))}
        </div>
      )}

      <SalesTableFilters
        filters={filters}
        onFiltersChange={(f) => {
          setFilters(f);
          setPage(1);
        }}
        showZoneFilter
        showCourierFilter
        showStatusFilter
        showChannelFilter
        availableCouriers={actions.apiCouriers}
        availableStatuses={statusOptions}
        availableChannels={channelOptions}
        showProductFilter
        availableProducts={productOptions}
      />

      {subView !== "devoluciones" && selectedSales.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2">
          <span className="text-xs font-semibold text-muted-foreground">
            {selectedSales.length} seleccionados
          </span>
          {subView === "trabados" && canReturnToPrepared && (
            <Button
              size="sm"
              className="h-8 gap-1 text-xs"
              title="Saca los pedidos de su guía y los deja en Preparados para asignarles una guía nueva"
              onClick={() => setReturnSales(selectedSales.filter((s) => !enRetorno(s)))}
            >
              <Undo2 className="h-3.5 w-3.5" />
              Devolver a Preparado
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={() =>
              actions.onBulkDeliveryReschedule(selectedSales.map((s) => s.id))
            }
          >
            <Clock3 className="h-3.5 w-3.5" />
            Reprogramar en lote
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={() => actions.onBulkWhatsApp(selectedSales)}
          >
            <WhatsAppIcon className="h-3.5 w-3.5" />
            WhatsApp masivo
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={() => actions.onCopySelected(selectedSales)}
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              {subView !== "devoluciones" && (
                <TableHead className="w-8">
                  <Checkbox
                    checked={
                      paged.length > 0 &&
                      paged.every((s) => selectedIds.has(s.id))
                    }
                    onCheckedChange={toggleAllPage}
                  />
                </TableHead>
              )}
              <TableHead>N° Orden</TableHead>
              {showExternalCol && <ExternalOrderNumberHead />}
              <TableHead>Cliente</TableHead>
              <TableHead>Distrito</TableHead>
              <TableHead>Guía / Courier</TableHead>
              <TableHead>Detalle</TableHead>
              {subView === "trabados" && <TableHead>Trabado hace</TableHead>}
              <TableHead>Total / Saldo</TableHead>
              <TableHead className="sticky right-0 z-20 bg-muted text-right">
                Acciones
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={8 + (showExternalCol ? 1 : 0)}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  Nada pendiente en esta sub-vista
                </TableCell>
              </TableRow>
            )}
            {paged.map((sale) => {
              const vencido = subView === "reprogramados" && isVencido(sale);
              return (
                <TableRow
                  key={sale.id}
                  className={
                    vencido ? "bg-red-50 dark:bg-red-500/5" : undefined
                  }
                >
                  {subView !== "devoluciones" && (
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.has(sale.id)}
                        onCheckedChange={() => toggle(sale.id)}
                      />
                    </TableCell>
                  )}
                  <TableCell className="font-medium">
                    {sale.orderNumber}<OrderOriginLabel {...sale} />
                    <EtiquetasPedido pedido={sale} conProductos onVer={(id) => actions.onCambio?.(sale.id, id)} />
                    <StockStateBadge state={sale.stockState} className="mt-1 flex w-fit" />
                  </TableCell>
                  {showExternalCol && <ExternalOrderNumberCell value={sale.externalOrderNumber} />}
                  <TableCell>
                    <div className="font-medium">{sale.clientName}</div>
                    <div className="text-xs text-muted-foreground">
                      {sale.phoneNumber}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {sale.district || "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {sale.guideNumber || "—"} · {sale.courier || "—"}
                  </TableCell>
                  <TableCell>
                    {subView === "reprogramados" ? (
                      <span
                        className={`text-xs font-medium ${vencido ? "text-red-600" : "text-muted-foreground"}`}
                      >
                        {vencido ? "Vencido — era para " : "Reprogramado para "}
                        {formatDateTime(sale.callbackAt)}
                      </span>
                    ) : subView === "devoluciones" ? (
                      <FailureBadge
                        shalomStatus={sale.shalomStatus}
                        shalomError={sale.shalomError}
                        syncErrors={sale.syncErrors}
                      />
                    ) : (
                      <FailureBadge
                        shalomStatus={sale.shalomStatus}
                        shalomError={sale.shalomError}
                        syncErrors={sale.syncErrors}
                      />
                    )}
                  </TableCell>
                  {subView === "trabados" && (
                    <TableCell>
                      <DiasBadge days={daysSince(sale.updatedAt)} />
                    </TableCell>
                  )}
                  <TableCell className="text-sm tabular-nums">
                    {money(sale.total)}<div className="mt-1"><FinancialStatusBadge pendingAmount={sale.pendingPayment} status={sale.status} /></div>
                    {sale.pendingPayment > 0 && (
                      <div className="text-xs font-semibold text-red-600">
                        Saldo {money(sale.pendingPayment)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="sticky right-0 z-10 bg-gray-100 dark:bg-gray-900 border-l">
                    <div className="flex items-center justify-end gap-1">
                      {enRetorno(sale) ? (
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                          <Link href={`/operaciones/guias?tab=por-recoger&vista=${sale.status === "EN_RETORNO" ? "retornos" : "resolver"}&q=${encodeURIComponent(sale.orderNumber)}`}>Ver retorno</Link>
                        </Button>
                      ) : subView === "devoluciones" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          title="La devolución queda por recibir en Inventario › Recepciones"
                          onClick={() => actions.onCourierReturn(sale)}
                        >
                          <PackageX className="h-3 w-3" />
                          Devuelto por courier
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          onClick={() => actions.onDeliveryReschedule(sale)}
                        >
                          <Clock3 className="h-3 w-3" />
                          Reprogramar
                        </Button>
                      )}
                      {subView === "registro-shalom" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs"
                          title="Envía a Shalom solo este pedido. No lo uses si ya lo registraste a mano."
                          onClick={() => setRetrySale(sale)}
                        >
                          <Send className="h-3 w-3" />
                          Reintentar envío
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="relative h-7 w-7 text-green-600 hover:text-green-700"
                        title="WhatsApp"
                        onClick={() => actions.onWhatsApp(sale)}
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        <WhatsAppLastNoticeIndicator notice={sale.waLastNotice} orderId={sale.id} />
                      </Button>
                      <OrderDetailButton orderId={sale.id} orderNumber={sale.orderNumber} />
                    </div>
                    {/* En la columna fija: en «Detalle» quedaba tapado y había que desplazar la tabla. */}
                    {subView === "registro-shalom" && (
                      <div className="ml-auto flex max-w-sm justify-end whitespace-normal">
                        <ShalomManualRegisterForm
                          idPrefix={`atencion-${sale.id}`}
                          initialGuideNumber={sale.externalTrackingNumber}
                          onSubmit={async (guideNumber, trackingCode) => {
                            if (await saveManualShalomGuide(sale, guideNumber, trackingCode)) onResolved?.();
                          }}
                        />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        itemsPerPage={ITEMS_PER_PAGE}
        onPageChange={setPage}
        itemName="pedidos"
      />

      {returnSales && (
        <ReturnToPreparedDialog
          sales={returnSales}
          onClose={() => setReturnSales(null)}
          release={(eligible) => releaseSalesToPrepared(eligible, axiosAuth, API.courier ?? "")}
          preview={returnPreview}
          onReleased={() => {
            setSelectedIds(new Set());
            onResolved?.();
          }}
        />
      )}

      {retrySale && (
        <ShalomRetrySend
          key={retrySale.id}
          sale={retrySale}
          companyId={actions.companyId}
          onClose={() => setRetrySale(null)}
          onSent={() => onResolved?.()}
        />
      )}
    </div>
  );
}
