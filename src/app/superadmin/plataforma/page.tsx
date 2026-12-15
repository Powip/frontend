import { redirect } from "next/navigation";

// FEAT-37 T4-3 — «Plataforma» pasó a llamarse «Integraciones»: el enlace viejo sigue sirviendo.
export default function SuperadminPlataformaPage() {
  redirect("/superadmin/integraciones");
}
