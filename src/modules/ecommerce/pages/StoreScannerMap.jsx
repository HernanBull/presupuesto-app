import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap, Circle, useMapEvents } from 'react-leaflet';
import MapSettingsModal from '../components/MapSettingsModal';
import OfflineMapModal from '../components/OfflineMapModal';
import { autoCacheZoneIfNeeded } from '../utils/offlineMapService';
import { buildWhatsAppUrl } from '../utils/whatsappHelper';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  Search,
  Settings,
  Crosshair,
  X,
  Store,
  Navigation,
  ShoppingBag,
  MapPin,
  ArrowLeft,
  MessageCircle,
  ChevronUp,
  ChevronDown,
  HardDrive,
  Sun,
  Moon,
  Zap,
  Clock
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import { renderToStaticMarkup } from 'react-dom/server';

// Fix for default Leaflet markers not showing in React
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Resolver URLs de imágenes (Supabase Storage / local)
const resolveImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) return url;
  return `https://axonmarket-api.onrender.com${url}`;
};

// Evaluar si una tienda está abierta o cerrada en vivo según scheduleProfile
const checkIfStoreIsOpen = (scheduleProfile) => {
  if (!scheduleProfile) return { isOpen: true, label: 'Abierto' };
  if (scheduleProfile.scheduleActive === false) return { isOpen: true, label: 'Abierto' };

  const now = new Date();
  const dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const currentDay = dayNames[now.getDay()];

  const workDays = scheduleProfile.workDays || {};
  if (workDays[currentDay] === false) {
    return { isOpen: false, label: 'Cerrado hoy' };
  }

  const openTime = scheduleProfile.openTime || '08:00';
  const closeTime = scheduleProfile.closeTime || '18:00';

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [openH, openM] = (openTime || '08:00').split(':').map(Number);
  const [closeH, closeM] = (closeTime || '18:00').split(':').map(Number);

  const openMinutes = openH * 60 + (openM || 0);
  const closeMinutes = closeH * 60 + (closeM || 0);

  if (currentMinutes >= openMinutes && currentMinutes <= closeMinutes) {
    return { isOpen: true, label: `Abierto · Cierra a las ${closeTime}` };
  } else {
    return { isOpen: false, label: `Cerrado · Abre a las ${openTime}` };
  }
};

// Haversine distance formula (returns distance in meters)
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const p1 = lat1 * Math.PI / 180;
  const p2 = lat2 * Math.PI / 180;
  const dp = (lat2 - lat1) * Math.PI / 180;
  const dl = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) *
    Math.sin(dl / 2) * Math.sin(dl / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Component to dynamically change map view
function ChangeView({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom);
    }
  }, [center, zoom, map]);
  return null;
}

// Controller to fly to target coordinates smoothly
function MapFlyController({ targetLocation }) {
  const map = useMap();
  useEffect(() => {
    if (targetLocation) {
      map.flyTo([targetLocation.lat, targetLocation.lng], 16, { duration: 1.0 });
    }
  }, [targetLocation, map]);
  return null;
}

// Component to listen to map drag/pan events
function MapEventsHandler({ setMapCenter, setIsMapMoved }) {
  const map = useMapEvents({
    moveend: () => {
      setMapCenter(map.getCenter());
      setIsMapMoved(true);
    },
  });
  return null;
}

