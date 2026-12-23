import type { Metadata } from "next";
import { PublicAnticipoPage } from "@/features/anticipos/PublicAnticipoPage";

export const metadata: Metadata = {
  title: "Tu anticipo | POWIP",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PublicAnticipoPage token={token} />;
}
