"use client";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  FileText,
  ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Send,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useQuickPanel } from "@/hooks/useCrmSaleProduct";
import type { QuickItem, QuickTab } from "@/types/crmSaleProduct";
import { NATIVE_SELECT_CLASS } from "./format";

/** Cómo se abre el panel: «+ Respuestas» (Todo, Uso) o ⚠ (Texto, Detectada / Precio). */
export interface QuickPanelOpen {
  tab: QuickTab;
  from: "respuestas" | "objeciones";
}

export const QUICK_TABS: Array<[QuickTab, string, typeof Layers]> = [
  ["todo", "Todo", Layers],
  ["texto", "Texto", MessageSquare],
  ["imagenes", "Imágenes", ImageIcon],
  ["videos", "Videos", Play],
  ["audios", "Audios", Mic],
];

export const QUICK_TEXT_TOAST = "Listo en el mensaje · revisa y envía";

interface Props {
  conversationId: string;
  storeId: string | null;
  opened: QuickPanelOpen;
  big: boolean;
  windowOpen: boolean;
  onToggleBig: () => void;
  onClose: () => void;
  /** Texto (objeción, manual o atajo): va a la caja, no se envía solo. */
  onText: (item: QuickItem) => void;
  /** Imagen, video o audio del material: sale directo. */
  onSendMedia: (item: QuickItem) => void;
  onManage: () => void;
  sendingMedia?: boolean;
}

