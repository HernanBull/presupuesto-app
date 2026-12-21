import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft, MapPin, Clock, ChevronRight, Home, Briefcase,
  Search, X, Check, Loader2, Route, RotateCcw, Crosshair
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { renderToStaticMarkup } from 'react-dom/server';
import toast from 'react-hot-toast';
import 'leaflet/dist/leaflet.css';
import { supabase } from '../../../supabaseClient';
import { searchPlacesAutocomplete } from '../utils/placeSearchService';

const DEFAULT_CENTER = [10.1861, -67.4594]; // Cagua / Aragua centro

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const buildPinIcon = (colorHex) =>
  new L.DivIcon({
    className: 'tu-viaje-pin',
    html: renderToStaticMarkup(
      <div className="relative flex flex-col items-center">
        <div
          className="w-7 h-7 rounded-full border-2 border-white shadow-lg flex items-center justify-center"
          style={{ backgroundColor: colorHex }}
        >
          <div className="w-2.5 h-2.5 rounded-full bg-white" />
        </div>
        <div className="w-[2px] h-2.5 bg-white shadow-xs" />
        <div className="w-1.5 h-1.5 rounded-full bg-zinc-900 -mt-0.5" />
      </div>
    ),
    iconSize: [28, 40],
    iconAnchor: [14, 40],
  });

const originPinIcon = buildPinIcon('#2563eb'); // Azul
const destinationPinIcon = buildPinIcon('#db2777'); // Rosado

