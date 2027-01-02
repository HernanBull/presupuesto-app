import { supabase } from '../../../supabaseClient';

const SESSION_KEY = 'axon_agency_session';

export function getAgencySession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAgencySession(session) {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {}
}

export function clearAgencySession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {}
}

export async function fetchBcvRate() {
  try {
    const res = await fetch('https://axonmarket-api.onrender.com/api/bcv');
    if (res.ok) {
      const json = await res.json();
      const val = parseFloat(json?.rate);
      if (Number.isFinite(val) && val > 0) {
        try { localStorage.setItem('axon_bcv_rate', val.toFixed(2)); } catch {}
        return val;
      }
    }
  } catch {}
  try {
    const { data: appSet } = await supabase.from('app_settings').select('bcv_rate').limit(1).maybeSingle();
    const r = parseFloat(appSet?.bcv_rate);
    if (Number.isFinite(r) && r > 0) return r;
  } catch {}
  try {
    const { data } = await supabase
      .from('platform_settings')
      .select('value')
      .in('key', ['bcv_rate', 'tasa_bcv', 'exchange_rate']);
    const first = data?.find(d => parseFloat(d.value) > 0);
    if (first) return parseFloat(first.value);
  } catch {}
  try {
    const cached = parseFloat(localStorage.getItem('axon_bcv_rate') || '');
    if (Number.isFinite(cached) && cached > 0) return cached;
  } catch {}
  return null;
}

export async function fetchEuroRate(usdBcvHint = null) {
  // 1. DolarAPI Venezuela (Euro oficial si responde)
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch('https://ve.dolarapi.com/v1/euros/oficial', { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const json = await res.json();
      const val = parseFloat(json?.promedio ?? json?.venta ?? json?.compra);
      if (Number.isFinite(val) && val > 0) {
        try { localStorage.setItem('axon_eur_rate', val.toFixed(2)); } catch {}
        return val;
      }
    }
  } catch {}
  // 2. Relación EUR/USD oficial internacional * BCV USD
  try {
    const usd = Number(usdBcvHint) || (await fetchBcvRate());
    if (usd && usd > 0) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch('https://open.er-api.com/v6/latest/EUR', { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        const json = await res.json();
        const eurToUsd = parseFloat(json?.rates?.USD);
        if (Number.isFinite(eurToUsd) && eurToUsd > 0.5) {
          const val = Number((usd * eurToUsd).toFixed(2));
          try { localStorage.setItem('axon_eur_rate', val.toFixed(2)); } catch {}
          return val;
        }
      }
    }
  } catch {}
  try {
    const cached = parseFloat(localStorage.getItem('axon_eur_rate') || '');
    if (Number.isFinite(cached) && cached > 0) return cached;
  } catch {}
  return null;
}

export async function fetchLiveExchangeRates() {
  const usd = await fetchBcvRate();
  const eur = await fetchEuroRate(usd);
  return { usd, eur };
}

export function getVzlaDateKey(dateInput = new Date()) {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return getVzlaDateKey(new Date());
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Caracas',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return fmt.format(d);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function getAgencyRatesConfig(agency) {
  const er = agency?.working_hours?.exchange_rates || {};
  let cachedUsd = null;
  let cachedEur = null;
  try {
    const u = parseFloat(localStorage.getItem('axon_bcv_rate') || '');
    if (Number.isFinite(u) && u > 0) cachedUsd = u;
    const e = parseFloat(localStorage.getItem('axon_eur_rate') || '');
    if (Number.isFinite(e) && e > 0) cachedEur = e;
  } catch {}
  return {
    bcv_usd: Number(er.bcv_usd) > 0 ? Number(er.bcv_usd) : (cachedUsd || 0),
    bcv_eur: Number(er.bcv_eur) > 0 ? Number(er.bcv_eur) : (cachedEur || 0),
    billing_currency: er.billing_currency === 'EUR' ? 'EUR' : 'USD',
    rate_history: er.rate_history && typeof er.rate_history === 'object' ? er.rate_history : {},
    updated_at: er.updated_at || null
  };
}

