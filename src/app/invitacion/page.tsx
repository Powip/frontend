import { Suspense } from "react";
import InvitacionClient from "./invitacion-client";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-10 text-sm">Cargando...</div>}>
      <InvitacionClient />
    </Suspense>
  );
}
