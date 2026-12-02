"use client";

import { ShopifyHealthCard } from "@/components/superadmin/ShopifyHealthCard";
import { useAuth } from "@/contexts/AuthContext";

// FEAT-37 — Plataforma: por ahora solo la salud de Shopify, que es real. Se completa en la tanda 3.
export default function SuperadminPlataformaPage() {
  const { auth } = useAuth();
  return <ShopifyHealthCard token={auth?.accessToken} />;
}