export function resolveOrderRateSnapshot(order, ratesConfig = {}) {
  const si = typeof order?.shipping_info === 'string'
    ? (() => { try { return JSON.parse(order.shipping_info); } catch { return {}; } })()
    : (order?.shipping_info || {});
  const dateKey = getVzlaDateKey(order?.date);
  const hist = ratesConfig?.rate_history?.[dateKey] || null;

  const orderUsd = parseFloat(si?.bcv_rate ?? si?.exchange_rate ?? si?.tasa_bcv);
  const orderEur = parseFloat(si?.eur_rate ?? si?.tasa_eur ?? si?.bcv_eur);

  const histUsd = parseFloat(hist?.usd);
  const histEur = parseFloat(hist?.eur);

  const fallbackUsd = Number(ratesConfig?.bcv_usd) || 0;
  const fallbackEur = Number(ratesConfig?.bcv_eur) || 0;

  const usdRate = Number.isFinite(orderUsd) && orderUsd > 0
    ? orderUsd
    : (Number.isFinite(histUsd) && histUsd > 0 ? histUsd : fallbackUsd);

  const eurRate = Number.isFinite(orderEur) && orderEur > 0
    ? orderEur
    : (Number.isFinite(histEur) && histEur > 0 ? histEur : fallbackEur);

  const isFrozen = Boolean(
    (Number.isFinite(orderUsd) && orderUsd > 0) ||
    (Number.isFinite(histUsd) && histUsd > 0)
  );

  return { usdRate, eurRate, dateKey, isFrozen };
}

export function computeOrderCurrencies(rawFee, snapshot = {}, billingCurrency = 'USD') {
  const fee = Number(rawFee) || 0;
  const usdRate = Number(snapshot?.usdRate) || 0;
  const eurRate = Number(snapshot?.eurRate) || 0;

  if (billingCurrency === 'EUR' && eurRate > 0) {
    const feeEur = fee;
    const feeBs = fee * eurRate;
    const feeUsd = usdRate > 0 ? feeBs / usdRate : fee;
    return { feeUsd, feeEur, feeBs, usdRate, eurRate, isFrozen: Boolean(snapshot?.isFrozen), dateKey: snapshot?.dateKey };
  }

  const feeUsd = fee;
  const feeBs = usdRate > 0 ? fee * usdRate : 0;
  const feeEur = eurRate > 0 && feeBs > 0 ? feeBs / eurRate : (usdRate > 0 && eurRate > 0 ? (fee * usdRate) / eurRate : 0);
  return { feeUsd, feeEur, feeBs, usdRate, eurRate, isFrozen: Boolean(snapshot?.isFrozen), dateKey: snapshot?.dateKey };
}

