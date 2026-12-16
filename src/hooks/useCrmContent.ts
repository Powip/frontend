"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createMaterial,
  createObjection,
  createSheet,
  crmContentError,
  deleteMaterial,
  deleteObjection,
  deleteSheet,
  getObjectionStats,
  getScript,
  getScriptReads,
  listMaterials,
  listObjections,
  listSheets,
  markScriptRead,
  proposeObjection,
  registerObjectionUse,
  saveScript,
  saveScriptOverride,
  saveScriptPlaybook,
  sendMaterialToChat,
  updateMaterial,
  updateObjection,
  updateSheet,
  uploadMaterialFile,
} from "@/services/crmContentService";
import type {
  MaterialInput,
  MaterialUpdate,
  ObjectionInput,
  ObjectionUpdate,
  Script,
  ScriptInput,
  ScriptOverrideInput,
  ScriptPlaybookInput,
  SheetInput,
  SheetUpdate,
  UploadMaterialInput,
} from "@/types/crmContent";
import type { Message, MessagePage } from "@/types/crm";
import { crmKeys } from "@/lib/crmSse";

export const contentKeys = {
  all: ["crm", "content"] as const,
  script: ["crm", "content", "script"] as const,
  /** Guion de una tienda (`""` = el de la empresa). */
  scriptFor: (storeId?: string | null) => ["crm", "content", "script", storeId ?? ""] as const,
  scriptReads: ["crm", "content", "script-reads"] as const,
  objections: ["crm", "content", "objections"] as const,
  objectionStats: (days: number) => ["crm", "content", "objection-stats", days] as const,
  sheets: (search: string) => ["crm", "content", "sheets", search] as const,
  materials: (sheetId: string) => ["crm", "content", "materials", sheetId] as const,
};

const onError = (err: unknown) => toast.error(crmContentError(err).message);

// --- Guion ---

/** Lectura abierta a cualquier usuario. */
export function useScript(enabled = true, storeId?: string | null) {
  return useQuery({
    queryKey: contentKeys.scriptFor(storeId),
    queryFn: () => getScript(storeId),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** Guarda el guion devuelto y refresca el de las demás tiendas (heredan o cambió la versión). */
function keepScript(qc: ReturnType<typeof useQueryClient>, script: Script) {
  qc.setQueryData<Script>(contentKeys.scriptFor(script.storeId), script);
  qc.invalidateQueries({
    queryKey: contentKeys.script,
    predicate: (q) => q.queryKey[3] !== (script.storeId ?? ""),
  });
}

export function useSaveScriptOverride() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ScriptOverrideInput) => saveScriptOverride(input),
    onSuccess: (script) => {
      keepScript(qc, script);
      qc.invalidateQueries({ queryKey: contentKeys.scriptReads });
    },
    onError,
  });
}

export function useSaveScript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ScriptInput) => saveScript(input),
    onSuccess: (script) => {
      keepScript(qc, script);
      qc.invalidateQueries({ queryKey: contentKeys.scriptReads });
    },
    onError,
  });
}

export function useSaveScriptPlaybook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ScriptPlaybookInput) => saveScriptPlaybook(input),
    onSuccess: (script) => {
      keepScript(qc, script);
      toast.success("Guion guardado");
    },
    onError,
  });
}

export function useMarkScriptRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markScriptRead(),
    onSuccess: (script) => keepScript(qc, script),
    onError,
  });
}

/** Solo administrador. */
export function useScriptReads(enabled = true) {
  return useQuery({ queryKey: contentKeys.scriptReads, queryFn: getScriptReads, enabled, retry: false });
}

// --- Objeciones ---

export function useObjections(enabled = true) {
  return useQuery({
    queryKey: contentKeys.objections,
    queryFn: listObjections,
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** Solo administrador. */
export function useObjectionStats(days = 30, enabled = true) {
  return useQuery({
    queryKey: contentKeys.objectionStats(days),
    queryFn: () => getObjectionStats(days),
    enabled,
    retry: false,
  });
}

export function useObjectionActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: contentKeys.objections });
    qc.invalidateQueries({ queryKey: [...contentKeys.all, "objection-stats"] });
  };
  return {
    create: useMutation({
      mutationFn: (input: ObjectionInput) => createObjection(input),
      onSuccess: refresh,
      onError,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: ObjectionUpdate }) => updateObjection(id, input),
      onSuccess: refresh,
      onError,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteObjection(id),
      onSuccess: () => {
        refresh();
        toast.success("Objeción eliminada");
      },
      onError,
    }),
  };
}

/** «Enseñarle la respuesta a Pau»: queda pendiente de aprobación, salvo que proponga un administrador. */
export function useProposeObjection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ObjectionInput) => proposeObjection(input),
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: contentKeys.objections });
      toast.success(
        o.active
          ? "Respuesta guardada: Pau ya la usa"
          : "Propuesta enviada: queda pendiente hasta que un administrador la apruebe",
      );
    },
    onError,
  });
}

/** Registra el uso de una respuesta en un chat. Un fallo no debe estorbar a la vendedora. */
export function useRegisterObjectionUse(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (objectionId: string) => registerObjectionUse(conversationId, objectionId),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...contentKeys.all, "objection-stats"] }),
  });
}

// --- Fichas y material ---

export function useSheets(search = "", enabled = true) {
  const q = search.trim();
  return useQuery({
    queryKey: contentKeys.sheets(q),
    queryFn: () => listSheets(q),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });
}

export function useGeneralMaterials(enabled = true) {
  return useQuery({
    queryKey: contentKeys.materials("general"),
    queryFn: () => listMaterials("general"),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function useSheetActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: [...contentKeys.all, "sheets"] });
  return {
    create: useMutation({
      mutationFn: (input: SheetInput) => createSheet(input),
      onSuccess: refresh,
      onError,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: SheetUpdate }) => updateSheet(id, input),
      onSuccess: refresh,
      onError,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteSheet(id),
      onSuccess: () => {
        refresh();
        toast.success("Producto eliminado");
      },
      onError,
    }),
  };
}

export function useMaterialActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: [...contentKeys.all, "materials"] });
    qc.invalidateQueries({ queryKey: [...contentKeys.all, "sheets"] });
  };
  return {
    create: useMutation({
      mutationFn: (input: MaterialInput) => createMaterial(input),
      onSuccess: refresh,
      onError,
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: MaterialUpdate }) => updateMaterial(id, input),
      onSuccess: refresh,
      onError,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteMaterial(id),
      onSuccess: refresh,
      onError,
    }),
    upload: useMutation({
      mutationFn: (input: UploadMaterialInput) => uploadMaterialFile(input),
      onSuccess: refresh,
      onError,
    }),
  };
}

/** Envía desde el chat un material o una foto del catálogo; refresca los mensajes de la conversación. */
export function useSendMaterialToChat(conversationId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { materialId?: string; sheetId?: string; catalogPhotoUrl?: string; caption?: string }) => {
      if (!conversationId) throw new Error("Abre un chat para enviar el material");
      return sendMaterialToChat(conversationId, input);
    },
    onSuccess: (real: Message) => {
      if (!conversationId) return;
      qc.setQueryData<MessagePage>(crmKeys.messages(conversationId), (old) =>
        old && !old.items.some((m) => m.id === real.id) ? { ...old, items: [...old.items, real] } : old,
      );
      qc.invalidateQueries({ queryKey: crmKeys.conversations });
      qc.invalidateQueries({ queryKey: crmKeys.conversation(conversationId) });
      toast.success("Material enviado al cliente");
    },
    onError,
  });
}