/** «Respuestas rápidas» al lado del chat (CRM v19, cap. 38). Ocupa la columna derecha. */
export default function QuickPanelSide({
  conversationId,
  storeId,
  opened,
  big,
  windowOpen,
  onToggleBig,
  onClose,
  onText,
  onSendMedia,
  onManage,
  sendingMedia,
}: Props) {
  const [productId, setProductId] = useState<string | null>(null);
  const [tab, setTab] = useState<QuickTab>(opened.tab);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [folders, setFolders] = useState<Record<string, boolean>>({});

  // Cambio de chat o nueva apertura: vuelve al producto del chat y a la carpeta indicada.
  useEffect(() => {
    setProductId(null);
    setTab(opened.tab);
    setQ("");
    setTerm("");
    setFolders({});
  }, [conversationId, opened]);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const panel = useQuickPanel(conversationId, { productId, type: tab, q: term });
  const data = panel.data;
  const chatProductId = data?.chatProductId ?? null;
  const chatProduct = data?.products.find((p) => p.productId === chatProductId) ?? null;
  const current = data?.product ?? null;

  const defaultOpen = (key: string): boolean => {
    if (term) return true; // al buscar se abren las carpetas con coincidencias
    if (opened.from === "respuestas") return key === "uso";
    return data?.detectedObjectionId ? key === "detectada" : key === "precio";
  };
  const isOpen = (key: string) => folders[key] ?? defaultOpen(key);

  const copy = async (item: QuickItem) => {
    try {
      await navigator.clipboard.writeText(item.body ?? item.title);
      toast.success("Copiado");
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  return (
    <section
      aria-label="Respuestas rápidas"
      data-testid="quick-panel"
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto overflow-x-hidden rounded-xl border-[1.5px] border-primary/50 bg-background p-4"
    >
      <header className="flex items-start gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
          <Zap className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Respuestas rápidas</h3>
          <p className="text-xs text-muted-foreground">Envía mensajes, imágenes, videos y audios con un solo clic.</p>
        </div>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onToggleBig} aria-label={big ? "Achicar" : "Agrandar"} title={big ? "Achicar" : "Agrandar"}>
          <Maximize2 />
        </Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose} aria-label="Cerrar">
          <X />
        </Button>
      </header>

      <div className="space-y-1">
        <span className="text-xs font-semibold">Producto</span>
        <div className="flex items-center gap-2">
          <Thumb url={current?.imageUrl ?? null} name={current?.name ?? null} />
          <select
            aria-label="Producto"
            className={cn(NATIVE_SELECT_CLASS, "min-w-0 flex-1")}
            value={current?.productId ?? ""}
            onChange={(e) => setProductId(e.target.value || null)}
          >
            {!current && <option value="">Sin producto</option>}
            {(data?.products ?? []).map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.name ?? "Producto"}
              </option>
            ))}
          </select>
        </div>
      </div>
      {chatProduct && current && current.productId !== chatProduct.productId && (
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" role="status">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden />
          Este chat es de <b>{chatProduct.name}</b>.
          <button type="button" className="font-semibold underline" onClick={() => setProductId(chatProduct.productId)}>
            Volver a {chatProduct.name}
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Tipos">
        {QUICK_TABS.map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
              tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {label} ({data?.counts[k] ?? 0})
          </button>
        ))}
      </div>

      <label className="relative block">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar respuesta..." className="pl-8" aria-label="Buscar respuesta" />
      </label>

      <div className="flex-1 space-y-2">
        {panel.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando…
          </p>
        ) : panel.isError ? (
          <p className="text-sm text-destructive">No se pudo leer las respuestas ahora.</p>
        ) : (data?.folders ?? []).filter((f) => f.items.length).length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin resultados.</p>
        ) : (
          (data?.folders ?? [])
            .filter((f) => f.items.length)
            .map((f) => {
              const open = isOpen(f.key);
              return (
                <div key={f.key} className="rounded-lg border" data-testid={`quick-folder-${f.key}`}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setFolders((s) => ({ ...s, [f.key]: !open }))}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                  >
                    <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <b className="flex-1">
                      {f.label} ({f.items.length})
                    </b>
                    <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
                  </button>
                  {open && (
                    <ul className="divide-y border-t">
                      {f.items.map((item) => (
                        <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                          <ItemThumb item={item} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{item.title}</p>
                            <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                            {item.closes && <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">{item.closes}</p>}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!windowOpen || (item.type !== "texto" && sendingMedia)}
                            onClick={() => (item.type === "texto" ? onText(item) : onSendMedia(item))}
                          >
                            <Send /> Enviar
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Más">
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => void copy(item)}>Copiar texto</DropdownMenuItem>
                              {item.origin === "shortcut" ? (
                                <DropdownMenuItem onSelect={onManage}>Editar atajo</DropdownMenuItem>
                              ) : item.origin === "pack" ? (
                                <DropdownMenuItem asChild>
                                  <a href="/packs-promos">Editar en Packs y promos</a>
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem asChild>
                                  <a
                                    href={`/comercial/ventas-chat/productos?${new URLSearchParams({
                                      ...(storeId ? { tienda: storeId } : {}),
                                      ...(current ? { editar: current.productId } : {}),
                                      tab: item.origin === "material" ? "material" : "obj",
                                    }).toString()}`}
                                  >
                                    Editar en el producto
                                  </a>
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t pt-2">
        <Button size="sm" variant="ghost" onClick={onManage}>
          <Plus /> Gestionar atajos
        </Button>
        <span className="flex-1 text-right text-xs text-muted-foreground">Del producto salen de Productos en venta › Editar</span>
      </footer>
    </section>
  );
}

function Thumb({ url, name }: { url: string | null; name: string | null }) {
  if (url) return <img src={url} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />;
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground" aria-hidden>
      {(name ?? "P").slice(0, 2).toUpperCase()}
    </span>
  );
}

function ItemThumb({ item }: { item: QuickItem }) {
  // Imagen del material, o el pack con la foto de su producto (cap. 38.3).
  if ((item.type === "imagenes" || item.origin === "pack") && item.thumbUrl) {
    return <img src={item.thumbUrl} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />;
  }
  const Icon = item.type === "videos" ? Play : item.type === "audios" ? Mic : item.type === "imagenes" ? ImageIcon : MessageSquare;
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground" aria-hidden>
      <Icon className="h-4 w-4" />
    </span>
  );
}
