import { supabase } from '../../../supabaseClient';

export const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
export const hasGoogleMapsKey = () => Boolean(GOOGLE_MAPS_API_KEY);

// Coordenadas por defecto: Centro de Cagua, Aragua, Venezuela
export const DEFAULT_HUB = {
  lat: 10.1869,
  lng: -67.4593,
  address: 'Centro de Cagua, Aragua, Venezuela'
};

export const RING_COLORS = ['#10B981', '#2F81F7', '#D29922', '#8B5CF6', '#64748B'];

export const BASE_COLORS = [
  { hex: '#2563EB', label: 'Azul' },
  { hex: '#059669', label: 'Verde' },
  { hex: '#D97706', label: 'Ámbar' },
  { hex: '#7C3AED', label: 'Violeta' },
  { hex: '#0891B2', label: 'Cian' },
  { hex: '#DB2777', label: 'Fucsia' },
  { hex: '#475569', label: 'Pizarra' }
];

export function extractAgencyBases(agency) {
  const fromCol = Array.isArray(agency?.bases) ? agency.bases : null;
  const fromWh = Array.isArray(agency?.working_hours?.bases) ? agency.working_hours.bases : null;
  const raw = fromCol || fromWh || [];
  return raw.filter(b => b && Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng)));
}

export function extractAgencyPublicCoverage(agency) {
  const fromDirect = Array.isArray(agency?.public_coverage) ? agency.public_coverage : null;
  const fromWh = Array.isArray(agency?.working_hours?.public_coverage) ? agency.working_hours.public_coverage : null;
  const raw = fromDirect || fromWh || [];
  return raw.filter(p => p && Array.isArray(p.points) && p.points.length >= 3);
}

export const DEFAULT_DISTANCE_RINGS = [
  { id: 'ring-1', label: 'Corta / Express', min_km: 0, max_km: 3, moto_price: 2.0, car_price: 4.0, color: '#10B981' },
  { id: 'ring-2', label: 'Media / Urbana', min_km: 3, max_km: 6, moto_price: 3.0, car_price: 6.0, color: '#2F81F7' },
  { id: 'ring-3', label: 'Larga / Interurbana', min_km: 6, max_km: 10, moto_price: 4.5, car_price: 8.5, color: '#D29922' }
];

// Plantillas de un clic para nuevas agencias aliadas
export const COVERAGE_TEMPLATES = [
  {
    id: 'compacta',
    label: 'Compacta (8 km)',
    maxRadiusKm: 8,
    rings: [
      { id: 'tpl-c1', label: 'Corta / Express', min_km: 0, max_km: 2.5, moto_price: 1.5, car_price: 3.5, color: '#10B981' },
      { id: 'tpl-c2', label: 'Media / Urbana', min_km: 2.5, max_km: 5, moto_price: 2.5, car_price: 5.0, color: '#2F81F7' },
      { id: 'tpl-c3', label: 'Larga', min_km: 5, max_km: 8, moto_price: 3.5, car_price: 7.0, color: '#D29922' }
    ]
  },
  {
    id: 'media',
    label: 'Estándar (12 km)',
    maxRadiusKm: 12,
    rings: [
      { id: 'tpl-m1', label: 'Corta / Express', min_km: 0, max_km: 3, moto_price: 2.0, car_price: 4.0, color: '#10B981' },
      { id: 'tpl-m2', label: 'Media / Urbana', min_km: 3, max_km: 6, moto_price: 3.0, car_price: 6.0, color: '#2F81F7' },
      { id: 'tpl-m3', label: 'Larga', min_km: 6, max_km: 9, moto_price: 4.5, car_price: 8.5, color: '#D29922' },
      { id: 'tpl-m4', label: 'Interurbana', min_km: 9, max_km: 12, moto_price: 6.0, car_price: 11.0, color: '#8B5CF6' }
    ]
  },
  {
    id: 'extendida',
    label: 'Extendida (20 km)',
    maxRadiusKm: 20,
    rings: [
      { id: 'tpl-e1', label: 'Corta / Express', min_km: 0, max_km: 3, moto_price: 2.0, car_price: 4.0, color: '#10B981' },
      { id: 'tpl-e2', label: 'Media / Urbana', min_km: 3, max_km: 7, moto_price: 3.5, car_price: 6.5, color: '#2F81F7' },
      { id: 'tpl-e3', label: 'Larga', min_km: 7, max_km: 12, moto_price: 5.5, car_price: 10.0, color: '#D29922' },
      { id: 'tpl-e4', label: 'Metropolitana', min_km: 12, max_km: 20, moto_price: 8.0, car_price: 15.0, color: '#8B5CF6' }
    ]
  }
];

// ==============================================================================
// CARGADOR MODULAR DE GOOGLE MAPS JS API (SIN LIBRERÍAS DEPRECADAS)
// ==============================================================================
let googleMapsLoadPromise = null;

