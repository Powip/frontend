import { type ExternalToast, toast as base } from "sonner";

type Tipo = "success" | "error" | "warning" | "info";
/** Abajo al centro; en el celular arriba, porque abajo está «Confirmar venta». */
const lugar = () => (window.innerWidth < 640 ? "top-center" as const : "bottom-center" as const);
const de = (tipo: Tipo) => (texto: string, opciones?: ExternalToast) => base[tipo](texto, { position: lugar(), ...opciones });

/** Los avisos de Gestión COD: arriba a la derecha taparían la asesora y la ✕ de la ficha. */
export const toast = { success: de("success"), error: de("error"), warning: de("warning"), info: de("info") };
