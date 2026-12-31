# frontend — Contexto Local

## Stack

- Lenguaje: TypeScript 5
- Framework: Next.js 15.5.9 (App Router) + React 19.1.0
- Estilos: Tailwind CSS 4
- Componentes: Radix UI + Shadcn/ui
- Estado servidor: TanStack React Query
- Auth: JWT de ms-auth (Supabase solo del lado del servidor, con la service role)
- Pagos: Mercado Pago SDK React
- Reportes: jsPDF, ExcelJS
- Agentes: nextjs-logic-writer, nextjs-test-writer

## Responsabilidad

Interfaz principal de Powip: dashboard empresarial, catálogo de productos, gestión de órdenes de venta, pagos, logística y seguimiento de envíos.

## Estructura de directorios

```
src/
├── app/           ← App Router (layouts, pages, loading, error)
├── components/    ← Componentes React reutilizables
├── api/           ← Funciones de llamadas HTTP a backends
├── contexts/      ← Contextos de estado global (React Context)
├── services/      ← Lógica de negocio en cliente
├── types/         ← Tipos TypeScript
└── interfaces/    ← Interfaces de dominio
```

## Contratos con otros servicios

Llama via HTTP:

- ms-auth — login, registro, refresh token
- ms-company — empresas, tiendas, canales
- ms-products — catálogo de productos
- ms-ventas — órdenes, carrito, pagos
- ms-logistics — inventario y movimientos
- ms-courier — guías de envío y seguimiento
- ms-subscription — planes y suscripción activa
- ms-integrations — estado de integraciones

**FEAT-24 SEC — `order-header` de ms-ventas pide sesión:** toda llamada a `${NEXT_PUBLIC_API_VENTAS}/order-header/...` va con `axiosAuth` (`@/lib/axiosAuth`, que agrega el `Bearer` y lo renueva ante un 401), nunca con `axios` pelado: ms-ventas toma la empresa y el usuario del token (404 si el pedido es de otra empresa, 403 si la tienda o la empresa de la URL no son de tu sesión) e ignora `userId`/`requestingUserId` del cuerpo. Los que mandaban sin token (`src/api/Ventas.ts`, `bulkStatusUtils.ts` en `bulk-status` y su respaldo por pedido, `ScheduledDeliverySection.tsx`, el costo cotizado de `SendToShalomModal.tsx`) se pasaron a `axiosAuth`. Este cambio tiene que estar en producción ANTES de la rama de cierre de ms-ventas (`feat/feat24-sec1-ventas-cierre`).

## Puertos expuestos

- HTTP: 3000 (desarrollo)
- Producción: Vercel

## Variables de entorno requeridas

```
NEXT_PUBLIC_API_COMPANY
NEXT_PUBLIC_API_VENTAS
NEXT_PUBLIC_API_PRODUCTOS
NEXT_PUBLIC_API_USERS
NEXT_PUBLIC_API_SUBS
NEXT_PUBLIC_API_INVENTORY
NEXT_PUBLIC_API_COURIER
NEXT_PUBLIC_API_INTEGRATIONS
NEXT_PUBLIC_FRONTEND_URL
NEXT_PUBLIC_LANDING_URL
NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY
```

## Normas aplicables

- **Lógica** (App Router, Server/Client Components, hooks, services HTTP, react-query): skill `nextjs-server-components`
- **Tests** (React Testing Library, renderHook): skill `nextjs-testing-rtl`

## FEAT-24 RMV — «Quitar del almacén» en /inventario

- Papelera en la vista «Por producto» de Stock: una por fila de variante (título «Quitar del almacén») y una en la cabecera del producto («Quitar producto»). Solo con `canEditInventory` (Administrador u Operaciones) y con **un solo almacén en la vista** (el elegido en el filtro o el único que ve el usuario); con varios, una pista pide elegir el almacén. No se ofrece con IMEI/serie ni en «Por almacén».
- `RemoveFromWarehouseDialog` (`src/components/inventory/`): doble confirmación (paso 1: qué se quita, de qué almacén, que sigue en el catálogo y en los demás almacenes, que el historial queda y que vuelve a aparecer cuando entra stock; paso 2: «Sí, quitar»). El 409/403 del servidor se muestra tal cual dentro del diálogo; tras un 409 la lista se refresca en silencio.
- `removeFromWarehouse(inventoryId, { variantId } | { productId })` en `warehouseOpsService.ts` → `POST {products}/warehouses/:id/remove-items` (fachada JWT; nunca manda empresa ni usuario).
- `fetchBusinessInventoryItems({ excludeRemoved: true })` es opcional a propósito: solo lo pide /inventario (lista y Excel). El catálogo y la ficha siguen viendo las filas quitadas.
- Deploy: después de ms-logistics (que acepta `excludeRemoved` en `/inventory-item/search`) y de ms-products (la ruta nueva). Si el front sale antes, la búsqueda de /inventario puede dar 400 por el parámetro desconocido.