export function loadGoogleMaps() {
  if (!hasGoogleMapsKey()) return Promise.resolve(null);
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (googleMapsLoadPromise) return googleMapsLoadPromise;

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('axon-gmaps-script');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google?.maps || null));
      existing.addEventListener('error', (e) => reject(e));
      return;
    }

    const script = document.createElement('script');
    script.id = 'axon-gmaps-script';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&v=weekly&loading=async&region=VE&language=es`;
    script.async = true;
    script.defer = true;
    script.onload = async () => {
      try {
        if (window.google?.maps?.importLibrary) {
          await window.google.maps.importLibrary('maps');
          await window.google.maps.importLibrary('geometry');
        }
        resolve(window.google?.maps || null);
      } catch (err) {
        reject(err);
      }
    };
    script.onerror = (err) => {
      googleMapsLoadPromise = null;
      reject(err);
    };
    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

// Decodificador estándar de encodedPolyline (Google Routes API)
export function decodePolyline(encoded) {
  if (!encoded || typeof encoded !== 'string') return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

// ==============================================================================
// BÚSQUEDA DE DIRECCIONES (PLACES API NEW + FALLBACK NOMINATIM OSM)
// ==============================================================================
export async function searchAddressSuggestions(query) {
  const clean = String(query || '').trim();
  if (clean.length < 3) return [];

  if (hasGoogleMapsKey()) {
    try {
      const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY
        },
        body: JSON.stringify({
          input: clean,
          includedRegionCodes: ['ve'],
          languageCode: 'es'
        })
      });
      if (res.ok) {
        const data = await res.json();
        const suggestions = (data.suggestions || [])
          .filter(s => s.placePrediction?.placeId)
          .slice(0, 5)
          .map(s => ({
            id: s.placePrediction.placeId,
            label: s.placePrediction.text?.text || clean,
            provider: 'google'
          }));
        if (suggestions.length > 0) return suggestions;
      }
    } catch (e) {
      console.warn('Places API (New) fallback a Nominatim:', e);
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ve&accept-language=es&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const items = await res.json();
    return (items || []).map(it => ({
      id: String(it.place_id),
      label: it.display_name,
      lat: Number(it.lat),
      lng: Number(it.lon),
      provider: 'osm'
    }));
  } catch {
    return [];
  }
}

export async function resolveSuggestionCoords(suggestion) {
  if (suggestion.lat != null && suggestion.lng != null) {
    return { lat: Number(suggestion.lat), lng: Number(suggestion.lng), address: suggestion.label };
  }
  if (suggestion.provider === 'google' && hasGoogleMapsKey()) {
    const res = await fetch(`https://places.googleapis.com/v1/places/${suggestion.id}?fields=location,formattedAddress`, {
      headers: { 'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY }
    });
    if (res.ok) {
      const data = await res.json();
      if (data.location) {
        return {
          lat: Number(data.location.latitude),
          lng: Number(data.location.longitude),
          address: data.formattedAddress || suggestion.label
        };
      }
    }
  }
  return null;
}

// ==============================================================================
// RUTA VIAL REAL CALLE POR CALLE (GOOGLE ROUTES API → OSRM → HAVERSINE)
// ==============================================================================
export function haversineKm(a, b) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function computeRouteDistance(origin, destination) {
  // 1. Google Routes API moderna (ruta real + geometría encodedPolyline)
  if (hasGoogleMapsKey()) {
    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline'
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          travelMode: 'TWO_WHEELER',
          routingPreference: 'TRAFFIC_UNAWARE'
        })
      });
      if (res.ok) {
        const data = await res.json();
        const route = data.routes?.[0];
        if (route?.distanceMeters) {
          const distanceKm = Number((route.distanceMeters / 1000).toFixed(2));
          const durationSec = parseInt(String(route.duration || '0s').replace('s', ''), 10) || 0;
          const motoMin = Math.max(5, Math.round(durationSec / 60));
          const carMin = Math.max(motoMin + 3, Math.round(motoMin * 1.32));
          const routePath = route.polyline?.encodedPolyline ? decodePolyline(route.polyline.encodedPolyline) : [origin, destination];
          return {
            distanceKm,
            durationMin: motoMin,
            motoDurationMin: motoMin,
            carDurationMin: carMin,
            routePath,
            provider: 'google-routes'
          };
        }
      }
    } catch (e) {
      console.warn('Routes API fallback a OSRM:', e);
    }
  }

  // 2. OSRM Público Gratuito (trazado real calle por calle en Venezuela)
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(osrmUrl, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      const route = data.routes?.[0];
      if (route?.distance && Array.isArray(route.geometry?.coordinates)) {
        const distanceKm = Number((route.distance / 1000).toFixed(2));
        const carMin = Math.max(6, Math.round((route.duration || 0) / 60) + 2);
        const motoMin = Math.max(5, Math.round(carMin * 0.78)); // La moto esquiva colas urbanas
        const routePath = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
        return {
          distanceKm,
          durationMin: motoMin,
          motoDurationMin: motoMin,
          carDurationMin: carMin,
          routePath,
          provider: 'osrm'
        };
      }
    }
  } catch (e) {
    console.warn('OSRM fallback a Haversine:', e);
  }

  // 3. Fallback offline: Haversine × factor urbano vial (1.28)
  const straight = haversineKm(origin, destination);
  const roadKm = Number((straight * 1.28).toFixed(2));
  const motoMin = Math.max(5, Math.round((roadKm / 28) * 60 + 3));
  const carMin = Math.max(7, Math.round((roadKm / 21) * 60 + 5));
  return {
    distanceKm: roadKm,
    durationMin: motoMin,
    motoDurationMin: motoMin,
    carDurationMin: carMin,
    routePath: [origin, destination],
    provider: 'estimate'
  };
}