// Icono elegante GPS para la ubicación del usuario (Punto azul estático con halo suave, cero bucles de animación)
const userLocationMarkerIcon = new L.DivIcon({
  className: 'custom-user-gps-pin',
  html: renderToStaticMarkup(
    <div className="relative flex items-center justify-center">
      <div className="w-3.5 h-3.5 rounded-full bg-blue-500 border-2 border-white shadow-md z-10"></div>
      <div className="absolute w-6 h-6 rounded-full bg-blue-500/25 border border-blue-400/40 pointer-events-none"></div>
    </div>
  ),
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

// Pin estilo chincheta limpia (Verde = Abierto, Rojo = Cerrado)
const createStoreMarkerIcon = (isSelected, store) => {
  const logo = resolveImageUrl(store.logoUrl);
  const open = store.isOpen !== false;
  const colorClasses = open
    ? (isSelected ? 'bg-emerald-600 ring-4 ring-emerald-400/45 border-2 border-white' : 'bg-emerald-500 border-2 border-white')
    : (isSelected ? 'bg-red-700 ring-4 ring-red-400/45 border-2 border-white' : 'bg-red-600 border-2 border-white');
  return new L.DivIcon({
    className: 'custom-store-pin',
    html: renderToStaticMarkup(
      <div className={`relative flex flex-col items-center cursor-pointer transition-transform ${isSelected ? 'scale-120 z-50' : 'hover:scale-110'}`}>
        <div className={`w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all ${colorClasses}`}>
          {logo ? (
            <img src={logo} alt="" className="w-full h-full object-cover rounded-full bg-white p-[1px]" />
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/>
              <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
              <path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/>
              <path d="M2 7h20"/>
            </svg>
          )}
        </div>
        <div className="w-[2px] h-2.5 bg-white shadow-xs" />
        <div className="w-1.5 h-1.5 rounded-full bg-zinc-900 -mt-0.5 shadow-xs" />
      </div>
    ),
    iconSize: [32, 44],
    iconAnchor: [16, 44],
    popupAnchor: [0, -42]
  });
};

const getCachedMapLocation = () => {
  try {
    const raw = localStorage.getItem('axon_map_last_location');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 2 && Number.isFinite(parsed[0]) && Number.isFinite(parsed[1])) {
      return parsed;
    }
  } catch {}
  return null;
};

export default function StoreScannerMap() {
  const navigate = useNavigate();
  const initialCachedLocation = useRef(getCachedMapLocation());
  const [userLocation, setUserLocation] = useState(() => initialCachedLocation.current);
  const [activeSearchLocation, setActiveSearchLocation] = useState(() =>
    initialCachedLocation.current ? { lat: initialCachedLocation.current[0], lng: initialCachedLocation.current[1] } : null
  );
  const [mapCenter, setMapCenter] = useState(() =>
    initialCachedLocation.current ? { lat: initialCachedLocation.current[0], lng: initialCachedLocation.current[1] } : null
  );
  const [targetMapLocation, setTargetMapLocation] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isMapMoved, setIsMapMoved] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isOfflineModalOpen, setIsOfflineModalOpen] = useState(false);
  const [mapTheme, setMapTheme] = useState(() => localStorage.getItem('axon_map_theme') || 'light');

  const handleExitMap = () => {
    // Si viene navegando desde la vitrina o explorador, volver atrás; sino ir al feed de comercios
    if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate('/explorar');
    }
  };

  // Snap Points del Bottom Sheet: 'collapsed' (105px), 'half' (52vh), 'expanded' (88vh)
  const [sheetSnap, setSheetSnap] = useState('collapsed');
  const touchStartY = useRef(null);

  const [scanRadius, setScanRadius] = useState(1000);
  const [stores, setStores] = useState([]);
  const [allCatalogStores, setAllCatalogStores] = useState([]);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selectedStore, setSelectedStore] = useState(null);
  const [previewStore, setPreviewStore] = useState(null);
  const [showFullSchedule, setShowFullSchedule] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [autoCacheStatus, setAutoCacheStatus] = useState(null);

  // Coordenadas fallback (Cagua, Estado Aragua, Venezuela)
  const defaultLocation = [10.1864, -67.4594];

  const triggerAutoCache = async (lat, lng) => {
    try {
      const res = await autoCacheZoneIfNeeded(lat, lng, (prog) => {
        setAutoCacheStatus({ done: false, percent: prog.percent });
      });
      if (res) {
        if (res.alreadyCached) {
          setAutoCacheStatus(null);
        } else {
          setAutoCacheStatus({ done: true, percent: 100 });
          setTimeout(() => setAutoCacheStatus(null), 3500);
        }
      }
    } catch (err) {
      console.warn("Auto-cache background error:", err);
      setAutoCacheStatus(null);
    }
  };

  useEffect(() => {
    const applyLocation = (coords) => {
      setUserLocation(coords);
      setMapCenter({ lat: coords[0], lng: coords[1] });
      setActiveSearchLocation({ lat: coords[0], lng: coords[1] });
      setIsScanning(false);
      try {
        localStorage.setItem('axon_map_last_location', JSON.stringify(coords));
      } catch {}
      triggerAutoCache(coords[0], coords[1]);
    };

    // 1. Obtener ubicación GPS una sola vez al montar y descargar mapa en caché local automáticamente
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          applyLocation([position.coords.latitude, position.coords.longitude]);
        },
        (error) => {
          console.warn("GPS no disponible o denegado (modo escáner activo):", error.message);
          applyLocation(initialCachedLocation.current || defaultLocation);
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      applyLocation(initialCachedLocation.current || defaultLocation);
    }
  }, []);

  // 2. Re-consultar cuando cambie el radio (solo si el usuario ya ha iniciado una búsqueda)
  useEffect(() => {
    if (hasScanned) {
      if (activeSearchLocation) {
        fetchStores([activeSearchLocation.lat, activeSearchLocation.lng]);
      } else if (mapCenter) {
        fetchStores([mapCenter.lat, mapCenter.lng]);
      }
    }
  }, [scanRadius]);

  const normalizeMapStores = (data, refLocation = null) => {
    const mapped = (data || []).map(store => {
      const lat = store.latitude || store.config?.location?.lat || store.config?.expediente?.gps?.lat;
      const lng = store.longitude || store.config?.location?.lng || store.config?.expediente?.gps?.lng;
      const logoUrl = store.config?.logoUrl || store.config?.storefront?.logoUrl || null;
      const coverUrl = store.config?.coverUrl || store.config?.heroUrl || store.config?.storefront?.heroUrl || null;
      const category = store.config?.business_type || 'Comercio';
      const address = store.map_address || store.config?.address || store.config?.location?.address || 'Ubicación física disponible';
      const phone = store.config?.expediente?.whatsapp || store.config?.contact?.phone || store.config?.paymentProfile?.pmPhone || '';
      const schedule = store.config?.scheduleProfile || null;
      const status = checkIfStoreIsOpen(schedule);
      const hasEnminutosAlliance = Boolean(store.config?.has_enminutos_alliance || store.config?.hasEnminutosAlliance);

      const normalized = {
        ...store,
        latitude: (lat !== undefined && lat !== null && !isNaN(Number(lat))) ? Number(lat) : null,
        longitude: (lng !== undefined && lng !== null && !isNaN(Number(lng))) ? Number(lng) : null,
        logoUrl,
        coverUrl,
        category,
        address,
        phone,
        hasEnminutosAlliance,
        isOpen: status.isOpen,
        scheduleLabel: status.label,
        scheduleProfile: schedule,
        slug: store.store_slug || store.id
      };

      if (refLocation && refLocation.length === 2 && normalized.latitude !== null && normalized.longitude !== null) {
        const dist = calculateDistance(refLocation[0], refLocation[1], normalized.latitude, normalized.longitude);
        normalized.distanceToUser = dist;
        normalized.distanceKm = (dist / 1000).toFixed(1);
      }

      return normalized;
    }).filter(s => s.latitude !== null && s.longitude !== null);

    return mapped;
  };

  // Cargar catálogo silencioso para que el buscador funcione en todo momento sin escanear la zona automáticamente
  useEffect(() => {
    const loadCatalog = async () => {
      try {
        const { data, error } = await supabase
          .from('workspaces')
          .select('*');
        if (!error && data) {
          setAllCatalogStores(normalizeMapStores(data, userLocation));
        }
      } catch {}
    };
    loadCatalog();
  }, [userLocation]);

  const fetchStores = async (location) => {
    try {
      setIsScanning(true);
      setHasScanned(true);
      const { data, error } = await supabase
        .from('workspaces')
        .select('*');

      if (error) throw error;

      let finalStores = normalizeMapStores(data, location);

      if (location && location.length === 2) {
        finalStores = finalStores.filter(store => (store.distanceToUser ?? Infinity) <= scanRadius);
        // Ordenar comercios del más cercano al más lejano
        finalStores.sort((a, b) => (a.distanceToUser || 0) - (b.distanceToUser || 0));
      }

      setStores(finalStores);
      setIsScanning(false);

    } catch (error) {
      console.error("Error fetching stores for map:", error);
      setIsScanning(false);
    }
  };

  const centerOnUser = () => {
    if (userLocation) {
      setTargetMapLocation({ lat: userLocation[0], lng: userLocation[1], ts: Date.now() });
      setIsMapMoved(false);
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coords = [position.coords.latitude, position.coords.longitude];
          setUserLocation(coords);
          setMapCenter({ lat: coords[0], lng: coords[1] });
          setActiveSearchLocation({ lat: coords[0], lng: coords[1] });
          setTargetMapLocation({ lat: coords[0], lng: coords[1], ts: Date.now() });
          fetchStores(coords);
          setIsMapMoved(false);
        },
        (err) => {
          console.warn("Geolocation error in centerOnUser:", err);
          if (userLocation) {
            setTargetMapLocation({ lat: userLocation[0], lng: userLocation[1], ts: Date.now() });
          }
        },
        { enableHighAccuracy: true }
      );
    }
  };

  // Coincidencias globales del buscador (nombre, slug, categoría o dirección)
  const searchMatches = React.useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return [];
    const source = allCatalogStores.length > 0 ? allCatalogStores : stores;
    return source.filter(store =>
      store.name?.toLowerCase().includes(term) ||
      store.slug?.toLowerCase().includes(term) ||
      store.category?.toLowerCase().includes(term) ||
      store.address?.toLowerCase().includes(term)
    );
  }, [searchTerm, allCatalogStores, stores]);

  const handleSelectSearchedStore = (store) => {
    if (!store) return;
    setSelectedStore(null);
    setPreviewStore(store);
    setHasScanned(true);
    setTargetMapLocation({ lat: store.latitude, lng: store.longitude, ts: Date.now() });
    setSearchTerm(store.name || '');
    setIsSearchFocused(false);
    setSheetSnap('half');
  };

  // Pines visibles en el mapa: si hay búsqueda activa o tienda seleccionada, mostrarlos también
  const displayedStores = React.useMemo(() => {
    if (searchTerm.trim()) {
      return searchMatches;
    }
    const active = previewStore || selectedStore;
    if (active && !stores.some(s => s.id === active.id)) {
      return [active, ...stores];
    }
    return stores;
  }, [searchTerm, searchMatches, stores, selectedStore, previewStore]);

  // Gestos táctiles nativos ultra-ligeros (Cero Lag)
  const handleTouchStart = (e) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    if (touchStartY.current === null) return;
    const diff = e.changedTouches[0].clientY - touchStartY.current;
    touchStartY.current = null;

    if (diff < -35) {
      // Swipe UP
      setSheetSnap(prev => (prev === 'collapsed' ? 'half' : 'expanded'));
    } else if (diff > 35) {
      // Swipe DOWN
      setSheetSnap(prev => (prev === 'expanded' ? 'half' : 'collapsed'));
    }
  };

  const toggleSheetSnap = () => {
    if (sheetSnap === 'collapsed') setSheetSnap('half');
    else if (sheetSnap === 'half') setSheetSnap('expanded');
    else setSheetSnap('collapsed');
  };

  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden font-sans">

      {/* MAP LAYER */}
      <div className="absolute inset-0 z-0">
        {userLocation && (
          <MapContainer
            center={userLocation}
            zoom={14}
            style={{ height: '100%', width: '100%' }}
            zoomControl={false}
            preferCanvas={true}
            keepBuffer={3}
            fadeAnimation={false}
          >
            <ChangeView center={userLocation} zoom={14} />
            <MapFlyController targetLocation={targetMapLocation} />

            {/* Mapa OpenStreetMap con selector dinámico de Modo Claro / Modo Oscuro */}
            <TileLayer
              key={mapTheme}
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              className={mapTheme === 'dark' ? "dark-map-tiles" : "light-map-tiles"}
            />

            {/* Marcador GPS discreto del usuario (Punto azul pulsante) */}
            <Marker
              position={userLocation}
              icon={userLocationMarkerIcon}
              zIndexOffset={1000}
            />

            {/* Círculo de radio de búsqueda (se dibuja únicamente cuando el usuario escanea) */}
            {hasScanned && activeSearchLocation && (
              <Circle
                center={{ lat: activeSearchLocation.lat, lng: activeSearchLocation.lng }}
                radius={scanRadius}
                pathOptions={{ color: '#10b981', fillColor: '#10b981', fillOpacity: 0.1, weight: 1.8, dashArray: '4, 4' }}
              />
            )}

            {/* User Location Event Handler */}
            <MapEventsHandler setMapCenter={setMapCenter} setIsMapMoved={setIsMapMoved} />

            {/* Store Pins interactivos (seleccionan directo en el diseño compacto del Bottom Sheet) */}
            {displayedStores.map((store) => (
              <Marker
                key={store.id}
                position={[store.latitude, store.longitude]}
                icon={createStoreMarkerIcon(previewStore?.id === store.id, store)}
                eventHandlers={{
                  click: () => {
                    setSelectedStore(null);
                    setPreviewStore(store);
                    setHasScanned(true);
                    setTargetMapLocation({ lat: store.latitude, lng: store.longitude });
                    if (sheetSnap === 'collapsed') setSheetSnap('half');
                  },
                }}
              />
            ))}
          </MapContainer>
        )}

        {/* Loader visual únicamente la primera vez mientras se inicializa el GPS */}
        {!userLocation && (
          <div className="absolute inset-0 z-20 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center select-none">
            <div className="w-14 h-14 rounded-2xl bg-white/10 border border-orange-500/40 flex items-center justify-center mb-4 shadow-xl">
              <MapPin size={26} className="text-orange-500" />
            </div>
            <h3 className="text-white font-black text-base mb-1">Preparando Mapa de Comercios</h3>
            <p className="text-slate-400 text-xs max-w-xs">Guardando tu zona para acceso instantáneo...</p>
          </div>
        )}

        {/* Fixed Central Pin Overlay (solo visible cuando el mapa ya cargó, está libre y el panel cerrado) */}
        {userLocation && sheetSnap === 'collapsed' && !selectedStore && !isScanning && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-[50]">
          <div className="relative flex flex-col items-center -translate-y-1/2 pointer-events-none drop-shadow-md">
            <div className="w-8 h-8 rounded-full bg-purple-500 border-2 border-white shadow-lg flex items-center justify-center">
              <div className="w-3 h-3 rounded-full bg-white shadow-2xs" />
            </div>
            <div className="w-[2.5px] h-3 bg-white shadow-xs" />
            <div className="w-2 h-2 rounded-full bg-zinc-900 -mt-0.5 shadow-xs" />
          </div>
        </div>
        )}
      </div>

      {/* TOP FLOATING HEADER (BUSCADOR REACTIVO SÓLIDO) */}
      <div className="absolute top-0 left-0 right-0 z-[70] p-4 safe-area-pt">
        <div className="flex gap-2 items-center max-w-4xl mx-auto">
          <button
            onClick={handleExitMap}
            className="flex-shrink-0 px-3.5 h-11 bg-white hover:bg-zinc-50 rounded-2xl flex items-center gap-2 text-zinc-800 border border-zinc-200 shadow-md text-xs font-bold transition-all cursor-pointer"
            title="Volver a los comercios"
          >
            <ArrowLeft size={16} />
            <span className="hidden sm:inline">Comercios</span>
          </button>

          <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 bg-white/90 backdrop-blur-md rounded-2xl border border-zinc-200 text-xs font-bold text-zinc-700 shadow-sm shrink-0">
            <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span>
            Modo Escáner
          </span>

          <div className="flex-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search size={18} className="text-zinc-500" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setTimeout(() => setIsSearchFocused(false), 180)}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setIsSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchMatches.length > 0) {
                  e.preventDefault();
                  handleSelectSearchedStore(searchMatches[0]);
                }
              }}
              placeholder="Buscar tiendas o categorías..."
              className="w-full bg-white border border-zinc-200 rounded-2xl py-3 pl-10 pr-9 text-zinc-800 text-sm focus:outline-none focus:border-orange-500 shadow-md placeholder:text-zinc-400 font-medium"
            />
            {searchTerm && (
              <button
                onClick={() => {
                  setSearchTerm('');
                  setIsSearchFocused(false);
                }}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X size={16} />
              </button>
            )}

            {/* Desplegable de resultados en vivo para ubicar y marcar en el mapa */}
            {isSearchFocused && searchTerm.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden max-h-64 overflow-y-auto z-50">
                {searchMatches.length === 0 ? (
                  <div className="p-4 text-center text-xs font-semibold text-zinc-500">
                    No se encontraron comercios para "{searchTerm}"
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {searchMatches.slice(0, 8).map((store) => (
                      <button
                        key={store.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectSearchedStore(store);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-orange-50/60 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200 overflow-hidden flex items-center justify-center shrink-0">
                            {store.logoUrl ? (
                              <img src={resolveImageUrl(store.logoUrl)} alt={store.name} className="w-full h-full object-cover" />
                            ) : (
                              <Store size={16} className="text-orange-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-black text-zinc-900 truncate">{store.name}</p>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                                  store.isOpen
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-red-50 text-red-700 border border-red-200'
                                }`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${store.isOpen ? 'bg-emerald-500' : 'bg-red-600'}`} />
                                {store.isOpen ? 'Abierto' : 'Cerrado'}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {store.scheduleLabel || store.category} · {store.address}
                            </p>
                          </div>
                        </div>
                        {store.distanceKm && (
                          <span className="text-[10px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full shrink-0">
                            {store.distanceKm} km
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Indicador de autoguardado de mapa en caché local (Estilo blanco y anaranjado de alta visibilidad) */}
      {autoCacheStatus && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[70] pointer-events-none">
          <div className="bg-white border-2 border-orange-500 text-slate-900 text-xs font-black px-4 py-2 rounded-2xl shadow-2xl flex items-center gap-2.5">
            {autoCacheStatus.done ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                <span className="text-slate-800 font-extrabold">Mapa descargado y guardado en tu teléfono (0 datos)</span>
              </>
            ) : (
              <>
                <div className="w-3.5 h-3.5 rounded-full border-2 border-orange-500 border-t-transparent animate-spin shrink-0"></div>
                <span className="text-orange-950 font-black">Descargando mapa local ({autoCacheStatus.percent}%)...</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Botón Buscar en esta Zona (oculto mientras se usa la barra de búsqueda) */}
      {(!hasScanned || isMapMoved) && !(isSearchFocused || searchTerm.trim().length > 0) && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[60] flex justify-center w-full pointer-events-auto">
          <button
            onClick={() => {
              setIsMapMoved(false);
              const target = mapCenter || (userLocation ? { lat: userLocation[0], lng: userLocation[1] } : null);
              if (target) {
                setActiveSearchLocation(target);
                fetchStores([target.lat, target.lng]);
              }
            }}
            className={`px-5 py-2.5 backdrop-blur-md font-extrabold text-xs uppercase tracking-wider rounded-full shadow-lg flex items-center gap-2 transition-all cursor-pointer active:scale-95 ${
              mapTheme === 'dark'
                ? 'bg-white/20 hover:bg-white/30 text-white border border-white/35'
                : 'bg-zinc-900/60 hover:bg-zinc-900/75 text-white border border-white/30'
            }`}
          >
            <Search size={14} className="text-white" /> Buscar en esta zona
          </button>
        </div>
      )}

      {/* FLOATING ACTION BUTTONS: GPS, MODO CLARO/OSCURO Y DESCARGA OFFLINE */}
      <div className="absolute top-20 right-4 z-40 flex flex-col gap-2">
        <button
          onClick={centerOnUser}
          className="w-11 h-11 bg-white rounded-2xl flex items-center justify-center text-zinc-700 border border-zinc-200 shadow-md hover:bg-zinc-50 transition-all cursor-pointer"
          title="Centrar en mi ubicación"
        >
          <Crosshair size={20} className="text-orange-500" />
        </button>

        <button
          onClick={() => {
            const nextTheme = mapTheme === 'dark' ? 'light' : 'dark';
            setMapTheme(nextTheme);
            localStorage.setItem('axon_map_theme', nextTheme);
          }}
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-md transition-all border cursor-pointer ${mapTheme === 'dark'
              ? 'bg-zinc-900 text-orange-500 border-zinc-800 hover:bg-zinc-800'
              : 'bg-white text-zinc-800 border-zinc-200 hover:bg-zinc-50'
            }`}
          title={mapTheme === 'dark' ? "Cambiar a Modo Claro (Día)" : "Cambiar a Modo Oscuro (Noche)"}
        >
          {mapTheme === 'dark' ? <Sun size={20} className="text-orange-500" /> : <Moon size={20} className="text-indigo-600" />}
        </button>

        <button
          onClick={() => setIsOfflineModalOpen(true)}
          className="w-11 h-11 bg-zinc-900 rounded-2xl flex items-center justify-center text-orange-500 border border-zinc-800 shadow-md hover:bg-zinc-800 transition-all cursor-pointer"
          title="Descargar mapa offline en teléfono (Cero datos)"
        >
          <HardDrive size={18} />
        </button>
      </div>

      <MapSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        scanRadius={scanRadius}
        setScanRadius={setScanRadius}
      />

      <OfflineMapModal
        isOpen={isOfflineModalOpen}
        onClose={() => setIsOfflineModalOpen(false)}
        currentCenter={mapCenter || (userLocation ? { lat: userLocation[0], lng: userLocation[1] } : null)}
      />

      {/* BOTTOM SHEET DESLIZABLE NATIVO ULTRA FLUIDO (CERO LAG, CERO ANIMACIONES PESADAS) */}
      <div className="absolute bottom-0 left-0 right-0 z-50 flex flex-col pointer-events-none">
        <div className="relative pointer-events-auto w-full">
          <div
            className={`bg-white rounded-t-[2rem] border-t border-zinc-200 shadow-[0_-12px_45px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col w-full ${sheetSnap === 'expanded' ? 'h-[86vh]' : sheetSnap === 'half' ? 'max-h-[58vh] h-auto' : 'h-[98px]'
              }`}
          >
            {/* Barra superior de arrastre táctil (Drag Handle) con listeners nativos */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onClick={toggleSheetSnap}
              className="w-full flex flex-col items-center pt-3 pb-1 cursor-pointer select-none"
              title="Desliza hacia arriba o abajo"
            >
              <div className="w-12 h-1.5 bg-zinc-300 rounded-full"></div>
            </div>

            {/* CABECERA: TEXTO CON MÁXIMO ESPACIO PARA NO TRUNCAR NUNCA EN MÓVIL */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="px-5 pt-1 pb-3 flex items-center justify-between border-b border-zinc-100 gap-3 select-none"
            >
              <div
                onClick={toggleSheetSnap}
                className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-orange-500/10 flex items-center justify-center text-orange-500 flex-shrink-0">
                  <Store size={19} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-zinc-900 font-black text-sm sm:text-base leading-tight">
                    {!hasScanned
                      ? 'Explorar comercios'
                      : `${displayedStores.length} ${displayedStores.length === 1 ? 'comercio encontrado' : 'comercios encontrados'}`
                    }
                  </h3>
                  <p className="text-zinc-500 text-[11px] font-medium mt-0.5">
                    {!hasScanned
                      ? 'Toca para buscar en tu zona'
                      : (sheetSnap === 'collapsed' ? 'Toca para ver comercios' : `Radio de búsqueda: ${(scanRadius / 1000).toFixed(1)} km`)
                    }
                  </p>
                </div>
              </div>

              {/* Botón único de Ajustes de Radio a la derecha */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsSettingsOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-100 text-zinc-800 text-xs font-bold border border-zinc-200"
                  title="Ajustar radio de búsqueda"
                >
                  <Settings size={14} className="text-zinc-600" />
                  <span>{(scanRadius / 1000).toFixed(1)} km</span>
                </button>

                <button
                  type="button"
                  onClick={toggleSheetSnap}
                  className="w-8 h-8 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-600 flex items-center justify-center border border-zinc-200 transition-colors"
                  title={sheetSnap === 'expanded' ? 'Reducir' : 'Expandir'}
                >
                  {sheetSnap === 'expanded' ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                </button>

                <button
                  type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedStore(null);
                      setPreviewStore(null);
                      setSheetSnap('collapsed');
                    }}
                  className="w-8 h-8 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 flex items-center justify-center border border-zinc-200 shadow-xs transition-colors cursor-pointer active:scale-95"
                  title="Cerrar y ver mapa completo"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* CUERPO DEL BOTTOM SHEET CON SCROLL NATIVO ULTRA FLUIDO AISLADO EN GPU */}
            <div
              style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', transform: 'translateZ(0)' }}
              className={`px-5 pt-3 pb-8 flex-1 overflow-y-auto hide-scrollbar ${sheetSnap === 'collapsed' ? 'hidden' : 'block'}`}
            >
              <div>
                {/* CASO A: COMERCIO SELECCIONADO (FICHA COMPLETA DEL PERFIL) */}
                {selectedStore ? (
                  <div className="flex flex-col">
                    {/* Botón para regresar a la lista de comercios */}
                    <button
                      onClick={() => setSelectedStore(null)}
                      className="self-start mb-3 text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1.5 py-1.5 px-3 rounded-xl bg-orange-50 hover:bg-orange-100 transition-colors border border-orange-200/60"
                    >
                      <ArrowLeft size={14} />
                      <span>Ver todas las tiendas encontradas ({displayedStores.length})</span>
                    </button>

                    <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-sm">
                      {/* Portada HD de la tienda */}
                      <div className="relative h-44 sm:h-52 w-full bg-slate-900 overflow-hidden">
                        {selectedStore.coverUrl ? (
                          <img
                            src={resolveImageUrl(selectedStore.coverUrl)}
                            alt={selectedStore.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover object-center"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-r from-zinc-900 via-slate-800 to-zinc-900 flex items-center justify-center">
                            <Store size={36} className="text-zinc-700" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />

                        {/* Logotipo Circular Superpuesto */}
                        <div className="absolute -bottom-4 left-4 z-20">
                          <div className="w-16 h-16 rounded-2xl border-2 border-white shadow-lg bg-white overflow-hidden flex items-center justify-center">
                            {selectedStore.logoUrl ? (
                              <img
                                src={resolveImageUrl(selectedStore.logoUrl)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Store size={26} className="text-orange-500" />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Info del Comercio */}
                      <div className="pt-6 px-4 pb-4">
                        <div className="flex items-start justify-between gap-3 pl-18">
                          <h2 className="text-zinc-900 font-black text-xl leading-tight">
                            {selectedStore.name}
                          </h2>
                          <div className="text-right flex-shrink-0">
                            <span className="text-xs font-bold text-orange-700 bg-orange-50 border border-orange-200/60 px-2.5 py-1 rounded-lg flex items-center gap-1">
                              <Navigation size={12} className="text-orange-500" /> {selectedStore.distanceKm || '0.5'} km
                            </span>
                          </div>
                        </div>

                        {/* Fila de Etiquetas: Estado, Categoría y Alianza Delivery EM (sin duplicar) */}
                        <div className="flex items-center gap-1.5 flex-wrap mt-2 pl-18">
                          {/* Estado de Apertura */}
                          <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border ${selectedStore.isOpen
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-zinc-100 text-zinc-600 border-zinc-200'
                            }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${selectedStore.isOpen ? 'bg-emerald-500' : 'bg-zinc-400'}`}></span>
                            {selectedStore.isOpen ? 'Abierto' : 'Cerrado'}
                          </span>

                          {/* Categoría */}
                          {selectedStore.category && (
                            <span className="inline-flex items-center text-[11px] font-bold text-zinc-700 bg-zinc-100 px-2.5 py-0.5 rounded-lg border border-zinc-200">
                              {selectedStore.category}
                            </span>
                          )}

                          {/* Delivery EM en minutos (una sola vez) */}
                          {selectedStore.hasEnminutosAlliance && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10px] font-black shadow-xs shrink-0 select-none"
                              style={{ backgroundColor: '#09090b', color: '#ffffff', border: '1px solid #27272a' }}
                            >
                              <span style={{ color: '#ef4444', fontWeight: 900 }}>EM</span>
                              <Zap size={10} className="fill-yellow-400 text-yellow-400 -mx-0.5" />
                              <span style={{ color: '#ffffff', fontWeight: 800 }}>en minutos</span>
                            </span>
                          )}
                        </div>

                        {/* Horario detallado */}
                        {selectedStore.scheduleLabel && (
                          <p className="text-zinc-500 text-xs mt-1.5 font-medium pl-18">
                            {selectedStore.scheduleLabel}
                          </p>
                        )}

                        {selectedStore.address && (
                          <p className="text-zinc-600 text-xs mt-3 flex items-start gap-1.5 bg-zinc-50 p-2.5 rounded-xl border border-zinc-100">
                            <MapPin size={14} className="text-zinc-400 flex-shrink-0 mt-0.5" />
                            <span>{selectedStore.address}</span>
                          </p>
                        )}

                        {/* Botones de Acción */}
                        <div className="space-y-2 mt-4">
                          {/* Botón Principal: Visitar Tienda */}
                          <button
                            onClick={() => navigate(`/${selectedStore.slug}`)}
                            className="w-full bg-orange-500 hover:bg-orange-600 text-white font-black text-sm uppercase tracking-widest py-3.5 rounded-xl transition-all shadow-md shadow-orange-500/20 flex items-center justify-center gap-2"
                          >
                            <ShoppingBag size={18} />
                            <span>Visitar Tienda / Catálogo</span>
                          </button>

                          <div className="grid grid-cols-2 gap-2">
                            {/* Cómo llegar (Google Maps GPS) */}
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${selectedStore.latitude},${selectedStore.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-xs py-3 rounded-xl transition-colors flex items-center justify-center gap-2 text-center"
                            >
                              <Navigation size={14} className="text-orange-500" />
                              <span>Cómo Llegar (GPS)</span>
                            </a>

                            {/* WhatsApp o Centrar Mapa */}
                            {selectedStore.phone ? (
                              <a
                                href={buildWhatsAppUrl(selectedStore.phone, `Hola, vi tu tienda ${selectedStore.name} en AxonMarket y quisiera información.`)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-3 rounded-xl transition-colors flex items-center justify-center gap-2 text-center"
                              >
                                <MessageCircle size={14} />
                                <span>WhatsApp</span>
                              </a>
                            ) : (
                              <button
                                onClick={() => {
                                  setTargetMapLocation({ lat: selectedStore.latitude, lng: selectedStore.longitude });
                                }}
                                className="bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold text-xs py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                              >
                                <Crosshair size={14} />
                                <span>Centrar Mapa</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* CASO B: LISTA DE COMERCIOS ENCONTRADOS */
                  <div>
                    {!hasScanned ? (
                      <div className="py-8 px-4 flex flex-col items-center justify-center text-center">
                        <div className="w-14 h-14 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 mb-3.5 shadow-sm">
                          <Search size={26} />
                        </div>
                        <h4 className="text-zinc-900 font-extrabold text-base">Encuentra tiendas a tu alrededor</h4>
                        <p className="text-zinc-500 text-xs mt-1 max-w-xs leading-relaxed">
                          Explora comercios, promociones y catálogos en esta zona tocando el botón a continuación.
                        </p>

                        <button
                          onClick={() => {
                            const target = mapCenter || (userLocation ? { lat: userLocation[0], lng: userLocation[1] } : null);
                            if (target) {
                              setActiveSearchLocation(target);
                              fetchStores([target.lat, target.lng]);
                            }
                          }}
                          className="mt-4 px-6 py-3 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2"
                        >
                          <Search size={15} />
                          <span>Buscar en esta zona</span>
                        </button>

                        <button
                          onClick={() => setIsOfflineModalOpen(true)}
                          className="mt-3.5 text-zinc-500 hover:text-zinc-800 text-xs font-bold flex items-center gap-1.5 transition-colors py-1.5 px-3 rounded-lg hover:bg-zinc-100"
                        >
                          <HardDrive size={13} className="text-orange-500" />
                          <span>Guardar mapa offline (Ahorra memoria y datos)</span>
                        </button>
                      </div>
                    ) : isScanning ? (
                      <div className="flex flex-col items-center justify-center py-6">
                        <div className="w-10 h-10 rounded-full border-4 border-zinc-200 border-t-orange-500 animate-spin mb-3"></div>
                        <p className="text-zinc-900 font-bold text-base">Escaneando zona...</p>
                        <p className="text-zinc-500 text-xs mt-0.5">Buscando comercios cercanos a tu ubicación</p>
                      </div>
                    ) : displayedStores.length > 0 ? (
                      <div className="space-y-3 pt-1">
                        {/* 1. Carrusel horizontal de cuadros con el logo de cada comercio */}
                        <div className="flex items-start gap-3 overflow-x-auto pb-1 hide-scrollbar">
                          {displayedStores.map((store, idx) => {
                            const pastelBgs = [
                              'bg-emerald-50 border-emerald-200/80',
                              'bg-rose-50 border-rose-200/80',
                              'bg-amber-50 border-amber-200/80',
                              'bg-sky-50 border-sky-200/80',
                            ];
                            const isChosen = previewStore?.id === store.id;
                            const cardTone = isChosen
                              ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/30'
                              : pastelBgs[idx % pastelBgs.length];
                            return (
                              <button
                                key={store.id}
                                type="button"
                                onClick={() => {
                                  setPreviewStore(store);
                                  setShowFullSchedule(false);
                                  setTargetMapLocation({ lat: store.latitude, lng: store.longitude });
                                }}
                                className="w-[78px] shrink-0 flex flex-col items-center text-center group cursor-pointer active:scale-95 transition-transform focus:outline-none"
                                title={`Seleccionar ${store.name}`}
                              >
                                <div className={`w-[72px] h-[72px] rounded-2xl border p-1.5 shadow-xs group-hover:shadow-md transition-all relative flex items-center justify-center overflow-hidden ${cardTone}`}>
                                  {store.logoUrl ? (
                                    <img
                                      src={resolveImageUrl(store.logoUrl)}
                                      alt={store.name}
                                      loading="lazy"
                                      decoding="async"
                                      className="w-full h-full object-cover rounded-xl bg-white"
                                    />
                                  ) : (
                                    <div className="w-full h-full rounded-xl bg-white flex items-center justify-center">
                                      <Store size={24} className="text-orange-500" />
                                    </div>
                                  )}
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full absolute top-1.5 right-1.5 ring-2 ring-white ${
                                      store.isOpen ? 'bg-emerald-500' : 'bg-red-600'
                                    }`}
                                  />
                                </div>
                                <span className={`mt-1.5 text-[11px] font-extrabold leading-tight line-clamp-1 w-full transition-colors ${isChosen ? 'text-orange-600' : 'text-zinc-900'}`}>
                                  {store.name}
                                </span>
                                <span className="text-[10px] font-bold text-zinc-500">
                                  {store.distanceKm} km
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* 2. Estado (Verde=Abierto / Rojo=Cerrado), Horario y Ubicación del comercio */}
                        {previewStore && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black border ${
                                    previewStore.isOpen
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-red-50 text-red-700 border-red-200'
                                  }`}
                                >
                                  <span className={`w-2 h-2 rounded-full ${previewStore.isOpen ? 'bg-emerald-500' : 'bg-red-600'}`} />
                                  {previewStore.isOpen ? 'Abierto' : 'Cerrado'}
                                </span>
                                {previewStore.scheduleLabel && (
                                  <span className="text-[11px] font-semibold text-zinc-600 truncate">
                                    {previewStore.scheduleLabel}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowFullSchedule((prev) => !prev)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-orange-500 text-[10px] font-extrabold cursor-pointer transition-colors shrink-0"
                              >
                                <Clock size={11} />
                                <span>{showFullSchedule ? 'Ocultar horario' : 'Ver horario'}</span>
                              </button>
                            </div>

                            {showFullSchedule && (
                              <div className="bg-zinc-50 border border-zinc-200/80 rounded-2xl p-2.5 space-y-1 text-[11px]">
                                {[
                                  { key: 'lunes', label: 'Lunes' },
                                  { key: 'martes', label: 'Martes' },
                                  { key: 'miercoles', label: 'Miércoles' },
                                  { key: 'jueves', label: 'Jueves' },
                                  { key: 'viernes', label: 'Viernes' },
                                  { key: 'sabado', label: 'Sábado' },
                                  { key: 'domingo', label: 'Domingo' },
                                ].map((d, idx) => {
                                  const todayKeys = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
                                  const isToday = todayKeys[new Date().getDay()] === d.key;
                                  const sp = previewStore.scheduleProfile;
                                  const dayOpen = !sp || sp.scheduleActive === false || sp.workDays?.[d.key] !== false;
                                  const openT = sp?.openTime || '08:00';
                                  const closeT = sp?.closeTime || '18:00';
                                  return (
                                    <div
                                      key={d.key}
                                      className={`flex items-center justify-between px-2 py-1 rounded-lg ${
                                        isToday ? 'bg-orange-50 text-orange-700 font-extrabold border border-orange-200/70' : 'text-zinc-600 font-medium'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5">
                                        {d.label}
                                        {isToday && (
                                          <span className="px-1.5 py-0.2 rounded bg-orange-500 text-white text-[9px] font-black">HOY</span>
                                        )}
                                      </span>
                                      <span className={dayOpen ? 'font-bold text-zinc-900' : 'text-orange-500 font-bold'}>
                                        {dayOpen ? `${openT} - ${closeT}` : 'Cerrado'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        <div className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                          previewStore
                            ? 'bg-zinc-50 border-zinc-200 text-zinc-700'
                            : 'bg-zinc-100/80 border-zinc-200/70 text-zinc-400'
                        }`}>
                          <MapPin size={15} className={previewStore ? 'text-orange-500 shrink-0' : 'text-zinc-400 shrink-0'} />
                          <span className="truncate">
                            {previewStore
                              ? `${previewStore.name} · ${previewStore.address || 'Ubicación verificada'}`
                              : 'Selecciona un comercio arriba para ver su ubicación'}
                          </span>
                        </div>

                        {/* 3. Botones de Acción: Ubicación GPS / Google Maps + Visitar Vitrina (en gris hasta seleccionar) */}
                        {previewStore ? (
                          <div className="grid grid-cols-2 gap-2.5">
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${previewStore.latitude},${previewStore.longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-xs py-3 px-3 rounded-full flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 text-center"
                            >
                              <Navigation size={14} className="text-orange-500" />
                              <span>Ubicación GPS</span>
                            </a>

                            <button
                              type="button"
                              onClick={() => navigate(`/${previewStore.slug}`)}
                              className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-3 px-3 rounded-full flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 transition-all active:scale-95 cursor-pointer"
                            >
                              <ShoppingBag size={14} />
                              <span>Ir a Vitrina</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="w-full bg-zinc-200 text-zinc-500 font-bold text-xs py-3 px-4 rounded-full cursor-not-allowed flex items-center justify-center gap-2"
                          >
                            <MapPin size={14} />
                            <span>Selecciona un comercio para continuar</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-6 text-center">
                        <Store size={36} className="text-zinc-400 mb-2" />
                        <p className="text-zinc-800 font-bold text-base">No hay comercios en este radio</p>
                        <p className="text-zinc-500 text-xs mt-1 max-w-xs">
                          Intenta ampliar la distancia en los ajustes del mapa o moverte a otra zona.
                        </p>
                        <button
                          onClick={() => setIsSettingsOpen(true)}
                          className="mt-3.5 px-4 py-2 bg-orange-500 text-white font-bold text-xs rounded-xl shadow-sm hover:bg-orange-600 transition-colors"
                        >
                          Ajustar Radio de Búsqueda
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .leaflet-container {
          z-index: 10;
          background: ${mapTheme === 'dark' ? '#0f172a' : '#f1f5f9'};
        }
        .dark-map-tiles {
          filter: invert(100%) hue-rotate(180deg) brightness(85%) contrast(90%);
          transform: translate3d(0, 0, 0);
          will-change: transform;
        }
        .light-map-tiles {
          filter: brightness(98%) contrast(102%);
          transform: translate3d(0, 0, 0);
          will-change: transform;
        }
        .custom-user-gps-pin {
          background: transparent !important;
          border: none !important;
        }
        .custom-store-pin {
          background: transparent !important;
          border: none !important;
        }
        .custom-store-popup .leaflet-popup-content-wrapper {
          background: white;
          border-radius: 1rem;
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.3);
          padding: 0;
          border: 1px solid rgba(0, 0, 0, 0.08);
          overflow: hidden;
        }
        .custom-store-popup .leaflet-popup-content {
          margin: 0;
          line-height: 1.4;
        }
        .custom-store-popup .leaflet-popup-tip {
          background: white;
        }
      `}</style>
    </div>
  );
}
