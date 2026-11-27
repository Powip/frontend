import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  Upload,
  Calendar,
  CreditCard,
  Truck,
  RefreshCcw,
  AlertTriangle,
  Check,
  Key,
  MessageCircle,
} from "lucide-react";

interface GestionCobroModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: any;
}

const mockPedidos = [
  {
    id: "ORD-006005",
    cliente: "Helen Ponce",
    distrito: "Huánuco",
    adelanto: 50.3,
    monto: 75.0,
    estado: "Rechazado",
    entregado: false,
    checked: false,
  },
  {
    id: "ORD-007010",
    cliente: "Mario Perez",
    distrito: "Huánuco",
    subtext: "desde ORD-006005",
    adelanto: 0,
    monto: 125.3,
    estado: "Reasignado",
    entregado: false,
    checked: false,
  },
  {
    id: "ORD-006004",
    cliente: "Marlene Matute",
    distrito: "Iquitos",
    adelanto: 0,
    monto: 0,
    estado: "Cobrado",
    entregado: true,
    checked: true,
  },
  {
    id: "ORD-006003",
    cliente: "Jara Pariachi",
    distrito: "Caraz",
    adelanto: 125.3,
    monto: 0,
    estado: "Cobrado",
    entregado: true,
    checked: true,
  },
  {
    id: "ORD-005728",
    cliente: "Melissa Huamanchuco",
    distrito: "Chiclayo",
    dias: "20/30d",
    diasPorcentaje: 66,
    adelanto: 0,
    monto: 125.3,
    estado: "En agencia",
    entregado: false,
    checked: false,
  },
  {
    id: "ORD-005624",
    cliente: "Mery Maza",
    distrito: "Castilla",
    dias: "15/30d",
    diasPorcentaje: 50,
    adelanto: 0,
    monto: 89.0,
    estado: "En agencia",
    entregado: false,
    checked: false,
  },
  {
    id: "ORD-005430",
    cliente: "Carla Torres",
    distrito: "Arequipa",
    adelanto: 89.0,
    monto: 0,
    estado: "Cobrado",
    entregado: true,
    checked: true,
  },
  {
    id: "ORD-005380",
    cliente: "Pedro García",
    distrito: "Piura",
    adelanto: 44.0,
    monto: 0,
    estado: "Cobrado",
    entregado: true,
    checked: true,
  },
  {
    id: "ORD-005200",
    cliente: "Ana Castillo",
    distrito: "Cusco",
    warningText: "Shalom cobra retorno (tarifa variable por ciudad)",
    adelanto: 0,
    monto: 89.0,
    estado: "Retorno",
    entregado: false,
    checked: false,
  },
];

