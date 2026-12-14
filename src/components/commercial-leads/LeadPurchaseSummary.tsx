"use client";
import { useAuth } from "@/contexts/AuthContext";
import { leadMoney } from "./lead-ui";

/** Lo que el vendedor acepta al confirmar: quién confirma y por cuánto. */
export default function LeadPurchaseSummary({
  total,
  currency,
}: {
  total: string | number;
  currency: string | null;
}) {
  const { auth } = useAuth();
  const actorName =
    [auth?.user?.name, auth?.user?.surname].filter(Boolean).join(" ").trim() ||
    auth?.user?.email ||
    auth?.user?.id ||
    "Cuenta actual";

  return (
    <>
      <p className="text-sm">Confirmará: {actorName} (tú)</p>
      <p className="text-sm">
        Confirma que el cliente aceptó los productos y el total de{" "}
        {leadMoney(total, currency)}. Los pagos registrados se conservan.
      </p>
    </>
  );
}
