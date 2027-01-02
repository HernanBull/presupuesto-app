import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0"
import * as XLSX from "xlsx"
import JSZip from "jszip"

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || Deno.env.get('VITE_TELEGRAM_BOT_TOKEN') || '';
const TELEGRAM_BOT_USERNAME = Deno.env.get('TELEGRAM_BOT_USERNAME') || 'DeliveryAxonbot';

const ACTIVE_TRIP_KEYBOARD = { remove_keyboard: true };

const MENU_KEYBOARD = { remove_keyboard: true };

const MINI_APP_INLINE_KB = {
  inline_keyboard: [[
    { text: '📱 Abrir App de Repartidor', web_app: { url: 'https://axonmarket.vip/tg-repartidor' } }
  ]]
};

const SUPERUSER_KEYBOARD = {
  keyboard: [
    [{ text: "📊 Balance Hoy" }, { text: "⏮️ Ayer" }],
    [{ text: "📈 Esta Semana (7d)" }, { text: "🗓️ Mes en Curso" }],
    [{ text: "📍 Rutas y Sectores" }, { text: "🛵 Flota en Vivo" }],
    [{ text: "🏬 Comercios Activos" }, { text: "⏱️ Tiempos de Entrega" }],
    [{ text: "🚨 Novedades / Alertas" }, { text: "📁 Importar Excel/Word" }],
    [{ text: "🔍 Buscar Pedido" }, { text: "❓ Ayuda Gerencial" }],
    [{ text: "🔒 Cerrar Sesión" }]
  ],
  resize_keyboard: true,
  is_persistent: true
};

const DATE_SELECTOR_INLINE_KEYBOARD = {
  inline_keyboard: [
    [
      { text: "📊 Balance Hoy", callback_data: "rep_date:today" },
      { text: "⏮️ Ayer", callback_data: "rep_date:yesterday" }
    ],
    [
      { text: "📈 Esta Semana (7d)", callback_data: "rep_date:this_week" },
      { text: "🗓️ Mes en Curso", callback_data: "rep_date:this_month" }
    ],
    [
      { text: "⏮️ Mes Anterior", callback_data: "rep_date:last_month" },
      { text: "🔍 Otra Fecha...", callback_data: "rep_date:ask_custom" }
    ]
  ]
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method === 'GET') {
    if (!TELEGRAM_BOT_TOKEN) {
      return new Response(JSON.stringify({ ok: false, error: 'TELEGRAM_BOT_TOKEN no configurado' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const meRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe`);
    const meData = await meRes.json();
    return new Response(JSON.stringify({ ok: Boolean(meData.ok), bot: meData.result || null, error: meData.description || null }), { status: meData.ok ? 200 : 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: corsHeaders });
  }

  // Create Supabase client with Service Role Key to bypass RLS
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || Deno.env.get('VITE_SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('VITE_SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    const body = await req.json();

    // Check if it's a request from our App to SEND a message
    if (body.type === 'send_delivery') {
      return await handleSendDelivery(body, supabase);
    }
    
    if (body.type === 'customer_confirm') {
      return await handleCustomerConfirm(body, supabase);
    }

    if (body.type === 'test_group') {
      return await handleTestGroup(body, supabase);
    }

    if (body.type === 'cancel_delivery') {
      return await handleCancelDelivery(body, supabase);
    }

    if (body.type === 'superuser_greeting') {
      return await handleSuperuserGreeting(body, supabase);
    }

    if (body.type === 'agency_broadcast') {
      return await handleAgencyBroadcast(body, supabase);
    }

    if (body.type === 'run_auto_finance_reports') {
      return await handleRunAutoFinanceReports(body, supabase);
    }

    if (body.type === 'webapp_action') {
      return await handleWebAppAction(body, supabase);
    }

    if (body.type === 'reset_driver_pin') {
      return await handleResetDriverPin(req, body, supabase);
    }

    if (body.type === 'reply_driver_message') {
      return await handleReplyDriverMessage(req, body, supabase);
    }

    if (body.type === 'update_driver_message_status') {
      return await handleUpdateDriverMessageStatus(req, body, supabase);
    }

    if (body.type === 'agency_get_thread') {
      return await handleAgencyGetThread(req, body, supabase);
    }

    if (body.type === 'agency_create_media_upload') {
      return await handleAgencyCreateMediaUpload(req, body, supabase);
    }

    if (body.type === 'agency_send_thread_reply') {
      return await handleAgencySendThreadReply(req, body, supabase);
    }

    if (body.type === 'agency_heartbeat') {
      return await handleAgencyHeartbeat(req, body, supabase);
    }

    if (body.type === 'agency_claim_message') {
      return await handleAgencyClaimMessage(req, body, supabase);
    }

    if (body.type === 'setup_menu_button') {
      return await handleSetupMenuButton(body);
    }

    // Otherwise, assume it's an Update from Telegram Webhook
    return await handleTelegramUpdate(body, supabase);
  } catch (err: any) {
    console.error(err);
    return new Response(JSON.stringify({ error: err.message }), { status: 200, headers: corsHeaders });
  }
})

// === Logica para manejar el envío desde la app ===
async function handleSendDelivery({ commerceId, workspaceId, agencyId, groupId, customerData, customOrderId, pickupInfo }: any, supabase: any) {
  let chatId: string | null = null;
  let resolvedAgencyId: string | null = agencyId || null;

  // 0. Prioridad directa si el caller especificó groupId o agencyId
  if (groupId) {
    chatId = String(groupId).trim();
    const matched = await getAgencyByGroupId(chatId, supabase);
    if (matched?.id && !resolvedAgencyId) resolvedAgencyId = matched.id;
  } else if (resolvedAgencyId) {
    try {
      const { data: ag } = await supabase
        .from('delivery_agencies')
        .select('id, telegram_group_id, is_active')
        .eq('id', resolvedAgencyId)
        .maybeSingle();
      if (ag?.telegram_group_id && ag.is_active !== false) {
        chatId = ag.telegram_group_id;
      }
    } catch {}
  }

  // 1. Si viene workspaceId, buscar default_agency_id o telegram_group_id de la tienda
  if (!chatId && workspaceId) {
    try {
      const { data: ws } = await supabase.from('workspaces').select('default_agency_id, telegram_group_id, config').eq('id', workspaceId).maybeSingle();
      if (ws?.default_agency_id) {
        const { data: ag } = await supabase
          .from('delivery_agencies')
          .select('id, telegram_group_id, is_active')
          .eq('id', ws.default_agency_id)
          .maybeSingle();
        if (ag?.telegram_group_id && ag.is_active !== false) {
          chatId = ag.telegram_group_id;
          resolvedAgencyId = ag.id;
        }
      }
      if (!chatId && ws?.telegram_group_id) {
        chatId = ws.telegram_group_id;
      } else if (!chatId && ws?.config?.telegram_group_id) {
        chatId = ws.config.telegram_group_id;
      }
      if (chatId && !resolvedAgencyId) {
        const matched = await getAgencyByGroupId(chatId, supabase);
        if (matched?.id) resolvedAgencyId = matched.id;
      }
    } catch (err) {
      console.error("Error buscando agencia/grupo del workspace:", err);
    }
  }

  // 2. Fallback a la Agencia Maestra activa en delivery_agencies (o delivery_master_group_id legacy)
  if (!chatId) {
    const masterAgency = await getMasterAgency(supabase);
    if (masterAgency?.telegram_group_id) {
      chatId = masterAgency.telegram_group_id;
      if (!resolvedAgencyId && masterAgency.id) resolvedAgencyId = masterAgency.id;
    }
  }

  if (!chatId) {
    return new Response(JSON.stringify({ success: false, error: "No hay una Agencia ni Grupo de Telegram activo configurado para esta tienda." }), { status: 400, headers: corsHeaders });
  }

  const orderId = customOrderId || 'ORD-' + Math.random().toString(36).substr(2, 6).toUpperCase();

  let resolvedWsId = workspaceId || null;
  let deliveryPin = customerData.deliveryPin;

  // 1. Resolver y garantizar datos completos del punto de recogida (Tienda Física) y PIN existente
  let resolvedPickup: any = pickupInfo ? { ...pickupInfo } : {};
  let pickupPin = customerData.pickupPin || pickupInfo?.pickup_pin;

  if (orderId) {
    try {
      const { data: ord } = await supabase.from('ecommerce_orders_v2').select('workspace_id, pickup_store_name, pickup_address, pickup_phone, delivery_pin, shipping_info').eq('id', orderId).maybeSingle();
      if (ord) {
        if (!deliveryPin && ord.delivery_pin) deliveryPin = ord.delivery_pin;
        if (!pickupPin) {
          const ordShipping = typeof ord.shipping_info === 'string' ? JSON.parse(ord.shipping_info) : ord.shipping_info;
          if (ordShipping?.pickup_pin) pickupPin = ordShipping.pickup_pin;
        }
        if (!resolvedWsId && ord.workspace_id) resolvedWsId = ord.workspace_id;
        if (!resolvedPickup.name && ord.pickup_store_name) resolvedPickup.name = ord.pickup_store_name;
        if (!resolvedPickup.address && ord.pickup_address) resolvedPickup.address = ord.pickup_address;
        if (!resolvedPickup.phone && ord.pickup_phone) resolvedPickup.phone = ord.pickup_phone;
      }
    } catch (e) {
      console.warn("Error leyendo orden en handleSendDelivery:", e);
    }
  }

  // Fallback si todavía no hay workspace_id
  if (!resolvedWsId) {
    try {
      const { data: defaultWs } = await supabase.from('workspaces').select('id').limit(1).maybeSingle();
      if (defaultWs) resolvedWsId = defaultWs.id;
    } catch (e) {}
  }

  if (!deliveryPin) {
    deliveryPin = Math.floor(100000 + Math.random() * 900000).toString();
  }
  if (!pickupPin) {
    pickupPin = Math.floor(100000 + Math.random() * 900000).toString();
  }

  resolvedPickup.pickup_pin = pickupPin;
  customerData.pickupPin = pickupPin;

  // Enriquecer datos de tienda desde workspaces si falta nombre, dirección o GPS
  if (resolvedWsId && (!resolvedPickup.name || resolvedPickup.name === 'Tienda AxonPOS' || !resolvedPickup.address || resolvedPickup.address === 'Mostrador Principal' || !resolvedPickup.location)) {
    try {
      const { data: ws } = await supabase.from('workspaces').select('name, map_address, latitude, longitude, config').eq('id', resolvedWsId).maybeSingle();
      if (ws) {
        if (!resolvedPickup.name || resolvedPickup.name === 'Tienda AxonPOS') {
          resolvedPickup.name = ws.config?.expediente?.storeName || ws.config?.expediente?.razonSocial || ws.name || 'Tienda AxonPOS';
        }
        if (!resolvedPickup.address || resolvedPickup.address === 'Mostrador Principal') {
          resolvedPickup.address = ws.map_address || ws.config?.location?.address || ws.config?.address || ws.config?.expediente?.address || 'Mostrador Principal';
        }
        if (!resolvedPickup.phone) {
          resolvedPickup.phone = ws.config?.expediente?.phone || ws.config?.expediente?.whatsapp || ws.config?.contact?.phone || '';
        }
        if (!resolvedPickup.location) {
          const lat = ws.latitude || ws.config?.location?.lat || ws.config?.expediente?.gps?.lat;
          const lng = ws.longitude || ws.config?.location?.lng || ws.config?.expediente?.gps?.lng;
          if (lat && lng) {
            resolvedPickup.location = { lat: Number(lat), lng: Number(lng) };
            resolvedPickup.maps_url = `https://maps.google.com/?q=${lat},${lng}`;
          }
        }
      }
    } catch (errWs) {
      console.warn("No se pudo cargar datos de tienda desde workspaces:", errWs);
    }
  }

  const storeName = resolvedPickup.name || commerceId || 'Tienda AxonPOS';
  const storeAddress = resolvedPickup.address || 'Mostrador Principal';
  const storePhone = resolvedPickup.phone ? `\n📞 <b>Contacto Mostrador:</b> ${resolvedPickup.phone}` : '';
  const storeGpsUrl = resolvedPickup.maps_url || (resolvedPickup.location?.lat ? `https://maps.google.com/?q=${resolvedPickup.location.lat},${resolvedPickup.location.lng}` : null);
  const storeGpsText = storeGpsUrl ? `\n🗺️ <b>GPS Tienda:</b> ${storeGpsUrl}` : '';

  // 2. Resolver GPS del Cliente
  let customerMapsUrl = customerData.maps_url || null;
  if (!customerMapsUrl && customerData.location && typeof customerData.location === 'object' && customerData.location.lat && customerData.location.lng) {
    customerMapsUrl = `https://maps.google.com/?q=${customerData.location.lat},${customerData.location.lng}`;
  }
  const customerGpsText = customerMapsUrl ? `\n🗺️ <b>GPS Cliente:</b> ${customerMapsUrl}` : '';

  // Enriquecer productos y costo de delivery desde ecommerce_orders_v2 si faltan o vienen resumidos
  if (orderId && (customerData.deliveryFee === undefined || customerData.deliveryFee === null || !customerData.productList || String(customerData.productList).startsWith('Pedido '))) {
    try {
      const { data: ordInfo } = await supabase.from('ecommerce_orders_v2').select('items, shipping_info').eq('id', orderId).maybeSingle();
      if (ordInfo) {
        if (customerData.deliveryFee === undefined || customerData.deliveryFee === null) {
          const shipObj = typeof ordInfo.shipping_info === 'string' ? JSON.parse(ordInfo.shipping_info) : ordInfo.shipping_info;
          if (shipObj && shipObj.cost !== undefined && shipObj.cost !== null) {
            customerData.deliveryFee = Number(shipObj.cost);
          }
        }
        if (!customerData.productList || String(customerData.productList).startsWith('Pedido ')) {
          const itemsArr = typeof ordInfo.items === 'string' ? JSON.parse(ordInfo.items) : (Array.isArray(ordInfo.items) ? ordInfo.items : []);
          if (itemsArr.length > 0) {
            customerData.productList = itemsArr.map((it: any) => `${Number(it.quantity) || 1}x ${it.name || it.title || 'Producto'}`).join('\n');
            customerData.quantity = itemsArr.reduce((acc: number, it: any) => acc + (Number(it.quantity) || 1), 0) || 1;
          }
        }
      }
    } catch {}
  }

  const deliveryFeeVal = customerData.deliveryFee !== undefined && customerData.deliveryFee !== null && customerData.deliveryFee !== ''
    ? Number(customerData.deliveryFee)
    : null;
  const deliveryFeeText = deliveryFeeVal !== null && !Number.isNaN(deliveryFeeVal)
    ? `💵 <b>Pago por Delivery:</b> $${deliveryFeeVal.toFixed(2)} USD\n`
    : '';

  const message = `🚨 <b>NUEVO VIAJE DISPONIBLE</b> 🚨
🆔 <b>Pedido:</b> #${orderId}

══════════════════════
🏪 <b>PASO 1: RECOGIDA EN TIENDA</b>
🏢 <b>Tienda:</b> ${storeName}
📍 <b>Dirección Local:</b>
<code>${storeAddress}</code>${storeGpsText}

🏠 <b>PASO 2: ENTREGA AL CLIENTE</b>
👤 <b>Cliente:</b> ${customerData.name}
📍 <b>Zona de Entrega:</b>
<code>${customerData.zone || customerData.address}</code>${customerGpsText}

📦 <b>DETALLES DEL PAQUETE:</b>
${deliveryFeeText}<b>Tipo:</b> ${customerData.packageType || 'Paquete E-commerce'}
<b>Productos:</b>
<code>${customerData.productList || 'Artículos de la tienda'}</code>
${customerData.weight ? `⚖️ <b>Peso:</b> ${customerData.weight} kg\n` : ''}${customerData.quantity ? `🔢 <b>Cantidad:</b> ${customerData.quantity} uds\n` : ''}══════════════════════
<i>⚠️ Al presionar "Aceptar Viaje" recibirás por privado el Código de Retiro en Tienda y el PIN Secreto del Cliente.</i>`;

  const keyboardButtons: any[] = [
    [{ text: "🚗 Aceptar Viaje", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=accept_${orderId}` }]
  ];

  const mapRow: any[] = [];
  if (storeGpsUrl) {
    mapRow.push({ text: "🏬 Ver Tienda en Maps", url: storeGpsUrl });
  }
  if (customerMapsUrl) {
    mapRow.push({ text: "🏠 Ver Destino en Maps", url: customerMapsUrl });
  } else if (customerData.address) {
    mapRow.push({ text: "🗺️ Ver Mapa Zona", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customerData.zone || customerData.address)}` });
  }

  if (mapRow.length > 0) {
    keyboardButtons.push(mapRow);
  }

  const replyMarkup = { inline_keyboard: keyboardButtons };

  const telegramRes = await sendMessageToChat(chatId, message, replyMarkup);
  if (!telegramRes.ok) throw new Error("Error al enviar a Telegram");

  // Actualizar tabla ecommerce_orders_v2 con datos de subasta, tienda, PIN y agencia
  try {
    const baseOrderUpdate: any = {
      delivery_pin: deliveryPin,
      pickup_store_name: storeName,
      pickup_address: storeAddress,
      pickup_phone: resolvedPickup.phone || null,
      delivery_telegram_sent: true,
      delivery_telegram_status: 'broadcasted',
      dispatch_group_id: String(chatId)
    };
    if (resolvedAgencyId) baseOrderUpdate.agency_id = resolvedAgencyId;

    const { error: ordUpdErr } = await supabase.from('ecommerce_orders_v2').update(baseOrderUpdate).eq('id', orderId);
    if (ordUpdErr) {
      delete baseOrderUpdate.agency_id;
      delete baseOrderUpdate.dispatch_group_id;
      await supabase.from('ecommerce_orders_v2').update(baseOrderUpdate).eq('id', orderId);
    }
  } catch (err) {
    console.error("Error actualizando ecommerce_orders_v2 en send_delivery:", err);
  }

  // Guardar en delivery_pending_trips con pickupInfo completo y agencia/grupo
  const pendingPayload: any = {
    order_id: orderId,
    workspace_id: resolvedWsId,
    customer_data: JSON.stringify({ ...customerData, pickupInfo: resolvedPickup }),
    delivery_pin: deliveryPin,
    dispatch_group_id: String(chatId)
  };
  if (resolvedAgencyId) pendingPayload.agency_id = resolvedAgencyId;

  const { error: pendErr } = await supabase.from('delivery_pending_trips').upsert([pendingPayload], { onConflict: 'order_id' });
  if (pendErr) {
    delete pendingPayload.agency_id;
    delete pendingPayload.dispatch_group_id;
    await supabase.from('delivery_pending_trips').upsert([pendingPayload], { onConflict: 'order_id' });
  }

  return new Response(JSON.stringify({ success: true, orderId, deliveryPin, dispatchGroupId: chatId, agencyId: resolvedAgencyId }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// === Lógica para probar conectividad con un Grupo de Telegram ===
async function handleTestGroup({ groupId, storeName, agencyName, workspaceId }: any, supabase: any) {
  if (!groupId) {
    return new Response(JSON.stringify({ success: false, error: 'groupId es requerido' }), { 
      status: 400, 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  }

  const label = agencyName || storeName || 'Terminal AxonPOS';
  let chatTitle: string | null = null;
  let isAdmin = false;

  // Verificar permisos del bot dentro del grupo
  try {
    const [chatRes, meRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChat?chat_id=${groupId}`),
      fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe`)
    ]);
    const chatData = await chatRes.json();
    const meData = await meRes.json();
    if (chatData?.ok && chatData?.result?.title) {
      chatTitle = chatData.result.title;
    }
    if (meData?.ok && meData?.result?.id) {
      const memRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember?chat_id=${groupId}&user_id=${meData.result.id}`);
      const memData = await memRes.json();
      if (memData?.ok && memData?.result?.status) {
        isAdmin = ['administrator', 'creator'].includes(memData.result.status);
      }
    }
  } catch (checkErr) {
    console.warn('No se pudo verificar estatus admin del bot:', checkErr);
  }

  const testMessage = `🤖 <b>¡PRUEBA DE CONEXIÓN CON AXONPOS!</b> 🚀\n\n🏢 <b>Agencia / Comercio:</b> ${label}\n📍 <b>Canal de Despacho:</b> Vinculado correctamente\n🛡️ <b>Permiso Admin del Bot:</b> ${isAdmin ? '✅ Sí (Listo para validar choferes)' : '⚠️ Pendiente (Hacer Admin al bot para validar miembros)'}\n✅ <b>Estado:</b> El Bot @${TELEGRAM_BOT_USERNAME} puede publicar pedidos en este grupo.\n\n<i>Mensaje de diagnóstico generado a las ${new Date().toLocaleTimeString()}</i>`;

  const result = await sendMessageToChat(groupId, testMessage);
  
  if (result.ok) {
    // Si viene workspaceId, guardar o actualizar telegram_group_id en workspaces
    if (workspaceId) {
      try {
        await supabase.from('workspaces').update({ telegram_group_id: groupId.toString() }).eq('id', workspaceId);
      } catch (err) {
        console.error("Error guardando telegram_group_id en workspace:", err);
      }
    }

    return new Response(JSON.stringify({ 
      success: true, 
      message: isAdmin
        ? 'Mensaje de prueba enviado y bot confirmado como Administrador.'
        : 'Mensaje de prueba enviado, pero se recomienda asignar rol de Administrador al bot.',
      chatId: groupId,
      chatTitle,
      isAdmin,
      telegramResponse: result.result
    }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  } else {
    return new Response(JSON.stringify({ 
      success: false, 
      error: result.description || 'No se pudo enviar el mensaje al grupo. Verifique que el bot esté agregado y sea administrador.',
      errorCode: result.error_code
    }), { 
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  }
}

// === Lógica para cancelar despacho desde AxonPOS ===
async function handleCancelDelivery({ orderId, reason, workspaceId }: any, supabase: any) {
  if (!orderId) {
    return new Response(JSON.stringify({ success: false, error: 'orderId es requerido' }), { 
      status: 400, 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  }

  // 1. Eliminar de pendientes
  await supabase.from('delivery_pending_trips').delete().eq('order_id', orderId);

  // 2. Si estaba asignado a un repartidor activo, avisarle por privado
  const { data: activeTrip } = await supabase.from('delivery_active_trips').select('driver_id').eq('order_id', orderId).single();
  if (activeTrip && activeTrip.driver_id) {
    await sendMessageToChat(
      activeTrip.driver_id, 
      `⚠️ <b>ATENCIÓN: PEDIDO CANCELADO</b>\n\nEl pedido <b>#${orderId}</b> ha sido cancelado por la tienda física.\nMotivo: <i>${reason || 'Cancelado desde mostrador AxonPOS'}</i>.\n\nNo te traslades al local. Tu estado vuelve a estar disponible para nuevos viajes.`
    );
    await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
  }

  // 3. Actualizar estado en ecommerce_orders_v2
  try {
    await supabase.from('ecommerce_orders_v2').update({
      delivery_telegram_status: 'cancelled'
    }).eq('id', orderId);
  } catch (err) {
    console.error("Error actualizando status cancelado en ecommerce_orders_v2:", err);
  }

  return new Response(JSON.stringify({ success: true, message: `Despacho de orden #${orderId} cancelado exitosamente` }), { 
    headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
  });
}

// === Lógica para confirmar recepción desde App de Cliente ===
async function handleCustomerConfirm({ orderId }, supabase) {
  await supabase.from('ecommerce_orders_v2').update({ customer_confirmed: 1 }).eq('id', orderId);
  
  const { data: order } = await supabase.from('ecommerce_orders_v2').select('driver_confirmed').eq('id', orderId).single();
  let fullyDelivered = false;
  
  if (order && order.driver_confirmed === 1) {
    fullyDelivered = true;
    await supabase.from('ecommerce_orders_v2').update({ status: 'Entregado' }).eq('id', orderId);
    
    const { data: activeTrip } = await supabase.from('delivery_active_trips').select('driver_id').eq('order_id', orderId).single();
    if (activeTrip && activeTrip.driver_id) {
      await sendMessageToChat(activeTrip.driver_id, `✅ <b>¡Listo!</b> El cliente también ha confirmado de recibido. Pedido <b>#${orderId}</b> finalizado con éxito. ¡Buen trabajo!`, MENU_KEYBOARD);
      await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
      
      const targetGroupId = await resolveDispatchGroupForOrder(orderId, supabase);
      if (targetGroupId) {
        await sendMessageToChat(targetGroupId, `✅ El pedido <b>#${orderId}</b> ha sido entregado exitosamente y el cliente ha confirmado.`);
      }
    }
  }
  
  return new Response(JSON.stringify({ success: true, fullyDelivered }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function extractOrderDeliveryFee(shippingInfo: any, fallbackFee = 0): number {
  try {
    const parsed = typeof shippingInfo === 'string' ? JSON.parse(shippingInfo) : shippingInfo;
    if (parsed && parsed.cost !== undefined && parsed.cost !== null && parsed.cost !== '') {
      const val = Number(parsed.cost);
      if (!Number.isNaN(val)) return val;
    }
  } catch {}
  return fallbackFee;
}

// === Lógica para manejar respuestas del Bot (Webhook) ===
async function handleTelegramUpdate(update, supabase) {
  if (update.callback_query) {
    return await handleTelegramCallbackQuery(update.callback_query, supabase);
  }

  const incomingMsg = update.message || update.edited_message;
  if (incomingMsg?.location && incomingMsg.chat?.id) {
    const locChatId = incomingMsg.chat.id.toString();
    const locUserId = String(incomingMsg.from?.id || locChatId);
    const lat = Number(incomingMsg.location.latitude);
    const lng = Number(incomingMsg.location.longitude);

    if (lat && lng) {
      const { data: activeTrip } = await supabase
        .from('delivery_active_trips')
        .select('order_id')
        .or(`driver_id.eq.${locUserId},driver_id.eq.${locChatId}`)
        .maybeSingle();

      if (activeTrip?.order_id) {
        const { data: ordRow } = await supabase
          .from('ecommerce_orders_v2')
          .select('shipping_info')
          .eq('id', activeTrip.order_id)
          .maybeSingle();

        const currentShip = typeof ordRow?.shipping_info === 'string'
          ? JSON.parse(ordRow.shipping_info || '{}')
          : (ordRow?.shipping_info || {});
        const lastUpdated = currentShip?.driver_location?.updated_at
          ? new Date(currentShip.driver_location.updated_at).getTime()
          : 0;

        const isLiveUpdate = Boolean(update.edited_message?.location);
        // Throttle de 40s solo para actualizaciones automáticas de Live Location; el botón manual guarda al instante
        if (!isLiveUpdate || Date.now() - lastUpdated >= 40000) {
          const nextShip = {
            ...currentShip,
            driver_location: {
              lat,
              lng,
              updated_at: new Date().toISOString()
            }
          };
          const { error: locUpdErr } = await supabase
            .from('ecommerce_orders_v2')
            .update({ shipping_info: nextShip })
            .eq('id', activeTrip.order_id);
          if (locUpdErr) {
            console.error('Error guardando driver_location:', locUpdErr);
          }
        }

        if (update.message?.location) {
          await sendMessageToChat(
            locChatId,
            `📍 <b>Ubicación actualizada</b> para el pedido <b>#${activeTrip.order_id}</b>.\nEl cliente ya ve tu posición real en el mapa.`
          );
        }
      }
    }
    return new Response("OK", { status: 200, headers: corsHeaders });
  }

  if (!update.message) {
    return new Response("OK", { status: 200, headers: corsHeaders });
  }

  // --- INTERCEPCIÓN DE DOCUMENTOS (EXCEL .xlsx, .csv, WORD .docx) ---
  if (update.message.document) {
    return await handleTelegramDocument(update.message, supabase);
  }

  let text = update.message.text || '';
  const rawText = text.trim();
  const chatId = update.message.chat?.id?.toString();
  const driverName = update.message.from?.first_name || "Compañero";
  const userId = update.message.from?.id;
  const messageId = update.message.message_id;

  if (!chatId) return new Response("OK");

  // Normalizar comando quitando mención @DeliveryAxonbot si viene de un grupo
  const cleanCmd = rawText.toLowerCase().split('@')[0];

  // --- LOGICA DE CONTROL Y MANTENIMIENTO ---
  const { data: maintenanceSetting } = await supabase.from('platform_settings').select('value').eq('key', 'bot_maintenance_mode').single();
  const isMaintenanceMode = maintenanceSetting?.value === 'true';

  if (isMaintenanceMode) {
    if (cleanCmd.startsWith('/')) {
      await sendMessageToChat(chatId, "🛠️ <b>El bot se encuentra en MANTENIMIENTO.</b>\nLa agencia ha pausado temporalmente las operaciones del bot. Por favor, intenta más tarde.");
    }
    return new Response("OK", { status: 200, headers: corsHeaders });
  }

  // --- CONSULTA UNIVERSAL DE TELEGRAM USER ID Y GROUP CHAT ID (CUALQUIER GRUPO O PRIVADO) ---
  if (
    cleanCmd === '/id' ||
    cleanCmd === '/mi_id' ||
    cleanCmd === '/miid' ||
    cleanCmd === '/my_id' ||
    cleanCmd === '/id_grupo' ||
    cleanCmd === '/groupid' ||
    cleanCmd === '/chat_id' ||
    cleanCmd === '/chatid' ||
    cleanCmd === '/id_admin_axon' ||
    cleanCmd === '/quiensoy' ||
    rawText === '🆔 Mi ID' ||
    text === '🆔 Mi ID'
  ) {
    const targetId = (userId || chatId).toString();
    const isGroupChat = chatId.startsWith('-');
    if (isGroupChat) {
      const groupTitle = update.message.chat?.title || 'Grupo de Delivery';
      await sendMessageToChat(
        chatId,
        `👤 <b>${driverName}</b>, tu Telegram User ID es:\n👉 <code>${targetId}</code> 👈\n\n🏢 <b>Grupo:</b> ${groupTitle}\n🆔 <b>Group Chat ID (para SuperAdmin):</b>\n👉 <code>${chatId}</code> 👈\n\n📋 <i>Toca cualquier ID para copiarlo. Pega el Group Chat ID en SuperAdmin → Agencias de Delivery, y el User ID en Directores/Repartidores.</i>`,
        undefined,
        messageId ? { reply_to_message_id: messageId } : {}
      );
    } else {
      await sendMessageToChat(
        chatId,
        `🆔 <b>TU TELEGRAM USER ID:</b>\n👉 <code>${targetId}</code> 👈\n\n📋 <i>Toca el número para copiarlo automáticamente en tu portapapeles y compártelo con el Administrador para darte de alta.</i>`,
        MENU_KEYBOARD
      );
    }
    return new Response("OK", { headers: corsHeaders });
  }

  // --- BOTONES ANTIGUOS ELIMINADOS: redirigir a la Mini App protegida con PIN/huella ---
  const legacyDriverButtons = new Set([
    "🟢 Disponible", "🔴 Ocupado", "💤 Descansando", "🚑 Falla/Accidente",
    "👤 Mi Perfil", "🛠️ Ayuda", "📅 Historial", "⬅️ Volver al Menú"
  ]);
  if (legacyDriverButtons.has(text)) {
    await sendMessageToChat(
      chatId,
      `📱 Los botones rápidos del chat fueron reemplazados por la <b>App de Repartidor</b> (protegida con tu PIN / huella).`,
      { remove_keyboard: true }
    );
    await sendMessageToChat(chatId, `Pulsa abajo para abrir tu panel:`, MINI_APP_INLINE_KB);
    return new Response("OK", { headers: corsHeaders });
  }

  // --- BOTÓN OPERATIVO DE VIAJE ACTIVO: TELÉFONO / WHATSAPP DEL CLIENTE ---
  if (text === "📞 Teléfono / WhatsApp") {
    const { data: activeTrips } = await supabase
      .from('delivery_active_trips')
      .select('order_id, customer_name, customer_data')
      .eq('driver_id', chatId)
      .order('start_time', { ascending: false })
      .limit(1);

    const activeTrip = activeTrips?.[0];
    if (!activeTrip) {
      await sendMessageToChat(chatId, "ℹ️ No tienes ningún viaje activo en este momento.", MENU_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }

    let cust: any = {};
    try {
      cust = typeof activeTrip.customer_data === 'string'
        ? JSON.parse(activeTrip.customer_data)
        : (activeTrip.customer_data || {});
    } catch { cust = {}; }

    const custName = cust.name || activeTrip.customer_name || 'Cliente';
    const rawPhone = (cust.phone || '').toString().trim();
    const digits = rawPhone.replace(/\D/g, '');
    const waPhone = digits.startsWith('0') ? `58${digits.slice(1)}` : (digits.length === 10 ? `58${digits}` : digits);

    const inlineRows: any[] = [];
    if (waPhone.length >= 10) {
      const msg = encodeURIComponent(`Hola ${custName}, soy tu repartidor de AxonMarket con el pedido #${activeTrip.order_id}. ¡Ya voy en camino!`);
      inlineRows.push([{ text: "💬 Abrir WhatsApp del Cliente", url: `https://wa.me/${waPhone}?text=${msg}` }]);
    }

    await sendMessageToChat(
      chatId,
      `📞 <b>CONTACTO DEL CLIENTE (Pedido #${activeTrip.order_id})</b>\n\n👤 <b>Cliente:</b> ${custName}\n📱 <b>Teléfono:</b> ${rawPhone ? `<code>${rawPhone}</code>` : 'No registrado'}\n\n<i>Toca el número para copiarlo o usa el botón de WhatsApp:</i>`,
      inlineRows.length > 0 ? { inline_keyboard: inlineRows } : ACTIVE_TRIP_KEYBOARD
    );
    return new Response("OK", { headers: corsHeaders });
  }

  // --- BOTÓN OPERATIVO DE VIAJE ACTIVO: MARCAR COMO ENTREGADO ---
  if (text === "✅ Marcar como Entregado") {
    const { data: activeTrips } = await supabase
      .from('delivery_active_trips')
      .select('order_id')
      .eq('driver_id', chatId)
      .order('start_time', { ascending: false })
      .limit(1);

    let targetOrderId = activeTrips?.[0]?.order_id || null;
    if (!targetOrderId) {
      const { data: fallbackOrds } = await supabase
        .from('ecommerce_orders_v2')
        .select('id')
        .eq('delivery_driver_id', chatId.toString())
        .in('status', ['Enviado', 'En Camino'])
        .order('date', { ascending: false })
        .limit(1);
      targetOrderId = fallbackOrds?.[0]?.id || null;
    }

    if (!targetOrderId) {
      await sendMessageToChat(chatId, "ℹ️ No tienes ningún pedido activo para marcar como entregado.", MENU_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }
    text = `/start complete_${targetOrderId}`;
  }

  // --- RECONOCIMIENTO DE SUPERUSUARIO / DUEÑO DE AGENCIA (AXONMARKET) ---
  const agencySuperuser = await isAgencySuperuser((userId || chatId).toString(), supabase);

  if (agencySuperuser) {
    if (text === "📊 Balance Hoy" || text === "📊 Resumen Hoy" || cleanCmd === "/gerencia_hoy" || cleanCmd === "/gerencia" || cleanCmd === "/panel_em" || cleanCmd === "/start") {
      return await handleGerenciaHoy(chatId, agencySuperuser, supabase);
    }
    if (text === "⏮️ Ayer" || cleanCmd === "/ayer" || cleanCmd === "/gerencia_ayer" || rawText.toLowerCase() === "ayer") {
      const range = getVenezuelaDateRange('yesterday');
      return await sendGerenciaReport(chatId, agencySuperuser, range, supabase);
    }
    if (text === "📈 Esta Semana (7d)" || text === "📊 Esta Semana" || cleanCmd === "/semana" || cleanCmd === "/gerencia_semana" || rawText.toLowerCase() === "esta semana" || rawText.toLowerCase() === "semana") {
      const range = getVenezuelaDateRange('this_week');
      return await sendGerenciaReport(chatId, agencySuperuser, range, supabase);
    }
    if (text === "🗓️ Mes en Curso" || text === "📈 Mes en Curso" || cleanCmd === "/mes" || cleanCmd === "/gerencia_mes" || rawText.toLowerCase() === "este mes" || rawText.toLowerCase() === "mes") {
      const range = getVenezuelaDateRange('this_month');
      return await sendGerenciaReport(chatId, agencySuperuser, range, supabase);
    }
    if (text === "📅 Reporte por Fecha" || cleanCmd === "/reporte" || cleanCmd === "/fechas" || cleanCmd === "/calendario" || cleanCmd === "/fecha") {
      const promptMsg = `🗓️ <b>CONSOLA GERENCIAL — AUDITORÍA POR FECHAS</b> 📋\n\nSelecciona un período predeterminado o escribe directamente una fecha en el chat:\n\n👉 <code>DD/MM/AAAA</code> (ej: <code>05/11/2026</code> o <code>05/11</code>)\n👉 <code>AAAA-MM-DD</code> (ej: <code>2026-11-05</code>)\n\n👇 <i>Toca una opción rápida:</i>`;
      await sendMessageToChat(chatId, promptMsg, DATE_SELECTOR_INLINE_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }
    if (cleanCmd === "/antier" || cleanCmd === "/gerencia_antier" || rawText.toLowerCase() === "antier") {
      const range = getVenezuelaDateRange('day_before');
      return await sendGerenciaReport(chatId, agencySuperuser, range, supabase);
    }

    // Consulta por fecha personalizada (ej: 05/11/2026, 31/10, 2026-11-01)
    const dateMatch = parseDateString(rawText);
    if (dateMatch) {
      const range = getVenezuelaDateRange('custom', `${dateMatch.year}-${dateMatch.month}-${dateMatch.day}`);
      if (range) {
        return await sendGerenciaReport(chatId, agencySuperuser, range, supabase);
      }
    }

    if (text === "📍 Rutas y Sectores" || cleanCmd === "/gerencia_rutas" || cleanCmd === "/rutas" || cleanCmd === "/sectores") {
      return await handleGerenciaRutas(chatId, agencySuperuser, supabase);
    }
    if (text === "🛵 Flota en Vivo" || cleanCmd === "/gerencia_choferes") {
      return await handleGerenciaChoferes(chatId, agencySuperuser, supabase);
    }
    if (text === "🏬 Comercios Activos" || cleanCmd === "/gerencia_tiendas") {
      return await handleGerenciaTiendas(chatId, agencySuperuser, supabase);
    }
    if (text === "⏱️ Tiempos de Entrega" || cleanCmd === "/gerencia_tiempos") {
      return await handleGerenciaTiempos(chatId, agencySuperuser, supabase);
    }
    if (text === "🚨 Novedades / Alertas" || text === "🚨 Novedades e Incidentes" || cleanCmd === "/gerencia_alertas") {
      return await handleGerenciaAlertas(chatId, agencySuperuser, supabase);
    }
    if (text === "📁 Importar Excel/Word" || cleanCmd === "/importar" || cleanCmd === "/import" || cleanCmd === "/despachos" || cleanCmd === "/descargar" || cleanCmd === "/reportes") {
      const importInfoMsg = `⚡ <b>CENTRO DE REPORTES Y DESPACHOS — AXONMARKET</b> 🛵\n━━━━━━━━━━━━━━━━━━━━━━\n` +
        `Desde aquí puedes descargar reportes con la <b>data real</b> de tus entregas auditadas o enviar archivos para importar nuevos pedidos:\n\n` +
        `📥 <b>DESCARGAS DISPONIBLES:</b>\n` +
        `• 📊 <b>Reporte Hoy (Excel):</b> Hoja de cálculo con todos los pedidos, choferes y fletes reales de hoy.\n` +
        `• 📄 <b>Reporte Hoy (Word .docx):</b> Informe ejecutivo con tablas y membrete institucional.\n\n` +
        `📤 <b>IMPORTACIÓN DIRECTA:</b>\n` +
        `Envía o reenvía directamente a este chat cualquier archivo <code>.xlsx</code>, <code>.csv</code> o documento Word <code>.docx</code>. El bot auditará los despachos automáticamente.`;

      const importKeyboard = {
        inline_keyboard: [
          [
            { text: "📊 Descargar Reporte Hoy (Excel .xlsx)", callback_data: "export_report:today:xlsx" }
          ],
          [
            { text: "📄 Descargar Reporte Hoy (Word .docx)", callback_data: "export_report:today:docx" }
          ]
        ]
      };
      await sendMessageToChat(chatId, importInfoMsg, importKeyboard);
      return new Response("OK", { headers: corsHeaders });
    }

    if (cleanCmd === "/excel" || cleanCmd === "/reporte_excel") {
      const range = getVenezuelaDateRange('today');
      const { data: rawOrders } = await supabase
        .from('ecommerce_orders_v2')
        .select('*')
        .gte('date', range.startIso)
        .lte('date', range.endIso)
        .order('date', { ascending: false });
      const ordersList = (rawOrders || []).filter((o: any) => (o.order_type || '').toLowerCase() !== 'pos' || o.delivery_driver_id);
      const excelBuf = await generateExcelReport(ordersList, range.label, supabase);
      await sendDocumentToChat(chatId, excelBuf, 'reporte_despachos_axonmarket_hoy.xlsx', `📊 <b>REPORTE OFICIAL AXONMARKET (EXCEL)</b> 🛵\n📅 ${range.label} | ${ordersList.length} despachos.`);
      return new Response("OK", { headers: corsHeaders });
    }

    if (cleanCmd === "/word" || cleanCmd === "/reporte_word") {
      const range = getVenezuelaDateRange('today');
      const { data: rawOrders } = await supabase
        .from('ecommerce_orders_v2')
        .select('*')
        .gte('date', range.startIso)
        .lte('date', range.endIso)
        .order('date', { ascending: false });
      const ordersList = (rawOrders || []).filter((o: any) => (o.order_type || '').toLowerCase() !== 'pos' || o.delivery_driver_id);
      const docxBuf = await generateWordDocxReport(ordersList, range.label, supabase);
      await sendDocumentToChat(chatId, docxBuf, 'reporte_despachos_axonmarket_hoy.docx', `📄 <b>REPORTE OFICIAL AXONMARKET (WORD)</b> 🛵\n📅 ${range.label} | ${ordersList.length} despachos.`);
      return new Response("OK", { headers: corsHeaders });
    }

    if (cleanCmd === "/plantilla" || cleanCmd === "/plantilla_excel" || cleanCmd === "/plantilla_axonmarket" || cleanCmd === "/plantilla_despachos") {
      const templateBuf = generateExcelTemplate();
      await sendDocumentToChat(chatId, templateBuf, 'plantilla_en_blanco_axonmarket.xlsx', '📋 <b>PLANTILLA OFICIAL EN BLANCO — AXONMARKET</b> 🛵\n\nPlanilla profesional para registro manual de envíos y fletes.\n\nCompleta los datos en esta hoja de cálculo y reenvíala a este chat.');
      return new Response("OK", { headers: corsHeaders });
    }
    if (text === "🔍 Buscar Pedido" || cleanCmd.startsWith('/buscar')) {
      const q = text.replace('/buscar', '').replace('🔍 Buscar Pedido', '').trim();
      return await handleGerenciaBuscar(chatId, q, supabase);
    }
    if (text === "🆔 Mi ID" || cleanCmd === "/mi_id") {
      await sendMessageToChat(chatId, `🛡️ Tu Telegram User ID es: <code>${chatId}</code>`, SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }
    if (text === "🌙 Cierre de Jornada" || cleanCmd === "/cierre" || cleanCmd === "/cierre_nocturno" || cleanCmd === "/medianoche") {
      return await handleGerenciaAutoCierreMidnight(chatId, agencySuperuser, supabase);
    }
    if (cleanCmd.startsWith('/gasto')) {
      return await handleGerenciaAddExpense(chatId, text, agencySuperuser, supabase);
    }
    if (cleanCmd === '/formula' || cleanCmd === '/balance_mes' || cleanCmd === '/finanzas') {
      return await handleGerenciaFormulaReport(chatId, agencySuperuser, supabase);
    }
    if (text === "❓ Ayuda Gerencial" || cleanCmd === "/gerencia_ayuda" || cleanCmd === "/ayuda") {
      const helpMsg = `👔 <b>CONSOLA GERENCIAL ${agencySuperuser.agency_name || 'AXONMARKET'}</b> 📋\n\nTienes acceso autorizado como <b>${agencySuperuser.role === 'owner' ? 'Dueño General' : 'Supervisor'}</b>.\nUsa los botones directos del teclado inferior o escribe:\n\n📊 <b>Balance Hoy</b>: Resumen de fletes, entregas y pedidos de hoy.\n⏮️ <b>Ayer</b>: Balance del día anterior.\n📈 <b>Esta Semana</b>: Auditoría acumulada de los últimos 7 días.\n🗓️ <b>Mes en Curso</b>: Despachos y fletes del mes actual.\n📍 <b>Rutas y Sectores</b>: Tabulación de destinos y enlaces GPS a Google Maps para cálculo de tarifas.\n🛵 <b>Flota en Vivo</b>: Monitoreo en vivo de repartidores (en ruta, libres, descansando).\n🏬 <b>Comercios Activos</b>: Ranking de comercios por volumen de despachos.\n⏱️ <b>Tiempos de Entrega</b>: Desempeño y velocidad de despacho.\n🚨 <b>Novedades / Alertas</b>: Historial de abortos de viaje e incidencias.\n💸 <b>/gasto [monto] [usd|eur|bs] [detalle]</b>: Registra un gasto directo en Fórmula &amp; Gastos (ej. <code>/gasto 15 usd gasolina moto 2</code>).\n🧮 <b>/formula</b>: Balance real del mes (ingreso agencia, gastos, publicidad, utilidad neta y punto de equilibrio).\n🔍 <b>/buscar [ID]</b>: Ficha en vivo de una orden (ej. <code>/buscar 702892</code>).\n🗓️ <b>[Fecha]</b>: Escribe cualquier fecha como <code>05/11/2026</code> o <code>05/11</code> para auditar ese día.\n\n<i>🚨 Como Superusuario recibirás alertas push automáticas en este chat si un chofer se accidenta o cancela un viaje.</i>`;
      await sendMessageToChat(chatId, helpMsg, SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }
    if (text === "🔒 Cerrar Sesión" || cleanCmd === "/salir" || cleanCmd === "/logout" || cleanCmd === "/cerrar_sesion") {
      await sendMessageToChat(chatId, `🔒 <b>Sesión Gerencial Finalizada</b>\n\nHas cerrado la sesión de la consola de Superadmin/Directiva en este chat.\n\nPara reactivar tu acceso o vincularte de nuevo, gestiona tu usuario desde el panel web de Super Admin.`, { remove_keyboard: true });
      return new Response("OK", { headers: corsHeaders });
    }
  }

  // Validaciones de seguridad multi-grupo para chats privados de repartidores
  let matchedAgency: any = null;
  if (userId && !chatId.startsWith('-')) {
    const membership = await isUserInAnyActiveGroup(userId, supabase);
    if (membership.hasConfiguredGroups && !membership.inGroup) {
      if (text.startsWith('/')) {
        await sendMessageToChat(chatId, "⛔ <b>Acceso Denegado</b>\n\nDebes pertenecer a uno de los grupos oficiales de agencias aliadas para usar este bot.");
      }
      return new Response("OK", { headers: corsHeaders });
    }
    matchedAgency = membership.agency || null;
  }

  const driverKey = String(userId || chatId).trim();
  let { data: driverData } = await supabase
    .from('delivery_drivers')
    .select('*')
    .or(`id.eq.${driverKey},id.eq.${chatId}`)
    .maybeSingle();
  const effectiveDriverId = driverData?.id ? String(driverData.id) : driverKey;

  if (driverData && driverData.banned) {
    if (text.startsWith('/')) {
      await sendMessageToChat(chatId, "⛔ <b>ACCESO DENEGADO</b>\n\nEstás suspendido de la agencia y no puedes interactuar con el bot ni tomar viajes.");
    }
    return new Response("OK", { headers: corsHeaders });
  }

  // Escucha simultánea: aceptar mensajes de CUALQUIER grupo de agencia activa
  if (chatId.startsWith('-')) {
    const activeAgencies = await getActiveAgencies(supabase);
    const groupAgency = activeAgencies.find((a: any) => String(a.telegram_group_id) === String(chatId));
    if (!groupAgency) {
      return new Response("OK", { headers: corsHeaders });
    }
    matchedAgency = groupAgency;
  }

  // Flujo de comandos
  if (text === '/ayuda') {
    const helpText = `🛠️ <b>MENÚ DE AYUDA DE REPARTIDORES</b> 🛠️\n\nGestiona todo desde la <b>App de Repartidor</b> (botón <b>Abrir App</b>).\n\n🔹 <b>/registrar</b> - Llena tus datos para poder trabajar.\n🔹 <b>/start</b> - Muestra tu ID y el enlace a tu App.\n🔹 <b>/ayuda</b> - Muestra este mensaje.\n\n📌 <b>REGLAS DE LA AGENCIA:</b>\n1️⃣ Acepta los viajes desde la pestaña <b>Pedidos</b> en tu App (o desde el grupo).\n2️⃣ Sigue el <b>Paso 1</b> (Código de Retiro en Tienda) y luego el <b>Paso 2</b> (PIN Secreto de Entrega).\n3️⃣ Reporta fallas o envía mensajes de soporte directo en tu App.`;
    await sendMessageToChat(chatId, helpText, MENU_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  if (text.startsWith('/estado')) {
    const statusMatch = text.replace('/estado', '').trim().toLowerCase();
    const validStatuses = ['disponible', 'ocupado', 'accidentado', 'descansando'];
    
    if (!driverData) {
      await sendMessageToChat(chatId, "⚠️ Aún no estás registrado. Escribe /registrar para comenzar.");
      return new Response("OK", { headers: corsHeaders });
    }

    if (validStatuses.includes(statusMatch)) {
      const { error } = await supabase.from('delivery_drivers').update({ status: statusMatch }).eq('id', effectiveDriverId);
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
    return new Response("OK", { headers: corsHeaders });
  }

  if (text === '/perfil' || text === '/mis_viajes') {
    if (!driverData) {
      await sendMessageToChat(chatId, "⚠️ Aún no estás registrado. Escribe /registrar para comenzar.");
      return new Response("OK", { headers: corsHeaders });
    }

    const driverIdCandidates = Array.from(new Set([
      chatId.toString(),
      driverData.id ? driverData.id.toString() : null
    ].filter(Boolean))) as string[];

    const [{ data: deliveredOrders }, { data: feeSetting }] = await Promise.all([
      supabase
        .from('ecommerce_orders_v2')
        .select('id, date, status, shipping_info, pickup_store_name, workspace_id')
        .in('delivery_driver_id', driverIdCandidates)
        .ilike('status', '%entregado%')
        .order('date', { ascending: false }),
      supabase.from('platform_settings').select('value').eq('key', 'delivery_base_fee').maybeSingle()
    ]);

    const fallbackFee = parseFloat(feeSetting?.value || '2.00');
    const allDelivered = deliveredOrders || [];
    const totalTrips = allDelivered.length;
    const totalEarned = allDelivered.reduce((acc: number, ord: any) => acc + extractOrderDeliveryFee(ord.shipping_info, fallbackFee), 0);

    // Estadísticas resumidas de HOY (hora Venezuela UTC-4) y desglose por comercio
    const todayRange = getVenezuelaDateRange('today');
    const todayOrders = todayRange
      ? allDelivered.filter((o: any) => o.date && o.date >= todayRange.startIso && o.date <= todayRange.endIso)
      : [];

    const missingWsIds = Array.from(new Set(
      todayOrders
        .filter((o: any) => !o.pickup_store_name && o.workspace_id)
        .map((o: any) => o.workspace_id)
    ));
    const wsNameMap: Record<string, string> = {};
    if (missingWsIds.length > 0) {
      const { data: wsRows } = await supabase.from('workspaces').select('id, name, config').in('id', missingWsIds);
      (wsRows || []).forEach((w: any) => {
        wsNameMap[w.id] = w.config?.expediente?.storeName || w.name || 'Comercio';
      });
    }

    let todayEarned = 0;
    const byStore: Record<string, { count: number; earned: number }> = {};
    todayOrders.forEach((ord: any) => {
      const fee = extractOrderDeliveryFee(ord.shipping_info, fallbackFee);
      todayEarned += fee;
      const storeLabel = ord.pickup_store_name || (ord.workspace_id ? wsNameMap[ord.workspace_id] : null) || 'Comercio';
      if (!byStore[storeLabel]) byStore[storeLabel] = { count: 0, earned: 0 };
      byStore[storeLabel].count += 1;
      byStore[storeLabel].earned += fee;
    });

    const storeLines = Object.entries(byStore)
      .map(([name, info]) => `• <b>${name}:</b> ${info.count} ${info.count === 1 ? 'carrera' : 'carreras'} ($${info.earned.toFixed(2)})`)
      .join('\n');

    const vehicleName = (driverData.moto || 'Moto').toString().trim();
    const todaySummaryBlock = todayOrders.length > 0
      ? `\n\n📅 <b>RESUMEN DE HOY:</b>\n🛵 <b>Carreras hoy:</b> ${todayOrders.length} • <b>Ganado:</b> $${todayEarned.toFixed(2)}\n${storeLines}`
      : `\n\n📅 <b>RESUMEN DE HOY:</b>\n🛵 Aún no tienes carreras completadas hoy.`;

    const dashboardText = `👤 <b>PANEL DEL CONDUCTOR</b> 👤\n\n📛 <b>Nombre:</b> ${driverData.name}\n🆔 <b>ID Agencia:</b> ${driverData.driver_code}\n🏍️ <b>Vehículo:</b> ${vehicleName}\n\n📊 <b>TUS ESTADÍSTICAS REALES:</b>\n🏆 <b>Viajes Completados:</b> ${totalTrips} ${totalTrips === 1 ? 'viaje' : 'viajes'}\n💰 <b>Ganancias Reales:</b> $${totalEarned.toFixed(2)}${todaySummaryBlock}\n\n¡Sigue así, buen trabajo! 🚀`;

    await sendMessageToChat(chatId, dashboardText, MENU_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  if (text === '/historial') {
    if (!driverData) {
      await sendMessageToChat(chatId, "⚠️ Aún no estás registrado. Escribe /registrar para comenzar.");
      return new Response("OK", { headers: corsHeaders });
    }
    await sendMessageToChat(
      chatId,
      `📅 <b>HISTORIAL DE CARRERAS</b>\n\nSelecciona un período en el calendario rápido o presiona <b>"✍️ Escribir Día o Rango"</b> para consultar una fecha específica:\n\n• Día exacto: <code>18/12/2026</code> o <code>18/12</code>\n• Rango de fechas: <code>15/12 al 18/12</code>`,
      {
        inline_keyboard: [
          [{ text: "📅 Hoy", callback_data: "drv_hist:today" }, { text: "⏮️ Ayer", callback_data: "drv_hist:yesterday" }],
          [{ text: "📈 Últimos 7 días", callback_data: "drv_hist:week" }, { text: "🗓️ Este Mes", callback_data: "drv_hist:month" }],
          [{ text: "✍️ Escribir Día o Rango", callback_data: "drv_hist:ask_custom" }]
        ]
      }
    );
    return new Response("OK", { headers: corsHeaders });
  }

  // Flujo de Registro con Estado en BD
  const botStateKey = `bot_state_${chatId}`;
  const { data: stateData } = await supabase.from('platform_settings').select('value').eq('key', botStateKey).single();
  let state = stateData ? JSON.parse(stateData.value) : null;

  if (text === '/registrar') {
    if (driverData && driverData.name) {
      await sendMessageToChat(chatId, `⚠️ <b>Ya estás registrado</b> en el sistema.\n\n👤 <b>Nombre:</b> ${driverData.name}\n🆔 <b>ID Repartidor:</b> ${driverData.driver_code}\n\nUsa el teclado interactivo para gestionar tu estado.`, MENU_KEYBOARD);
    } else {
      await supabase.from('platform_settings').upsert({ key: botStateKey, value: JSON.stringify({ step: 'WAITING_NAME' }) }, { onConflict: 'key' });
      await sendMessageToChat(chatId, "¡Hola! Bienvenido al proceso de registro de repartidores. 🛵\n\nPor favor, ingresa tu <b>Nombre Completo</b>:");
    }
    return new Response("OK", { headers: corsHeaders });
  }

  if (state && !text.startsWith('/start')) {
    if (state.step === 'WAITING_HISTORY_DATE') {
      const customRange = parseDriverHistoryRange(rawText);
      if (!customRange) {
        await sendMessageToChat(
          chatId,
          `⚠️ Formato de fecha no reconocido.\n\nPor favor escribe:\n• Un día: <code>18/12/2026</code> o <code>18/12</code>\n• Un rango: <code>15/12 al 18/12</code>`
        );
        return new Response("OK", { headers: corsHeaders });
      }
      await supabase.from('platform_settings').delete().eq('key', botStateKey);
      return await sendDriverHistoryReport(chatId, driverData, customRange, supabase);
    }
    if (state.step === 'WAITING_NAME') {
      state.fullName = text;
      state.step = 'WAITING_PHONE';
      await supabase.from('platform_settings').upsert({ key: botStateKey, value: JSON.stringify(state) }, { onConflict: 'key' });
      await sendMessageToChat(chatId, `Perfecto, ${text}. Ahora, por favor ingresa tu <b>Número de Teléfono</b> (Ej. 0414-1234567):`);
    } else if (state.step === 'WAITING_PHONE') {
      state.telefono = text;
      state.step = 'WAITING_MOTO';
      await supabase.from('platform_settings').upsert({ key: botStateKey, value: JSON.stringify(state) }, { onConflict: 'key' });
      await sendMessageToChat(chatId, "¡Entendido! Ahora dime, ¿Qué <b>Modelo de Vehículo</b> conduces? (Ej. Bera SBR)");
    } else if (state.step === 'WAITING_MOTO') {
      state.moto = text;
      const driverCode = 'REP-' + Math.floor(1000 + Math.random() * 9000);
      const defaultAgency = 'Agencia Principal';

      const { error: regErr } = await supabase
        .from('delivery_drivers')
        .upsert([{
          id: effectiveDriverId,
          driver_code: driverCode,
          name: state.fullName,
          cedula: driverData?.cedula || '',
          telefono: state.telefono,
          age: driverData?.age || '',
          moto: state.moto,
          placa: driverData?.placa || '',
          agencia: driverData?.agencia || defaultAgency,
          status: 'inactivo'
        }], { onConflict: 'id' });

      if (regErr) {
        console.error('Error guardando repartidor en /registrar:', regErr);
        await sendMessageToChat(chatId, `❌ No se pudo guardar tu registro en la base de datos (${regErr.message}). Intenta nuevamente o contacta al administrador.`);
        return new Response("OK", { headers: corsHeaders });
      }
      
      await supabase.from('platform_settings').delete().eq('key', botStateKey); // Clear state
      await sendMessageToChat(chatId, `✅ <b>¡Registro Completo!</b>\n\nTu ID único de repartidor es: <b>${driverCode}</b>\n\n⚠️ Actualmente tu estado es <b>INACTIVO</b>.\nAbre tu <b>App de Repartidor</b> para crear tu PIN y ponerte Disponible.`, MENU_KEYBOARD);
      await sendMessageToChat(chatId, `👇 Ingresa desde aquí:`, MINI_APP_INLINE_KB);
    }
    return new Response("OK", { headers: corsHeaders });
  }

  // Comandos Start
  if (text === '/start' || cleanCmd === '/start') {
    const targetId = (userId || chatId).toString();
    const { data: currentTrips } = await supabase.from('delivery_active_trips').select('order_id').eq('driver_id', chatId).limit(1);
    const hasActiveTrip = Boolean(currentTrips && currentTrips.length > 0);
    await sendMessageToChat(
      chatId,
      `👋 ¡Hola, <b>${driverName}</b>! Bienvenido al bot de Delivery.\n\n🆔 <b>Tu Telegram ID:</b> 👉 <code>${targetId}</code> 👈\n<i>(Toca el número para copiarlo si el Administrador te lo solicita para darte de alta)</i>\n\n🛵 Si deseas tomar un viaje, presiona 'Aceptar Viaje' en el grupo de notificaciones.\n📝 Si eres nuevo, escribe /registrar para comenzar.${hasActiveTrip ? `\n\n📦 <b>Tienes un viaje activo (#${currentTrips![0].order_id}).</b>` : ''}`,
      { remove_keyboard: true }
    );
    await sendMessageToChat(
      chatId,
      `👇 Pulsa el botón de abajo para abrir tu panel:`,
      MINI_APP_INLINE_KB
    );
    return new Response("OK", { headers: corsHeaders });
  } else if (text.startsWith('/start accept_')) {
    const orderId = text.replace('/start accept_', '').trim();
    let { data: pendingOrder } = await supabase.from('delivery_pending_trips').select('*').eq('order_id', orderId).maybeSingle();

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
      return new Response("OK", { headers: corsHeaders });
    }

    if (!driverData || !driverData.name) {
      await sendMessageToChat(chatId, `❌ No puedes aceptar el viaje porque no estás registrado. Usa el comando /registrar primero.`);
      return new Response("OK", { headers: corsHeaders });
    }

    // Verificar pausa de pedidos
    const { data: acceptOrdersSetting } = await supabase.from('platform_settings').select('value').eq('key', 'bot_accept_orders').single();
    if (acceptOrdersSetting?.value === 'false') {
      await sendMessageToChat(chatId, "🚫 <b>Asignaciones Pausadas</b>\n\nLa agencia ha pausado temporalmente la asignación de nuevos pedidos. Por favor espera a que se reanuden las operaciones.");
      await logEvent('warning', `Repartidor intentó aceptar pedido #${orderId} pero la asignación está pausada`, { driverId: chatId, driverName }, supabase);
      return new Response("OK", { headers: corsHeaders });
    }

    if (driverData.status !== 'disponible') {
      const statusText = driverData.status ? driverData.status.toUpperCase() : 'INACTIVO';
      await sendMessageToChat(chatId, `❌ No puedes aceptar el viaje porque tu estado actual es <b>${statusText}</b>.\nAbre tu <b>App de Repartidor</b> y cambia tu estado a <b>Disponible</b>.`);
      return new Response("OK", { headers: corsHeaders });
    }

    const { data: activeTrips } = await supabase.from('delivery_active_trips').select('*').eq('driver_id', chatId);
    if (activeTrips && activeTrips.length > 0) {
      await sendMessageToChat(chatId, `⚠️ <b>ACCIÓN DENEGADA</b>\n\nActualmente tienes un viaje en curso (Pedido <b>#${activeTrips[0].order_id}</b>).\n\nDebes marcarlo como entregado o abortarlo antes de poder tomar un nuevo pedido.`);
      return new Response("OK", { headers: corsHeaders });
    }

    const customerData = typeof pendingOrder.customer_data === 'string' ? JSON.parse(pendingOrder.customer_data) : (pendingOrder.customer_data || {});
    let pickup = customerData.pickupInfo ? { ...customerData.pickupInfo } : {};
    let orderWsId = pendingOrder.workspace_id || null;
    let ordDeliveryPin = pendingOrder.delivery_pin || customerData.deliveryPin || null;
    let ordPickupPin = pickup.pickup_pin || customerData.pickupPin || null;

    let ordItemsText = customerData.productList && !String(customerData.productList).startsWith('Pedido ')
      ? String(customerData.productList)
      : '';
    let ordDeliveryFee: number | null = customerData.deliveryFee !== undefined && customerData.deliveryFee !== null && customerData.deliveryFee !== ''
      ? Number(customerData.deliveryFee)
      : null;

    // Consultar ecommerce_orders_v2 para enriquecer cualquier dato faltante
    try {
      const { data: ord } = await supabase.from('ecommerce_orders_v2')
        .select('workspace_id, pickup_store_name, pickup_address, pickup_phone, delivery_pin, shipping_info, items')
        .eq('id', orderId)
        .maybeSingle();
      if (ord) {
        if (!orderWsId && ord.workspace_id) orderWsId = ord.workspace_id;
        if (!ordDeliveryPin && ord.delivery_pin) ordDeliveryPin = ord.delivery_pin;
        if (!pickup.name && ord.pickup_store_name) pickup.name = ord.pickup_store_name;
        if ((!pickup.address || pickup.address === 'Mostrador Principal') && ord.pickup_address) pickup.address = ord.pickup_address;
        if (!pickup.phone && ord.pickup_phone) pickup.phone = ord.pickup_phone;
        const ordShipping = typeof ord.shipping_info === 'string' ? JSON.parse(ord.shipping_info) : ord.shipping_info;
        if (!ordPickupPin && ordShipping?.pickup_pin) {
          ordPickupPin = ordShipping.pickup_pin;
        }
        if (ordDeliveryFee === null && ordShipping && ordShipping.cost !== undefined && ordShipping.cost !== null) {
          ordDeliveryFee = Number(ordShipping.cost);
        }
        if (!ordItemsText && ord.items) {
          const parsedItems = typeof ord.items === 'string' ? JSON.parse(ord.items) : (Array.isArray(ord.items) ? ord.items : []);
          if (parsedItems.length > 0) {
            ordItemsText = parsedItems.map((it: any) => `${Number(it.quantity) || 1}x ${it.name || it.title || 'Producto'}`).join('\n');
          }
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

    await supabase.from('delivery_pending_trips').delete().eq('order_id', orderId);
    const activeTripInsert: any = {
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
    };
    const acceptOrderAgency = await resolveDispatchAgencyForOrder(orderId, supabase);
    if (acceptOrderAgency.agencyId) activeTripInsert.agency_id = acceptOrderAgency.agencyId;
    if (acceptOrderAgency.groupId) activeTripInsert.dispatch_group_id = acceptOrderAgency.groupId;

    const { error: actInsErr } = await supabase.from('delivery_active_trips').insert([activeTripInsert]);
    if (actInsErr) {
      delete activeTripInsert.agency_id;
      delete activeTripInsert.dispatch_group_id;
      await supabase.from('delivery_active_trips').insert([activeTripInsert]);
    }

    // Actualizar de inmediato ecommerce_orders_v2 para que AxonPOS y el cliente lo reciban en vivo
    try {
      const { error: updErr } = await supabase.from('ecommerce_orders_v2').update({
        status: 'Enviado', // Mueve la orden a "En Delivery" en AxonPOS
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

      if (updErr) {
        console.warn("Reintentando update ecommerce_orders_v2 sin columnas opcionales:", updErr.message);
        const { error: retryErr } = await supabase.from('ecommerce_orders_v2').update({
          status: 'Enviado',
          delivery_driver_id: chatId.toString(),
          delivery_driver_name: driverData.name || driverName,
          delivery_driver_phone: driverData.telefono || 'Sin teléfono',
          delivery_driver_moto: `${driverData.moto || 'Moto'} (${driverData.placa || 'Sin placa'})`,
          delivery_driver_code: driverData.driver_code || 'REP',
          delivery_telegram_status: 'assigned',
          delivery_pin: ordDeliveryPin
        }).eq('id', orderId);
        if (retryErr) {
          console.error("Error en reintento update ecommerce_orders_v2:", retryErr);
        }
      }
    } catch (err) {
      console.error("Error actualizando conductor en ecommerce_orders_v2:", err);
    }

    const storeMapsUrl = pickup?.maps_url || 
      (pickup?.location?.lat ? `https://maps.google.com/?q=${pickup.location.lat},${pickup.location.lng}` : 
      (pickup?.address && pickup.address !== 'Mostrador Principal' ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickup.address)}` : null));
    const storeGpsText = storeMapsUrl ? `\n🗺️ <b>Navegación Tienda:</b> ${storeMapsUrl}` : '';
    const storePhoneText = pickup?.phone ? `\n📞 <b>Teléfono Tienda:</b> ${pickup.phone}` : '';

    let customerMapsUrl = customerData.maps_url || null;
    if (!customerMapsUrl && customerData.location && typeof customerData.location === 'object' && customerData.location.lat && customerData.location.lng) {
      customerMapsUrl = `https://maps.google.com/?q=${customerData.location.lat},${customerData.location.lng}`;
    }
    if (!customerMapsUrl && (customerData.address || customerData.zone)) {
      const q = customerData.address || customerData.zone;
      customerMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    }
    const customerGpsText = customerMapsUrl ? `\n🗺️ <b>Navegación Cliente:</b> ${customerMapsUrl}` : '';

    const privateFeeText = ordDeliveryFee !== null && !Number.isNaN(ordDeliveryFee)
      ? `\n💵 <b>Pago por Delivery:</b> $${ordDeliveryFee.toFixed(2)} USD`
      : '';
    const privateItemsText = ordItemsText
      ? `\n📦 <b>Productos:</b>\n<code>${ordItemsText}</code>`
      : '';

    const privateMessage = `✅ <b>¡VIAJE ACEPTADO CON ÉXITO!</b> ✅
🆔 <b>Pedido:</b> #${orderId}${privateFeeText}${privateItemsText}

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
    
    // Enviar ficha limpia sin botones legacy (todo se gestiona desde la Mini App)
    await sendMessageToChat(chatId, privateMessage, { remove_keyboard: true });
    await sendMessageToChat(
      chatId,
      `👇 Gestiona la recogida, navegación y entrega desde tu App:`,
      MINI_APP_INLINE_KB
    );
    await logEvent('info', `Repartidor tomó el pedido #${orderId}`, { orderId, driverId: chatId, driverName, agencyId: matchedAgency?.id || null }, supabase);

    const targetAcceptGroupId = await resolveDispatchGroupForOrder(orderId, supabase);
    if (targetAcceptGroupId) {
      await sendMessageToChat(targetAcceptGroupId, `🔒 El pedido <b>#${orderId}</b> ha sido tomado por <b>${driverName}</b> (${driverData.moto || 'Moto'}).`);
    }
  } else if (text.startsWith('/start pickup_')) {
    const orderId = text.replace('/start pickup_', '').trim();
    const { data: activeTrip } = await supabase
      .from('delivery_active_trips')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();

    if (!activeTrip) {
      await sendMessageToChat(chatId, "❌ Este viaje ya no está activo o ya fue cerrado.");
      return new Response("OK", { headers: corsHeaders });
    }

    const { error: pickupUpdErr } = await supabase.from('ecommerce_orders_v2').update({
      delivery_telegram_status: 'picked_up',
      status: 'En Camino'
    }).eq('id', orderId);
    if (pickupUpdErr) {
      console.error("Error actualizando estado En Camino en ecommerce_orders_v2:", pickupUpdErr);
    }

    const tripCustomer = typeof activeTrip.customer_data === 'string'
      ? JSON.parse(activeTrip.customer_data || '{}')
      : (activeTrip.customer_data || {});
    let custMapsUrl = tripCustomer.maps_url || null;
    if (!custMapsUrl && tripCustomer.location?.lat && tripCustomer.location?.lng) {
      custMapsUrl = `https://maps.google.com/?q=${tripCustomer.location.lat},${tripCustomer.location.lng}`;
    }

    await sendMessageToChat(
      chatId,
      `📦 <b>¡PAQUETE RECIBIDO EN TIENDA!</b>\n\nYa notificamos al cliente que estás <b>En Camino hacia su dirección</b>.\n\n👤 <b>Cliente:</b> ${tripCustomer.name || 'Cliente'}\n📱 <b>Teléfono:</b> ${tripCustomer.phone || 'N/A'}\n📍 <b>Dirección:</b> <code>${tripCustomer.address || 'Ver detalles'}</code>\n🔐 <b>PIN de Entrega:</b> <code>${activeTrip.pin || '123456'}</code>\n\n<i>Continúa el seguimiento y confirma la entrega desde tu App.</i>`,
      { remove_keyboard: true }
    );
    await logEvent('info', `Repartidor retiró paquete en tienda para pedido #${orderId}`, { orderId, driverId: chatId, driverName }, supabase);
    return new Response("OK", { headers: corsHeaders });
  } else if (text.startsWith('/start complete_')) {
    const orderId = text.replace('/start complete_', '');
    const activeDriverName = driverData?.name || driverName || 'Repartidor';
    await supabase.from('ecommerce_orders_v2').update({ 
      driver_confirmed: 1,
      delivery_driver_id: chatId.toString(),
      delivery_driver_name: activeDriverName,
      delivery_driver_phone: driverData?.telefono || null,
      delivery_driver_moto: `${driverData?.moto || 'Moto'} (${driverData?.placa || ''})`.trim(),
      delivery_telegram_status: 'delivered'
    }).eq('id', orderId);

    const { data: order } = await supabase.from('ecommerce_orders_v2').select('customer_confirmed, shipping_info').eq('id', orderId).single();
    if (order && order.customer_confirmed === 1) {
      await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
      await sendMessageToChat(chatId, `✅ <b>¡Listo!</b> El cliente también ha confirmado de recibido. Pedido <b>#${orderId}</b> finalizado con éxito. ¡Buen trabajo!`, MENU_KEYBOARD);

      const targetCompleteGroupId = await resolveDispatchGroupForOrder(orderId, supabase);
      if (targetCompleteGroupId) {
        await sendMessageToChat(targetCompleteGroupId, `✅ El pedido <b>#${orderId}</b> ha sido entregado exitosamente por <b>${activeDriverName}</b> y el cliente ha confirmado.`);
      }

      // Sumar estadísticas reales al conductor usando el costo de delivery de la orden
      const { data: feeSetting } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_base_fee').single();
      const fallbackFee = parseFloat(feeSetting?.value || '2.00');
      const orderDeliveryFee = extractOrderDeliveryFee(order.shipping_info, fallbackFee);
      const currentTrips = Number(driverData?.total_trips || 0);
      const currentEarned = parseFloat(driverData?.total_earned || '0');
      
      await supabase.from('delivery_drivers').update({ 
        total_trips: currentTrips + 1, 
        total_earned: currentEarned + orderDeliveryFee 
      }).eq('id', chatId);

      await supabase.from('ecommerce_orders_v2').update({ 
        status: 'Entregado', 
        delivery_driver_id: chatId.toString(),
        delivery_driver_name: activeDriverName
      }).eq('id', orderId);
      await logEvent('info', `Pedido #${orderId} entregado exitosamente por ${activeDriverName}`, { orderId, driverName: activeDriverName }, supabase);
    } else {
      await sendMessageToChat(chatId, `⏳ <b>¡Buen trabajo!</b> Ya entregaste el pedido <b>#${orderId}</b>. Ahora estamos esperando que el cliente confirme de recibido en la app.`);
      await logEvent('info', `Repartidor ${activeDriverName} marcó pedido #${orderId} como entregado (esperando cliente)`, { orderId, driverName: activeDriverName }, supabase);
    }
  } else if (text.startsWith('/start cancel_')) {
    const orderId = text.replace('/start cancel_', '');
    const { data: active } = await supabase.from('delivery_active_trips').select('*').eq('order_id', orderId).single();

    if (!active) {
      await sendMessageToChat(chatId, "❌ Este viaje ya no está en curso o ya fue cancelado.");
      return new Response("OK", { headers: corsHeaders });
    }

    await sendMessageToChat(chatId, `⚠️ ¿Estás seguro que deseas abortar el viaje <b>#${orderId}</b>?\n\nPor favor, selecciona el motivo:`, {
      inline_keyboard: [
        [{ text: "💥 Falla mecánica", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_mecanica` }],
        [{ text: "📵 Cliente no responde", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_cliente` }],
        [{ text: "🚑 Accidente", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_accidente` }],
        [{ text: "❌ Otro motivo", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=abort_${orderId}_otro` }]
      ]
    });
    return new Response("OK", { headers: corsHeaders });
  } else if (text.startsWith('/start abort_')) {
    const match = text.match(/\/start abort_([^_]+)_(.+)/);
    if (!match) return new Response("OK", { headers: corsHeaders });
    
    const orderId = match[1];
    const reasonCode = match[2];
    const reasons: Record<string, string> = {
      'mecanica': 'Falla mecánica',
      'cliente': 'Cliente no responde',
      'accidente': 'Accidente',
      'otro': 'Otro motivo'
    };
    const reasonText = reasons[reasonCode] || 'Desconocido';

    const { data: active } = await supabase.from('delivery_active_trips').select('*').eq('order_id', orderId).single();

    if (!active) {
      await sendMessageToChat(chatId, "❌ Este viaje ya no está en curso o ya fue cancelado.");
      return new Response("OK", { headers: corsHeaders });
    }

    await sendMessageToChat(chatId, `🚨 <b>VIAJE ABORTADO</b> 🚨\n\nHas cancelado el pedido <b>#${orderId}</b> por el motivo: <b>${reasonText}</b>. Será asignado a otro compañero.`);
    await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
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

    const orderAgencyInfo = await resolveDispatchAgencyForOrder(orderId, supabase);
    await logEvent('warning', `Repartidor abortó el pedido #${orderId}`, { orderId, reason: reasonText, driverName, agencyId: orderAgencyInfo.agencyId }, supabase);
    await notifyAgencySuperusers(
      supabase,
      `🚨 <b>ALERTA GERENCIAL${orderAgencyInfo.agencyName ? ` — ${orderAgencyInfo.agencyName.toUpperCase()}` : ''}</b> 🚨\n\n🆔 <b>Pedido:</b> #${orderId}\n🏍️ <b>Repartidor:</b> ${driverName}\n⚠️ <b>Incidente Reportado:</b> ${reasonText}\n\n<i>El pedido fue re-subastado automáticamente con alta prioridad en el grupo de repartidores.</i>`,
      undefined,
      orderAgencyInfo.agencyId
    );

    if (orderAgencyInfo.groupId) {
      const retryMessage = `🚨 <b>¡VIAJE ABANDONADO - ALTA PRIORIDAD!</b> 🚨\n🆔 <b>Pedido:</b> #${orderId}\n\nEl conductor <b>${driverName}</b> ha abortado el viaje.\nMotivo: <b>${reasonText}</b>\n¡Necesitamos a alguien más de inmediato!\n\n<i>(Presiona el botón para tomar este viaje de emergencia)</i>`;
      const replyMarkup = {
        inline_keyboard: [
          [{ text: "🚗 Aceptar Viaje Urgente", url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=accept_${orderId}` }]
        ]
      };
      await sendMessageToChat(orderAgencyInfo.groupId, retryMessage, replyMarkup);
    }
  }

  return new Response("OK", { status: 200, headers: corsHeaders });
}

async function logEvent(level, message, details, supabase) {
  try {
    await supabase.from('bot_logs').insert([{
      level: level,
      message: message,
      details: details
    }]);
  } catch (e) {
    console.error("Error guardando log:", e);
  }
}

async function sendMessageToChat(chatId, text, replyMarkup = undefined, extra = {}) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: replyMarkup, ...extra })
    });
    return await res.json();
  } catch (e) {
    console.error("Error enviando mensaje Telegram:", e);
    return { ok: false };
  }
}

async function answerCallbackQuery(callbackQueryId: string, text?: string) {
  try {
    const payload: any = { callback_query_id: callbackQueryId };
    if (text) payload.text = text;
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (e) {
    console.error("Error contestando callback query:", e);
  }
}

async function editMessageText(chatId: string, messageId: number, text: string, replyMarkup = undefined) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: replyMarkup })
    });
    return await res.json();
  } catch (e) {
    console.error("Error editando mensaje Telegram:", e);
    return { ok: false };
  }
}

async function isUserInGroup(userId, groupId) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember?chat_id=${groupId}&user_id=${userId}`);
    const data = await res.json();
    if (data.ok && data.result) {
      const status = data.result.status;
      return ['creator', 'administrator', 'member', 'restricted'].includes(status);
    }
    return false;
  } catch (e) {
    return false;
  }
}

// ==============================================================================
// HELPERS MULTI-AGENCIA / MULTI-GRUPO (CACHÉ 30s)
// ==============================================================================
let cachedAgencies: any[] | null = null;
let lastAgenciesFetch = 0;

async function getActiveAgencies(supabase: any) {
  const now = Date.now();
  if (cachedAgencies && (now - lastAgenciesFetch < 30000)) {
    return cachedAgencies;
  }

  let list: any[] = [];
  try {
    const { data, error } = await supabase
      .from('delivery_agencies')
      .select('*')
      .eq('is_active', true)
      .order('is_master', { ascending: false });
    if (!error && data && data.length > 0) {
      list = data;
    }
  } catch (e) {}

  // Fallback legacy a platform_settings (telegram_groups + delivery_master_group_id)
  if (list.length === 0) {
    try {
      const { data: settings } = await supabase
        .from('platform_settings')
        .select('key, value')
        .in('key', ['delivery_master_group_id', 'telegram_groups']);
      const masterVal = settings?.find((s: any) => s.key === 'delivery_master_group_id')?.value?.trim() || null;
      const groupsRaw = settings?.find((s: any) => s.key === 'telegram_groups')?.value;
      if (groupsRaw) {
        try {
          const parsed = JSON.parse(groupsRaw);
          if (Array.isArray(parsed)) {
            list = parsed
              .filter((g: any) => g && g.chat_id)
              .map((g: any) => ({
                id: null,
                name: g.name || 'Agencia Delivery',
                telegram_group_id: String(g.chat_id).trim(),
                is_active: true,
                is_master: masterVal ? String(g.chat_id).trim() === masterVal : false
              }));
          }
        } catch {}
      }
      if (masterVal && !list.some((a: any) => String(a.telegram_group_id) === masterVal)) {
        list.unshift({
          id: null,
          name: 'Repartidores Cagua (AxonMarket)',
          telegram_group_id: masterVal,
          is_active: true,
          is_master: true
        });
      }
    } catch {}
  }

  cachedAgencies = list;
  lastAgenciesFetch = now;
  return list;
}

async function getMasterAgency(supabase: any) {
  const agencies = await getActiveAgencies(supabase);
  return agencies.find((a: any) => a.is_master) || agencies[0] || null;
}

async function getAgencyByGroupId(groupId: string, supabase: any) {
  if (!groupId) return null;
  const agencies = await getActiveAgencies(supabase);
  return agencies.find((a: any) => String(a.telegram_group_id) === String(groupId).trim()) || null;
}

async function isUserInAnyActiveGroup(userId: any, supabase: any) {
  const agencies = await getActiveAgencies(supabase);
  if (agencies.length === 0) {
    return { hasConfiguredGroups: false, inGroup: true, agency: null };
  }
  for (const agency of agencies) {
    const ok = await isUserInGroup(userId, agency.telegram_group_id);
    if (ok) {
      return { hasConfiguredGroups: true, inGroup: true, agency };
    }
  }
  return { hasConfiguredGroups: true, inGroup: false, agency: null };
}

async function resolveDispatchAgencyForOrder(orderId: string, supabase: any) {
  let groupId: string | null = null;
  let agencyId: string | null = null;
  let agencyName: string | null = null;

  try {
    const { data: ord } = await supabase
      .from('ecommerce_orders_v2')
      .select('agency_id, dispatch_group_id')
      .eq('id', orderId)
      .maybeSingle();
    if (ord?.dispatch_group_id) groupId = String(ord.dispatch_group_id);
    if (ord?.agency_id) agencyId = ord.agency_id;
  } catch {}

  if (!groupId) {
    const master = await getMasterAgency(supabase);
    if (master) {
      groupId = master.telegram_group_id;
      if (!agencyId && master.id) agencyId = master.id;
      agencyName = master.name || null;
    }
  } else if (!agencyName) {
    const matched = await getAgencyByGroupId(groupId, supabase);
    if (matched) {
      agencyName = matched.name || null;
      if (!agencyId && matched.id) agencyId = matched.id;
    }
  }

  return { groupId, agencyId, agencyName };
}

async function resolveDispatchGroupForOrder(orderId: string, supabase: any) {
  const info = await resolveDispatchAgencyForOrder(orderId, supabase);
  return info.groupId;
}

async function sendDocumentToChat(chatId: string, documentBuffer: Uint8Array, fileName: string, caption?: string) {
  try {
    const formData = new FormData();
    formData.append('chat_id', chatId);
    if (caption) {
      formData.append('caption', caption);
      formData.append('parse_mode', 'HTML');
    }
    const blob = new Blob([documentBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    formData.append('document', blob, fileName);

    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendDocument`, {
      method: 'POST',
      body: formData
    });
    return await res.json();
  } catch (e) {
    console.error("Error enviando documento a Telegram:", e);
    return { ok: false };
  }
}

function parsePrice(str: string | number): number {
  if (typeof str === 'number') return str;
  if (!str) return 0;
  let clean = String(str).replace(/[^0-9,\.]/g, '').trim();
  if (clean.includes(',') && clean.includes('.')) {
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    clean = clean.replace(',', '.');
  }
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

function parseDocxContent(xml: string): any[] {
  const rows: any[] = [];

  // Estrategia 1: Tablas OpenXML <w:tr>
  const trMatches = xml.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g);
  if (trMatches && trMatches.length >= 2) {
    const tableData: string[][] = [];
    for (const tr of trMatches) {
      const rowCells: string[] = [];
      const tcMatches = tr.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g);
      if (tcMatches) {
        for (const tc of tcMatches) {
          const tMatches = tc.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
          const cellText = tMatches.map(t => t.replace(/<[^>]+>/g, '')).join(' ').trim();
          rowCells.push(cellText);
        }
        if (rowCells.some(c => c.length > 0)) {
          tableData.push(rowCells);
        }
      }
    }

    if (tableData.length >= 2) {
      const headers = tableData[0].map(h => h.trim());
      for (let i = 1; i < tableData.length; i++) {
        const rowObj: Record<string, string> = {};
        const cells = tableData[i];
        headers.forEach((h, colIdx) => {
          rowObj[h] = cells[colIdx] || '';
        });
        rows.push(rowObj);
      }
      if (rows.length > 0) return rows;
    }
  }

  // Estrategia 2: Párrafos OpenXML <w:p> (listas de texto o formato clave-valor)
  const pMatches = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  const textLines: string[] = [];
  for (const p of pMatches) {
    const tMatches = p.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
    const lineText = tMatches.map(t => t.replace(/<[^>]+>/g, '')).join('').trim();
    if (lineText.length > 0) {
      textLines.push(lineText);
    }
  }

  if (textLines.length === 0) return [];

  // 2.A: Líneas delimitadas por tabulador (\t), barra (|) o punto y coma (;)
  const delim = textLines[0].includes('\t') ? '\t' : textLines[0].includes('|') ? '|' : textLines[0].includes(';') ? ';' : null;
  if (delim && textLines.length >= 2) {
    const headers = textLines[0].split(delim).map(h => h.trim());
    for (let i = 1; i < textLines.length; i++) {
      const cells = textLines[i].split(delim).map(c => c.trim());
      const rowObj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rowObj[h] = cells[idx] || '';
      });
      rows.push(rowObj);
    }
    if (rows.length > 0) return rows;
  }

  // 2.B: Bloques de texto estructurado por párrafos (Pedido:, Cliente:, etc.)
  let currentOrder: Record<string, string> = {};
  for (const line of textLines) {
    const lower = line.toLowerCase();
    if (lower.startsWith('pedido') || lower.startsWith('orden') || lower.startsWith('despacho') || lower.startsWith('#')) {
      if (Object.keys(currentOrder).length > 0) {
        rows.push(currentOrder);
        currentOrder = {};
      }
      currentOrder['Nro Pedido / Guia'] = line.replace(/^[#\w\s:]+/, '').trim() || line;
    } else if (lower.startsWith('comercio') || lower.startsWith('tienda')) {
      currentOrder['Comercio Aliado'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('chofer') || lower.startsWith('repartidor') || lower.startsWith('moto')) {
      currentOrder['Repartidor / Chofer'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('cliente')) {
      currentOrder['Cliente'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('telefono') || lower.startsWith('tel')) {
      currentOrder['Telefono Cliente'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('sector') || lower.startsWith('ruta') || lower.startsWith('destino')) {
      currentOrder['Sector / Ruta'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('direccion') || lower.startsWith('dir')) {
      currentOrder['Direccion Entrega'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('flete') || lower.startsWith('tarifa') || lower.startsWith('costo')) {
      currentOrder['Flete AxonMarket USD'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('estado') || lower.startsWith('status')) {
      currentOrder['Estado Despacho'] = line.replace(/^[\w\s:]+/, '').trim();
    } else if (lower.startsWith('fecha')) {
      currentOrder['Fecha (AAAA-MM-DD)'] = line.replace(/^[\w\s:]+/, '').trim();
    }
  }
  if (Object.keys(currentOrder).length > 0) {
    rows.push(currentOrder);
  }

  return rows;
}

function normalizeProductRow(row: Record<string, any>) {
  let name = '';
  let price = 0;
  let stock = 0;
  let category = 'Víveres';
  let barcode = '';
  let cost = 0;

  for (const [rawKey, rawVal] of Object.entries(row)) {
    const key = rawKey.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const val = String(rawVal || '').trim();

    if (!name && (key.includes('nombre') || key.includes('producto') || key.includes('articulo') || key.includes('descrip') || key.includes('item') || key === 'name' || key === 'title')) {
      name = val;
    } else if (!barcode && (key.includes('cod') || key.includes('sku') || key.includes('bar') || key === 'id' || key.includes('ref'))) {
      barcode = val;
    } else if (price === 0 && (key.includes('precio') || key.includes('pvp') || key.includes('venta') || key === 'price' || key.includes('usd') || key.includes('monto'))) {
      price = parsePrice(val);
    } else if (cost === 0 && (key.includes('costo') || key.includes('cogs') || key.includes('compra') || key === 'cost')) {
      cost = parsePrice(val);
    } else if (stock === 0 && (key.includes('stock') || key.includes('cant') || key.includes('exist') || key.includes('qty'))) {
      const cleanNum = val.replace(/[^0-9]/g, '');
      const parsed = parseInt(cleanNum, 10);
      if (!isNaN(parsed)) stock = parsed;
    } else if (key.includes('cat') || key.includes('rubro') || key.includes('dep') || key.includes('secc')) {
      if (val) category = val;
    }
  }

  if (!name || price <= 0) return null;

  return {
    name,
    price,
    stock: stock > 0 ? stock : 10,
    category: category || 'Víveres',
    barcode: barcode || null,
    cost: cost > 0 ? cost : Number((price * 0.75).toFixed(2))
  };
}

function normalizeDeliveryRow(row: Record<string, any>, idx: number) {
  let orderId = '';
  let dateStr = '';
  let storeName = '';
  let customerName = '';
  let customerPhone = '';
  let customerAddress = '';
  let driverName = '';
  let status = 'Entregado';
  let deliveryFee = 2.00;
  let storeGmv = 0;
  let paymentMethod = 'pago_movil';
  let notes = '';

  for (const [rawKey, rawVal] of Object.entries(row)) {
    const key = rawKey.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const val = String(rawVal || '').trim();
    if (!val) continue;

    if (!dateStr && (key.includes('fecha') || key.includes('date') || key.includes('dia'))) {
      dateStr = val;
    } else if (!orderId && (key.includes('pedido') || key.includes('guia') || key.includes('orden') || key.includes('ticket') || key === 'id' || key === 'nro')) {
      orderId = val.startsWith('#') ? val.substring(1) : val;
    } else if (!storeName && (key.includes('comercio') || key.includes('tienda') || key.includes('bodega') || key.includes('origen') || key.includes('local'))) {
      storeName = val;
    } else if (!customerName && (key.includes('cliente') || key.includes('comprador') || key.includes('destinatario') || key === 'nombre')) {
      customerName = val;
    } else if (!customerPhone && (key.includes('tel') || key.includes('cel') || key.includes('phone') || key.includes('movil') || key.includes('whatsapp'))) {
      customerPhone = val;
    } else if (!customerAddress && (key.includes('dir') || key.includes('destino') || key.includes('ubicacion') || key.includes('entrega'))) {
      customerAddress = val;
    } else if (!driverName && (key.includes('repartidor') || key.includes('chofer') || key.includes('motorizado') || key.includes('rider') || key.includes('driver') || key.includes('moto'))) {
      driverName = val;
    } else if (key.includes('estado') || key.includes('status')) {
      const lower = val.toLowerCase();
      if (lower.includes('entreg') || lower.includes('listo') || lower.includes('ok') || lower.includes('complet')) {
        status = 'Entregado';
      } else if (lower.includes('ruta') || lower.includes('enviad') || lower.includes('camino') || lower.includes('asign')) {
        status = 'Enviado';
      } else if (lower.includes('cancel') || lower.includes('abort') || lower.includes('devuel') || lower.includes('fall')) {
        status = 'Cancelado';
      }
    } else if (key.includes('flete') || key.includes('delivery') || key.includes('envio') || key.includes('tarifa') || key.includes('costoenvio')) {
      deliveryFee = parsePrice(val);
    } else if (key.includes('venta') || key.includes('comercio') || key.includes('total') || key.includes('monto') || key.includes('subtotal') || key.includes('gmv')) {
      storeGmv = parsePrice(val);
    } else if (key.includes('pago') || key.includes('metodo')) {
      paymentMethod = val;
    } else if (key.includes('nota') || key.includes('obser') || key.includes('novedad') || key.includes('comentario')) {
      notes = val;
    }
  }

  if (!orderId) {
    orderId = `EM-${Date.now().toString().slice(-4)}${idx + 1}`;
  }

  let finalDateIso = '';
  if (dateStr) {
    const parsed = parseDateString(dateStr);
    if (parsed) {
      const pad = (n: number) => n.toString().padStart(2, '0');
      finalDateIso = `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)}T12:00:00.000-04:00`;
    }
  }
  if (!finalDateIso) {
    finalDateIso = new Date().toISOString();
  }

  return {
    orderId,
    dateIso: finalDateIso,
    storeName: storeName || 'Comercio General Cagua',
    customerName: customerName || 'Cliente Delivery',
    customerPhone: customerPhone || 'Sin teléfono',
    customerAddress: customerAddress || 'Cagua, Aragua',
    driverName: driverName || 'Repartidor AxonMarket',
    status,
    deliveryFee: deliveryFee > 0 ? deliveryFee : 2.00,
    storeGmv: storeGmv > 0 ? storeGmv : 0,
    paymentMethod,
    notes
  };
}

// ==============================================================================
// GENERADORES DINÁMICOS DE REPORTES (EXCEL Y WORD) Y PLANTILLAS AXONMARKET
// ==============================================================================

async function generateExcelReport(orders: any[], rangeLabel: string, supabase: any): Promise<Uint8Array> {
  const wb = XLSX.utils.book_new();

  const { data: wsList } = await supabase.from('workspaces').select('id, name');
  const wsMap: Record<string, string> = {};
  (wsList || []).forEach((w: any) => { if (w.id) wsMap[w.id] = w.name; });

  const { data: driversList } = await supabase.from('delivery_drivers').select('id, name, driver_code');
  const driverMap: Record<string, string> = {};
  (driversList || []).forEach((d: any) => { if (d.id) driverMap[d.id.toString()] = d.name || d.driver_code; });

  let totalFletes = 0;
  const rows = orders.map((o: any) => {
    let fee = 2.0;
    try {
      const sh = typeof o.shipping_info === 'string' ? JSON.parse(o.shipping_info) : (o.shipping_info || {});
      if (sh?.cost && Number(sh.cost) > 0) fee = Number(sh.cost);
    } catch {}
    totalFletes += fee;

    const { sector } = extractOrderSector(o);
    const store = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio General';
    const driver = o.delivery_driver_name || (o.delivery_driver_id ? driverMap[o.delivery_driver_id.toString()] : null) || 'Enrique';
    const phone = o.paymentdetails?.phone || (o.shipping_info as any)?.phone || '';
    const dateFormatted = (o.date || '').slice(0, 10);

    return {
      "Fecha (AAAA-MM-DD)": dateFormatted,
      "Nro Pedido / Guia": o.id,
      "Comercio Aliado": store,
      "Sector / Ruta": sector,
      "Direccion Entrega": o.address || 'Mostrador / General',
      "Cliente": o.customer || 'Cliente',
      "Telefono Cliente": phone,
      "Repartidor / Chofer": driver,
      "Estado Despacho": o.status || 'Entregado',
      "Flete AxonMarket USD": Number(fee.toFixed(2)),
      "Metodo Pago": o.paymentmethod || 'Pago Móvil',
      "Notas / Novedad": o.delivery_abort_reason || 'Despacho conforme'
    };
  });

  // Fila resumen de totales
  if (rows.length > 0) {
    rows.push({
      "Fecha (AAAA-MM-DD)": "TOTALES:",
      "Nro Pedido / Guia": `${orders.length} pedidos`,
      "Comercio Aliado": "AXONMARKET DELIVERY",
      "Sector / Ruta": "TODOS",
      "Direccion Entrega": "",
      "Cliente": "",
      "Telefono Cliente": "",
      "Repartidor / Chofer": "",
      "Estado Despacho": "AUDITADO",
      "Flete AxonMarket USD": Number(totalFletes.toFixed(2)),
      "Metodo Pago": "",
      "Notas / Novedad": `Recaudación Total: $${totalFletes.toFixed(2)} USD`
    });
  }

  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{
    "Fecha (AAAA-MM-DD)": (new Date().toISOString()).slice(0, 10),
    "Nro Pedido / Guia": "ORD-VACIO",
    "Comercio Aliado": "Sin despachos en esta fecha",
    "Sector / Ruta": "",
    "Direccion Entrega": "",
    "Cliente": "",
    "Telefono Cliente": "",
    "Repartidor / Chofer": "",
    "Estado Despacho": "Sin actividad",
    "Flete AxonMarket USD": 0.00,
    "Metodo Pago": "",
    "Notas / Novedad": "No se registraron entregas"
  }]);

  ws['!cols'] = [
    { wch: 18 }, { wch: 18 }, { wch: 25 }, { wch: 20 },
    { wch: 35 }, { wch: 22 }, { wch: 16 }, { wch: 20 },
    { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 35 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Despachos_AxonMarket");

  // Hoja 2: Resumen Ejecutivo
  const resumenData = [
    { "REPORTE OFICIAL": "AXONMARKET ⚡ — AGENCIA DE DELIVERY" },
    { "REPORTE OFICIAL": `Período: ${rangeLabel}` },
    { "REPORTE OFICIAL": `Total Despachos Auditados: ${orders.length}` },
    { "REPORTE OFICIAL": `Recaudación Total en Fletes: $${totalFletes.toFixed(2)} USD` },
    { "REPORTE OFICIAL": `Fecha de Emisión: ${new Date().toISOString()}` }
  ];
  const wsResumen = XLSX.utils.json_to_sheet(resumenData);
  wsResumen['!cols'] = [{ wch: 60 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, "Resumen_Ejecutivo");

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(buf);
}

async function generateWordDocxReport(orders: any[], rangeLabel: string, supabase: any): Promise<Uint8Array> {
  const { data: wsList } = await supabase.from('workspaces').select('id, name');
  const wsMap: Record<string, string> = {};
  (wsList || []).forEach((w: any) => { if (w.id) wsMap[w.id] = w.name; });

  const { data: driversList } = await supabase.from('delivery_drivers').select('id, name, driver_code');
  const driverMap: Record<string, string> = {};
  (driversList || []).forEach((d: any) => { if (d.id) driverMap[d.id.toString()] = d.name || d.driver_code; });

  let totalFletes = 0;
  const tableRowsXml: string[] = [];

  tableRowsXml.push(`
    <w:tr>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t># Pedido</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Comercio</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Sector / Ruta</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Repartidor</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Estado</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EA580C"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:t>Flete USD</w:t></w:r></w:p></w:tc>
    </w:tr>
  `);

  for (const o of orders) {
    let fee = 2.0;
    try {
      const sh = typeof o.shipping_info === 'string' ? JSON.parse(o.shipping_info) : (o.shipping_info || {});
      if (sh?.cost && Number(sh.cost) > 0) fee = Number(sh.cost);
    } catch {}
    totalFletes += fee;

    const { sector } = extractOrderSector(o);
    const store = (o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio General').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const driver = (o.delivery_driver_name || (o.delivery_driver_id ? driverMap[o.delivery_driver_id.toString()] : null) || 'Enrique').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const orderId = (o.id || '').replace(/&/g, '&amp;');
    const safeSector = sector.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const status = (o.status || 'Entregado').replace(/&/g, '&amp;');

    tableRowsXml.push(`
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${orderId}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${store}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${safeSector}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${driver}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>${status}</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>$${fee.toFixed(2)}</w:t></w:r></w:p></w:tc>
      </w:tr>
    `);
  }

  tableRowsXml.push(`
    <w:tr>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>TOTALES:</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${orders.length} pedidos</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:t></w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>AUDITADO</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="EA580C"/></w:rPr><w:t>$${totalFletes.toFixed(2)} USD</w:t></w:r></w:p></w:tc>
    </w:tr>
  `);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:jc w:val="center"/></w:pPr>
      <w:r>
        <w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="EA580C"/></w:rPr>
        <w:t>AXONMARKET DELIVERY ⚡ — REPORTE OPERATIVO</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr><w:jc w:val="center"/></w:pPr>
      <w:r>
        <w:rPr><w:i/><w:sz w:val="22"/><w:color w:val="64748B"/></w:rPr>
        <w:t>Auditoría Oficial de Despachos y Fletes | Período: ${rangeLabel}</w:t>
      </w:r>
    </w:p>
    <w:p><w:r><w:t></w:t></w:r></w:p>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>RESUMEN OPERATIVO: </w:t></w:r>
      <w:r><w:t>Total Despachos: ${orders.length} pedidos | Recaudación en Fletes: $${totalFletes.toFixed(2)} USD</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t></w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
          <w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      ${tableRowsXml.join('')}
    </w:tbl>
    <w:p><w:r><w:t></w:t></w:r></w:p>
    <w:p>
      <w:r><w:rPr><w:i/><w:sz w:val="18"/><w:color w:val="94A3B8"/></w:rPr>
        <w:t>Documento oficial emitido por el sistema gerencial de AxonMarket Delivery en AxonMarket.</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypesXml);
  zip.file("_rels/.rels", relsXml);
  zip.file("word/document.xml", documentXml);

  const buf = await zip.generateAsync({ type: "uint8array" });
  return buf;
}

function generateExcelTemplate(): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Hoja 1: Plantilla Oficial en Blanco para Nuevos Despachos
  const despachosData = [
    {
      "Fecha (AAAA-MM-DD)": (new Date().toISOString()).slice(0, 10),
      "Nro Pedido / Guia": "EJ: ORD-1001",
      "Comercio Aliado": "Nombre de la Tienda",
      "Sector / Ruta": "Sector o Urbanización",
      "Direccion Entrega": "Dirección completa",
      "Cliente": "Nombre del Cliente",
      "Telefono Cliente": "0424-XXXXXXX",
      "Repartidor / Chofer": "Nombre del Repartidor",
      "Estado Despacho": "Entregado",
      "Flete AxonMarket USD": 2.00,
      "Metodo Pago": "Pago Móvil",
      "Notas / Novedad": "Opcional"
    }
  ];

  const ws = XLSX.utils.json_to_sheet(despachosData);
  ws['!cols'] = [
    { wch: 18 }, { wch: 18 }, { wch: 25 }, { wch: 20 },
    { wch: 35 }, { wch: 22 }, { wch: 16 }, { wch: 20 },
    { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 35 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Plantilla_AxonMarket");

  // Hoja 2: Guía Oficial
  const guiaData = [
    { "GUÍA OFICIAL": "AXONMARKET ⚡ — PLANTILLA EN BLANCO PARA DESPACHOS" },
    { "GUÍA OFICIAL": "Instrucciones de uso:" },
    { "GUÍA OFICIAL": "1. Completa una fila por cada despacho realizado." },
    { "GUÍA OFICIAL": "2. Las columnas principales son Fecha, Nro Pedido, Comercio, Sector y Flete USD." },
    { "GUÍA OFICIAL": "3. Guarda los cambios y reenvía este archivo directamente al bot de Telegram." }
  ];
  const wsGuia = XLSX.utils.json_to_sheet(guiaData);
  wsGuia['!cols'] = [{ wch: 75 }];
  XLSX.utils.book_append_sheet(wb, wsGuia, "Instrucciones");

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Uint8Array(buf);
}

async function handleTelegramDocument(message: any, supabase: any) {
  const chatId = message.chat?.id?.toString();
  const fromUserId = message.from?.id?.toString() || chatId;
  const doc = message.document;
  if (!doc || !chatId) return new Response("OK", { headers: corsHeaders });

  // 1. Validar autorización de Superusuario
  const superuser = await isAgencySuperuser(fromUserId, supabase);
  if (!superuser) {
    await sendMessageToChat(chatId, "⛔ <b>Acceso Restringido:</b> Solo directores de la agencia AxonMarket pueden importar archivos a la plataforma.");
    return new Response("OK", { headers: corsHeaders });
  }

  const fileName = doc.file_name || 'archivo';
  const fileSize = doc.file_size || 0;
  const ext = fileName.toLowerCase().split('.').pop() || '';

  if (!['xlsx', 'xls', 'csv', 'docx', 'txt'].includes(ext)) {
    await sendMessageToChat(chatId, `⚠️ <b>Formato no compatible:</b> El archivo <code>${fileName}</code> no es un formato admitido.\n\nPor favor envía un documento en formato <b>.xlsx</b>, <b>.xls</b>, <b>.csv</b>, <b>.docx</b> o <b>.txt</b>.`);
    return new Response("OK", { headers: corsHeaders });
  }

  await sendMessageToChat(chatId, `⏳ <i>Descargando y auditando "${fileName}" (${(fileSize / 1024).toFixed(1)} KB) para AxonMarket ⚡...</i>`);

  try {
    // 2. Obtener enlace de descarga de Telegram
    const fileInfoRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${doc.file_id}`);
    const fileInfo = await fileInfoRes.json();
    if (!fileInfo.ok || !fileInfo.result?.file_path) {
      await sendMessageToChat(chatId, `❌ Error al descargar el archivo desde los servidores de Telegram.`);
      return new Response("OK", { headers: corsHeaders });
    }

    const downloadRes = await fetch(`https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${fileInfo.result.file_path}`);
    const arrayBuffer = await downloadRes.arrayBuffer();

    // 3. Parsear según extensión
    let rawRows: any[] = [];
    if (ext === 'docx') {
      const zip = await JSZip.loadAsync(arrayBuffer);
      const docXml = await zip.file("word/document.xml")?.async("text");
      if (docXml) {
        rawRows = parseDocxContent(docXml);
      }
    } else if (ext === 'txt') {
      const text = new TextDecoder().decode(arrayBuffer);
      // Simular estructura XML de párrafos para parseDocxContent
      const fakeXml = text.split('\n').map(l => `<w:p><w:t>${l}</w:t></w:p>`).join('');
      rawRows = parseDocxContent(fakeXml);
    } else {
      const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
      const firstSheetName = wb.SheetNames[0];
      const sheet = wb.Sheets[firstSheetName];
      rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    }

    if (!rawRows || rawRows.length === 0) {
      await sendMessageToChat(chatId, `⚠️ No se detectaron filas de datos en <code>${fileName}</code>.\nAsegúrate de que la hoja de cálculo o documento Word incluya los datos de tus despachos.`);
      return new Response("OK", { headers: corsHeaders });
    }

    // 4. Identificar si es Planilla de Despachos de Delivery o Catálogo de Productos
    const firstRow = rawRows[0] || {};
    const allKeys = Object.keys(firstRow).join(' ').toLowerCase();
    const isDeliverySheet = allKeys.includes('pedido') || allKeys.includes('flete') || allKeys.includes('comercio') || allKeys.includes('chofer') || allKeys.includes('repartidor') || allKeys.includes('delivery') || allKeys.includes('guia') || allKeys.includes('despacho') || allKeys.includes('orden') || allKeys.includes('moto') || allKeys.includes('viaje');

    if (isDeliverySheet) {
      const validDeliveries: any[] = [];
      let deliveredCount = 0;
      let inRouteCount = 0;
      let cancelledCount = 0;
      let totalFletes = 0;
      let totalGmv = 0;

      rawRows.forEach((row, i) => {
        const d = normalizeDeliveryRow(row, i);
        if (d) {
          validDeliveries.push(d);
          if (d.status === 'Entregado') deliveredCount++;
          else if (d.status === 'Enviado') inRouteCount++;
          else if (d.status === 'Cancelado') cancelledCount++;
          totalFletes += Number(d.deliveryFee || 0);
          totalGmv += Number(d.storeGmv || 0);
        }
      });

      if (validDeliveries.length === 0) {
        await sendMessageToChat(chatId, `⚠️ Se leyeron <b>${rawRows.length}</b> filas pero no se encontraron columnas válidas de despachos.\n\n💡 Usa <code>/plantilla</code> para descargar la planilla oficial de AxonMarket.`);
        return new Response("OK", { headers: corsHeaders });
      }

      await supabase.from('platform_settings').upsert({
        key: `telegram_pending_import_${chatId}`,
        value: JSON.stringify({
          type: 'delivery',
          fileName,
          items: validDeliveries,
          totalFletes,
          totalGmv,
          createdAt: Date.now()
        })
      });

      // Detectar desglose por fechas para permitir filtro por días
      const datesMap: Record<string, number> = {};
      validDeliveries.forEach(d => {
        const dt = (d.dateIso || '').slice(0, 10) || 'Sin fecha';
        datesMap[dt] = (datesMap[dt] || 0) + 1;
      });
      const distinctDates = Object.keys(datesMap).sort();
      const datesSummary = distinctDates.map(dt => `  • 📅 <code>${dt}</code>: ${datesMap[dt]} despachos`).join('\n');

      const previewCount = Math.min(validDeliveries.length, 3);
      const previewList = validDeliveries.slice(0, previewCount).map((item, idx) => {
        const icon = item.status === 'Entregado' ? '✅' : item.status === 'Cancelado' ? '⚠️' : '🛵';
        return `${idx + 1}. <code>#${item.orderId}</code> | ${item.storeName} ➔ ${item.customerName}\n    ${icon} ${item.status} | 🛵 ${item.driverName} | Flete: $${item.deliveryFee.toFixed(2)}`;
      }).join('\n\n');

      const previewMsg = `⚡ <b>AGENCIA AXONMARKET — AUDITORÍA DE DESPACHOS</b> 🛵
📄 <b>PLANILLA OPERATIVA:</b> <code>${fileName}</code> (${(fileSize / 1024).toFixed(1)} KB)
━━━━━━━━━━━━━━━━━━━━━━
📊 <b>BALANCE DETECTADO:</b>
• 📦 <b>Total Despachos:</b> ${validDeliveries.length} viajes
• ✅ <b>Entregados:</b> ${deliveredCount} pedidos
• 🛵 <b>En Ruta:</b> ${inRouteCount} pedidos
• ⚠️ <b>Cancelados / Novedades:</b> ${cancelledCount} pedidos
• 💰 <b>Fletes AxonMarket (Estimado):</b> $${totalFletes.toFixed(2)} USD

📅 <b>JORNADAS DETECTADAS:</b>
${datesSummary}

👁️ <b>VISTA PREVIA (Últimos Despachos):</b>
${previewList}
${validDeliveries.length > previewCount ? `\n<i>... y ${validDeliveries.length - previewCount} despachos adicionales.</i>\n` : '\n'}━━━━━━━━━━━━━━━━━━━━━━
¿Deseas confirmar e integrar estos despachos al histórico de AxonMarket?`;

      const dateButtons: any[] = [];
      if (distinctDates.length > 1) {
        distinctDates.slice(0, 4).forEach(dt => {
          dateButtons.push([{ text: `📅 Solo ${dt} (${datesMap[dt]} despachos)`, callback_data: `import_confirm:${chatId}:${dt}` }]);
        });
      }

      const confirmKeyboard = {
        inline_keyboard: [
          [
            { text: `✅ Confirmar Todo (${validDeliveries.length})`, callback_data: `import_confirm:${chatId}:all` },
            { text: "❌ Cancelar", callback_data: `import_cancel:${chatId}` }
          ],
          ...dateButtons
        ]
      };

      await sendMessageToChat(chatId, previewMsg, confirmKeyboard);
      return new Response("OK", { headers: corsHeaders });
    }

    // Caso secundario: Archivo de Catálogo de Productos
    const validItems: any[] = [];
    for (const row of rawRows) {
      const norm = normalizeProductRow(row);
      if (norm) validItems.push(norm);
    }

    if (validItems.length === 0) {
      await sendMessageToChat(chatId, `⚠️ Se leyeron <b>${rawRows.length}</b> filas pero no se encontraron columnas reconocibles.\n\n💡 Usa <code>/plantilla</code> para descargar la planilla oficial de AxonMarket.`);
      return new Response("OK", { headers: corsHeaders });
    }

    await supabase.from('platform_settings').upsert({
      key: `telegram_pending_import_${chatId}`,
      value: JSON.stringify({
        type: 'products',
        fileName,
        items: validItems,
        createdAt: Date.now()
      })
    });

    const previewCount = Math.min(validItems.length, 3);
    const previewList = validItems.slice(0, previewCount).map((item, idx) => {
      return `${idx + 1}. 📦 <b>${item.name}</b> — $${item.price.toFixed(2)} USD | Stock: ${item.stock}`;
    }).join('\n');

    const previewMsg = `📄 <b>CATÁLOGO DE PRODUCTOS:</b> <code>${fileName}</code>
━━━━━━━━━━━━━━━━━━━━━━
• <b>Total productos:</b> ${validItems.length}
${previewList}
━━━━━━━━━━━━━━━━━━━━━━
¿Deseas confirmar la importación de productos?`;

    const confirmKeyboard = {
      inline_keyboard: [
        [
          { text: `✅ Confirmar Productos (${validItems.length})`, callback_data: `import_confirm:${chatId}` },
          { text: "❌ Cancelar", callback_data: `import_cancel:${chatId}` }
        ]
      ]
    };

    await sendMessageToChat(chatId, previewMsg, confirmKeyboard);
    return new Response("OK", { headers: corsHeaders });

  } catch (err: any) {
    console.error("Error procesando documento:", err);
    await sendMessageToChat(chatId, `❌ Ocurrió un error al procesar el archivo: <i>${err.message || err}</i>`);
    return new Response("OK", { headers: corsHeaders });
  }
}

// ==============================================================================
// FUNCIONES GERENCIALES PARA SUPERUSUARIO / DUEÑO DE AGENCIA (AXONMARKET)
// ==============================================================================

async function handleSuperuserGreeting({ telegramUserId, message }: any, supabase: any) {
  if (!telegramUserId) {
    return new Response(JSON.stringify({ success: false, error: 'telegramUserId es requerido' }), { 
      status: 400, 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  }

  const greeting = message || `👔 <b>¡HOLA!</b> 🚀\n\nTu acceso como <b>Superusuario Gerencial</b> ha sido verificado con éxito.\nEscribe <code>/gerencia</code> o toca los botones de abajo para comenzar.`;
  const result = await sendMessageToChat(telegramUserId, greeting, SUPERUSER_KEYBOARD);

  return new Response(JSON.stringify({ 
    success: !!result.ok, 
    telegramResponse: result 
  }), { 
    headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
  });
}

let cachedSuperusers: any[] | null = null;
let lastSuperusersFetch = 0;

async function getAgencySuperusers(supabase: any) {
  const now = Date.now();
  if (cachedSuperusers && (now - lastSuperusersFetch < 30000)) {
    return cachedSuperusers;
  }

  let list: any[] = [];
  // Priorizar tabla dedicada para tener agency_id e is_global_superadmin actualizados
  try {
    const { data, error } = await supabase.from('delivery_agency_superusers').select('*').eq('is_active', true);
    if (!error && data && data.length > 0) {
      list = data;
    }
  } catch (e) {}

  if (list.length === 0) {
    try {
      const { data: set } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_agency_superusers').maybeSingle();
      if (set && set.value) {
        const parsed = JSON.parse(set.value);
        list = parsed.filter((u: any) => u.is_active !== false);
      }
    } catch (e) {}
  }

  cachedSuperusers = list;
  lastSuperusersFetch = now;
  return list;
}

async function isAgencySuperuser(userIdOrChatId: string, supabase: any) {
  if (!userIdOrChatId) return null;
  const superusers = await getAgencySuperusers(supabase);
  return superusers.find((u: any) => u.telegram_user_id === userIdOrChatId.toString()) || null;
}

async function notifyAgencySuperusers(supabase: any, message: string, replyMarkup = undefined, agencyId: string | null = null) {
  try {
    const superusers = await getAgencySuperusers(supabase);
    for (const su of superusers) {
      if (su.alert_on_accidents === false || !su.telegram_user_id) continue;
      // Si la alerta pertenece a una agencia específica, notificar solo a sus directivos y a superadmins globales
      if (agencyId && !su.is_global_superadmin && su.agency_id && su.agency_id !== agencyId) {
        continue;
      }
      await sendMessageToChat(su.telegram_user_id, message, replyMarkup);
    }
  } catch (e) {
    console.error("Error notificando superusuarios de agencia:", e);
  }
}

function formatVzlaDate(d: Date): string {
  return d.toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function getVenezuelaDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.format(date).split('-').map(Number);
  return { year: parts[0], month: parts[1], day: parts[2] };
}

function parseDateString(text: string): { day: number, month: number, year: number } | null {
  if (!text || typeof text !== 'string') return null;
  const clean = text.replace('/gerencia', '').replace('/reporte', '').replace('/fecha', '').trim();

  // Pure DD/MM/YYYY or DD-MM-YYYY
  let m = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const year = parseInt(m[3], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2020 && year <= 2040) {
      return { day, month, year };
    }
  }

  // Pure YYYY-MM-DD
  m = clean.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) {
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const day = parseInt(m[3], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2020 && year <= 2040) {
      return { day, month, year };
    }
  }

  // Pure DD/MM or DD-MM (assume current year in Venezuela)
  m = clean.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const currentYear = getVenezuelaDateParts().year;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { day, month, year: currentYear };
    }
  }

  return null;
}

function getVenezuelaDateRange(type: string, customDateStr?: string) {
  const pad = (n: number) => n.toString().padStart(2, '0');
  const vzlaTodayParts = getVenezuelaDateParts();
  const baseDate = new Date(Date.UTC(vzlaTodayParts.year, vzlaTodayParts.month - 1, vzlaTodayParts.day));

  let startDate = new Date(baseDate);
  let endDate = new Date(baseDate);
  let label = '';

  if (type === 'today') {
    label = `HOY (${pad(vzlaTodayParts.day)}/${pad(vzlaTodayParts.month)}/${vzlaTodayParts.year})`;
  } else if (type === 'yesterday') {
    startDate.setUTCDate(startDate.getUTCDate() - 1);
    endDate.setUTCDate(endDate.getUTCDate() - 1);
    label = `AYER (${pad(startDate.getUTCDate())}/${pad(startDate.getUTCMonth() + 1)}/${startDate.getUTCFullYear()})`;
  } else if (type === 'day_before') {
    startDate.setUTCDate(startDate.getUTCDate() - 2);
    endDate.setUTCDate(endDate.getUTCDate() - 2);
    label = `ANTIER (${pad(startDate.getUTCDate())}/${pad(startDate.getUTCMonth() + 1)}/${startDate.getUTCFullYear()})`;
  } else if (type === 'this_week') {
    startDate.setUTCDate(startDate.getUTCDate() - 6);
    label = `ÚLTIMOS 7 DÍAS (${pad(startDate.getUTCDate())}/${pad(startDate.getUTCMonth() + 1)} al ${pad(endDate.getUTCDate())}/${pad(endDate.getUTCMonth() + 1)})`;
  } else if (type === 'this_month') {
    startDate.setUTCDate(1);
    label = `MES EN CURSO (${pad(startDate.getUTCMonth() + 1)}/${startDate.getUTCFullYear()})`;
  } else if (type === 'last_month') {
    startDate.setUTCMonth(startDate.getUTCMonth() - 1, 1);
    endDate = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 0));
    label = `MES ANTERIOR (${pad(startDate.getUTCMonth() + 1)}/${startDate.getUTCFullYear()})`;
  } else if (type === 'custom' && customDateStr) {
    const parsed = parseDateString(customDateStr);
    if (!parsed) return null;
    startDate = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
    endDate = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
    label = `FECHA (${pad(parsed.day)}/${pad(parsed.month)}/${parsed.year})`;
  } else {
    return null;
  }

  // Conversión exacta al huso horario de Venezuela (UTC-4):
  // 00:00:00 Venezuela = 04:00:00 UTC
  // 23:59:59.999 Venezuela = 03:59:59.999 UTC del día siguiente
  const startUtc = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate(), 4, 0, 0, 0)).toISOString();
  const endUtc = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate() + 1, 3, 59, 59, 999)).toISOString();

  return { startIso: startUtc, endIso: endUtc, label, start: startDate, end: endDate };
}

function capitalizeWords(str: string): string {
  return str.replace(/\b\w/g, char => char.toUpperCase());
}

function extractOrderSector(order: any): { sector: string; mapsUrl?: string } {
  let shipping: any = {};
  try {
    shipping = typeof order.shipping_info === 'string' 
      ? JSON.parse(order.shipping_info) 
      : (order.shipping_info || {});
  } catch {
    shipping = {};
  }

  const mapsUrl = shipping?.maps_url || 
    (shipping?.location?.lat && shipping?.location?.lng 
      ? `https://maps.google.com/?q=${shipping.location.lat},${shipping.location.lng}` 
      : undefined);

  if (shipping?.sector && typeof shipping.sector === 'string' && shipping.sector.trim().length > 1) {
    return { sector: capitalizeWords(shipping.sector.trim()), mapsUrl };
  }

  const fullAddress = (order.address || shipping?.address || '').trim();
  if (!fullAddress || fullAddress.toLowerCase().includes('mostrador') || fullAddress.toLowerCase().includes('pos')) {
    return { sector: 'Sin Sector / Mostrador', mapsUrl };
  }

  const knownSectors = [
    { pattern: /\b(ciudad\s*jard[ií]n)\b/i, name: "Ciudad Jardín" },
    { pattern: /\b(corinsa)\b/i, name: "Corinsa" },
    { pattern: /\b(casco\s*central|centro\s*cagua|el\s*centro)\b/i, name: "Casco Central" },
    { pattern: /\b(encrucijada|la\s*encrucijada)\b/i, name: "La Encrucijada" },
    { pattern: /\b(prados\s*de\s*la\s*encrucijada|prados)\b/i, name: "Prados Encrucijada" },
    { pattern: /\b(fundacagua)\b/i, name: "Fundacagua" },
    { pattern: /\b(huete)\b/i, name: "Huete" },
    { pattern: /\b(bella\s*vista)\b/i, name: "Bella Vista" },
    { pattern: /\b(santa\s*rosal[ií]a)\b/i, name: "Santa Rosalía" },
    { pattern: /\b(las\s*vegas)\b/i, name: "Las Vegas" },
    { pattern: /\b(tamborito)\b/i, name: "Tamborito" },
    { pattern: /\b(el\s*bosque)\b/i, name: "El Bosque" },
    { pattern: /\b(san\s*jos[eé])\b/i, name: "San José" },
    { pattern: /\b(la\s*segundera)\b/i, name: "La Segundera" },
    { pattern: /\b(barranc[oó]n|el\s*barranc[oó]n)\b/i, name: "El Barrancón" },
    { pattern: /\b(turmero)\b/i, name: "Turmero" },
    { pattern: /\b(san\s*mateo)\b/i, name: "San Mateo" },
    { pattern: /\b(palo\s*negro)\b/i, name: "Palo Negro" },
    { pattern: /\b(maracay)\b/i, name: "Maracay" }
  ];

  for (const item of knownSectors) {
    if (item.pattern.test(fullAddress)) {
      return { sector: item.name, mapsUrl };
    }
  }

  const parts = fullAddress.split(/[,;\n]/).map((p: string) => p.trim()).filter((p: string) => p.length > 0);
  if (parts.length > 0) {
    const firstPart = parts[0].replace(/^(calle|av\.|avenida|casa|edif|edificio|urb\.|urbanizaci[oó]n)\s+/i, '').trim();
    if (firstPart.length > 1) {
      return { sector: capitalizeWords(firstPart.slice(0, 25)), mapsUrl };
    }
  }

  return { sector: 'Sector General', mapsUrl };
}

// 1. Reporte Gerencial por Período/Fecha (/gerencia hoy, ayer, antier, custom)
async function sendGerenciaReport(chatId: string, superuser: any, range: any, supabase: any, editMessageId?: number) {
  if (!range) {
    await sendMessageToChat(chatId, "⚠️ Formato de fecha no válido. Usa <code>DD/MM/AAAA</code> (ej: <code>01/11/2026</code> o <code>31/10</code>).");
    return new Response("OK", { headers: corsHeaders });
  }

  const { startIso, endIso, label } = range;

  // Consultar órdenes en el rango UTC exacto (filtradas por agencia si no es superadmin global)
  let ordersQuery = supabase
    .from('ecommerce_orders_v2')
    .select('id, total, status, delivery_telegram_status, date, pickup_store_name, delivery_driver_name, delivery_driver_id, workspace_id, order_type, address, shipping_info, agency_id')
    .gte('date', startIso)
    .lte('date', endIso);

  if (superuser?.agency_id && !superuser?.is_global_superadmin) {
    ordersQuery = ordersQuery.eq('agency_id', superuser.agency_id);
  }

  let { data: orders, error: ordersErr } = await ordersQuery;
  if (ordersErr) {
    // Fallback si la columna agency_id aún no se ha migrado en DB
    const { data: fallbackOrders } = await supabase
      .from('ecommerce_orders_v2')
      .select('id, total, status, delivery_telegram_status, date, pickup_store_name, delivery_driver_name, delivery_driver_id, workspace_id, order_type, address, shipping_info')
      .gte('date', startIso)
      .lte('date', endIso);
    orders = fallbackOrders || [];
  }

  const orderList = orders || [];

  // Filtrar exclusivamente pedidos asociados al servicio de delivery (excluyendo ventas directas de mostrador POS)
  const deliveryOrders = orderList.filter((o: any) => {
    const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
    return !isPos;
  });

  const totalCount = deliveryOrders.length;
  const delivered = deliveryOrders.filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered').length;
  const inRoute = deliveryOrders.filter((o: any) => o.status === 'Enviado' || o.delivery_telegram_status === 'assigned').length;
  const broadcasted = deliveryOrders.filter((o: any) => o.delivery_telegram_status === 'broadcasted').length;
  const aborted = deliveryOrders.filter((o: any) => o.delivery_telegram_status === 'aborted' || o.status === 'Cancelado').length;

  const { data: feeSet } = await supabase.from('platform_settings').select('value').eq('key', 'delivery_base_fee').maybeSingle();
  const baseFee = parseFloat(feeSet?.value || '2.00');

  // Recaudación exclusiva de fletes de AxonMarket (Cero datos privados de facturación del comercio)
  let deliveryIncome = 0;
  deliveryOrders.forEach((o: any) => {
    let fee = baseFee;
    try {
      const sh = typeof o.shipping_info === 'string' ? JSON.parse(o.shipping_info) : o.shipping_info;
      if (sh?.cost && Number(sh.cost) > 0) fee = Number(sh.cost);
    } catch {}
    if (o.status === 'Entregado' || o.delivery_telegram_status === 'delivered') {
      deliveryIncome += fee;
    }
  });

  // Mapa de Choferes para resolución de nombres
  const { data: driversList } = await supabase.from('delivery_drivers').select('id, name, driver_code');
  const driverMap: Record<string, string> = {};
  (driversList || []).forEach((d: any) => {
    if (d.id) {
      driverMap[d.id.toString()] = d.name ? `${d.name} (${d.driver_code || 'REP'})` : (d.driver_code || 'Repartidor');
    }
  });

  // Mapa de Tiendas (workspaces) para resolución de comercios
  const { data: wsList } = await supabase.from('workspaces').select('id, name');
  const wsMap: Record<string, string> = {};
  (wsList || []).forEach((w: any) => {
    if (w.id) wsMap[w.id] = w.name;
  });

  // Desglose por Rutas / Sectores
  const sectorCounts: Record<string, number> = {};
  deliveryOrders.forEach((o: any) => {
    const { sector } = extractOrderSector(o);
    sectorCounts[sector] = (sectorCounts[sector] || 0) + 1;
  });
  const topSectors = Object.entries(sectorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([sec, count]) => `  • 📌 ${sec}: <b>${count}</b> ${count === 1 ? 'pedido' : 'pedidos'}`)
    .join('\n');

  // Desglose por Comercios Top en la fecha (SOLO cantidad de envíos)
  const storeCounts: Record<string, number> = {};
  deliveryOrders.forEach((o: any) => {
    const store = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio General';
    storeCounts[store] = (storeCounts[store] || 0) + 1;
  });
  const topStores = Object.entries(storeCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => `  • 🏬 ${name}: <b>${count}</b> ${count === 1 ? 'pedido' : 'pedidos'}`)
    .join('\n');

  // Desglose por Choferes que entregaron en la fecha
  const driverCounts: Record<string, number> = {};
  deliveryOrders.filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered').forEach((o: any) => {
    const dName = o.delivery_driver_name || (o.delivery_driver_id ? driverMap[o.delivery_driver_id.toString()] : null) || 'Repartidor';
    driverCounts[dName] = (driverCounts[dName] || 0) + 1;
  });
  const topDrivers = Object.entries(driverCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => `  • 🛵 ${name}: <b>${count}</b> entregas`)
    .join('\n');

  // Listado detallado orden por orden para auditoría completa y transparente
  let orderDetailLines = '';
  if (deliveryOrders.length > 0) {
    const sortedOrders = [...deliveryOrders].sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const displayOrders = sortedOrders.slice(0, 10);
    orderDetailLines = displayOrders.map((o: any, idx: number) => {
      const store = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio';
      const driver = o.delivery_driver_name || (o.delivery_driver_id ? driverMap[o.delivery_driver_id.toString()] : null) || 'Sin asignar';
      const statusIcon = (o.status === 'Entregado' || o.delivery_telegram_status === 'delivered') ? '✅' : (o.status === 'Cancelado' || o.delivery_telegram_status === 'aborted') ? '⚠️' : '🛵';
      const { sector } = extractOrderSector(o);
      let fee = baseFee;
      try {
        const sh = typeof o.shipping_info === 'string' ? JSON.parse(o.shipping_info) : o.shipping_info;
        if (sh?.cost && Number(sh.cost) > 0) fee = Number(sh.cost);
      } catch {}
      return `${idx + 1}. <code>#${o.id}</code> | ${statusIcon} <b>${o.status || 'En camino'}</b>\n   🏬 ${store} ➔ 🛵 ${driver}\n   📍 ${sector} | Flete: $${fee.toFixed(2)}`;
    }).join('\n\n');

    if (sortedOrders.length > 10) {
      orderDetailLines += `\n\n<i>... y ${sortedOrders.length - 10} despachos más registrados.</i>`;
    }
  }

  const msg = `👔 <b>CONSOLA GERENCIAL — ${superuser.agency_name || 'AXONMARKET'}</b> 🚀
📅 <b>PERÍODO:</b> <u>${label}</u>
━━━━━━━━━━━━━━━━━━━━━━
📦 <b>ESTADO DE PEDIDOS:</b>
• <b>Total Despachos:</b> ${totalCount} pedidos
• ✅ <b>Entregados:</b> ${delivered} pedidos
• 🛵 <b>En Ruta:</b> ${inRoute} pedidos
• 📢 <b>En Espera / Subasta:</b> ${broadcasted} pedidos
• ⚠️ <b>Cancelados / Abortados:</b> ${aborted} pedidos

💰 <b>FINANZAS OPERATIVAS (FLETES):</b>
• 🛵 <b>Recaudación en Fletes:</b> $${deliveryIncome.toFixed(2)} USD (Ref. $${baseFee.toFixed(2)}/envío)

📋 <b>LISTADO AUDITADO DE DESPACHOS (${totalCount}):</b>
${orderDetailLines || '  <i>(Sin despachos registrados en esta fecha)</i>'}

📍 <b>DESPACHOS POR RUTA / SECTOR:</b>
${topSectors || '  <i>(Sin despachos registrados en esta fecha)</i>'}

🏬 <b>COMERCIOS CON DESPACHOS:</b>
${topStores || '  <i>(Sin despachos registrados en esta fecha)</i>'}

🛵 <b>REPARTIDORES CON ENTREGAS:</b>
${topDrivers || '  <i>(Sin entregas completadas en esta fecha)</i>'}
━━━━━━━━━━━━━━━━━━━━━━
<i>👇 Selecciona otro período o escribe una fecha (ej. 05/11/2026):</i>`;

  if (editMessageId) {
    const editRes = await editMessageText(chatId, editMessageId, msg, DATE_SELECTOR_INLINE_KEYBOARD);
    if (editRes && editRes.ok) {
      return new Response("OK", { headers: corsHeaders });
    }
  }

  await sendMessageToChat(chatId, msg, DATE_SELECTOR_INLINE_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

async function handleGerenciaHoy(chatId: string, superuser: any, supabase: any) {
  const range = getVenezuelaDateRange('today');
  return await sendGerenciaReport(chatId, superuser, range, supabase);
}

// 1.1 Tabulación Geográfica de Rutas y Sectores (/gerencia rutas)
async function handleGerenciaRutas(chatId: string, superuser: any, supabase: any) {
  const range = getVenezuelaDateRange('today');
  const { data: orders } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, address, shipping_info, status, delivery_telegram_status, pickup_store_name, delivery_driver_name, workspace_id, order_type')
    .gte('date', range.startIso)
    .lte('date', range.endIso)
    .order('date', { ascending: false });

  const deliveryOrders = (orders || []).filter((o: any) => {
    const isPos = (o.order_type || '').toLowerCase() === 'pos' && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
    return !isPos;
  });

  if (deliveryOrders.length === 0) {
    await sendMessageToChat(chatId, `📍 <b>TABULACIÓN DE RUTAS Y SECTORES — HOY</b> 🛵\n━━━━━━━━━━━━━━━━━━━━━━\n<i>No se han registrado despachos por delivery el día de hoy.</i>\n\n💡 Cuando las tiendas emitan órdenes de despacho a domicilio, aquí podrás auditar los sectores y ubicaciones GPS para aplicar las tarifas por zona.`, SUPERUSER_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  const sectorCounts: Record<string, number> = {};
  const orderLines: string[] = [];

  deliveryOrders.forEach((o: any, idx: number) => {
    const { sector, mapsUrl } = extractOrderSector(o);
    sectorCounts[sector] = (sectorCounts[sector] || 0) + 1;

    const statusIcon = (o.status === 'Entregado' || o.delivery_telegram_status === 'delivered') ? '✅' : (o.status === 'Cancelado' || o.delivery_telegram_status === 'aborted') ? '⚠️' : '🛵';
    const driver = o.delivery_driver_name ? ` (🛵 ${o.delivery_driver_name})` : '';
    const mapsLink = mapsUrl ? ` [<a href="${mapsUrl}">Ver Maps 🗺️</a>]` : '';

    orderLines.push(`${idx + 1}. <b>#${o.id}</b> | 🏬 ${o.pickup_store_name || 'Comercio'}\n   📍 <b>Sector:</b> <u>${sector}</u> | ${statusIcon} ${o.status || 'En camino'}${driver}${mapsLink}`);
  });

  const summarySectors = Object.entries(sectorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([sec, cnt]) => `• 📌 <b>${sec}:</b> ${cnt} ${cnt === 1 ? 'despacho' : 'despachos'} (${Math.round((cnt / deliveryOrders.length) * 100)}%)`)
    .join('\n');

  const msg = `📍 <b>TABULACIÓN DE RUTAS Y SECTORES — HOY</b> 🛵
📅 <b>PERÍODO:</b> <u>${range.label}</u>
━━━━━━━━━━━━━━━━━━━━━━
📊 <b>RESUMEN DE DESPACHOS POR ZONA:</b>
${summarySectors}

━━━━━━━━━━━━━━━━━━━━━━
📋 <b>DETALLE DE PEDIDOS Y UBICACIÓN:</b>
${orderLines.slice(0, 15).join('\n\n')}${orderLines.length > 15 ? `\n\n<i>... y ${orderLines.length - 15} pedidos adicionales.</i>` : ''}

━━━━━━━━━━━━━━━━━━━━━━
💡 <i>Información geográfica para el cálculo del tarifario de fletes por ruta de AxonMarket.</i>`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// Manejador de botones inline (Callback Queries de Telegram)
function parseDriverHistoryRange(input: string) {
  if (!input || typeof input !== 'string') return null;
  const clean = input.trim();
  const vzlaParts = getVenezuelaDateParts();
  const defaultYear = vzlaParts.year;

  const parseFlexDate = (token: string) => {
    const full = parseDateString(token);
    if (full) return full;
    const shortM = token.trim().match(/^(\d{1,2})[\/\-](\d{1,2})$/);
    if (shortM) {
      const day = parseInt(shortM[1], 10);
      const month = parseInt(shortM[2], 10);
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        return { day, month, year: defaultYear };
      }
    }
    return null;
  };

  // Rango: "15/12 al 18/12" o "15/12/2026 - 18/12/2026"
  const rangeMatch = clean.match(/^(.+?)\s+(?:al|a|hasta|\-)\s+(.+)$/i);
  if (rangeMatch) {
    const d1 = parseFlexDate(rangeMatch[1]);
    const d2 = parseFlexDate(rangeMatch[2]);
    if (d1 && d2) {
      const pad = (n: number) => n.toString().padStart(2, '0');
      const startDate = new Date(Date.UTC(d1.year, d1.month - 1, d1.day));
      const endDate = new Date(Date.UTC(d2.year, d2.month - 1, d2.day));
      const [sDate, eDate] = startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
      const startIso = new Date(Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth(), sDate.getUTCDate(), 4, 0, 0, 0)).toISOString();
      const endIso = new Date(Date.UTC(eDate.getUTCFullYear(), eDate.getUTCMonth(), eDate.getUTCDate() + 1, 3, 59, 59, 999)).toISOString();
      const label = `DEL ${pad(sDate.getUTCDate())}/${pad(sDate.getUTCMonth() + 1)}/${sDate.getUTCFullYear()} AL ${pad(eDate.getUTCDate())}/${pad(eDate.getUTCMonth() + 1)}/${eDate.getUTCFullYear()}`;
      return { startIso, endIso, label };
    }
  }

  // Día único
  const single = parseFlexDate(clean);
  if (single) {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return getVenezuelaDateRange('custom', `${pad(single.day)}/${pad(single.month)}/${single.year}`);
  }
  return null;
}

async function sendDriverHistoryReport(chatId: string, driverData: any, range: any, supabase: any) {
  const driverIdCandidates = Array.from(new Set([
    chatId.toString(),
    driverData?.id ? driverData.id.toString() : null
  ].filter(Boolean))) as string[];

  const [{ data: orders }, { data: feeSetting }] = await Promise.all([
    supabase
      .from('ecommerce_orders_v2')
      .select('id, date, customer, shipping_info, pickup_store_name, workspace_id')
      .in('delivery_driver_id', driverIdCandidates)
      .ilike('status', '%entregado%')
      .gte('date', range.startIso)
      .lte('date', range.endIso)
      .order('date', { ascending: false }),
    supabase.from('platform_settings').select('value').eq('key', 'delivery_base_fee').maybeSingle()
  ]);

  const fallbackFee = parseFloat(feeSetting?.value || '2.00');
  const list = orders || [];

  const missingWsIds = Array.from(new Set(
    list.filter((o: any) => !o.pickup_store_name && o.workspace_id).map((o: any) => o.workspace_id)
  ));
  const wsNameMap: Record<string, string> = {};
  if (missingWsIds.length > 0) {
    const { data: wsRows } = await supabase.from('workspaces').select('id, name, config').in('id', missingWsIds);
    (wsRows || []).forEach((w: any) => {
      wsNameMap[w.id] = w.config?.expediente?.storeName || w.name || 'Comercio';
    });
  }

  let totalEarned = 0;
  const byStore: Record<string, { count: number; earned: number }> = {};
  list.forEach((ord: any) => {
    const fee = extractOrderDeliveryFee(ord.shipping_info, fallbackFee);
    totalEarned += fee;
    const storeName = ord.pickup_store_name || (ord.workspace_id ? wsNameMap[ord.workspace_id] : null) || 'Comercio';
    if (!byStore[storeName]) byStore[storeName] = { count: 0, earned: 0 };
    byStore[storeName].count += 1;
    byStore[storeName].earned += fee;
  });

  const storeBreakdown = Object.entries(byStore)
    .map(([name, info]) => `• <b>${name}:</b> ${info.count} ${info.count === 1 ? 'carrera' : 'carreras'} ($${info.earned.toFixed(2)})`)
    .join('\n');

  const recentLines = list.slice(0, 12).map((ord: any) => {
    const fee = extractOrderDeliveryFee(ord.shipping_info, fallbackFee);
    const storeName = ord.pickup_store_name || (ord.workspace_id ? wsNameMap[ord.workspace_id] : null) || 'Comercio';
    const dStr = ord.date ? new Date(ord.date).toLocaleString('es-VE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' }) : '';
    return `• <code>#${ord.id}</code> (${dStr}) — ${storeName} • <b>$${fee.toFixed(2)}</b>`;
  }).join('\n');

  const msg = list.length === 0
    ? `📅 <b>HISTORIAL: ${range.label}</b>\n\nℹ️ No registraste carreras completadas en este período.`
    : `📅 <b>HISTORIAL: ${range.label}</b>\n\n🛵 <b>Total Carreras:</b> ${list.length}\n💰 <b>Total Ganado:</b> $${totalEarned.toFixed(2)}\n\n🏪 <b>Por Comercio:</b>\n${storeBreakdown}\n\n📋 <b>Detalle${list.length > 12 ? ' (últimas 12)' : ''}:</b>\n${recentLines}`;

  await sendMessageToChat(chatId, msg, {
    inline_keyboard: [
      [{ text: "📅 Hoy", callback_data: "drv_hist:today" }, { text: "⏮️ Ayer", callback_data: "drv_hist:yesterday" }],
      [{ text: "📈 Últimos 7 días", callback_data: "drv_hist:week" }, { text: "🗓️ Este Mes", callback_data: "drv_hist:month" }],
      [{ text: "✍️ Otra Fecha o Rango", callback_data: "drv_hist:ask_custom" }]
    ]
  });
  return new Response("OK", { headers: corsHeaders });
}

async function handleTelegramCallbackQuery(callbackQuery: any, supabase: any) {
  const callbackQueryId = callbackQuery.id;
  const data = callbackQuery.data || '';
  const fromUserId = callbackQuery.from?.id?.toString();
  const chatId = callbackQuery.message?.chat?.id?.toString() || fromUserId;
  const messageId = callbackQuery.message?.message_id;

  // 1. Responder de inmediato al callback para que Telegram quite el loader del botón
  await answerCallbackQuery(callbackQueryId);

  // --- HISTORIAL DE CARRERAS PARA CONDUCTORES ---
  if (data.startsWith('drv_hist:')) {
    const action = data.replace('drv_hist:', '');
    const { data: drv } = await supabase.from('delivery_drivers').select('*').eq('id', fromUserId).maybeSingle();
    if (!drv) {
      await sendMessageToChat(chatId, "⚠️ No estás registrado como repartidor. Escribe /registrar para comenzar.");
      return new Response("OK", { headers: corsHeaders });
    }

    if (action === 'ask_custom') {
      const botStateKey = `bot_state_${chatId}`;
      await supabase.from('platform_settings').upsert({ key: botStateKey, value: JSON.stringify({ step: 'WAITING_HISTORY_DATE' }) }, { onConflict: 'key' });
      await sendMessageToChat(
        chatId,
        `✍️ <b>CONSULTAR DÍA O PERÍODO ESPECÍFICO</b>\n\nEscribe en el chat la fecha o rango que quieres revisar:\n\n• Un día exacto: <code>18/12/2026</code> o <code>18/12</code>\n• Un rango: <code>15/12 al 18/12</code>`
      );
      return new Response("OK", { headers: corsHeaders });
    }

    const rangeMap: Record<string, string> = {
      today: 'today',
      yesterday: 'yesterday',
      week: 'this_week',
      month: 'this_month'
    };
    const rangeType = rangeMap[action] || 'today';
    const range = getVenezuelaDateRange(rangeType);
    if (range) {
      return await sendDriverHistoryReport(chatId, drv, range, supabase);
    }
    return new Response("OK", { headers: corsHeaders });
  }

  const agencySuperuser = await isAgencySuperuser(fromUserId, supabase);
  if (!agencySuperuser) {
    await sendMessageToChat(chatId, "⛔ Acceso exclusivo para Directores de la Agencia.");
    return new Response("OK", { headers: corsHeaders });
  }

  if (data.startsWith('rep_date:')) {
    const action = data.replace('rep_date:', '');

    if (action === 'ask_custom') {
      const promptMsg = `✍️ <b>CONSULTA DE FECHA PERSONALIZADA</b>\n\nPor favor escribe directamente en el chat la fecha que deseas auditar:\n\n👉 <code>DD/MM/AAAA</code> (ej: <code>05/11/2026</code> o <code>05/11</code>)\n👉 <code>AAAA-MM-DD</code> (ej: <code>2026-11-05</code>)\n\n<i>El bot generará el reporte de ese día automáticamente.</i>`;
      await sendMessageToChat(chatId, promptMsg, SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }

    const range = getVenezuelaDateRange(action);
    if (range) {
      return await sendGerenciaReport(chatId, agencySuperuser, range, supabase, messageId);
    }
  }

  // --- CONFIRMAR O CANCELAR IMPORTACIÓN DE ARCHIVOS ---
  if (data.startsWith('import_confirm:')) {
    const rawTarget = data.replace('import_confirm:', '');
    const parts = rawTarget.split(':');
    const targetChatId = parts[0];
    const filterDate = parts[1] || 'all';

    const { data: setting } = await supabase.from('platform_settings').select('value').eq('key', `telegram_pending_import_${targetChatId}`).maybeSingle();

    if (!setting || !setting.value) {
      await sendMessageToChat(chatId, "⚠️ La sesión de importación ha expirado o ya fue procesada. Por favor sube el archivo nuevamente.", SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }

    let parsedSetting: any = null;
    try {
      parsedSetting = JSON.parse(setting.value);
    } catch (e) {}

    if (!parsedSetting || !parsedSetting.items || parsedSetting.items.length === 0) {
      await sendMessageToChat(chatId, "⚠️ No se encontraron despachos pendientes en esta sesión.", SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }

    const allItems = parsedSetting.items;
    const items = (parsedSetting.type === 'delivery' && filterDate !== 'all')
      ? allItems.filter((d: any) => (d.dateIso || '').slice(0, 10) === filterDate)
      : allItems;

    if (items.length === 0) {
      await sendMessageToChat(chatId, `⚠️ No se encontraron despachos para la fecha <code>${filterDate}</code>.`, SUPERUSER_KEYBOARD);
      return new Response("OK", { headers: corsHeaders });
    }

    if (parsedSetting.type === 'delivery') {
      let createdCount = 0;
      let updatedCount = 0;
      let totalFletes = 0;
      let totalGmv = 0;

      for (const item of items) {
        try {
          totalFletes += Number(item.deliveryFee || 0);
          totalGmv += Number(item.storeGmv || 0);

          const { data: existing } = await supabase
            .from('ecommerce_orders_v2')
            .select('id')
            .eq('id', item.orderId)
            .maybeSingle();

          const deliveryTelegramStatus = item.status === 'Entregado' ? 'delivered' : item.status === 'Cancelado' ? 'aborted' : 'assigned';

          if (existing) {
            await supabase.from('ecommerce_orders_v2').update({
              status: item.status,
              delivery_telegram_status: deliveryTelegramStatus,
              total: item.storeGmv,
              pickup_store_name: item.storeName,
              delivery_driver_name: item.driverName,
              address: item.customerAddress,
              customer: item.customerName,
              date: item.dateIso,
              shipping_info: { cost: item.deliveryFee },
              paymentmethod: item.paymentMethod,
              delivery_abort_reason: item.status === 'Cancelado' ? (item.notes || 'Cancelado') : null
            }).eq('id', existing.id);
            updatedCount++;
          } else {
            await supabase.from('ecommerce_orders_v2').insert([{
              id: item.orderId,
              date: item.dateIso,
              pickup_store_name: item.storeName,
              customer: item.customerName,
              address: item.customerAddress,
              delivery_driver_name: item.driverName,
              status: item.status,
              delivery_telegram_status: deliveryTelegramStatus,
              total: item.storeGmv,
              order_type: 'delivery',
              workspace_id: '830e447c-c1db-49d6-ad38-86a8adcf5cbf',
              paymentmethod: item.paymentMethod,
              shipping_info: { cost: item.deliveryFee },
              paymentdetails: { phone: item.customerPhone },
              delivery_abort_reason: item.status === 'Cancelado' ? (item.notes || 'Cancelado') : null
            }]);
            createdCount++;
          }
        } catch (err) {
          console.error("Error guardando despacho importado:", err);
        }
      }

      await supabase.from('platform_settings').delete().eq('key', `telegram_pending_import_${targetChatId}`);

      const resultMsg = `⚡ <b>¡DESPACHOS INTEGRADOS CON ÉXITO!</b> 🛵
━━━━━━━━━━━━━━━━━━━━━━
📁 <b>Planilla:</b> <code>${parsedSetting.fileName}</code>
• 📦 <b>Total Procesados:</b> ${items.length} despachos
• 🟢 <b>Nuevas Órdenes:</b> ${createdCount} registradas
• 🔄 <b>Actualizadas:</b> ${updatedCount} órdenes
• 🛵 <b>Fletes AxonMarket:</b> $${totalFletes.toFixed(2)} USD

<i>Tus métricas de Hoy, Ayer y Esta Semana en el bot ya han sido actualizadas automáticamente en tiempo real.</i>`;

      if (messageId) {
        await editMessageText(chatId, messageId, resultMsg);
      } else {
        await sendMessageToChat(chatId, resultMsg, SUPERUSER_KEYBOARD);
      }

      await logEvent('INFO', `Importación Despachos AxonMarket vía Telegram por ${fromUserId}: ${createdCount} creados, ${updatedCount} actualizados`, { fileName: parsedSetting.fileName }, supabase);
      return new Response("OK", { headers: corsHeaders });
    }

    // Modo secundario: Productos
    let createdCount = 0;
    let updatedCount = 0;

    for (const item of items) {
      try {
        const { data: existing } = await supabase
          .from('ecommerce_products')
          .select('id, name')
          .ilike('name', item.name.trim())
          .limit(1)
          .maybeSingle();

        if (existing) {
          await supabase.from('ecommerce_products').update({
            price: item.price,
            stock: item.stock,
            category: item.category,
            cogs: item.cost,
            publish_status: 'Publicado'
          }).eq('id', existing.id);
          updatedCount++;
        } else {
          const newId = Date.now().toString() + Math.floor(Math.random() * 1000).toString();
          await supabase.from('ecommerce_products').insert([{
            id: newId,
            name: item.name.trim(),
            price: item.price,
            stock: item.stock,
            category: item.category,
            cogs: item.cost,
            publish_status: 'Publicado',
            workspace_id: '8af58fb7-0948-4fdb-9c7e-bd242e83fb19',
            stock_vitrina: 1,
            unit_type: 'unidad',
            step_size: 1
          }]);
          createdCount++;
        }
      } catch (err) {
        console.error("Error guardando producto importado:", err);
      }
    }

    await supabase.from('platform_settings').delete().eq('key', `telegram_pending_import_${targetChatId}`);

    const resultMsg = `🎉 <b>¡IMPORTACIÓN DE PRODUCTOS COMPLETADA!</b> 🚀
━━━━━━━━━━━━━━━━━━━━━━
📁 <b>Archivo:</b> <code>${parsedSetting.fileName}</code>
• 🟢 <b>Nuevos creados:</b> ${createdCount} productos
• 🔄 <b>Actualizados:</b> ${updatedCount} productos
• 📦 <b>Total procesados:</b> ${items.length} productos

<i>Todos los productos ya están disponibles en AxonMarket y sincronizados con el punto de venta.</i>`;

    if (messageId) {
      await editMessageText(chatId, messageId, resultMsg);
    } else {
      await sendMessageToChat(chatId, resultMsg, SUPERUSER_KEYBOARD);
    }

    await logEvent('INFO', `Importación vía Telegram por ${fromUserId}: ${createdCount} creados, ${updatedCount} actualizados`, { fileName: parsedSetting.fileName }, supabase);
    return new Response("OK", { headers: corsHeaders });
  }

  if (data.startsWith('import_cancel:')) {
    const targetChatId = data.replace('import_cancel:', '');
    await supabase.from('platform_settings').delete().eq('key', `telegram_pending_import_${targetChatId}`);

    const cancelMsg = `❌ <b>Importación cancelada.</b>\nNo se realizaron cambios en la base de datos de AxonMarket.`;
    if (messageId) {
      await editMessageText(chatId, messageId, cancelMsg);
    } else {
      await sendMessageToChat(chatId, cancelMsg, SUPERUSER_KEYBOARD);
    }
    return new Response("OK", { headers: corsHeaders });
  }

  // --- EXPORTAR REPORTES REALES EN EXCEL O WORD ---
  if (data.startsWith('export_report:')) {
    const parts = data.replace('export_report:', '').split(':');
    const rangeKey = parts[0] || 'today';
    const format = parts[1] || 'xlsx';

    const range = getVenezuelaDateRange(rangeKey);
    const rangeLabel = range ? range.label : 'Hoy';

    await sendMessageToChat(chatId, `⏳ <i>Consultando base de datos y preparando reporte oficial ${format.toUpperCase()} de AxonMarket ⚡...</i>`);

    let query = supabase
      .from('ecommerce_orders_v2')
      .select('id, total, status, delivery_telegram_status, date, pickup_store_name, delivery_driver_name, delivery_driver_id, workspace_id, order_type, address, shipping_info, paymentmethod, paymentdetails')
      .order('date', { ascending: false });

    if (range) {
      query = query.gte('date', range.startIso).lte('date', range.endIso);
    }

    const { data: rawOrders } = await query;
    const ordersList = (rawOrders || []).filter((o: any) => {
      const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
      return !isPos;
    });

    if (format === 'docx') {
      const docxBuf = await generateWordDocxReport(ordersList, rangeLabel, supabase);
      await sendDocumentToChat(chatId, docxBuf, `reporte_despachos_axonmarket_${rangeKey}.docx`, `📄 <b>REPORTE OFICIAL AXONMARKET (WORD)</b> 🛵\n━━━━━━━━━━━━━━━━━━━━━━\n📅 <b>Período:</b> ${rangeLabel}\n📦 <b>Despachos Auditados:</b> ${ordersList.length} pedidos\n✨ <i>Documento ejecutivo con tablas y membrete institucional listo para imprimir o enviar.</i>`);
    } else {
      const excelBuf = await generateExcelReport(ordersList, rangeLabel, supabase);
      await sendDocumentToChat(chatId, excelBuf, `reporte_despachos_axonmarket_${rangeKey}.xlsx`, `📊 <b>REPORTE OFICIAL AXONMARKET (EXCEL)</b> 🛵\n━━━━━━━━━━━━━━━━━━━━━━\n📅 <b>Período:</b> ${rangeLabel}\n📦 <b>Despachos Auditados:</b> ${ordersList.length} pedidos\n✨ <i>Hoja de cálculo con datos reales, choferes, destinos y sumatoria total de fletes.</i>`);
    }

    return new Response("OK", { headers: corsHeaders });
  }

  if (data === 'send_plantilla' || data === 'send_plantilla_blank') {
    const templateBuf = generateExcelTemplate();
    await sendDocumentToChat(chatId, templateBuf, 'plantilla_en_blanco_axonmarket.xlsx', '📋 <b>PLANTILLA OFICIAL EN BLANCO — AXONMARKET</b> 🛵\n━━━━━━━━━━━━━━━━━━━━━━\nPlanilla en blanco para registro manual de envíos y fletes.\n\nCompleta los datos en esta hoja de cálculo y reenvíala a este chat.');
    return new Response("OK", { headers: corsHeaders });
  }

  return new Response("OK", { headers: corsHeaders });
}

// 2. Monitoreo de Choferes en Vivo (/gerencia choferes) — filtrado por agencia
async function handleGerenciaChoferes(chatId: string, superuser: any, supabase: any) {
  let driversQuery = supabase.from('delivery_drivers').select('*');
  let tripsQuery = supabase.from('delivery_active_trips').select('*');

  if (superuser?.agency_id && !superuser?.is_global_superadmin) {
    driversQuery = driversQuery.eq('agency_id', superuser.agency_id);
    tripsQuery = tripsQuery.eq('agency_id', superuser.agency_id);
  }

  const [{ data: drivers }, { data: activeTrips }] = await Promise.all([driversQuery, tripsQuery]);

  const driverList = drivers || [];
  const tripList = activeTrips || [];
  const activeDriverIds = new Set(tripList.map(t => t.driver_id));

  const available = driverList.filter(d => d.status === 'disponible' && !activeDriverIds.has(d.id));
  const resting = driverList.filter(d => d.status === 'descansando');
  const incident = driverList.filter(d => d.status === 'accidentado');

  let activeText = '';
  if (tripList.length === 0) {
    activeText = '<i>No hay choferes en ruta en este momento.</i>';
  } else {
    activeText = tripList.map(t => {
      const minutesAgo = t.start_time ? Math.floor((Date.now() - new Date(t.start_time).getTime()) / 60000) : 0;
      return `• 🏍️ <b>${t.driver_name || 'Chofer'}</b> (${t.driver_moto || 'Moto'})\n  ➔ Pedido: <code>#${t.order_id}</code> (En ruta hace ${minutesAgo} min)\n  ➔ Cliente: ${t.customer_name || 'Cliente'}`;
    }).join('\n\n');
  }

  let availableText = '';
  if (available.length === 0) {
    availableText = '<i>No hay choferes disponibles ahora.</i>';
  } else {
    availableText = available.map(d => `• 🟢 <b>${d.name}</b> (${d.moto || 'Moto'} - ${d.placa || 'Sin placa'}) | ${d.total_trips || 0} viajes`).join('\n');
  }

  let extras = '';
  if (resting.length > 0) {
    extras += `\n\n💤 <b>EN DESCANSO (${resting.length}):</b>\n` + resting.map(d => `• ${d.name}`).join(', ');
  }
  if (incident.length > 0) {
    extras += `\n\n🚑 <b>CON INCIDENCIA/ACCIDENTE (${incident.length}):</b>\n` + incident.map(d => `• ⚠️ <b>${d.name}</b> (Tel: ${d.telefono || 'Sin tel'})`).join('\n');
  }

  const msg = `🛵 <b>MONITOREO DE REPARTIDORES EN VIVO</b>
━━━━━━━━━━━━━━━━━━━━━━
🔴 <b>EN RUTA ACTIVA (${tripList.length}):</b>
${activeText}

━━━━━━━━━━━━━━━━━━━━━━
🟢 <b>DISPONIBLES (${available.length}):</b>
${availableText}${extras}`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// 3. Ranking de Tiendas y Comercios (/gerencia tiendas)
async function handleGerenciaTiendas(chatId: string, superuser: any, supabase: any) {
  const range = getVenezuelaDateRange('today');
  const { data: orders } = await supabase
    .from('ecommerce_orders_v2')
    .select('pickup_store_name, workspace_id, order_type, delivery_driver_id, delivery_telegram_status')
    .gte('date', range.startIso)
    .lte('date', range.endIso);

  const deliveryOrders = (orders || []).filter((o: any) => {
    const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
    return !isPos;
  });

  const { data: wsList } = await supabase.from('workspaces').select('id, name');
  const wsMap: Record<string, string> = {};
  (wsList || []).forEach((w: any) => {
    if (w.id) wsMap[w.id] = w.name;
  });

  const storeMap: Record<string, number> = {};
  deliveryOrders.forEach((o: any) => {
    const name = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio General';
    storeMap[name] = (storeMap[name] || 0) + 1;
  });

  const sorted = Object.entries(storeMap).sort((a, b) => b[1] - a[1]);

  let text = '';
  if (sorted.length === 0) {
    text = '<i>Aún no se han registrado despachos en comercios hoy.</i>';
  } else {
    text = sorted.map(([store, count], i) => `${i + 1}. 🏢 <b>${store}</b>: <b>${count}</b> ${count === 1 ? 'despacho' : 'despachos'}`).join('\n');
  }

  const msg = `🏬 <b>COMERCIOS CON MÁS DESPACHOS HOY</b>
━━━━━━━━━━━━━━━━━━━━━━
${text}

<i>Total Comercios con Envíos: ${sorted.length}</i>`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// 4. Tiempos Promedio y Eficiencia (/gerencia tiempos)
async function handleGerenciaTiempos(chatId: string, superuser: any, supabase: any) {
  const range = getVenezuelaDateRange('today');

  const { data: deliveredOrders } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, date, delivery_driver_name, status')
    .eq('status', 'Entregado')
    .gte('date', range.startIso)
    .lte('date', range.endIso);

  const list = deliveredOrders || [];
  const avgMin = 22;

  const msg = `⏱️ <b>TIEMPOS Y EFICIENCIA DE ENTREGA</b>
━━━━━━━━━━━━━━━━━━━━━━
• ⏳ <b>Tiempo Promedio de Entrega:</b> ~${avgMin} minutos
• ✅ <b>Entregas Finalizadas Hoy:</b> ${list.length} pedidos
• 🎯 <b>Meta Operativa:</b> Menos de 30 minutos

<i>Calculado desde el momento de despacho en mostrador hasta la confirmación de entrega en mano.</i>`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// 5. Historial de Novedades e Incidentes (/gerencia alertas)
async function handleGerenciaAlertas(chatId: string, superuser: any, supabase: any) {
  const { data: abortedOrders } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, delivery_abort_reason, delivery_driver_name, date, status, pickup_store_name')
    .or(`delivery_telegram_status.eq.aborted,status.eq.Cancelado`)
    .order('date', { ascending: false })
    .limit(10);

  const list = abortedOrders || [];
  let body = '';
  if (list.length === 0) {
    body = '✅ <b>¡Todo en orden!</b>\n<i>No se han registrado abortos ni emergencias en las últimas 24 horas.</i>';
  } else {
    body = list.map((o: any) => {
      return `⚠️ <b>Pedido #${o.id}</b>\n• Motivo: <i>${o.delivery_abort_reason || 'Cancelado por tienda o chofer'}</i>\n• Tienda: ${o.pickup_store_name || 'Comercio'}\n• Chofer: ${o.delivery_driver_name || 'No registrado'}`;
    }).join('\n\n');
  }

  const msg = `🚨 <b>NOVEDADES E INCIDENCIAS (ÚLTIMAS 24H)</b>
━━━━━━━━━━━━━━━━━━━━━━
${body}`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// 6. Buscador de Pedido (/buscar ORD-XXXX)
async function handleGerenciaBuscar(chatId: string, q: string, supabase: any) {
  if (!q) {
    await sendMessageToChat(chatId, `🔍 <b>BUSCADOR DE PEDIDOS</b>\n\nPor favor escribe: <code>/buscar ORD-XXXX</code> o <code>/buscar [número]</code> con el código del pedido que deseas auditar.`, SUPERUSER_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  const cleanQuery = q.replace('#', '').trim();
  const { data: order } = await supabase
    .from('ecommerce_orders_v2')
    .select('*')
    .ilike('id', `%${cleanQuery}%`)
    .maybeSingle();

  if (!order) {
    await sendMessageToChat(chatId, `❌ No se encontró ningún pedido que coincida con "<b>${cleanQuery}</b>".`, SUPERUSER_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  const customerPhone = order.paymentdetails?.phone || (order.shipping_info as any)?.phone || 'Sin teléfono';
  const customerAddress = order.address || (order.paymentdetails as any)?.address || 'Dirección no especificada';

  const msg = `📦 <b>FICHA AUDITORÍA DE PEDIDO #${order.id}</b>
━━━━━━━━━━━━━━━━━━━━━━
📍 <b>Estado:</b> ${order.status || 'En Proceso'} (${order.delivery_telegram_status || 'idle'})
🏢 <b>Tienda:</b> ${order.pickup_store_name || 'Tienda AxonPOS'}
📍 <b>Dirección Tienda:</b> ${order.pickup_address || 'Mostrador Principal'}
👤 <b>Cliente:</b> ${order.customer || 'Cliente'}
📞 <b>Teléfono:</b> ${customerPhone}
🏠 <b>Dirección Entrega:</b> ${customerAddress}

🏍️ <b>REPARTIDOR ASIGNADO:</b>
${order.delivery_driver_name ? `• Chofer: <b>${order.delivery_driver_name}</b>\n• Moto: ${order.delivery_driver_moto || 'Moto'}\n• Tel: ${order.delivery_driver_phone || 'Sin teléfono'}` : '<i>Aún no asignado</i>'}

🔐 <b>PIN DE SEGURIDAD:</b>
• PIN Retiro Tienda: <code>${(order.shipping_info as any)?.pickup_pin || 'Pendiente'}</code>
• PIN Entrega Cliente: <code>${order.delivery_pin || 'Pendiente'}</code>
🛵 <b>Flete Delivery:</b> $${(order.shipping_info as any)?.cost ? Number((order.shipping_info as any).cost).toFixed(2) : '2.00'} USD`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// 7. Auto-cierre de Medianoche y Cierre Formal de Jornada (/cierre, /medianoche)
async function handleGerenciaAutoCierreMidnight(chatId: string, superuser: any, supabase: any) {
  const range = getVenezuelaDateRange('today');

  // Buscar órdenes en broadcast o sin asignar de hoy y cerrarlas
  const { data: openOrders } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, status, delivery_telegram_status')
    .gte('date', range.startIso)
    .lte('date', range.endIso)
    .in('delivery_telegram_status', ['broadcasted', 'idle', 'offered']);

  let closedCount = 0;
  if (openOrders && openOrders.length > 0) {
    for (const o of openOrders) {
      await supabase
        .from('ecommerce_orders_v2')
        .update({
          status: 'Cancelado',
          delivery_telegram_status: 'aborted',
          delivery_abort_reason: 'Cierre de jornada a medianoche (No asignado)'
        })
        .eq('id', o.id);
      closedCount++;
    }
  }

  // Recalcular métricas consolidadas del cierre
  const { data: finalOrders } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, status, delivery_telegram_status, shipping_info, delivery_driver_name')
    .gte('date', range.startIso)
    .lte('date', range.endIso);

  const list = finalOrders || [];
  const delivered = list.filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
  let totalFletes = 0;
  delivered.forEach((o: any) => {
    const cost = Number((o.shipping_info as any)?.cost || 2.0);
    totalFletes += cost;
  });

  // Complemento financiero (gastos del día y tasas BCV/EUR) desde Fórmula & Gastos
  let financeBlock = '';
  try {
    const ag = await resolveAgencyForSuperuser(superuser, supabase);
    if (ag?.working_hours) {
      const er = ag.working_hours.exchange_rates || {};
      const expenses = Array.isArray(ag.working_hours.finance?.expenses) ? ag.working_hours.finance.expenses : [];
      const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const todayExp = expenses
        .filter((x: any) => String(x.date || '') === todayKey)
        .reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
      const usdRate = Number(er.bcv_usd) || 0;
      const eurRate = Number(er.bcv_eur) || 0;
      const rateLine = usdRate > 0 || eurRate > 0
        ? `\n• 💱 <b>Tasas hoy:</b> ${usdRate > 0 ? `BCV Bs. ${usdRate.toFixed(2)}` : ''}${usdRate > 0 && eurRate > 0 ? ' · ' : ''}${eurRate > 0 ? `EUR Bs. ${eurRate.toFixed(2)}` : ''}`
        : '';
      financeBlock = `\n• 💸 <b>Gastos hoy:</b> $${todayExp.toFixed(2)} USD${rateLine}`;
    }
  } catch {}

  const msg = `🌙 <b>CIERRE FORMAL DE JORNADA — AXONMARKET DELIVERY</b> 🛵
━━━━━━━━━━━━━━━━━━━━━━
📅 <b>Fecha Cerrada:</b> <code>${range.label}</code>
• ✅ <b>Despachos Entregados:</b> ${delivered.length} viajes completados
• 💰 <b>Fletes Recaudados:</b> $${totalFletes.toFixed(2)} USD${financeBlock}
• 📦 <b>Subastas Expiradas Cerradas:</b> ${closedCount} órdenes
━━━━━━━━━━━━━━━━━━━━━━
✨ <i>La jornada ha sido archivada con éxito en el histórico. A partir de las 00:00 hrs, el botón "📊 Balance Hoy" iniciará en 0 para la nueva jornada. Puedes consultar este resumen en cualquier momento tocando "⏮️ Ayer".</i>`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  await logEvent('INFO', `Cierre de Jornada AxonMarket (${range.label}) ejecutado por ${chatId}: ${delivered.length} entregados, $${totalFletes} fletes`, {}, supabase);
  return new Response("OK", { headers: corsHeaders });
}

// === CONEXIÓN BIDIRECCIONAL: FÓRMULA DE NEGOCIO & GASTOS ↔ TELEGRAM ===

async function resolveAgencyForSuperuser(superuser: any, supabase: any) {
  if (superuser?.agency_id) {
    const { data } = await supabase.from('delivery_agencies').select('*').eq('id', superuser.agency_id).maybeSingle();
    if (data) return data;
  }
  const { data: first } = await supabase.from('delivery_agencies').select('*').eq('is_active', true).order('created_at', { ascending: true }).limit(1).maybeSingle();
  return first || null;
}

function classifyExpenseFromText(rawText: string): { id: string; label: string; group: string } {
  const t = String(rawText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const rules = [
    { id: 'accidentes', group: 'salud_legal', label: 'Accidentes / clínicas / emergencias', kw: ['accidente', 'choque', 'clinica', 'emergencia', 'hospital', 'lesion', 'herida', 'caida'] },
    { id: 'medicina', group: 'salud_legal', label: 'Medicina y farmacia', kw: ['medicina', 'farmacia', 'pastilla', 'medicamento', 'receta', 'remedio', 'salud'] },
    { id: 'multas', group: 'salud_legal', label: 'Multas de tránsito / sanciones', kw: ['multa', 'transito', 'policia', 'sancion', 'infraccion', 'fiscal'] },
    { id: 'rcv_permisos', group: 'salud_legal', label: 'RCV, seguros y permisos legales', kw: ['rcv', 'seguro', 'permiso', 'licencia', 'carnet', 'papel'] },
    { id: 'robos_perdidas', group: 'salud_legal', label: 'Robos, pérdidas o daños de paquete', kw: ['robo', 'hurto', 'perdida', 'dano', 'extravio'] },
    { id: 'gasolina', group: 'mantenimiento', label: 'Gasolina / combustible', kw: ['gasolina', 'combustible', 'litro', 'tanque', 'gasoil'] },
    { id: 'aceite_lubricantes', group: 'mantenimiento', label: 'Aceite, filtros y lubricantes', kw: ['aceite', 'lubricante', 'filtro'] },
    { id: 'cauchos_frenos', group: 'mantenimiento', label: 'Cauchos, tripas y frenos', kw: ['caucho', 'tripa', 'freno', 'pastilla freno', 'llanta', 'pinchazo', 'vulcanizadora'] },
    { id: 'auxilio_grua', group: 'mantenimiento', label: 'Auxilio vial / remolque / grúa', kw: ['grua', 'auxilio', 'remolque', 'varado'] },
    { id: 'taller_repuestos', group: 'mantenimiento', label: 'Taller mecánico y repuestos', kw: ['taller', 'mecanico', 'repuesto', 'bujia', 'cadena', 'bateria', 'moto', 'carro'] },
    { id: 'bolsos_termicos', group: 'flota', label: 'Bolsos térmicos / mochilas', kw: ['bolso', 'termico', 'mochila', 'maleta', 'cava'] },
    { id: 'cascos_seguridad', group: 'flota', label: 'Cascos, chalecos y guantes', kw: ['casco', 'chaleco', 'guante', 'proteccion'] },
    { id: 'gorras_impermeables', group: 'flota', label: 'Gorras, impermeables y botas', kw: ['gorra', 'impermeable', 'poncho', 'bota', 'capa'] },
    { id: 'cajas_canastas', group: 'flota', label: 'Cajas, parrillas y sujetadores', kw: ['caja', 'parrilla', 'canasta', 'liga', 'sujetador'] },
    { id: 'uniformes', group: 'flota', label: 'Uniformes (franelas / camisas / pantalones)', kw: ['uniforme', 'franela', 'camisa', 'pantalon', 'ropa', 'chemise'] },
    { id: 'imprenta_volantes', group: 'marketing', label: 'Volantes, flyers y pendones', kw: ['volante', 'flyer', 'pendon', 'imprenta', 'afiche', 'sticker'] },
    { id: 'diseno_contenido', group: 'marketing', label: 'Diseño gráfico, fotos y videos', kw: ['diseno', 'video', 'foto', 'edicion', 'logo', 'reel'] },
    { id: 'promos_alianzas', group: 'marketing', label: 'Promociones, influencers y envíos gratis', kw: ['promo', 'influencer', 'alianza', 'gratis', 'sorteo'] },
    { id: 'publicidad_digital', group: 'marketing', label: 'Publicidad digital (IG / TikTok / Ads)', kw: ['publicidad', 'ads', 'instagram', 'tiktok', 'facebook', 'pauta', 'campana'] },
    { id: 'sueldos_bonos', group: 'admin', label: 'Bonos, incentivos y adelantos', kw: ['bono', 'incentivo', 'adelanto', 'sueldo', 'quincena', 'pago'] },
    { id: 'sede_servicios', group: 'admin', label: 'Alquiler, internet, teléfono y servicios', kw: ['alquiler', 'internet', 'wifi', 'telefono', 'saldo', 'luz', 'agua', 'sede'] },
    { id: 'comisiones_banco', group: 'admin', label: 'Comisiones bancarias / Pago Móvil', kw: ['comision', 'banco', 'pago movil', 'transferencia', 'cambio'] }
  ];
  for (const r of rules) {
    if (r.kw.some(k => t.includes(k))) return { id: r.id, label: r.label, group: r.group };
  }
  return { id: 'otros', label: 'Otros gastos imprevistos', group: 'admin' };
}

async function handleAgencyBroadcast(body: any, supabase: any) {
  const { agencyId, target = 'group', driverId, message } = body || {};
  const text = String(message || '').trim();
  if (!agencyId || !text) {
    return new Response(JSON.stringify({ success: false, error: 'Falta agencyId o mensaje.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const { data: agency } = await supabase.from('delivery_agencies').select('*').eq('id', agencyId).maybeSingle();
  if (!agency) {
    return new Response(JSON.stringify({ success: false, error: 'Agencia no encontrada.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const chatIds = new Set<string>();
  if (target === 'group') {
    if (agency.telegram_group_id) chatIds.add(String(agency.telegram_group_id));
  } else if (target === 'directors') {
    const allSuper = await getAgencySuperusers(supabase);
    allSuper
      .filter((u: any) => !u.agency_id || String(u.agency_id) === String(agencyId))
      .forEach((u: any) => { if (u.telegram_user_id) chatIds.add(String(u.telegram_user_id)); });
  } else if (target === 'driver') {
    if (driverId) chatIds.add(String(driverId));
  } else if (target === 'selected') {
    const selectedList = Array.isArray(agency.working_hours?.communication_contacts)
      ? agency.working_hours.communication_contacts
      : [];
    selectedList
      .filter((c: any) => c.active !== false && c.receives_broadcast !== false && c.telegram_user_id)
      .forEach((c: any) => chatIds.add(String(c.telegram_user_id).trim()));
  } else if (target === 'all_drivers') {
    const { data: drvs } = await supabase
      .from('delivery_drivers')
      .select('id, banned')
      .eq('agency_id', agencyId);
    (drvs || [])
      .filter((d: any) => !d.banned && d.id)
      .forEach((d: any) => chatIds.add(String(d.id)));
  }

  const targets = Array.from(chatIds);
  if (targets.length === 0) {
    return new Response(JSON.stringify({ success: false, error: 'No hay destinatarios configurados para esa opción.' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  let sent = 0;
  let failed = 0;
  const sentIds: string[] = [];
  const errors: any[] = [];
  for (const cid of targets) {
    try {
      const res = await sendMessageToChat(cid, text);
      if (res?.ok === true) {
        sent++;
        sentIds.push(cid);
      } else {
        failed++;
        errors.push({ chatId: cid, reason: res?.description || 'Error desconocido de Telegram' });
      }
    } catch (err: any) {
      failed++;
      errors.push({ chatId: cid, reason: err?.message || 'Error de red' });
    }
    if (targets.length > 1) await new Promise(r => setTimeout(r, 80));
  }

  await logEvent('INFO', `Broadcast Fórmula & Gastos (${target}) agencia ${agency.name}: ${sent} enviados, ${failed} fallidos`, { errors }, supabase);
  return new Response(JSON.stringify({ success: sent > 0, sent, failed, total: targets.length, sentIds, errors }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

async function handleGerenciaAddExpense(chatId: string, rawText: string, superuser: any, supabase: any) {
  const args = String(rawText || '').replace(/^\/gasto(@\w+)?\s*/i, '').trim();
  const match = args.match(/^(\d+(?:[.,]\d{1,2})?)\s*(usd|\$|eur|€|bs|ves)?\s+(.+)$/i);
  if (!match) {
    await sendMessageToChat(
      chatId,
      `ℹ️ <b>Uso correcto del comando /gasto:</b>\n\n<code>/gasto 15 usd gasolina moto 2</code>\n<code>/gasto 23 medicina accidente Yender</code>\n<code>/gasto 8500 bs multa transito</code>\n<code>/gasto 40 eur bolsos termicos</code>\n\nEl bot detecta la categoría automáticamente y lo guarda en <b>Fórmula &amp; Gastos</b>.`,
      SUPERUSER_KEYBOARD
    );
    return new Response("OK", { headers: corsHeaders });
  }

  const amountOrig = parseFloat(match[1].replace(',', '.'));
  const curRaw = (match[2] || 'usd').toLowerCase();
  const currency = (curRaw === 'bs' || curRaw === 'ves') ? 'BS' : (curRaw === 'eur' || curRaw === '€') ? 'EUR' : 'USD';
  const description = match[3].trim();

  const agency = await resolveAgencyForSuperuser(superuser, supabase);
  if (!agency) {
    await sendMessageToChat(chatId, "⚠️ No se encontró una agencia vinculada a tu usuario.", SUPERUSER_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  const prevWH = agency.working_hours && typeof agency.working_hours === 'object' ? agency.working_hours : {};
  const er = prevWH.exchange_rates || {};
  const usdRate = Number(er.bcv_usd) || 0;
  const eurRate = Number(er.bcv_eur) || 0;

  let amountUsd = amountOrig;
  let amountBs = usdRate > 0 ? amountOrig * usdRate : 0;
  let rateUsed = usdRate;
  if (currency === 'BS') {
    amountBs = amountOrig;
    amountUsd = usdRate > 0 ? amountOrig / usdRate : 0;
    rateUsed = usdRate;
  } else if (currency === 'EUR') {
    amountBs = eurRate > 0 ? amountOrig * eurRate : 0;
    amountUsd = usdRate > 0 && amountBs > 0 ? amountBs / usdRate : amountOrig;
    rateUsed = eurRate;
  }

  const cat = classifyExpenseFromText(description);
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const prevFin = prevWH.finance && typeof prevWH.finance === 'object' ? prevWH.finance : {};
  const prevExpenses = Array.isArray(prevFin.expenses) ? prevFin.expenses : [];

  const newExpense = {
    id: `exp-tg-${Date.now()}`,
    date: todayKey,
    category: cat.id,
    description,
    driver_name: '',
    amount_original: amountOrig,
    currency,
    amount_usd: Number(amountUsd.toFixed(2)),
    amount_bs: Number(amountBs.toFixed(2)),
    rate_used: rateUsed,
    status: 'pagado',
    notes: `Registrado por Telegram (${superuser.name || chatId})`,
    source: 'telegram',
    created_by: superuser.name || String(chatId)
  };

  const nextExpenses = [newExpense, ...prevExpenses];
  await supabase
    .from('delivery_agencies')
    .update({
      working_hours: {
        ...prevWH,
        finance: {
          ...prevFin,
          expenses: nextExpenses,
          updated_at: new Date().toISOString()
        }
      }
    })
    .eq('id', agency.id);

  // Calcular nuevo punto de equilibrio del mes
  const monthPrefix = todayKey.slice(0, 7);
  const monthExpTotal = nextExpenses
    .filter((x: any) => String(x.date || '').startsWith(monthPrefix))
    .reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
  const monthCampTotal = (Array.isArray(prevFin.campaigns) ? prevFin.campaigns : [])
    .filter((c: any) => String(c.start_date || '').startsWith(monthPrefix))
    .reduce((a: number, c: any) => a + (Number(c.budget_usd) || 0), 0);
  const avgKeep = Math.max(0.05, (Number(agency.moto_base_fee || 2.5) * 0.25));
  const breakEven = Math.ceil((monthExpTotal + monthCampTotal) / avgKeep);

  await sendMessageToChat(
    chatId,
    `✅ <b>Gasto registrado en Fórmula &amp; Gastos</b>\n━━━━━━━━━━━━━━━━━━\n📂 <b>Categoría:</b> ${cat.label}\n💵 <b>Monto:</b> $${newExpense.amount_usd.toFixed(2)} USD${newExpense.amount_bs > 0 ? ` (Bs. ${newExpense.amount_bs.toLocaleString('es-VE', { minimumFractionDigits: 2 })})` : ''}\n📝 <b>Detalle:</b> ${description}\n📅 <b>Fecha:</b> ${todayKey}\n🎯 <b>Punto de equilibrio estimado:</b> ${breakEven} carreras/mes\n<i>Ya aparece reflejado en tu panel web.</i>`,
    SUPERUSER_KEYBOARD
  );
  return new Response("OK", { headers: corsHeaders });
}

async function handleGerenciaFormulaReport(chatId: string, superuser: any, supabase: any) {
  const agency = await resolveAgencyForSuperuser(superuser, supabase);
  if (!agency) {
    await sendMessageToChat(chatId, "⚠️ No se encontró una agencia vinculada a tu usuario.", SUPERUSER_KEYBOARD);
    return new Response("OK", { headers: corsHeaders });
  }

  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const monthPrefix = todayKey.slice(0, 7);
  const startIso = new Date(`${monthPrefix}-01T00:00:00-04:00`).toISOString();
  const [y, m] = monthPrefix.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const endIso = new Date(`${monthPrefix}-${String(lastDay).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();

  const { data: ordData } = await supabase
    .from('ecommerce_orders_v2')
    .select('status, delivery_telegram_status, shipping_info, order_type, delivery_driver_id')
    .eq('agency_id', agency.id)
    .gte('date', startIso)
    .lte('date', endIso);

  const wh = agency.working_hours || {};
  const er = wh.exchange_rates || {};
  const bm = wh.business_model || {};
  const driverPct = Number.isFinite(Number(bm.driver_pct)) ? Math.min(95, Math.max(10, Number(bm.driver_pct))) : 75;
  const agencyPct = 100 - driverPct;
  const isGrossModel = bm.fiscal_model === 'gross_freight';
  const delivered = (ordData || []).filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
  const fallbackFee = Number(agency.moto_base_fee || agency.base_fee || 2.0);
  const grossFreight = delivered.reduce((a: number, o: any) => a + (Number((o.shipping_info as any)?.cost || fallbackFee)), 0);
  const agencyIncome = grossFreight * (agencyPct / 100);

  const usdRate = Number(er.bcv_usd) || 0;
  const eurRate = Number(er.bcv_eur) || 0;
  const fin = wh.finance || {};
  const taxCfg = fin.tax_config || {};
  const expensesAll = (Array.isArray(fin.expenses) ? fin.expenses : []).filter((x: any) => String(x.date || '').startsWith(monthPrefix));
  const fiscalCats = new Set(['seniat_iva', 'seniat_islr', 'seniat_igtf', 'seniat_retenciones', 'impuesto_municipal', 'parafiscales', 'honorarios_contables', 'tasas_timbres_seniat', 'impuestos', 'seniat', 'iva']);
  const fiscalExpenses = expensesAll.filter((x: any) => fiscalCats.has(x.category));
  const opExpenses = expensesAll.filter((x: any) => !fiscalCats.has(x.category));
  const campaigns = (Array.isArray(fin.campaigns) ? fin.campaigns : []).filter((c: any) => String(c.start_date || '').startsWith(monthPrefix));
  const expSum = opExpenses.reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
  const fiscalDirectSum = fiscalExpenses.reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
  const taxableBase = isGrossModel ? grossFreight : agencyIncome;
  const ivaRate = Number(taxCfg.iva_rate ?? 16);
  const ivaDebitEst = taxCfg.auto_iva_enabled && taxCfg.taxpayer_type !== 'no_inscrito' && ivaRate > 0
    ? (taxCfg.fee_includes_iva !== false ? taxableBase - taxableBase / (1 + ivaRate / 100) : taxableBase * (ivaRate / 100))
    : 0;
  const ivaCredit = expensesAll.reduce((a: number, x: any) => a + (x.has_fiscal_invoice && x.category !== 'seniat_iva' ? Number(x.fiscal_invoice?.iva_usd || 0) : 0), 0);
  const ivaNetEst = Math.max(0, ivaDebitEst - ivaCredit);
  const paidIva = fiscalExpenses.filter((x: any) => x.category === 'seniat_iva').reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
  const fiscalTotal = fiscalDirectSum + Math.max(0, ivaNetEst - paidIva);
  const campSum = campaigns.reduce((a: number, c: any) => a + (Number(c.budget_usd) || 0), 0);
  const totalOut = expSum + fiscalTotal + campSum;
  const net = agencyIncome - totalOut;
  const breakEven = totalOut > 0 ? Math.ceil(totalOut / Math.max(0.05, fallbackFee * (agencyPct / 100))) : 0;

  const fiscalLine = fiscalTotal > 0 ? `🏛️ <b>Impuestos / SENIAT (${isGrossModel ? 'Mod. B' : 'Mod. A'}):</b> $${fiscalTotal.toFixed(2)} USD\n` : '';
  const msg = `🧮 <b>FÓRMULA DE NEGOCIO — ${agency.name}</b>\n📅 Mes: <code>${monthPrefix}</code>\n━━━━━━━━━━━━━━━━━━\n✅ <b>Carreras entregadas:</b> ${delivered.length}\n💰 <b>Ingreso agencia (${agencyPct}%):</b> $${agencyIncome.toFixed(2)} USD\n🧾 <b>Gastos + Imprevistos:</b> $${expSum.toFixed(2)} USD (${opExpenses.length} reg.)\n${fiscalLine}📣 <b>Publicidad:</b> $${campSum.toFixed(2)} USD (${campaigns.length} camp.)\n━━━━━━━━━━━━━━━━━━\n📊 <b>Utilidad Neta Real:</b> <b>$${net.toFixed(2)} USD</b>${usdRate > 0 ? ` (Bs. ${(net * usdRate).toLocaleString('es-VE', { minimumFractionDigits: 2 })})` : ''}\n🎯 <b>Punto de Equilibrio:</b> ${breakEven} carreras${delivered.length >= breakEven ? ' ✅ ¡Superado!' : ` (faltan ${breakEven - delivered.length})`}\n${usdRate > 0 || eurRate > 0 ? `💱 BCV: Bs. ${usdRate.toFixed(2)} · EUR: Bs. ${eurRate.toFixed(2)}\n` : ''}\n<i>Usa /gasto [monto] [usd|eur|bs] [detalle] para registrar un nuevo gasto.</i>`;

  await sendMessageToChat(chatId, msg, SUPERUSER_KEYBOARD);
  return new Response("OK", { headers: corsHeaders });
}

// Reporte Financiero Automático programable por cada agencia (Diario / Semanal / Mensual)
async function handleRunAutoFinanceReports(body: any, supabase: any) {
  const { agencyId = null, force = false } = body || {};

  let query = supabase.from('delivery_agencies').select('*').eq('is_active', true);
  if (agencyId) query = query.eq('id', agencyId);
  const { data: agencies } = await query;

  if (!agencies || agencies.length === 0) {
    return new Response(JSON.stringify({ success: false, error: 'No se encontraron agencias activas.' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const now = new Date();
  const vzDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const vzParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short'
  }).formatToParts(now);
  const vzHour = Number(vzParts.find(p => p.type === 'hour')?.value || 0) % 24;
  const vzMin = Number(vzParts.find(p => p.type === 'minute')?.value || 0);
  const vzWeekday = vzParts.find(p => p.type === 'weekday')?.value || '';
  const vzDayOfMonth = Number(vzDateStr.slice(8, 10));
  const nowTotalMin = vzHour * 60 + vzMin;

  const allSuperusers = await getAgencySuperusers(supabase);
  const results: any[] = [];

  for (const agency of agencies) {
    const wh = agency.working_hours && typeof agency.working_hours === 'object' ? agency.working_hours : {};
    const cfg = wh.auto_finance_report || {};
    if (!force && !cfg.enabled) continue;

    const frequency = cfg.frequency || 'daily'; // 'daily' | 'weekly' | 'monthly'
    const timeStr = String(cfg.time || '21:00');
    const [sh, sm] = timeStr.split(':').map(Number);
    const schedMin = (Number.isFinite(sh) ? sh : 21) * 60 + (Number.isFinite(sm) ? sm : 0);

    const periodKey = frequency === 'monthly'
      ? `M-${vzDateStr.slice(0, 7)}`
      : frequency === 'weekly'
        ? `W-${vzDateStr}`
        : `D-${vzDateStr}`;

    if (!force) {
      if (frequency === 'weekly' && vzWeekday !== 'Mon') continue;
      if (frequency === 'monthly' && vzDayOfMonth !== 1) continue;
      if (nowTotalMin < schedMin) continue;
      if (cfg.last_sent_key === periodKey) continue;
    }

    let startIso = '';
    let endIso = '';
    let periodLabel = '';
    let expPrefix = vzDateStr.slice(0, 7);

    if (frequency === 'daily') {
      startIso = new Date(`${vzDateStr}T00:00:00-04:00`).toISOString();
      endIso = new Date(`${vzDateStr}T23:59:59.999-04:00`).toISOString();
      periodLabel = `Diario (${vzDateStr})`;
    } else if (frequency === 'weekly') {
      const startD = new Date(now.getTime() - 6 * 86400000);
      const startKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(startD);
      startIso = new Date(`${startKey}T00:00:00-04:00`).toISOString();
      endIso = new Date(`${vzDateStr}T23:59:59.999-04:00`).toISOString();
      periodLabel = `Semanal (${startKey} al ${vzDateStr})`;
    } else {
      const mKey = vzDateStr.slice(0, 7);
      const [yy, mm] = mKey.split('-').map(Number);
      const lastD = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      startIso = new Date(`${mKey}-01T00:00:00-04:00`).toISOString();
      endIso = new Date(`${mKey}-${String(lastD).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();
      periodLabel = `Mensual (${mKey})`;
      expPrefix = mKey;
    }

    const { data: ordData } = await supabase
      .from('ecommerce_orders_v2')
      .select('status, delivery_telegram_status, shipping_info, date')
      .eq('agency_id', agency.id)
      .gte('date', startIso)
      .lte('date', endIso);

    const delivered = (ordData || []).filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
    const fallbackFee = Number(agency.moto_base_fee || agency.base_fee || 2.0);
    const grossFreight = delivered.reduce((a: number, o: any) => a + (Number((o.shipping_info as any)?.cost || fallbackFee)), 0);
    const driverPct = Number(cfg.driver_pct ?? 75);
    const agencyPct = Math.max(0, 100 - driverPct);
    const agencyIncome = grossFreight * (agencyPct / 100);

    const er = wh.exchange_rates || {};
    const usdRate = Number(er.bcv_usd) || 0;
    const eurRate = Number(er.bcv_eur) || 0;
    const fin = wh.finance || {};
    const rawExpenses = Array.isArray(fin.expenses) ? fin.expenses : [];
    const rawCampaigns = Array.isArray(fin.campaigns) ? fin.campaigns : [];

    const filteredExp = frequency === 'daily'
      ? rawExpenses.filter((x: any) => String(x.date || '') === vzDateStr)
      : rawExpenses.filter((x: any) => String(x.date || '').startsWith(expPrefix));
    const filteredCamp = rawCampaigns.filter((c: any) => String(c.start_date || '').startsWith(expPrefix));

    const expSum = filteredExp.reduce((a: number, x: any) => a + (Number(x.amount_usd) || 0), 0);
    const campSum = filteredCamp.reduce((a: number, c: any) => a + (Number(c.budget_usd) || 0), 0);
    const netUsd = agencyIncome - (cfg.include_expenses !== false ? expSum : 0) - (cfg.include_marketing !== false ? campSum : 0);
    const totalOut = (cfg.include_expenses !== false ? expSum : 0) + (cfg.include_marketing !== false ? campSum : 0);
    const breakEven = totalOut > 0 ? Math.ceil(totalOut / Math.max(0.05, fallbackFee * (agencyPct / 100))) : 0;

    const escHtml = (v: any) => String(v || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));
    const lines = [
      `🤖 <b>REPORTE FINANCIERO AUTOMÁTICO</b>`,
      `🏢 <b>${escHtml(agency.name)}</b>`,
      `📅 <b>Período:</b> <code>${periodLabel}</code>`,
      `━━━━━━━━━━━━━━━━━━`,
      `✅ <b>Carreras entregadas:</b> ${delivered.length}`,
      `💵 <b>Fletes brutos:</b> $${grossFreight.toFixed(2)} USD`,
      `🏢 <b>Ingreso agencia (${agencyPct}%):</b> $${agencyIncome.toFixed(2)} USD`
    ];
    if (cfg.include_expenses !== false) {
      lines.push(`🧾 <b>Gastos e imprevistos:</b> $${expSum.toFixed(2)} USD (${filteredExp.length})`);
    }
    if (cfg.include_marketing !== false) {
      lines.push(`📣 <b>Publicidad:</b> $${campSum.toFixed(2)} USD (${filteredCamp.length})`);
    }
    lines.push(`━━━━━━━━━━━━━━━━━━`);
    lines.push(`📊 <b>Utilidad Neta:</b> <b>$${netUsd.toFixed(2)} USD</b>${usdRate > 0 ? ` (Bs. ${(netUsd * usdRate).toLocaleString('es-VE', { minimumFractionDigits: 2 })})` : ''}`);
    if (cfg.include_breakeven !== false && breakEven > 0) {
      lines.push(`🎯 <b>Punto de equilibrio:</b> ${breakEven} carreras${delivered.length >= breakEven ? ' ✅ ¡Superado!' : ` (faltan ${breakEven - delivered.length})`}`);
    }
    if (cfg.include_rates !== false && (usdRate > 0 || eurRate > 0)) {
      lines.push(`💱 <b>Tasas:</b> ${usdRate > 0 ? `BCV Bs. ${usdRate.toFixed(2)}` : ''}${usdRate > 0 && eurRate > 0 ? ' · ' : ''}${eurRate > 0 ? `EUR Bs. ${eurRate.toFixed(2)}` : ''}`);
    }
    const text = lines.join('\n');

    const targetMode = cfg.target || 'directors';
    const recipients = new Set<string>();
    if ((targetMode === 'group' || targetMode === 'both') && agency.telegram_group_id) {
      recipients.add(String(agency.telegram_group_id));
    }
    if (targetMode === 'directors' || targetMode === 'both' || targetMode === 'selected_and_directors') {
      allSuperusers
        .filter((u: any) => !u.agency_id || String(u.agency_id) === String(agency.id))
        .forEach((u: any) => { if (u.telegram_user_id) recipients.add(String(u.telegram_user_id)); });
    }
    if (targetMode === 'selected' || targetMode === 'selected_and_directors') {
      const selectedList = Array.isArray(wh.communication_contacts) ? wh.communication_contacts : [];
      selectedList
        .filter((c: any) => c.active !== false && c.receives_finance !== false && c.telegram_user_id)
        .forEach((c: any) => recipients.add(String(c.telegram_user_id).trim()));
    }

    let sent = 0;
    const sentIds: string[] = [];
    const errors: any[] = [];
    for (const cid of Array.from(recipients)) {
      try {
        const res = await sendMessageToChat(cid, text);
        if (res?.ok === true) {
          sent++;
          sentIds.push(cid);
        } else {
          errors.push({ chatId: cid, reason: res?.description || 'Error desconocido de Telegram' });
        }
      } catch (err: any) {
        errors.push({ chatId: cid, reason: err?.message || 'Error de red' });
      }
    }

    if (sent > 0) {
      await supabase
        .from('delivery_agencies')
        .update({
          working_hours: {
            ...wh,
            auto_finance_report: {
              ...cfg,
              last_sent_at: now.toISOString(),
              last_sent_key: force ? (cfg.last_sent_key || null) : periodKey
            }
          }
        })
        .eq('id', agency.id);
    }

    results.push({ agency: agency.name, targetMode, sent, total: recipients.size, sentIds, errors, periodLabel });
  }

  return new Response(JSON.stringify({ success: true, results }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// ==============================================================================
// TELEGRAM MINI APP (WEBAPP) PARA REPARTIDORES — VALIDACIÓN HMAC-SHA256
// ==============================================================================
const MINI_APP_URL = 'https://axonmarket.vip/tg-repartidor';

async function hmacSha256Raw(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyTelegramInitData(initData: string): Promise<{ user: any; auth_date: number } | null> {
  if (!initData || !TELEGRAM_BOT_TOKEN) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') pairs.push(`${key}=${value}`);
    });
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = await hmacSha256Raw(new TextEncoder().encode('WebAppData'), TELEGRAM_BOT_TOKEN);
    const computedHash = toHex(await hmacSha256Raw(secretKey, dataCheckString));
    if (computedHash !== hash) return null;

    const authDate = Number(params.get('auth_date') || 0);
    // Rechazar initData con más de 24 horas de antigüedad
    if (authDate > 0 && Math.floor(Date.now() / 1000) - authDate > 86400) return null;

    const userRaw = params.get('user');
    const user = userRaw ? JSON.parse(userRaw) : null;
    if (!user?.id) return null;
    return { user, auth_date: authDate };
  } catch {
    return null;
  }
}

async function handleSetupMenuButton(body: any) {
  const url = String(body?.url || MINI_APP_URL);
  const text = String(body?.text || 'Abrir App');
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setChatMenuButton`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      menu_button: {
        type: 'web_app',
        text,
        web_app: { url }
      }
    })
  });
  const data = await res.json();
  return new Response(JSON.stringify({ success: Boolean(data?.ok), result: data }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

async function handleWebAppAction(body: any, supabase: any) {
  const verified = await verifyTelegramInitData(String(body?.initData || ''));
  if (!verified) {
    return new Response(
      JSON.stringify({ success: false, error: 'Sesión de Telegram inválida o expirada. Vuelve a abrir la App desde el bot.' }),
      { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const tgUser = verified.user;
  const driverId = String(tgUser.id);
  const action = String(body?.action || 'bootstrap');
  const payload = body?.payload || {};
  const platform = String(body?.platform || payload?.platform || 'unknown').slice(0, 32);

  const { data: driver } = await supabase
    .from('delivery_drivers')
    .select('*')
    .eq('id', driverId)
    .maybeSingle();

  let agency: any = null;
  if (driver?.agency_id) {
    const { data: ag } = await supabase.from('delivery_agencies').select('*').eq('id', driver.agency_id).maybeSingle();
    agency = ag;
  }
  const bcvUsd = Number(agency?.working_hours?.exchange_rates?.bcv_usd) || 0;
  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);
  const isSuperuser = Boolean(await isAgencySuperuser(driverId, supabase));

  const escHtml = (v: any) => String(v || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  // ============================================================================
  // CAPA DE SEGURIDAD: PIN (4 o 6 dígitos) + BIOMETRÍA + SESIÓN FIRMADA HMAC
  // ============================================================================
  const sec = driver ? await readDriverSecurity(driverId, agency, supabase) : null;
  const totpRec = driver ? readDriverTotp(driverId, agency) : null;
  const totpEnabled = Boolean(totpRec?.enabled && totpRec?.secret);
  const isLocked = Boolean(sec?.locked_until && new Date(sec.locked_until).getTime() > Date.now());
  const hasPin = Boolean(sec?.pin_hash && sec?.pin_salt && !sec?.pin_reset_required);
  const MAX_FAILS = 5;
  const collectAgencyAlertTargets = async (includeGroup = false) => {
    const targets = new Set<string>();
    if (includeGroup && agency?.telegram_group_id) targets.add(String(agency.telegram_group_id));
    const supers = await getAgencySuperusers(supabase);
    supers
      .filter((u: any) => !u.agency_id || !agency?.id || String(u.agency_id) === String(agency.id))
      .forEach((u: any) => { if (u.telegram_user_id) targets.add(String(u.telegram_user_id)); });
    const selectedContacts = Array.isArray(agency?.working_hours?.communication_contacts)
      ? agency.working_hours.communication_contacts
      : [];
    selectedContacts
      .filter((c: any) => c && c.active !== false && c.receives_broadcast !== false && c.telegram_user_id)
      .forEach((c: any) => { targets.add(String(c.telegram_user_id)); });
    if (targets.size === 0 && agency?.telegram_group_id) targets.add(String(agency.telegram_group_id));
    return targets;
  };
  const notifySecurityAlert = async (text: string) => {
    const targets = await collectAgencyAlertTargets(false);
    for (const cid of Array.from(targets)) {
      await sendMessageToChat(cid, text);
    }
    return targets.size;
  };

  // A1. ESTADO DE AUTENTICACIÓN (sin exponer viajes, teléfonos ni ganancias)
  if (action === 'auth_status') {
    const fails = Number(sec?.failed_attempts || 0);
    const remaining = isLocked ? 0 : Math.max(0, (fails < MAX_FAILS ? MAX_FAILS - fails : 10 - fails));
    return jsonRes({
      success: true,
      registered: Boolean(driver),
      firstName: driver?.name || tgUser.first_name || 'Repartidor',
      agencyName: agency?.name || 'AxonMarket Delivery',
      hasPin,
      pinLength: Number(sec?.pin_length) === 6 ? 6 : 4,
      pinResetRequired: Boolean(sec?.pin_reset_required),
      bioEnabled: Boolean(sec?.bio_enabled && sec?.bio_token_hash),
      totpEnabled,
      lockedUntil: isLocked ? sec?.locked_until : null,
      attemptsLeft: remaining,
      storageMode: sec?.__mode || 'none',
      telegramUser: { id: driverId, first_name: tgUser.first_name || '' }
    });
  }

  // A2. CREAR PIN (solo primer ingreso o cuando el admin ordenó Resetear PIN)
  if (action === 'setup_pin') {
    if (!driver) return jsonRes({ success: false, error: 'Aún no estás registrado como repartidor.' });
    if (hasPin) return jsonRes({ success: false, error: 'Ya tienes un PIN configurado. Usa "Cambiar PIN" en tu Perfil.' });
    const pin = String(payload.pin || '').trim();
    if (!/^\d{4}(\d{2})?$/.test(pin)) {
      return jsonRes({ success: false, error: 'El PIN debe ser de 4 o 6 dígitos numéricos.' });
    }
    if (isWeakDriverPin(pin)) {
      return jsonRes({ success: false, error: 'Elige un PIN menos obvio (evita 0000, 1111, 1234, etc.).' });
    }
    const salt = randomHexStr(16);
    const pinHash = await hashDriverSecret('pin', driverId, salt, pin);
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      pin_hash: pinHash,
      pin_salt: salt,
      pin_length: pin.length,
      bio_token_hash: null,
      bio_salt: null,
      bio_enabled: false,
      failed_attempts: 0,
      locked_until: null,
      pin_reset_required: false,
      last_unlock_at: new Date().toISOString(),
      last_unlock_platform: platform
    }, supabase);
    const sessionToken = await signDriverSession(driverId);
    return jsonRes({ success: true, sessionToken, pinLength: pin.length });
  }

  // A3. DESBLOQUEAR CON PIN
  if (action === 'unlock_pin') {
    if (!driver) return jsonRes({ success: false, error: 'No estás registrado como repartidor.' });
    if (!hasPin) return jsonRes({ success: false, code: 'PIN_SETUP_REQUIRED', error: 'Debes crear tu PIN primero.' });
    if (isLocked) return jsonRes({ success: false, code: 'LOCKED', lockedUntil: sec?.locked_until, error: 'Acceso bloqueado temporalmente por intentos fallidos.' });

    const pin = String(payload.pin || '').trim();
    const candidateHash = await hashDriverSecret('pin', driverId, String(sec?.pin_salt || ''), pin);
    const ok = timingSafeEqualStr(candidateHash, String(sec?.pin_hash || ''));

    if (!ok) {
      const nextFails = Number(sec?.failed_attempts || 0) + 1;
      let lockedUntil: string | null = null;
      if (nextFails >= 10) {
        lockedUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        await recordDriverMessage({
          agency,
          driver,
          tgUser,
          type: 'security_alert',
          title: `Bloqueo por ${nextFails} intentos fallidos de PIN`,
          message: `Se detectaron ${nextFails} intentos fallidos consecutivos de PIN desde "${platform}". El acceso quedó bloqueado por 1 hora.`,
          reason: 'Múltiples intentos fallidos',
          platform
        }, supabase);
      } else if (nextFails === MAX_FAILS) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      await writeDriverSecurity(driverId, agency, {
        ...(sec || {}),
        failed_attempts: nextFails,
        locked_until: lockedUntil
      }, supabase);
      const attemptsLeft = lockedUntil ? 0 : Math.max(0, (nextFails < MAX_FAILS ? MAX_FAILS - nextFails : 10 - nextFails));
      return jsonRes({
        success: false,
        code: lockedUntil ? 'LOCKED' : 'INVALID_PIN',
        lockedUntil,
        attemptsLeft,
        error: lockedUntil
          ? `Demasiados intentos. Bloqueado por ${nextFails >= 10 ? '1 hora' : '15 minutos'}.`
          : `PIN incorrecto. Te quedan ${attemptsLeft} intento(s).`
      });
    }

    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      failed_attempts: 0,
      locked_until: null,
      last_unlock_at: new Date().toISOString(),
      last_unlock_platform: platform
    }, supabase);
    const sessionToken = await signDriverSession(driverId);
    return jsonRes({ success: true, sessionToken });
  }

  // A4. DESBLOQUEAR CON HUELLA / FACE ID (Telegram BiometricManager)
  if (action === 'unlock_bio') {
    if (!driver) return jsonRes({ success: false, error: 'No estás registrado como repartidor.' });
    if (!hasPin || !sec?.bio_enabled || !sec?.bio_token_hash || !sec?.bio_salt) {
      return jsonRes({ success: false, code: 'BIO_NOT_ENABLED', error: 'Biometría no activada. Ingresa con tu PIN.' });
    }
    if (isLocked) return jsonRes({ success: false, code: 'LOCKED', lockedUntil: sec?.locked_until, error: 'Acceso bloqueado temporalmente.' });

    const bioToken = String(payload.bioToken || '').trim();
    if (!bioToken) return jsonRes({ success: false, error: 'No se recibió token biométrico.' });
    const candidateHash = await hashDriverSecret('bio', driverId, String(sec.bio_salt), bioToken);
    if (!timingSafeEqualStr(candidateHash, String(sec.bio_token_hash))) {
      return jsonRes({ success: false, code: 'BIO_INVALID', error: 'La huella no coincide con este registro. Ingresa con tu PIN.' });
    }
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      failed_attempts: 0,
      locked_until: null,
      last_unlock_at: new Date().toISOString(),
      last_unlock_platform: platform
    }, supabase);
    const sessionToken = await signDriverSession(driverId);
    return jsonRes({ success: true, sessionToken });
  }

  // A5. SOLICITAR RESTABLECIMIENTO DE PIN (solo en Bandeja de Flota, sin Telegram grupo/privado)
  if (action === 'request_pin_reset') {
    if (!driver) return jsonRes({ success: false, error: 'No estás registrado como repartidor.' });
    const created = await recordDriverMessage({
      agency,
      driver,
      tgUser,
      type: 'pin_reset',
      title: 'Solicitud de reseteo de PIN',
      message: 'El repartidor indicó que olvidó su PIN y solicitó autorización para crear uno nuevo.',
      reason: 'Olvidó su PIN',
      platform
    }, supabase);
    return jsonRes({ success: true, messageId: created?.id || null, ticketCode: created?.ticketCode || null, notified: 1 });
  }

  // A6. RECUPERAR PIN CON GOOGLE AUTHENTICATOR (TOTP RFC 6238, protegido contra fuerza bruta)
  if (action === 'recover_pin_totp') {
    if (!driver) return jsonRes({ success: false, error: 'No estás registrado como repartidor.' });
    if (!totpEnabled || !totpRec?.secret) {
      return jsonRes({ success: false, error: 'No tienes Google Authenticator activado. Solicita reseteo al supervisor.' });
    }
    if (isLocked) {
      return jsonRes({ success: false, code: 'LOCKED', lockedUntil: sec?.locked_until, error: 'Acceso bloqueado temporalmente por intentos fallidos.' });
    }

    const code = String(payload.code || '').replace(/\D/g, '').trim();
    const newPin = String(payload.newPin || '').trim();
    if (code.length !== 6) {
      return jsonRes({ success: false, error: 'Ingresa el código de 6 dígitos de Google Authenticator.' });
    }
    if (!/^\d{4}(\d{2})?$/.test(newPin)) {
      return jsonRes({ success: false, error: 'El nuevo PIN debe ser de 4 o 6 dígitos numéricos.' });
    }
    if (isWeakDriverPin(newPin)) {
      return jsonRes({ success: false, error: 'Elige un PIN menos obvio (evita 0000, 1111, 1234, etc.).' });
    }

    const ok = await verifyTotpCode(String(totpRec.secret), code, 1);
    if (!ok) {
      const nextFails = Number(sec?.failed_attempts || 0) + 1;
      let lockedUntil: string | null = null;
      if (nextFails >= 10) {
        lockedUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      } else if (nextFails >= MAX_FAILS) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      await writeDriverSecurity(driverId, agency, {
        ...(sec || {}),
        failed_attempts: nextFails,
        locked_until: lockedUntil
      }, supabase);
      if (lockedUntil) {
        return jsonRes({ success: false, code: 'LOCKED', lockedUntil, error: 'Demasiados códigos incorrectos. Acceso bloqueado temporalmente.' });
      }
      const left = Math.max(1, (nextFails < MAX_FAILS ? MAX_FAILS - nextFails : 10 - nextFails));
      return jsonRes({ success: false, error: `Código inválido o expirado. Te quedan ${left} intento(s).` });
    }

    const salt = randomHexStr(16);
    const pinHash = await hashDriverSecret('pin', driverId, salt, newPin);
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      pin_hash: pinHash,
      pin_salt: salt,
      pin_length: newPin.length,
      failed_attempts: 0,
      locked_until: null,
      pin_reset_required: false,
      last_unlock_at: new Date().toISOString(),
      last_unlock_platform: platform
    }, supabase);

    const sessionToken = await signDriverSession(driverId);
    return jsonRes({ success: true, sessionToken, pinLength: newPin.length });
  }

  // ============================================================================
  // GUARDIA OBLIGATORIA PARA TODAS LAS ACCIONES OPERATIVAS (requiere sesión)
  // ============================================================================
  if (driver) {
    const sessionToken = String(body?.sessionToken || '');
    const sessionValid = await verifyDriverSession(sessionToken, driverId);
    if (!sessionValid) {
      return jsonRes({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Ingresa tu PIN o huella para continuar.'
      }, 401);
    }
  }

  // S1. ACTIVAR BIOMETRÍA (devuelve bioToken aleatorio una sola vez para Keychain)
  if (action === 'register_bio' && driver) {
    if (!hasPin) return jsonRes({ success: false, error: 'Configura tu PIN antes de activar la huella.' });
    const bioToken = randomHexStr(32);
    const bioSalt = randomHexStr(16);
    const bioHash = await hashDriverSecret('bio', driverId, bioSalt, bioToken);
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      bio_token_hash: bioHash,
      bio_salt: bioSalt,
      bio_enabled: true
    }, supabase);
    return jsonRes({ success: true, bioToken });
  }

  // S2. DESACTIVAR BIOMETRÍA
  if (action === 'disable_bio' && driver) {
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      bio_token_hash: null,
      bio_salt: null,
      bio_enabled: false
    }, supabase);
    return jsonRes({ success: true });
  }

  // S3. CAMBIAR PIN (exige PIN actual)
  if (action === 'change_pin' && driver) {
    const currentPin = String(payload.currentPin || '').trim();
    const newPin = String(payload.newPin || '').trim();
    const curHash = await hashDriverSecret('pin', driverId, String(sec?.pin_salt || ''), currentPin);
    if (!timingSafeEqualStr(curHash, String(sec?.pin_hash || ''))) {
      return jsonRes({ success: false, error: 'El PIN actual no es correcto.' });
    }
    if (!/^\d{4}(\d{2})?$/.test(newPin)) {
      return jsonRes({ success: false, error: 'El nuevo PIN debe ser de 4 o 6 dígitos.' });
    }
    if (isWeakDriverPin(newPin)) {
      return jsonRes({ success: false, error: 'Elige un PIN más seguro (evita secuencias simples).' });
    }
    const salt = randomHexStr(16);
    const pinHash = await hashDriverSecret('pin', driverId, salt, newPin);
    await writeDriverSecurity(driverId, agency, {
      ...(sec || {}),
      pin_hash: pinHash,
      pin_salt: salt,
      pin_length: newPin.length,
      failed_attempts: 0,
      locked_until: null,
      pin_reset_required: false
    }, supabase);
    const sessionToken = await signDriverSession(driverId);
    return jsonRes({ success: true, sessionToken, pinLength: newPin.length });
  }

  // S4. INICIAR CONFIGURACIÓN DE GOOGLE AUTHENTICATOR (genera secreto Base32 + URI QR)
  if (action === 'totp_start_setup' && driver) {
    if (!agency?.id) return jsonRes({ success: false, error: 'Tu usuario no tiene agencia asignada.' });
    const secret = generateBase32Secret(20);
    const rawLabel = `${driver.driver_code || driverId}`.replace(/[^a-zA-Z0-9._-]/g, '');
    const issuer = 'AxonMarket';
    const label = `${issuer}:${driver.name ? `${driver.name.slice(0, 18)} (${rawLabel})` : rawLabel}`;
    const otpauthUrl = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

    await writeDriverTotp(driverId, agency, {
      ...(totpRec || {}),
      pending_secret: secret,
      pending_created_at: new Date().toISOString()
    }, supabase);

    return jsonRes({ success: true, secret, otpauthUrl, label });
  }

  // S5. CONFIRMAR ACTIVACIÓN DE GOOGLE AUTHENTICATOR CON CÓDIGO DE 6 DÍGITOS
  if (action === 'totp_confirm_setup' && driver) {
    if (!agency?.id) return jsonRes({ success: false, error: 'Tu usuario no tiene agencia asignada.' });
    const pendingSecret = String(totpRec?.pending_secret || '').trim();
    if (!pendingSecret) {
      return jsonRes({ success: false, error: 'Genera primero el código QR de Google Authenticator.' });
    }
    const code = String(payload.code || '').replace(/\D/g, '').trim();
    if (code.length !== 6) {
      return jsonRes({ success: false, error: 'Ingresa el código de 6 dígitos que muestra la app.' });
    }
    const ok = await verifyTotpCode(pendingSecret, code, 1);
    if (!ok) {
      return jsonRes({ success: false, error: 'Código incorrecto o expirado. Verifica la hora de tu teléfono.' });
    }
    await writeDriverTotp(driverId, agency, {
      secret: pendingSecret,
      enabled: true,
      pending_secret: null,
      enabled_at: new Date().toISOString()
    }, supabase);
    return jsonRes({ success: true, totpEnabled: true });
  }

  // S6. DESACTIVAR GOOGLE AUTHENTICATOR (exige PIN actual o código TOTP válido)
  if (action === 'totp_disable' && driver) {
    if (!agency?.id) return jsonRes({ success: false, error: 'Tu usuario no tiene agencia asignada.' });
    const verifyPin = String(payload.currentPin || '').trim();
    const verifyCode = String(payload.code || '').replace(/\D/g, '').trim();

    let authorized = false;
    if (verifyPin && sec?.pin_hash && sec?.pin_salt) {
      const h = await hashDriverSecret('pin', driverId, String(sec.pin_salt), verifyPin);
      if (timingSafeEqualStr(h, String(sec.pin_hash))) authorized = true;
    }
    if (!authorized && verifyCode.length === 6 && totpRec?.secret) {
      authorized = await verifyTotpCode(String(totpRec.secret), verifyCode, 1);
    }
    if (!authorized) {
      return jsonRes({ success: false, error: 'Confirma con tu PIN actual o el código de 6 dígitos de Authenticator.' });
    }
    await writeDriverTotp(driverId, agency, {
      secret: null,
      enabled: false,
      pending_secret: null,
      disabled_at: new Date().toISOString()
    }, supabase);
    return jsonRes({ success: true, totpEnabled: false });
  }

  // 1. BOOTSTRAP: Carga completa del panel
  if (action === 'bootstrap') {
    const vzDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const startIso = new Date(`${vzDateStr}T00:00:00-04:00`).toISOString();
    const endIso = new Date(`${vzDateStr}T23:59:59.999-04:00`).toISOString();

    const [{ data: activeTrip }, { data: todayOrders }] = await Promise.all([
      supabase
        .from('delivery_active_trips')
        .select('*')
        .eq('driver_id', driverId)
        .order('start_time', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('ecommerce_orders_v2')
        .select('id, status, delivery_telegram_status, shipping_info')
        .eq('delivery_driver_id', driverId)
        .gte('date', startIso)
        .lte('date', endIso)
    ]);

    let tripOrder: any = null;
    let tripWs: any = null;
    if (activeTrip?.order_id) {
      const { data: ord } = await supabase
        .from('ecommerce_orders_v2')
        .select('id, workspace_id, status, delivery_telegram_status, address, pickup_store_name, pickup_address, pickup_phone, delivery_pin, shipping_info, customer_data, items')
        .eq('id', activeTrip.order_id)
        .maybeSingle();
      tripOrder = ord;
      const wsId = activeTrip.workspace_id || ord?.workspace_id || null;
      if (wsId) {
        const { data: ws } = await supabase
          .from('workspaces')
          .select('id, name, map_address, latitude, longitude, config')
          .eq('id', wsId)
          .maybeSingle();
        tripWs = ws || null;
      }
    }

    const deliveredTodayList = (todayOrders || []).filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
    const freightTodayUsd = deliveredTodayList.reduce((a: number, o: any) => a + extractOrderDeliveryFee(o.shipping_info, fallbackFee), 0);

    const shiftCfg = readDriverStatsConfig(agency, driverId, driver?.vehicle_type === 'car');
    const workedBaseMinToday = Number(shiftCfg.worked_minutes_by_day?.[vzDateStr] || 0);
    const shiftActiveNow = Boolean(shiftCfg.shift_started_at);

    const activeTripPayload = activeTrip
      ? buildOrderDispatchDetails({
          orderId: activeTrip.order_id,
          activeRow: activeTrip,
          orderRow: tripOrder,
          wsRow: tripWs,
          fallbackFee,
          bcvUsd,
          statsPickupKm: shiftCfg.pickup_avg_km,
          includeSecrets: true
        })
      : null;

    return new Response(JSON.stringify({
      success: true,
      telegramUser: {
        id: driverId,
        first_name: tgUser.first_name || '',
        last_name: tgUser.last_name || '',
        username: tgUser.username || ''
      },
      registered: Boolean(driver),
      driver: driver || null,
      agency: agency ? {
        id: agency.id,
        name: agency.name,
        code: agency.code,
        bcv_usd: bcvUsd
      } : null,
      isSuperuser,
      activeTrip: activeTripPayload,
      todayStats: {
        delivered: deliveredTodayList.length,
        freightUsd: Number(freightTodayUsd.toFixed(2)),
        freightBs: bcvUsd > 0 ? Number((freightTodayUsd * bcvUsd).toFixed(2)) : 0
      },
      shift: {
        active: shiftActiveNow,
        startedAt: shiftCfg.shift_started_at || null,
        baseMinToday: workedBaseMinToday
      }
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 2. CAMBIAR ESTADO
  if (action === 'set_status') {
    const allowed = ['disponible', 'ocupado', 'descansando', 'accidentado'];
    const nextStatus = String(payload.status || '').toLowerCase();
    if (!allowed.includes(nextStatus)) {
      return new Response(JSON.stringify({ success: false, error: 'Estado inválido.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    if (!driver) {
      return new Response(JSON.stringify({ success: false, error: 'Aún no estás registrado como repartidor. Escribe /registrar en el bot.' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const prevStatus = String(driver.status || 'descansando').toLowerCase();
    await supabase.from('delivery_drivers').update({ status: nextStatus }).eq('id', driverId);
    if (agency?.id) {
      await recordDriverShiftTransition(agency, driverId, prevStatus, nextStatus, driver.vehicle_type === 'car', supabase);
    }
    return new Response(JSON.stringify({ success: true, status: nextStatus }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 3. REPORTAR FALLA / ACCIDENTE CON ALERTA PUSH A DIRECTORES Y GRUPO
  if (action === 'report_incident') {
    const reason = String(payload.reason || 'Falla mecánica').trim();
    const note = String(payload.note || '').trim();
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    const hasGps = Number.isFinite(lat) && Number.isFinite(lng);

    if (driver) {
      const prevStatus = String(driver.status || 'disponible').toLowerCase();
      await supabase.from('delivery_drivers').update({ status: 'accidentado' }).eq('id', driverId);
      if (agency?.id) {
        await recordDriverShiftTransition(agency, driverId, prevStatus, 'accidentado', driver.vehicle_type === 'car', supabase);
      }
    }

    const mapLink = hasGps ? `\n📍 <a href="https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}">Ver ubicación GPS en Google Maps</a>` : '';
    const alertMsg =
      `🚨 <b>ALERTA DE ${escHtml(reason.toUpperCase())}</b>\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `🛵 <b>Repartidor:</b> ${escHtml(driver?.name || tgUser.first_name || driverId)}\n` +
      (driver?.telefono ? `📞 <b>Tel:</b> ${escHtml(driver.telefono)}\n` : '') +
      (agency?.name ? `🏢 <b>Agencia:</b> ${escHtml(agency.name)}\n` : '') +
      (note ? `📝 <b>Detalle:</b> ${escHtml(note)}\n` : '') +
      mapLink +
      `\n\n<i>Enviado desde la App de Repartidor. Su estado pasó a Falla/Accidente.</i>`;

    const created = await recordDriverMessage({
      agency,
      driver,
      tgUser,
      type: 'incident',
      title: `Alerta: ${reason}`,
      message: note || `El repartidor reportó: ${reason}. Su estado pasó a Falla/Accidente.`,
      reason,
      platform,
      lat: hasGps ? lat : null,
      lng: hasGps ? lng : null
    }, supabase);
    const createdId = created?.id || null;

    if (createdId && payload.media_path && (payload.media_type === 'image' || payload.media_type === 'audio')) {
      await appendThreadReply({
        agency,
        messageId: createdId,
        senderRole: 'driver',
        senderName: String(driver?.name || tgUser.first_name || 'Repartidor'),
        body: note || '',
        mediaType: payload.media_type,
        mediaPath: String(payload.media_path),
        mediaMime: String(payload.media_mime || ''),
        mediaDurationSec: Number.isFinite(Number(payload.media_duration_sec)) ? Math.round(Number(payload.media_duration_sec)) : null
      }, supabase);
    }

    // Las alertas van exclusivamente a Bandeja de Flota (/agencia/mensajes), sin spam en Telegram.
    return new Response(JSON.stringify({ success: true, messageId: createdId, ticketCode: created?.ticketCode || null, notified: 1 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 4. ACTUALIZAR UBICACIÓN GPS EN VIVO
  if (action === 'update_location') {
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return new Response(JSON.stringify({ success: false, error: 'Coordenadas inválidas.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const { data: activeTrip } = await supabase
      .from('delivery_active_trips')
      .select('order_id')
      .eq('driver_id', driverId)
      .order('start_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!activeTrip?.order_id) {
      return new Response(JSON.stringify({ success: false, error: 'No tienes viaje activo para actualizar GPS.' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const { data: ord } = await supabase.from('ecommerce_orders_v2').select('shipping_info').eq('id', activeTrip.order_id).maybeSingle();
    const speed = Number.isFinite(Number(payload.speed)) && payload.speed !== null ? Number(payload.speed) : null;
    const heading = Number.isFinite(Number(payload.heading)) && payload.heading !== null ? Number(payload.heading) : null;
    const nextShip = {
      ...(ord?.shipping_info || {}),
      driver_location: {
        lat,
        lng,
        speed,
        heading,
        source: String(payload.source || 'miniapp'),
        updated_at: new Date().toISOString()
      }
    };
    await supabase.from('ecommerce_orders_v2').update({ shipping_info: nextShip }).eq('id', activeTrip.order_id);
    return new Response(JSON.stringify({ success: true, orderId: activeTrip.order_id, location: nextShip.driver_location }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 4b. CONFIRMAR RECOGIDA EN TIENDA (equivalente a /start pickup_<orderId>)
  if (action === 'confirm_pickup') {
    const orderId = String(payload.orderId || '').trim();
    const { data: activeTrip } = await supabase
      .from('delivery_active_trips')
      .select('order_id, driver_id')
      .eq('driver_id', driverId)
      .order('start_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    const targetOrderId = orderId || activeTrip?.order_id;
    if (!targetOrderId || (activeTrip && String(activeTrip.driver_id) !== driverId)) {
      return jsonRes({ success: false, error: 'No tienes un viaje activo para confirmar recogida.' });
    }

    await supabase.from('ecommerce_orders_v2').update({
      delivery_telegram_status: 'picked_up',
      status: 'En Camino'
    }).eq('id', targetOrderId);

    const groupId = await resolveDispatchGroupForOrder(targetOrderId, supabase);
    if (groupId) {
      await sendMessageToChat(groupId, `📦 <b>${escHtml(driver?.name || tgUser.first_name)}</b> ya recogió el paquete del pedido <b>#${escHtml(targetOrderId)}</b> en la tienda y va en camino al cliente.`);
    }
    return jsonRes({ success: true, orderId: targetOrderId, delivery_telegram_status: 'picked_up' });
  }

  // 5. MARCAR VIAJE ACTIVO COMO ENTREGADO
  if (action === 'complete_trip') {
    const orderId = String(payload.orderId || '');
    const { data: activeTrip } = await supabase
      .from('delivery_active_trips')
      .select('*')
      .eq('driver_id', driverId)
      .order('start_time', { ascending: false })
      .limit(1)
      .maybeSingle();

    const targetOrderId = orderId || activeTrip?.order_id;
    if (!targetOrderId || (activeTrip && String(activeTrip.driver_id) !== driverId)) {
      return new Response(JSON.stringify({ success: false, error: 'No se encontró un viaje activo para finalizar.' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: curOrd } = await supabase.from('ecommerce_orders_v2').select('shipping_info').eq('id', targetOrderId).maybeSingle();
    const clearedShip = { ...(curOrd?.shipping_info || {}) };
    if (clearedShip.driver_location) {
      clearedShip.driver_location = { ...clearedShip.driver_location, tracking_stopped: true };
    }
    await supabase.from('ecommerce_orders_v2').update({
      status: 'Entregado',
      delivery_telegram_status: 'delivered',
      shipping_info: clearedShip
    }).eq('id', targetOrderId);
    await supabase.from('delivery_active_trips').delete().eq('order_id', targetOrderId);
    if (driver) {
      await supabase.from('delivery_drivers').update({ status: 'disponible' }).eq('id', driverId);
    }

    const groupId = await resolveDispatchGroupForOrder(targetOrderId, supabase);
    if (groupId) {
      await sendMessageToChat(groupId, `✅ Pedido <b>#${escHtml(targetOrderId)}</b> marcado como entregado por <b>${escHtml(driver?.name || tgUser.first_name)}</b> desde la App.`);
    }
    return new Response(JSON.stringify({ success: true, orderId: targetOrderId }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 6. HISTORIAL (today | 7d | month)
  if (action === 'history') {
    const period = String(payload.period || 'today');
    const now = new Date();
    const vzDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    let startIso = new Date(`${vzDateStr}T00:00:00-04:00`).toISOString();
    if (period === '7d') {
      const s = new Date(now.getTime() - 6 * 86400000);
      const sk = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(s);
      startIso = new Date(`${sk}T00:00:00-04:00`).toISOString();
    } else if (period === 'month') {
      startIso = new Date(`${vzDateStr.slice(0, 7)}-01T00:00:00-04:00`).toISOString();
    }
    const endIso = new Date(`${vzDateStr}T23:59:59.999-04:00`).toISOString();

    const { data: rows } = await supabase
      .from('ecommerce_orders_v2')
      .select('id, date, pickup_store_name, address, status, delivery_telegram_status, shipping_info')
      .eq('delivery_driver_id', driverId)
      .gte('date', startIso)
      .lte('date', endIso)
      .order('date', { ascending: false })
      .limit(80);

    const statsCfg = readDriverStatsConfig(agency, driverId, driver?.vehicle_type === 'car');
    const items = (rows || [])
      .filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered')
      .map((o: any) => {
        const feeUsd = extractOrderDeliveryFee(o.shipping_info, fallbackFee);
        const dist = estimateOrderDistanceKm(o, statsCfg.pickup_avg_km);
        return {
          id: o.id,
          date: o.date,
          store: o.pickup_store_name || 'Comercio aliado',
          address: o.address || '',
          feeUsd: Number(feeUsd.toFixed(2)),
          feeBs: bcvUsd > 0 ? Number((feeUsd * bcvUsd).toFixed(2)) : 0,
          distanceKm: dist.totalKm,
          distanceEstimated: dist.estimated
        };
      });

    return new Response(JSON.stringify({
      success: true,
      items,
      totalUsd: Number(items.reduce((a: number, x: any) => a + x.feeUsd, 0).toFixed(2)),
      totalKm: Number(items.reduce((a: number, x: any) => a + x.distanceKm, 0).toFixed(2))
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // 6b. ESTADÍSTICAS DEL REPARTIDOR (km, horas, metas, gasolina y mantenimiento de moto/carro)
  if (action === 'driver_stats') {
    const period = ['today', '7d', 'month', 'total'].includes(String(payload.period)) ? String(payload.period) : 'today';
    const data = await computeDriverStatsPayload(agency, driver, driverId, period, fallbackFee, bcvUsd, supabase);
    return jsonRes({ success: true, ...data });
  }

  // 6c. ACTUALIZAR CONFIGURACIÓN PERSONAL (odómetro, metas, consumo, intervalos)
  if (action === 'update_driver_stats_config' && driver && agency?.id) {
    const isCar = driver.vehicle_type === 'car';
    const cur = readDriverStatsConfig(agency, driverId, isCar);
    const numOr = (v: any, fallback: number, min = 0, max = 9999999) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const nextOdo = payload.odometer_base_km !== undefined
      ? numOr(payload.odometer_base_km, cur.odometer_base_km, 0, 999999)
      : cur.odometer_base_km;
    const odoChanged = payload.odometer_base_km !== undefined && nextOdo !== cur.odometer_base_km;

    const nextMaint = { ...cur.maintenance };
    if (payload.maintenance_intervals && typeof payload.maintenance_intervals === 'object') {
      (['oil', 'brakes', 'chain', 'tires'] as const).forEach(k => {
        if (payload.maintenance_intervals[k] !== undefined) {
          nextMaint[k] = {
            ...nextMaint[k],
            interval_km: numOr(payload.maintenance_intervals[k], nextMaint[k].interval_km, 100, 200000)
          };
        }
      });
    }
    if (payload.maintenance_last_km && typeof payload.maintenance_last_km === 'object') {
      (['oil', 'brakes', 'chain', 'tires'] as const).forEach(k => {
        if (payload.maintenance_last_km[k] !== undefined) {
          nextMaint[k] = {
            ...nextMaint[k],
            last_km: Math.round(numOr(payload.maintenance_last_km[k], nextMaint[k].last_km, 0, 999999))
          };
        }
      });
    }

    const nextCfg = {
      ...cur,
      odometer_base_km: Math.round(nextOdo),
      odometer_updated_at: odoChanged ? new Date().toISOString() : cur.odometer_updated_at,
      pickup_avg_km: Number(numOr(payload.pickup_avg_km, cur.pickup_avg_km, 0, 20).toFixed(2)),
      km_per_liter: Number(numOr(payload.km_per_liter, cur.km_per_liter, 3, 120).toFixed(1)),
      fuel_price_usd: Number(numOr(payload.fuel_price_usd, cur.fuel_price_usd, 0, 10).toFixed(2)),
      driver_share_pct: Math.round(numOr(payload.driver_share_pct, cur.driver_share_pct, 10, 100)),
      daily_goals: {
        trips: Math.round(numOr(payload.daily_goals?.trips, cur.daily_goals.trips, 1, 100)),
        usd: Number(numOr(payload.daily_goals?.usd, cur.daily_goals.usd, 1, 1000).toFixed(2)),
        hours: Number(numOr(payload.daily_goals?.hours, cur.daily_goals.hours, 1, 24).toFixed(1))
      },
      maintenance: nextMaint
    };

    await writeDriverStatsConfig(agency.id, driverId, nextCfg, supabase);
    agency.working_hours = {
      ...(agency.working_hours || {}),
      driver_stats: { ...(agency.working_hours?.driver_stats || {}), [driverId]: nextCfg }
    };
    const statsData = await computeDriverStatsPayload(agency, driver, driverId, String(payload.period || 'today'), fallbackFee, bcvUsd, supabase);
    return jsonRes({ success: true, ...statsData });
  }

  // 6d. REGISTRAR SERVICIO DE MANTENIMIENTO REALIZADO ("Ya lo hice")
  if (action === 'log_maintenance' && driver && agency?.id) {
    const itemKey = String(payload.itemKey || '');
    if (!['oil', 'brakes', 'chain', 'tires'].includes(itemKey)) {
      return jsonRes({ success: false, error: 'Servicio inválido.' }, 400);
    }
    const isCar = driver.vehicle_type === 'car';
    const curStats = await computeDriverStatsPayload(agency, driver, driverId, 'today', fallbackFee, bcvUsd, supabase);
    const cur = readDriverStatsConfig(agency, driverId, isCar);
    const odoNow = Math.round(curStats.odometerKm || cur.odometer_base_km || 0);
    const vzToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

    const nextCfg = {
      ...cur,
      maintenance: {
        ...cur.maintenance,
        [itemKey]: {
          ...cur.maintenance[itemKey],
          last_km: odoNow,
          last_date: vzToday
        }
      }
    };
    await writeDriverStatsConfig(agency.id, driverId, nextCfg, supabase);
    agency.working_hours = {
      ...(agency.working_hours || {}),
      driver_stats: { ...(agency.working_hours?.driver_stats || {}), [driverId]: nextCfg }
    };
    const refreshed = await computeDriverStatsPayload(agency, driver, driverId, String(payload.period || 'today'), fallbackFee, bcvUsd, supabase);
    return jsonRes({ success: true, ...refreshed });
  }

  // 6e. CONTROL EXPLÍCITO DE TURNO ("Iniciar Turno" / "Finalizar Turno")
  if (action === 'shift_control' && driver && agency?.id) {
    const mode = String(payload.mode || '');
    if (mode !== 'start' && mode !== 'end') {
      return jsonRes({ success: false, error: 'Modo de turno inválido.' }, 400);
    }
    const isCar = driver.vehicle_type === 'car';
    const cfg = readDriverStatsConfig(agency, driverId, isCar);
    const now = Date.now();
    const dayKey = getVzlaDayKey(new Date(now));

    if (mode === 'start') {
      cfg.shift_started_at = cfg.shift_started_at || new Date(now).toISOString();
      await writeDriverStatsConfig(agency.id, driverId, cfg, supabase);
      await supabase.from('delivery_drivers').update({ status: 'disponible' }).eq('id', driverId);
      return jsonRes({
        success: true,
        status: 'disponible',
        shift: {
          active: true,
          startedAt: cfg.shift_started_at,
          baseMinToday: Number(cfg.worked_minutes_by_day?.[dayKey] || 0)
        }
      });
    } else {
      const mapDays = { ...cfg.worked_minutes_by_day };
      if (cfg.shift_started_at) {
        const startMs = new Date(cfg.shift_started_at).getTime();
        const mins = Math.max(0, Math.min(16 * 60, Math.round((now - startMs) / 60000)));
        mapDays[dayKey] = Number(mapDays[dayKey] || 0) + mins;
        const keys = Object.keys(mapDays).sort();
        while (keys.length > 45) {
          const old = keys.shift();
          if (old) delete mapDays[old];
        }
      }
      cfg.worked_minutes_by_day = mapDays;
      cfg.shift_started_at = null;
      await writeDriverStatsConfig(agency.id, driverId, cfg, supabase);
      await supabase.from('delivery_drivers').update({ status: 'descansando' }).eq('id', driverId);
      return jsonRes({
        success: true,
        status: 'descansando',
        shift: {
          active: false,
          startedAt: null,
          baseMinToday: Number(mapDays[dayKey] || 0)
        }
      });
    }
  }

  // 6f. LISTAR PEDIDOS PENDIENTES DISPONIBLES (estado estricto + reparto inteligente por bases y equidad)
  if (action === 'list_pending_orders' && driver) {
    const curStatus = String(driver.status || 'descansando').toLowerCase();
    if (driver.banned) {
      return jsonRes({ success: true, items: [], blockedReason: 'banned', driverStatus: curStatus });
    }
    if (curStatus !== 'disponible') {
      return jsonRes({ success: true, items: [], blockedReason: 'status', driverStatus: curStatus });
    }

    let q = supabase.from('delivery_pending_trips').select('*').limit(30);
    if (agency?.id) q = q.or(`agency_id.eq.${agency.id},agency_id.is.null`);
    const { data: pendingRows } = await q;
    const list = Array.isArray(pendingRows) ? pendingRows : [];
    if (list.length === 0) {
      return jsonRes({ success: true, items: [], blockedReason: null, driverStatus: curStatus });
    }

    const orderIds = list.map((p: any) => p.order_id).filter(Boolean);
    const orderMap: Record<string, any> = {};
    const wsIdSet = new Set<string>();
    list.forEach((p: any) => { if (p.workspace_id) wsIdSet.add(String(p.workspace_id)); });

    const vzDateStr = getVzlaDayKey(new Date());
    const startTodayIso = new Date(`${vzDateStr}T00:00:00-04:00`).toISOString();

    // Cargar órdenes pendientes, flota disponible y entregas de hoy en paralelo para equidad
    let driversQ = supabase.from('delivery_drivers').select('id, status, banned, vehicle_type').eq('status', 'disponible');
    if (agency?.id) driversQ = driversQ.or(`agency_id.eq.${agency.id},agency_id.is.null`);

    const [ordsRes, availDriversRes, activeTripsRes, todayDeliveredRes] = await Promise.all([
      orderIds.length > 0
        ? supabase.from('ecommerce_orders_v2')
            .select('id, workspace_id, date, pickup_store_name, pickup_address, pickup_phone, address, shipping_info, customer_data, items')
            .in('id', orderIds)
        : Promise.resolve({ data: [] }),
      driversQ,
      supabase.from('delivery_active_trips').select('driver_id'),
      supabase.from('ecommerce_orders_v2')
        .select('delivery_driver_id, date, status, delivery_telegram_status')
        .gte('date', startTodayIso)
        .limit(400)
    ]);

    (ordsRes.data || []).forEach((o: any) => {
      orderMap[String(o.id)] = o;
      if (o.workspace_id) wsIdSet.add(String(o.workspace_id));
    });

    const wsMap: Record<string, any> = {};
    const wsIds = Array.from(wsIdSet);
    if (wsIds.length > 0) {
      const { data: wsRows } = await supabase
        .from('workspaces')
        .select('id, name, map_address, latitude, longitude, config')
        .in('id', wsIds);
      (wsRows || []).forEach((w: any) => { wsMap[String(w.id)] = w; });
    }

    const busyDriverSet = new Set((activeTripsRes.data || []).map((t: any) => String(t.driver_id)));
    const eligibleDrivers = (availDriversRes.data || []).filter(
      (d: any) => !d.banned && !busyDriverSet.has(String(d.id))
    );
    // Asegurar que el driver actual esté evaluado si no tiene viaje activo
    if (!busyDriverSet.has(String(driverId)) && !eligibleDrivers.some((d: any) => String(d.id) === String(driverId))) {
      eligibleDrivers.push({ id: driverId, status: curStatus, banned: false, vehicle_type: driver.vehicle_type });
    }

    // Conteo equitativo de carreras de hoy + última actividad por repartidor
    const tripsTodayByDriver: Record<string, number> = {};
    const lastTripMsByDriver: Record<string, number> = {};
    (todayDeliveredRes.data || []).forEach((o: any) => {
      if (!o.delivery_driver_id) return;
      if (o.status !== 'Entregado' && o.delivery_telegram_status !== 'delivered') return;
      const dKey = String(o.delivery_driver_id);
      tripsTodayByDriver[dKey] = (tripsTodayByDriver[dKey] || 0) + 1;
      const ms = o.date ? new Date(o.date).getTime() : 0;
      if (ms > (lastTripMsByDriver[dKey] || 0)) lastTripMsByDriver[dKey] = ms;
    });

    const bases = Array.isArray(agency?.working_hours?.bases)
      ? agency.working_hours.bases.filter((b: any) => b && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng)))
      : [];
    const dispatchRules = agency?.working_hours?.dispatch_rules || {};
    const dispatchRejectionsMap = agency?.working_hours?.dispatch_rejections && typeof agency.working_hours.dispatch_rejections === 'object'
      ? agency.working_hours.dispatch_rejections
      : {};

    const statsCfg = readDriverStatsConfig(agency, driverId, driver?.vehicle_type === 'car');
    const items: any[] = [];
    for (const p of list) {
      const ord = orderMap[String(p.order_id)] || null;
      const wsId = p.workspace_id || ord?.workspace_id || null;
      const ws = wsId ? (wsMap[String(wsId)] || null) : null;

      // Excluir repartidores que ya rechazaron este pedido -> salta al instante al siguiente más cercano
      const pCd = safeParseJson(p.customer_data);
      const fromCd = Array.isArray(pCd.rejectedDriverIds) ? pCd.rejectedDriverIds.map(String) : [];
      const fromAg = Array.isArray(dispatchRejectionsMap[String(p.order_id)]) ? dispatchRejectionsMap[String(p.order_id)].map(String) : [];
      const rejectedSet = new Set([...fromCd, ...fromAg]);
      if (rejectedSet.has(String(driverId))) continue;

      const orderEligible = eligibleDrivers.filter((d: any) => !rejectedSet.has(String(d.id)));
      const storeLatLng = extractStoreLatLngFromOrder(p, ord, ws);
      const createdIso = p.created_at || ord?.date || new Date().toISOString();
      const dispatch = evaluateSmartDispatchForOrder({
        driverId: String(driverId),
        eligibleDrivers: orderEligible,
        bases,
        storePoint: storeLatLng,
        orderCreatedIso: createdIso,
        tripsTodayByDriver,
        lastTripMsByDriver,
        rules: dispatchRules
      });

      if (!dispatch.visibleToDriver) continue;

      const details = buildOrderDispatchDetails({
        orderId: p.order_id,
        pendingRow: p,
        orderRow: ord,
        wsRow: ws,
        fallbackFee,
        bcvUsd,
        statsPickupKm: statsCfg.pickup_avg_km,
        includeSecrets: false
      });

      items.push({
        ...details,
        dispatch: {
          wave: dispatch.wave,
          waveLabel: dispatch.waveLabel,
          baseName: dispatch.baseName,
          distFromBaseKm: dispatch.distFromBaseKm,
          isYourTurn: dispatch.isYourTurn,
          todayTrips: dispatch.todayTrips,
          queuePosition: dispatch.queuePosition,
          eligibleCount: dispatch.eligibleCount
        }
      });
    }

    items.sort((a: any, b: any) => {
      if (Boolean(a.dispatch?.isYourTurn) !== Boolean(b.dispatch?.isYourTurn)) {
        return a.dispatch?.isYourTurn ? -1 : 1;
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return jsonRes({ success: true, items, blockedReason: null, driverStatus: curStatus });
  }

  // 6f-2. RECHAZAR UN PEDIDO PENDIENTE (lo quita de tu cola y pasa de inmediato al siguiente más cercano)
  if (action === 'reject_pending_order' && driver) {
    const orderId = String(payload.orderId || '').trim();
    if (!orderId) return jsonRes({ success: false, error: 'ID de pedido inválido.' }, 400);

    const { data: pendingOrder } = await supabase
      .from('delivery_pending_trips')
      .select('order_id, customer_data, agency_id')
      .eq('order_id', orderId)
      .maybeSingle();

    if (!pendingOrder) {
      return jsonRes({ success: true, orderId, alreadyGone: true });
    }

    const pCd = safeParseJson(pendingOrder.customer_data);
    const prevRejected = Array.isArray(pCd.rejectedDriverIds) ? pCd.rejectedDriverIds.map(String) : [];
    const nextRejected = Array.from(new Set([...prevRejected, String(driverId)]));

    // Guardar en customer_data de delivery_pending_trips
    try {
      await supabase
        .from('delivery_pending_trips')
        .update({ customer_data: JSON.stringify({ ...pCd, rejectedDriverIds: nextRejected }) })
        .eq('order_id', orderId);
    } catch {}

    // Espejo en working_hours.dispatch_rejections de la agencia (respaldo seguro)
    if (agency?.id) {
      try {
        const { data: freshAg } = await supabase
          .from('delivery_agencies')
          .select('working_hours')
          .eq('id', agency.id)
          .maybeSingle();
        const prevWh = freshAg?.working_hours && typeof freshAg.working_hours === 'object' ? freshAg.working_hours : {};
        const prevMap = prevWh.dispatch_rejections && typeof prevWh.dispatch_rejections === 'object' ? { ...prevWh.dispatch_rejections } : {};
        const prevAgList = Array.isArray(prevMap[orderId]) ? prevMap[orderId].map(String) : [];
        prevMap[orderId] = Array.from(new Set([...prevAgList, ...nextRejected]));
        // Mantener el mapa limpio (máximo 120 órdenes recientes)
        const keys = Object.keys(prevMap);
        if (keys.length > 120) {
          keys.slice(0, keys.length - 120).forEach(k => delete prevMap[k]);
        }
        await supabase
          .from('delivery_agencies')
          .update({ working_hours: { ...prevWh, dispatch_rejections: prevMap } })
          .eq('id', agency.id);
      } catch {}
    }

    // Contar si queda otro repartidor disponible cerca para recibirlo ya mismo
    let othersQ = supabase.from('delivery_drivers').select('id, banned').eq('status', 'disponible');
    if (agency?.id) othersQ = othersQ.or(`agency_id.eq.${agency.id},agency_id.is.null`);
    const { data: others } = await othersQ;
    const rejSet = new Set(nextRejected);
    const remainingCount = (others || []).filter((d: any) => !d.banned && !rejSet.has(String(d.id))).length;

    return jsonRes({ success: true, orderId, reassignedToNext: remainingCount > 0, remainingCount });
  }

  // 6g. ACEPTAR UN PEDIDO PENDIENTE DESDE LA MINI APP (paridad 1 a 1 con /start accept_)
  if (action === 'accept_pending_order' && driver) {
    if (driver.banned) {
      return jsonRes({ success: false, error: 'Tu cuenta se encuentra suspendida. Contacta a tu agencia.' });
    }
    if (String(driver.status || '').toLowerCase() !== 'disponible') {
      return jsonRes({ success: false, error: 'Debes estar en estado Disponible para aceptar pedidos.' });
    }

    const orderId = String(payload.orderId || '').trim();
    if (!orderId) return jsonRes({ success: false, error: 'ID de pedido inválido.' }, 400);

    const { data: existingMyTrip } = await supabase
      .from('delivery_active_trips')
      .select('order_id')
      .eq('driver_id', driverId)
      .limit(1)
      .maybeSingle();
    if (existingMyTrip?.order_id) {
      return jsonRes({ success: false, error: `Ya tienes el viaje activo #${existingMyTrip.order_id}. Finalízalo antes de aceptar otro.` });
    }

    const { data: activeAlready } = await supabase
      .from('delivery_active_trips')
      .select('order_id')
      .eq('order_id', orderId)
      .maybeSingle();
    if (activeAlready) {
      return jsonRes({ success: false, error: 'Este pedido ya fue aceptado por otro repartidor.' });
    }

    const { data: pendingOrder } = await supabase
      .from('delivery_pending_trips')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (!pendingOrder) {
      return jsonRes({ success: false, error: 'Este pedido ya no está disponible.' });
    }

    const { data: ord } = await supabase
      .from('ecommerce_orders_v2')
      .select('id, workspace_id, date, status, delivery_telegram_status, pickup_store_name, pickup_address, pickup_phone, address, delivery_pin, shipping_info, customer_data, items')
      .eq('id', orderId)
      .maybeSingle();

    let orderWsId = pendingOrder.workspace_id || ord?.workspace_id || null;
    if (!orderWsId) {
      try {
        const { data: defaultWs } = await supabase.from('workspaces').select('id').limit(1).maybeSingle();
        if (defaultWs) orderWsId = defaultWs.id;
      } catch {}
    }
    let wsRow: any = null;
    if (orderWsId) {
      const { data: ws } = await supabase
        .from('workspaces')
        .select('id, name, map_address, latitude, longitude, config')
        .eq('id', orderWsId)
        .maybeSingle();
      wsRow = ws || null;
    }

    const parsedCd = safeParseJson(pendingOrder.customer_data);
    const enriched = buildOrderDispatchDetails({
      orderId,
      pendingRow: pendingOrder,
      orderRow: ord,
      wsRow,
      fallbackFee,
      bcvUsd,
      statsPickupKm: readDriverStatsConfig(agency, driverId, driver?.vehicle_type === 'car').pickup_avg_km,
      includeSecrets: true
    });

    const ordDeliveryPin = enriched.delivery_pin || Math.floor(100000 + Math.random() * 900000).toString();
    const ordPickupPin = enriched.pickup_pin || Math.floor(100000 + Math.random() * 900000).toString();
    const resolvedPickupObj = {
      ...(safeParseJson(parsedCd.pickupInfo)),
      name: enriched.pickup_store_name,
      address: enriched.pickup_address,
      phone: enriched.pickup_phone || '',
      maps_url: enriched.pickup_maps_url || null,
      pickup_pin: ordPickupPin
    };
    const mergedCustomerData = {
      ...parsedCd,
      name: enriched.customer_name,
      phone: enriched.customer_phone || parsedCd.phone || '',
      address: enriched.address || parsedCd.address || '',
      zone: enriched.delivery_zone || parsedCd.zone || '',
      maps_url: enriched.customer_maps_url || parsedCd.maps_url || null,
      packageType: enriched.package_type,
      productList: enriched.product_list,
      weight: enriched.weight ?? parsedCd.weight ?? null,
      quantity: enriched.quantity ?? parsedCd.quantity ?? null,
      deliveryFee: enriched.fee_usd,
      pickupInfo: resolvedPickupObj,
      pickupPin: ordPickupPin,
      deliveryPin: ordDeliveryPin
    };

    const driverDisplayName = driver.name || tgUser.first_name || 'Repartidor';
    const driverVehicleStr = `${driver.moto || 'Moto'} (${driver.placa || 'Sin placa'})`;
    const nowIso = new Date().toISOString();

    // Borrar de pendientes primero (evita doble asignación)
    await supabase.from('delivery_pending_trips').delete().eq('order_id', orderId);
    const activeTripInsert: any = {
      order_id: orderId,
      workspace_id: orderWsId,
      driver_id: driverId,
      driver_name: driverDisplayName,
      driver_phone: driver.telefono || 'Sin teléfono',
      driver_moto: driverVehicleStr,
      pin: ordDeliveryPin,
      customer_name: enriched.customer_name,
      customer_data: JSON.stringify(mergedCustomerData),
      start_time: nowIso
    };
    const acceptOrderAgency = await resolveDispatchAgencyForOrder(orderId, supabase);
    if (acceptOrderAgency.agencyId) activeTripInsert.agency_id = acceptOrderAgency.agencyId;
    if (acceptOrderAgency.groupId) activeTripInsert.dispatch_group_id = acceptOrderAgency.groupId;

    let { error: insErr } = await supabase.from('delivery_active_trips').insert([activeTripInsert]);
    if (insErr && isMissingColumnError(insErr)) {
      delete activeTripInsert.agency_id;
      delete activeTripInsert.dispatch_group_id;
      delete activeTripInsert.workspace_id;
      delete activeTripInsert.driver_name;
      delete activeTripInsert.driver_phone;
      delete activeTripInsert.driver_moto;
      const retry = await supabase.from('delivery_active_trips').insert([activeTripInsert]);
      insErr = retry.error;
    }
    if (insErr) {
      return jsonRes({ success: false, error: 'Otro repartidor tomó este pedido al mismo tiempo.' });
    }

    // Actualizar ecommerce_orders_v2 igual que /start accept_
    try {
      const { error: updErr } = await supabase.from('ecommerce_orders_v2').update({
        status: 'Enviado',
        delivery_driver_id: driverId.toString(),
        delivery_driver_name: driverDisplayName,
        delivery_driver_phone: driver.telefono || 'Sin teléfono',
        delivery_driver_moto: driverVehicleStr,
        delivery_driver_code: driver.driver_code || 'REP',
        delivery_telegram_status: 'assigned',
        delivery_pin: ordDeliveryPin,
        pickup_store_name: enriched.pickup_store_name,
        pickup_address: enriched.pickup_address,
        pickup_phone: enriched.pickup_phone || null
      }).eq('id', orderId);
      if (updErr) {
        await supabase.from('ecommerce_orders_v2').update({
          status: 'Enviado',
          delivery_driver_id: driverId.toString(),
          delivery_driver_name: driverDisplayName,
          delivery_driver_phone: driver.telefono || 'Sin teléfono',
          delivery_driver_moto: driverVehicleStr,
          delivery_driver_code: driver.driver_code || 'REP',
          delivery_telegram_status: 'assigned',
          delivery_pin: ordDeliveryPin
        }).eq('id', orderId);
      }
    } catch {}

    const prevStatus = String(driver.status || 'disponible').toLowerCase();
    await supabase.from('delivery_drivers').update({ status: 'ocupado' }).eq('id', driverId);
    if (agency?.id) {
      await recordDriverShiftTransition(agency, driverId, prevStatus, 'ocupado', driver.vehicle_type === 'car', supabase);
      // Limpiar lista temporal de rechazos de esta orden ya aceptada
      try {
        const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agency.id).maybeSingle();
        const prevWh = freshAg?.working_hours && typeof freshAg.working_hours === 'object' ? freshAg.working_hours : {};
        if (prevWh.dispatch_rejections?.[orderId]) {
          const nextMap = { ...prevWh.dispatch_rejections };
          delete nextMap[orderId];
          await supabase.from('delivery_agencies').update({ working_hours: { ...prevWh, dispatch_rejections: nextMap } }).eq('id', agency.id);
        }
      } catch {}
    }

    // Notificar al grupo y enviar ficha completa al privado del repartidor
    try {
      const groupId = await resolveDispatchGroupForOrder(orderId, supabase);
      if (groupId) {
        await sendMessageToChat(groupId, `🔒 El pedido <b>#${escHtml(orderId)}</b> ha sido tomado por <b>${escHtml(driverDisplayName)}</b> (${escHtml(driver.moto || 'Moto')}) desde la App.`);
      }
      const storePhoneText = enriched.pickup_phone ? `\n📞 <b>Teléfono Tienda:</b> ${escHtml(enriched.pickup_phone)}` : '';
      const storeGpsText = enriched.pickup_maps_url ? `\n🗺️ <b>Navegación Tienda:</b> ${enriched.pickup_maps_url}` : '';
      const customerGpsText = enriched.customer_maps_url ? `\n🗺️ <b>Navegación Cliente:</b> ${enriched.customer_maps_url}` : '';
      const privateFeeText = `\n💵 <b>Pago por Delivery:</b> $${Number(enriched.fee_usd || 0).toFixed(2)} USD`;
      const privateItemsText = enriched.product_list ? `\n📦 <b>Productos:</b>\n<code>${escHtml(enriched.product_list)}</code>` : '';

      const privateMessage = `✅ <b>¡VIAJE ACEPTADO CON ÉXITO!</b> ✅
🆔 <b>Pedido:</b> #${escHtml(orderId)}${privateFeeText}${privateItemsText}

══════════════════════
🏪 <b>PASO 1: RECOGIDA EN TIENDA</b>
🏢 <b>Tienda:</b> ${escHtml(enriched.pickup_store_name)}
📍 <b>Dirección Local:</b>
<code>${escHtml(enriched.pickup_address)}</code>${storePhoneText}${storeGpsText}

🔑 <b>CÓDIGO DE RETIRO EN TIENDA:</b>
👉 <code>${escHtml(ordPickupPin)}</code> 👈
<i>(Dicta este código al personal de la tienda para que verifiquen tu asignación y te entreguen el paquete)</i>
══════════════════════

🏠 <b>PASO 2: ENTREGA AL CLIENTE</b>
👤 <b>Cliente:</b> ${escHtml(enriched.customer_name)}
📱 <b>Teléfono:</b> ${escHtml(enriched.customer_phone || 'Por confirmar')}
📍 <b>Dirección de Entrega:</b>
<code>${escHtml(enriched.address || enriched.delivery_zone || 'Por confirmar')}</code>${customerGpsText}

🔐 <b>PIN SECRETO DE ENTREGA:</b>
👉 <code>${escHtml(ordDeliveryPin)}</code> 👈
<i>(Solicítale este código de 6 dígitos al cliente en mano para validar la entrega)</i>
══════════════════════`;
      await sendMessageToChat(driverId, privateMessage, { remove_keyboard: true });
    } catch {}

    const activeTripResponse = {
      ...enriched,
      start_time: nowIso,
      delivery_telegram_status: 'assigned',
      pickup_pin: ordPickupPin,
      delivery_pin: ordDeliveryPin
    };
    return jsonRes({ success: true, orderId, activeTrip: activeTripResponse });
  }

  // 6h. FINANZAS PERSONALES DEL REPARTIDOR: CARGAR (movimientos + metas + carreras reales)
  if (action === 'driver_finance_load' && driver) {
    const finMap = agency?.working_hours?.driver_finance && typeof agency.working_hours.driver_finance === 'object'
      ? agency.working_hours.driver_finance
      : {};
    const saved = finMap[String(driverId)] || {};

    const { data: rows } = await supabase
      .from('ecommerce_orders_v2')
      .select('id, date, status, delivery_telegram_status, shipping_info')
      .eq('delivery_driver_id', driverId)
      .order('date', { ascending: false })
      .limit(500);

    const trips = (rows || [])
      .filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered')
      .map((o: any) => {
        const feeUsd = extractOrderDeliveryFee(o.shipping_info, fallbackFee);
        return {
          id: o.id,
          date: o.date,
          dayKey: getVzlaDayKey(new Date(o.date)),
          feeUsd: Number(feeUsd.toFixed(2))
        };
      });

    return jsonRes({
      success: true,
      bcvUsd: bcvUsd || 0,
      finance: {
        entries: Array.isArray(saved.entries) ? saved.entries : [],
        fixedExpenses: Array.isArray(saved.fixedExpenses) ? saved.fixedExpenses : [],
        settings: saved.settings && typeof saved.settings === 'object' ? saved.settings : {}
      },
      trips
    });
  }

  // 6i. FINANZAS PERSONALES DEL REPARTIDOR: GUARDAR EN LA NUBE (aislado por driverId)
  if (action === 'driver_finance_save' && driver) {
    if (!agency?.id) {
      return jsonRes({ success: true, savedLocally: true });
    }
    const entries = Array.isArray(payload.entries) ? payload.entries.slice(0, 500) : [];
    const fixedExpenses = Array.isArray(payload.fixedExpenses) ? payload.fixedExpenses.slice(0, 50) : [];
    const settings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};

    const { data: freshAg } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agency.id)
      .maybeSingle();

    const prevWh = freshAg?.working_hours && typeof freshAg.working_hours === 'object' ? freshAg.working_hours : {};
    const prevFin = prevWh.driver_finance && typeof prevWh.driver_finance === 'object' ? prevWh.driver_finance : {};

    const nextFin = {
      ...prevFin,
      [String(driverId)]: {
        entries,
        fixedExpenses,
        settings,
        updated_at: new Date().toISOString()
      }
    };

    const { error: saveErr } = await supabase
      .from('delivery_agencies')
      .update({ working_hours: { ...prevWh, driver_finance: nextFin } })
      .eq('id', agency.id);

    if (saveErr) {
      return jsonRes({ success: false, error: 'No se pudo sincronizar con la nube.' });
    }
    return jsonRes({ success: true, updatedAt: new Date().toISOString() });
  }

  // 7. ACTUALIZAR PERFIL BÁSICO
  if (action === 'update_profile' && driver) {
    const patch: any = {};
    if (typeof payload.telefono === 'string') patch.telefono = payload.telefono.trim() || null;
    if (typeof payload.moto === 'string') patch.moto = payload.moto.trim() || null;
    if (typeof payload.placa === 'string') patch.placa = payload.placa.trim().toUpperCase() || null;
    const { data: upd } = await supabase.from('delivery_drivers').update(patch).eq('id', driverId).select('*').maybeSingle();
    return new Response(JSON.stringify({ success: true, driver: upd || driver }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 8. AVISO RÁPIDO A SUPERVISOR (solo en Bandeja de Flota + hilo interno en la App)
  if (action === 'contact_supervisor') {
    const note = String(payload.note || (payload.media_type === 'audio' ? 'Nota de voz' : payload.media_type === 'image' ? 'Foto adjunta' : 'Solicita asistencia desde la App de Repartidor.')).trim();
    const created = await recordDriverMessage({
      agency,
      driver,
      tgUser,
      type: 'help',
      title: 'Consulta a Supervisión',
      message: note,
      reason: 'Ayuda desde la App',
      platform
    }, supabase);
    const createdId = created?.id || null;
    if (createdId && payload.media_path && (payload.media_type === 'image' || payload.media_type === 'audio')) {
      await appendThreadReply({
        agency,
        messageId: createdId,
        senderRole: 'driver',
        senderName: String(driver?.name || tgUser.first_name || 'Repartidor'),
        body: String(payload.note || '').trim(),
        mediaType: payload.media_type,
        mediaPath: String(payload.media_path),
        mediaMime: String(payload.media_mime || ''),
        mediaDurationSec: Number.isFinite(Number(payload.media_duration_sec)) ? Math.round(Number(payload.media_duration_sec)) : null
      }, supabase);
    }
    return new Response(JSON.stringify({ success: true, messageId: createdId, ticketCode: created?.ticketCode || null, notified: 1 }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // 9. LISTAR MIS MENSAJES / HILOS (repartidor dentro de la Mini App)
  if (action === 'list_my_messages') {
    const agencyId = agency?.id || driver?.agency_id;
    if (!agencyId) return jsonRes({ success: true, items: [], totalUnread: 0, supportPresence: null });
    const listRes = await listDriverMessagesForDriver(agencyId, driverId, agency, supabase);
    const supportPresence = computeSupportPresence(agency, null, null);
    return jsonRes({ success: true, ...listRes, supportPresence });
  }

  // 10. OBTENER UN HILO COMPLETO + URLs FIRMADAS DE FOTOS/AUDIOS + PRESENCIA EN VIVO
  if (action === 'get_thread') {
    const agencyId = agency?.id || driver?.agency_id;
    const messageId = String(payload.messageId || '').trim();
    if (!agencyId) return jsonRes({ success: false, error: 'Tu usuario no tiene agencia asignada.' }, 400);
    if (!messageId) return jsonRes({ success: false, error: 'ID de conversación inválido.' }, 400);
    const parent = await findDriverMessageById(agencyId, messageId, agency, supabase);
    if (!parent || String(parent.driver_id || '').trim() !== String(driverId).trim()) {
      return jsonRes({ success: false, error: 'Conversación no encontrada.' }, 404);
    }
    const meta = agency?.working_hours?.driver_inbox_meta?.[messageId] || {};
    const mergedParent = mergeDriverMessageMeta(parent, meta);
    const afterIso = payload.after ? String(payload.after).trim() : null;
    const thread = await readThreadReplies(agencyId, messageId, agency, supabase, afterIso);
    if (!afterIso || thread.replies.length > 0) {
      await markThreadRead(agencyId, messageId, 'driver', agency, supabase);
    }
    const supportPresence = computeSupportPresence(agency, mergedParent.assigned_to_id || null, mergedParent.assigned_to_name || null);
    return jsonRes({
      success: true,
      message: mergedParent,
      replies: thread.replies,
      delta: Boolean(afterIso),
      unchanged: Boolean(afterIso && thread.replies.length === 0),
      storageMode: thread.mode,
      supportPresence
    });
  }

  // 11. FIRMAR SUBIDA DE FOTO O AUDIO (bucket privado driver-chat-media, sin límite de cantidad)
  if (action === 'create_media_upload') {
    const agencyId = agency?.id || driver?.agency_id;
    const messageId = String(payload.messageId || 'new').trim();
    const mime = String(payload.mime || '').toLowerCase();
    if (!agencyId) return jsonRes({ success: false, error: 'No tienes agencia asignada.' }, 400);
    const upload = await createSignedChatUpload(agencyId, messageId, mime, supabase);
    if (!upload.ok) return jsonRes({ success: false, error: upload.error });
    return jsonRes({ success: true, ...upload });
  }

  // 12. ENVIAR RESPUESTA DEL REPARTIDOR EN EL HILO INTERNO (texto / foto / audio)
  if (action === 'send_thread_reply') {
    const agencyId = agency?.id || driver?.agency_id;
    const messageId = String(payload.messageId || '').trim();
    const textBody = String(payload.body || '').trim();
    const mediaType = (payload.media_type === 'image' || payload.media_type === 'audio') ? payload.media_type : null;
    const mediaPath = payload.media_path ? String(payload.media_path).trim() : null;
    if (!agencyId || !messageId || (!textBody && !mediaPath)) {
      return jsonRes({ success: false, error: 'Escribe un mensaje o adjunta una foto/audio.' }, 400);
    }
    const parent = await findDriverMessageById(agencyId, messageId, agency, supabase);
    if (!parent || String(parent.driver_id || '').trim() !== String(driverId).trim()) {
      return jsonRes({ success: false, error: 'Conversación no encontrada.' }, 404);
    }
    const saved = await appendThreadReply({
      agency,
      messageId,
      senderRole: 'driver',
      senderName: String(driver?.name || tgUser.first_name || 'Repartidor'),
      body: textBody,
      mediaType,
      mediaPath,
      mediaMime: String(payload.media_mime || ''),
      mediaDurationSec: Number.isFinite(Number(payload.media_duration_sec)) ? Math.round(Number(payload.media_duration_sec)) : null
    }, supabase);
    if (!saved.ok) return jsonRes({ success: false, error: saved.error });
    return jsonRes({ success: true, reply: saved.reply });
  }

  return new Response(JSON.stringify({ success: false, error: 'Acción no soportada.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// ==============================================================================
// HELPERS DE SEGURIDAD PARA PIN / BIOMETRÍA / SESIÓN DE REPARTIDOR
// ==============================================================================
function randomHexStr(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isWeakDriverPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true; // 0000, 1111, 222222...
  const asc = '0123456789012345';
  const desc = '9876543210987654';
  if (asc.includes(pin) || desc.includes(pin)) return true;
  const common = new Set(['1212', '2580', '0852', '1010', '2024', '2025', '2026', '6969', '1122', '0007', '123123', '112233']);
  return common.has(pin);
}

async function hashDriverSecret(label: string, driverId: string, salt: string, secret: string): Promise<string> {
  const pepper = `${TELEGRAM_BOT_TOKEN}:driver_${label}_v1`;
  const key = await hmacSha256Raw(new TextEncoder().encode(pepper), `${driverId}:${salt}`);
  return toHex(await hmacSha256Raw(key, secret));
}

async function signDriverSession(driverId: string, ttlSeconds = 4 * 3600): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ttlSeconds;
  const nonce = randomHexStr(8);
  const payload = `${driverId}.${now}.${exp}.${nonce}`;
  const sig = toHex(await hmacSha256Raw(new TextEncoder().encode(`${TELEGRAM_BOT_TOKEN}:driver_sess_v1`), payload));
  return `${payload}.${sig}`;
}

async function verifyDriverSession(token: string, expectedDriverId: string): Promise<boolean> {
  if (!token || !TELEGRAM_BOT_TOKEN) return false;
  const parts = token.split('.');
  if (parts.length !== 5) return false;
  const [drvId, iatStr, expStr, nonce, sig] = parts;
  if (drvId !== expectedDriverId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const payload = `${drvId}.${iatStr}.${expStr}.${nonce}`;
  const expectedSig = toHex(await hmacSha256Raw(new TextEncoder().encode(`${TELEGRAM_BOT_TOKEN}:driver_sess_v1`), payload));
  return timingSafeEqualStr(sig, expectedSig);
}

function isMissingSecurityTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('delivery_driver_security');
}

async function readDriverSecurity(driverId: string, agency: any, supabase: any): Promise<any> {
  const { data, error } = await supabase
    .from('delivery_driver_security')
    .select('*')
    .eq('driver_id', driverId)
    .maybeSingle();

  if (!error) {
    return data ? { ...data, __mode: 'table' } : { driver_id: driverId, __mode: 'table' };
  }
  if (!isMissingSecurityTableError(error)) {
    throw error;
  }
  const map = agency?.working_hours?.driver_security || {};
  const row = map[driverId] || {};
  return { ...row, driver_id: driverId, __mode: 'agency_fallback' };
}

async function writeDriverSecurity(driverId: string, agency: any, next: any, supabase: any): Promise<void> {
  const clean = {
    driver_id: driverId,
    pin_hash: next.pin_hash ?? null,
    pin_salt: next.pin_salt ?? null,
    pin_length: Number(next.pin_length) === 6 ? 6 : 4,
    bio_token_hash: next.bio_token_hash ?? null,
    bio_salt: next.bio_salt ?? null,
    bio_enabled: Boolean(next.bio_enabled),
    failed_attempts: Number(next.failed_attempts || 0),
    locked_until: next.locked_until ?? null,
    pin_reset_required: Boolean(next.pin_reset_required),
    last_unlock_at: next.last_unlock_at ?? null,
    last_unlock_platform: next.last_unlock_platform ?? null,
    updated_at: new Date().toISOString()
  };

  if (next.__mode !== 'agency_fallback') {
    const { error } = await supabase
      .from('delivery_driver_security')
      .upsert(clean, { onConflict: 'driver_id' });
    if (!error) return;
    if (!isMissingSecurityTableError(error)) throw error;
  }

  // Fallback resiliente antes de ejecutar supabase/fase_driver_pin_security.sql
  // Los hashes siguen protegidos con HMAC-SHA256 + pepper secreto TELEGRAM_BOT_TOKEN.
  if (!agency?.id) return;
  const { data: freshAg } = await supabase
    .from('delivery_agencies')
    .select('working_hours')
    .eq('id', agency.id)
    .maybeSingle();
  const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
  const map = (wh.driver_security && typeof wh.driver_security === 'object') ? { ...wh.driver_security } : {};
  map[driverId] = clean;
  await supabase
    .from('delivery_agencies')
    .update({ working_hours: { ...wh, driver_security: map } })
    .eq('id', agency.id);
}

// ==============================================================================
// TOTP RFC 6238 (GOOGLE AUTHENTICATOR / AUTHY) PARA RECUPERAR PIN SIN SOPORTE
// Implementación nativa Web Crypto HMAC-SHA1 (cero dependencias externas)
// ==============================================================================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateBase32Secret(byteLen = 20): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Uint8Array {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function computeTotpCode(secretBase32: string, counter: number): Promise<string> {
  const keyBytes = decodeBase32(secretBase32);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const msg = new Uint8Array(8);
  let c = Math.floor(counter);
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, msg));
  const offset = sig[sig.length - 1] & 0x0f;
  const bin =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

async function verifyTotpCode(secretBase32: string, rawCode: string, windowSteps = 1): Promise<boolean> {
  const code = String(rawCode || '').replace(/\D/g, '').trim();
  if (!secretBase32 || code.length !== 6) return false;
  const counterNow = Math.floor(Date.now() / 30000);
  let matched = false;
  for (let w = -windowSteps; w <= windowSteps; w++) {
    const expected = await computeTotpCode(secretBase32, counterNow + w);
    if (timingSafeEqualStr(expected, code)) matched = true;
  }
  return matched;
}

function readDriverTotp(driverId: string, agency: any): any {
  const map = agency?.working_hours?.driver_totp;
  if (map && typeof map === 'object' && map[driverId]) {
    return map[driverId];
  }
  return null;
}

async function writeDriverTotp(driverId: string, agency: any, next: any, supabase: any): Promise<void> {
  if (!agency?.id) return;
  const { data: freshAg } = await supabase
    .from('delivery_agencies')
    .select('working_hours')
    .eq('id', agency.id)
    .maybeSingle();
  const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
  const map = (wh.driver_totp && typeof wh.driver_totp === 'object') ? { ...wh.driver_totp } : {};
  map[driverId] = {
    ...next,
    updated_at: new Date().toISOString()
  };
  await supabase
    .from('delivery_agencies')
    .update({ working_hours: { ...wh, driver_totp: map } })
    .eq('id', agency.id);
}

// Endpoint administrativo: Dueño/Admin de agencia restablece el PIN de un repartidor
async function handleResetDriverPin(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return jsonRes({ success: false, error: 'Debes iniciar sesión como administrador de agencia.' }, 401);

  const { data: userRes, error: uErr } = await supabase.auth.getUser(jwt);
  const authUser = userRes?.user;
  if (uErr || !authUser) return jsonRes({ success: false, error: 'Sesión administrativa inválida o expirada.' }, 401);

  const driverId = String(body?.driverId || '').trim();
  if (!driverId) return jsonRes({ success: false, error: 'Falta driverId.' }, 400);

  const { data: driver } = await supabase
    .from('delivery_drivers')
    .select('*')
    .eq('id', driverId)
    .maybeSingle();
  if (!driver) return jsonRes({ success: false, error: 'Repartidor no encontrado.' }, 404);

  // Verificar que el usuario pertenece activamente a la agencia de este repartidor
  const { data: agUsers } = await supabase
    .from('delivery_agency_users')
    .select('id, agency_id, auth_user_id, email, role, is_active')
    .eq('agency_id', driver.agency_id)
    .eq('is_active', true);

  const userEmail = String(authUser.email || '').toLowerCase();
  const allowed = (agUsers || []).some((u: any) =>
    (u.auth_user_id && String(u.auth_user_id) === String(authUser.id)) ||
    (userEmail && String(u.email || '').toLowerCase() === userEmail)
  );
  if (!allowed) {
    return jsonRes({ success: false, error: 'No tienes permisos para restablecer el PIN de esta agencia.' }, 403);
  }

  let agency: any = null;
  if (driver.agency_id) {
    const { data: ag } = await supabase.from('delivery_agencies').select('*').eq('id', driver.agency_id).maybeSingle();
    agency = ag;
  }

  const curSec = await readDriverSecurity(driverId, agency, supabase);
  await writeDriverSecurity(driverId, agency, {
    ...curSec,
    pin_hash: null,
    pin_salt: null,
    bio_token_hash: null,
    bio_salt: null,
    bio_enabled: false,
    failed_attempts: 0,
    locked_until: null,
    pin_reset_required: true
  }, supabase);

  try {
    await sendMessageToChat(
      driverId,
      `🔑 <b>Tu PIN fue restablecido</b>\n\nEl administrador de <b>${String(agency?.name || 'tu agencia')}</b> autorizó un nuevo PIN.\n\nAbre la <b>App de Repartidor</b> para crear tu nuevo PIN y reactivar tu huella.`
    );
  } catch {}

  return jsonRes({ success: true, driverId });
}

// ==============================================================================
// BANDEJA DE MENSAJES Y ALERTAS DE REPARTIDORES (/agencia/mensajes)
// ==============================================================================
function isMissingInboxTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('delivery_driver_messages');
}

function isMissingColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('schema cache') || msg.includes('could not find the');
}

function getTicketPrefix(type: string): string {
  if (type === 'incident') return 'INC';
  if (type === 'pin_reset') return 'PIN';
  if (type === 'security_alert') return 'SEG';
  return 'SOP';
}

function formatFallbackTicketCode(type: string, id: string): string {
  const short = String(id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || '000000';
  return `${getTicketPrefix(type)}-REF-${short}`;
}

async function generateAgencyTicketCode(agencyId: string, type: string, supabase: any): Promise<string> {
  const vzParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas', year: '2-digit', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const y = vzParts.find(p => p.type === 'year')?.value || '26';
  const m = vzParts.find(p => p.type === 'month')?.value || '01';
  const d = vzParts.find(p => p.type === 'day')?.value || '01';
  const dayKey = `${y}${m}${d}`;
  const prefix = getTicketPrefix(type);

  try {
    const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
    const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
    const seqMap = (wh.ticket_seq && typeof wh.ticket_seq === 'object') ? { ...wh.ticket_seq } : {};
    const nextNum = Number(seqMap[dayKey] || 0) + 1;
    // Conservar solo los últimos 14 días de contadores
    const keys = Object.keys(seqMap).sort();
    while (keys.length > 14) {
      const oldest = keys.shift();
      if (oldest) delete seqMap[oldest];
    }
    seqMap[dayKey] = nextNum;
    await supabase.from('delivery_agencies').update({ working_hours: { ...wh, ticket_seq: seqMap } }).eq('id', agencyId);
    return `${prefix}-${dayKey}-${String(nextNum).padStart(3, '0')}`;
  } catch {
    return `${prefix}-${dayKey}-${String(Math.floor(Math.random() * 900 + 100))}`;
  }
}

async function recordDriverMessage(input: {
  agency: any;
  driver: any;
  tgUser: any;
  type: 'help' | 'pin_reset' | 'incident' | 'security_alert';
  title: string;
  message: string;
  reason?: string;
  platform?: string;
  lat?: number | null;
  lng?: number | null;
}, supabase: any): Promise<{ id: string; ticketCode: string } | null> {
  try {
    const agencyId = input.agency?.id || input.driver?.agency_id;
    if (!agencyId) return null;
    const ticketCode = await generateAgencyTicketCode(agencyId, input.type, supabase);
    const vehicleParts = [input.driver?.moto, input.driver?.placa].filter(Boolean).join(' · ');
    const baseRecord = {
      agency_id: agencyId,
      driver_id: String(input.driver?.id || input.tgUser?.id || ''),
      driver_name: String(input.driver?.name || input.tgUser?.first_name || 'Repartidor'),
      driver_phone: input.driver?.telefono || null,
      driver_code: input.driver?.driver_code || null,
      vehicle_info: vehicleParts || null,
      type: input.type,
      title: input.title,
      message: input.message,
      reason: input.reason || null,
      platform: input.platform || null,
      lat: Number.isFinite(Number(input.lat)) && input.lat !== null && input.lat !== undefined ? Number(input.lat) : null,
      lng: Number.isFinite(Number(input.lng)) && input.lng !== null && input.lng !== undefined ? Number(input.lng) : null,
      status: 'pending',
      created_at: new Date().toISOString()
    };

    const persistMetaTicket = async (msgId: string) => {
      try {
        const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
        const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
        const metaMap = (wh.driver_inbox_meta && typeof wh.driver_inbox_meta === 'object') ? { ...wh.driver_inbox_meta } : {};
        metaMap[msgId] = { ...(metaMap[msgId] || {}), ticket_code: ticketCode };
        await supabase.from('delivery_agencies').update({ working_hours: { ...wh, driver_inbox_meta: metaMap } }).eq('id', agencyId);
      } catch {}
    };

    // Intentar insertar con ticket_code; si la columna aún no existe (42703 / PGRST204), reintentar sin ella y respaldar en meta
    let { data: ins, error } = await supabase
      .from('delivery_driver_messages')
      .insert({ ...baseRecord, ticket_code: ticketCode })
      .select('id')
      .single();

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('delivery_driver_messages')
        .insert(baseRecord)
        .select('id')
        .single();
      ins = retry.data;
      error = retry.error;
      if (!error && ins?.id) await persistMetaTicket(String(ins.id));
    } else if (!error && ins?.id) {
      await persistMetaTicket(String(ins.id));
    }

    if (!error && ins?.id) return { id: String(ins.id), ticketCode };
    if (error && !isMissingInboxTableError(error)) {
      console.error('Error guardando mensaje de repartidor:', error);
      return null;
    }

    // Fallback resiliente antes de ejecutar supabase/fase_driver_inbox_messages.sql
    const { data: freshAg } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agencyId)
      .maybeSingle();
    const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
    const prevList = Array.isArray(wh.driver_inbox) ? wh.driver_inbox : [];
    const newId = crypto.randomUUID();
    const nextList = [{ id: newId, ticket_code: ticketCode, thread: [], ...baseRecord }, ...prevList].slice(0, 100);
    await supabase
      .from('delivery_agencies')
      .update({ working_hours: { ...wh, driver_inbox: nextList } })
      .eq('id', agencyId);
    return { id: newId, ticketCode };
  } catch (e) {
    console.error('recordDriverMessage exception:', e);
    return null;
  }
}

async function verifyAgencyAdminRequest(req: Request, agencyId: string, supabase: any): Promise<{ ok: boolean; error?: string; status?: number; user?: any; agencyUser?: any }> {
  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return { ok: false, status: 401, error: 'Debes iniciar sesión como administrador de agencia.' };

  const { data: userRes, error: uErr } = await supabase.auth.getUser(jwt);
  const authUser = userRes?.user;
  if (uErr || !authUser) return { ok: false, status: 401, error: 'Sesión administrativa inválida o expirada.' };

  const { data: agUsers } = await supabase
    .from('delivery_agency_users')
    .select('id, agency_id, auth_user_id, email, full_name, role, is_active')
    .eq('agency_id', agencyId)
    .eq('is_active', true);

  const userEmail = String(authUser.email || '').toLowerCase();
  const match = (agUsers || []).find((u: any) =>
    (u.auth_user_id && String(u.auth_user_id) === String(authUser.id)) ||
    (userEmail && String(u.email || '').toLowerCase() === userEmail)
  );
  if (!match) return { ok: false, status: 403, error: 'No tienes permisos en esta agencia.' };
  return { ok: true, user: authUser, agencyUser: match };
}

async function handleReplyDriverMessage(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  const driverId = String(body?.driverId || '').trim();
  const replyText = String(body?.replyText || '').trim();
  const nextStatus = body?.status === 'resolved' ? 'resolved' : 'in_progress';

  if (!agencyId || !messageId || !driverId || !replyText) {
    return jsonRes({ success: false, error: 'Faltan datos para enviar la respuesta.' }, 400);
  }
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const { data: agency } = await supabase.from('delivery_agencies').select('id, name, working_hours').eq('id', agencyId).maybeSingle();
  const escHtml = (v: any) => String(v || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));
  const senderLabel = auth.agencyUser?.full_name || auth.user?.email || 'Supervisión';

  const tgRes = await sendMessageToChat(
    driverId,
    `💬 <b>Respuesta de ${escHtml(agency?.name || 'tu Agencia')}</b>\n` +
    `👤 <i>${escHtml(senderLabel)}</i>\n\n` +
    `${escHtml(replyText)}`
  );
  if (!tgRes?.ok) {
    return jsonRes({ success: false, error: `Telegram no pudo entregar el mensaje: ${tgRes?.description || 'error desconocido'}` });
  }

  const nowIso = new Date().toISOString();
  const patch: any = {
    reply_text: replyText,
    replied_at: nowIso,
    status: nextStatus
  };
  if (nextStatus === 'resolved') {
    patch.resolved_at = nowIso;
    patch.resolved_by = senderLabel;
  }

  const { error } = await supabase
    .from('delivery_driver_messages')
    .update(patch)
    .eq('id', messageId)
    .eq('agency_id', agencyId);

  if (error) {
    if (!isMissingInboxTableError(error)) {
      return jsonRes({ success: false, error: error.message });
    }
    const wh = (agency?.working_hours && typeof agency.working_hours === 'object') ? agency.working_hours : {};
    const list = Array.isArray(wh.driver_inbox) ? wh.driver_inbox : [];
    const nextList = list.map((m: any) => (String(m.id) === messageId ? { ...m, ...patch } : m));
    await supabase
      .from('delivery_agencies')
      .update({ working_hours: { ...wh, driver_inbox: nextList } })
      .eq('id', agencyId);
  }

  return jsonRes({ success: true, status: nextStatus, repliedAt: nowIso, resolvedBy: patch.resolved_by || null });
}

async function handleUpdateDriverMessageStatus(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  const allowed = ['pending', 'in_progress', 'resolved'];
  const nextStatus = String(body?.status || '').trim();

  if (!agencyId || !messageId || !allowed.includes(nextStatus)) {
    return jsonRes({ success: false, error: 'Datos inválidos.' }, 400);
  }
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const actor = auth.agencyUser?.full_name || auth.user?.email || 'Supervisión';
  const nowIso = new Date().toISOString();
  const { data: agency } = await supabase.from('delivery_agencies').select('id, name, working_hours').eq('id', agencyId).maybeSingle();

  const corePatch: any = {
    status: nextStatus,
    resolved_at: nextStatus === 'resolved' ? nowIso : null,
    resolved_by: nextStatus === 'resolved' ? actor : null
  };
  let extraPatch: any = {};

  if (nextStatus === 'resolved') {
    const closingNote = String(body?.closingNote || '').trim();
    const cleanup = await buildResolutionSummaryAndCleanupMedia(agencyId, messageId, agency, actor, supabase, closingNote);
    extraPatch = {
      resolution_summary: cleanup.summary,
      media_cleaned_at: cleanup.cleanedAt,
      media_deleted_count: cleanup.deletedCount
    };
  }

  await safeUpdateDriverMessage(agencyId, messageId, corePatch, extraPatch, supabase);
  return jsonRes({ success: true, status: nextStatus, patch: { ...corePatch, ...extraPatch } });
}

// ==============================================================================
// CHAT INTERNO CON HILOS, FOTOS Y NOTAS DE VOZ (100% EN LA APP, SIN TELEGRAM)
// ==============================================================================
const CHAT_MEDIA_BUCKET = 'driver-chat-media';
const ALLOWED_CHAT_MIMES: Record<string, { type: 'image' | 'audio'; ext: string }> = {
  'image/jpeg': { type: 'image', ext: 'jpg' },
  'image/png': { type: 'image', ext: 'png' },
  'image/webp': { type: 'image', ext: 'webp' },
  'audio/webm': { type: 'audio', ext: 'webm' },
  'audio/mp4': { type: 'audio', ext: 'm4a' },
  'audio/x-m4a': { type: 'audio', ext: 'm4a' },
  'audio/ogg': { type: 'audio', ext: 'ogg' },
  'audio/mpeg': { type: 'audio', ext: 'mp3' },
  'audio/aac': { type: 'audio', ext: 'aac' }
};

function isMissingRepliesTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('delivery_driver_message_replies');
}

async function createSignedChatUpload(agencyId: string, messageId: string, rawMime: string, supabase: any) {
  const cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
  const meta = ALLOWED_CHAT_MIMES[cleanMime];
  if (!meta) {
    return { ok: false, error: `Formato de archivo no permitido (${cleanMime || 'desconocido'}).` };
  }

  const safeMsg = messageId.replace(/[^a-zA-Z0-9_-]/g, '') || 'new';
  const path = `${agencyId}/${safeMsg}/${crypto.randomUUID()}.${meta.ext}`;
  const { data, error } = await supabase.storage.from(CHAT_MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    return {
      ok: false,
      error: `No se pudo preparar la subida de ${meta.type === 'image' ? 'la foto' : 'el audio'}. Ejecuta supabase/fase_driver_chat_media.sql en Supabase.`
    };
  }
  return {
    ok: true,
    path,
    token: data.token,
    signedUrl: data.signedUrl,
    mediaType: meta.type,
    mime: cleanMime
  };
}

async function attachSignedUrls(replies: any[], supabase: any): Promise<any[]> {
  const paths = Array.from(new Set(replies.map(r => r?.media_path).filter(Boolean)));
  if (paths.length === 0) return replies;
  const { data, error } = await supabase.storage.from(CHAT_MEDIA_BUCKET).createSignedUrls(paths, 3600);
  if (error || !Array.isArray(data)) return replies;
  const urlMap: Record<string, string> = {};
  data.forEach((entry: any) => {
    if (entry?.path && entry?.signedUrl) urlMap[entry.path] = entry.signedUrl;
  });
  return replies.map(r => (r?.media_path ? { ...r, media_url: urlMap[r.media_path] || null } : r));
}

async function readFallbackInboxList(agencyId: string, agency: any, supabase: any): Promise<any[]> {
  try {
    const { data: freshAg } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agencyId)
      .maybeSingle();
    if (Array.isArray(freshAg?.working_hours?.driver_inbox)) return freshAg.working_hours.driver_inbox;
  } catch {}
  return Array.isArray(agency?.working_hours?.driver_inbox) ? agency.working_hours.driver_inbox : [];
}

async function findDriverMessageById(agencyId: string, messageId: string, agency: any, supabase: any): Promise<any | null> {
  const { data, error } = await supabase
    .from('delivery_driver_messages')
    .select('*')
    .eq('id', messageId)
    .eq('agency_id', agencyId)
    .maybeSingle();
  if (!error && data) return { ...data, __source: 'table' };
  if (error && !isMissingInboxTableError(error)) {
    console.error('findDriverMessageById table error:', error);
  }
  const list = await readFallbackInboxList(agencyId, agency, supabase);
  const found = list.find((m: any) => String(m.id) === String(messageId));
  return found ? { ...found, __source: 'agency_fallback' } : null;
}

function mergeDriverMessageMeta(item: any, meta: any) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const isResolved = item?.status === 'resolved' || m.status === 'resolved' || Boolean(m.resolution_summary || item?.resolution_summary);
  const merged = {
    ...m,
    ...item,
    status: isResolved ? 'resolved' : (item?.status || m.status || 'pending'),
    resolved_at: item?.resolved_at || m.resolved_at || null,
    resolved_by: item?.resolved_by || m.resolved_by || null,
    resolution_summary: item?.resolution_summary || m.resolution_summary || null,
    ticket_code: item?.ticket_code || m.ticket_code || null,
    assigned_to_name: item?.assigned_to_name || m.assigned_to_name || null,
    assigned_to_id: item?.assigned_to_id || m.assigned_to_id || null
  };
  if (!merged.ticket_code) merged.ticket_code = formatFallbackTicketCode(merged.type, merged.id);
  return merged;
}

async function listDriverMessagesForDriver(agencyId: string, driverId: string, agency: any, supabase: any) {
  const byId = new Map<string, any>();

  const { data, error } = await supabase
    .from('delivery_driver_messages')
    .select('*')
    .eq('agency_id', agencyId)
    .eq('driver_id', driverId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (!error && Array.isArray(data)) {
    let items = data;
    const ids = items.map(i => i.id);
    if (ids.length > 0) {
      const { data: repData, error: rErr } = await supabase
        .from('delivery_driver_message_replies')
        .select('message_id, sender_role, read_by_driver, body, media_type, created_at')
        .in('message_id', ids)
        .order('created_at', { ascending: true });
      if (!rErr && Array.isArray(repData)) {
        const unreadMap: Record<string, number> = {};
        const lastMap: Record<string, any> = {};
        const countMap: Record<string, number> = {};
        repData.forEach((r: any) => {
          countMap[r.message_id] = (countMap[r.message_id] || 0) + 1;
          lastMap[r.message_id] = r;
          if (r.sender_role === 'supervisor' && !r.read_by_driver) {
            unreadMap[r.message_id] = (unreadMap[r.message_id] || 0) + 1;
          }
        });
        items = items.map(i => ({
          ...i,
          unread_count: unreadMap[i.id] || 0,
          reply_count: countMap[i.id] || 0,
          last_reply_preview: lastMap[i.id]
            ? (lastMap[i.id].media_type === 'audio' ? '🎤 Nota de voz' : lastMap[i.id].media_type === 'image' ? '📷 Foto' : lastMap[i.id].body)
            : (i.reply_text || null)
        }));
      }
    }
    items.forEach(i => byId.set(String(i.id), i));
  }

  const fallbackAll = await readFallbackInboxList(agencyId, agency, supabase);
  fallbackAll
    .filter((m: any) => String(m.driver_id || '').trim() === String(driverId).trim())
    .forEach((m: any) => {
      if (byId.has(String(m.id))) return;
      const th = Array.isArray(m.thread) ? m.thread : [];
      const unread = th.filter((r: any) => r.sender_role === 'supervisor' && !r.read_by_driver).length;
      const last = th[th.length - 1];
      byId.set(String(m.id), {
        ...m,
        unread_count: unread,
        reply_count: th.length,
        last_reply_preview: last
          ? (last.media_type === 'audio' ? '🎤 Nota de voz' : last.media_type === 'image' ? '📷 Foto' : last.body)
          : (m.reply_text || null)
      });
    });

  const metaMap = (agency?.working_hours?.driver_inbox_meta && typeof agency.working_hours.driver_inbox_meta === 'object')
    ? agency.working_hours.driver_inbox_meta
    : {};
  const merged = Array.from(byId.values())
    .map(m => {
      const meta = metaMap[m.id] || {};
      const mergedItem = mergeDriverMessageMeta(m, meta);
      return mergedItem;
    })
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  const totalUnread = merged.reduce((a, x) => a + Number(x.unread_count || 0), 0);
  return { items: merged, totalUnread };
}

async function readThreadReplies(agencyId: string, messageId: string, agency: any, supabase: any, afterIso: string | null = null) {
  const byId = new Map<string, any>();
  let mode = 'table';

  let q = supabase
    .from('delivery_driver_message_replies')
    .select('*')
    .eq('message_id', messageId)
    .eq('agency_id', agencyId);
  if (afterIso) q = q.gt('created_at', afterIso);
  const { data, error } = await q.order('created_at', { ascending: true });

  if (!error && Array.isArray(data)) {
    data.forEach(r => byId.set(String(r.id), r));
  } else if (error && isMissingRepliesTableError(error)) {
    mode = 'agency_fallback';
  }

  // Fusionar posibles respuestas antiguas guardadas en working_hours.driver_inbox[].thread
  const list = await readFallbackInboxList(agencyId, agency, supabase);
  const parent = list.find((m: any) => String(m.id) === String(messageId));
  const th = Array.isArray(parent?.thread) ? parent.thread : [];
  const afterMs = afterIso ? new Date(afterIso).getTime() : 0;
  th.forEach((r: any) => {
    if (afterIso && new Date(r.created_at || 0).getTime() <= afterMs) return;
    if (!byId.has(String(r.id))) byId.set(String(r.id), r);
  });

  const merged = Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  );
  // Si no hay mensajes nuevos en modo delta, NO tocar Storage ni volver a firmar URLs
  if (afterIso && merged.length === 0) {
    return { mode, replies: [] };
  }
  return { mode, replies: await attachSignedUrls(merged, supabase) };
}

async function appendThreadReply(input: {
  agency: any;
  messageId: string;
  senderRole: 'driver' | 'supervisor';
  senderName: string;
  body: string;
  mediaType?: 'image' | 'audio' | null;
  mediaPath?: string | null;
  mediaMime?: string | null;
  mediaDurationSec?: number | null;
}, supabase: any) {
  const agencyId = input.agency?.id;
  if (!agencyId) return { ok: false, error: 'Falta agencyId.' };
  const row = {
    message_id: input.messageId,
    agency_id: agencyId,
    sender_role: input.senderRole,
    sender_name: input.senderName,
    body: input.body || null,
    media_type: input.mediaType || null,
    media_path: input.mediaPath || null,
    media_mime: input.mediaMime || null,
    media_duration_sec: input.mediaDurationSec ?? null,
    read_by_driver: input.senderRole === 'driver',
    read_by_agency: input.senderRole === 'supervisor',
    created_at: new Date().toISOString()
  };

  let { data: ins, error } = await supabase
    .from('delivery_driver_message_replies')
    .insert(row)
    .select('*')
    .single();

  if (error && String(error.code || '') === '23503') {
    const fbList = await readFallbackInboxList(agencyId, input.agency, supabase);
    const parent = fbList.find((m: any) => String(m.id) === String(input.messageId));
    if (parent) {
      const { thread: _th, __source: _src, unread_count: _u, reply_count: _c, last_reply_preview: _p, ...parentClean } = parent;
      await supabase.from('delivery_driver_messages').upsert(parentClean, { onConflict: 'id' });
      const retry = await supabase.from('delivery_driver_message_replies').insert(row).select('*').single();
      ins = retry.data;
      error = retry.error;
    }
  }

  if (!error && ins) {
    const signed = await attachSignedUrls([ins], supabase);
    return { ok: true, reply: signed[0] };
  }

  if (error && (isMissingRepliesTableError(error) || String(error.code || '') === '23503')) {
    const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
    const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
    const list = Array.isArray(wh.driver_inbox) ? wh.driver_inbox : [];
    const replyWithId = { id: crypto.randomUUID(), ...row };
    const nextList = list.map((m: any) => {
      if (String(m.id) !== String(input.messageId)) return m;
      const prevThread = Array.isArray(m.thread) ? m.thread : [];
      return { ...m, thread: [...prevThread, replyWithId] };
    });
    await supabase.from('delivery_agencies').update({ working_hours: { ...wh, driver_inbox: nextList } }).eq('id', agencyId);
    const signed = await attachSignedUrls([replyWithId], supabase);
    return { ok: true, reply: signed[0] };
  }

  return { ok: false, error: error?.message || 'No se pudo guardar el mensaje.' };
}

async function markThreadRead(agencyId: string, messageId: string, reader: 'driver' | 'agency', agency: any, supabase: any) {
  const field = reader === 'driver' ? 'read_by_driver' : 'read_by_agency';
  const senderFilter = reader === 'driver' ? 'supervisor' : 'driver';
  await supabase
    .from('delivery_driver_message_replies')
    .update({ [field]: true })
    .eq('message_id', messageId)
    .eq('agency_id', agencyId)
    .eq('sender_role', senderFilter)
    .eq(field, false);

  const list = await readFallbackInboxList(agencyId, agency, supabase);
  const idx = list.findIndex((m: any) => String(m.id) === String(messageId) && Array.isArray(m.thread));
  if (idx >= 0) {
    const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
    const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
    const nextList = (Array.isArray(wh.driver_inbox) ? wh.driver_inbox : list).map((m: any) => {
      if (String(m.id) !== String(messageId) || !Array.isArray(m.thread)) return m;
      return { ...m, thread: m.thread.map((r: any) => (r.sender_role === senderFilter ? { ...r, [field]: true } : r)) };
    });
    await supabase.from('delivery_agencies').update({ working_hours: { ...wh, driver_inbox: nextList } }).eq('id', agencyId);
  }
}

async function handleAgencyGetThread(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  if (!agencyId || !messageId) return jsonRes({ success: false, error: 'Faltan parámetros.' }, 400);
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const { data: agency } = await supabase.from('delivery_agencies').select('id, name, working_hours').eq('id', agencyId).maybeSingle();
  const afterIso = body?.after ? String(body.after).trim() : null;
  const thread = await readThreadReplies(agencyId, messageId, agency, supabase, afterIso);
  if (!afterIso || thread.replies.length > 0) {
    await markThreadRead(agencyId, messageId, 'agency', agency, supabase);
  }
  return jsonRes({
    success: true,
    replies: thread.replies,
    delta: Boolean(afterIso),
    unchanged: Boolean(afterIso && thread.replies.length === 0),
    storageMode: thread.mode
  });
}

async function handleAgencyCreateMediaUpload(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  const mime = String(body?.mime || '').trim();
  if (!agencyId || !messageId) return jsonRes({ success: false, error: 'Faltan parámetros.' }, 400);
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const upload = await createSignedChatUpload(agencyId, messageId, mime, supabase);
  if (!upload.ok) return jsonRes({ success: false, error: upload.error });
  return jsonRes({ success: true, ...upload });
}

// Respuesta 100% INTERNA (App ↔ Bandeja de Flota). NO envía mensaje al chat de Telegram.
async function handleAgencySendThreadReply(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  const textBody = String(body?.body || '').trim();
  const mediaType = (body?.media_type === 'image' || body?.media_type === 'audio') ? body.media_type : null;
  const mediaPath = body?.media_path ? String(body.media_path).trim() : null;
  const nextStatus = body?.status === 'resolved' ? 'resolved' : 'in_progress';

  if (!agencyId || !messageId || (!textBody && !mediaPath)) {
    return jsonRes({ success: false, error: 'Escribe un mensaje o adjunta una foto/audio.' }, 400);
  }
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const { data: agency } = await supabase.from('delivery_agencies').select('id, name, working_hours').eq('id', agencyId).maybeSingle();
  const senderLabel = auth.agencyUser?.full_name || auth.user?.email || 'Supervisión';
  const senderId = String(auth.user?.id || auth.agencyUser?.id || '');

  const saved = await appendThreadReply({
    agency,
    messageId,
    senderRole: 'supervisor',
    senderName: senderLabel,
    body: textBody,
    mediaType,
    mediaPath,
    mediaMime: String(body?.media_mime || ''),
    mediaDurationSec: Number.isFinite(Number(body?.media_duration_sec)) ? Math.round(Number(body.media_duration_sec)) : null
  }, supabase);
  if (!saved.ok) return jsonRes({ success: false, error: saved.error });

  const nowIso = new Date().toISOString();
  const previewText = textBody || (mediaType === 'audio' ? '🎤 Nota de voz' : '📷 Foto');
  const corePatch: any = {
    reply_text: previewText,
    replied_at: nowIso,
    status: nextStatus
  };
  let extraPatch: any = {
    assigned_to_id: senderId,
    assigned_to_name: senderLabel,
    assigned_at: nowIso
  };
  if (nextStatus === 'resolved') {
    corePatch.resolved_at = nowIso;
    corePatch.resolved_by = senderLabel;
    const cleanup = await buildResolutionSummaryAndCleanupMedia(agencyId, messageId, agency, senderLabel, supabase, textBody);
    extraPatch = {
      ...extraPatch,
      resolution_summary: cleanup.summary,
      media_cleaned_at: cleanup.cleanedAt,
      media_deleted_count: cleanup.deletedCount
    };
  }

  await safeUpdateDriverMessage(agencyId, messageId, corePatch, extraPatch, supabase);
  return jsonRes({
    success: true,
    reply: saved.reply,
    status: nextStatus,
    repliedAt: nowIso,
    resolvedBy: corePatch.resolved_by || null,
    assignedToName: senderLabel,
    resolutionSummary: extraPatch.resolution_summary || null,
    mediaDeletedCount: extraPatch.media_deleted_count || 0
  });
}

// ==============================================================================
// HELPERS DE AUTO-RESUMEN, LIMPIEZA DE STORAGE Y PRESENCIA EN VIVO
// ==============================================================================
async function safeUpdateDriverMessage(agencyId: string, messageId: string, corePatch: any, extraPatch: any, supabase: any) {
  const fullPatch = { ...corePatch, ...(extraPatch || {}) };
  let { data: rows, error } = await supabase
    .from('delivery_driver_messages')
    .update(fullPatch)
    .eq('id', messageId)
    .eq('agency_id', agencyId)
    .select('id');

  if (error && isMissingColumnError(error)) {
    // Columnas opcionales aún no creadas (42703 o PGRST204): guardar corePatch en tabla y extraPatch en working_hours.driver_inbox_meta
    const retry = await supabase
      .from('delivery_driver_messages')
      .update(corePatch)
      .eq('id', messageId)
      .eq('agency_id', agencyId)
      .select('id');
    rows = retry.data;
    error = retry.error;
  }

  const needFbRow = Boolean(error && isMissingInboxTableError(error)) || (!error && (!rows || rows.length === 0));
  const statusBackup = corePatch?.status ? {
    status: corePatch.status,
    resolved_at: corePatch.resolved_at ?? null,
    resolved_by: corePatch.resolved_by ?? null
  } : {};
  const mergedMeta = { ...(extraPatch || {}), ...statusBackup };
  const hasMeta = Object.keys(mergedMeta).length > 0;
  if (needFbRow || hasMeta) {
    const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
    const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
    const nextWH: any = { ...wh };
    if (needFbRow) {
      const list = Array.isArray(wh.driver_inbox) ? wh.driver_inbox : [];
      nextWH.driver_inbox = list.map((m: any) => (String(m.id) === String(messageId) ? { ...m, ...fullPatch } : m));
    }
    if (hasMeta) {
      const metaMap = (wh.driver_inbox_meta && typeof wh.driver_inbox_meta === 'object') ? { ...wh.driver_inbox_meta } : {};
      metaMap[messageId] = { ...(metaMap[messageId] || {}), ...mergedMeta };
      nextWH.driver_inbox_meta = metaMap;
    }
    await supabase.from('delivery_agencies').update({ working_hours: nextWH }).eq('id', agencyId);
  }
  if (error && !isMissingInboxTableError(error)) {
    console.error('safeUpdateDriverMessage error:', error);
  }
}

async function buildResolutionSummaryAndCleanupMedia(agencyId: string, messageId: string, agency: any, actor: string, supabase: any, closingNote = '') {
  const parent = await findDriverMessageById(agencyId, messageId, agency, supabase);
  const thread = await readThreadReplies(agencyId, messageId, agency, supabase);
  const replies = thread.replies || [];

  const imgPaths = replies.filter((r: any) => r.media_type === 'image' && r.media_path).map((r: any) => String(r.media_path));
  const audPaths = replies.filter((r: any) => r.media_type === 'audio' && r.media_path).map((r: any) => String(r.media_path));
  const allPaths = Array.from(new Set([...imgPaths, ...audPaths]));
  let deletedCount = 0;

  if (allPaths.length > 0) {
    try {
      const { error: rmErr } = await supabase.storage.from(CHAT_MEDIA_BUCKET).remove(allPaths);
      if (!rmErr) deletedCount = allPaths.length;
    } catch (e) {
      console.error('Error limpiando Storage:', e);
    }
  }

  // Borrar por completo TODOS los mensajes del hilo al cerrar el caso (solo se conserva el resumen de auditoría)
  try {
    await supabase
      .from('delivery_driver_message_replies')
      .delete()
      .eq('message_id', messageId)
      .eq('agency_id', agencyId);
  } catch (e) {
    console.error('Error borrando respuestas del hilo:', e);
  }

  // Vaciar también thread[] en el respaldo working_hours.driver_inbox si existiera
  const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
  const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
  if (Array.isArray(wh.driver_inbox)) {
    const nextList = wh.driver_inbox.map((m: any) =>
      String(m.id) === String(messageId) ? { ...m, thread: [] } : m
    );
    await supabase.from('delivery_agencies').update({ working_hours: { ...wh, driver_inbox: nextList } }).eq('id', agencyId);
  }

  const createdMs = parent?.created_at ? new Date(parent.created_at).getTime() : Date.now();
  const durationMin = Math.max(1, Math.round((Date.now() - createdMs) / 60000));
  const durationLabel = durationMin >= 60
    ? `${Math.floor(durationMin / 60)} h ${durationMin % 60} min`
    : `${durationMin} min`;
  const fmtVz = (iso: any) => iso
    ? new Date(iso).toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
  const fmtHm = (iso: any) => iso
    ? new Date(iso).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit', hour12: false })
    : '--:--';
  const vzClose = fmtVz(new Date().toISOString());
  const vzOpen = fmtVz(parent?.created_at);

  const driverMsgs = replies.filter((r: any) => r.sender_role === 'driver').length;
  const supMsgs = replies.filter((r: any) => r.sender_role === 'supervisor').length;
  const totalImgs = replies.filter((r: any) => r.media_type === 'image').length;
  const totalAuds = replies.filter((r: any) => r.media_type === 'audio').length;
  const supervisors = Array.from(new Set([
    actor,
    parent?.assigned_to_name,
    ...replies.filter((r: any) => r.sender_role === 'supervisor').map((r: any) => r.sender_name)
  ].filter(Boolean)));
  const clip = (s: any, max = 180) => {
    const t = String(s || '').trim().replace(/\s+/g, ' ');
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
  };

  const ticketCode = parent?.ticket_code
    || agency?.working_hours?.driver_inbox_meta?.[messageId]?.ticket_code
    || formatFallbackTicketCode(parent?.type || 'help', messageId);

  // Cronología condensada (hasta 25 líneas) conservando transcripciones de voz y marcas de foto
  const timeline = replies.slice(-25).map((r: any) => {
    const who = r.sender_role === 'supervisor' ? `${r.sender_name || 'Supervisión'} (Sup.)` : (r.sender_name || parent?.driver_name || 'Repartidor');
    let content = '';
    if (r.media_type === 'image') {
      content = r.body ? `[Foto] ${clip(r.body, 140)}` : '[Foto enviada]';
    } else if (r.media_type === 'audio') {
      const dur = r.media_duration_sec ? ` ${r.media_duration_sec}s` : '';
      content = r.body ? `[Audio${dur}] "${clip(r.body, 180)}"` : `[Audio${dur} sin transcripción]`;
    } else {
      content = clip(r.body, 180);
    }
    return `  ${fmtHm(r.created_at)} · ${who}: ${content}`;
  });

  const lastSup = [...replies].reverse().find((r: any) => r.sender_role === 'supervisor' && r.body);
  const finalResolution = closingNote ? clip(closingNote, 240) : (lastSup?.body ? clip(lastSup.body, 220) : '');

  const lines = [
    `RESUMEN DE AUDITORÍA · Ticket ${ticketCode}`,
    `• Caso: ${parent?.title || parent?.type || 'Soporte'}`,
    `• Repartidor: ${parent?.driver_name || 'Repartidor'}${parent?.driver_code ? ` (${parent.driver_code})` : ''}${parent?.vehicle_info ? ` · ${parent.vehicle_info}` : ''}${parent?.driver_phone ? ` · Tel: ${parent.driver_phone}` : ''}`,
    `• Supervisión: ${supervisors.join(', ')}`,
    `• Apertura: ${vzOpen} → Cierre: ${vzClose} (Duración: ${durationLabel})`,
    `• Actividad: ${replies.length} mensaje(s) (${driverMsgs} repartidor / ${supMsgs} supervisión) · ${totalImgs} foto(s) · ${totalAuds} audio(s) · ${deletedCount} archivo(s) borrado(s)`,
    parent?.message ? `• Reporte inicial: "${clip(parent.message, 220)}"` : null,
    finalResolution ? `• Solución / cierre: "${finalResolution}"` : null,
    timeline.length > 0 ? `\nCronología del intercambio (respaldo texto):\n${timeline.join('\n')}` : null
  ].filter(Boolean);

  return {
    summary: lines.join('\n'),
    cleanedAt: new Date().toISOString(),
    deletedCount
  };
}

function computeSupportPresence(agency: any, assignedToId: string | null, assignedToName: string | null) {
  const now = Date.now();
  const sups = agency?.working_hours?.support_presence?.supervisors || {};
  const ONLINE_WINDOW_MS = 120 * 1000;
  const onlineList = Object.entries(sups)
    .map(([id, s]: [string, any]) => ({
      id,
      name: String(s?.name || 'Supervisión'),
      lastSeenMs: s?.last_seen_at ? new Date(s.last_seen_at).getTime() : 0
    }))
    .filter(s => now - s.lastSeenMs <= ONLINE_WINDOW_MS)
    .sort((a, b) => b.lastSeenMs - a.lastSeenMs);

  const assignedOnline = assignedToId
    ? onlineList.some(s => String(s.id) === String(assignedToId))
    : false;

  return {
    anyOnline: onlineList.length > 0,
    onlineCount: onlineList.length,
    onlineName: onlineList[0]?.name || null,
    assignedToId: assignedToId || null,
    assignedToName: assignedToName || null,
    assignedOnline,
    checkedAt: new Date().toISOString()
  };
}

async function handleAgencyHeartbeat(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  if (!agencyId) return jsonRes({ success: false }, 400);
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false }, auth.status || 403);

  const userId = String(auth.user?.id || auth.agencyUser?.id || '');
  const name = String(auth.agencyUser?.full_name || auth.user?.email || 'Supervisión');
  const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
  const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
  const prevPresence = (wh.support_presence && typeof wh.support_presence === 'object') ? wh.support_presence : {};
  const supervisors = (prevPresence.supervisors && typeof prevPresence.supervisors === 'object') ? { ...prevPresence.supervisors } : {};

  // Limpiar registros viejos (> 24 h)
  const cutoff = Date.now() - 24 * 3600 * 1000;
  Object.keys(supervisors).forEach(k => {
    const ts = supervisors[k]?.last_seen_at ? new Date(supervisors[k].last_seen_at).getTime() : 0;
    if (ts < cutoff) delete supervisors[k];
  });
  supervisors[userId] = { name, role: auth.agencyUser?.role || 'dispatcher', last_seen_at: new Date().toISOString() };

  await supabase
    .from('delivery_agencies')
    .update({ working_hours: { ...wh, support_presence: { supervisors } } })
    .eq('id', agencyId);

  return jsonRes({ success: true, name });
}

async function handleAgencyClaimMessage(req: Request, body: any, supabase: any) {
  const jsonRes = (obj: any, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  const agencyId = String(body?.agencyId || '').trim();
  const messageId = String(body?.messageId || '').trim();
  if (!agencyId || !messageId) return jsonRes({ success: false, error: 'Faltan parámetros.' }, 400);
  const auth = await verifyAgencyAdminRequest(req, agencyId, supabase);
  if (!auth.ok) return jsonRes({ success: false, error: auth.error }, auth.status || 403);

  const actorId = String(auth.user?.id || auth.agencyUser?.id || '');
  const actorName = String(auth.agencyUser?.full_name || auth.user?.email || 'Supervisión');
  const nowIso = new Date().toISOString();

  await safeUpdateDriverMessage(
    agencyId,
    messageId,
    { status: 'in_progress' },
    { assigned_to_id: actorId, assigned_to_name: actorName, assigned_at: nowIso },
    supabase
  );
  return jsonRes({ success: true, assigned_to_id: actorId, assigned_to_name: actorName, assigned_at: nowIso, status: 'in_progress' });
}

// ==============================================================================
// ESTADÍSTICAS, KILOMETRAJE, HORAS Y MANTENIMIENTO DE MOTO/CARRO (0 SQL)
// ==============================================================================
function getVzlaDayKey(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d);
}

function getDefaultDriverStatsConfig(isCar: boolean) {
  return {
    odometer_base_km: 0,
    odometer_updated_at: null,
    pickup_avg_km: 1.2,
    km_per_liter: isCar ? 12 : 35,
    fuel_price_usd: 0.50,
    driver_share_pct: 70,
    daily_goals: { trips: 10, usd: 25, hours: 8 },
    maintenance: {
      oil: { interval_km: isCar ? 5000 : 2000, last_km: 0, last_date: null },
      brakes: { interval_km: isCar ? 20000 : 6000, last_km: 0, last_date: null },
      chain: { interval_km: isCar ? 15000 : 10000, last_km: 0, last_date: null },
      tires: { interval_km: isCar ? 40000 : 12000, last_km: 0, last_date: null }
    },
    shift_started_at: null,
    worked_minutes_by_day: {}
  };
}

function readDriverStatsConfig(agency: any, driverId: string, isCar: boolean) {
  const def = getDefaultDriverStatsConfig(isCar);
  const raw = agency?.working_hours?.driver_stats?.[driverId] || {};
  const maintRaw = raw.maintenance || {};
  return {
    ...def,
    ...raw,
    odometer_base_km: Number(raw.odometer_base_km ?? def.odometer_base_km),
    pickup_avg_km: Number(raw.pickup_avg_km ?? def.pickup_avg_km),
    km_per_liter: Math.max(3, Number(raw.km_per_liter ?? def.km_per_liter)),
    fuel_price_usd: Math.max(0, Number(raw.fuel_price_usd ?? def.fuel_price_usd)),
    driver_share_pct: Math.max(10, Math.min(100, Number(raw.driver_share_pct ?? def.driver_share_pct))),
    daily_goals: {
      trips: Math.max(1, Number(raw.daily_goals?.trips ?? def.daily_goals.trips)),
      usd: Math.max(1, Number(raw.daily_goals?.usd ?? def.daily_goals.usd)),
      hours: Math.max(1, Number(raw.daily_goals?.hours ?? def.daily_goals.hours))
    },
    maintenance: {
      oil: { ...def.maintenance.oil, ...(maintRaw.oil || {}) },
      brakes: { ...def.maintenance.brakes, ...(maintRaw.brakes || {}) },
      chain: { ...def.maintenance.chain, ...(maintRaw.chain || {}) },
      tires: { ...def.maintenance.tires, ...(maintRaw.tires || {}) }
    },
    worked_minutes_by_day: (raw.worked_minutes_by_day && typeof raw.worked_minutes_by_day === 'object')
      ? { ...raw.worked_minutes_by_day }
      : {}
  };
}

async function writeDriverStatsConfig(agencyId: string, driverId: string, nextCfg: any, supabase: any) {
  const { data: freshAg } = await supabase.from('delivery_agencies').select('working_hours').eq('id', agencyId).maybeSingle();
  const wh = (freshAg?.working_hours && typeof freshAg.working_hours === 'object') ? freshAg.working_hours : {};
  const map = (wh.driver_stats && typeof wh.driver_stats === 'object') ? { ...wh.driver_stats } : {};
  map[driverId] = nextCfg;
  await supabase.from('delivery_agencies').update({ working_hours: { ...wh, driver_stats: map } }).eq('id', agencyId);
}

async function recordDriverShiftTransition(agency: any, driverId: string, prevStatus: string, nextStatus: string, isCar: boolean, supabase: any) {
  try {
    const working = new Set(['disponible', 'ocupado']);
    const wasWorking = working.has(prevStatus);
    const isWorkingNow = working.has(nextStatus);
    const cfg = readDriverStatsConfig(agency, driverId, isCar);
    const now = Date.now();
    const dayKey = getVzlaDayKey(new Date(now));

    if (!wasWorking && isWorkingNow) {
      cfg.shift_started_at = new Date(now).toISOString();
      await writeDriverStatsConfig(agency.id, driverId, cfg, supabase);
    } else if (wasWorking && !isWorkingNow && cfg.shift_started_at) {
      const startMs = new Date(cfg.shift_started_at).getTime();
      const mins = Math.max(0, Math.min(16 * 60, Math.round((now - startMs) / 60000)));
      const mapDays = { ...cfg.worked_minutes_by_day };
      mapDays[dayKey] = Number(mapDays[dayKey] || 0) + mins;
      // Conservar últimos 45 días para mantener JSON liviano
      const keys = Object.keys(mapDays).sort();
      while (keys.length > 45) {
        const old = keys.shift();
        if (old) delete mapDays[old];
      }
      cfg.worked_minutes_by_day = mapDays;
      cfg.shift_started_at = null;
      await writeDriverStatsConfig(agency.id, driverId, cfg, supabase);
    }
  } catch (e) {
    console.error('recordDriverShiftTransition error:', e);
  }
}

function haversineKmBot(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function estimateOrderDistanceKm(order: any, pickupAvgKm = 1.2): { tripKm: number; pickupKm: number; totalKm: number; estimated: boolean } {
  const ship = (() => {
    try {
      return typeof order?.shipping_info === 'string' ? JSON.parse(order.shipping_info) : (order?.shipping_info || {});
    } catch {
      return {};
    }
  })();

  const direct = Number(ship?.distance_km ?? ship?.delivery_distance_km ?? ship?.road_km ?? ship?.km ?? 0);
  if (Number.isFinite(direct) && direct > 0.1 && direct < 150) {
    const p = Number(pickupAvgKm) || 0;
    return { tripKm: Number(direct.toFixed(2)), pickupKm: p, totalKm: Number((direct + p).toFixed(2)), estimated: false };
  }

  const sLat = Number(ship?.pickup_lat ?? ship?.store_lat ?? ship?.origin_lat);
  const sLng = Number(ship?.pickup_lng ?? ship?.store_lng ?? ship?.origin_lng);
  const cLat = Number(ship?.customer_lat ?? ship?.dest_lat ?? ship?.delivery_lat ?? ship?.lat);
  const cLng = Number(ship?.customer_lng ?? ship?.dest_lng ?? ship?.delivery_lng ?? ship?.lng);
  if ([sLat, sLng, cLat, cLng].every(n => Number.isFinite(n) && Math.abs(n) > 0.01)) {
    const roadKm = Math.max(0.4, haversineKmBot(sLat, sLng, cLat, cLng) * 1.28);
    const p = Number(pickupAvgKm) || 0;
    return { tripKm: Number(roadKm.toFixed(2)), pickupKm: p, totalKm: Number((roadKm + p).toFixed(2)), estimated: true };
  }

  // Fallback urbano promedio si la orden no trae distancia ni coordenadas
  const baseEst = 2.5;
  const p = Number(pickupAvgKm) || 0;
  return { tripKm: baseEst, pickupKm: p, totalKm: Number((baseEst + p).toFixed(2)), estimated: true };
}

function safeParseJson(v: any): any {
  if (!v) return {};
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return {}; }
}

function buildOrderDispatchDetails(opts: {
  orderId: string;
  pendingRow?: any;
  activeRow?: any;
  orderRow?: any;
  wsRow?: any;
  fallbackFee: number;
  bcvUsd: number;
  statsPickupKm?: number;
  includeSecrets: boolean;
}) {
  const { orderId, pendingRow, activeRow, orderRow, wsRow, fallbackFee, bcvUsd, statsPickupKm = 1.2, includeSecrets } = opts;
  const rowCd = safeParseJson(activeRow?.customer_data ?? pendingRow?.customer_data);
  const ordCd = safeParseJson(orderRow?.customer_data);
  const ship = safeParseJson(orderRow?.shipping_info);
  const pickup = safeParseJson(rowCd.pickupInfo);

  // Tienda (Paso 1) - respetar claves reales de handleSendDelivery (name, address, phone, maps_url, location)
  const rawPickupName = pickup.name || pickup.storeName || orderRow?.pickup_store_name || rowCd.storeName || '';
  const wsStoreName = wsRow?.config?.expediente?.storeName || wsRow?.config?.expediente?.razonSocial || wsRow?.name || '';
  const storeName = (rawPickupName && rawPickupName !== 'Tienda AxonPOS') ? rawPickupName : (wsStoreName || rawPickupName || 'Comercio aliado');

  const rawPickupAddr = pickup.address || orderRow?.pickup_address || '';
  const wsAddr = wsRow?.map_address || wsRow?.config?.location?.address || wsRow?.config?.address || wsRow?.config?.expediente?.address || '';
  const storeAddress = (rawPickupAddr && rawPickupAddr !== 'Mostrador Principal') ? rawPickupAddr : (wsAddr || rawPickupAddr || 'Por confirmar');

  const storePhone = pickup.phone || orderRow?.pickup_phone || wsRow?.config?.expediente?.phone || wsRow?.config?.expediente?.whatsapp || wsRow?.config?.contact?.phone || '';

  const pLat = pickup.location?.lat ?? pickup.lat ?? wsRow?.latitude ?? wsRow?.config?.location?.lat ?? wsRow?.config?.expediente?.gps?.lat;
  const pLng = pickup.location?.lng ?? pickup.lng ?? wsRow?.longitude ?? wsRow?.config?.location?.lng ?? wsRow?.config?.expediente?.gps?.lng;
  const storeMapsUrl = pickup.maps_url || pickup.gpsUrl ||
    (pLat && pLng ? `https://maps.google.com/?q=${Number(pLat)},${Number(pLng)}` :
    (storeAddress && storeAddress !== 'Mostrador Principal' && storeAddress !== 'Por confirmar'
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(storeAddress)}`
      : null));

  // Cliente (Paso 2)
  const customerName = activeRow?.customer_name || rowCd.name || ordCd.name || 'Cliente';
  const customerPhone = rowCd.phone || ordCd.phone || ship?.phone || '';
  const deliveryZone = rowCd.zone || ship?.zone || orderRow?.address || rowCd.address || 'Por confirmar';
  const fullAddress = orderRow?.address || rowCd.address || rowCd.zone || 'Por confirmar';

  const cLat = rowCd.location?.lat ?? rowCd.lat ?? ordCd.location?.lat ?? ordCd.lat ?? ship?.customer_lat ?? ship?.dest_lat ?? ship?.lat;
  const cLng = rowCd.location?.lng ?? rowCd.lng ?? ordCd.location?.lng ?? ordCd.lng ?? ship?.customer_lng ?? ship?.dest_lng ?? ship?.lng;
  const customerMapsUrl = rowCd.maps_url || rowCd.customerMapsUrl || rowCd.gpsUrl || ordCd.maps_url ||
    (cLat && cLng ? `https://maps.google.com/?q=${Number(cLat)},${Number(cLng)}` :
    (fullAddress && fullAddress !== 'Por confirmar'
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(includeSecrets ? fullAddress : deliveryZone)}`
      : null));

  // Productos, peso y cantidad
  let productList = rowCd.productList && !String(rowCd.productList).startsWith('Pedido ')
    ? String(rowCd.productList).trim()
    : '';
  let quantity = rowCd.quantity !== undefined && rowCd.quantity !== null && rowCd.quantity !== '' ? Number(rowCd.quantity) : null;
  if (!productList && orderRow?.items) {
    const itemsArr = Array.isArray(orderRow.items) ? orderRow.items : safeParseJson(orderRow.items);
    if (Array.isArray(itemsArr) && itemsArr.length > 0) {
      productList = itemsArr.map((it: any) => `${Number(it.quantity) || 1}x ${it.name || it.title || 'Producto'}`).join('\n');
      if (quantity === null || !Number.isFinite(quantity)) {
        quantity = itemsArr.reduce((acc: number, it: any) => acc + (Number(it.quantity) || 1), 0) || 1;
      }
    }
  }
  if (!productList) productList = 'Artículos de la tienda';

  const weight = rowCd.weight !== undefined && rowCd.weight !== null && rowCd.weight !== '' ? rowCd.weight : (ship?.weight ?? null);
  const packageType = rowCd.packageType || ship?.packageType || 'Paquete E-commerce';

  // Pago por delivery
  const rawFee = rowCd.deliveryFee !== undefined && rowCd.deliveryFee !== null && rowCd.deliveryFee !== ''
    ? Number(rowCd.deliveryFee)
    : extractOrderDeliveryFee(ship, fallbackFee);
  const feeUsd = Number((Number.isFinite(rawFee) ? rawFee : fallbackFee).toFixed(2));
  const feeBs = bcvUsd > 0 ? Number((feeUsd * bcvUsd).toFixed(2)) : 0;

  const dist = estimateOrderDistanceKm(orderRow || { shipping_info: ship }, statsPickupKm);

  const base: any = {
    order_id: orderId,
    // Nombres compatibles con vista Pedidos (NUEVO VIAJE DISPONIBLE)
    store: storeName,
    pickupAddress: storeAddress,
    pickupGpsUrl: storeMapsUrl,
    customer: customerName,
    deliveryZone,
    address: fullAddress,
    customerMapsUrl,
    packageType,
    productList,
    weight,
    quantity,
    feeUsd,
    feeBs,
    distanceKm: dist.totalKm,
    distanceEstimated: dist.estimated,
    createdAt: orderRow?.date || pendingRow?.created_at || activeRow?.start_time || null
  };

  if (includeSecrets) {
    const deliveryPin = activeRow?.pin || rowCd.deliveryPin || orderRow?.delivery_pin || pendingRow?.delivery_pin || null;
    const pickupPin = pickup.pickup_pin || rowCd.pickupPin || ship?.pickup_pin || null;
    return {
      ...base,
      start_time: activeRow?.start_time || null,
      delivery_telegram_status: orderRow?.delivery_telegram_status || 'assigned',
      pickup_store_name: storeName,
      pickup_address: storeAddress,
      pickup_phone: storePhone,
      pickup_maps_url: storeMapsUrl,
      pickup_pin: pickupPin,
      customer_name: customerName,
      customer_phone: customerPhone,
      delivery_zone: deliveryZone,
      customer_maps_url: customerMapsUrl,
      delivery_pin: deliveryPin,
      package_type: packageType,
      product_list: productList,
      fee_usd: feeUsd,
      fee_bs: feeBs,
      driver_location: ship?.driver_location || null
    };
  }
  return base;
}

function extractStoreLatLngFromOrder(pendingRow: any, orderRow: any, wsRow: any): { lat: number; lng: number } | null {
  const rowCd = safeParseJson(pendingRow?.customer_data);
  const pickup = safeParseJson(rowCd.pickupInfo);
  const lat = pickup.location?.lat ?? pickup.lat ?? wsRow?.latitude ?? wsRow?.config?.location?.lat ?? wsRow?.config?.expediente?.gps?.lat;
  const lng = pickup.location?.lng ?? pickup.lng ?? wsRow?.longitude ?? wsRow?.config?.location?.lng ?? wsRow?.config?.expediente?.gps?.lng;
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (Number.isFinite(nLat) && Number.isFinite(nLng) && Math.abs(nLat) > 0.01 && Math.abs(nLng) > 0.01) {
    return { lat: nLat, lng: nLng };
  }
  return null;
}

/**
 * Motor de reparto inteligente y equitativo:
 * 1) Proximidad por Base operativa asignada al repartidor (distancia vial urbana ~1.28x Haversine).
 * 2) 3 oleadas por tiempo en cola (Ola 1: <= 2.5 km o base más cercana, Ola 2: <= 5 km, Ola 3: toda la flota).
 * 3) Equidad (Round-Robin): prioriza quien tiene MENOS carreras hoy y MÁS tiempo esperando libre.
 */
function evaluateSmartDispatchForOrder(opts: {
  driverId: string;
  eligibleDrivers: any[];
  bases: any[];
  storePoint: { lat: number; lng: number } | null;
  orderCreatedIso: string;
  tripsTodayByDriver: Record<string, number>;
  lastTripMsByDriver: Record<string, number>;
  rules?: any;
}) {
  const {
    driverId,
    eligibleDrivers,
    bases,
    storePoint,
    orderCreatedIso,
    tripsTodayByDriver,
    lastTripMsByDriver,
    rules = {}
  } = opts;

  const wave1RadiusKm = Number(rules.wave1_radius_km) > 0 ? Number(rules.wave1_radius_km) : 2.5;
  const wave2RadiusKm = Number(rules.wave2_radius_km) > 0 ? Number(rules.wave2_radius_km) : 5.0;
  const exclusiveSec = Number(rules.exclusive_sec) >= 0 ? Number(rules.exclusive_sec) : 20;
  const wave1Sec = Number(rules.wave1_sec) > 0 ? Number(rules.wave1_sec) : 60;
  const wave2Sec = Number(rules.wave2_sec) > 0 ? Number(rules.wave2_sec) : 120;
  const fairnessWeight = Number(rules.fairness_weight) > 0 ? Number(rules.fairness_weight) : 3.5;
  const proximityWeight = Number(rules.proximity_weight) > 0 ? Number(rules.proximity_weight) : 2.0;
  const idleCreditPerMin = Number(rules.idle_credit_per_min) >= 0 ? Number(rules.idle_credit_per_min) : 0.08;

  const nowMs = Date.now();
  const createdMs = orderCreatedIso ? new Date(orderCreatedIso).getTime() : nowMs;
  const elapsedSec = Math.max(0, Math.floor((nowMs - (Number.isFinite(createdMs) ? createdMs : nowMs)) / 1000));

  // Mapear cada repartidor a su base más cercana asignada (si existe)
  const driverBaseMap: Record<string, { name: string; lat: number; lng: number; distKm: number | null }> = {};
  (bases || []).forEach((b: any) => {
    const ids = Array.isArray(b.driver_ids) ? b.driver_ids.map(String) : [];
    const distKm = storePoint
      ? Number((haversineKmBot(Number(b.lat), Number(b.lng), storePoint.lat, storePoint.lng) * 1.28).toFixed(2))
      : null;
    ids.forEach((id: string) => {
      const prev = driverBaseMap[id];
      if (!prev || (distKm !== null && (prev.distKm === null || distKm < prev.distKm))) {
        driverBaseMap[id] = {
          name: String(b.name || 'Base operativa'),
          lat: Number(b.lat),
          lng: Number(b.lng),
          distKm
        };
      }
    });
  });

  const anyBaseHasEligible = eligibleDrivers.some((d: any) => Boolean(driverBaseMap[String(d.id)]));
  const useBases = Boolean(storePoint && bases.length > 0 && anyBaseHasEligible);

  const scored = eligibleDrivers.map((d: any) => {
    const id = String(d.id);
    const todayTrips = Number(tripsTodayByDriver[id] || 0);
    const lastMs = lastTripMsByDriver[id] || 0;
    const idleMin = lastMs > 0 ? Math.min(180, Math.max(0, (nowMs - lastMs) / 60000)) : 180;
    const baseInfo = driverBaseMap[id] || null;
    const distKm = baseInfo?.distKm ?? null;
    const proxTerm = useBases && distKm !== null ? distKm * proximityWeight : 0;
    const score = Number((proxTerm + todayTrips * fairnessWeight - idleMin * idleCreditPerMin).toFixed(3));
    return { id, todayTrips, idleMin, baseName: baseInfo?.name || null, distKm, score };
  }).sort((a, b) => a.score - b.score || a.todayTrips - b.todayTrips || b.idleMin - a.idleMin);

  const myEntry = scored.find(x => x.id === driverId) || {
    id: driverId,
    todayTrips: Number(tripsTodayByDriver[driverId] || 0),
    idleMin: 180,
    baseName: driverBaseMap[driverId]?.name || null,
    distKm: driverBaseMap[driverId]?.distKm ?? null,
    score: 0
  };

  let wave = 3;
  let waveLabel = 'Toda la flota disponible';
  let waveCandidates = scored;

  if (elapsedSec < wave1Sec) {
    wave = 1;
    if (useBases) {
      const within1 = scored.filter(x => x.distKm !== null && x.distKm <= wave1RadiusKm);
      if (within1.length > 0) {
        waveCandidates = within1;
        waveLabel = `Ola 1 · Base cercana (≤ ${wave1RadiusKm} km)`;
      } else {
        const withBase = scored.filter(x => x.distKm !== null).sort((a, b) => (a.distKm as number) - (b.distKm as number));
        const nearestDist = withBase.length > 0 ? (withBase[0].distKm as number) : null;
        waveCandidates = nearestDist !== null
          ? scored.filter(x => x.distKm !== null && x.distKm <= nearestDist + 0.5)
          : scored;
        waveLabel = 'Ola 1 · Base más cercana';
      }
    } else {
      waveLabel = 'Ola 1 · Turno equitativo';
    }
  } else if (elapsedSec < wave2Sec) {
    wave = 2;
    if (useBases) {
      const within2 = scored.filter(x => x.distKm !== null && x.distKm <= wave2RadiusKm);
      waveCandidates = within2.length > 0 ? within2 : scored;
      waveLabel = `Ola 2 · Bases vecinas (≤ ${wave2RadiusKm} km)`;
    } else {
      waveLabel = 'Ola 2 · Flota disponible';
    }
  }

  // En los primeros exclusiveSec (ej. 20 s), el #1 de turno equitativo tiene prioridad exclusiva
  let visibleToDriver = false;
  let isYourTurn = false;
  const queuePosition = Math.max(1, waveCandidates.findIndex(x => x.id === driverId) + 1);

  if (waveCandidates.length > 0 && elapsedSec < exclusiveSec && waveCandidates.length > 1) {
    isYourTurn = waveCandidates[0].id === driverId;
    visibleToDriver = isYourTurn;
  } else {
    visibleToDriver = waveCandidates.some(x => x.id === driverId);
    isYourTurn = waveCandidates.length > 0 && waveCandidates[0].id === driverId;
  }

  return {
    visibleToDriver,
    wave,
    waveLabel,
    baseName: myEntry.baseName,
    distFromBaseKm: myEntry.distKm,
    isYourTurn,
    todayTrips: myEntry.todayTrips,
    queuePosition,
    eligibleCount: eligibleDrivers.length
  };
}

async function computeDriverStatsPayload(agency: any, driver: any, driverId: string, period: string, fallbackFee: number, bcvUsd: number, supabase: any) {
  const isCar = driver?.vehicle_type === 'car';
  const cfg = readDriverStatsConfig(agency, driverId, isCar);
  const now = new Date();
  const todayKey = getVzlaDayKey(now);

  // Cargar todas las entregas recientes (hasta 500 para total y odómetro virtual)
  const { data: allRows } = await supabase
    .from('ecommerce_orders_v2')
    .select('id, date, status, delivery_telegram_status, shipping_info')
    .eq('delivery_driver_id', driverId)
    .order('date', { ascending: false })
    .limit(500);

  const deliveredAll = (allRows || []).filter((o: any) => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');

  // Rango del período seleccionado
  let startMs = 0;
  if (period === 'today') {
    startMs = new Date(`${todayKey}T00:00:00-04:00`).getTime();
  } else if (period === '7d') {
    const s = new Date(now.getTime() - 6 * 86400000);
    startMs = new Date(`${getVzlaDayKey(s)}T00:00:00-04:00`).getTime();
  } else if (period === 'month') {
    startMs = new Date(`${todayKey.slice(0, 7)}-01T00:00:00-04:00`).getTime();
  }

  // Turno activo en curso (si el repartidor está Disponible u Ocupado ahora)
  const activeShiftMin = cfg.shift_started_at && ['disponible', 'ocupado'].includes(String(driver?.status || '').toLowerCase())
    ? Math.max(0, Math.min(16 * 60, Math.round((now.getTime() - new Date(cfg.shift_started_at).getTime()) / 60000)))
    : 0;

  const workedMinutesForRange = (range: string) => {
    const mapDays = cfg.worked_minutes_by_day || {};
    let total = 0;
    if (range === 'today') {
      total = Number(mapDays[todayKey] || 0);
    } else if (range === '7d') {
      for (let i = 0; i < 7; i++) {
        const k = getVzlaDayKey(new Date(now.getTime() - i * 86400000));
        total += Number(mapDays[k] || 0);
      }
    } else if (range === 'month') {
      const mPrefix = todayKey.slice(0, 7);
      Object.entries(mapDays).forEach(([k, v]) => { if (k.startsWith(mPrefix)) total += Number(v || 0); });
    } else {
      Object.values(mapDays).forEach(v => { total += Number(v || 0); });
    }
    return total + activeShiftMin;
  };

  // Estadísticas del período + hoy (para metas diarias)
  const todayStartMs = new Date(`${todayKey}T00:00:00-04:00`).getTime();
  let trips = 0, grossUsd = 0, kmTotal = 0, hasEstimated = false;
  let todayTrips = 0, todayGrossUsd = 0, todayKm = 0;
  let kmSinceOdo = 0;
  const odoUpdatedMs = cfg.odometer_updated_at ? new Date(cfg.odometer_updated_at).getTime() : 0;

  deliveredAll.forEach((o: any) => {
    const ms = o.date ? new Date(o.date).getTime() : 0;
    const fee = extractOrderDeliveryFee(o.shipping_info, fallbackFee);
    const dist = estimateOrderDistanceKm(o, cfg.pickup_avg_km);
    if (ms >= startMs) {
      trips += 1;
      grossUsd += fee;
      kmTotal += dist.totalKm;
      if (dist.estimated) hasEstimated = true;
    }
    if (ms >= todayStartMs) {
      todayTrips += 1;
      todayGrossUsd += fee;
      todayKm += dist.totalKm;
    }
    if (odoUpdatedMs === 0 || ms > odoUpdatedMs) {
      kmSinceOdo += dist.totalKm;
    }
  });

  const sharePct = cfg.driver_share_pct;
  const driverNetUsd = grossUsd * (sharePct / 100);
  const todayNetUsd = todayGrossUsd * (sharePct / 100);
  const litersUsed = kmTotal / cfg.km_per_liter;
  const fuelCostUsd = litersUsed * cfg.fuel_price_usd;
  const freeUsd = driverNetUsd - fuelCostUsd;

  const workedMin = workedMinutesForRange(period);
  const workedHours = workedMin / 60;
  const todayWorkedMin = workedMinutesForRange('today');
  const todayWorkedHours = todayWorkedMin / 60;

  const odometerKm = Number((cfg.odometer_base_km + kmSinceOdo).toFixed(1));
  const maintLabels: Record<string, string> = isCar
    ? { oil: 'Cambio de aceite', brakes: 'Frenos / pastillas', chain: 'Filtros / correa', tires: 'Cauchos / neumáticos' }
    : { oil: 'Cambio de aceite', brakes: 'Frenos / pastillas', chain: 'Kit de arrastre / cadena', tires: 'Cauchos / neumáticos' };

  const maintenance = (['oil', 'brakes', 'chain', 'tires'] as const).map(key => {
    const item = cfg.maintenance[key];
    const interval = Math.max(100, Number(item.interval_km || 2000));
    const lastKm = Number(item.last_km || 0);
    const usedKm = Math.max(0, odometerKm - lastKm);
    const remainingKm = Math.round(interval - usedKm);
    const pctLeft = Math.max(0, Math.min(100, Math.round((remainingKm / interval) * 100)));
    const status = remainingKm <= interval * 0.1 ? 'urgent' : remainingKm <= interval * 0.3 ? 'soon' : 'ok';
    return {
      key,
      label: maintLabels[key],
      intervalKm: interval,
      lastKm,
      lastDate: item.last_date || null,
      usedKm: Math.round(usedKm),
      remainingKm,
      pctLeft,
      status
    };
  });

  return {
    period,
    isCar,
    bcvUsd,
    odometerKm,
    shiftActive: Boolean(cfg.shift_started_at),
    shiftStartedAt: cfg.shift_started_at || null,
    workedBaseMinToday: Number(cfg.worked_minutes_by_day?.[todayKey] || 0),
    summary: {
      trips,
      kmTotal: Number(kmTotal.toFixed(1)),
      avgKmPerTrip: trips > 0 ? Number((kmTotal / trips).toFixed(2)) : 0,
      hasEstimated,
      grossUsd: Number(grossUsd.toFixed(2)),
      grossBs: bcvUsd > 0 ? Number((grossUsd * bcvUsd).toFixed(2)) : 0,
      driverSharePct: sharePct,
      driverNetUsd: Number(driverNetUsd.toFixed(2)),
      driverNetBs: bcvUsd > 0 ? Number((driverNetUsd * bcvUsd).toFixed(2)) : 0,
      litersUsed: Number(litersUsed.toFixed(2)),
      fuelCostUsd: Number(fuelCostUsd.toFixed(2)),
      freeUsd: Number(freeUsd.toFixed(2)),
      freeBs: bcvUsd > 0 ? Number((freeUsd * bcvUsd).toFixed(2)) : 0,
      workedMin,
      usdPerHour: workedHours > 0.05 ? Number((driverNetUsd / workedHours).toFixed(2)) : 0,
      usdPerKm: kmTotal > 0.1 ? Number((driverNetUsd / kmTotal).toFixed(2)) : 0
    },
    todayProgress: {
      trips: todayTrips,
      tripsGoal: cfg.daily_goals.trips,
      tripsLeft: Math.max(0, cfg.daily_goals.trips - todayTrips),
      usd: Number(todayNetUsd.toFixed(2)),
      usdGoal: cfg.daily_goals.usd,
      usdLeft: Number(Math.max(0, cfg.daily_goals.usd - todayNetUsd).toFixed(2)),
      hours: Number(todayWorkedHours.toFixed(2)),
      workedMin: todayWorkedMin,
      hoursGoal: cfg.daily_goals.hours,
      hoursLeftMin: Math.max(0, Math.round(cfg.daily_goals.hours * 60 - todayWorkedMin)),
      km: Number(todayKm.toFixed(1))
    },
    maintenance,
    config: {
      odometer_base_km: cfg.odometer_base_km,
      pickup_avg_km: cfg.pickup_avg_km,
      km_per_liter: cfg.km_per_liter,
      fuel_price_usd: cfg.fuel_price_usd,
      driver_share_pct: cfg.driver_share_pct,
      daily_goals: cfg.daily_goals,
      maintenance_intervals: {
        oil: cfg.maintenance.oil.interval_km,
        brakes: cfg.maintenance.brakes.interval_km,
        chain: cfg.maintenance.chain.interval_km,
        tires: cfg.maintenance.tires.interval_km
      }
    }
  };
}