## FEAT-42 — Gestión COD v3 (`/atencion-cliente`)

- **Quién la ve:** solo las empresas de `COD_V3_COMPANIES` (variable de ms-ventas). `useContextoCod()` lee `GET cod/contexto`; si responde `habilitado: false`, tarda o falla, `page.tsx` muestra `AtencionClienteClasica` (la pantalla de siempre, sin cambios). «Lima, carritos y Pre-Ventas» abre la clásica dentro de v3, igual que los enlaces `?tab=` y `?vista=`.
- **Dónde está:** `src/components/atencion-cliente/cod-v3/`, contrato en `src/services/codService.ts`, hooks en `src/hooks/useCod.ts` (tras cada acción se invalida `["cod"]`).
- **Refrescos y tiempos (después de la caída del 2026-12-22):** todo `refetchInterval` de Gestión COD usa `cadaCuanto(ms)` (`src/hooks/codRefresco.ts`): 30 s la Bandeja y la ficha, 60 s los reportes, y si falla espera cada vez más (hasta 3 min). Nunca un intervalo fijo. La lista descansa mientras se ve otra pestaña; los números siguen, porque de ahí salen los avisos. La ficha guarda campo por campo y actualiza la lista una sola vez al terminar. Toda llamada de `codService.ts` pasa por `http`, con límite: 20 s leer, 45 s guardar, 120 s subir una captura. Un 404 en el resumen vuelve a pedir el contexto: si apagaron v3, se ve la clásica sin recargar.
- **Estilos:** son los del mockup `GestionCOD.html`, en `src/styles/cod-v3.css`, todo bajo `.cod-v3`. Un diálogo nuevo lleva `cod-v3` en su `DialogContent`.
- **Reglas:** textos, colores por antigüedad y horas (siempre de Lima) en `codFormat.ts`, no en los componentes. La Bandeja trae los últimos 30 días; los anteriores se piden con `anteriores` y la búsqueda los encuentra siempre.
- **Ficha del lead:** `CodFicha.tsx` (cajón) y `CodFicha{Datos,Productos,Pago,Envio,Gestion}.tsx`. Todo pasa por la cola de `useFichaCod`: los campos se guardan al salir y confirmar espera a que terminen. Si algo quedó sin guardar, avisa «Revisa: …» y no confirma. Lo que falta para confirmar lo decide el backend (`checklist.faltan`); no recalcularlo en la pantalla.
- **Avisos:** `resumen.avisos`, calculados por el backend. `useAvisosCod` suena y muestra el aviso una vez por seguimiento y hora (clave en `sessionStorage`). El navegador solo deja sonar después del primer clic en la página.
- **Columna «Fecha»:** solo en «Sin asignar» / «Disponibles». Es `ingresoAt` (cuándo entró a Powip), no `llegoAt` (fecha de la venta, que en Shopify puede ser anterior).
- **Mensajes:** con `toast` de `cod-v3/toastCod.ts`, no de `sonner`: abajo al centro, para no tapar la asesora ni la ✕ de la ficha; en el celular, arriba, para no tapar «Confirmar venta» (cubre el encabezado unos segundos). En la pantalla, «Pagado» suma lo que Finanzas todavía no validó y lo aclara.
- **Pestañas:** Bandeja (queda montada aunque no se vea: conserva los filtros y sigue avisando), Correcciones y Configuración (solo gestor). El número de Correcciones sale de `resumen.correcciones`.
- **Configuración:** `CodConfiguracion.tsx` y `CodConfig{Estados,Reglas,Promos}.tsx`, con las piezas de `CodAjustes.tsx`. Cada cambio se guarda solo con `useGuardarCod`, que refresca todo lo de Gestión COD. Solo el reparto y las reglas para confirmar cambian por tienda (`propias` = lo que la tienda tiene distinto; `null` = volver a la regla del negocio). DNI y dirección se muestran fijos: el despacho los exige.
- **Agregar productos (`CodBuscadorProductos.tsx`):** usa la grilla de Registrar venta (`ProductSearchMatrix`): un producto por tarjeta y color × talla adentro. Sin stock se agrega bajo pedido, igual que allá. Un cambio en esa grilla se ve en las dos pantallas.
- **Nombre visible:** «Gestión COD» (antes «Gestión CC»), también para las empresas que ven la pantalla clásica.
- **Promo del día en la ficha:** `CodFichaPromos.tsx`; el precio lo pone el backend a partir de `promoId`.
- **Ficha, oculto por ahora:** POWIP Link, registro en Shalom por API y recordatorio automático de pago.
- **Deploy:** después de ms-ventas T1 a T7 y de sus cuatro migraciones. Si sale antes, `cod/contexto` da 404 y se ve la clásica.
- **Reportes (T6): Movimientos, Cierre del día y Upsell** (`CodMovimientos`, `CodCierre`, `CodUpsell`; piezas en `CodPiezas.tsx`, fechas en `codPeriodos.ts`, Excel en `codExcel.ts`):
  - Los números vienen calculados de ms-ventas; la pantalla no suma ventas. Días de Lima, hasta 92 por consulta, refresco cada 60 s.
  - Toda barra por partes usa `BarraTramos`: número, leyenda con cantidad y `title`; el color nunca va solo.
  - Costos, publicidad y margen solo con `verCostos` (lo decide el servidor), también en el Excel. Si falta un costo o el gasto está en otra moneda, se muestra «—»: no se inventa un margen.
  - El gasto automático sale de `useAdvertisingSummaryV11`; lo escrito a mano viaja con `manual: true`. Sin poder leerlo no se guarda el cierre.
  - Lo regularizado (vendido fuera de Powip) se muestra aparte y no suma a las ventas.