export async function saveAgencyWorkingHoursPatch(agencyId, currentWorkingHours, patch) {
  const nextWH = {
    ...(currentWorkingHours && typeof currentWorkingHours === 'object' ? currentWorkingHours : {}),
    ...patch
  };
  const { data, error } = await supabase
    .from('delivery_agencies')
    .update({ working_hours: nextWH })
    .eq('id', agencyId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchAgencyById(agencyId) {
  if (!agencyId) return null;
  const { data, error } = await supabase
    .from('delivery_agencies')
    .select('*')
    .eq('id', agencyId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveAgencyTariffs(agencyId, payload) {
  const cleanPayload = {
    moto_enabled: Boolean(payload.moto_enabled),
    moto_base_fee: Number(payload.moto_base_fee) || 0,
    moto_per_km: Number(payload.moto_per_km) || 0,
    moto_base_km: Number(payload.moto_base_km) || 0,
    car_enabled: Boolean(payload.car_enabled),
    car_base_fee: Number(payload.car_base_fee) || 0,
    car_per_km: Number(payload.car_per_km) || 0,
    car_base_km: Number(payload.car_base_km) || 0,
    // Mantener base_fee sincronizado con la tarifa principal de Moto para compatibilidad
    base_fee: payload.moto_enabled
      ? (Number(payload.moto_base_fee) || 0)
      : (Number(payload.car_base_fee) || 0),
    rate_card: Array.isArray(payload.rate_card) ? payload.rate_card : [],
    surcharges: payload.surcharges || {},
    working_hours: payload.working_hours || {},
    coverage_zones: Array.isArray(payload.coverage_zones) ? payload.coverage_zones : undefined,
    updated_at: new Date().toISOString()
  };

  Object.keys(cleanPayload).forEach(k => cleanPayload[k] === undefined && delete cleanPayload[k]);

  const { data, error } = await supabase
    .from('delivery_agencies')
    .update(cleanPayload)
    .eq('id', agencyId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function fetchAgencyDrivers(agencyId) {
  let query = supabase.from('delivery_drivers').select('*');
  if (agencyId) query = query.eq('agency_id', agencyId);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function upsertAgencyDriver(agencyId, agencyName, driver) {
  const idStr = String(driver.id || '').trim();
  const payload = {
    id: idStr,
    name: driver.name?.trim() || 'Repartidor',
    driver_code: driver.driver_code?.trim().toUpperCase() || `REP-${idStr.slice(-4)}`,
    telefono: driver.telefono?.trim() || null,
    cedula: driver.cedula?.trim() || null,
    moto: driver.moto?.trim() || (driver.vehicle_type === 'car' ? 'Carro' : 'Moto'),
    placa: driver.placa?.trim().toUpperCase() || null,
    vehicle_type: driver.vehicle_type === 'car' ? 'car' : 'moto',
    agencia: agencyName || 'AxonMarket',
    agency_id: agencyId,
    status: driver.status || 'disponible',
    banned: Boolean(driver.banned)
  };

  const { error } = await supabase.from('delivery_drivers').upsert([payload], { onConflict: 'id' });
  if (error) {
    // Fallback si aún no existe columna vehicle_type
    const fallback = { ...payload };
    delete fallback.vehicle_type;
    const { error: fbErr } = await supabase.from('delivery_drivers').upsert([fallback], { onConflict: 'id' });
    if (fbErr) throw fbErr;
  }
  return payload;
}

export async function fetchAgencyOperations(agencyId) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  let pendingQ = supabase.from('delivery_pending_trips').select('*');
  let activeQ = supabase.from('delivery_active_trips').select('*');
  let ordersQ = supabase
    .from('ecommerce_orders_v2')
    .select('id, status, date, shipping_info, pickup_store_name, delivery_driver_name, delivery_driver_id, delivery_telegram_status, delivery_abort_reason, address')
    .gte('date', startOfDay.toISOString())
    .order('date', { ascending: false });

  if (agencyId) {
    pendingQ = pendingQ.eq('agency_id', agencyId);
    activeQ = activeQ.eq('agency_id', agencyId);
    ordersQ = ordersQ.eq('agency_id', agencyId);
  }

  const [pendingRes, activeRes, ordersRes] = await Promise.all([pendingQ, activeQ, ordersQ]);
  return {
    pendingTrips: pendingRes.data || [],
    activeTrips: activeRes.data || [],
    todayOrders: ordersRes.data || []
  };
}

export function extractDeliveryFee(shippingInfo, fallback = 2.0) {
  try {
    const parsed = typeof shippingInfo === 'string' ? JSON.parse(shippingInfo) : shippingInfo;
    const val = Number(parsed?.cost);
    if (Number.isFinite(val) && val > 0) return val;
  } catch {}
  return fallback;
}

export function formatWhatsAppUrl(phone, text = '') {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const normalized = digits.startsWith('0') ? `58${digits.slice(1)}` : (digits.length === 10 ? `58${digits}` : digits);
  return `https://wa.me/${normalized}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

// ==============================================================================
// REPORTES, ANALÍTICAS Y CONTABILIDAD (HORA VENEZUELA UTC-4)
// ==============================================================================
function getVzlaDateParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const [year, month, day] = fmt.format(d).split('-').map(Number);
  return { year, month, day };
}

function makeVzlaBounds(y, m, d, endY = y, endM = m, endD = d) {
  const pad = (n) => String(n).padStart(2, '0');
  const startIso = new Date(`${y}-${pad(m)}-${pad(d)}T00:00:00-04:00`).toISOString();
  const endIso = new Date(`${endY}-${pad(endM)}-${pad(endD)}T23:59:59.999-04:00`).toISOString();
  return { startIso, endIso, startDateStr: `${y}-${pad(m)}-${pad(d)}`, endDateStr: `${endY}-${pad(endM)}-${pad(endD)}` };
}

export function getVenezuelaRange(preset = 'today', customStart = '', customEnd = '') {
  const nowParts = getVzlaDateParts(new Date());
  const todayBase = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, 12, 0, 0));

  if (preset === 'today') {
    return { ...makeVzlaBounds(nowParts.year, nowParts.month, nowParts.day), label: 'Hoy' };
  }
  if (preset === 'yesterday') {
    const y = new Date(todayBase.getTime() - 86400000);
    return { ...makeVzlaBounds(y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate()), label: 'Ayer' };
  }
  if (preset === 'last_7d') {
    const s = new Date(todayBase.getTime() - 6 * 86400000);
    return {
      ...makeVzlaBounds(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate(), nowParts.year, nowParts.month, nowParts.day),
      label: 'Últimos 7 días'
    };
  }
  if (preset === 'this_month') {
    return {
      ...makeVzlaBounds(nowParts.year, nowParts.month, 1, nowParts.year, nowParts.month, nowParts.day),
      label: 'Este Mes'
    };
  }
  if (preset === 'last_month') {
    const firstPrev = new Date(Date.UTC(nowParts.year, nowParts.month - 2, 1, 12, 0, 0));
    const lastPrev = new Date(Date.UTC(nowParts.year, nowParts.month - 1, 0, 12, 0, 0));
    return {
      ...makeVzlaBounds(
        firstPrev.getUTCFullYear(), firstPrev.getUTCMonth() + 1, 1,
        lastPrev.getUTCFullYear(), lastPrev.getUTCMonth() + 1, lastPrev.getUTCDate()
      ),
      label: 'Mes Anterior'
    };
  }
  if (preset === 'custom' && customStart) {
    const [sy, sm, sd] = customStart.split('-').map(Number);
    const [ey, em, ed] = (customEnd || customStart).split('-').map(Number);
    if (sy && sm && sd && ey && em && ed) {
      return {
        ...makeVzlaBounds(sy, sm, sd, ey, em, ed),
        label: customEnd && customEnd !== customStart ? `${customStart} al ${customEnd}` : customStart
      };
    }
  }
  return { ...makeVzlaBounds(nowParts.year, nowParts.month, nowParts.day), label: 'Hoy' };
}

export async function fetchAgencyReportOrders(agencyId, startIso, endIso) {
  let ordersQuery = supabase
    .from('ecommerce_orders_v2')
    .select('id, status, date, shipping_info, pickup_store_name, workspace_id, delivery_driver_id, delivery_driver_name, delivery_driver_phone, delivery_driver_moto, delivery_telegram_status, delivery_abort_reason, address, order_type, paymentmethod, paymentdetails')
    .gte('date', startIso)
    .lte('date', endIso)
    .order('date', { ascending: false });

  if (agencyId) {
    ordersQuery = ordersQuery.eq('agency_id', agencyId);
  }

  const [ordersRes, driversRes, wsRes] = await Promise.all([
    ordersQuery,
    fetchAgencyDrivers(agencyId),
    supabase.from('workspaces').select('id, name, config')
  ]);

  const rawOrders = ordersRes.data || [];
  // Solo órdenes de delivery (excluir ventas directas de mostrador POS sin repartidor)
  const orders = rawOrders.filter(o => {
    const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
    return !isPos;
  });

  const wsMap = {};
  const wsRifMap = {};
  (wsRes.data || []).forEach(w => {
    if (!w.id) return;
    wsMap[w.id] = w.name;
    const cfg = typeof w.config === 'object' && w.config !== null
      ? w.config
      : (() => { try { return JSON.parse(w.config || '{}'); } catch { return {}; } })();
    const rif = String(cfg?.rif || cfg?.taxId || '').trim().toUpperCase();
    if (rif) wsRifMap[w.id] = rif;
  });

  return { orders, drivers: driversRes || [], wsMap, wsRifMap };
}

export function exportReportToCsv(rows, filename) {
  if (!rows || rows.length === 0) return false;
  const headers = Object.keys(rows[0]);
  const esc = (v) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csvLines = [
    headers.map(esc).join(';'),
    ...rows.map(r => headers.map(h => esc(r[h])).join(';'))
  ];
  // UTF-8 BOM para que Excel abra acentos y ñ correctamente
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export async function sendAgencyTelegramMessage({ agencyId, target = 'group', driverId = null, message }) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: {
      type: 'agency_broadcast',
      agencyId,
      target,
      driverId,
      message
    }
  });
  if (error) throw error;
  return data;
}

export async function triggerAutoFinanceReport({ agencyId, force = true }) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: {
      type: 'run_auto_finance_reports',
      agencyId,
      force
    }
  });
  if (error) throw error;
  return data;
}

export function getDisplayTicketCode(msg) {
  if (msg?.ticket_code) return String(msg.ticket_code);
  const t = String(msg?.type || 'help');
  const prefix = t === 'incident' ? 'INC' : t === 'pin_reset' ? 'PIN' : t === 'security_alert' ? 'SEG' : 'SOP';
  const short = String(msg?.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || '000000';
  return `${prefix}-REF-${short}`;
}

export async function fetchDriverInboxMessages(agencyId, agencyWorkingHours = null) {
  if (!agencyId) return { items: [], source: 'none' };
  const byId = new Map();
  let source = 'table';

  const { data, error } = await supabase
    .from('delivery_driver_messages')
    .select('*')
    .eq('agency_id', agencyId)
    .order('created_at', { ascending: false })
    .limit(150);

  if (!error && Array.isArray(data)) {
    data.forEach(item => byId.set(String(item.id), item));
  } else {
    source = 'agency_fallback';
  }

  // Fusionar también mensajes antiguos guardados en working_hours.driver_inbox (sin duplicados)
  let wh = agencyWorkingHours;
  if (!wh) {
    const { data: ag } = await supabase
      .from('delivery_agencies')
      .select('working_hours')
      .eq('id', agencyId)
      .maybeSingle();
    wh = ag?.working_hours;
  }
  const fbItems = Array.isArray(wh?.driver_inbox) ? wh.driver_inbox : [];
  fbItems.forEach(item => {
    if (!byId.has(String(item.id))) byId.set(String(item.id), item);
  });

  const metaMap = (wh?.driver_inbox_meta && typeof wh.driver_inbox_meta === 'object') ? wh.driver_inbox_meta : {};
  const merged = Array.from(byId.values())
    .map(item => {
      const m = metaMap[item.id];
      const base = m ? {
        ...m,
        ...item,
        status: (m.status === 'resolved' || m.resolution_summary || item.resolution_summary) && item.status !== 'resolved'
          ? 'resolved'
          : (item.status || m.status || 'pending'),
        resolved_at: item.resolved_at || m.resolved_at || null,
        resolved_by: item.resolved_by || m.resolved_by || null,
        ticket_code: item.ticket_code || m.ticket_code,
        resolution_summary: item.resolution_summary || m.resolution_summary,
        assigned_to_name: item.assigned_to_name || m.assigned_to_name,
        assigned_to_id: item.assigned_to_id || m.assigned_to_id,
        media_deleted_count: item.media_deleted_count ?? m.media_deleted_count ?? 0,
        media_cleaned_at: item.media_cleaned_at || m.media_cleaned_at
      } : item;
      return { ...base, ticket_code: base.ticket_code || getDisplayTicketCode(base) };
    })
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  return { items: merged, source };
}

export async function replyDriverInboxMessage({ agencyId, messageId, driverId, replyText, status = 'in_progress' }) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: {
      type: 'reply_driver_message',
      agencyId,
      messageId,
      driverId,
      replyText,
      status
    }
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch {}
    throw new Error(msg || 'No se pudo enviar la respuesta.');
  }
  if (data?.success === false) throw new Error(data.error || 'No se pudo enviar la respuesta.');
  return data;
}

export async function updateDriverInboxStatus({ agencyId, messageId, status, closingNote = '' }) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: {
      type: 'update_driver_message_status',
      agencyId,
      messageId,
      status,
      closingNote: closingNote || undefined
    }
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch {}
    throw new Error(msg || 'No se pudo actualizar el estado.');
  }
  if (data?.success === false) throw new Error(data.error || 'No se pudo actualizar el estado.');
  return data;
}

export async function resetDriverPinByAdmin(driverId) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: { type: 'reset_driver_pin', driverId }
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch {}
    throw new Error(msg || 'No se pudo restablecer el PIN.');
  }
  if (data?.success === false) throw new Error(data.error || 'No se pudo restablecer el PIN.');
  return data;
}

export async function fetchAgencyThread(agencyId, messageId, after = null) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: { type: 'agency_get_thread', agencyId, messageId, after: after || undefined }
  });
  if (error) throw new Error(error.message || 'No se pudo cargar el chat.');
  if (data?.success === false) throw new Error(data.error || 'No se pudo cargar el chat.');
  return data;
}

export async function createAgencyChatMediaUpload(agencyId, messageId, mime) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: { type: 'agency_create_media_upload', agencyId, messageId, mime }
  });
  if (error) throw new Error(error.message || 'No se pudo preparar la subida.');
  if (data?.success === false) throw new Error(data.error || 'No se pudo preparar la subida.');
  return data;
}

export async function sendAgencyThreadReply({
  agencyId,
  messageId,
  body = '',
  media_type = null,
  media_path = null,
  media_mime = null,
  media_duration_sec = null,
  status = 'in_progress'
}) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: {
      type: 'agency_send_thread_reply',
      agencyId,
      messageId,
      body,
      media_type,
      media_path,
      media_mime,
      media_duration_sec,
      status
    }
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch {}
    throw new Error(msg || 'No se pudo enviar el mensaje.');
  }
  if (data?.success === false) throw new Error(data.error || 'No se pudo enviar el mensaje.');
  return data;
}

export async function sendAgencyHeartbeat(agencyId) {
  if (!agencyId) return null;
  try {
    const { data } = await supabase.functions.invoke('telegram-bot', {
      body: { type: 'agency_heartbeat', agencyId }
    });
    return data;
  } catch {
    return null;
  }
}

export async function claimDriverInboxMessage(agencyId, messageId) {
  const { data, error } = await supabase.functions.invoke('telegram-bot', {
    body: { type: 'agency_claim_message', agencyId, messageId }
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = await error.context?.json?.();
      if (ctx?.error) msg = ctx.error;
    } catch {}
    throw new Error(msg || 'No se pudo tomar el caso.');
  }
  if (data?.success === false) throw new Error(data.error || 'No se pudo tomar el caso.');
  return data;
}

