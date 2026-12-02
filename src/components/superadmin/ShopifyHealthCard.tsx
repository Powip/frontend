"use client";

import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePaginas } from "@/hooks/usePaginas";
import { ShopifyHealthReport, useShopifyHealth } from "@/hooks/useShopifyHealth";

const STATUS_LABEL: Record<string, string> = {
  ok: "OK",
  error: "Error",
  token_revocado: "Token revocado",
  plan_impago: "Plan impago",
  desinstalada: "Desinstalada",
};

const ISSUE_LABEL: Record<string, string> = {
  falta_en_powip: "Falta en Powip",
  pago_distinto: "Pago distinto",
  cancelacion_sin_reflejar: "Cancelación sin reflejar",
  total_distinto: "Total distinto",
  faltan_datos_cliente: "Faltan datos del cliente",
  producto_sin_vincular: "Producto sin vincular",
};

const shortShop = (url: string) => url.replace(/\.myshopify\.com$/, "");

const TIENDAS_POR_PAGINA = 10;
const PEDIDOS_POR_PAGINA = 20;
type Tienda = ShopifyHealthReport["shops"][number];
type Problema = ShopifyHealthReport["issues"][number];
const claveTienda = (shop: Tienda) => shop.shopUrl;
const claveProblema = (issue: Problema) => issue.id ?? `${issue.shopUrl}|${issue.orderName}|${issue.type}|${issue.detectedAt}`;

/** El chequeo corre cada hora: más de 2 h sin correr es un problema. */
const AUDIT_STALE_MS = 2 * 60 * 60 * 1000;

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" })
    : "—";

/** Contenido de la tarjeta (sin datos remotos), separado para poder testearlo. */
export function ShopifyHealthContent({ report }: { report: ShopifyHealthReport }) {
  const s = report.summary;
  const failedShops = report.lastAuditFailedShops ?? 0;
  const auditStale =
    !!report.lastAuditAt &&
    new Date(report.generatedAt).getTime() - new Date(report.lastAuditAt).getTime() > AUDIT_STALE_MS;
  const problems =
    s.error + s.token_revocado + s.plan_impago + s.desinstalada + s.openIssues + (s.dlq ?? 0) + failedShops;
  // Sin dato de la cola no se puede afirmar que esté todo bien.
  const allOk = problems === 0 && report.shops.length === 0 && s.dlq !== null && !auditStale;
  const tiendas = usePaginas(report.shops, TIENDAS_POR_PAGINA, claveTienda);
  const pedidos = usePaginas(report.issues, PEDIDOS_POR_PAGINA, claveProblema);
  // El servicio devuelve los más recientes, con tope: si hay más abiertos, se dice cuántos se ven.
  const recorte = report.issues.length < s.openIssues ? ` · se muestran los ${report.issues.length} más recientes` : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {allOk ? (
          <Badge className="bg-green-500">Todo OK</Badge>
        ) : (
          <>
            <span>{s.ok} OK</span>
            {s.error > 0 && <span>{s.error} con error</span>}
            {s.token_revocado > 0 && <span>{s.token_revocado} token revocado</span>}
            {s.plan_impago > 0 && <span>{s.plan_impago} plan impago</span>}
            {s.desinstalada > 0 && <span>{s.desinstalada} desinstalada</span>}
            {s.openIssues > 0 && <span>{s.openIssues} pedidos con problemas</span>}
          </>
        )}
        <span className="text-muted-foreground">DLQ: {s.dlq === null ? "sin dato" : s.dlq}</span>
        {(s.retrying ?? 0) > 0 && <span className="text-muted-foreground">Reintentando: {s.retrying}</span>}
      </div>

      {report.shops.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">Tiendas con problemas</p>
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="sr-only">Tiendas con problemas</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Tienda</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Última sync OK</TableHead>
                  <TableHead>Último error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tiendas.visibles.map((shop) => (
                  <TableRow key={shop.shopUrl}>
                    <TableCell>{shortShop(shop.shopUrl)}</TableCell>
                    <TableCell className="font-mono text-xs">{shop.companyId.slice(0, 8)}</TableCell>
                    <TableCell>
                      {`${STATUS_LABEL[shop.healthStatus] ?? shop.healthStatus}${
                        shop.needsReauthorization ? " · falta un permiso" : ""
                      }`}
                    </TableCell>
                    <TableCell>{fmt(shop.lastSuccessAt)}</TableCell>
                    <TableCell>{shop.lastError ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {tiendas.totalPaginas > 1 && (
            <Pagination
              currentPage={tiendas.pagina}
              totalPages={tiendas.totalPaginas}
              totalItems={report.shops.length}
              itemsPerPage={TIENDAS_POR_PAGINA}
              onPageChange={tiendas.irA}
              itemName="tiendas"
            />
          )}
        </div>
      )}

      {report.issues.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">{`Pedidos con problemas (${s.openIssues} abiertos${recorte})`}</p>
          <div className="overflow-x-auto">
            <Table>
              <TableCaption className="sr-only">Pedidos con problemas</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Tienda</TableHead>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Venta</TableHead>
                  <TableHead>Problema</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Desde</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pedidos.visibles.map((issue, i) => (
                  <TableRow key={issue.id ?? `${issue.shopUrl}-${issue.orderName}-${issue.type}-${(pedidos.pagina - 1) * PEDIDOS_POR_PAGINA + i}`}>
                    <TableCell>{shortShop(issue.shopUrl)}</TableCell>
                    <TableCell>{issue.orderName ?? "—"}</TableCell>
                    <TableCell>{issue.orderNumber ?? "—"}</TableCell>
                    <TableCell>{ISSUE_LABEL[issue.type] ?? issue.type}</TableCell>
                    <TableCell className="text-xs">{issue.detail}</TableCell>
                    <TableCell>{fmt(issue.detectedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {pedidos.totalPaginas > 1 && (
            <Pagination
              currentPage={pedidos.pagina}
              totalPages={pedidos.totalPaginas}
              totalItems={report.issues.length}
              itemsPerPage={PEDIDOS_POR_PAGINA}
              onPageChange={pedidos.irA}
              itemName="pedidos"
            />
          )}
        </div>
      )}

      <p className={`text-[10px] ${auditStale || failedShops > 0 ? "text-red-600" : "text-muted-foreground"}`}>
        Último chequeo de pedidos: {report.lastAuditAt ? fmt(report.lastAuditAt) : "sin corridas todavía"}
        {auditStale && " · atrasado"}
        {failedShops > 0 && ` · ${failedShops} ${failedShops === 1 ? "tienda falló" : "tiendas fallaron"}`}
      </p>
    </div>
  );
}

/** FEAT-22 M3 — salud de la integración Shopify en superadmin → Sistema. */
export function ShopifyHealthCard({ token }: { token?: string }) {
  const { data, isLoading, isError, refetch, isFetching } = useShopifyHealth(token);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Shopify</CardTitle>
        <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Refrescar">
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {isError && <p className="text-sm text-red-600">No se pudo consultar el estado de Shopify.</p>}
        {data && <ShopifyHealthContent report={data} />}
      </CardContent>
    </Card>
  );
}
