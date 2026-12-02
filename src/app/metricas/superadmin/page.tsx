import { redirect } from "next/navigation";

// FEAT-37 — era una segunda vista del superadmin con números propios; ahora todo está en /superadmin.
export default function MetricasSuperadminPage() {
  redirect("/superadmin/ingresos");
}
