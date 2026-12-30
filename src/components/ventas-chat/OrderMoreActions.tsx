"use client";

import { useState } from "react";
import { MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CambioDialog } from "@/components/guides-v23/CambioDialog";
import { NuevaSolicitudDialog } from "@/components/guides-v23/NuevaSolicitudDialog";
import { ESTADOS, TIPOS, abierta } from "@/components/guides-v23/solicitudes";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";
import { useCambiosPedido } from "@/hooks/useCambios";
import { useSolicitudes } from "@/hooks/useGuiasT4";
import { useComplaintActions, useComplaints } from "@/hooks/useCrmSaleProduct";
import { crmError } from "@/services/crmService";
import type { OpenOrder } from "@/types/crmContext";
import {
  COMPLAINT_REASONS,
  COMPLAINT_RESOLUTIONS,
  type Complaint,
  type ComplaintReason,
  type ComplaintResolution,
} from "@/types/crmSaleProduct";
import { NATIVE_SELECT_CLASS } from "./format";

type Open = "destino" | "cambio" | "devolucion" | "reclamo" | "saldo" | null;

export const LIBRO_RECLAMACIONES =
  "Si el cliente pide el Libro de reclamaciones (reclamo formal), regístralo también ahí.";

const CHIP = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium";

/**
 * CRM v19 (cap. 44): postventa desde el chat. Usa los mismos formularios de Core
 * (Cambiar datos del pedido, Faltante o cambio, Pagos por validar); el reclamo es nuevo (crm_complaints).
 */
export default function OrderMoreActions({
  conversationId,
  order,
}: {
  conversationId: string;
  order: OpenOrder;
}) {
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="h-7 gap-1" data-testid="order-more-actions">
            Más acciones <MoreVertical className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onSelect={() => setOpen("destino")}>Cambiar destino, contacto o clave</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("cambio")}>Cambio o faltante</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen("devolucion")}>Devolución o cancelación parcial</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setOpen("reclamo")}>Registrar reclamo</DropdownMenuItem>
          {order.balance > 0 && (
            <DropdownMenuItem onSelect={() => setOpen("saldo")}>Subir comprobante del saldo</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {open === "destino" && <NuevaSolicitudDialog orderId={order.id} tipo="destino" onClose={close} />}
      {(open === "cambio" || open === "devolucion") && <CambioDialog orderId={order.id} onClose={close} />}
      {open === "reclamo" && <ComplaintDialog conversationId={conversationId} orderId={order.id} onClose={close} />}
      {open === "saldo" && (
        <PaymentVerificationModal open orderId={order.id} orderNumber={order.orderNumber} onClose={close} canApprove={false} />
      )}
    </>
  );
}

/** Chips con el avance debajo del aviso: solicitudes de Operaciones, cambios y reclamos. */
export function OrderProgressChips({ conversationId, orderId }: { conversationId: string; orderId: string | null }) {
  const complaints = useComplaints(conversationId);
  const solicitudes = useSolicitudes(orderId ?? undefined, !!orderId);
  const cambios = useCambiosPedido(orderId, !!orderId);
  const [resolving, setResolving] = useState<Complaint | null>(null);
  const openComplaints = (complaints.data ?? []).filter((c) => c.status === "open");
  const openSol = (solicitudes.data?.items ?? []).filter((s) => s.orderId === orderId && abierta(s));
  const openCambios = (cambios.data?.cambios ?? []).filter((c) => c.estado !== "cerrado" && c.estado !== "anulado");
  if (!openComplaints.length && !openSol.length && !openCambios.length) return null;
  return (
    <div data-testid="order-progress-chips" className="mx-3 mt-1 flex flex-wrap items-center gap-1.5">
      {openSol.map((s) => (
        <span key={s.id} className={`${CHIP} border-[#4C2FB5]/30 bg-[#4C2FB5]/5 text-[#4C2FB5] dark:text-primary`}>
          {TIPOS[s.tipo]?.titulo ?? s.tipo} · {ESTADOS[s.estado]?.titulo ?? s.estado}
        </span>
      ))}
      {openCambios.map((c) => (
        <span key={c.id} className={`${CHIP} border-[#4C2FB5]/30 bg-[#4C2FB5]/5 text-[#4C2FB5] dark:text-primary`}>
          {c.motivo ?? c.codigo} · {c.estadoTexto}
        </span>
      ))}
      {openComplaints.map((c) => (
        <span key={c.id} data-testid="complaint-chip" className={`${CHIP} border-red-300 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200`}>
          {c.chip}
          <button type="button" className="ml-1 font-semibold underline" onClick={() => setResolving(c)}>
            Resolver
          </button>
        </span>
      ))}
      {resolving && <ResolveDialog conversationId={conversationId} complaint={resolving} onClose={() => setResolving(null)} />}
    </div>
  );
}

function ComplaintDialog({ conversationId, orderId, onClose }: { conversationId: string; orderId: string; onClose: () => void }) {
  const actions = useComplaintActions(conversationId);
  const [reason, setReason] = useState<ComplaintReason>("danado");
  const [detail, setDetail] = useState("");
  const save = () =>
    actions.create.mutate(
      { orderId, reason, detail: detail.trim() },
      {
        onSuccess: () => {
          toast.success("Reclamo registrado. El chat pasa a Atención al cliente hasta «Resuelto».");
          onClose();
        },
        onError: (e) => toast.error(crmError(e).message),
      },
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar reclamo</DialogTitle>
          <DialogDescription>El chat pasa a la cola Atención al cliente hasta «Resuelto».</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="complaint-reason">Motivo</Label>
            <select
              id="complaint-reason"
              className={NATIVE_SELECT_CLASS}
              value={reason}
              onChange={(e) => setReason(e.target.value as ComplaintReason)}
            >
              {(Object.keys(COMPLAINT_REASONS) as ComplaintReason[]).map((k) => (
                <option key={k} value={k}>
                  {COMPLAINT_REASONS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="complaint-detail">Qué dice el cliente</Label>
            <Textarea id="complaint-detail" rows={3} maxLength={2000} value={detail} onChange={(e) => setDetail(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">Las fotos quedan en el chat. {LIBRO_RECLAMACIONES}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!detail.trim() || actions.create.isPending} onClick={save}>
            Registrar reclamo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResolveDialog({ conversationId, complaint, onClose }: { conversationId: string; complaint: Complaint; onClose: () => void }) {
  const actions = useComplaintActions(conversationId);
  const [resolution, setResolution] = useState<ComplaintResolution>("cambio");
  const [note, setNote] = useState("");
  const save = () =>
    actions.resolve.mutate(
      { id: complaint.id, resolution, note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success("Reclamo resuelto. Queda en el historial del chat.");
          onClose();
        },
        onError: (e) => toast.error(crmError(e).message),
      },
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Resolver reclamo</DialogTitle>
          <DialogDescription>{complaint.chip}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="complaint-resolution">Cómo se resolvió</Label>
            <select
              id="complaint-resolution"
              className={NATIVE_SELECT_CLASS}
              value={resolution}
              onChange={(e) => setResolution(e.target.value as ComplaintResolution)}
            >
              {(Object.keys(COMPLAINT_RESOLUTIONS) as ComplaintResolution[]).map((k) => (
                <option key={k} value={k}>
                  {COMPLAINT_RESOLUTIONS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="complaint-note">Nota (opcional)</Label>
            <Textarea id="complaint-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={actions.resolve.isPending} onClick={save}>
            Marcar resuelto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