const reverseGeocodeAddress = async (lat, lng) => {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18&accept-language=es`
    );
    if (!res.ok) return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const data = await res.json();
    const addr = data?.address || {};
    const amenity = addr.amenity || addr.building || addr.university || addr.mall || '';
    const road = addr.road || addr.pedestrian || addr.footway || addr.street || addr.residential || '';
    const zone = addr.neighbourhood || addr.suburb || addr.quarter || '';
    const city = addr.town || addr.city || addr.municipality || '';
    const parts = [amenity, road, zone, city].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
    if (data?.display_name) {
      return data.display_name.split(',').slice(0, 3).map((s) => s.trim()).join(', ');
    }
  } catch {}
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
};

// Motor de búsqueda importado desde ../utils/placeSearchService

// Ruta real por calles con OSRM (estilo Google Maps)
const fetchDrivingRoute = async (origin, destination) => {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      if (route?.geometry?.coordinates?.length > 1) {
        const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        const distanceKm = Math.max(0.4, Number((route.distance / 1000).toFixed(2)));
        const durationMin = Math.max(1, Math.round(route.duration / 60));
        return { coords, distanceKm, durationMin, isExactRoute: true };
      }
    }
  } catch {}

  // Fallback seguro si OSRM no responde
  const rawKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  return {
    coords: [
      [origin.lat, origin.lng],
      [destination.lat, destination.lng],
    ],
    distanceKm: Math.max(0.5, Number((rawKm * 1.25).toFixed(2))),
    durationMin: Math.max(2, Math.round((rawKm * 1.25 / 30) * 60)),
    isExactRoute: false,
  };
};

function MapPickerController({ flyTarget, onCenterChanged }) {
  const map = useMap();

  useEffect(() => {
    if (flyTarget?.lat && flyTarget?.lng) {
      map.flyTo([flyTarget.lat, flyTarget.lng], Math.max(map.getZoom(), 16), { animate: true });
    }
  }, [flyTarget?.lat, flyTarget?.lng, flyTarget?.ts, map]);

  useMapEvents({
    moveend() {
      const c = map.getCenter();
      if (onCenterChanged) onCenterChanged(c.lat, c.lng);
    },
    click(e) {
      map.panTo([e.latlng.lat, e.latlng.lng], { animate: true });
    },
  });

  return null;
}

function FitRouteBounds({ routeCoords, origin, destination }) {
  const map = useMap();
  useEffect(() => {
    if (routeCoords && routeCoords.length > 1) {
      const bounds = L.latLngBounds(routeCoords);
      map.fitBounds(bounds, { padding: [40, 40] });
    } else if (origin?.lat && destination?.lat) {
      const bounds = L.latLngBounds([origin.lat, origin.lng], [destination.lat, destination.lng]);
      map.fitBounds(bounds, { padding: [40, 40] });
    }
  }, [routeCoords, origin?.lat, origin?.lng, destination?.lat, destination?.lng, map]);
  return null;
}

export default function TuViajePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialDest = (location.state?.initialDestinationQuery || '').trim();
  const initialDestPoint = location.state?.initialDestinationPoint || null;
  const [customer] = useState(() => {
    try {
      const saved = localStorage.getItem('ecommerce_current_customer');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const custKey = customer?.id || customer?.email || 'guest';

  const [activeTab, setActiveTab] = useState('new'); // 'new' | 'history'
  const [activeField, setActiveField] = useState(() => (initialDest ? 'destination' : 'origin')); // 'origin' (azul) | 'destination' (rosado)

  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState(() => initialDest);
  const [originPoint, setOriginPoint] = useState(null);
  const [destinationPoint, setDestinationPoint] = useState(() => initialDestPoint);

  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const [isSearchingText, setIsSearchingText] = useState(false);
  const [textSearchCompleted, setTextSearchCompleted] = useState(false);
  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false);

  // Selector de mapa interactivo
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
  const [pickerCoords, setPickerCoords] = useState(DEFAULT_CENTER);
  const [pickerFlyTarget, setPickerFlyTarget] = useState(null);
  const [pickerAddress, setPickerAddress] = useState('Mueve el mapa para ubicar tu dirección');
  const [isResolvingPicker, setIsResolvingPicker] = useState(false);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState([]);
  const [isSearchingInMap, setIsSearchingInMap] = useState(false);
  const [mapSearchCompleted, setMapSearchCompleted] = useState(false);
  const skipNextMapSearchRef = useRef(false);
  const reverseTimerRef = useRef(null);

  // Tarifas SuperAdmin + Tasa BCV
  const [rateConfig, setRateConfig] = useState({
    baseFee: 1.5,
    includedKm: 2,
    perKmFee: 0.5,
    minFee: 1.0,
  });
  const [bcvRate, setBcvRate] = useState(() => Number(localStorage.getItem('axon_bcv_rate')) || 937.35);

  // Cotización activa e historial
  const [quoteData, setQuoteData] = useState(null);
  const [isQuotingRoute, setIsQuotingRoute] = useState(false);
  const [isSubmittingRide, setIsSubmittingRide] = useState(false);

  const [recentAddresses, setRecentAddresses] = useState(() => {
    try {
      const raw = localStorage.getItem(`AxonMarket_ride_addresses_${custKey}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [rideHistory, setRideHistory] = useState(() => {
    try {
      const raw = localStorage.getItem(`AxonMarket_ride_history_${custKey}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Cargar tarifas de SuperAdmin, tasa BCV y viajes previos desde Supabase
  useEffect(() => {
    const loadRatesAndHistory = async () => {
      try {
        const { data: settings } = await supabase
          .from('platform_settings')
          .select('key, value')
          .in('key', ['delivery_rate_config', 'delivery_base_fee']);

        if (settings && settings.length > 0) {
          const rateRow = settings.find((r) => r.key === 'delivery_rate_config');
          const baseRow = settings.find((r) => r.key === 'delivery_base_fee');
          const cfg = rateRow?.value || {};
          setRateConfig({
            baseFee: Number(cfg.baseFee ?? baseRow?.value?.amount ?? 1.5),
            includedKm: Number(cfg.includedKm ?? 2),
            perKmFee: Number(cfg.perKmFee ?? 0.5),
            minFee: Number(cfg.minFee ?? 1.0),
          });
        }
      } catch {}

      try {
        const res = await fetch('https://axonmarket-api.onrender.com/api/bcv');
        const bcv = await res.json();
        if (res.ok && bcv?.rate) {
          setBcvRate(Number(bcv.rate));
          localStorage.setItem('axon_bcv_rate', Number(bcv.rate).toFixed(2));
        }
      } catch {}

      if (customer?.id || customer?.email) {
        try {
          let q = supabase.from('delivery_rides').select('*').order('created_at', { ascending: false }).limit(20);
          if (customer.id) q = q.eq('customer_id', customer.id);
          else q = q.ilike('customer_email', customer.email);
          const { data: rides } = await q;
          if (Array.isArray(rides) && rides.length > 0) {
            setRideHistory(rides);
            localStorage.setItem(`AxonMarket_ride_history_${custKey}`, JSON.stringify(rides));
          }
        } catch {}
      }
    };
    loadRatesAndHistory();
  }, [custKey, customer?.id, customer?.email]);

  const savedProfileAddresses = useMemo(() => {
    const list = [];
    if (customer?.address) {
      list.push({
        label: customer.address,
        tag: 'Mi dirección',
        icon: 'home',
        lat: Number(customer.lat) || null,
        lng: Number(customer.lng) || null,
      });
    }
    if (Array.isArray(customer?.addresses)) {
      customer.addresses.forEach((a, idx) => {
        const addrText = typeof a === 'string' ? a : (a?.detail || a?.address || a?.sector || '');
        if (addrText && !list.some((x) => x.label === addrText)) {
          list.push({
            label: addrText,
            tag: a?.label || (idx === 0 ? 'Casa' : 'Guardada'),
            icon: idx === 0 ? 'home' : 'work',
            lat: Number(a?.lat) || null,
            lng: Number(a?.lng) || null,
          });
        }
      });
    }
    return list;
  }, [customer]);

  // Autocompletado en inputs principales
  const currentQueryText = activeField === 'origin' ? originQuery : destinationQuery;

  useEffect(() => {
    const q = currentQueryText.trim();
    const activePoint = activeField === 'origin' ? originPoint : destinationPoint;
    if (!q || q.length < 2 || (activePoint && activePoint.address === q)) {
      setSearchSuggestions([]);
      setIsSearchingText(false);
      setTextSearchCompleted(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      setIsSearchingText(true);
      setTextSearchCompleted(false);
      try {
        const bias = originPoint?.lat ? [originPoint.lat, originPoint.lng] : DEFAULT_CENTER;
        const results = await searchPlacesAutocomplete(q, bias, controller.signal);
        if (!cancelled) {
          setSearchSuggestions(results);
          setTextSearchCompleted(true);
        }
      } finally {
        if (!cancelled) setIsSearchingText(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [currentQueryText, activeField, originPoint, destinationPoint]);

  // Autocompletado dentro del modal del mapa
  useEffect(() => {
    const q = mapSearchQuery.trim();
    if (!isMapPickerOpen || q.length < 2) {
      setMapSearchResults([]);
      setIsSearchingInMap(false);
      setMapSearchCompleted(false);
      return;
    }

    if (skipNextMapSearchRef.current) {
      skipNextMapSearchRef.current = false;
      setIsSearchingInMap(false);
      setMapSearchCompleted(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      setIsSearchingInMap(true);
      setMapSearchCompleted(false);
      try {
        const results = await searchPlacesAutocomplete(q, pickerCoords, controller.signal);
        if (!cancelled) {
          setMapSearchResults(results);
          setMapSearchCompleted(true);
        }
      } finally {
        if (!cancelled) setIsSearchingInMap(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [mapSearchQuery, isMapPickerOpen]);

  // Ubicar automáticamente por GPS (botón en Origen o en el Mapa)
  const handleLocateOriginByGPS = (applyToPicker = false) => {
    if (!navigator.geolocation) {
      toast.error('Tu navegador o dispositivo no soporta GPS.');
      return;
    }
    setIsLocatingOrigin(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const addr = await reverseGeocodeAddress(lat, lng);
        if (applyToPicker) {
          setPickerCoords([lat, lng]);
          setPickerFlyTarget({ lat, lng, ts: Date.now() });
          setPickerAddress(addr);
        } else {
          const point = { address: addr, lat, lng };
          setOriginPoint(point);
          setOriginQuery(addr);
          setActiveField('destination');
          setQuoteData(null);
        }
        setIsLocatingOrigin(false);
      },
      () => {
        setIsLocatingOrigin(false);
        toast.error('No se pudo obtener tu GPS. Puedes mover el mapa o escribir tu dirección.');
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const applySelectedLocation = async (item) => {
    let lat = item.lat;
    let lng = item.lng;
    const label = item.label;

    if ((!lat || !lng) && label) {
      const results = await searchPlacesAutocomplete(label, DEFAULT_CENTER);
      if (results?.[0]) {
        lat = results[0].lat;
        lng = results[0].lng;
      }
    }

    if (!lat || !lng) {
      toast.error('Selecciona esta dirección en el mapa para fijar sus coordenadas exactas.');
      openMapPickerForField(activeField);
      return;
    }

    const point = { address: label, lat, lng };
    if (activeField === 'origin') {
      setOriginPoint(point);
      setOriginQuery(label);
      setActiveField('destination');
    } else {
      setDestinationPoint(point);
      setDestinationQuery(label);
    }
    setSearchSuggestions([]);
    setQuoteData(null);
  };

  const openMapPickerForField = (field) => {
    setActiveField(field);
    const existing = field === 'origin' ? originPoint : destinationPoint;
    const startCoords = existing?.lat && existing?.lng
      ? [existing.lat, existing.lng]
      : (field === 'destination' && originPoint?.lat ? [originPoint.lat, originPoint.lng] : DEFAULT_CENTER);

    setPickerCoords(startCoords);
    setPickerFlyTarget({ lat: startCoords[0], lng: startCoords[1], ts: Date.now() });
    setPickerAddress(existing?.address || 'Buscando dirección...');
    setMapSearchQuery('');
    setMapSearchResults([]);
    setIsSearchingInMap(false);
    setMapSearchCompleted(false);
    setIsMapPickerOpen(true);
    reverseGeocodeAddress(startCoords[0], startCoords[1]).then((addr) => setPickerAddress(addr));

    if (field === 'origin' && !existing && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const c = [pos.coords.latitude, pos.coords.longitude];
          setPickerCoords(c);
          setPickerFlyTarget({ lat: c[0], lng: c[1], ts: Date.now() });
          reverseGeocodeAddress(c[0], c[1]).then((addr) => setPickerAddress(addr));
        },
        () => {},
        { enableHighAccuracy: true, timeout: 5000 }
      );
    }
  };

  const handlePickerCenterChanged = (lat, lng) => {
    setPickerCoords([lat, lng]);
    setIsResolvingPicker(true);
    if (reverseTimerRef.current) clearTimeout(reverseTimerRef.current);
    reverseTimerRef.current = setTimeout(async () => {
      const addr = await reverseGeocodeAddress(lat, lng);
      setPickerAddress(addr);
      setIsResolvingPicker(false);
    }, 320);
  };

  const handleSelectMapSuggestion = (item) => {
    skipNextMapSearchRef.current = true;
    setPickerCoords([item.lat, item.lng]);
    setPickerFlyTarget({ lat: item.lat, lng: item.lng, ts: Date.now() });
    setPickerAddress(item.label);
    setMapSearchQuery(item.label);
    setMapSearchResults([]);
    setIsSearchingInMap(false);
    setMapSearchCompleted(false);
  };

  const handleConfirmMapPicker = () => {
    const point = {
      address: pickerAddress,
      lat: pickerCoords[0],
      lng: pickerCoords[1],
    };
    if (activeField === 'origin') {
      setOriginPoint(point);
      setOriginQuery(pickerAddress);
      setActiveField('destination');
    } else {
      setDestinationPoint(point);
      setDestinationQuery(pickerAddress);
    }
    setIsMapPickerOpen(false);
    setQuoteData(null);
  };

  const saveRecentAddress = (point) => {
    if (!point?.address || !point?.lat) return;
    setRecentAddresses((prev) => {
      const filtered = prev.filter((x) => x.label !== point.address);
      const updated = [{ label: point.address, lat: point.lat, lng: point.lng }, ...filtered].slice(0, 8);
      try {
        localStorage.setItem(`AxonMarket_ride_addresses_${custKey}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleQuoteRide = async () => {
    if (!originPoint?.lat || !destinationPoint?.lat) {
      toast.error('Selecciona el origen y el destino en el mapa o desde el buscador.');
      return;
    }

    setIsQuotingRoute(true);
    const route = await fetchDrivingRoute(originPoint, destinationPoint);
    const extraKm = Math.max(0, route.distanceKm - rateConfig.includedKm);
    const rawFee = rateConfig.baseFee + extraKm * rateConfig.perKmFee;
    const feeUsd = Number(Math.max(rateConfig.minFee, rawFee).toFixed(2));
    const feeBs = Number((feeUsd * bcvRate).toFixed(2));

    saveRecentAddress(originPoint);
    saveRecentAddress(destinationPoint);

    setQuoteData({
      origin: originPoint,
      destination: destinationPoint,
      routeCoords: route.coords,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      isExactRoute: route.isExactRoute,
      extraKm: Number(extraKm.toFixed(2)),
      baseFee: rateConfig.baseFee,
      includedKm: rateConfig.includedKm,
      perKmFee: rateConfig.perKmFee,
      feeUsd,
      feeBs,
    });
    setIsQuotingRoute(false);
  };

  const handleConfirmRideRequest = async () => {
    if (!quoteData) return;
    setIsSubmittingRide(true);
    const rideRecord = {
      id: `RIDE-${Date.now().toString().slice(-6)}`,
      customer_id: customer?.id || custKey,
      customer_name: customer?.name || 'Cliente AxonMarket',
      customer_email: customer?.email || '',
      origin_address: quoteData.origin.address,
      origin_lat: quoteData.origin.lat,
      origin_lng: quoteData.origin.lng,
      destination_address: quoteData.destination.address,
      destination_lat: quoteData.destination.lat,
      destination_lng: quoteData.destination.lng,
      distance_km: quoteData.distanceKm,
      estimated_fee_usd: quoteData.feeUsd,
      bcv_rate: bcvRate,
      estimated_fee_bs: quoteData.feeBs,
      status: 'Solicitada',
      created_at: new Date().toISOString(),
    };

    try {
      await supabase.from('delivery_rides').insert([rideRecord]);
    } catch {}

    setRideHistory((prev) => {
      const updated = [rideRecord, ...prev];
      try {
        localStorage.setItem(`AxonMarket_ride_history_${custKey}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    setIsSubmittingRide(false);
    toast.success('¡Carrera registrada en tu historial!');
    setQuoteData(null);
    setActiveTab('history');
  };

  const isOriginActive = activeField === 'origin';
  const canQuote = Boolean(originPoint?.lat && destinationPoint?.lat);

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-slate-900 font-sans flex flex-col">
      {/* Header limpio */}
      <header className="bg-white border-b border-slate-200/80 px-4 py-3.5 sticky top-0 z-30">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/explorar')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer transition-colors"
          >
            <ArrowLeft size={15} />
            <span>Volver</span>
          </button>

          <h1 className="text-base font-black text-slate-950 tracking-tight">Carreras</h1>

          <div className="flex items-center bg-slate-100 p-1 rounded-full text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('new')}
              className={`px-3 py-1 rounded-full cursor-pointer transition-all ${
                activeTab === 'new' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-500'
              }`}
            >
              Cotizar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1 rounded-full cursor-pointer transition-all ${
                activeTab === 'history' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-500'
              }`}
            >
              Mis Carreras ({rideHistory.length})
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'new' ? (
        <main className="max-w-xl w-full mx-auto flex-1 flex flex-col justify-between p-4 pb-6">
          <div className="space-y-4">
            {/* Tarjeta principal estilo Yummy */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 space-y-4">
              {/* Inputs conectados: Origen (Azul) y Destino (Rosado) */}
              <div className="relative flex items-stretch gap-3.5">
                {/* Columna de indicadores conectados */}
                <div className="flex flex-col items-center py-3.5 shrink-0">
                  <div
                    className={`w-4 h-4 rounded-full border-[4px] transition-colors ${
                      isOriginActive
                        ? 'border-blue-600 bg-white ring-4 ring-blue-100'
                        : originPoint
                          ? 'border-blue-600 bg-blue-600'
                          : 'border-blue-400 bg-white'
                    }`}
                  />
                  <div className="w-[2px] flex-1 bg-slate-200 my-1" />
                  <div
                    className={`w-4 h-4 rounded-full border-[4px] transition-colors ${
                      !isOriginActive
                        ? 'border-pink-600 bg-white ring-4 ring-pink-100'
                        : destinationPoint
                          ? 'border-pink-600 bg-pink-600'
                          : 'border-pink-400 bg-white'
                    }`}
                  />
                </div>

                {/* Campos de texto */}
                <div className="flex-1 space-y-2.5 min-w-0">
                  <div className="relative flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        value={originQuery}
                        onFocus={() => setActiveField('origin')}
                        onChange={(e) => {
                          setActiveField('origin');
                          setOriginQuery(e.target.value);
                          setOriginPoint(null);
                          setQuoteData(null);
                        }}
                        placeholder="Ubicación de origen"
                        className={`w-full px-3.5 py-2.5 pr-8 rounded-xl text-sm font-semibold transition-all focus:outline-none ${
                          isOriginActive
                            ? 'bg-blue-50/40 border-2 border-blue-600 text-slate-950'
                            : 'bg-slate-100 border-2 border-transparent text-slate-800'
                        }`}
                      />
                      {originQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setOriginQuery('');
                            setOriginPoint(null);
                            setActiveField('origin');
                            setQuoteData(null);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLocateOriginByGPS(false)}
                      disabled={isLocatingOrigin}
                      title="Usar mi ubicación GPS actual"
                      className="p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 shrink-0 cursor-pointer transition-colors"
                    >
                      {isLocatingOrigin ? <Loader2 size={17} className="animate-spin" /> : <Crosshair size={17} />}
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      value={destinationQuery}
                      onFocus={() => setActiveField('destination')}
                      onChange={(e) => {
                        setActiveField('destination');
                        setDestinationQuery(e.target.value);
                        setDestinationPoint(null);
                        setQuoteData(null);
                      }}
                      placeholder="Introduce tu destino (Ej: UNEFA, Centro...)"
                      className={`w-full px-3.5 py-2.5 pr-8 rounded-xl text-sm font-semibold transition-all focus:outline-none ${
                        !isOriginActive
                          ? 'bg-pink-50/40 border-2 border-pink-600 text-slate-950'
                          : 'bg-slate-100 border-2 border-transparent text-slate-800'
                      }`}
                    />
                    {destinationQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setDestinationQuery('');
                          setDestinationPoint(null);
                          setActiveField('destination');
                          setQuoteData(null);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Botón dinámico: Azul para Origen, Rosado para Destino */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-bold text-slate-400">
                  {isOriginActive ? 'Origen activo (Azul)' : 'Destino activo (Rosado)'}
                </span>
                <button
                  type="button"
                  onClick={() => openMapPickerForField(activeField)}
                  className={`inline-flex items-center gap-1 text-xs font-extrabold underline underline-offset-4 cursor-pointer transition-colors ${
                    isOriginActive
                      ? 'text-blue-600 hover:text-blue-700'
                      : 'text-pink-600 hover:text-pink-700'
                  }`}
                >
                  <span>Escoger dirección en el mapa</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            {/* Sugerencias por texto o Historial de direcciones */}
            <div className="bg-white rounded-3xl p-3 shadow-xs border border-slate-200/80 divide-y divide-slate-100">
              {isSearchingText && (
                <div className="p-4 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Buscando direcciones...</span>
                </div>
              )}

              {!isSearchingText && searchSuggestions.length > 0 && (
                <div>
                  <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Resultados encontrados
                  </p>
                  {searchSuggestions.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => applySelectedLocation(item)}
                      className="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                    >
                      <MapPin
                        size={17}
                        className={isOriginActive ? 'text-blue-600 shrink-0' : 'text-pink-600 shrink-0'}
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-800 block truncate">{item.label}</span>
                        {item.subtitle && (
                          <span className="text-[10px] text-slate-400 block truncate">{item.subtitle}</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {!isSearchingText && textSearchCompleted && searchSuggestions.length === 0 && currentQueryText.trim().length >= 2 && (
                <div className="p-4 text-center text-xs font-bold text-slate-500">
                  Lugar no encontrado para &ldquo;{currentQueryText.trim()}&rdquo;
                </div>
              )}

              {searchSuggestions.length === 0 && !isSearchingText && !textSearchCompleted && (
                <>
                  {savedProfileAddresses.map((item, idx) => (
                    <button
                      key={`saved-${idx}`}
                      type="button"
                      onClick={() => applySelectedLocation(item)}
                      className="w-full px-3 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isOriginActive ? 'bg-blue-50 text-blue-600' : 'bg-pink-50 text-pink-600'
                          }`}
                        >
                          {item.icon === 'work' ? <Briefcase size={15} /> : <Home size={15} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{item.label}</p>
                          <p className="text-[10px] font-semibold text-slate-400">{item.tag}</p>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          isOriginActive ? 'text-blue-600' : 'text-pink-600'
                        }`}
                      >
                        Usar
                      </span>
                    </button>
                  ))}

                  {recentAddresses.map((item, idx) => (
                    <button
                      key={`recent-${idx}`}
                      type="button"
                      onClick={() => applySelectedLocation(item)}
                      className="w-full px-3 py-3 flex items-center gap-3 text-left hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                    >
                      <Clock size={16} className="text-slate-400 shrink-0" />
                      <span className="text-xs font-medium text-slate-700 truncate">{item.label}</span>
                    </button>
                  ))}

                  {savedProfileAddresses.length === 0 && recentAddresses.length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-400 font-medium">
                      Usa <strong className={isOriginActive ? 'text-blue-600' : 'text-pink-600'}>Escoger dirección en el mapa</strong> o escribe una dirección arriba para empezar.
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Resultado de Cotización con Ruta Real por Calles */}
            {quoteData && (
              <div className="bg-white rounded-3xl p-4 shadow-md border border-slate-200 space-y-4">
                <div className="h-52 rounded-2xl overflow-hidden border border-slate-200 relative z-0">
                  <MapContainer
                    center={[quoteData.origin.lat, quoteData.origin.lng]}
                    zoom={14}
                    style={{ height: '100%', width: '100%' }}
                    zoomControl={false}
                  >
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    <Marker position={[quoteData.origin.lat, quoteData.origin.lng]} icon={originPinIcon} />
                    <Marker position={[quoteData.destination.lat, quoteData.destination.lng]} icon={destinationPinIcon} />
                    <Polyline
                      positions={quoteData.routeCoords}
                      pathOptions={{ color: '#db2777', weight: 5, opacity: 0.9 }}
                    />
                    <FitRouteBounds
                      routeCoords={quoteData.routeCoords}
                      origin={quoteData.origin}
                      destination={quoteData.destination}
                    />
                  </MapContainer>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Recorrido {quoteData.isExactRoute ? 'por calles' : 'estimado'}
                    </span>
                    <span className="text-base font-black text-slate-950">{quoteData.distanceKm} km</span>
                    <span className="text-[11px] font-semibold text-slate-500 block">~{quoteData.durationMin} min</span>
                  </div>
                  <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200">
                    <span className="text-[10px] font-bold uppercase text-emerald-700 block">Tarifa de la carrera</span>
                    <span className="text-base font-black text-emerald-700">${quoteData.feeUsd.toFixed(2)}</span>
                    <span className="text-[11px] font-bold text-emerald-600 block">
                      Bs. {quoteData.feeBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/70">
                  Tarifa base ${quoteData.baseFee.toFixed(2)} (incluye {quoteData.includedKm} km)
                  {quoteData.extraKm > 0 && ` + ${quoteData.extraKm} km extra × $${quoteData.perKmFee.toFixed(2)}/km`}.
                </div>

                <button
                  type="button"
                  disabled={isSubmittingRide}
                  onClick={handleConfirmRideRequest}
                  className="w-full py-3.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/25 cursor-pointer flex items-center justify-center gap-2"
                >
                  {isSubmittingRide ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                  <span>Confirmar y Guardar Carrera</span>
                </button>
              </div>
            )}
          </div>

          {/* Botón inferior COTIZAR VIAJE */}
          {!quoteData && (
            <button
              type="button"
              disabled={!canQuote || isQuotingRoute}
              onClick={handleQuoteRide}
              className={`w-full mt-5 py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${
                canQuote
                  ? 'bg-slate-950 hover:bg-slate-800 text-white shadow-lg cursor-pointer active:scale-[0.99]'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {isQuotingRoute && <Loader2 size={15} className="animate-spin" />}
              <span>{isQuotingRoute ? 'Calculando ruta...' : 'COTIZAR CARRERA'}</span>
            </button>
          )}
        </main>
      ) : (
        /* Pestaña Mis Viajes / Historial de Carreras */
        <main className="max-w-xl w-full mx-auto flex-1 p-4 space-y-3">
          {rideHistory.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 border border-dashed border-slate-200 text-center space-y-3 mt-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-pink-50 text-pink-600 flex items-center justify-center">
                <Route size={28} />
              </div>
              <h3 className="text-base font-black text-slate-900">Sin carreras registradas</h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Cotiza tu primer viaje eligiendo tu origen (azul) y destino (rosado) para verlo aquí.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('new')}
                className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Cotizar una carrera
              </button>
            </div>
          ) : (
            rideHistory.map((ride) => (
              <div key={ride.id} className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-slate-400">{ride.id}</span>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {ride.status || 'Solicitada'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                    <span className="font-semibold text-slate-800 truncate">{ride.origin_address}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-pink-600 shrink-0" />
                    <span className="font-semibold text-slate-800 truncate">{ride.destination_address}</span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-xs">
                    <span className="font-black text-slate-950">${Number(ride.estimated_fee_usd || 0).toFixed(2)}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-semibold text-slate-500">{ride.distance_km} km</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOriginPoint({
                        address: ride.origin_address,
                        lat: ride.origin_lat,
                        lng: ride.origin_lng,
                      });
                      setDestinationPoint({
                        address: ride.destination_address,
                        lat: ride.destination_lat,
                        lng: ride.destination_lng,
                      });
                      setOriginQuery(ride.origin_address);
                      setDestinationQuery(ride.destination_address);
                      setActiveTab('new');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:text-red-700 cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Repetir</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </main>
      )}

      {/* Modal Fullscreen de Mapa Interactivo con Buscador Estilo Yummy + GPS */}
      {isMapPickerOpen && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          {/* Cabecera con buscador de dirección arriba del mapa (z-index por encima de Leaflet) */}
          <div className="px-4 py-3 border-b border-slate-200 bg-white relative z-[1000] space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsMapPickerOpen(false)}
                className="p-2 rounded-full bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="text-center">
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    isOriginActive ? 'bg-blue-50 text-blue-600' : 'bg-pink-50 text-pink-600'
                  }`}
                >
                  {isOriginActive ? 'Origen en el mapa' : 'Destino en el mapa'}
                </span>
                <p className="text-xs font-bold text-slate-800 mt-0.5">Dirección</p>
              </div>
              <div className="w-9" />
            </div>

            {/* Motor de búsqueda estilo Yummy */}
            <div className="relative">
              <div
                className={`flex items-center rounded-2xl px-3.5 py-2.5 border-2 bg-white transition-colors ${
                  isOriginActive ? 'border-blue-600' : 'border-pink-600'
                }`}
              >
                <MapPin
                  size={17}
                  className={isOriginActive ? 'text-blue-600 mr-2.5 shrink-0' : 'text-pink-600 mr-2.5 shrink-0'}
                />
                <input
                  type="text"
                  value={mapSearchQuery}
                  onChange={(e) => setMapSearchQuery(e.target.value)}
                  placeholder={isOriginActive ? 'Buscar dirección de origen...' : 'Buscar dirección (Ej: UNEFA, Av. Casanova...)'}
                  className="w-full text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                />
                {mapSearchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMapSearchQuery('');
                      setMapSearchResults([]);
                      setIsSearchingInMap(false);
                      setMapSearchCompleted(false);
                    }}
                    className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                ) : (
                  <Search size={16} className="text-slate-400 shrink-0 ml-2" />
                )}
              </div>

              {/* Lista autocompletada dentro del mapa */}
              {mapSearchQuery.trim().length >= 2 && (isSearchingInMap || mapSearchResults.length > 0 || mapSearchCompleted) && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-slate-200 shadow-2xl max-h-60 overflow-y-auto z-[1001] divide-y divide-slate-100">
                  {isSearchingInMap ? (
                    <div className="p-3.5 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                      <Loader2 size={14} className="animate-spin" />
                      <span>Buscando lugares...</span>
                    </div>
                  ) : mapSearchResults.length === 0 ? (
                    <div className="p-3.5 text-center text-xs font-bold text-slate-500">
                      Lugar no encontrado
                    </div>
                  ) : (
                    mapSearchResults.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectMapSuggestion(item)}
                        className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:bg-slate-50 cursor-pointer"
                      >
                        <MapPin
                          size={16}
                          className={isOriginActive ? 'text-blue-600 shrink-0' : 'text-pink-600 shrink-0'}
                        />
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-900 block truncate">{item.label}</span>
                          {item.subtitle && (
                            <span className="text-[10px] text-slate-400 block truncate">{item.subtitle}</span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="relative flex-1 z-0">
            <MapContainer
              center={pickerCoords}
              zoom={15}
              style={{ height: '100%', width: '100%' }}
              zoomControl={true}
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <MapPickerController flyTarget={pickerFlyTarget} onCenterChanged={handlePickerCenterChanged} />
            </MapContainer>

            {/* Pin Central Dinámico: Azul (Origen) / Rosado (Destino) */}
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-[500]">
              <div className="flex flex-col items-center -translate-y-1/2 drop-shadow-lg">
                <div
                  className={`w-9 h-9 rounded-full border-[3px] border-white shadow-lg flex items-center justify-center ${
                    isOriginActive ? 'bg-blue-600' : 'bg-pink-600'
                  }`}
                >
                  <div className="w-3 h-3 rounded-full bg-white" />
                </div>
                <div className="w-[2.5px] h-3.5 bg-white shadow-xs" />
                <div className="w-2 h-2 rounded-full bg-zinc-900 -mt-0.5" />
              </div>
            </div>

            {/* Botón flotante para ubicar automáticamente por GPS (solo en Origen) */}
            {isOriginActive && (
            <button
              type="button"
              onClick={() => handleLocateOriginByGPS(true)}
              disabled={isLocatingOrigin}
              title="Ubicarme por GPS"
              className="absolute bottom-4 right-4 z-[500] px-3.5 py-2.5 rounded-full bg-white hover:bg-slate-50 border border-slate-200 shadow-lg flex items-center gap-1.5 text-xs font-extrabold text-slate-800 cursor-pointer"
            >
              {isLocatingOrigin ? (
                <Loader2 size={16} className="animate-spin text-blue-600" />
              ) : (
                <Crosshair size={16} className="text-blue-600" />
              )}
              <span>Mi ubicación GPS</span>
            </button>
            )}
          </div>

          <div className="p-4 bg-white border-t border-slate-200 space-y-3 z-20">
            <div className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
              <MapPin
                size={18}
                className={isOriginActive ? 'text-blue-600 shrink-0 mt-0.5' : 'text-pink-600 shrink-0 mt-0.5'}
              />
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black uppercase text-slate-400 block">
                  {isOriginActive ? 'Dirección de origen' : 'Dirección de destino'}
                </span>
                <p className="text-xs font-bold text-slate-900 leading-snug">
                  {isResolvingPicker ? 'Obteniendo calle y sector...' : pickerAddress}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmMapPicker}
              className={`w-full py-3.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-lg cursor-pointer transition-colors ${
                isOriginActive
                  ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/25'
                  : 'bg-pink-600 hover:bg-pink-700 shadow-pink-600/25'
              }`}
            >
              {isOriginActive ? 'Confirmar Origen' : 'Confirmar Destino'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

