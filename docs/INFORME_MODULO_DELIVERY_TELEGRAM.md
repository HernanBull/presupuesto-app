# Informe del Módulo de Delivery y Bot de Telegram (`DeliveryAxonbot`)

Este documento resume todas las funciones del sistema de logística y despacho de delivery conectado al bot de Telegram (`server/telegramBot.js`), los endpoints del servidor (`server/index.js`), el panel de flota (`DeliveryFleetDashboard.jsx`) y la integración con órdenes de vitrina (`ecommerce_orders_v2`).

---

## 1. Motor del Bot de Telegram (`server/telegramBot.js`)

| Función | Comando / Mecanismo | Resumen |
| :--- | :--- | :--- |
| **Motor de Polling y Teclado Persistente** | `startTelegramEngine` / `MENU_KEYBOARD` | Mantiene escucha continua (`getUpdates`) cada 2 segundos y muestra un teclado rápido al repartidor (`Disponible`, `Ocupado`, `Descansando`, `Falla/Accidente`, `Mi Perfil`, `Ayuda`). |
| **Barrera de Seguridad por Grupo Maestro (Whitelist)** | `isUserInGroup` / `delivery_master_group_id` | Verifica en chats privados que el usuario pertenezca al grupo oficial de repartidores configurado en `platform_settings`; en grupos, ignora cualquier chat distinto al grupo maestro. También bloquea repartidores marcados como `banned`. |
| **Obtención de ID de Chat/Grupo** | `/id_admin_axon` | Devuelve el `chatId` actual para facilitar la configuración del grupo maestro en SuperAdmin. |
| **Registro Guiado de Repartidores** | `/registrar` | Flujo conversacional paso a paso que solicita nombre completo, teléfono, modelo de vehículo y agencia de delivery; genera un código único (`REP-XXXX`) y guarda al conductor en `delivery_drivers`. |
| **Gestión de Estado del Repartidor** | `/estado` (`disponible`, `ocupado`, `accidentado`, `descansando`) | Actualiza la disponibilidad del repartidor en `delivery_drivers` mediante comando o botón del teclado interactivo. |
| **Perfil de Repartidor y Ayuda** | `/perfil`, `/mis_viajes`, `/ayuda` | Muestra ficha del repartidor (nombre, código de agencia, vehículo y placa) y el menú de reglas operativas de la agencia. |
| **Aceptación de Viajes con Bloqueo Único** | `/start accept_<orderId>` | Valida que el viaje exista en `delivery_pending_trips`, que el repartidor esté registrado, `disponible` y sin otro viaje activo en `delivery_active_trips`. Mueve el pedido a viajes activos y actualiza en vivo `ecommerce_orders_v2` (`status: 'Enviado'`, datos del motorizado y `delivery_telegram_status: 'assigned'`). |
| **Despacho Privado Seguro (2 Pasos + GPS + PINs)** | Mensaje privado tras aceptar | Envía al repartidor por privado los datos sensibles ocultos del grupo: **Paso 1 (Recogida en tienda)** con dirección, teléfono, enlace GPS de Google Maps y **Código de Retiro**; **Paso 2 (Entrega al cliente)** con nombre, teléfono, dirección, enlace GPS y **PIN secreto de 6 dígitos**. |
| **Confirmación Dual de Entrega** | `/start complete_<orderId>` | Marca `driver_confirmed = 1` en `ecommerce_orders_v2`. Si el cliente también confirmó (`customer_confirmed === 1`), cierra el viaje en `delivery_active_trips`, pasa el pedido a `Entregado`, notifica al grupo maestro y emite `delivery_completed` por Socket.IO. |
| **Aborto de Viaje por Emergencia y Reasignación** | `/start cancel_<orderId>` y `/start abort_<orderId>_<motivo>` | Presenta motivos (`Falla mecánica`, `Cliente no responde`, `Accidente`, `Otro motivo`), elimina el viaje activo, lo reingresa en `delivery_pending_trips`, limpia al conductor en `ecommerce_orders_v2` (`delivery_telegram_status: 'aborted'`), reenvía alerta de **alta prioridad** al grupo maestro y emite `delivery_cancelled`. |
| **Monitor de Retrasos (Timeouts > 45 min)** | Temporizador cada 5 min | Revisa `delivery_active_trips`; si un viaje supera los 45 minutos sin completarse, envía alerta automática tanto al grupo maestro como al conductor involucrado. |

---

## 2. Endpoints Backend y Sincronización (`server/index.js`)

| Función | Endpoint / Evento | Resumen |
| :--- | :--- | :--- |
| **Publicación de Nuevo Viaje al Grupo** | `POST /api/delivery/telegram/send` | Genera/valida el PIN de entrega de 6 dígitos, publica la oferta del viaje en el grupo maestro (solo zona, tipo de paquete, productos, peso/cantidad y link GPS de zona, protegiendo teléfono y dirección exacta), agrega botones `Aceptar Viaje` y `Ver Mapa de la Zona`, y registra la orden en `delivery_pending_trips`. |
| **Confirmación desde App del Cliente** | `PUT` orden (`customer_confirmed`) | Cuando el cliente confirma recepción en la app y `driver_confirmed === 1`, completa automáticamente la orden, avisa al repartidor por Telegram, elimina el registro de `delivery_active_trips` y emite `delivery_completed`. |
| **Configuración del Grupo Maestro (SuperAdmin)** | `GET/PUT /api/superadmin/settings` | Lee y actualiza `delivery_master_group_id` en `platform_settings` (protegido por `requireSuperAdmin`). |
| **Administración de Conductores (SuperAdmin)** | `GET /api/superadmin/drivers`, `PUT .../status`, `DELETE .../drivers/:id` | Lista repartidores registrados, permite suspender/reactivar (`banned`) o eliminar conductores de `delivery_drivers`. |

---

## 3. Panel de Flota en Tiempo Real y Vistas Conectadas

| Función | Archivo / Módulo | Resumen |
| :--- | :--- | :--- |
| **Dashboard de Flota en Vivo** | `src/modules/superadmin/pages/DeliveryFleetDashboard.jsx` | Escucha cambios en tiempo real (Supabase Realtime) sobre `delivery_drivers` y `delivery_active_trips`, muestra temporizadores por minuto de viajes en curso, permite cambiar el estado de conductores, abortar viajes devolviéndolos a pendientes y eliminar repartidores. |
| **Despacho y Seguimiento en Comercio / Picking** | `OrdersManager.jsx` y `OrderPreparation.jsx` | Permite al comercio/empacador despachar pedidos hacia Telegram, verificar el código de retiro en tienda y visualizar en vivo el motorizado asignado, su estado (`assigned` / `aborted`) y el motivo de cancelación si ocurriera. |
| **Confirmación y PIN en Cliente** | `PublicStore.jsx` / `CustomerProfile.jsx` | Muestra al cliente el PIN de entrega (`delivery_pin`) y le permite confirmar la recepción (`customer_confirmed`) para cerrar la entrega junto con el repartidor. |

