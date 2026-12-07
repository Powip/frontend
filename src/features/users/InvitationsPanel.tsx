"use client";
import { Loader2, RotateCw, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { userError } from "./rolesService";
import {
  apiErrorCode,
  INVITATION_ERRORS,
  type Invitation,
  type InvitationStatus,
  resendInvitation,
  revokeInvitation,
} from "./usersMockupService";

const STATUS: Record<InvitationStatus, { label: string; tone: string }> = {
  PENDING: { label: "Pendiente", tone: "bg-amber-100 text-amber-800 hover:bg-amber-100" },
  ACCEPTED: { label: "Aceptada", tone: "bg-green-100 text-green-700 hover:bg-green-100" },
  REVOKED: { label: "Anulada", tone: "bg-gray-100 text-gray-600 hover:bg-gray-100" },
  EXPIRED: { label: "Vencida", tone: "bg-red-100 text-red-700 hover:bg-red-100" },
};

const when = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("es-PE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

/** Invitaciones del negocio: las pendientes o vencidas se pueden reenviar; las pendientes, anular. */
export default function InvitationsPanel({
  invitations,
  onChanged,
}: {
  invitations: Invitation[];
  onChanged: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const visible = invitations.filter(
    (entry) => entry.status !== "ACCEPTED" && entry.status !== "REVOKED",
  );
  if (!visible.length) return null;

  async function run(id: string, action: "resend" | "revoke") {
    setBusyId(id);
    try {
      if (action === "resend") {
        const updated = await resendInvitation(id);
        toast.success(`Invitación reenviada a ${updated.email}. Vence en 48 horas.`);
      } else {
        await revokeInvitation(id);
        toast.success("Invitación anulada. El enlace ya no funciona.");
      }
      onChanged();
    } catch (cause) {
      const code = apiErrorCode(cause);
      toast.error((code && INVITATION_ERRORS[code]) || userError(cause));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="Invitaciones enviadas"
      className="mb-4 rounded-xl border p-3"
      data-testid="invitations-panel"
    >
      <h3 className="mb-2 text-sm font-semibold">Invitaciones por email ({visible.length})</h3>
      <ul className="divide-y">
        {visible.map((entry) => (
          <li
            key={entry.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">
                {[entry.name, entry.surname].filter(Boolean).join(" ") || entry.email}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {entry.email} · {entry.roleName || "Sin rol"} · vence {when(entry.expiresAt)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge className={STATUS[entry.status]?.tone}>
                {STATUS[entry.status]?.label || entry.status}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                disabled={busyId === entry.id}
                onClick={() => void run(entry.id, "resend")}
              >
                {busyId === entry.id ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCw aria-hidden="true" className="h-4 w-4" />
                )}
                Reenviar
              </Button>
              {entry.status === "PENDING" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyId === entry.id}
                  aria-label={`Anular invitación de ${entry.email}`}
                  onClick={() => void run(entry.id, "revoke")}
                >
                  <XCircle aria-hidden="true" className="h-4 w-4" />
                  Anular
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
