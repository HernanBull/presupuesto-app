import { supabase } from '../../../supabaseClient';

// Columnas públicas seguras para el catálogo de comerciantes (no incluye datos privados de flota)
export const PUBLIC_AGENCY_COLUMNS = [
  'id',
  'name',
  'code',
  'city',
  'coverage_zones',
  'is_active',
  'is_master',
  'base_fee',
  'moto_enabled',
  'moto_base_fee',
  'moto_per_km',
  'moto_base_km',
  'car_enabled',
  'car_base_fee',
  'car_per_km',
  'car_base_km',
  'rate_card',
  'surcharges',
  'contact_name',
  'contact_phone',
  'updated_at',
  'working_hours'
].join(', ');

const FALLBACK_PUBLIC_COLUMNS = [
  'id',
  'name',
  'code',
  'city',
  'coverage_zones',
  'is_active',
  'is_master',
  'base_fee',
  'contact_name',
  'contact_phone',
  'updated_at'
].join(', ');

function readCachedRate(key) {
  try {
    const val = parseFloat(localStorage.getItem(key) || '');
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

/**
 * Normaliza una fila de public.delivery_agencies exponiendo únicamente datos
 * públicos de tarifario (filtra working_hours para leer solo exchange_rates).
 */
export function normalizePublicAgency(row) {
  if (!row || typeof row !== 'object') return null;

  const rawEr = row.working_hours && typeof row.working_hours === 'object'
    ? (row.working_hours.exchange_rates || {})
    : {};

  const bcvUsd = Number(rawEr.bcv_usd) > 0 ? Number(rawEr.bcv_usd) : readCachedRate('axon_bcv_rate');
  const bcvEur = Number(rawEr.bcv_eur) > 0 ? Number(rawEr.bcv_eur) : readCachedRate('axon_eur_rate');
  const billingCurrency = rawEr.billing_currency === 'EUR' ? 'EUR' : 'USD';
  const ratesUpdatedAt = rawEr.updated_at || null;
  const hasAgencyOwnRate = Number(rawEr.bcv_usd) > 0 || Number(rawEr.bcv_eur) > 0;

  const fallbackBase = Number(row.base_fee);
  const motoBaseFee = Number(row.moto_base_fee) > 0
    ? Number(row.moto_base_fee)
    : (Number.isFinite(fallbackBase) && fallbackBase > 0 ? fallbackBase : 0);

  const motoEnabled = row.moto_enabled !== false;
  const motoBaseKm = Number(row.moto_base_km) > 0 ? Number(row.moto_base_km) : 3;
  const motoPerKm = Number(row.moto_per_km) >= 0 && row.moto_per_km !== null && row.moto_per_km !== undefined
    ? Number(row.moto_per_km)
    : 0.5;

  const carEnabled = Boolean(row.car_enabled);
  const carBaseFee = Number(row.car_base_fee) > 0 ? Number(row.car_base_fee) : 4;
  const carBaseKm = Number(row.car_base_km) > 0 ? Number(row.car_base_km) : 3;
  const carPerKm = Number(row.car_per_km) >= 0 && row.car_per_km !== null && row.car_per_km !== undefined
    ? Number(row.car_per_km)
    : 1;

  const rateCard = Array.isArray(row.rate_card)
    ? row.rate_card
        .filter(z => z && String(z.zone || '').trim())
        .map((z, idx) => ({
          id: z.id || `zone-${idx}`,
          zone: String(z.zone).trim(),
          moto_price: Number(z.moto_price) || 0,
          car_price: Number(z.car_price) || 0,
          estimated_min: Number(z.estimated_min) || 25
        }))
    : [];

  const rawSur = row.surcharges && typeof row.surcharges === 'object' ? row.surcharges : {};
  const surcharges = {
    rain_enabled: Boolean(rawSur.rain_enabled),
    rain_usd: Number(rawSur.rain_usd) || 0,
    night_enabled: Boolean(rawSur.night_enabled),
    night_usd: Number(rawSur.night_usd) || 0,
    night_start: rawSur.night_start || '20:00',
    wait_enabled: Boolean(rawSur.wait_enabled),
    wait_usd: Number(rawSur.wait_usd) || 0,
    contingency_enabled: Boolean(rawSur.contingency_enabled),
    contingency_usd: Number(rawSur.contingency_usd) || 0
  };

  const coverageZones = Array.isArray(row.coverage_zones)
    ? row.coverage_zones.map(z => String(z).trim()).filter(Boolean)
    : [];

  return {
    id: row.id,
    name: row.name || 'Agencia de Delivery',
    code: row.code || '',
    city: row.city || '',
    coverage_zones: coverageZones,
    is_active: row.is_active !== false,
    is_master: Boolean(row.is_master),
    base_fee: motoEnabled ? motoBaseFee : carBaseFee,
    moto_enabled: motoEnabled,
    moto_base_fee: motoBaseFee,
    moto_base_km: motoBaseKm,
    moto_per_km: motoPerKm,
    car_enabled: carEnabled,
    car_base_fee: carBaseFee,
    car_base_km: carBaseKm,
    car_per_km: carPerKm,
    rate_card: rateCard,
    surcharges,
    contact_name: row.contact_name || '',
    contact_phone: row.contact_phone || '',
    updated_at: row.updated_at || ratesUpdatedAt || null,
    exchange_rates: {
      bcv_usd: bcvUsd,
      bcv_eur: bcvEur,
      billing_currency: billingCurrency,
      rates_updated_at: ratesUpdatedAt,
      is_agency_rate: hasAgencyOwnRate
    }
  };
}

/**
 * Carga todas las agencias activas con proyección segura de columnas públicas.
 * Incluye fallback automático si la base de datos aún no tiene columnas extendidas.
 */
export async function fetchPublicDeliveryAgencies() {
  const { data, error } = await supabase
    .from('delivery_agencies')
    .select(PUBLIC_AGENCY_COLUMNS)
    .eq('is_active', true)
    .order('is_master', { ascending: false })
    .order('name', { ascending: true });

  if (!error && Array.isArray(data)) {
    return {
      agencies: data.map(normalizePublicAgency).filter(Boolean),
      tableReady: true
    };
  }

  // Reintento con columnas base si faltan columnas extendidas de tarifario
  const { data: baseData, error: baseErr } = await supabase
    .from('delivery_agencies')
    .select(FALLBACK_PUBLIC_COLUMNS)
    .eq('is_active', true)
    .order('is_master', { ascending: false })
    .order('name', { ascending: true });

  if (!baseErr && Array.isArray(baseData)) {
    return {
      agencies: baseData.map(normalizePublicAgency).filter(Boolean),
      tableReady: true
    };
  }

  // Fallback legacy desde platform_settings
  const { data: settings } = await supabase
    .from('platform_settings')
    .select('key, value')
    .in('key', ['delivery_master_group_id', 'telegram_groups', 'delivery_base_fee']);

  const masterVal = settings?.find(s => s.key === 'delivery_master_group_id')?.value?.trim() || '';
  const baseFeeVal = parseFloat(settings?.find(s => s.key === 'delivery_base_fee')?.value || '2.00');
  const rawGroups = settings?.find(s => s.key === 'telegram_groups')?.value;

  let list = [];
  if (rawGroups) {
    try {
      const parsed = JSON.parse(rawGroups);
      if (Array.isArray(parsed)) {
        list = parsed
          .filter(g => g.is_active !== false)
          .map(g => normalizePublicAgency({
            id: g.id || g.chat_id,
            name: g.name || 'Agencia de Delivery',
            code: g.code || '',
            city: g.city || 'Cagua',
            coverage_zones: Array.isArray(g.coverage_zones) ? g.coverage_zones : [],
            base_fee: g.base_fee ?? baseFeeVal,
            is_active: true,
            is_master: masterVal ? String(g.chat_id || '').trim() === masterVal : false
          }))
          .filter(Boolean);
      }
    } catch { }
  }

  return { agencies: list, tableReady: false };
}

/**
 * Convierte un monto en la moneda de cobro de la agencia (USD/EUR) a Bolívares.
 */
export function convertAgencyAmountToBs(amount, agency) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const er = agency?.exchange_rates || {};
  const rate = er.billing_currency === 'EUR' ? Number(er.bcv_eur) : Number(er.bcv_usd);
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  return Number((n * rate).toFixed(2));
}

export function formatBs(amount) {
  return `Bs. ${(Number(amount) || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

export function getCurrencySymbol(agency) {
  return agency?.exchange_rates?.billing_currency === 'EUR' ? '€' : '$';
}

export function getActiveSurchargesList(agency) {
  const s = agency?.surcharges || {};
  const list = [];
  if (s.rain_enabled && s.rain_usd > 0) {
    list.push({ key: 'rain', label: 'Lluvia', amount: Number(s.rain_usd) });
  }
  if (s.night_enabled && s.night_usd > 0) {
    list.push({ key: 'night', label: `Nocturno (${s.night_start || '20:00'})`, amount: Number(s.night_usd) });
  }
  if (s.wait_enabled && s.wait_usd > 0) {
    list.push({ key: 'wait', label: 'Espera', amount: Number(s.wait_usd) });
  }
  if (s.contingency_enabled && s.contingency_usd > 0) {
    list.push({ key: 'contingency', label: 'Contingencia', amount: Number(s.contingency_usd) });
  }
  return list;
}

/**
 * Cotiza un envío para una agencia específica según vehículo, sector o distancia y recargos.
 */
export function calculateAgencyQuote(agency, {
  vehicleType = 'moto',
  sectorQuery = '',
  distanceKm = 0,
  rain = false,
  night = false,
  wait = false,
  contingency = false
} = {}) {
  if (!agency) return null;

  const isCar = vehicleType === 'car';
  if (isCar && !agency.car_enabled) {
    return { available: false, reason: 'Sin servicio de carro' };
  }
  if (!isCar && agency.moto_enabled === false) {
    return { available: false, reason: 'Sin servicio de moto' };
  }

  const currency = agency.exchange_rates?.billing_currency === 'EUR' ? 'EUR' : 'USD';
  const symbol = currency === 'EUR' ? '€' : '$';
  const baseFee = isCar ? Number(agency.car_base_fee || 0) : Number(agency.moto_base_fee || agency.base_fee || 0);
  const baseKm = isCar ? Number(agency.car_base_km || 3) : Number(agency.moto_base_km || 3);
  const perKm = isCar ? Number(agency.car_per_km || 0) : Number(agency.moto_per_km || 0);

  let subtotal = baseFee;
  let source = 'base';
  let matchedSector = null;
  let estimatedMin = null;
  let extraKm = 0;
  let extraKmCost = 0;

  const q = String(sectorQuery || '').trim().toLowerCase();
  if (q && Array.isArray(agency.rate_card) && agency.rate_card.length > 0) {
    const found = agency.rate_card.find(z => String(z.zone || '').toLowerCase() === q)
      || agency.rate_card.find(z => String(z.zone || '').toLowerCase().includes(q));
    if (found) {
      const sectorPrice = isCar ? Number(found.car_price) : Number(found.moto_price);
      if (Number.isFinite(sectorPrice) && sectorPrice > 0) {
        subtotal = sectorPrice;
        source = 'sector';
        matchedSector = found.zone;
        estimatedMin = Number(found.estimated_min) || 25;
      }
    }
  }

  if (source !== 'sector') {
    const km = Number(distanceKm);
    if (Number.isFinite(km) && km > 0) {
      extraKm = Math.max(0, Number((km - baseKm).toFixed(2)));
      extraKmCost = Number((extraKm * perKm).toFixed(2));
      subtotal = Number((baseFee + extraKmCost).toFixed(2));
      source = extraKm > 0 ? 'distance' : 'base';
    }
  }

  const appliedSurcharges = [];
  const s = agency.surcharges || {};
  if (rain && s.rain_enabled && s.rain_usd > 0) {
    appliedSurcharges.push({ label: 'Lluvia', amount: Number(s.rain_usd) });
  }
  if (night && s.night_enabled && s.night_usd > 0) {
    appliedSurcharges.push({ label: 'Nocturno', amount: Number(s.night_usd) });
  }
  if (wait && s.wait_enabled && s.wait_usd > 0) {
    appliedSurcharges.push({ label: 'Espera', amount: Number(s.wait_usd) });
  }
  if (contingency && s.contingency_enabled && s.contingency_usd > 0) {
    appliedSurcharges.push({ label: 'Contingencia', amount: Number(s.contingency_usd) });
  }

  const surchargeTotal = appliedSurcharges.reduce((acc, item) => acc + item.amount, 0);
  const total = Number((subtotal + surchargeTotal).toFixed(2));
  const totalBs = convertAgencyAmountToBs(total, agency);

  return {
    available: true,
    currency,
    symbol,
    source,
    matchedSector,
    estimatedMin,
    baseFee,
    baseKm,
    perKm,
    extraKm,
    extraKmCost,
    subtotal,
    appliedSurcharges,
    surchargeTotal,
    total,
    totalBs,
    rateUsed: currency === 'EUR' ? Number(agency.exchange_rates?.bcv_eur || 0) : Number(agency.exchange_rates?.bcv_usd || 0)
  };
}

/**
 * Se suscribe a cambios en vivo (INSERT / UPDATE / DELETE) en public.delivery_agencies.
 * Devuelve una función para cancelar la suscripción al desmontar el componente.
 */
export function subscribeToAgenciesChanges(onChange) {
  const channelName = `delivery-agencies-sync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_agencies' },
      (payload) => {
        if (typeof onChange === 'function') onChange(payload);
      }
    )
    .subscribe();

  return () => {
    try {
      supabase.removeChannel(channel);
    } catch { }
  };
}

