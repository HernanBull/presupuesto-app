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

