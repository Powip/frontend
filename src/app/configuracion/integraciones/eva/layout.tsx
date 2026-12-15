import { CourierAddonGate } from "@/components/couriers/CourierAddonNotice";

// Candado de couriers: aviso del complemento y, si está bloqueado, la página sin acciones.
export default function CourierAddonLayout({ children }: { children: React.ReactNode }) {
  return <CourierAddonGate>{children}</CourierAddonGate>;
}
