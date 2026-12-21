import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Store, MapPin, ArrowRight, Compass, Loader2 } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { supabase } from '../../../supabaseClient';

const DEFAULT_CENTER = [10.1864, -67.4594];

const resolveImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  return `https://axonmarket-api.onrender.com${url}`;
};

const createLandingStorePin = (store, isSelected) => {
  const logo = resolveImageUrl(store.logoUrl);
  return new L.DivIcon({
    className: 'custom-landing-store-pin',
    html: renderToStaticMarkup(
      <div className={`relative flex flex-col items-center cursor-pointer transition-transform ${isSelected ? 'scale-120 z-50' : 'hover:scale-110'}`}>
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all ${
            isSelected
              ? 'bg-orange-600 ring-4 ring-orange-400/45 border-2 border-white'
              : 'bg-orange-500 border-2 border-white'
          }`}
        >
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
    popupAnchor: [0, -42],
  });
};

function FitStoresBounds({ stores }) {
  const map = useMap();

  useEffect(() => {
    if (!stores || stores.length === 0) return;
    if (stores.length === 1) {
      map.setView([stores[0].latitude, stores[0].longitude], 14);
      return;
    }
    const bounds = L.latLngBounds(stores.map((s) => [s.latitude, s.longitude]));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
    }
  }, [stores, map]);

  return null;
}

export default function LandingStoresMap() {
  const navigate = useNavigate();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    const fetchRegisteredStores = async () => {
      try {
        const { data, error } = await supabase
          .from('workspaces')
          .select('id, name, store_slug, latitude, longitude, map_address, config')
          .eq('status', 'Activo');

        if (error) throw error;

        const mapped = (data || [])
          .map((store) => {
            const cfg = typeof store.config === 'string'
              ? (() => { try { return JSON.parse(store.config); } catch { return {}; } })()
              : (store.config || {});

            const rawLat = store.latitude ?? cfg?.location?.lat ?? cfg?.expediente?.gps?.lat;
            const rawLng = store.longitude ?? cfg?.location?.lng ?? cfg?.expediente?.gps?.lng;
            const lat = Number(rawLat);
            const lng = Number(rawLng);

            if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) {
              return null;
            }

            return {
              id: store.id,
              name: store.name || cfg?.storeName || 'Comercio Aliado',
              slug: store.store_slug,
              latitude: lat,
              longitude: lng,
              address: store.map_address || cfg?.address || cfg?.location?.address || 'Ubicación verificada',
              category: cfg?.business_type || 'Comercio',
              logoUrl: cfg?.logoUrl || cfg?.storefront?.logoUrl || null,
            };
          })
          .filter(Boolean);

        setStores(mapped);
      } catch (err) {
        console.warn('Error cargando mapa de comercios en landing:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchRegisteredStores();
  }, []);

  const pins = useMemo(
    () => stores.map((store) => ({ store, icon: createLandingStorePin(store, selectedId === store.id) })),
    [stores, selectedId]
  );

  return (
    <section id="mapa-comercios" className="py-12 sm:py-16 bg-slate-50/60 border-t border-zinc-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-widest uppercase text-orange-600 mb-2">
              <MapPin size={14} /> Red de Comercios en Vivo
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-zinc-950 tracking-tight">
              Encuentra nuestros comercios aliados en el mapa
            </h2>
            <p className="text-sm text-zinc-600 mt-1.5">
              Cada punto representa un negocio verificado conectado con AxonMarket para recibir pedidos al instante.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-zinc-200 text-xs font-bold text-zinc-800 shadow-2xs">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse" />
              <span>{stores.length} {stores.length === 1 ? 'comercio activo' : 'comercios activos'}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/mapa')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Compass size={14} className="text-orange-400" />
              <span>Explorar Mapa</span>
            </button>
          </div>
        </div>

        <div className="relative rounded-3xl overflow-hidden border border-zinc-200/90 shadow-lg bg-slate-100 h-[380px] sm:h-[460px]">
          {loading && (
            <div className="absolute inset-0 z-20 bg-white/75 backdrop-blur-xs flex items-center justify-center">
              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-white border border-zinc-200 shadow-sm text-xs font-bold text-zinc-700">
                <Loader2 size={16} className="animate-spin text-orange-600" />
                <span>Cargando comercios en el mapa...</span>
              </div>
            </div>
          )}

          <MapContainer
            center={DEFAULT_CENTER}
            zoom={12}
            scrollWheelZoom={false}
            style={{ height: '100%', width: '100%' }}
            className="z-10"
          >
            <TileLayer
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            />
            <FitStoresBounds stores={stores} />

            {pins.map(({ store, icon }) => (
              <Marker
                key={store.id}
                position={[store.latitude, store.longitude]}
                icon={icon}
                eventHandlers={{
                  click: () => setSelectedId(store.id),
                }}
              >
                <Popup closeButton={false}>
                  <div className="p-1.5 min-w-[190px] font-sans">
                    <div className="flex items-center gap-2.5 mb-2">
                      <div className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200 overflow-hidden flex items-center justify-center shrink-0">
                        {store.logoUrl ? (
                          <img src={resolveImageUrl(store.logoUrl)} alt={store.name} className="w-full h-full object-cover" />
                        ) : (
                          <Store size={18} className="text-orange-600" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-extrabold text-sm text-zinc-950 truncate">{store.name}</h4>
                        <span className="text-[11px] font-semibold text-orange-600">{store.category}</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-500 mb-2.5 line-clamp-2">{store.address}</p>
                    {store.slug && (
                      <button
                        type="button"
                        onClick={() => navigate(`/${store.slug}`)}
                        className="w-full py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>Ver Comercio</span>
                        <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>
    </section>
  );
}

