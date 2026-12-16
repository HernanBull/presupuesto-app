import fetch from 'node-fetch'; // Polyfill or use global fetch if Node 18+

let globalOffset = 0;
let isEngineRunning = false;
const botState = {};
const alertedTrips = new Set();

const MENU_KEYBOARD = {
  keyboard: [
    [{ text: "🟢 Disponible" }, { text: "🔴 Ocupado" }],
    [{ text: "💤 Descansando" }, { text: "🚑 Falla/Accidente" }],
    [{ text: "👤 Mi Perfil" }, { text: "🛠️ Ayuda" }]
  ],
  resize_keyboard: true,
  is_persistent: true
};

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.VITE_TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_BOT_USERNAME = process.env.VITE_TELEGRAM_BOT_USERNAME || 'DeliveryAxonbot';

export const sendMessageToChat = async (chatId, text, replyMarkup = undefined) => {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: replyMarkup })
    });
    return await res.json();
  } catch (e) {
    console.error("Error enviando mensaje Telegram:", e);
    return { ok: false };
  }
};

export const isUserInGroup = async (userId, groupId) => {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember?chat_id=${groupId}&user_id=${userId}`);
    const data = await res.json();
    if (data.ok && data.result) {
      const status = data.result.status;
      return ['creator', 'administrator', 'member', 'restricted'].includes(status);
    }
    return false;
  } catch (e) {
    console.error("Error verificando membresía de grupo:", e);
    return false;
  }
};

export const startTelegramEngine = (supabase, io) => {
  if (isEngineRunning) return;
  if (!TELEGRAM_BOT_TOKEN) {
    console.warn("⚠️ TELEGRAM_BOT_TOKEN no configurado en variables de entorno. Motor de Telegram en espera.");
    return;
  }
  isEngineRunning = true;
  console.log("🚀 Motor de Telegram iniciado en el backend.");

  // --- Límite de Tiempo de Entrega (Timeouts) ---
  setInterval(async () => {
    try {
      const { data: activeTrips } = await supabase.from('delivery_active_trips').select('*');
      if (activeTrips) {
        const now = new Date();
        for (const trip of activeTrips) {
          const startTime = new Date(trip.start_time);
          const diffMinutes = (now.getTime() - startTime.getTime()) / (1000 * 60);
          if (diffMinutes > 45 && !alertedTrips.has(trip.order_id)) {
            alertedTrips.add(trip.order_id);
            // Avisar al grupo maestro
            const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
            if (setting && setting.value) {
              await sendMessageToChat(setting.value, `⏱️ <b>¡ALERTA DE RETRASO!</b> ⏱️\nEl pedido <b>#${trip.order_id}</b> lleva más de 45 minutos en curso.\nConductor ID: <code>${trip.driver_id}</code>`);
            }
            // Avisar al conductor
            await sendMessageToChat(trip.driver_id, `⚠️ <b>ATENCIÓN</b>\nTu pedido <b>#${trip.order_id}</b> lleva más de 45 minutos en curso. ¿Todo está bien?\nRecuerda marcarlo como entregado al finalizar o abortar si tuviste un problema grave.`);
          }
        }
      }
    } catch (e) {
      console.error("Error en timeout de viajes:", e);
    }
  }, 60000 * 5); // Chequear cada 5 minutos

  const poll = async () => {
    if (!isEngineRunning) return;
    try {
      const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getUpdates?offset=${globalOffset}&timeout=20`);
      const data = await res.json();

      if (data.ok && data.result.length > 0) {
        for (const update of data.result) {
          globalOffset = update.update_id + 1;
          let text = update.message?.text || '';
          const chatId = update.message?.chat?.id?.toString();
          const driverName = update.message?.from?.first_name || "Conductor";

          // --- MAPEO DEL TECLADO INTERACTIVO ---
          if (text === "🟢 Disponible") text = "/estado disponible";
          if (text === "🔴 Ocupado") text = "/estado ocupado";
          if (text === "💤 Descansando") text = "/estado descansando";
          if (text === "🚑 Falla/Accidente") text = "/estado accidentado";
          if (text === "👤 Mi Perfil") text = "/perfil";
          if (text === "🛠️ Ayuda") text = "/ayuda";

          if (!chatId) continue;

          const userId = update.message?.from?.id;

          // --- BARRERA DE SEGURIDAD: Validación de Membresía (Whitelist) ---
          // Si es un chat privado, verificamos que el usuario esté en el grupo maestro
          if (userId && !chatId.startsWith('-')) {
            const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
            const masterGroupId = setting ? setting.value : null;

            if (masterGroupId) {
              const inGroup = await isUserInGroup(userId, masterGroupId);
              if (!inGroup) {
                if (text.startsWith('/')) {
                  await sendMessageToChat(chatId, "⛔ <b>Acceso Denegado</b>\n\nDebes pertenecer al grupo oficial de repartidores para usar este bot.");
                }
                continue; // Ignorar y bloquear
              }
            }
          }

          // Driver from DB
          let { data: driverData } = await supabase.from('delivery_drivers').select('*').eq('id', chatId).single();

          if (driverData && driverData.banned) {
            if (text.startsWith('/')) {
              await sendMessageToChat(chatId, "⛔ <b>ACCESO DENEGADO</b>\n\nEstás suspendido de la agencia y no puedes interactuar con el bot ni tomar viajes.");
            }
            continue;
          }

          if (text === '/id_admin_axon') {
            await sendMessageToChat(chatId, `🛡️ El ID de este chat/grupo es: <code>${chatId}</code>`);
            continue;
          }

          // --- BARRERA DE SEGURIDAD: Grupos no autorizados ---
          // Si el bot está en un grupo (chatId negativo) que no es el oficial configurado, ignorar comandos.
          if (chatId.startsWith('-')) {
            const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
            if (!setting || setting.value !== chatId) {
              continue; // Ignora silenciosamente para evitar que el bot responda a intrusos en grupos al azar
            }
          }

          if (text === '/ayuda') {
            const helpText = `🛠️ <b>MENÚ DE AYUDA DE REPARTIDORES</b> 🛠️\n\nUsa los botones del teclado en la parte inferior para cambiar de estado rápidamente.\n\n🔹 <b>/registrar</b> - Llena tus datos para poder trabajar.\n🔹 <b>/perfil</b> - Revisa tus estadísticas y viajes completados.\n🔹 <b>/estado [disponible|ocupado|accidentado|descansando]</b> - Cambia tu estado.\n🔹 <b>/ayuda</b> - Muestra este mensaje.\n\n📌 <b>REGLAS DE LA AGENCIA:</b>\n1️⃣ Cuando el bot envíe un viaje al grupo, presiona "Aceptar Viaje".\n2️⃣ Debes estar "disponible" para aceptarlo.\n3️⃣ El bot te enviará por privado la dirección exacta del cliente.\n4️⃣ Al entregar el pedido pídele al cliente el <b>PIN de Seguridad</b>.\n5️⃣ Presiona "Marcar como Entregado".\n6️⃣ 🚨 <b>IMPORTANTE:</b> Si te accidentas, usa el botón rojo "Abortar Viaje".`;
            await sendMessageToChat(chatId, helpText, MENU_KEYBOARD);
            continue;
          }

          if (text.startsWith('/estado')) {
            const statusMatch = text.replace('/estado', '').trim().toLowerCase();
            const validStatuses = ['disponible', 'ocupado', 'accidentado', 'descansando'];
            
            if (!driverData) {
              await sendMessageToChat(chatId, "⚠️ Aún no estás registrado. Escribe /registrar para comenzar.");
              continue;
            }

            if (validStatuses.includes(statusMatch)) {
              const { error } = await supabase.from('delivery_drivers').update({ status: statusMatch }).eq('id', chatId);
              if (error) {
                console.error("Error al actualizar estado:", error);
                await sendMessageToChat(chatId, `❌ Hubo un error al actualizar tu estado. Asegúrate de que la base de datos esté configurada correctamente.`);
              } else {
                const emoji = statusMatch === 'disponible' ? '🟢' : statusMatch === 'ocupado' ? '🔴' : statusMatch === 'accidentado' ? '🚑' : '💤';
                await sendMessageToChat(chatId, `${emoji} Tu estado ha sido actualizado a: <b>${statusMatch.toUpperCase()}</b>`);
              }
            } else {
              await sendMessageToChat(chatId, `⚠️ Estado no válido. Usa uno de los siguientes:\n<code>/estado disponible</code>\n<code>/estado ocupado</code>\n<code>/estado accidentado</code>\n<code>/estado descansando</code>`);
            }
            continue;
          }

          if (text === '/perfil' || text === '/mis_viajes') {
            if (!driverData) {
              await sendMessageToChat(chatId, "⚠️ Aún no estás registrado. Escribe /registrar para comenzar.");
              continue;
            }

            // Mis viajes (Orders where status = Entregado and driver is this one)
            // But we don't have driver_id in ecommerce_orders_v2, so let's just show 0 or query active trips
            const completedCount = 0; // Se puede mejorar si se guarda el driver_id en orders
            const perfilText = `👤 <b>TU PERFIL DE REPARTIDOR</b>\n\n📛 <b>Nombre:</b> ${driverData.name}\n🆔 <b>ID Agencia:</b> ${driverData.driver_code}\n🏍️ <b>Vehículo:</b> ${driverData.moto}\n🏷️ <b>Placa:</b> ${driverData.placa}\n\n✅ <b>Viajes Completados Totales:</b> ${completedCount}\n\n¡Sigue así, buen trabajo! 🚀`;
            await sendMessageToChat(chatId, perfilText);
            continue;
          }

          // Registration logic
          if (text === '/registrar') {
            if (driverData && driverData.name) {
              await sendMessageToChat(chatId, `⚠️ <b>Ya estás registrado</b> en el sistema.\n\n👤 <b>Nombre:</b> ${driverData.name}\n🆔 <b>ID Repartidor:</b> ${driverData.driver_code}\n\nUsa el teclado interactivo para gestionar tu estado.`, MENU_KEYBOARD);
            } else {
              botState[chatId] = { step: 'WAITING_NAME' };
              await sendMessageToChat(chatId, "¡Hola! Bienvenido al proceso de registro de repartidores. 🛵\n\nPor favor, ingresa tu <b>Nombre Completo</b>:");
            }
          } else
          if (botState[chatId] && !text.startsWith('/start')) {
            const state = botState[chatId];
            if (state.step === 'WAITING_NAME') {
              state.fullName = text;state.step = 'WAITING_PHONE';
              await sendMessageToChat(chatId, `Perfecto, ${text}. Ahora, por favor ingresa tu <b>Número de Teléfono</b> (Ej. 0414-1234567):`);
            } else
            if (state.step === 'WAITING_PHONE') {
              state.telefono = text;state.step = 'WAITING_MOTO';
              await sendMessageToChat(chatId, "¡Entendido! Ahora dime, ¿Qué <b>Modelo de Vehículo</b> conduces? (Ej. Bera SBR)");
            } else
            if (state.step === 'WAITING_MOTO') {
              state.moto = text;state.step = 'WAITING_AGENCY';
              await sendMessageToChat(chatId, "Excelente. Por último, ¿A qué <b>Agencia de Delivery</b> perteneces? (Ej. MotoYa, Independiente, etc):");
            } else
            if (state.step === 'WAITING_AGENCY') {
              state.agencia = text;
              const driverCode = 'REP-' + Math.floor(1000 + Math.random() * 9000);

              if (!driverData) {
                await supabase.from('delivery_drivers').insert([{ id: chatId, driver_code: driverCode, name: state.fullName, cedula: '', telefono: state.telefono, age: '', moto: state.moto, placa: '', agencia: state.agencia }]);

              } else {
                await supabase.from('delivery_drivers').update({ driver_code: driverCode, name: state.fullName, telefono: state.telefono, moto: state.moto, agencia: state.agencia }).eq('id', chatId);

              }
              delete botState[chatId];
              await sendMessageToChat(chatId, `✅ <b>¡Felicidades!</b> Tus datos han sido registrados exitosamente. Ya puedes empezar a aceptar viajes.\n\nTu ID único de repartidor es: <b>${driverCode}</b>\n\n👇 <b>Usa el teclado de abajo para actualizar tu estado.</b>`, MENU_KEYBOARD);
            }
          } else
          if (text === '/start') {
            await sendMessageToChat(chatId, "👋 ¡Hola! Bienvenido al bot de Delivery. Si deseas tomar un viaje, asegúrate de presionar el botón 'Aceptar Viaje' en el grupo de notificaciones. Si eres nuevo, escribe /registrar para comenzar.\n\n👇 Usa el menú de abajo para gestionar tu estado.", MENU_KEYBOARD);
          } else
          if (text.startsWith('/start accept_')) {
            const orderId = text.replace('/start accept_', '').trim();
            let { data: pendingOrder } = await supabase.from('delivery_pending_trips').select('*').eq('order_id', orderId).maybeSingle();

            // Fallback: si no está en delivery_pending_trips, verificar directamente en ecommerce_orders_v2
            if (!pendingOrder) {
              const { data: activeAlready } = await supabase.from('delivery_active_trips').select('order_id').eq('order_id', orderId).maybeSingle();
              if (!activeAlready) {
                const { data: ordFallback } = await supabase
                  .from('ecommerce_orders_v2')
                  .select('*')
                  .eq('id', orderId)
                  .maybeSingle();
                if (ordFallback && !ordFallback.delivery_driver_id && !['entregado', 'cancelado', 'rechazado'].includes(String(ordFallback.status || '').toLowerCase())) {
                  const shipInfo = typeof ordFallback.shipping_info === 'string' ? JSON.parse(ordFallback.shipping_info || '{}') : (ordFallback.shipping_info || {});
                  pendingOrder = {
                    order_id: ordFallback.id,
                    workspace_id: ordFallback.workspace_id,
                    delivery_pin: ordFallback.delivery_pin,
                    customer_data: {
                      name: ordFallback.customer || 'Cliente',
                      phone: ordFallback.paymentdetails?.phone || '',
                      address: ordFallback.address || '',
                      location: shipInfo.location || null,
                      maps_url: shipInfo.maps_url || null,
                      pickupInfo: {
                        name: ordFallback.pickup_store_name || 'Tienda AxonPOS',
                        address: ordFallback.pickup_address || 'Mostrador Principal',
                        phone: ordFallback.pickup_phone || '',
                        pickup_pin: shipInfo.pickup_pin || null
                      }
                    }
                  };
                }
              }
            }

            if (!pendingOrder) {
              await sendMessageToChat(chatId, "❌ Este viaje ya no está disponible o ya fue tomado.");
              continue;
            }

            if (!driverData || !driverData.name) {
              await sendMessageToChat(chatId, `❌ No puedes aceptar el viaje porque no estás registrado. Usa el comando /registrar primero.`);
              continue;
            }

            // Verificar estado del repartidor
            if (driverData.status !== 'disponible') {
              await sendMessageToChat(chatId, `❌ No puedes aceptar el viaje porque tu estado actual es <b>${driverData.status ? driverData.status.toUpperCase() : 'DESCONOCIDO (Usa /estado disponible)'}</b>.\nCambia tu estado usando: <code>/estado disponible</code>`);
              continue;
            }

            // --- REGLA ESTRICTA: Un solo pedido activo por repartidor ---
            const { data: activeTrips } = await supabase.from('delivery_active_trips').select('*').eq('driver_id', chatId);
            if (activeTrips && activeTrips.length > 0) {
              await sendMessageToChat(chatId, `⚠️ <b>ACCIÓN DENEGADA</b>\n\nActualmente tienes un viaje en curso (Pedido <b>#${activeTrips[0].order_id}</b>).\n\nDebes marcarlo como entregado o abortarlo antes de poder tomar un nuevo pedido.`);
              continue;
            }

            const customerData = typeof pendingOrder.customer_data === 'string' ? JSON.parse(pendingOrder.customer_data) : (pendingOrder.customer_data || {});
            let pickup = customerData.pickupInfo ? { ...customerData.pickupInfo } : {};
            let orderWsId = pendingOrder.workspace_id || null;
            let ordDeliveryPin = pendingOrder.delivery_pin || customerData.deliveryPin || null;
            let ordPickupPin = pickup.pickup_pin || customerData.pickupPin || null;

            // Consultar ecommerce_orders_v2 para enriquecer cualquier dato faltante
            try {
              const { data: ord } = await supabase.from('ecommerce_orders_v2')
                .select('workspace_id, pickup_store_name, pickup_address, pickup_phone, delivery_pin, shipping_info')
                .eq('id', orderId)
                .maybeSingle();
              if (ord) {
                if (!orderWsId && ord.workspace_id) orderWsId = ord.workspace_id;
                if (!ordDeliveryPin && ord.delivery_pin) ordDeliveryPin = ord.delivery_pin;
                if (!pickup.name && ord.pickup_store_name) pickup.name = ord.pickup_store_name;
                if ((!pickup.address || pickup.address === 'Mostrador Principal') && ord.pickup_address) pickup.address = ord.pickup_address;
                if (!pickup.phone && ord.pickup_phone) pickup.phone = ord.pickup_phone;
                if (!ordPickupPin) {
                  const ordShipping = typeof ord.shipping_info === 'string' ? JSON.parse(ord.shipping_info) : ord.shipping_info;
                  if (ordShipping?.pickup_pin) ordPickupPin = ordShipping.pickup_pin;
                }
              }
            } catch (e) {
              console.warn("Error consultando ecommerce_orders_v2 en accept:", e);
            }

            // Fallback de workspace si aún no lo tenemos
            if (!orderWsId) {
              try {
                const { data: defaultWs } = await supabase.from('workspaces').select('id').limit(1).maybeSingle();
                if (defaultWs) orderWsId = defaultWs.id;
              } catch (e) {}
            }

            // Enriquecer datos de tienda física desde workspaces
            if (orderWsId && (!pickup.name || pickup.name === 'Tienda AxonPOS' || !pickup.address || pickup.address === 'Mostrador Principal' || !pickup.location)) {
              try {
                const { data: ws } = await supabase.from('workspaces').select('name, map_address, latitude, longitude, config').eq('id', orderWsId).maybeSingle();
                if (ws) {
                  if (!pickup.name || pickup.name === 'Tienda AxonPOS') {
                    pickup.name = ws.config?.expediente?.storeName || ws.config?.expediente?.razonSocial || ws.name || 'Tienda AxonPOS';
                  }
                  if (!pickup.address || pickup.address === 'Mostrador Principal') {
                    pickup.address = ws.map_address || ws.config?.location?.address || ws.config?.address || ws.config?.expediente?.address || 'Mostrador Principal';
                  }
                  if (!pickup.phone) {
                    pickup.phone = ws.config?.expediente?.phone || ws.config?.expediente?.whatsapp || ws.config?.contact?.phone || '';
                  }
                  if (!pickup.location) {
                    const lat = ws.latitude || ws.config?.location?.lat || ws.config?.expediente?.gps?.lat;
                    const lng = ws.longitude || ws.config?.location?.lng || ws.config?.expediente?.gps?.lng;
                    if (lat && lng) {
                      pickup.location = { lat: Number(lat), lng: Number(lng) };
                      pickup.maps_url = `https://maps.google.com/?q=${lat},${lng}`;
                    }
                  }
                }
              } catch (e) {
                console.warn("Error consultando workspace en accept:", e);
              }
            }

            if (!ordDeliveryPin) ordDeliveryPin = '123456';
            if (!ordPickupPin) ordPickupPin = '654321';
            pickup.pickup_pin = ordPickupPin;

            // Move to active
            await supabase.from('delivery_pending_trips').delete().eq('order_id', orderId);
            await supabase.from('delivery_active_trips').insert([{ 
              order_id: orderId, 
              workspace_id: orderWsId,
              driver_id: chatId, 
              driver_name: driverData.name || driverName,
              driver_phone: driverData.telefono || 'Sin teléfono',
              driver_moto: `${driverData.moto || 'Moto'} (${driverData.placa || 'Sin placa'})`,
              pin: ordDeliveryPin, 
              customer_name: customerData.name, 
              customer_data: JSON.stringify({ ...customerData, pickupInfo: pickup, pickupPin: ordPickupPin, deliveryPin: ordDeliveryPin }), 
              start_time: new Date().toISOString() 
            }]);

            // Actualizar de inmediato ecommerce_orders_v2 para que AxonPOS lo reciba en vivo por WebSocket
            try {
              await supabase.from('ecommerce_orders_v2').update({
                status: 'Enviado',
                delivery_driver_id: chatId.toString(),
                delivery_driver_name: driverData.name || driverName,
                delivery_driver_phone: driverData.telefono || 'Sin teléfono',
                delivery_driver_moto: `${driverData.moto || 'Moto'} (${driverData.placa || 'Sin placa'})`,
                delivery_driver_code: driverData.driver_code || 'REP',
                delivery_telegram_status: 'assigned',
                delivery_pin: ordDeliveryPin,
                pickup_store_name: pickup.name || 'Tienda AxonPOS',
                pickup_address: pickup.address || 'Mostrador Principal',
                pickup_phone: pickup.phone || null
              }).eq('id', orderId);
            } catch (err) {
              console.error("Error actualizando conductor en ecommerce_orders_v2:", err);
            }

            const storeMapsUrl = pickup?.maps_url || (pickup?.location?.lat ? `https://maps.google.com/?q=${pickup.location.lat},${pickup.location.lng}` : null);
            const storeGpsText = storeMapsUrl ? `\n🗺️ <b>Navegación Tienda:</b> ${storeMapsUrl}` : '';
            const storePhoneText = pickup?.phone ? `\n📞 <b>Teléfono Tienda:</b> ${pickup.phone}` : '';

            let customerMapsUrl = customerData.maps_url || null;
            if (!customerMapsUrl && customerData.location && typeof customerData.location === 'object' && customerData.location.lat && customerData.location.lng) {
              customerMapsUrl = `https://maps.google.com/?q=${customerData.location.lat},${customerData.location.lng}`;
            }
            const customerGpsText = customerMapsUrl ? `\n🗺️ <b>Navegación Cliente:</b> ${customerMapsUrl}` : '';

            const privateMessage = `✅ <b>¡VIAJE ACEPTADO CON ÉXITO!</b> ✅
🆔 <b>Pedido:</b> #${orderId}

══════════════════════
🏪 <b>PASO 1: RECOGIDA EN TIENDA</b>
🏢 <b>Tienda:</b> ${pickup?.name || 'Tienda AxonPOS'}
📍 <b>Dirección Local:</b>
<code>${pickup?.address || 'Mostrador Principal'}</code>${storePhoneText}${storeGpsText}

🔑 <b>CÓDIGO DE RETIRO EN TIENDA:</b>
👉 <code>${ordPickupPin}</code> 👈
<i>(Dicta este código al personal de la tienda para que verifiquen tu asignación y te entreguen el paquete)</i>
══════════════════════

🏠 <b>PASO 2: ENTREGA AL CLIENTE</b>
👤 <b>Cliente:</b> ${customerData.name}
📱 <b>Teléfono:</b> ${customerData.phone}
📍 <b>Dirección de Entrega:</b>
<code>${customerData.address}</code>${customerGpsText}

🔐 <b>PIN SECRETO DE ENTREGA:</b>
👉 <code>${ordDeliveryPin}</code> 👈
<i>(Solicítale este código de 6 dígitos al cliente en mano para validar la entrega)</i>
══════════════════════`;

            const replyButtons = [
              [{ text: "✅ Marcar como Entregado", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=complete_${orderId}` }]
            ];
            const navRow = [];
            if (storeMapsUrl) navRow.push({ text: "🏬 Navegar a Tienda", url: storeMapsUrl });
            if (customerMapsUrl) navRow.push({ text: "🏠 Navegar a Cliente", url: customerMapsUrl });
            if (navRow.length > 0) replyButtons.push(navRow);
            replyButtons.push([{ text: "🚨 Abortar Viaje (Emergencia)", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=cancel_${orderId}` }]);

            const replyMarkup = { inline_keyboard: replyButtons };
            await sendMessageToChat(chatId, privateMessage, replyMarkup);

            // Avisar al grupo maestro
            const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
            const masterChatId = setting ? setting.value : null;
            if (masterChatId) {
              await sendMessageToChat(masterChatId, `🔒 El pedido <b>#${orderId}</b> ha sido tomado por <b>${driverName}</b> (${driverData.moto || 'Moto'}).`);
            }

            io.emit('delivery_accepted', { orderId, driver: driverData });
          } else
          if (text.startsWith('/start complete_')) {
            const orderId = text.replace('/start complete_', '');

            // Mark driver confirmed
            try {
              await supabase.from('ecommerce_orders_v2').update({ driver_confirmed: 1 }).eq('id', orderId);
            } catch (e) {}

            // Check if customer already confirmed
            const { data: order } = await supabase.from('ecommerce_orders_v2').select('customer_confirmed').eq('id', orderId).single();
            if (order && order.customer_confirmed === 1) {
              await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
              await sendMessageToChat(chatId, `✅ <b>¡Listo!</b> El cliente también ha confirmado de recibido. Pedido <b>#${orderId}</b> finalizado con éxito. ¡Buen trabajo!`);

              const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
              if (setting && setting.value) {
                await sendMessageToChat(setting.value, `✅ El pedido <b>#${orderId}</b> ha sido entregado exitosamente por <b>${driverName}</b> y el cliente ha confirmado.`);
              }

              // Update the main ecommerce order
              await supabase.from('ecommerce_orders_v2').update({ status: 'Entregado' }).eq('id', orderId);
              io.emit('delivery_completed', { orderId });
            } else {
              await sendMessageToChat(chatId, `⏳ <b>¡Buen trabajo!</b> Ya entregaste el pedido <b>#${orderId}</b>. Ahora estamos esperando que el cliente confirme de recibido en la app.`);
            }
          } else
          if (text.startsWith('/start cancel_')) {
            const orderId = text.replace('/start cancel_', '');
            const { data: active } = await supabase.from('delivery_active_trips').select('*').eq('order_id', orderId).single();

            if (!active) {
              await sendMessageToChat(chatId, "❌ Este viaje ya no está en curso o ya fue cancelado.");
              continue;
            }

            const replyMarkup = {
              inline_keyboard: [
                [{ text: "💥 Falla mecánica", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_mecanica` }],
                [{ text: "📵 Cliente no responde", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_cliente` }],
                [{ text: "🚑 Accidente", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_accidente` }],
                [{ text: "❌ Otro motivo", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_otro` }]
              ]
            };
            await sendMessageToChat(chatId, `⚠️ ¿Estás seguro que deseas abortar el viaje <b>#${orderId}</b>?\n\nPor favor, selecciona el motivo:`, replyMarkup);
            continue;
          }

          if (text.startsWith('/start abort_')) {
            const match = text.match(/\/start abort_([^_]+)_(.+)/);
            if (!match) continue;
            const orderId = match[1];
            const reasonCode = match[2];
            const reasons = {
              'mecanica': 'Falla mecánica',
              'cliente': 'Cliente no responde',
              'accidente': 'Accidente',
              'otro': 'Otro motivo'
            };
            const reasonText = reasons[reasonCode] || 'Desconocido';

            const { data: active } = await supabase.from('delivery_active_trips').select('*').eq('order_id', orderId).single();

            if (!active) {
              await sendMessageToChat(chatId, "❌ Este viaje ya no está en curso o ya fue cancelado.");
              continue;
            }

            await sendMessageToChat(chatId, `🚨 <b>VIAJE ABORTADO</b> 🚨\n\nHas cancelado el pedido <b>#${orderId}</b> por el motivo: <b>${reasonText}</b>. Será asignado a otro compañero.`);

            await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);

            // Re-add to pending
            await supabase.from('delivery_pending_trips').insert([{ order_id: active.order_id, customer_data: active.customer_data, delivery_pin: active.pin }]);

            // Actualizar ecommerce_orders_v2 para alertar a AxonPOS en tiempo real
            try {
              await supabase.from('ecommerce_orders_v2').update({
                delivery_telegram_status: 'aborted',
                delivery_abort_reason: reasonText,
                delivery_driver_id: null,
                delivery_driver_name: null,
                delivery_driver_phone: null,
                delivery_driver_moto: null
              }).eq('id', orderId);
            } catch (err) {
              console.error("Error marcando aborto en ecommerce_orders_v2:", err);
            }

            const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_master_group_id').single();
            if (setting && setting.value) {
              const retryMessage = `🚨 <b>¡VIAJE ABANDONADO - ALTA PRIORIDAD!</b> 🚨\n🆔 <b>Pedido:</b> #${orderId}\n\nEl conductor <b>${driverName}</b> ha abortado el viaje.\nMotivo: <b>${reasonText}</b>\n¡Necesitamos a alguien más de inmediato!\n\n<i>(Presiona el botón para tomar este viaje de emergencia)</i>`;
              const replyMarkup = {
                inline_keyboard: [
                  [{ text: "🚗 Aceptar Viaje Urgente", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=accept_${orderId}` }]
                ]
              };
              await sendMessageToChat(setting.value, retryMessage, replyMarkup);
            }

            io.emit('delivery_cancelled', { orderId, reason: reasonText });
            continue;
          }
        }
      }
    } catch (e) {

      // Silenciar timeout normal
    }
    if (isEngineRunning) {
      setTimeout(poll, 2000);
    }
  };

  poll();
};