export function GestionCobroModal({
  isOpen,
  onClose,
  data,
}: GestionCobroModalProps) {
  const [selectedTipo, setSelectedTipo] = useState<string>(
    data?.tipo ?? "Courier cobra",
  );
  const [pedidosFiltro, setPedidosFiltro] = useState("Todos");
  const [cobrarOpcion, setCobrarOpcion] = useState<
    "todo" | "solo_envio" | "nada"
  >("todo");

  if (!data) return null;

  const isTipoA = selectedTipo === "Courier cobra";
  const isTipoB = selectedTipo === "Negocio cobra";
  const isTipoC = selectedTipo === "Prepagado";

  const pedidosEnAgencia = mockPedidos.filter((p) => p.estado === "En agencia");

  const pedidosFiltrados =
    pedidosFiltro === "Todos"
      ? mockPedidos
      : mockPedidos.filter((p) => p.estado === pedidosFiltro);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-7xl p-0 overflow-y-hidden rounded-xl h-[95vh] flex flex-col shadow-2xl bg-background">
        <DialogHeader className="p-4 px-6 border-b bg-background sticky top-0 z-10 flex flex-row items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="bg-amber-100 dark:bg-amber-900/40 p-2.5 rounded-full flex items-center justify-center">
              <span className="text-xl leading-none">💰</span>
            </div>
            <div>
              <DialogTitle className="text-xl font-bold flex items-center gap-2">
                Gestión de Cobro — {data.id}
              </DialogTitle>
              <p className="text-[13px] text-muted-foreground dark:text-slate-400 mt-0.5">
                {data.courier} · Lima Sur · {data.pedidos} pedidos · {data.date}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium"
            >
              <FileText className="h-3.5 w-3.5 mr-1.5" /> PDF
            </Button>
          </div>
        </DialogHeader>

        <div className="overflow-y-auto p-6 space-y-8 bg-muted/30 flex-1 custom-scrollbar">
          {isTipoB && (
            <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900/60 rounded-xl p-5 flex justify-between items-center shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-teal-800 dark:text-teal-400 font-semibold mb-1 text-[13px]">
                  <span className="text-base leading-none">💸</span> El negocio
                  le debe pagar el flete al courier
                </div>
                <div className="text-2xl font-bold text-teal-700 dark:text-teal-300">
                  S/ 16.00
                </div>
                <div className="text-xs text-teal-600/80 dark:text-teal-400/80 mt-1">
                  2 entregas exitosas × S/8.00 · {data.courier} · Lima Sur
                </div>
              </div>
              <Button className="bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white shadow-sm font-semibold">
                Registrar pago de flete
              </Button>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-xs font-bold text-muted-foreground dark:text-slate-400 uppercase tracking-wider">
              TIPO DE COBRO DE ESTA GUÍA
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                aria-pressed={isTipoA}
                className={`border rounded-xl p-4 relative overflow-hidden w-full text-left cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isTipoA ? "border-amber-600 dark:border-amber-500 bg-amber-50/20 dark:bg-amber-950/20 shadow-sm" : "border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 hover:border-amber-300 dark:hover:border-amber-700/50 hover:bg-amber-50/10 dark:hover:bg-amber-900/20"}`}
                onClick={() => setSelectedTipo("Courier cobra")}
              >
                {isTipoA && (
                  <span className="block absolute top-0 left-0 w-1.5 h-full bg-amber-500"></span>
                )}
                <span
                  className={`font-semibold text-[13px] mb-1.5 flex items-center gap-1.5 ${isTipoA ? "text-amber-900 dark:text-amber-400 ml-1" : "text-slate-700 dark:text-slate-300"}`}
                >
                  <span className="text-base leading-none">🛵</span> Tipo A —
                  Courier cobra
                </span>
                <span
                  className={`block text-[11px] leading-tight ${isTipoA ? "text-amber-800/80 dark:text-amber-400/80 ml-1" : "text-muted-foreground dark:text-slate-400"}`}
                >
                  Shalom/Indriver cobran al cliente y rinden al negocio.
                </span>
              </button>
              <button
                type="button"
                aria-pressed={isTipoB}
                className={`border rounded-xl p-4 relative overflow-hidden w-full text-left cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isTipoB ? "border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-900/20 shadow-sm" : "border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 hover:border-blue-300 dark:hover:border-blue-800 hover:bg-blue-50/10 dark:hover:bg-blue-900/20"}`}
                onClick={() => setSelectedTipo("Negocio cobra")}
              >
                {isTipoB && (
                  <span className="block absolute top-0 left-0 w-1.5 h-full bg-blue-600 dark:bg-blue-500"></span>
                )}
                <span
                  className={`font-semibold text-[13px] mb-1.5 flex items-center gap-1.5 ${isTipoB ? "text-blue-700 dark:text-blue-400 ml-1" : "text-slate-700 dark:text-slate-300"}`}
                >
                  <CreditCard
                    className={`h-4 w-4 ${isTipoB ? "text-blue-700 dark:text-blue-400" : "text-slate-400 dark:text-slate-500"}`}
                  />{" "}
                  Tipo B — Cliente al negocio
                </span>
                <span
                  className={`block text-[11px] leading-tight ${isTipoB ? "text-slate-600 dark:text-slate-500 ml-1" : "text-muted-foreground dark:text-slate-400"}`}
                >
                  Cliente paga al negocio. Negocio paga el flete al courier.
                </span>
              </button>
              <button
                type="button"
                aria-pressed={isTipoC}
                className={`border rounded-xl p-4 relative overflow-hidden w-full text-left cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${isTipoC ? "border-primary/50 dark:border-primary/30 bg-primary/5 dark:bg-primary/15 shadow-sm" : "border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 hover:border-primary/50 dark:hover:border-primary/30 hover:bg-primary/5 dark:hover:bg-primary/15"}`}
                onClick={() => setSelectedTipo("Prepagado")}
              >
                <span
                  className={`font-semibold text-[13px] mb-1.5 flex items-center gap-1.5 ${isTipoC ? "text-primary dark:text-primary ml-1" : "text-slate-700 dark:text-slate-300"}`}
                >
                  <span className="text-base leading-none">📋</span> Tipo C —
                  Prepagado (Olva)
                </span>
                <span
                  className={`block text-[11px] leading-tight ${isTipoC ? "text-primary/70 dark:text-primary/70 ml-1" : "text-muted-foreground dark:text-slate-400"}`}
                >
                  Negocio pagó el envío al registrar.
                </span>
              </button>
            </div>
          </div>

          {isTipoA && (
            <div className="bg-amber-50/40 dark:bg-amber-950/20 p-4 -mx-6 px-6 border-y border-amber-100/50 dark:border-amber-900/30 space-y-3">
              <h3 className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                ¿QUÉ COBRA {data.courier.toUpperCase()} AL CLIENTE?
              </h3>
              <div className="flex flex-wrap gap-2">
                <Badge
                  asChild
                  variant={cobrarOpcion === "todo" ? "secondary" : "outline"}
                  className={`rounded-full text-xs px-4 py-1.5 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 transition-colors ${cobrarOpcion === "todo" ? "bg-amber-500 hover:bg-amber-600 text-white border-0 shadow-sm" : "border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-400 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-900/20"}`}
                  onClick={() => setCobrarOpcion("todo")}
                >
                  <button type="button" aria-pressed={cobrarOpcion === "todo"}>
                    Cobra todo (producto + envío)
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    cobrarOpcion === "solo_envio" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-xs px-4 py-1.5 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 transition-colors ${cobrarOpcion === "solo_envio" ? "bg-amber-500 hover:bg-amber-600 text-white border-0 shadow-sm" : "border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-400 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-900/20"}`}
                  onClick={() => setCobrarOpcion("solo_envio")}
                >
                  <button type="button" aria-pressed={cobrarOpcion === "solo_envio"}>
                    Solo el envío (cliente pagó producto al negocio)
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={cobrarOpcion === "nada" ? "secondary" : "outline"}
                  className={`rounded-full text-xs px-4 py-1.5 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 transition-colors ${cobrarOpcion === "nada" ? "bg-amber-500 hover:bg-amber-600 text-white border-0 shadow-sm" : "border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-400 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-900/20"}`}
                  onClick={() => setCobrarOpcion("nada")}
                >
                  <button type="button" aria-pressed={cobrarOpcion === "nada"}>
                    No cobra nada (solo custodia)
                  </button>
                </Badge>
              </div>

              {cobrarOpcion === "solo_envio" && (
                <div
                  role="alert"
                  className="flex flex-col sm:flex-row items-start sm:items-center gap-4 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900/50 rounded-lg p-4 mt-2"
                >
                  <div className="flex items-start gap-3 flex-1">
                    <div className="bg-green-100 dark:bg-green-900/40 p-2 rounded-full shrink-0">
                      <Key className="h-4 w-4 text-green-700 dark:text-green-400" />
                    </div>
                    <div>
                      <p className="font-bold text-[13px] text-green-900 dark:text-green-300">
                        Clave de recojo {data.courier}
                      </p>
                      <p className="text-[12px] text-green-700 dark:text-green-400 mt-0.5 leading-snug">
                        El cliente pagó al negocio. Envíale la clave de recojo.
                        Sin esta clave, {data.courier} no entrega el paquete.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    className="bg-green-600 hover:bg-green-700 focus:ring-2 focus:ring-green-400 text-white font-semibold shrink-0 gap-1.5"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Enviar clave al cliente
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="flex border border-border dark:border-slate-800 rounded-xl bg-background divide-x divide-border overflow-x-auto shadow-sm">
            <div className="min-w-[7.5rem] flex-1 p-4 text-center">
              <div className="font-bold text-[19px] text-slate-800 dark:text-slate-200">
                S/ 2,748
              </div>
              <div className="text-[10px] text-muted-foreground dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
                COD BRUTO
              </div>
            </div>
            <div className="min-w-[7.5rem] flex-1 p-4 text-center">
              <div className="font-bold text-[19px] text-emerald-500 dark:text-emerald-400">
                S/ 309
              </div>
              <div className="text-[10px] text-muted-foreground dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
                ADELANTOS
              </div>
            </div>
            <div className="min-w-[7.5rem] flex-1 p-4 text-center">
              <div className="font-bold text-[19px] text-amber-500 dark:text-amber-400">
                S/ 2,439
              </div>
              <div className="text-[10px] text-muted-foreground dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
                COD NETO COURIER
              </div>
            </div>
            <div className="min-w-[7.5rem] flex-1 p-4 text-center">
              <div className="font-bold text-[19px] text-red-500 dark:text-red-400">
                S/ 380
              </div>
              <div className="text-[10px] text-muted-foreground dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
                COSTOS COURIER
              </div>
            </div>
            <div className="min-w-[7.5rem] flex-1 p-4 text-center bg-slate-50/50 dark:bg-slate-800/50">
              <div className="font-bold text-[19px] text-teal-600 dark:text-teal-400">
                S/ 2,059
              </div>
              <div className="text-[10px] text-muted-foreground dark:text-slate-400 font-bold uppercase tracking-wider mt-1">
                NETO A COBRAR
              </div>
            </div>
          </div>

          {pedidosEnAgencia.length > 0 && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row items-start gap-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg p-4"
            >
              <div className="flex items-start gap-3 flex-1">
                <div className="bg-blue-100 dark:bg-blue-900/40 p-2 rounded-full shrink-0">
                  <Truck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                </div>
                <div>
                  <p className="font-bold text-[13px] text-blue-900 dark:text-blue-300">
                    {pedidosEnAgencia.length} pedido
                    {pedidosEnAgencia.length > 1 ? "s" : ""} en agencia{" "}
                    {data.courier} esperando recojo
                  </p>
                  <p className="text-[12px] text-blue-700 dark:text-blue-400 mt-0.5 leading-snug">
                    Hasta 30 días para recoger. Si no recogen: {data.courier}{" "}
                    cobra retorno (tarifa variable por ciudad).
                  </p>
                </div>
              </div>
              <div className="flex gap-2 sm:shrink-0">
                <Button
                  size="sm"
                  className="bg-blue-600 dark:bg-blue-700 hover:bg-blue-700 dark:hover:bg-blue-600 focus:ring-2 focus:ring-blue-400 text-white font-semibold gap-1.5"
                  onClick={() => setPedidosFiltro("En agencia")}
                >
                  Ver en agencia
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-900/30 focus:ring-2 focus:ring-blue-300 dark:focus:ring-blue-800 font-semibold gap-1.5"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Enviar WA recordatorio
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-[15px] text-foreground dark:text-slate-100">
                Pedidos de la guía
              </h3>
              <div className="flex gap-1.5">
                <Badge
                  asChild
                  variant={pedidosFiltro === "Todos" ? "secondary" : "outline"}
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "Todos" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("Todos")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "Todos"}>
                    Todos
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    pedidosFiltro === "En agencia" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "En agencia" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("En agencia")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "En agencia"}>
                    En agencia
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    pedidosFiltro === "Cobrado" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "Cobrado" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("Cobrado")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "Cobrado"}>
                    Cobrados
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    pedidosFiltro === "Rechazado" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "Rechazado" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("Rechazado")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "Rechazado"}>
                    Rechazados
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    pedidosFiltro === "Retorno" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "Retorno" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("Retorno")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "Retorno"}>
                    Retorno
                  </button>
                </Badge>
                <Badge
                  asChild
                  variant={
                    pedidosFiltro === "En envío" ? "secondary" : "outline"
                  }
                  className={`rounded-full text-[11px] px-3 py-0.5 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${pedidosFiltro === "En envío" ? "bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white border-0 shadow-sm" : "text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"}`}
                  onClick={() => setPedidosFiltro("En envío")}
                >
                  <button type="button" aria-pressed={pedidosFiltro === "En envío"}>
                    En envío
                  </button>
                </Badge>
              </div>
            </div>

            <div className="space-y-2.5">
              {pedidosFiltrados.length === 0 ? (
                <p className="text-[13px] text-slate-400 dark:text-slate-500 py-4 text-center">
                  Sin pedidos en este estado
                </p>
              ) : (
                pedidosFiltrados.map((pedido) => {
                  const CheckboxUI = () => (
                    <div
                      className={`w-[18px] h-[18px] rounded-[4px] flex items-center justify-center shrink-0 shadow-sm transition-colors ${pedido.checked ? "bg-emerald-500 text-white border-none" : "bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"}`}
                    >
                      {pedido.checked && (
                        <Check className="h-3 w-3" strokeWidth={3} />
                      )}
                    </div>
                  );

                  if (pedido.estado === "Cobrado" && pedido.entregado) {
                    return (
                      <div
                        key={pedido.id}
                        className="flex items-center justify-between p-3.5 border border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/30 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <CheckboxUI />
                          <span className="font-bold text-[13px] text-slate-800 dark:text-slate-200">
                            {pedido.id}
                          </span>
                          <span className="text-[13px] text-slate-500 dark:text-slate-400">
                            {pedido.cliente} · {pedido.distrito}
                          </span>
                        </div>
                        <div className="flex items-center gap-5">
                          {pedido.adelanto > 0 && (
                            <div className="text-right flex items-center gap-2">
                              <div className="text-emerald-600/70 dark:text-emerald-400/70 text-[11px] font-medium leading-none mt-1.5">
                                Adel:
                                <br />
                                S/{pedido.adelanto.toFixed(2)}
                              </div>
                            </div>
                          )}
                          <div className="flex gap-2">
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100/50 dark:bg-emerald-900/30 px-2 py-0.5 rounded-md">
                              Pagado ✓
                            </span>
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100/50 dark:bg-emerald-900/30 px-2 py-0.5 rounded-md">
                              ✓ Entregado
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (pedido.estado === "Rechazado") {
                    return (
                      <div
                        key={pedido.id}
                        className="flex items-center justify-between p-3.5 border border-amber-300 dark:border-amber-700 bg-amber-50/20 dark:bg-amber-950/20 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <CheckboxUI />
                          <span className="font-bold text-[13px] text-slate-800 dark:text-slate-200">
                            {pedido.id}
                          </span>
                          <span className="text-[13px] text-slate-500 dark:text-slate-400">
                            {pedido.cliente} · {pedido.distrito}
                          </span>
                        </div>
                        <div className="flex items-center gap-5">
                          <div className="flex items-center gap-4">
                            {pedido.adelanto > 0 && (
                              <div className="text-right flex flex-col items-center justify-center leading-none">
                                <span className="text-emerald-600/70 dark:text-emerald-400/70 text-[11px] font-medium">
                                  Adel:
                                </span>
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-[12px]">
                                  S/{pedido.adelanto.toFixed(2)}
                                </span>
                              </div>
                            )}
                            <div className="font-bold text-amber-600 dark:text-amber-400 text-[14px]">
                              S/ {pedido.monto.toFixed(2)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/40 px-2.5 py-1 rounded border border-amber-200/50 dark:border-amber-900/50 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" /> Rechazado
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px] font-semibold text-blue-700 dark:text-blue-400 border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-900/20 px-2.5 gap-1 shadow-sm"
                            >
                              <RefreshCcw className="h-3 w-3" /> Reasignar
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (pedido.estado === "Reasignado") {
                    return (
                      <div
                        key={pedido.id}
                        className="flex items-center justify-between p-3.5 border border-primary/20 dark:border-primary/30 bg-primary/5 dark:bg-primary/15 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-[18px] h-[18px] flex items-center justify-center shrink-0">
                            <RefreshCcw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          </div>
                          <span className="font-bold text-[13px] text-slate-800 dark:text-slate-200">
                            {pedido.id}
                          </span>
                          <div className="flex flex-col leading-tight">
                            <span className="text-[13px] text-slate-500 dark:text-slate-400">
                              {pedido.cliente} · {pedido.distrito}
                            </span>
                            <span className="text-[11px] text-blue-600 dark:text-blue-400 flex items-center gap-1 font-medium mt-0.5">
                              <RefreshCcw className="h-2.5 w-2.5" />{" "}
                              {pedido.subtext}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="font-bold text-emerald-600 dark:text-emerald-400 text-[14px]">
                            S/ {pedido.monto.toFixed(2)}
                          </div>
                          <span className="text-[11px] font-bold text-primary dark:text-primary bg-primary/10 dark:bg-primary/15 px-2.5 py-1 rounded border border-primary/20 dark:border-primary/30 flex items-center gap-1">
                            <RefreshCcw className="h-3 w-3" /> Reasignado
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (pedido.estado === "En agencia") {
                    return (
                      <div
                        key={pedido.id}
                        className="flex items-center justify-between p-3.5 border border-blue-200 dark:border-blue-900 bg-blue-50/20 dark:bg-blue-950/20 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <CheckboxUI />
                          <span className="font-bold text-[13px] text-slate-800 dark:text-slate-200">
                            {pedido.id}
                          </span>
                          <div className="flex flex-col gap-1.5 ml-1">
                            <span className="text-[13px] text-slate-500 dark:text-slate-400 leading-none">
                              {pedido.cliente} · {pedido.distrito}
                            </span>
                            {pedido.dias && (
                              <div className="flex items-center gap-2">
                                <div className="h-1 w-12 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${pedido.diasPorcentaje && pedido.diasPorcentaje > 60 ? "bg-red-500" : "bg-amber-500"}`}
                                    style={{
                                      width: `${pedido.diasPorcentaje}%`,
                                    }}
                                  ></div>
                                </div>
                                <span
                                  className={`text-[10px] font-bold leading-none ${pedido.diasPorcentaje && pedido.diasPorcentaje > 60 ? "text-red-500 dark:text-red-400" : "text-amber-500 dark:text-amber-400"}`}
                                >
                                  {pedido.dias}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-5">
                          <div className="font-bold text-amber-600 dark:text-amber-400 text-[14px]">
                            S/ {pedido.monto?.toFixed(2)}
                          </div>
                          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/40 px-2.5 py-1 rounded border border-blue-200 dark:border-blue-900/50">
                            En agencia
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (pedido.estado === "Retorno") {
                    return (
                      <div
                        key={pedido.id}
                        className="flex items-center justify-between p-3.5 border border-red-200 dark:border-red-800 bg-red-50/20 dark:bg-red-950/20 rounded-xl"
                      >
                        <div className="flex items-center gap-3">
                          <CheckboxUI />
                          <span className="font-bold text-[13px] text-slate-800 dark:text-slate-200">
                            {pedido.id}
                          </span>
                          <div className="flex flex-col leading-tight ml-1">
                            <span className="text-[13px] text-slate-500 dark:text-slate-400">
                              {pedido.cliente} · {pedido.distrito}
                            </span>
                            <span className="text-[11px] text-red-500 dark:text-red-400 flex items-center gap-1 font-medium mt-1.5">
                              <AlertTriangle className="h-3 w-3" />{" "}
                              {pedido.warningText}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-5">
                          <div className="font-bold text-amber-600 dark:text-amber-400 text-[14px]">
                            S/ {pedido.monto?.toFixed(2)}
                          </div>
                          <span className="text-[11px] font-bold text-red-700 dark:text-red-400 bg-red-100/50 dark:bg-red-900/30 px-2.5 py-1 rounded border border-red-200 dark:border-red-800/50">
                            Retornando
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return null;
                })
              )}
            </div>
          </div>

          {isTipoB && (
            <div className="bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-semibold text-[13px]">
                <span className="text-base leading-none">💸</span> Flete a pagar
                por el negocio al courier
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg border border-blue-50 dark:border-slate-800 p-3 flex justify-between items-center shadow-sm">
                <div>
                  <div className="text-[12px] text-blue-700/70 dark:text-blue-400/70 mb-0.5">
                    Entregas exitosas × tarifa Lima Sur
                  </div>
                  <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">
                    S/ 16.00
                  </div>
                </div>
                <Button className="bg-blue-600 dark:bg-blue-700 hover:bg-blue-700 dark:hover:bg-blue-600 text-white font-semibold">
                  Registrar pago de flete
                </Button>
              </div>
            </div>
          )}

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-3.5 px-4 border-b flex justify-between items-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              <div className="flex items-center gap-2 font-semibold text-[13px] text-slate-700 dark:text-slate-300">
                <span className="text-base leading-none">📊</span> Desglose de
                costos del courier
              </div>
              <ChevronDown className="h-4 w-4 text-slate-400 dark:text-slate-500" />
            </div>
            <div className="p-3.5 px-4 border-b flex justify-between items-center bg-emerald-50/20 dark:bg-emerald-950/20">
              <div className="font-bold text-emerald-600 dark:text-emerald-400 text-[13px]">
                NETO A COBRAR AL COURIER
              </div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 text-[17px]">
                S/ 2,074.54
              </div>
            </div>
            <div className="p-3.5 px-4 flex justify-between items-center bg-amber-50/30 dark:bg-amber-950/30">
              <div className="font-semibold text-amber-600 dark:text-amber-400 text-[13px]">
                Saldo pendiente (ya pagó S/ 1,000)
              </div>
              <div className="font-bold text-amber-600 dark:text-amber-400 text-[17px]">
                S/ 1,074.54
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-[10px] font-bold text-muted-foreground dark:text-slate-400 uppercase tracking-wider mb-2.5">
              PAGOS REGISTRADOS{" "}
              <span className="font-normal text-slate-400 dark:text-slate-500 ml-1">
                0 PAGOS
              </span>
            </h3>
            <p className="text-[13px] text-slate-400 dark:text-slate-500">
              Sin pagos registrados aún
            </p>
          </div>

          <div className="space-y-4 pt-2">
            <h3 className="font-bold text-[15px] text-slate-800 dark:text-slate-200">
              Registrar nuevo pago del courier
            </h3>

            {isTipoA && (
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 rounded-lg p-3 text-[13px] text-blue-700 dark:text-blue-400">
                <span className="font-bold">
                  Courier cobra al cliente y rinde al negocio.
                </span>{" "}
                Métodos: cómo el courier transfiere al negocio.
              </div>
            )}
            {isTipoB && (
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 rounded-lg p-3 text-[13px] text-blue-800 dark:text-blue-300">
                <span className="font-bold">
                  Negocio paga el flete al courier.
                </span>{" "}
                El cliente pagó al negocio. Registra cuánto le debes al courier
                por las entregas.
              </div>
            )}
            {isTipoC && (
              <div className="bg-primary/5 dark:bg-primary/15 border border-primary/20 dark:border-primary/30 rounded-lg p-3 text-[13px] text-primary dark:text-primary">
                <span className="font-bold">Olva prepagado.</span> El envío ya
                fue pagado al registrar. Solo confirma los costos operativos.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Monto{" "}
                  <span className="text-red-500 dark:text-red-400">*</span>
                </Label>
                <Input
                  defaultValue="Saldo: 1,074.54"
                  className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 h-10 shadow-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Método{" "}
                  <span className="text-red-500 dark:text-red-400">*</span>
                </Label>
                {isTipoC ? (
                  <Select defaultValue="no-aplica">
                    <SelectTrigger className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 h-10 shadow-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no-aplica">
                        No aplica — costos ya pagados
                      </SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Select>
                    <SelectTrigger className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 h-10 shadow-sm">
                      <SelectValue placeholder="Seleccionar..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="transferencia">
                        Transferencia BCP
                      </SelectItem>
                      <SelectItem value="yape">Yape</SelectItem>
                      <SelectItem value="efectivo">Efectivo</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  N° de operación
                </Label>
                <Input
                  placeholder="Ej: Op. 98765432"
                  className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 h-10 shadow-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Fecha
                </Label>
                <div className="relative">
                  <Input
                    defaultValue="19/04/2026"
                    className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 pl-3 pr-10 h-10 shadow-sm"
                  />
                  <Calendar className="absolute right-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Comprobante (Imagen)
              </Label>
              <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-3 text-center bg-white dark:bg-slate-900 flex items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                <Upload className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                <span className="text-[13px] text-slate-500 dark:text-slate-400">
                  Seleccionar archivo · Sin archivos seleccionados
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex justify-between">
                <span>Observaciones</span>
                <span className="text-slate-400 dark:text-slate-500 normal-case font-normal">
                  (opcional)
                </span>
              </Label>
              <Textarea
                placeholder="Ej: Shalom rindió en 2 partes · Falta confirmar pedidos de Iquitos · Descuento por almacenaje aplicado · Courier llegó tarde a liquidar..."
                className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 min-h-[90px] resize-none shadow-sm text-[13px]"
              />
              <div className="text-right text-[11px] text-slate-400 dark:text-slate-500">
                0/400 caracteres
              </div>
            </div>

            <div className="bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400 text-[12px] rounded-lg p-3 text-center">
              <span className="font-bold">Al registrar:</span> Saldo de la guía
              se actualiza · Si llega a S/0.00 queda liquidada · Observación
              guardada en el historial del pago
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 px-6 border-t bg-white dark:bg-slate-900 flex justify-between items-center sm:justify-between shrink-0">
          <Button
            variant="outline"
            className="font-semibold text-slate-700 dark:text-slate-300 gap-2 border-slate-200 dark:border-slate-800 h-10"
          >
            <FileText className="h-4 w-4" />
            Exportar PDF
          </Button>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={onClose}
              className="border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-semibold h-10"
            >
              Cancelar
            </Button>
            <Button className="bg-teal-700 dark:bg-teal-600 hover:bg-teal-800 dark:hover:bg-teal-700 text-white gap-2 px-6 font-semibold h-10 shadow-md">
              <CheckCircle2 className="h-4 w-4" /> Registrar Pago
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
