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
    const { data } = await supabase
      .from('platform_settings')
      .select('value')
      .in('key', ['bcv_rate', 'tasa_bcv', 'exchange_rate']);
    const first = data?.find(d => parseFloat(d.value) > 0);
    if (first) return parseFloat(first.value);
  } catch {}
  return null;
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
    .select('id, status, date, shipping_info, pickup_store_name, workspace_id, delivery_driver_id, delivery_driver_name, delivery_driver_phone, delivery_driver_moto, delivery_telegram_status, delivery_abort_reason, address, order_type')
    .gte('date', startIso)
    .lte('date', endIso)
    .order('date', { ascending: false });

  if (agencyId) {
    ordersQuery = ordersQuery.eq('agency_id', agencyId);
  }

  const [ordersRes, driversRes, wsRes] = await Promise.all([
    ordersQuery,
    fetchAgencyDrivers(agencyId),
    supabase.from('workspaces').select('id, name')
  ]);

  const rawOrders = ordersRes.data || [];
  // Solo órdenes de delivery (excluir ventas directas de mostrador POS sin repartidor)
  const orders = rawOrders.filter(o => {
    const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
    return !isPos;
  });

  const wsMap = {};
  (wsRes.data || []).forEach(w => { if (w.id) wsMap[w.id] = w.name; });

  return { orders, drivers: driversRes || [], wsMap };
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