// ==============================================================================
// CLASIFICACIÓN VISUAL DE RUTA (CORTA / MEDIA / LARGA / FUERA DE ALCANCE)
// ==============================================================================
export function classifyRouteTier(distanceKm, maxRadiusKm = 10) {
  const d = Number(distanceKm) || 0;
  const max = Number(maxRadiusKm) || 10;
  if (d > max) {
    return { id: 'out', label: 'Fuera de Alcance', shortLabel: 'Fuera', color: '#F85149', badgeClass: 'bg-red-500/15 text-red-500 border-red-500/30', advice: 'Supera el radio máximo de la agencia.' };
  }
  if (d <= 3) {
    return { id: 'short', label: 'Ruta Corta · Express', shortLabel: 'Corta', color: '#10B981', badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30', advice: 'Ideal para Moto (entrega rápida).' };
  }
  if (d <= 6) {
    return { id: 'medium', label: 'Ruta Media · Urbana', shortLabel: 'Media', color: '#2F81F7', badgeClass: 'bg-blue-500/15 text-blue-500 border-blue-500/30', advice: 'Apta para Moto o Carro según volumen.' };
  }
  return { id: 'long', label: 'Ruta Larga · Interurbana', shortLabel: 'Larga', color: '#D29922', badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30', advice: 'Evalúa combustible o asigna Carro si llueve.' };
}

// ==============================================================================
// GEOMETRÍA: POINT-IN-POLYGON (RAY CASTING) + COTIZADOR HÍBRIDO CON DESGLOSE
// ==============================================================================
export function isPointInPolygon(point, polygonPoints) {
  if (!Array.isArray(polygonPoints) || polygonPoints.length < 3) return false;
  const x = point.lng;
  const y = point.lat;
  let inside = false;
  for (let i = 0, j = polygonPoints.length - 1; i < polygonPoints.length; j = i++) {
    const xi = polygonPoints[i].lng;
    const yi = polygonPoints[i].lat;
    const xj = polygonPoints[j].lng;
    const yj = polygonPoints[j].lat;
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function quoteDeliveryFromConfig({
  point,
  distanceKm,
  maxRadiusKm,
  pricingMode = 'hybrid',
  distanceRings = [],
  coveragePolygons = [],
  surcharges = {},
  activeConditions = { rain: false, night: false, wait: false, contingency: false },
  driverPct = 75
}) {
  const tier = classifyRouteTier(distanceKm, maxRadiusKm);

  const resolveAmount = (enabled, polyVal, globalVal, fallback) => {
    if (!enabled) return 0;
    if (polyVal !== undefined && polyVal !== null && polyVal !== '' && Number.isFinite(Number(polyVal))) {
      return Math.max(0, Number(polyVal));
    }
    if (globalVal !== undefined && globalVal !== null && globalVal !== '' && Number.isFinite(Number(globalVal))) {
      return Math.max(0, Number(globalVal));
    }
    return fallback;
  };

  const decorate = (baseMoto, baseCar, extra, poly = null) => {
    const rainAdd = resolveAmount(activeConditions.rain, poly?.rain_usd, surcharges?.rain_usd, 0.5);
    const nightAdd = resolveAmount(activeConditions.night, poly?.night_usd, surcharges?.night_usd, 0.5);
    const waitAdd = resolveAmount(activeConditions.wait, poly?.wait_usd, surcharges?.wait_usd, 0.5);
    const contAdd = resolveAmount(activeConditions.contingency, poly?.contingency_usd, surcharges?.contingency_usd, 1.0);
    const extraTotal = Number((rainAdd + nightAdd + waitAdd + contAdd).toFixed(2));

    const motoKmIncl = poly ? (Number(poly.moto_km_incl) || 0) : 0;
    const motoExtraRate = poly ? (Number(poly.moto_extra_per_km) || 0) : 0;
    const motoExtraDist = (motoExtraRate > 0 && distanceKm > motoKmIncl) ? Number((distanceKm - motoKmIncl).toFixed(2)) : 0;
    const motoExtraKmCharge = Number((motoExtraDist * motoExtraRate).toFixed(2));

    const carKmIncl = poly ? (Number(poly.car_km_incl) || 0) : 0;
    const carExtraRate = poly ? (Number(poly.car_extra_per_km) || 0) : 0;
    const carExtraDist = (carExtraRate > 0 && distanceKm > carKmIncl) ? Number((distanceKm - carKmIncl).toFixed(2)) : 0;
    const carExtraKmCharge = Number((carExtraDist * carExtraRate).toFixed(2));

    const extrasList = [
      ...(rainAdd > 0 ? [{ label: 'Recargo lluvia', amount: rainAdd }] : []),
      ...(nightAdd > 0 ? [{ label: 'Recargo nocturno', amount: nightAdd }] : []),
      ...(waitAdd > 0 ? [{ label: 'Espera en tienda', amount: waitAdd }] : []),
      ...(contAdd > 0 ? [{ label: 'Contingencia', amount: contAdd }] : [])
    ];

    const motoTotal = Number((baseMoto + motoExtraKmCharge + extraTotal).toFixed(2));
    const carTotal = Number((baseCar + carExtraKmCharge + extraTotal).toFixed(2));
    return {
      ...extra,
      tier,
      inCoverage: true,
      motoBase: Number(baseMoto.toFixed(2)),
      carBase: Number(baseCar.toFixed(2)),
      motoExtraDist,
      motoExtraRate,
      motoExtraKmCharge,
      carExtraDist,
      carExtraRate,
      carExtraKmCharge,
      extraTotal,
      extrasList,
      motoPrice: motoTotal,
      carPrice: carTotal,
      motoDriverPay: Number((motoTotal * (driverPct / 100)).toFixed(2)),
      motoAgencyKeep: Number((motoTotal * ((100 - driverPct) / 100)).toFixed(2)),
      carDriverPay: Number((carTotal * (driverPct / 100)).toFixed(2)),
      carAgencyKeep: Number((carTotal * ((100 - driverPct) / 100)).toFixed(2)),
      driverPct
    };
  };

  // 1. Revisar si cae dentro de un polígono/sector específico activo
  const matchedPolygon = (coveragePolygons || []).find(
    p => p.active !== false && Array.isArray(p.points) && p.points.length >= 3 && isPointInPolygon(point, p.points)
  );
  if (matchedPolygon && (pricingMode === 'polygons' || pricingMode === 'hybrid')) {
    return decorate(
      Number(matchedPolygon.moto_price) || 0,
      Number(matchedPolygon.car_price) || 0,
      { matchType: 'polygon', label: `Zona: ${matchedPolygon.name}`, estimatedMin: Number(matchedPolygon.estimated_min) || null },
      matchedPolygon
    );
  }

  // 2. Revisar radio máximo
  const maxKm = Number(maxRadiusKm) || 10;
  if (distanceKm > maxKm) {
    return {
      inCoverage: false,
      tier,
      matchType: 'out_of_range',
      label: `Fuera de alcance (> ${maxKm} km)`,
      motoPrice: null,
      carPrice: null,
      extrasList: []
    };
  }

  // 3. Modo solo polígonos
  if (pricingMode === 'polygons') {
    return {
      inCoverage: false,
      tier,
      matchType: 'no_polygon',
      label: 'Sin zona tarifada en este sector',
      motoPrice: null,
      carPrice: null,
      extrasList: []
    };
  }

  // 4. Anillo concéntrico
  const sortedRings = [...(distanceRings || [])].sort((a, b) => Number(a.min_km) - Number(b.min_km));
  const matchedRing = sortedRings.find(r => distanceKm >= Number(r.min_km) && distanceKm <= Number(r.max_km))
    || sortedRings[sortedRings.length - 1];

  if (matchedRing) {
    return decorate(
      Number(matchedRing.moto_price) || 0,
      Number(matchedRing.car_price) || 0,
      { matchType: 'ring', label: `${matchedRing.label || 'Anillo'} (${matchedRing.min_km}–${matchedRing.max_km} km)`, estimatedMin: null }
    );
  }

  return decorate(2, 4, { matchType: 'fallback', label: 'Tarifa base', estimatedMin: null });
}

// ==============================================================================
// CAPA ON-TIME EN VIVO: VIAJES ACTIVOS CON UBICACIÓN Y SLA
// ==============================================================================
export async function fetchLiveAgencyTracking(agencyId) {
  let tripsQ = supabase.from('delivery_active_trips').select('*');
  if (agencyId) tripsQ = tripsQ.eq('agency_id', agencyId);
  const { data: trips } = await tripsQ;
  const list = trips || [];
  if (list.length === 0) return [];

  const orderIds = list.map(t => t.order_id).filter(Boolean);
  let locMap = {};
  if (orderIds.length > 0) {
    const { data: ords } = await supabase
      .from('ecommerce_orders_v2')
      .select('id, shipping_info, pickup_store_name')
      .in('id', orderIds);
    (ords || []).forEach(o => {
      try {
        const ship = typeof o.shipping_info === 'string' ? JSON.parse(o.shipping_info) : o.shipping_info;
        if (ship?.driver_location?.lat && ship?.driver_location?.lng && !ship?.driver_location?.tracking_stopped) {
          const updatedAt = ship.driver_location.updated_at || null;
          const ageSec = updatedAt ? Math.max(0, Math.floor((Date.now() - new Date(updatedAt).getTime()) / 1000)) : null;
          const signalStatus = ageSec === null ? 'unknown' : ageSec <= 60 ? 'fresh' : ageSec <= 180 ? 'stale' : 'lost';
          locMap[o.id] = {
            lat: Number(ship.driver_location.lat),
            lng: Number(ship.driver_location.lng),
            speed: ship.driver_location.speed ?? null,
            source: ship.driver_location.source || 'telegram',
            updatedAt,
            ageSec,
            signalStatus,
            storeName: o.pickup_store_name || null
          };
        }
      } catch {}
    });
  }

  return list.map(t => {
    const elapsedMin = t.start_time ? Math.max(0, Math.floor((Date.now() - new Date(t.start_time).getTime()) / 60000)) : 0;
    const slaStatus = elapsedMin > 40 ? 'late' : elapsedMin >= 25 ? 'warning' : 'on_time';
    const loc = locMap[t.order_id] || null;
    return {
      orderId: t.order_id,
      driverName: t.driver_name || 'Repartidor',
      driverPhone: t.driver_phone || '',
      driverMoto: t.driver_moto || 'Moto',
      customerName: t.customer_name || 'Cliente',
      elapsedMin,
      slaStatus,
      location: loc
    };
  });
}

// ==============================================================================
// GUARDADO DE COBERTURA EN SUPABASE (delivery_agencies)
// ==============================================================================
export async function saveAgencyCoverage(agencyId, payload) {
  const polygonNames = (payload.coverage_polygons || [])
    .filter(p => p.active !== false && p.name)
    .map(p => p.name.trim());

  const existingWh = (payload.working_hours && typeof payload.working_hours === 'object') ? payload.working_hours : {};
  const nextBases = Array.isArray(payload.bases) ? payload.bases : [];
  const firstBase = nextBases[0];
  const nextPublicCoverage = Array.isArray(payload.public_coverage)
    ? payload.public_coverage
    : (Array.isArray(existingWh.public_coverage) ? existingWh.public_coverage : []);

  const updateBody = {
    hub_lat: Number(firstBase?.lat ?? payload.hub_lat),
    hub_lng: Number(firstBase?.lng ?? payload.hub_lng),
    hub_address: firstBase?.name || payload.hub_address || null,
    max_radius_km: Number(payload.max_radius_km) || 10,
    pricing_mode: payload.pricing_mode || 'polygons',
    distance_rings: Array.isArray(payload.distance_rings) ? payload.distance_rings : [],
    coverage_polygons: Array.isArray(payload.coverage_polygons) ? payload.coverage_polygons : [],
    // Guardamos bases y áreas de cobertura pública en working_hours (sin migración SQL adicional)
    working_hours: { ...existingWh, bases: nextBases, public_coverage: nextPublicCoverage },
    ...(polygonNames.length > 0 ? { coverage_zones: polygonNames } : {}),
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('delivery_agencies')
    .update(updateBody)
    .eq('id', agencyId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ==============================================================================
// CAPA DE TIENDAS ALIADAS Y PRIORIDAD DE PEDIDOS EN EL MAPA
// ==============================================================================
export const STORE_PRIORITY_META = {
  high: {
    id: 'high',
    label: 'Alta',
    color: '#EA580C',
    size: 32,
    badgeClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30'
  },
  medium: {
    id: 'medium',
    label: 'Media',
    color: '#2563EB',
    size: 27,
    badgeClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
  },
  low: {
    id: 'low',
    label: 'Baja',
    color: '#059669',
    size: 23,
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
  },
  idle: {
    id: 'idle',
    label: 'Sin mov.',
    color: '#64748B',
    size: 21,
    badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30'
  }
};

export function classifyStorePriority(count, days = 30) {
  const n = Number(count) || 0;
  if (n <= 0) return 'idle';
  if (days <= 1) {
    if (n >= 5) return 'high';
    if (n >= 2) return 'medium';
    return 'low';
  }
  if (days <= 7) {
    if (n >= 10) return 'high';
    if (n >= 3) return 'medium';
    return 'low';
  }
  if (n >= 20) return 'high';
  if (n >= 5) return 'medium';
  return 'low';
}

export function findNearestBase(point, bases = []) {
  if (!point || !Array.isArray(bases) || bases.length === 0) return null;
  let best = null;
  for (const b of bases) {
    const bLat = Number(b.lat);
    const bLng = Number(b.lng);
    if (!Number.isFinite(bLat) || !Number.isFinite(bLng)) continue;
    const dist = haversineKm(point, { lat: bLat, lng: bLng });
    if (!best || dist < best.distanceKm) {
      best = { base: b, distanceKm: Number(dist.toFixed(2)) };
    }
  }
  return best;
}

function extractWorkspaceGps(ws) {
  const cfg = typeof ws?.config === 'string'
    ? (() => { try { return JSON.parse(ws.config); } catch { return {}; } })()
    : (ws?.config || {});

  const lat = ws?.latitude ?? cfg?.location?.lat ?? cfg?.expediente?.gps?.lat;
  const lng = ws?.longitude ?? cfg?.location?.lng ?? cfg?.expediente?.gps?.lng;
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (Number.isFinite(numLat) && Number.isFinite(numLng) && numLat !== 0 && numLng !== 0) {
    return {
      lat: numLat,
      lng: numLng,
      address: ws?.map_address || cfg?.location?.address || cfg?.address || cfg?.expediente?.address || '',
      phone: cfg?.expediente?.whatsapp || cfg?.expediente?.phone || cfg?.contact?.phone || '',
      displayName: cfg?.expediente?.storeName || ws?.name || 'Comercio Aliado'
    };
  }
  return {
    lat: null,
    lng: null,
    address: ws?.map_address || cfg?.location?.address || cfg?.address || cfg?.expediente?.address || '',
    phone: cfg?.expediente?.whatsapp || cfg?.expediente?.phone || cfg?.contact?.phone || '',
    displayName: cfg?.expediente?.storeName || ws?.name || 'Comercio Aliado'
  };
}

export async function fetchAgencyAlliedStoresWithMetrics(agencyId, days = 30) {
  if (!agencyId) return [];

  const now = new Date();
  const periodStart = new Date(now.getTime() - (Math.max(1, days) * 86400000));
  if (days <= 1) {
    periodStart.setTime(now.getTime());
    periodStart.setHours(0, 0, 0, 0);
  }
  const todayStart = new Date(now.getTime());
  todayStart.setHours(0, 0, 0, 0);

  // 1. Consultar órdenes de delivery de esta agencia en el período
  let orders = [];
  try {
    const { data: ordData } = await supabase
      .from('ecommerce_orders_v2')
      .select('workspace_id, pickup_store_name, date, order_type, delivery_driver_id, delivery_telegram_status')
      .eq('agency_id', agencyId)
      .gte('date', periodStart.toISOString());
    orders = (ordData || []).filter(o => {
      const isPos = (o.order_type || '').toLowerCase() === 'pos' && !o.delivery_driver_id && (!o.delivery_telegram_status || o.delivery_telegram_status === 'idle');
      return !isPos;
    });
  } catch {}

  const periodCounts = {};
  const todayCounts = {};
  const orderDatesMap = {};
  const orderWsIds = new Set();
  orders.forEach(o => {
    if (!o.workspace_id) return;
    orderWsIds.add(o.workspace_id);
    periodCounts[o.workspace_id] = (periodCounts[o.workspace_id] || 0) + 1;
    if (o.date) {
      if (!orderDatesMap[o.workspace_id]) orderDatesMap[o.workspace_id] = [];
      orderDatesMap[o.workspace_id].push(o.date);
      if (new Date(o.date) >= todayStart) {
        todayCounts[o.workspace_id] = (todayCounts[o.workspace_id] || 0) + 1;
      }
    }
  });

  // 2. Consultar comercios vinculados (default_agency_id) + los que enviaron pedidos
  const wsMap = {};
  try {
    const { data: linkedWs, error: lErr } = await supabase
      .from('workspaces')
      .select('id, name, map_address, latitude, longitude, config, default_agency_id')
      .eq('default_agency_id', agencyId);
    if (!lErr && linkedWs) {
      linkedWs.forEach(w => { wsMap[w.id] = w; });
    }
  } catch {}

  const missingIds = Array.from(orderWsIds).filter(id => !wsMap[id]);
  if (missingIds.length > 0) {
    try {
      const { data: extraWs } = await supabase
        .from('workspaces')
        .select('id, name, map_address, latitude, longitude, config')
        .in('id', missingIds);
      (extraWs || []).forEach(w => { wsMap[w.id] = w; });
    } catch {}
  }

  return Object.values(wsMap)
    .map(ws => {
      const info = extractWorkspaceGps(ws);
      const ordersPeriod = periodCounts[ws.id] || 0;
      const ordersToday = todayCounts[ws.id] || 0;
      const priority = classifyStorePriority(ordersPeriod, days);
      return {
        id: ws.id,
        name: info.displayName,
        address: info.address,
        phone: info.phone,
        lat: info.lat,
        lng: info.lng,
        ordersPeriod,
        ordersToday,
        orderDates: orderDatesMap[ws.id] || [],
        priority
      };
    })
    .sort((a, b) => b.ordersPeriod - a.ordersPeriod || a.name.localeCompare(b.name));
}

// ==============================================================================
// MEDIDAS DE REFERENCIA GEOMÉTRICAS POR ZONA (N-S, E-O, DIAGONAL, ÁREA, KM 0)
// ==============================================================================
export function computePolygonMetrics(points, referenceBase = null) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const pts = points
    .map(p => ({ lat: Number(p.lat), lng: Number(p.lng) }))
    .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (pts.length < 2) return null;

  let minLat = pts[0].lat;
  let maxLat = pts[0].lat;
  let minLng = pts[0].lng;
  let maxLng = pts[0].lng;
  let sumLat = 0;
  let sumLng = 0;

  pts.forEach(p => {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    sumLat += p.lat;
    sumLng += p.lng;
  });

  const midLat = (minLat + maxLat) / 2;
  const midLng = (minLng + maxLng) / 2;
  const northPoint = { lat: maxLat, lng: midLng };
  const southPoint = { lat: minLat, lng: midLng };
  const westPoint = { lat: midLat, lng: minLng };
  const eastPoint = { lat: midLat, lng: maxLng };

  const northSouthKm = Number(haversineKm(northPoint, southPoint).toFixed(2));
  const eastWestKm = Number(haversineKm(westPoint, eastPoint).toFixed(2));

  // Par de vértices más lejanos (diagonal / tramo más largo dentro de la zona)
  let maxSpanKm = 0;
  let farthestPair = [pts[0], pts[1]];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = haversineKm(pts[i], pts[j]);
      if (d > maxSpanKm) {
        maxSpanKm = d;
        farthestPair = [pts[i], pts[j]];
      }
    }
  }
  maxSpanKm = Number(maxSpanKm.toFixed(2));

  // Segmentos consecutivos (para mostrar etiqueta por lado al dibujar)
  const segments = [];
  let perimeterKm = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = haversineKm(pts[i], pts[i + 1]);
    perimeterKm += d;
    segments.push({
      from: pts[i],
      to: pts[i + 1],
      mid: { lat: (pts[i].lat + pts[i + 1].lat) / 2, lng: (pts[i].lng + pts[i + 1].lng) / 2 },
      distanceKm: Number(d.toFixed(2))
    });
  }
  if (pts.length >= 3) {
    perimeterKm += haversineKm(pts[pts.length - 1], pts[0]);
  }
  perimeterKm = Number(perimeterKm.toFixed(2));

  // Área aproximada en km² (proyección equirectangular local centrada en la zona)
  let areaKm2 = 0;
  if (pts.length >= 3) {
    const cosLat = Math.cos((midLat * Math.PI) / 180);
    const kmPerDegLat = 111.32;
    const kmPerDegLng = 111.32 * cosLat;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const xi = (pts[i].lng - midLng) * kmPerDegLng;
      const yi = (pts[i].lat - midLat) * kmPerDegLat;
      const xj = (pts[j].lng - midLng) * kmPerDegLng;
      const yj = (pts[j].lat - midLat) * kmPerDegLat;
      sum += xi * yj - xj * yi;
    }
    areaKm2 = Number((Math.abs(sum) / 2).toFixed(2));
  }

  const centroid = { lat: sumLat / pts.length, lng: sumLng / pts.length };

  // Referencia respecto a la base operativa (Km 0)
  let basePoint = null;
  let fromBaseKm = null;
  let farthestFromBaseKm = null;
  let farthestFromBasePoint = null;
  const bLat = Number(referenceBase?.lat);
  const bLng = Number(referenceBase?.lng);
  if (referenceBase && Number.isFinite(bLat) && Number.isFinite(bLng)) {
    basePoint = { lat: bLat, lng: bLng };
    fromBaseKm = Number(haversineKm(basePoint, centroid).toFixed(2));
    let maxBaseD = -1;
    pts.forEach(p => {
      const d = haversineKm(basePoint, p);
      if (d > maxBaseD) {
        maxBaseD = d;
        farthestFromBasePoint = p;
      }
    });
    farthestFromBaseKm = Number(Math.max(0, maxBaseD).toFixed(2));
  }

  return {
    northSouthKm,
    eastWestKm,
    maxSpanKm,
    perimeterKm,
    areaKm2,
    centroid,
    northPoint,
    southPoint,
    westPoint,
    eastPoint,
    farthestPair,
    segments,
    basePoint,
    fromBaseKm,
    farthestFromBaseKm,
    farthestFromBasePoint,
    suggestedKmIncl: Number((Math.max(maxSpanKm, fromBaseKm || 0) || maxSpanKm).toFixed(1))
  };
}

// ==============================================================================
// ZONAS CALIENTES PRO (ESTILO YUMMY / UBER): CLUSTERING REAL + INTELIGENCIA HORARIA
// ==============================================================================
export const HOT_ZONE_META = {
  peak: {
    id: 'peak',
    label: 'Muy Caliente',
    color: '#EA580C',
    midColor: '#F97316',
    coreOpacity: 0.34,
    midOpacity: 0.2,
    outerOpacity: 0.1,
    badgeClass: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/35'
  },
  hot: {
    id: 'hot',
    label: 'Caliente',
    color: '#F59E0B',
    midColor: '#FBBF24',
    coreOpacity: 0.26,
    midOpacity: 0.15,
    outerOpacity: 0.08,
    badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35'
  },
  warm: {
    id: 'warm',
    label: 'Activa',
    color: '#EAB308',
    midColor: '#FACC15',
    coreOpacity: 0.19,
    midOpacity: 0.11,
    outerOpacity: 0.06,
    badgeClass: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/35'
  }
};

export const TIME_BANDS = [
  { id: 'all', label: 'Todo el día', start: 0, end: 24 },
  { id: 'morning', label: 'Mañana', sub: '7–12h', start: 7, end: 12 },
  { id: 'lunch', label: 'Almuerzo', sub: '12–16h', start: 12, end: 16 },
  { id: 'evening', label: 'Noche', sub: '16–22h', start: 16, end: 22 }
];

const getVzHour = (dateStr) => {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  // Venezuela UTC-4 fijo
  return (d.getUTCHours() + 20) % 24;
};

const matchesTimeBand = (dateStr, bandId) => {
  if (!bandId || bandId === 'all') return true;
  const band = TIME_BANDS.find(b => b.id === bandId);
  if (!band) return true;
  const h = getVzHour(dateStr);
  if (h === null) return false;
  return h >= band.start && h < band.end;
};

const computePeakWindow = (dates = []) => {
  if (!Array.isArray(dates) || dates.length === 0) return null;
  const buckets = new Array(12).fill(0); // bloques de 2 horas: 0-2, 2-4, ...
  dates.forEach(ds => {
    const h = getVzHour(ds);
    if (h !== null) buckets[Math.floor(h / 2)] += 1;
  });
  let bestIdx = 0;
  let bestVal = 0;
  buckets.forEach((v, i) => {
    if (v > bestVal) { bestVal = v; bestIdx = i; }
  });
  if (bestVal === 0) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(bestIdx * 2)}:00–${pad((bestIdx + 1) * 2)}:00`;
};

const computeTrendPct = (dates = [], days = 30) => {
  if (!Array.isArray(dates) || dates.length < 2 || days <= 1) return null;
  const nowMs = Date.now();
  const halfMs = (Math.max(2, days) * 86400000) / 2;
  let recent = 0;
  let prev = 0;
  dates.forEach(ds => {
    const t = new Date(ds).getTime();
    if (Number.isNaN(t)) return;
    if (nowMs - t <= halfMs) recent += 1;
    else prev += 1;
  });
  if (prev === 0) return recent > 0 ? 100 : null;
  return Math.round(((recent - prev) / prev) * 100);
};

// Envolvente convexa (Andrew's monotone chain) para abrazar comercios reales sin cuadrícula rígida
function computeConvexHull(rawPts = []) {
  const pts = rawPts.map(p => ({ lat: Number(p.lat), lng: Number(p.lng) }));
  if (pts.length <= 2) return pts;
  const sorted = [...pts].sort((a, b) => a.lng - b.lng || a.lat - b.lat);
  const cross = (o, a, b) => (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

// Expande un polígono convexo desde su centro en km (crea un margen suave alrededor de las tiendas)
function expandPolygonKm(pts = [], paddingKm = 0.32) {
  if (!pts || pts.length === 0) return [];
  const cLat = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const cLng = pts.reduce((a, p) => a + p.lng, 0) / pts.length;
  const cosLat = Math.max(0.2, Math.cos((cLat * Math.PI) / 180));
  const dLatPad = paddingKm / 111.32;
  const dLngPad = paddingKm / (111.32 * cosLat);

  if (pts.length === 1) {
    const p = pts[0];
    return [
      { lat: p.lat + dLatPad, lng: p.lng - dLngPad },
      { lat: p.lat + dLatPad, lng: p.lng + dLngPad },
      { lat: p.lat - dLatPad, lng: p.lng + dLngPad },
      { lat: p.lat - dLatPad, lng: p.lng - dLngPad }
    ];
  }

  if (pts.length === 2) {
    const lats = pts.map(p => p.lat);
    const lngs = pts.map(p => p.lng);
    return [
      { lat: Math.max(...lats) + dLatPad, lng: Math.min(...lngs) - dLngPad },
      { lat: Math.max(...lats) + dLatPad, lng: Math.max(...lngs) + dLngPad },
      { lat: Math.min(...lats) - dLatPad, lng: Math.max(...lngs) + dLngPad },
      { lat: Math.min(...lats) - dLatPad, lng: Math.min(...lngs) - dLngPad }
    ];
  }

  return pts.map(p => {
    const vx = p.lng - cLng;
    const vy = p.lat - cLat;
    const distKm = Math.hypot(vx * 111.32 * cosLat, vy * 111.32) || 0.001;
    const scale = (distKm + paddingKm) / distKm;
    return {
      lat: cLat + vy * scale,
      lng: cLng + vx * scale
    };
  });
}

export function computeHotZones(
  stores = [],
  { clusterRadiusKm = 1.0, cellSizeKm = null, includeIdle = false, timeBand = 'all', days = 30, bases = [] } = {}
) {
  const radiusKm = Math.max(0.35, Math.min(4, Number(clusterRadiusKm ?? cellSizeKm) || 1.0));
  const nowMs = Date.now();

  // Preparar tiendas con filtro de franja horaria si aplica
  const prepared = (stores || [])
    .map(s => {
      const lat = Number(s?.lat);
      const lng = Number(s?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
      const rawDates = Array.isArray(s.orderDates) ? s.orderDates : [];
      const filteredDates = timeBand === 'all' ? rawDates : rawDates.filter(ds => matchesTimeBand(ds, timeBand));
      const bandOrders = (timeBand === 'all' && rawDates.length === 0)
        ? (Number(s?.ordersPeriod) || 0)
        : filteredDates.length;
      const recent24h = filteredDates.filter(ds => (nowMs - new Date(ds).getTime()) <= 86400000).length;
      return {
        ...s,
        lat,
        lng,
        bandOrders,
        recent24h,
        filteredDates
      };
    })
    .filter(s => s && (includeIdle || s.bandOrders > 0));

  if (prepared.length === 0) return [];

  // Clustering real por proximidad (componentes conexos con radio <= radiusKm)
  const n = prepared.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (haversineKm(prepared[i], prepared[j]) <= radiusKm) {
        union(i, j);
      }
    }
  }

  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(prepared[i]);
  }

  const rawZones = Array.from(groups.values()).map((cluster, idx) => {
    const ordersTotal = cluster.reduce((a, s) => a + s.bandOrders, 0);
    const ordersToday = cluster.reduce((a, s) => a + (Number(s.ordersToday) || 0), 0);
    const recentTotal = cluster.reduce((a, s) => a + s.recent24h, 0);
    const allDates = cluster.flatMap(s => s.filteredDates || []);

    const weightSum = cluster.reduce((a, s) => a + Math.max(1, s.bandOrders), 0);
    const centroid = {
      lat: cluster.reduce((a, s) => a + s.lat * Math.max(1, s.bandOrders), 0) / weightSum,
      lng: cluster.reduce((a, s) => a + s.lng * Math.max(1, s.bandOrders), 0) / weightSum
    };

    const maxDistFromCentroidKm = cluster.reduce((mx, s) => Math.max(mx, haversineKm(centroid, s)), 0);
    const radiusMeters = Math.round(Math.max(420, Math.min(1800, (maxDistFromCentroidKm + 0.28) * 1000)));

    const padKm = Math.max(0.24, Math.min(0.45, radiusKm * 0.3));
    const hullRaw = computeConvexHull(cluster);
    const hullPoints = expandPolygonKm(hullRaw, padKm);
    const lats = hullPoints.map(p => p.lat);
    const lngs = hullPoints.map(p => p.lng);
    const northLat = Math.max(...lats);
    const southLat = Math.min(...lats);
    const eastLng = Math.max(...lngs);
    const westLng = Math.min(...lngs);

    const storesCount = cluster.length;
    const sortedStores = [...cluster].sort((a, b) => b.bandOrders - a.bandOrders || a.name.localeCompare(b.name));

    // Score ponderado: volumen + rotación reciente (últimas 24h pesa +50%) + bonus por concentración
    const concentrationBonus = storesCount >= 2 ? storesCount * 1.8 : 0;
    const heatScore = ordersTotal > 0
      ? Number((ordersTotal + recentTotal * 0.5 + concentrationBonus).toFixed(2))
      : storesCount;

    const peakWindow = computePeakWindow(allDates);
    const trendPct = computeTrendPct(allDates, days);
    const avgPerDay = days > 0 ? Number((ordersTotal / Math.max(1, days)).toFixed(1)) : ordersTotal;
    const recommendedDrivers = ordersTotal > 0
      ? Math.max(1, Math.min(8, Math.ceil(avgPerDay / 5) + (storesCount >= 4 ? 1 : 0)))
      : (storesCount >= 3 ? 2 : 1);

    return {
      id: `hz-${idx}-${centroid.lat.toFixed(4)}`,
      hullPoints,
      bounds: [[southLat, westLng], [northLat, eastLng]],
      rectBounds: { south: southLat, west: westLng, north: northLat, east: eastLng },
      centroid,
      northPoint: { lat: northLat, lng: (westLng + eastLng) / 2 },
      radiusMeters,
      ordersTotal,
      ordersToday,
      allDates,
      storesCount,
      heatScore,
      peakWindow,
      trendPct,
      avgPerDay,
      recommendedDrivers,
      stores: sortedStores,
      topStores: sortedStores.slice(0, 3)
    };
  });

  const maxScore = Math.max(...rawZones.map(z => z.heatScore), 1);

  return rawZones
    .map(z => {
      const ratio = z.heatScore / maxScore;
      let level = 'warm';
      if (z.ordersTotal === 0 && includeIdle) {
        level = z.storesCount >= 4 ? 'peak' : z.storesCount >= 2 ? 'hot' : 'warm';
      } else if (ratio >= 0.6) {
        level = 'peak';
      } else if (ratio >= 0.3) {
        level = 'hot';
      }
      const nearest = findNearestBase(z.centroid, bases);
      const needsBase = (level === 'peak' || level === 'hot') && (!nearest || nearest.distanceKm > 1.5);
      const sectorName = z.topStores[0]?.address
        ? z.topStores[0].address.split(',')[0].trim()
        : z.topStores[0]?.name || 'Sector Activo';
      return {
        ...z,
        level,
        ratio: Number(ratio.toFixed(2)),
        sectorName,
        nearestBase: nearest,
        needsBase
      };
    })
    .sort((a, b) => b.heatScore - a.heatScore || b.ordersTotal - a.ordersTotal || b.storesCount - a.storesCount);
}

export function computeHotZoneSummary(zones = []) {
  const totalOrders = zones.reduce((a, z) => a + (Number(z.ordersTotal) || 0), 0);
  const coveredOrders = zones
    .filter(z => z.nearestBase && z.nearestBase.distanceKm <= 1.5)
    .reduce((a, z) => a + (Number(z.ordersTotal) || 0), 0);
  const uncoveredCount = zones.filter(z => z.needsBase).length;
  const allDates = zones.flatMap(z => z.allDates || []);
  return {
    totalOrders,
    coveredOrdersPct: totalOrders > 0 ? Math.round((coveredOrders / totalOrders) * 100) : null,
    uncoveredCount,
    globalPeakWindow: computePeakWindow(allDates)
  };
}