- **Llamadas de Operaciones (T7):** `CodLlamadas.tsx` y `src/components/orders/PedirLlamadaDialog.tsx`.
  - Solo si `useLlamadasOpsActiva()` da activa: Configuración › Intentos, por empresa, apagada al inicio. Operaciones la pide desde Preparados («Pedir llamada al cliente») y Gestión COD la resuelve. No son leads ni suman a ningún reporte.
  - «Ver» abre `CustomerServiceModal` con `renderGestion`: el panel propio va primero en el resumen y el modal deja de ofrecer «Anular» (menú y selector de estado); anula solo el supervisor desde el panel.

## FEAT-43 T0 — cobro de Dinsides y totales de Ventas

- **Cobro de Dinsides:** la regla vive en `src/components/dinsides/dinsidesCharge.ts` y la usan el registro uno por uno y el masivo: saldo + envío si lo paga el cliente. Quién paga el envío se elige siempre (salvo que la venta ya traiga el envío en su total); «Ya pagado» solo aparece si no hay nada por cobrar; cobrar otro monto exige motivo. La tarifa sale al revisar. ms-integrations lo vuelve a revisar (422 `COBRO_NO_COINCIDE`).
- **`/ventas` con `totalsHidden`:** ms-ventas no manda montos al rol Ventas; la pantalla oculta las estadísticas y el cambio de estado de varios pedidos. No volver a pintar 0.00 en su lugar.
- **Peticiones de `/ventas`:** el resumen (tarjetas, pestañas, opciones de filtros) es lo más pesado de `business/list` y depende solo de tiendas y período. `useBusinessSalesPage` lo reutiliza 60 s y pide `includeSummary=false` al cambiar de página, pestaña, filtro o búsqueda; se renueva al cambiar una venta (`useInvalidateBusinessData`), el período, o al volver a entrar.
- **Varios pedidos a la vez:** un GET o PATCH por pedido va con `mapWithLimit` (`src/lib/mapWithLimit.ts`, de a 4), nunca con `Promise.all` sobre la lista entera. Al guardar, `keepGoing`.
- **Deploy:** después de ms-ventas y ms-integrations T0 (los campos nuevos los rechaza el servidor viejo).

## FEAT-43 T1 — Guías v2.3: pedidos que no salieron

- **Quién la ve:** las empresas de `GUIAS_V23_COMPANIES` (variable de ms-courier), leída con `useGuiasV23()` (`GET shipping-guides/contexto/v23`). Apagada, cargando o con error: la pantalla de siempre.
- **Dónde está:** `src/components/guides-v23/`, dentro de `GuideDetailsModal`, solo en guías APROBADAS de Shalom. Qué cuenta como pendiente lo decide `pendingOrders.ts` con la misma regla que la fila de Guías activas.
- **Reglas:** sin marcar, «Registrar en Shalom» toma todos los pendientes; quitar exige marcar; lo que ya salió no se toca aunque esté marcado. «Quitar» y el basurero usan `RemoveFromGuideDialog`: una sola petición con todos los pedidos. La guía que queda sin pedidos se anula (lo hace ms-courier).

