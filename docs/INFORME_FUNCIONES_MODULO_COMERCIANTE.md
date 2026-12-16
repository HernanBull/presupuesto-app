# Informe de Funciones del Módulo Comerciante (AxonMarket / AxonPOS)

Este documento resume todas las funciones activas del módulo comerciante implementadas en `src/modules/ecommerce/`.

---

## 1. Seguridad, Acceso y Control de Roles

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Guardia de Comerciante (`MerchantGuard`)** | `EcommerceRouter.jsx` | Valida que exista un `activeWorkspace` activo, cierra automáticamente sesiones de cliente para evitar conflictos, verifica el estado de suscripción VIP y redirige a `MerchantPlanExpiredView` si el plan expiró. |
| **Protección por PIN Maestro (`AdminGuard`)** | `EcommerceRouter.jsx` | Solicita un PIN administrativo de 4 dígitos al entrar a módulos sensibles (`/cash-master`, `/store-profile`, `/analytics`) y vuelve a bloquear al cambiar de ruta. |
| **Recuperación 2FA (Google Authenticator)** | `EcommerceRouter.jsx` | Permite configurar y verificar códigos TOTP de 6 dígitos (con QR y clave manual) para recuperar o cambiar el PIN Maestro olvidado. |
| **Modo Kiosco Cajero** | `EcommerceLayout.jsx` / `EcommerceRouter.jsx` | Aísla la sesión de cajeros (`CASHIER` / `axon_cashier_mode`), restringiendo su acceso exclusivamente a `/pos`, `/orders` y `/shifts`. |
| **Modo Kiosco Empacador (Picker)** | `EcommerceRouter.jsx` | Aísla la sesión de empacadores (`PICKER` / `axon_picker_mode`) restringiendo su acceso a `/picking` y `/picker`. |
| **Acceso Rápido a Caja por QR** | `QuickCashRegisterPage.jsx` (`/caja/:registerId`) | Permite abrir una caja registradora específica directamente mediante enlace o código QR. |

---

## 2. Panel Principal, Navegación y Alertas en Tiempo Real

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Layout y Navegación Unificada** | `EcommerceLayout.jsx` | Barra lateral con menús desplegables (`Ventas`, `Inventario`, `Clientes`), buscador rápido global (`Cmd+K` / `Ctrl+K`), indicador de cuota mensual de vitrina (`X/500`), alternancia de tema claro/oscuro y enlaces rápidos a POS y Vitrina. |
| **Alarma Sonora y Notificación Realtime de Pedidos** | `EcommerceLayout.jsx` | Escucha en tiempo real nuevos pedidos de vitrina por canales broadcast (`store-{id}-orders`, `picking-sync`) y Postgres (`ecommerce_orders_v2`), activando alarma sonora continua en bucle (`Plin-Plin`) y banner flotante con acceso directo a WhatsApp. |
| **Estadísticas / Dashboard** | `EcommerceDashboard.jsx` (`/dashboard`) | Panel principal con resumen operativo y métricas clave del comercio. |
| **Análisis del Período y Carritos Abandonados** | `AnalyticsManager.jsx` (`/analytics`, `/abandoned-carts`) | Reportes analíticos de rendimiento por período y seguimiento de carritos abandonados por clientes. |
| **Checklist de Puesta en Marcha** | `OnboardingChecklistPage.jsx` (`/setup`, `/puesta-en-marcha`) | Guía paso a paso con lista de verificación para configurar el comercio por primera vez. |
| **Menú Móvil "Más" y Compartir Vitrina** | `MerchantMorePage.jsx` (`/more`) | Hub centralizado con buscador de secciones, resumen del perfil y plan, copia/compartición del enlace oficial de la vitrina (Web Share API / WhatsApp) y cierre de sesión. |

---

## 3. Ventas, Punto de Venta (POS) y Caja Maestra

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **POS Kiosco / Mostrador** | `UnifiedPosPage.jsx` (`/pos`, `/credits`, `/migrations`) | Terminal de ventas en mostrador con catálogo visual por categorías/subcategorías, escáner de códigos por cámara (`CameraScannerModal`), gestión de créditos, audio POS y sincronización offline (`offlineSyncService`). |
| **Caja Maestra Consolidada y Turnos** | `MerchantCashMasterView.jsx` (`/cash-master`, `/caja-maestra`) | Control consolidado de ingresos en USD y Bolívares (bimonetario), apertura/cierre de turnos (`CashShiftModal`), control de gavetas, gastos de caja chica, Corte X y Cierre Z. |
| **Gestión de Órdenes y Devoluciones** | `OrdersManager.jsx` (`/orders`, `/returns`) | Administración de pedidos de vitrina y mostrador, flujo de estados, desglose de ítems en combos para picking y gestión de devoluciones. |
| **Estación de Picking / Empaque** | `OrderPreparation.jsx` (`/picking`, `/picker`) | Interfaz dedicada para preparar y empacar órdenes pendientes de despacho. |
| **Facturación y Libro SENIAT** | `FiscalSalesBookPage.jsx` (`/invoicing`, `/seniat`, `/fiscal-book`) | Registro de ventas fiscales, cálculo de IVA, notas de entrega y generación de reportes fiscales (`FiscalReportModal`). |

