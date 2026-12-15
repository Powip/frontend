import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { ArmazonSuperadmin } from "./_components/armazon/ArmazonSuperadmin";

// FEAT-37 T6-1 — /superadmin con el armazón del mockup (menú lateral, barra superior y «Ver como»). Componente de servidor:
// carga Inter (variable `--font-sa`, ver `src/styles/superadmin.css`); la guarda y todo lo interactivo van en el armazón.

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-sa" });

export default function SuperadminLayout({ children }: { children: ReactNode }) {
  return <ArmazonSuperadmin claseFuente={inter.variable}>{children}</ArmazonSuperadmin>;
}
