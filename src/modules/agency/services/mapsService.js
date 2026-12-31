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

export const DEFAULT_DISTANCE_RINGS = [
  { id: 'ring-1', label: 'Centro / Corta', min_km: 0, max_km: 3, moto_price: 2.0, car_price: 4.0, color: '#10B981' },
  { id: 'ring-2', label: 'Media', min_km: 3, max_km: 6, moto_price: 3.0, car_price: 6.0, color: '#2F81F7' },
  { id: 'ring-3', label: 'Larga', min_km: 6, max_km: 10, moto_price: 4.5, car_price: 8.5, color: '#D29922' }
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

// ==============================================================================
// BÚSQUEDA DE DIRECCIONES (PLACES API NEW + FALLBACK NOMINATIM OSM)
// ==============================================================================
export async function searchAddressSuggestions(query) {
  const clean = String(query || '').trim();
  if (clean.length < 3) return [];

  // 1. Google Places API (New) si existe API Key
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

  // 2. Fallback gratuito: Nominatim (OpenStreetMap) sesgado a Venezuela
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
// CÁLCULO DE DISTANCIA VIAL REAL (GOOGLE ROUTES API + FALLBACK HAVERSINE)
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
  // 1. Google Routes API moderna (reemplazo de Distance Matrix)
  if (hasGoogleMapsKey()) {
    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration'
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
          const durationSec = parseInt(String(route.duration || '0s').replace('s', ''), 10) || 0;
          return {
            distanceKm: Number((route.distanceMeters / 1000).toFixed(2)),
            durationMin: Math.max(5, Math.round(durationSec / 60)),
            provider: 'google-routes'
          };
        }
      }
    } catch (e) {
      console.warn('Routes API fallback a Haversine:', e);
    }
  }

  // 2. Fallback inmediato: Haversine × factor urbano vial (1.28)
  const straight = haversineKm(origin, destination);
  const roadKm = Number((straight * 1.28).toFixed(2));
  const durationMin = Math.max(6, Math.round((roadKm / 26) * 60 + 4)); // ~26 km/h promedio moto urbana
  return {
    distanceKm: roadKm,
    durationMin,
    provider: 'estimate'
  };
}

// ==============================================================================
// GEOMETRÍA: POINT-IN-POLYGON (RAY CASTING) + COTIZADOR HÍBRIDO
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
  coveragePolygons = []
}) {
  // 1. Revisar si cae dentro de un polígono/sector específico activo
  const matchedPolygon = (coveragePolygons || []).find(
    p => p.active !== false && Array.isArray(p.points) && p.points.length >= 3 && isPointInPolygon(point, p.points)
  );

  if (matchedPolygon && (pricingMode === 'polygons' || pricingMode === 'hybrid')) {
    return {
      inCoverage: true,
      matchType: 'polygon',
      label: matchedPolygon.name,
      motoPrice: Number(matchedPolygon.moto_price) || 0,
      carPrice: Number(matchedPolygon.car_price) || 0,
      estimatedMin: Number(matchedPolygon.estimated_min) || null
    };
  }

  // 2. Revisar radio máximo de alcance
  const maxKm = Number(maxRadiusKm) || 10;
  if (distanceKm > maxKm) {
    return {
      inCoverage: false,
      matchType: 'out_of_range',
      label: `Fuera de alcance (> ${maxKm} km)`,
      motoPrice: null,
      carPrice: null,
      estimatedMin: null
    };
  }

  // 3. Si es modo solo polígonos y no coincidió ninguno
  if (pricingMode === 'polygons') {
    return {
      inCoverage: false,
      matchType: 'no_polygon',
      label: 'Sin zona tarifada en este sector',
      motoPrice: null,
      carPrice: null,
      estimatedMin: null
    };
  }

  // 4. Buscar anillo de distancia coincidente
  const sortedRings = [...(distanceRings || [])].sort((a, b) => Number(a.min_km) - Number(b.min_km));
  const matchedRing = sortedRings.find(r => distanceKm >= Number(r.min_km) && distanceKm <= Number(r.max_km))
    || sortedRings[sortedRings.length - 1];

  if (matchedRing) {
    return {
      inCoverage: true,
      matchType: 'ring',
      label: `${matchedRing.label || 'Anillo'} (${matchedRing.min_km}–${matchedRing.max_km} km)`,
      motoPrice: Number(matchedRing.moto_price) || 0,
      carPrice: Number(matchedRing.car_price) || 0,
      estimatedMin: null
    };
  }

  return {
    inCoverage: true,
    matchType: 'fallback',
    label: 'Radio base',
    motoPrice: null,
    carPrice: null,
    estimatedMin: null
  };
}

// ==============================================================================
// GUARDADO DE COBERTURA EN SUPABASE (delivery_agencies)
// ==============================================================================
export async function saveAgencyCoverage(agencyId, payload) {
  const polygonNames = (payload.coverage_polygons || [])
    .filter(p => p.active !== false && p.name)
    .map(p => p.name.trim());

  const updateBody = {
    hub_lat: Number(payload.hub_lat),
    hub_lng: Number(payload.hub_lng),
    hub_address: payload.hub_address || null,
    max_radius_km: Number(payload.max_radius_km) || 10,
    pricing_mode: payload.pricing_mode || 'hybrid',
    distance_rings: Array.isArray(payload.distance_rings) ? payload.distance_rings : [],
    coverage_polygons: Array.isArray(payload.coverage_polygons) ? payload.coverage_polygons : [],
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