---

## 4. Inventario, Catálogo y Promociones

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Inventario General y Precios** | `InventoryManager.jsx` (`/inventory`, `/stock`, `/prices`, `/goods-receipt`) | Control de existencias, actualización de precios y registro de recepción de mercancía. |
| **Productos, Categorías y Combos** | `ProductsManager.jsx` (`/products`, `/combos`, `/categories`) | Creación y edición de productos (`UnifiedProductForm`), carga de múltiples imágenes (`MultiImageUploader`), organización de departamentos/subcategorías y armado de combos/kits (`ComboBuilderModal`). |
| **Ofertas Flash** | `OffersManager.jsx` (`/offers`) | Configuración de descuentos por tiempo limitado, precios tachados, etiquetas promocionales y temporizador (`FlashOfferCountdown`). |
| **Promociones y Descuentos** | `PromotionsManager.jsx` | Administración de reglas y campañas promocionales de tienda. |

---

## 5. Vitrina Digital, Publicaciones y Configuración

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Anuncios, Publicaciones y Estados** | `MerchantSocialFeedPage.jsx` (`/social-feed`, `/news`) | Creación y gestión de publicaciones, carruseles de fotos, anuncios y estados/historias visibles en la vitrina del comerciante. |
| **Previsualización de Vitrina (Modo Admin)** | `PublicStore.jsx` (`/:slug`, `/tienda/:slug`, `/vitrina/:slug`, `/store/:slug`) | Vista pública de la tienda online con barra superior exclusiva para el administrador que permite ajustar el color de la vitrina y volver al panel. |
| **Perfil de Tienda y Configuración** | `StoreProfileManager.jsx` (`/store-profile`) | Edición de datos comerciales, nombre, slug, logotipo y datos de contacto del negocio. |
| **Personalización de Vitrina** | `StorefrontSettings.jsx` (`/storefront`) | Ajustes visuales y de apariencia de la vitrina digital. |
| **Configuración de Carrito** | `CartSettings.jsx` (`/cart-settings`) | Reglas y opciones del carrito de compras en la vitrina. |
| **Sucursales y Geolocalización** | `StoreLocationManager.jsx` (`/location`) | Administración de ubicación física de la tienda y coordenadas en mapa. |

---

## 6. Clientes, Comunicación y Notificaciones

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Clientes y CRM** | `CustomersManager.jsx` (`/customers`, `/leads`, `/audiences`) | Directorio de clientes, gestión de leads y segmentación de audiencias. |
| **Chat y Soporte de Clientes** | `SupportManager.jsx` (`/support`) | Bandeja de atención en vivo, mensajes y resolución de disputas con compradores. |
| **Moderación de Reseñas** | `ReviewsManager.jsx` (`/reviews`) | Revisión y aprobación de calificaciones y comentarios dejados por clientes en la vitrina. |
| **Centro de Notificaciones** | `NotificationsManager.jsx` (`/notifications`) | Historial y gestión de alertas de stock, pedidos y avisos del sistema. |

---

## 7. Administración Avanzada, Personal, Respaldos y Suscripción

| Función | Ruta / Componente | Resumen |
| :--- | :--- | :--- |
| **Personal, Usuarios y Permisos** | `UserManagementModal.jsx` (desde sidebar o `/more`) | Gestión de empleados, asignación de roles, PINes táctiles, configuración de 21 permisos de seguridad y administración de cajas registradoras. |
| **Centro de Respaldos (`.axonbak`)** | `BackupManagerModal.jsx` (desde sidebar o `/more`) | Exportación e importación de copias de seguridad locales y en la nube para restaurar la información del comercio. |
| **Postulaciones & CV (Trabaja con Nosotros)** | `EcommerceLayout.jsx` / `MerchantMorePage.jsx` | Recepción de candidatos desde la vitrina, visualización/descarga de currículums en PDF, contacto directo por WhatsApp y eliminación de postulaciones. |
| **Suscripción VIP y Pagos** | `MerchantSubscriptionPage.jsx` (`/subscription`, `/plan-vip`) + `SubscriptionPaymentModal.jsx` | Visualización de vigencia del Plan VIP o prueba gratuita de 7 días, medidor mensual de pedidos en vitrina (hasta 500 incluidos + tarifa por exceso) y reporte de pago móvil BNC. |