## Notas de seguridad

- **2FA de las acciones con dinero del superadmin (FEAT-37 T5-8):** ms-subscription pide el header `X-Step-Up` (token de paso de 10 min que da ms-auth en `POST /api/v1/auth/admin/2fa/step-up`) en las rutas de `StepUpFilter.MONEY_ROUTES` cuando `MONEY_2FA_MODE=enforce`; sin él responde **403** `STEP_UP_REQUIRED` (nunca 401, así `axiosAuth` no renueva la sesión). El token vive solo en memoria (`src/lib/superadmin/tokenDePaso.ts`: nunca localStorage, sessionStorage ni cookie) y se borra al cerrar sesión. Toda llamada nueva a una ruta con dinero de ms-subscription suma `...argsDePaso()` (post/put) o `...configDePaso()` (delete) y corre dentro de `useAccion` o de `conTokenDePaso(intento, usePedirCodigo())`, que abre `StepUpDialog` y reintenta con el mismo requestId. Activar, códigos de respaldo y desactivar: `/superadmin/seguridad`; las tres piden además la **contraseña actual** (`type="password"`, `autocomplete="current-password"`, solo en el estado del formulario y se borra tras cada intento; 422 `INVALID_PASSWORD` no dice si falló la contraseña o el código). «Probar mi código» pide un token y lo deja en memoria. El token dura como mucho 15 minutos (ms-subscription rechaza uno más largo). El de las acciones con dinero (`aud: ms-subscription`) no sirve para el reset de la 2FA de otro superadmin en ms-auth: `resetearDosPasosDe` pide uno con `audience: "ms-auth"` y lo usa en esa sola llamada, sin guardarlo. Nunca loguear el secreto, los códigos, la contraseña ni el token.

