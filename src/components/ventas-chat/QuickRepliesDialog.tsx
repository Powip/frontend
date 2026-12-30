"use client";
import { useEffect, useState } from "react";
import { Loader2, Paperclip, Pencil } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import VariablesHint from "./VariablesHint";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useAttachableMaterials, useQuickReplies, useQuickReplyActions } from "@/hooks/useCrmQuickReplies";
import ConfirmDialog from "./ConfirmDialog";
import { NATIVE_SELECT_CLASS } from "./format";
import { READ_ONLY_NOTICE, useSaleAccess } from "./salePermissions";
import {
  QUICK_REPLIES_HINT,
  QUICK_REPLY_BODY_MAX,
  draftOf,
  emptyDraft,
  inputFromDraft,
  kindLabel,
  type QuickReplyDraft,
} from "./quickReplies";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Tienda del chat abierto: la lista y el formulario parten de ella. */
  storeId: string | null;
}

/** Gestor de «Respuestas rápidas» (mockup v16, 17.4): tabla arriba, formulario abajo. */
export default function QuickRepliesDialog({ open, onClose, storeId }: Props) {
  const { isAdmin, stores } = useCrmMe();
  const replies = useQuickReplies(storeId, open);
  const { create, update, remove } = useQuickReplyActions();
  const [draft, setDraft] = useState<QuickReplyDraft>(() => emptyDraft(storeId, isAdmin));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const materials = useAttachableMaterials(draft.storeId, open);

  useEffect(() => {
    if (open) setDraft(emptyDraft(storeId, isAdmin));
  }, [open, storeId, isAdmin]);

  const items = replies.data ?? [];
  const current = draft.id ? items.find((r) => r.id === draft.id) ?? null : null;
  // Revisión F4: sin «Crear respuestas rápidas propias» el formulario no deja llenar (antes daba 403).
  const access = useSaleAccess(open);
  const noOwn = access.can("crm.qr.own") === false;
  const readOnly = noOwn || (!!current && !current.editable);
  const saving = create.isPending || update.isPending;
  const set = (patch: Partial<QuickReplyDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const storeName = (id: string | null) => (id ? stores.find((s) => s.id === id)?.name ?? "Otra tienda" : "Todas las tiendas");
  // Un adjunto guardado que ya no figura en la lista (otra tienda, despublicado) sigue visible como opción.
  const attachOptions = materials.data ?? [];
  const keepCurrent =
    current?.material && !attachOptions.some((m) => m.id === current.material?.id) ? current.material : null;

  const save = () => {
    const result = inputFromDraft(draft, isAdmin);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    const onError = (err: unknown) => toast.error(crmError(err).message);
    if (draft.id) {
      const { scope: _scope, ...patch } = result.input;
      update.mutate(
        { id: draft.id, patch },
        { onSuccess: (saved) => { toast.success(`/${saved.shortcut} guardada`); setDraft(draftOf(saved)); }, onError },
      );
    } else {
      create.mutate(result.input, {
        onSuccess: (saved) => { toast.success(`/${saved.shortcut} creada`); setDraft(draftOf(saved)); },
        onError,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Respuestas rápidas</DialogTitle>
          <DialogDescription>{QUICK_REPLIES_HINT}</DialogDescription>
        </DialogHeader>

        <div className="max-h-56 overflow-auto rounded-md border" data-testid="quick-replies-table">
          {replies.isLoading ? (
            <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          ) : replies.isError ? (
            // Revisión 4: si la lista no carga, no decir «Aún no hay» (los atajos pueden existir).
            <p className="flex items-center justify-between gap-2 p-3 text-sm text-destructive" role="alert">
              No se pudieron cargar las respuestas rápidas.
              <Button variant="outline" size="sm" onClick={() => replies.refetch()}>
                Reintentar
              </Button>
            </p>
          ) : !items.length ? (
            <p className="p-3 text-sm text-muted-foreground">Aún no hay respuestas rápidas. Crea la primera abajo.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Atajo</th>
                  <th className="px-3 py-2 font-medium">Texto</th>
                  <th className="px-3 py-2 font-medium">Adjunto</th>
                  <th className="px-3 py-2 font-medium">De</th>
                  <th className="px-3 py-2 font-medium"><span className="sr-only">Editar</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} className={cn("border-t", r.id === draft.id && "bg-primary/5")}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-semibold text-primary">/{r.shortcut}</td>
                    <td className="max-w-[16rem] truncate px-3 py-2" title={r.body}>{r.body}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                      {r.material ? `${kindLabel(r.material.kind)} · ${r.material.title}` : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <Badge variant={r.scope === "store" ? "secondary" : "outline"}>
                        {r.scope === "store" ? "Negocio" : "Mía"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label={`${r.editable ? "Editar" : "Ver"} /${r.shortcut}`}
                        onClick={() => setDraft(draftOf(r))}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <fieldset className="grid gap-3 sm:grid-cols-2" disabled={readOnly || saving}>
          <div className="space-y-1.5">
            <Label htmlFor="qr-shortcut">Atajo</Label>
            <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring">
              <span className="pl-3 font-mono text-sm text-muted-foreground">/</span>
              <Input
                id="qr-shortcut"
                value={draft.shortcut}
                onChange={(e) => set({ shortcut: e.target.value })}
                maxLength={40}
                placeholder="precio"
                className="border-0 shadow-none focus-visible:ring-0"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qr-store">Tienda</Label>
            <select
              id="qr-store"
              className={NATIVE_SELECT_CLASS}
              value={draft.storeId ?? ""}
              onChange={(e) => set({ storeId: e.target.value || null, materialId: null })}
            >
              <option value="">Todas las tiendas</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              {draft.storeId && !stores.some((s) => s.id === draft.storeId) && (
                <option value={draft.storeId}>{storeName(draft.storeId)}</option>
              )}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="qr-body">Texto</Label>
            <Textarea
              id="qr-body"
              rows={3}
              value={draft.body}
              maxLength={QUICK_REPLY_BODY_MAX}
              onChange={(e) => set({ body: e.target.value })}
              placeholder="Hola, el polo cuesta {precio} y el envío a Lima es gratis."
            />
            <p className="text-right text-xs text-muted-foreground">{draft.body.length}/{QUICK_REPLY_BODY_MAX}</p>
            <VariablesHint text={draft.body} testId="qr-variables" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qr-material" className="flex items-center gap-1">
              <Paperclip className="h-3.5 w-3.5" aria-hidden /> Adjunto
            </Label>
            <select
              id="qr-material"
              className={NATIVE_SELECT_CLASS}
              value={draft.materialId ?? ""}
              onChange={(e) => set({ materialId: e.target.value || null })}
            >
              <option value="">Sin adjunto</option>
              {keepCurrent && (
                <option value={keepCurrent.id}>{`${kindLabel(keepCurrent.kind)} · ${keepCurrent.title}`}</option>
              )}
              {attachOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {`${kindLabel(m.kind)} · ${m.title}${m.sheetName ? ` (${m.sheetName})` : ""}`}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">Del material de venta aprobado (fichas y material general).</p>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Quién la ve</span>
            <div className="flex flex-col gap-1.5 text-sm" role="radiogroup" aria-label="Quién la ve">
              <label className={cn("flex items-center gap-2", (!isAdmin || !!draft.id) && "opacity-60")}>
                <input
                  type="radio"
                  name="qr-scope"
                  checked={draft.scope === "store"}
                  disabled={!isAdmin || !!draft.id}
                  onChange={() => set({ scope: "store" })}
                />
                Todo el equipo de la tienda
              </label>
              <label className={cn("flex items-center gap-2", !!draft.id && "opacity-60")}>
                <input
                  type="radio"
                  name="qr-scope"
                  checked={draft.scope === "mine"}
                  disabled={!!draft.id}
                  onChange={() => set({ scope: "mine" })}
                />
                Solo yo
              </label>
            </div>
            {!isAdmin && <p className="text-xs text-muted-foreground">Las del negocio las crea el administrador.</p>}
          </div>
        </fieldset>
        {noOwn ? (
          <p role="status" className="text-xs text-muted-foreground" data-testid="qr-readonly">
            {READ_ONLY_NOTICE}
          </p>
        ) : (
          readOnly && <p className="text-xs text-muted-foreground">Esta respuesta es del negocio: solo el administrador la cambia.</p>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <div>
            {current?.editable && (
              <Button variant="outline" className="text-destructive" onClick={() => setConfirmDelete(true)} disabled={remove.isPending}>
                Eliminar
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setDraft(emptyDraft(storeId, isAdmin))}>
              Nueva
            </Button>
            <Button onClick={save} disabled={readOnly || saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </div>
        </DialogFooter>
        <ConfirmDialog
          open={confirmDelete}
          title={`Eliminar /${current?.shortcut ?? ""}`}
          description="La respuesta deja de aparecer en el chat. El material adjunto no se borra."
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            if (!current) return;
            remove.mutate(current.id, {
              onSuccess: () => {
                toast.success("Respuesta eliminada");
                setDraft(emptyDraft(storeId, isAdmin));
              },
              onError: (err) => toast.error(crmError(err).message),
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
