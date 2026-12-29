import { useEffect } from "react";
import { toast } from "./toastCod";
import { playTone, unlockSound } from "@/lib/crmSound";
import type { ResumenCod } from "@/services/codService";
import { primerNombre, SEGUIMIENTOS } from "./codFormat";

const CLAVE = "cod-avisos";
const VOLUMEN = 80;
type Aviso = ResumenCod["avisos"]["sonar"][number];
/** Con la hora incluida: si lo reprograman, vuelve a sonar. */
const claveDe = (a: Aviso) => `${a.id}|${a.venceAt}`;

function yaAvisados(): string[] {
  try {
    const guardado: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(guardado) ? guardado.map(String) : [];
  } catch { return []; }
}

/** Sonido y aviso cuando un seguimiento llega a su hora, una vez por seguimiento. */
export function useAvisosCod({ sonar, gestor, onAbrir, onAgenda }: {
  sonar: Aviso[] | undefined; gestor: boolean; onAbrir: (id: string) => void; onAgenda: () => void;
}) {
  // El navegador solo deja sonar después de un gesto de la persona.
  useEffect(() => {
    const permitir = () => { void unlockSound(); };
    document.addEventListener("pointerdown", permitir, { once: true });
    return () => document.removeEventListener("pointerdown", permitir);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando llegan avisos; las acciones cambian en cada render.
  useEffect(() => {
    if (!sonar?.length) return;
    const vistos = yaAvisados();
    const nuevos = sonar.filter((a) => !vistos.includes(claveDe(a)));
    if (!nuevos.length) return;
    // Sin almacenamiento (modo privado) puede repetirse: es mejor que no avisar.
    try { sessionStorage.setItem(CLAVE, JSON.stringify([...vistos, ...nuevos.map(claveDe)].slice(-200))); } catch { /* sigue */ }
    const quien = nuevos.map((a) => `${SEGUIMIENTOS[a.tipo].icono} ${primerNombre(a.cliente)}${gestor && a.asesora ? ` (${primerNombre(a.asesora)})` : ""}`).join(", ");
    const fin = gestor ? (nuevos.length > 1 ? "siguen sin atender" : "sigue sin atender") : "es la hora acordada";
    playTone("campana", VOLUMEN);
    const [uno] = nuevos;
    toast.info(`🔔 ${quien} — ${fin}`, {
      duration: 15_000, closeButton: true,
      action: nuevos.length === 1 ? { label: "Abrir", onClick: () => onAbrir(uno.id) } : { label: "Ver agenda", onClick: onAgenda },
    });
  }, [sonar, gestor]);
}
