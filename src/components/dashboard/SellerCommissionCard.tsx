"use client";

import { Loader2 } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { getSellerCommissions, setSellerCommission } from "@/api/Ventas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";

interface SellerRow {
  sellerId: string;
  sellerName: string;
  totalSales: number;
}

interface Props {
  sellers: SellerRow[];
  fromDate: string;
  toDate: string;
  loading?: boolean;
}

/** Comisión = ventas válidas × porcentaje, a 2 decimales. Sin porcentaje → null. */
export function commissionOf(totalSales: number, percent: number | null | undefined) {
  if (percent === null || percent === undefined) return null;
  return Math.round((Number(totalSales) || 0) * percent) / 100;
}

const money = (n: number) =>
  `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const SellerCommissionCard: React.FC<Props> = ({ sellers, fromDate, toDate, loading }) => {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const [percents, setPercents] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Cerrada por defecto: el tablero se ve igual que antes y no pide nada hasta que la abren.
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (!companyId) return;
    try {
      const rows = await getSellerCommissions(companyId);
      setPercents(Object.fromEntries(rows.map((r) => [r.sellerKey, r.percent])));
      setDrafts({});
    } catch {
      setError("No se pudieron cargar los porcentajes de comisión.");
    }
  }, [companyId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const save = async (s: SellerRow) => {
    if (!companyId) return;
    const raw = (drafts[s.sellerId] ?? "").trim().replace(",", ".");
    const value = raw === "" ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100)) {
      setError("El porcentaje debe estar entre 0 y 100.");
      return;
    }
    setSaving(s.sellerId);
    setError(null);
    try {
      await setSellerCommission(companyId, {
        sellerId: s.sellerId,
        sellerName: s.sellerName,
        percent: value === null ? null : Math.round(value * 100) / 100,
      });
      await load();
    } catch {
      setError("No se pudo guardar la comisión. Intenta de nuevo.");
    } finally {
      setSaving(null);
    }
  };

  const totalCommission = sellers.reduce(
    (sum, s) => sum + (commissionOf(s.totalSales, percents[s.sellerId]) ?? 0),
    0,
  );
  const anyPercent = sellers.some((s) => percents[s.sellerId] !== undefined);

  return (
    <Card className="bg-card border border-border shadow-sm" data-testid="seller-commission-card">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-black uppercase tracking-widest">
          Comisión por vendedora
        </CardTitle>
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Ocultar" : "Ver y configurar"}
        </Button>
      </CardHeader>
      {open && (
        <CardContent>
          <p className="mb-3 text-xs text-muted-foreground">
            Del {fromDate} al {toDate}. Comisión = ventas válidas × porcentaje. Ventas válidas:
            todas las del periodo menos las anuladas (las mismas del gráfico de arriba). El
            porcentaje es opcional: sin porcentaje no se calcula comisión.
          </p>
          {error && (
            <p role="alert" className="mb-3 text-xs text-destructive">
              {error}
            </p>
          )}
          {loading ? (
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          ) : sellers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay vendedoras con ventas en el periodo.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendedora</TableHead>
                  <TableHead className="text-right">Ventas válidas</TableHead>
                  <TableHead className="w-[220px]">Porcentaje (%)</TableHead>
                  <TableHead className="text-right">Comisión</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sellers.map((s) => {
                  const saved = percents[s.sellerId];
                  const draft = drafts[s.sellerId];
                  const shown = draft ?? (saved === undefined ? "" : String(saved));
                  const dirty =
                    draft !== undefined && draft !== (saved === undefined ? "" : String(saved));
                  const commission = commissionOf(s.totalSales, saved);
                  return (
                    <TableRow key={s.sellerId} data-testid={`commission-row-${s.sellerId}`}>
                      <TableCell className="font-medium">{s.sellerName}</TableCell>
                      <TableCell className="text-right">{money(s.totalSales)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Input
                            inputMode="decimal"
                            aria-label={`Porcentaje de comisión de ${s.sellerName}`}
                            placeholder="Sin comisión"
                            className="h-8 w-28"
                            value={shown}
                            onChange={(e) =>
                              setDrafts((d) => ({ ...d, [s.sellerId]: e.target.value }))
                            }
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!dirty || saving === s.sellerId}
                            onClick={() => save(s)}
                          >
                            {saving === s.sellerId ? "Guardando…" : "Guardar"}
                          </Button>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {commission === null ? "—" : money(commission)}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {anyPercent && (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="text-right text-xs font-bold uppercase text-muted-foreground"
                    >
                      Total comisiones
                    </TableCell>
                    <TableCell className="text-right font-black">
                      {money(totalCommission)}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      )}
    </Card>
  );
};