- **Supabase sin anon key (FEAT-23 T16):** desde el 2026-11-27 el rol `anon` (y `authenticated`) no tiene permisos en el schema `public` de Supabase: cualquier lectura o escritura con la anon key da «permission denied». No crear clientes de Supabase en el navegador ni con la anon key. Las tablas del CRM viejo del superadmin (`leads`, `onboarding_progress`, `webhook_logs`, etc.) se tocan solo desde rutas de servidor con `createAdminClient` (`@/utils/supabase/admin`, service role, sin vuelta a la anon key), y el navegador las pide a `/api/superadmin/*` con el `Bearer` de la sesión. Si se crea una tabla nueva en `public`, nace sin permisos para `anon`: no dárselos.
- **OAuth de Shopify (FEAT-24 SEC):** conectar o volver a autorizar una tienda se pide con la sesión: `requestShopifyAuthUrl(shop)` (`src/services/shopifyStockService.ts`, `POST {NEXT_PUBLIC_API_INTEGRATIONS}/shopify/auth-url` con el token de un admin; ms-integrations firma la empresa y el usuario del token). Se navega solo si `isShopifyAuthorizeUrl(url, shop)` (`src/lib/shopifyStock.ts`) y con `goToExternalPage`. Nunca armar `/shopify/auth/<tienda>?companyId=` ni enlazar `/shopify/reauth/<tienda>`: eran sin sesión y se borran en el cierre de ms-integrations. `reauthorizeUrl` de `reauthorization-status` ya no se usa.
- **Rutas de Shopify con sesión (FEAT-24 SEC, sec5):** `GET /shopify/status/:companyId`, `POST /shopify/sync/:tienda`, `POST /shopify/sync` y `POST /shopify/confirm-sync/:tienda` de ms-integrations piden JWT: siempre con `axiosAuth`, nunca con `axios` pelado (la empresa de la ruta tiene que ser la del token; las tres de sincronizar, solo un administrador de la empresa de la tienda). Los rechazos se muestran con `parseShopifySyncError` (`src/lib/shopifyStock.ts`). `/configuracion/tiendas` (estado y los dos botones «Sincronizar») y el modal de sincronización inicial ya van con `axiosAuth`. Este cambio tiene que estar en producción ANTES de la rama de cierre de ms-integrations (`feat/feat24-sec2-integrations-cierre`), que deja de aceptar `status` y `sync/:tienda` sin token.
- **Rutas de Shalom con sesión (FEAT-24 SEC, sec6a):** ms-integrations cierra `/shalom/*` (antes anónimas): la empresa sale del token y nombrar otra (ruta, cuerpo o `companyId` de la query) responde 404. Toda llamada a `${NEXT_PUBLIC_API_INTEGRATIONS}/shalom/...` va con `axiosAuth`, nunca con `axios` pelado: `src/services/shalomService.ts` (manda el `Bearer` que recibe o, si no recibe uno, deja que `axiosAuth` ponga el de la sesión), y en `SendToShalomModal.tsx` la búsqueda de agencias (`/shalom/agencies/search/:q`) y la cotización (`/shalom/quote`), que salían sin token. Los PDF de Shalom (comprobante y rótulo) se piden como blob (`generateShalomTicketPdf` / `generateShalomLabelPdf`) y se abren o descargan con un object URL (`ShalomDocumentModal`, `ShalomPremiumTrackingModal`); nunca un enlace directo (`<a href>`, `window.open`) a `/shalom/ticket-pdf` o `/shalom/label`, que no puede llevar el header: por eso se borraron `getShalomTicketPdfUrl` y `getShalomLabelPdfUrl` (estaban importadas y sin uso). Compartir por WhatsApp manda el archivo (o el enlace público de seguimiento), no un enlace al PDF, así que no hace falta un enlace firmado. Este cambio tiene que estar en producción ANTES de la rama de cierre de ms-integrations (`feat/feat24-sec6a-integrations-cierre`).
- **Shopify, Aliclik y EVA solo para admin donde corresponde (FEAT-24 SEC, sec6b):** el callback de OAuth (`src/app/shopify/callback/page.tsx`) manda al modal de sincronización inicial la tienda de Powip VINCULADA a esa tienda de Shopify (`getShopifyStatus`, `store_id` de la misma `shop_url`); sin vínculo, el modal pide elegir entre `auth.company.stores` (con una sola, queda elegida). Nunca mandar `stores[0]`: ms-integrations usa la vinculada y, sin vínculo, exige una tienda de la empresa (404). «Sincronizar Shopify» de `/inventario` y `/productos` solo con `hasAdminAccess(auth?.user?.role)`. Aliclik y EVA (`/configuracion/integraciones/aliclik|eva`): cargar o actualizar credenciales, la tienda destino de Aliclik y las tarifas de EVA (`EvaShippingRatesSection`, prop `canEdit`) son solo de un admin (ms-integrations responde 403 al resto); quien no es admin ve el estado y un aviso. Al resto de Aliclik el `webhookSecret` le llega en null (no se arma la URL del webhook). Los vínculos de SKU de EVA y el envío de pedidos siguen para cualquier usuario de la empresa.
**Nota (FEAT-43 T4, Por recoger, Solicitudes y «Qué responder» — `src/components/guides-v23/`):** solo empresas con v2.3 (`useGuiasV23`); apagado, todo como antes.
- Guías suma las pestañas `por-recoger` y `solicitudes`; `AvisosGuias` va también en Operaciones › Pedidos. El detalle del pedido lleva `SolicitudesPedido`.
- Datos en `useGuiasT4.ts`: una consulta por dato, sin sondeo; tras una acción se invalidan `[SOLICITUDES_KEY]` y `["courier-liquidations"]`.
- Reglas sin pantalla en `solicitudes.ts` (`claveValida`, `yaSalio`, `faltaElegirAgencia`). La clave nunca va en mensajes, solicitudes ni avisos.
- Ventas: `?search=ORD-…` abre «Todas» y busca; con un solo resultado se despliega «Qué responder». La situación filtra en el servidor.
**Nota (FEAT-43 T5, dinero del repartidor):** Links repartidores y Entregas por validar piden los pedidos de todas las rutas visibles en una sola llamada (`listDeliveryRouteOrders`, hasta 50 links); los montos vienen calculados de ms-ventas, la pantalla no suma. Validar pagos muestra las rendiciones (`Rendiciones.tsx`) solo con `useGuiasV23`; apagado, igual que antes. «Abrir como repartidor» suma una apertura al contador del link.
**Nota (FEAT-48, nota de crédito y comisión de un pedido que volvió):** Powip avisa y propone el monto; una persona confirma.
- **Nota de crédito:** `useOrderCreditStatus` dice qué comprobante y qué nota tiene un pedido (`null` = no se sabe: se pregunta a mano). Retornos › Cerrados enlaza a `/facturacion?nota=<pedido>&queda=<lo que quedó en el negocio>`, que abre `NotaCreditoModal` con motivo y monto propuestos. Las notas usan `creditRows` de `useTaxDocuments` (incluye ventas ANULADAS); `rows` sigue siendo solo lo facturable.
- **Comisión:** `CompRetornos` en Equipo › Liquidación, solo para quien aprueba. Los montos vienen de ms-ventas. Deploy: después de ms-ventas.
