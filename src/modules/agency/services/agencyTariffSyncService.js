import { supabase } from '../../../supabaseClient';
import { buildPublicBusinessModel } from './agencyBusinessModels';
import { DEFAULT_HUB, haversineKm, isPointInPolygon, quoteDeliveryFromConfig } from './mapsService';
import { fetchAllPublishedCoverageAreasMap } from './coverageStorageService';

// Columnas públicas seguras para el catálogo de comerciantes y filtro del carrito (sin datos privados de flota)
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
  'hub_lat',
  'hub_lng',
  'hub_address',
  'max_radius_km',
  'pricing_mode',
  'distance_rings',
  'coverage_polygons',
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

  // Datos públicos del mapa de cobertura (solo geometría, tarifas y bases públicas)
  const rawBases = Array.isArray(row.bases)
    ? row.bases
    : (Array.isArray(row.working_hours?.bases) ? row.working_hours.bases : []);
  const bases = rawBases
    .filter(b => b && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng)))
    .map((b, idx) => ({
      id: b.id || `base-${idx}`,
      name: String(b.name || `Base ${idx + 1}`).trim(),
      color: b.color || '#2563EB',
      lat: Number(b.lat),
      lng: Number(b.lng)
    }));

  const hubLat = Number(row.hub_lat);
  const hubLng = Number(row.hub_lng);
  const hasHubCoords = Number.isFinite(hubLat) && Number.isFinite(hubLng) && Math.abs(hubLat) > 0.01;
  const firstBase = bases[0] || null;
  const hub = hasHubCoords
    ? { lat: hubLat, lng: hubLng, address: row.hub_address || row.city || DEFAULT_HUB.address }
    : firstBase
      ? { lat: firstBase.lat, lng: firstBase.lng, address: firstBase.name || row.city || DEFAULT_HUB.address }
      : { ...DEFAULT_HUB, address: row.hub_address || row.city || DEFAULT_HUB.address };

  const maxRadiusKm = Number(row.max_radius_km) > 0 ? Number(row.max_radius_km) : 10;
  const pricingMode = row.pricing_mode || 'polygons';
  const distanceRings = Array.isArray(row.distance_rings) ? row.distance_rings : [];
  const coveragePolygons = Array.isArray(row.coverage_polygons)
    ? row.coverage_polygons.filter(p => p && Array.isArray(p.points) && p.points.length >= 3)
    : [];

  // Áreas de cobertura pública sombreadas (trazadas con el botón "Cobertura Pública")
  const rawPublicCov = Array.isArray(row.public_coverage)
    ? row.public_coverage
    : (Array.isArray(row.working_hours?.public_coverage) ? row.working_hours.public_coverage : []);
  const publicCoverage = rawPublicCov
    .filter(p => p && Array.isArray(p.points) && p.points.length >= 3)
    .map((p, idx) => ({
      id: p.id || `pubcov-${idx}`,
      name: String(p.name || `Área de cobertura ${idx + 1}`).trim(),
      color: p.color || '#10B981',
      visible: p.visible !== false,
      points: p.points
    }));

  const hasVisiblePublicCov = publicCoverage.some(p => p.visible !== false);
  const hasVisibleTariffPoly = coveragePolygons.some(p => p.active !== false && p.public_visible !== false);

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
    hub_lat: hub.lat,
    hub_lng: hub.lng,
    hub_address: hub.address,
    hub,
    bases,
    max_radius_km: maxRadiusKm,
    pricing_mode: pricingMode,
    distance_rings: distanceRings,
    coverage_polygons: coveragePolygons,
    public_coverage: publicCoverage,
    has_map_coverage: hasVisiblePublicCov || hasVisibleTariffPoly || distanceRings.length > 0,
    contact_name: row.contact_name || '',
    contact_phone: row.contact_phone || '',
    updated_at: row.updated_at || ratesUpdatedAt || null,
    business_model: buildPublicBusinessModel(row.working_hours?.business_model),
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
  const [agRes, pubAreasMap] = await Promise.all([
    supabase
      .from('delivery_agencies')
      .select(PUBLIC_AGENCY_COLUMNS)
      .eq('is_active', true)
      .order('is_master', { ascending: false })
      .order('name', { ascending: true }),
    fetchAllPublishedCoverageAreasMap().catch(() => null)
  ]);

  const attachAreas = (row) => {
    const norm = normalizePublicAgency(row);
    if (!norm) return null;
    if (pubAreasMap && Object.prototype.hasOwnProperty.call(pubAreasMap, String(norm.id))) {
      const fromTable = pubAreasMap[String(norm.id)];
      if (Array.isArray(fromTable) && fromTable.length > 0) {
        norm.public_coverage = fromTable;
        norm.has_map_coverage = true;
      }
    }
    return norm;
  };

  if (!agRes.error && Array.isArray(agRes.data)) {
    return {
      agencies: agRes.data.map(attachAreas).filter(Boolean),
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
      agencies: baseData.map(attachAreas).filter(Boolean),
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
 * Carga la agencia activa asignada a un comercio (default_agency_id) o la agencia maestra (AxonMarket).
 */
export async function fetchAgencyForWorkspace(workspaceId) {
  let targetId = null;
  if (workspaceId && workspaceId !== 'default_workspace') {
    try {
      const { data: ws } = await supabase
        .from('workspaces')
        .select('default_agency_id, config')
        .eq('id', workspaceId)
        .maybeSingle();
      targetId = ws?.default_agency_id || ws?.config?.default_agency_id || null;
    } catch { }
  }

  const mergeTableCoverage = async (row) => {
    const norm = normalizePublicAgency(row);
    if (!norm) return null;
    try {
      const pubAreasMap = await fetchAllPublishedCoverageAreasMap();
      if (pubAreasMap && Array.isArray(pubAreasMap[String(norm.id)]) && pubAreasMap[String(norm.id)].length > 0) {
        norm.public_coverage = pubAreasMap[String(norm.id)];
        norm.has_map_coverage = true;
      }
    } catch {}
    return norm;
  };

  if (targetId) {
    const { data: ag } = await supabase
      .from('delivery_agencies')
      .select(PUBLIC_AGENCY_COLUMNS)
      .eq('id', targetId)
      .eq('is_active', true)
      .maybeSingle();
    if (ag) return mergeTableCoverage(ag);
  }

  // Fallback a la agencia principal / maestra activa (AxonMarket)
  const { data: master } = await supabase
    .from('delivery_agencies')
    .select(PUBLIC_AGENCY_COLUMNS)
    .eq('is_active', true)
    .order('is_master', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  return master ? mergeTableCoverage(master) : null;
}

/**
 * Evalúa si un punto GPS { lat, lng } del cliente cae dentro de la cobertura dibujada
 * por la agencia (polígonos / anillos / radio máximo) y calcula su tarifa exacta.
 */
export function checkCustomerCoverageForAgency(agency, point, {
  vehicleType = 'moto',
  activeConditions = { rain: false, night: false, wait: false, contingency: false }
} = {}) {
  if (!agency) {
    return { checked: false, hasMapConfig: false, inCoverage: true, reason: 'Sin agencia configurada' };
  }

  const lat = Number(point?.lat);
  const lng = Number(point?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01)) {
    return { checked: false, hasMapConfig: Boolean(agency.has_map_coverage), inCoverage: true, reason: 'Sin coordenadas GPS' };
  }

  const visiblePublicAreas = (agency.public_coverage || []).filter(
    p => p && p.visible !== false && Array.isArray(p.points) && p.points.length >= 3
  );
  const activePolygons = (agency.coverage_polygons || []).filter(
    p => p && p.active !== false && p.public_visible !== false && Array.isArray(p.points) && p.points.length >= 3
  );
  const hasRings = Array.isArray(agency.distance_rings) && agency.distance_rings.length > 0;
  const maxKm = Number(agency.max_radius_km) > 0 ? Number(agency.max_radius_km) : 10;

  // Origen de distancia: base operativa más cercana o hub de la agencia
  const origins = (agency.bases && agency.bases.length > 0)
    ? agency.bases
    : [agency.hub || DEFAULT_HUB];
  let bestStraightKm = Infinity;
  let nearestOrigin = origins[0];
  origins.forEach(o => {
    const d = haversineKm({ lat: Number(o.lat), lng: Number(o.lng) }, { lat, lng });
    if (d < bestStraightKm) {
      bestStraightKm = d;
      nearestOrigin = o;
    }
  });
  const distanceKm = Number(Math.max(0.2, bestStraightKm * 1.28).toFixed(2));
  const isCar = vehicleType === 'car' && agency.car_enabled;
  const currency = agency.exchange_rates?.billing_currency || 'USD';
  const symbol = getCurrencySymbol(agency);

  // 1. PRIORIDAD: Si la agencia dibujó Áreas de Cobertura Pública sombreadas,
  //    el punto DEBE caer estrictamente dentro de una de ellas (cero falsos positivos).
  if (visiblePublicAreas.length > 0) {
    const matchedPublic = visiblePublicAreas.find(p => isPointInPolygon({ lat, lng }, p.points));
    if (!matchedPublic) {
      return {
        checked: true,
        hasMapConfig: true,
        mode: 'public_polygon',
        inCoverage: false,
        matchType: 'outside_public_coverage',
        label: `Fuera de las zonas sombreadas de ${agency.name}`,
        zoneName: null,
        distanceKm,
        maxRadiusKm: maxKm,
        nearestBaseName: nearestOrigin?.name || null,
        motoPrice: null,
        carPrice: null,
        price: null,
        priceBs: 0,
        currency,
        symbol,
        estimatedMin: null
      };
    }

    // Si además cae dentro de una zona tarifada, usamos esa tarifa; si no, tarifa base + km extra
    const matchedTariff = activePolygons.find(p => isPointInPolygon({ lat, lng }, p.points));
    if (matchedTariff) {
      const q = quoteDeliveryFromConfig({
        point: { lat, lng },
        distanceKm,
        maxRadiusKm: Math.max(maxKm, distanceKm + 1),
        pricingMode: 'polygons',
        distanceRings: agency.distance_rings || [],
        coveragePolygons: [matchedTariff],
        surcharges: agency.surcharges || {},
        activeConditions
      });
      const price = isCar ? q.carPrice : q.motoPrice;
      return {
        checked: true,
        hasMapConfig: true,
        mode: 'public_polygon',
        inCoverage: true,
        matchType: 'polygon',
        label: `${matchedPublic.name} · Zona: ${matchedTariff.name}`,
        zoneName: matchedTariff.name || matchedPublic.name,
        distanceKm,
        maxRadiusKm: maxKm,
        nearestBaseName: nearestOrigin?.name || null,
        motoPrice: q.motoPrice,
        carPrice: agency.car_enabled ? q.carPrice : null,
        price,
        priceBs: convertAgencyAmountToBs(price, agency),
        currency,
        symbol,
        estimatedMin: q.estimatedMin || null,
        extrasList: q.extrasList || []
      };
    }

    // Dentro del área pública sombreada sin sub-zona tarifada -> base + km adicional
    const baseFee = isCar ? Number(agency.car_base_fee || 4) : Number(agency.moto_base_fee || agency.base_fee || 0);
    const baseKm = isCar ? Number(agency.car_base_km || 3) : Number(agency.moto_base_km || 3);
    const perKm = isCar ? Number(agency.car_per_km || 1) : Number(agency.moto_per_km || 0.5);
    const extraKm = Math.max(0, distanceKm - baseKm);
    const computedPrice = Number((baseFee + extraKm * perKm).toFixed(2));
    return {
      checked: true,
      hasMapConfig: true,
      mode: 'public_polygon',
      inCoverage: true,
      matchType: 'public_polygon',
      label: `Cobertura: ${matchedPublic.name}`,
      zoneName: matchedPublic.name,
      distanceKm,
      maxRadiusKm: maxKm,
      nearestBaseName: nearestOrigin?.name || null,
      motoPrice: isCar ? agency.moto_base_fee : computedPrice,
      carPrice: agency.car_enabled ? (isCar ? computedPrice : agency.car_base_fee) : null,
      price: computedPrice,
      priceBs: convertAgencyAmountToBs(computedPrice, agency),
      currency,
      symbol,
      estimatedMin: Math.max(12, Math.round(distanceKm * 4 + 10))
    };
  }

  // 2. Si aún no hay polígonos trazados con pines ni anillos: ser honestos — sin zonas definidas
  //    NO se muestra cobertura falsa ni círculo genérico en ningún punto del mapa.
  if (activePolygons.length === 0 && !hasRings) {
    return {
      checked: true,
      hasMapConfig: false,
      mode: 'unconfigured',
      inCoverage: false,
      matchType: 'unconfigured',
      label: `Sin zonas de cobertura trazadas por ${agency.name}`,
      zoneName: null,
      distanceKm,
      maxRadiusKm: maxKm,
      nearestBaseName: nearestOrigin?.name || null,
      motoPrice: null,
      carPrice: null,
      price: null,
      priceBs: 0,
      currency,
      symbol,
      estimatedMin: null
    };
  }

  // 3. Polígonos tarifados / anillos concéntricos
  const q = quoteDeliveryFromConfig({
    point: { lat, lng },
    distanceKm,
    maxRadiusKm: maxKm,
    pricingMode: agency.pricing_mode || 'polygons',
    distanceRings: agency.distance_rings || [],
    coveragePolygons: activePolygons,
    surcharges: agency.surcharges || {},
    activeConditions
  });

  const price = q.inCoverage ? (isCar ? q.carPrice : q.motoPrice) : null;
  const priceBs = price !== null ? convertAgencyAmountToBs(price, agency) : 0;

  return {
    checked: true,
    hasMapConfig: true,
    mode: activePolygons.length > 0 ? 'polygons' : 'rings',
    inCoverage: Boolean(q.inCoverage),
    matchType: q.matchType,
    label: q.label,
    zoneName: q.label?.replace(/^Zona:\s*/i, '') || null,
    distanceKm,
    maxRadiusKm: maxKm,
    nearestBaseName: nearestOrigin?.name || null,
    motoPrice: q.motoPrice,
    carPrice: agency.car_enabled ? q.carPrice : null,
    price,
    priceBs,
    currency,
    symbol,
    estimatedMin: q.estimatedMin || null,
    extrasList: q.extrasList || []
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
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'delivery_agency_coverage_areas' },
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

