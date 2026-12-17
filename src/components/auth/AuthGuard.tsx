"use client";

import { Ban } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, ReactNode } from "react";
import {
  COURIER_HOME,
  WHATSAPP_TAB_ROUTE,
  hasRouteAccess,
  isCourierRole,
  isSuperadmin,
} from "@/config/permissions.config";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { isPublicLiveRoute } from "@/lib/liveRoutes";
import { resolveSubscriptionRedirect } from "@/lib/subscriptionGate";
import { resolveBusinessQuestionsRedirect } from "@/lib/businessQuestionsGate";
import { loginUrl, wasManualLogout } from "@/lib/sessionExpiry";
import CrmRouteGate from "./CrmRouteGate";
import ForcedPasswordChange from "./ForcedPasswordChange";

interface AuthGuardProps {
  children: ReactNode;
}

// Rutas que NO requieren autenticación
const PUBLIC_ROUTES = [
  "/login",
  "/restablecer-contrasena",
  "/invitacion",
  "/subscriptions",
  "/rastreo",
  "/c/",
  // link del cliente de Anticipos
  "/a/",
  "/onboarding",
  "/p/",
  // maneja la sesión en la página para conservar el código del enlace
  "/shopify/vincular",
];

/**
 * Componente que protege rutas autenticadas y verifica permisos.
 * Espera a que el contexto termine de cargar antes de verificar autenticación.
 */
export default function AuthGuard({ children }: AuthGuardProps) {
  const { auth, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Verificar si es una ruta pública
  // El retorno OAuth debe conservar sus parámetros en memoria mientras se
  // recupera la sesión. La API sigue exigiendo sesión, permisos y state válido.
  const isAdvertisingCallback =
    pathname === "/configuracion/integraciones/publicidad/callback";
  const isPublicRoute =
    isPublicLiveRoute(pathname ?? "") || isAdvertisingCallback || PUBLIC_ROUTES.some(route => pathname?.startsWith(route)) ||
    pathname === "/partners/solicitud";
  // Only skip the Company/plan gate. Session, route permissions and the portal's
  // live /me authorization still apply; a similar prefix is not a Partners route.
  const isPartnersRoute = /^\/partners(?:\/|$)/.test(pathname ?? "");

  // Acceso a la ruta (superadmin, rol Administrador, rol de inventario o permisos del JWT, según el
  // mapa ROUTE_PERMISSIONS): una sola regla, la misma que usa el sidebar.
  // «WhatsApp y canales» es parte del CRM: aquí se revisa el resto de la regla y CrmRouteGate
  // pregunta a ms-crm (sin listas de correos) antes de mostrarla.
  const needsCrm = !!pathname && (pathname === WHATSAPP_TAB_ROUTE || pathname.startsWith(`${WHATSAPP_TAB_ROUTE}/`));
  const hasAccess = pathname ? hasRouteAccess(pathname, auth?.user, { crm: needsCrm }) : true;

  // Sin pago no se entra (FEAT-11): usuarios sin empresa van a elegir/pagar un
  // plan o, si ya pagaron, a crear su empresa. Con empresa, el bloqueo de la
  // migración a Flow (FEAT-25). Ver lib/subscriptionGate.ts.
  const subscriptionRedirect =
    !loading && auth && !isPublicRoute && !isPartnersRoute && pathname
      ? resolveSubscriptionRedirect({
          pathname,
          isSuperadmin: isSuperadmin(auth.user),
          hasCompany: !!auth.company || !!auth.user?.companyId,
          subscriptionStatus: auth.subscription?.status,
          access: auth.access,
        })
      : null;

  // FEAT-24 H8-D5: el courier solo usa su portal; cualquier otra pantalla (el dashboard tras el login, una URL
  // vieja) lo lleva a /almacen en lugar de «Acceso denegado».
  const courierRedirect = !loading && auth && !isPublicRoute && !hasAccess && isCourierRole(auth.user?.role) ? COURIER_HOME : null;

  const gateRedirect = subscriptionRedirect || (
    !loading && auth && !isPublicRoute && !isPartnersRoute && pathname
      ? resolveBusinessQuestionsRedirect({
          pathname,
          company: auth.company,
          userId: auth.user.id,
          userRole: auth.user.role,
          userCompanyId: auth.user.companyId,
          isSuperadmin: isSuperadmin(auth.user),
        })
      : null
  ) || courierRedirect;

  useEffect(() => {
    // Si no está cargando, no hay auth, y NO es ruta pública -> login
    if (!loading && !auth && !isPublicRoute) {
      // Quien llegó sin sesión vuelve a esta página al entrar; tras «Cerrar sesión», no.
      router.push(
        wasManualLogout() ? "/login" : loginUrl(`${window.location.pathname}${window.location.search}`),
      );
      return;
    }
    if (gateRedirect) {
      router.replace(gateRedirect);
    }
  }, [auth, loading, router, isPublicRoute, gateRedirect]);

  // Rutas públicas: renderizar directamente
  if (isPublicRoute) {
    return <>{children}</>;
  }

  // Mientras carga, mostrar el loader — es lo primero que se ve en cada
  // recarga completa de la app (F5), antes de que se resuelva la sesión.
  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <PowipPulseLoader label="Cargando..." />
      </div>
    );
  }

  // Si no está autenticado (después de cargar), no renderizar nada
  if (!auth) {
    return null;
  }

  // Redirigiendo por falta de plan/empresa: no mostrar la página de destino.
  if (gateRedirect) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <PowipPulseLoader label="Cargando..." />
      </div>
    );
  }

  // Si está autenticado pero no tiene permisos para esta ruta
  if (!hasAccess) return <AccessDenied onBack={() => router.push("/dashboard")} />;

  const page = <ForcedPasswordChange>{children}</ForcedPasswordChange>;
  if (needsCrm) {
    return (
      <CrmRouteGate
        loading={
          <div className="flex h-screen w-screen items-center justify-center">
            <PowipPulseLoader label="Cargando..." />
          </div>
        }
        denied={<AccessDenied onBack={() => router.push("/dashboard")} />}
      >
        {page}
      </CrmRouteGate>
    );
  }
  return page;
}

function AccessDenied({ onBack }: { onBack: () => void }) {
  return (
    <div className="h-screen w-full flex flex-col items-center justify-center gap-4 px-4 text-center">
      <Ban aria-hidden="true" className="h-14 w-14 text-destructive" />
      <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-200">
        Acceso Denegado
      </h1>
      <p className="text-gray-600 dark:text-gray-400">
        No tienes permisos para acceder a esta página.
      </p>
      <button
        onClick={onBack}
        type="button"
        className="mt-4 min-h-11 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        Ir al Dashboard
      </button>
    </div>
  );
}
