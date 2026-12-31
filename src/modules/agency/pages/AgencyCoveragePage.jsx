import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  MapPin, Save, Loader2, Search, Plus, Trash2, Pentagon,
  Navigation, CheckCircle2, AlertTriangle, Undo2, Crosshair, Info
} from 'lucide-react';
import toast from 'react-hot-toast';
import CoverageMapCanvas from '../components/CoverageMapCanvas';
import {
  DEFAULT_HUB,
  DEFAULT_DISTANCE_RINGS,
  RING_COLORS,
  hasGoogleMapsKey,
  searchAddressSuggestions,
  resolveSuggestionCoords,
  computeRouteDistance,
  quoteDeliveryFromConfig,
  saveAgencyCoverage
} from '../services/mapsService';
import { fetchBcvRate } from '../services/agencyService';

export default function AgencyCoveragePage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [saving, setSaving] = useState(false);
  const [bcvRate, setBcvRate] = useState(null);

  const [hub, setHub] = useState(() => ({
    lat: Number(agency?.hub_lat) || DEFAULT_HUB.lat,
    lng: Number(agency?.hub_lng) || DEFAULT_HUB.lng,
    address: agency?.hub_address || DEFAULT_HUB.address
  }));
  const [maxRadiusKm, setMaxRadiusKm] = useState(Number(agency?.max_radius_km) || 10);
  const [pricingMode, setPricingMode] = useState(agency?.pricing_mode || 'hybrid');
  const [rings, setRings] = useState(() =>
    Array.isArray(agency?.distance_rings) && agency.distance_rings.length > 0
      ? agency.distance_rings
      : DEFAULT_DISTANCE_RINGS
  );
  const [polygons, setPolygons] = useState(() =>
    Array.isArray(agency?.coverage_polygons) ? agency.coverage_polygons : []
  );

  // Modo de interacción en el mapa: 'quote' | 'hub' | 'draw'
  const [mapMode, setMapMode] = useState('quote');
  const [drawingPoints, setDrawingPoints] = useState([]);
  const [zoneDraft, setZoneDraft] = useState({ name: '', moto_price: '2.50', car_price: '5.00', estimated_min: '25', color: '#2F81F7' });

  // Cotizador
  const [quotePoint, setQuotePoint] = useState(null);
  const [quoteResult, setQuoteResult] = useState(null);
  const [quoting, setQuoting] = useState(false);

  // Buscador de dirección para la base
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    fetchBcvRate().then(r => { if (r) setBcvRate(r); });
  }, []);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const toBs = (usd) => {
    const n = Number(usd);
    if (!bcvRate || !Number.isFinite(n) || n <= 0) return null;
    return `≈ Bs. ${(n * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const handleSearch = async () => {
    if (searchQuery.trim().length < 3) return;
    setSearching(true);
    try {
      const list = await searchAddressSuggestions(searchQuery);
      setSuggestions(list);
      if (list.length === 0) toast.error('No se encontraron direcciones en Venezuela.');
    } finally {
      setSearching(false);
    }
  };

  const handlePickSuggestion = async (s) => {
    const coords = await resolveSuggestionCoords(s);
    if (!coords) {
      toast.error('No se pudo obtener coordenadas de esa dirección.');
      return;
    }
    setHub(coords);
    setSuggestions([]);
    setSearchQuery('');
    toast.success('Base operativa actualizada en el mapa.');
  };

  const handleMapClick = async (point) => {
    if (mapMode === 'hub') {
      setHub(prev => ({ ...prev, lat: point.lat, lng: point.lng }));
      toast.success('Base operativa movida.');
      setMapMode('quote');
      return;
    }
    if (mapMode === 'draw') {
      setDrawingPoints(prev => [...prev, point]);
      return;
    }
    // Modo cotizador en vivo
    setQuotePoint(point);
    setQuoting(true);
    try {
      const route = await computeRouteDistance(hub, point);
      const quote = quoteDeliveryFromConfig({
        point,
        distanceKm: route.distanceKm,
        maxRadiusKm,
        pricingMode,
        distanceRings: rings,
        coveragePolygons: polygons
      });
      setQuoteResult({ ...route, ...quote });
    } finally {
      setQuoting(false);
    }
  };

  const handleFinishPolygon = () => {
    if (drawingPoints.length < 3) {
      toast.error('Marca al menos 3 puntos en el mapa para cerrar la zona.');
      return;
    }
    if (!zoneDraft.name.trim()) {
      toast.error('Escribe el nombre del sector antes de guardar la zona.');
      return;
    }
    const newPoly = {
      id: `poly-${Date.now()}`,
      name: zoneDraft.name.trim(),
      moto_price: Number(zoneDraft.moto_price) || 0,
      car_price: Number(zoneDraft.car_price) || 0,
      estimated_min: Number(zoneDraft.estimated_min) || 25,
      color: zoneDraft.color || '#2F81F7',
      active: true,
      points: drawingPoints
    };
    setPolygons(prev => [...prev, newPoly]);
    setDrawingPoints([]);
    setZoneDraft({ name: '', moto_price: '2.50', car_price: '5.00', estimated_min: '25', color: RING_COLORS[(polygons.length + 1) % RING_COLORS.length] });
    setMapMode('quote');
    toast.success(`Zona "${newPoly.name}" creada. Recuerda pulsar Guardar Cobertura.`);
  };

  const handleAddRing = () => {
    const lastMax = rings.length > 0 ? Math.max(...rings.map(r => Number(r.max_km) || 0)) : 0;
    const nextMax = lastMax + 3;
    setRings(prev => [
      ...prev,
      {
        id: `ring-${Date.now()}`,
        label: `Anillo ${prev.length + 1}`,
        min_km: lastMax,
        max_km: nextMax,
        moto_price: Number(((rings[rings.length - 1]?.moto_price || 2) + 1.5).toFixed(2)),
        car_price: Number(((rings[rings.length - 1]?.car_price || 4) + 2.5).toFixed(2)),
        color: RING_COLORS[prev.length % RING_COLORS.length]
      }
    ]);
    if (nextMax > maxRadiusKm) setMaxRadiusKm(nextMax);
  };

  const handleUpdateRing = (idx, field, val) => {
    setRings(prev => prev.map((r, i) => (i === idx ? { ...r, [field]: field === 'label' || field === 'color' ? val : Number(val) } : r)));
  };

  const handleSave = async () => {
    if (!agency?.id) return;
    setSaving(true);
    try {
      const updated = await saveAgencyCoverage(agency.id, {
        hub_lat: hub.lat,
        hub_lng: hub.lng,
        hub_address: hub.address,
        max_radius_km: maxRadiusKm,
        pricing_mode: pricingMode,
        distance_rings: rings,
        coverage_polygons: polygons
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      toast.success('Alcance y tarifas por zona guardados correctamente.');
    } catch (err) {
      toast.error('Error guardando cobertura: ' + (err.message || 'Ejecuta supabase/fase_agency_coverage.sql'));
    } finally {
      setSaving(false);
    }
  };

  const googleActive = hasGoogleMapsKey();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <MapPin size={24} className="text-blue-500" />
            <span>Alcance y Tarifas en Mapa</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Define tu base, radio máximo (km), anillos por distancia y zonas exactas para Moto y Carro.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          <span>Guardar Cobertura</span>
        </button>
      </div>

      {/* Estado del motor de mapa */}
      <div className={`border rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
        googleActive ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400' : 'bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400'
      }`}>
        <div className="flex items-center gap-2">
          <Info size={15} className="shrink-0" />
          <span>
            {googleActive
              ? 'Motor activo: Google Maps Platform actualizado (Maps JS + Places New + Routes API).'
              : 'Motor activo: OpenStreetMap / Leaflet. Agrega VITE_GOOGLE_MAPS_API_KEY para activar Google Maps y Routes API automáticamente.'}
          </span>
        </div>
      </div>

      {/* Controles de mapa + Buscador */}
      <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Buscador de dirección base */}
          <div className="relative flex-1">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  placeholder="Buscar dirección de tu base (ej. Centro de Cagua)..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleSearch(); } }}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border text-sm focus:outline-none ${input}`}
                />
              </div>
              <button
                type="button"
                onClick={handleSearch}
                disabled={searching}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}
              >
                {searching ? <Loader2 size={14} className="animate-spin" /> : 'Buscar'}
              </button>
            </div>
            {suggestions.length > 0 && (
              <div className={`absolute left-0 right-0 mt-1.5 rounded-xl border shadow-xl z-50 overflow-hidden ${card}`}>
                {suggestions.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handlePickSuggestion(s)}
                    className={`w-full text-left px-3.5 py-2.5 text-xs border-b last:border-b-0 cursor-pointer transition-colors ${isDark ? 'border-[#30363D] hover:bg-[#262C36]' : 'border-[#E5E9F0] hover:bg-[#EBEEF2]'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Modos de clic en el mapa */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'quote', label: 'Cotizar Punto', icon: Navigation },
              { id: 'hub', label: 'Mover Base', icon: Crosshair },
              { id: 'draw', label: 'Dibujar Zona', icon: Pentagon }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMapMode(id);
                  if (id !== 'draw') setDrawingPoints([]);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  mapMode === id
                    ? 'bg-[#2F81F7] text-white border-[#2F81F7]'
                    : sub
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Barra contextual cuando se dibuja un polígono */}
        {mapMode === 'draw' && (
          <div className={`border rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center ${sub}`}>
            <input
              type="text"
              placeholder="Nombre zona (ej. Fundacagua)"
              value={zoneDraft.name}
              onChange={e => setZoneDraft({ ...zoneDraft, name: e.target.value })}
              className={`sm:col-span-4 px-3 py-2 rounded-lg border text-xs ${input}`}
            />
            <input
              type="number" step="0.10" min="0" placeholder="Moto $"
              value={zoneDraft.moto_price}
              onChange={e => setZoneDraft({ ...zoneDraft, moto_price: e.target.value })}
              className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-mono ${input}`}
            />
            <input
              type="number" step="0.10" min="0" placeholder="Carro $"
              value={zoneDraft.car_price}
              onChange={e => setZoneDraft({ ...zoneDraft, car_price: e.target.value })}
              className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-mono ${input}`}
            />
            <button
              type="button"
              onClick={() => setDrawingPoints(p => p.slice(0, -1))}
              disabled={drawingPoints.length === 0}
              className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 ${card}`}
            >
              <Undo2 size={13} /> Deshacer ({drawingPoints.length})
            </button>
            <button
              type="button"
              onClick={handleFinishPolygon}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              Cerrar Zona
            </button>
          </div>
        )}

        {/* Mapa Interactivo Dual */}
        <CoverageMapCanvas
          hub={hub}
          maxRadiusKm={maxRadiusKm}
          rings={rings}
          polygons={polygons}
          drawingPoints={drawingPoints}
          quotePoint={quotePoint}
          pricingMode={pricingMode}
          isDark={isDark}
          onMapClick={handleMapClick}
          onHubDrag={(p) => setHub(prev => ({ ...prev, lat: p.lat, lng: p.lng }))}
        />

        {/* Resultado del Cotizador en Vivo */}
        {quoting && (
          <div className={`border rounded-xl p-3 text-xs flex items-center gap-2 ${sub}`}>
            <Loader2 size={14} className="animate-spin text-blue-500" />
            Calculando distancia vial y tarifa exacta...
          </div>
        )}
        {!quoting && quoteResult && (
          <div className={`border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            quoteResult.inCoverage ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-amber-500/10 border-amber-500/30'
          }`}>
            <div className="space-y-0.5 text-xs">
              <p className="font-black flex items-center gap-1.5">
                {quoteResult.inCoverage
                  ? <><CheckCircle2 size={15} className="text-emerald-500" /> Dentro de alcance — {quoteResult.label}</>
                  : <><AlertTriangle size={15} className="text-amber-500" /> {quoteResult.label}</>}
              </p>
              <p className={muted}>
                Distancia estimada: <b>{quoteResult.distanceKm} km</b> · Tiempo aprox.: <b>{quoteResult.durationMin} min</b>
                {quoteResult.provider === 'google-routes' ? ' (Google Routes API)' : ' (cálculo urbano estimado)'}
              </p>
            </div>
            {quoteResult.inCoverage && (
              <div className="flex items-center gap-3 text-xs font-mono">
                <div className={`px-3 py-1.5 rounded-lg border ${card}`}>
                  <span className="text-blue-500 font-black">🏍️ ${Number(quoteResult.motoPrice || 0).toFixed(2)}</span>
                  {toBs(quoteResult.motoPrice) && <p className={`text-[10px] ${muted}`}>{toBs(quoteResult.motoPrice)}</p>}
                </div>
                <div className={`px-3 py-1.5 rounded-lg border ${card}`}>
                  <span className="text-emerald-500 font-black">🚗 ${Number(quoteResult.carPrice || 0).toFixed(2)}</span>
                  {toBs(quoteResult.carPrice) && <p className={`text-[10px] ${muted}`}>{toBs(quoteResult.carPrice)}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Configuración: Radio Máximo + Modo de Cobro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-black text-sm uppercase tracking-wider">Alcance Máximo de la Agencia</h2>
            <span className="font-mono font-black text-blue-500 text-lg">{maxRadiusKm} km</span>
          </div>
          <input
            type="range"
            min="1"
            max="30"
            step="1"
            value={maxRadiusKm}
            onChange={e => setMaxRadiusKm(Number(e.target.value))}
            className="w-full accent-blue-500 cursor-pointer"
          />
          <p className={`text-xs ${muted}`}>
            Los pedidos fuera de este perímetro (o fuera de tus polígonos activos) se marcarán como fuera de cobertura.
          </p>
        </div>

        <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
          <h2 className="font-black text-sm uppercase tracking-wider">Prioridad de Cobro</h2>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'hybrid', label: 'Híbrido' },
              { id: 'rings', label: 'Solo Km' },
              { id: 'polygons', label: 'Solo Zonas' }
            ].map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPricingMode(m.id)}
                className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  pricingMode === m.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className={`text-xs ${muted}`}>
            En modo <b>Híbrido</b>: si el destino cae dentro de un sector dibujado cobra su tarifa fija; si no, aplica el anillo por km.
          </p>
        </div>
      </div>

      {/* Anillos Concéntricos por Distancia */}
      <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black text-sm uppercase tracking-wider">Anillos por Distancia (km)</h2>
          <button
            type="button"
            onClick={handleAddRing}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus size={14} /> Agregar Anillo
          </button>
        </div>
        <div className="space-y-2">
          {rings.map((r, idx) => (
            <div key={r.id || idx} className={`border rounded-xl p-3 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center ${sub}`}>
              <input
                type="text"
                value={r.label}
                onChange={e => handleUpdateRing(idx, 'label', e.target.value)}
                className={`col-span-2 sm:col-span-4 px-2.5 py-1.5 rounded-lg border text-xs font-bold ${input}`}
              />
              <div className="sm:col-span-3 flex items-center gap-1 text-xs">
                <input type="number" min="0" step="0.5" value={r.min_km} onChange={e => handleUpdateRing(idx, 'min_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>a</span>
                <input type="number" min="0.5" step="0.5" value={r.max_km} onChange={e => handleUpdateRing(idx, 'max_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>km</span>
              </div>
              <input type="number" min="0" step="0.1" value={r.moto_price} onChange={e => handleUpdateRing(idx, 'moto_price', e.target.value)} placeholder="Moto $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <input type="number" min="0" step="0.1" value={r.car_price} onChange={e => handleUpdateRing(idx, 'car_price', e.target.value)} placeholder="Carro $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <button
                type="button"
                onClick={() => setRings(prev => prev.filter((_, i) => i !== idx))}
                className="sm:col-span-1 p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 justify-self-end cursor-pointer"
                title="Eliminar anillo"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Zonas / Polígonos Dibujados */}
      <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black text-sm uppercase tracking-wider">Zonas Dibujadas en el Mapa ({polygons.length})</h2>
          <button
            type="button"
            onClick={() => { setMapMode('draw'); setDrawingPoints([]); toast('Haz clic en el mapa para marcar los vértices de la zona.'); }}
            className="px-3 py-1.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Pentagon size={14} /> Dibujar Nueva Zona
          </button>
        </div>
        {polygons.length === 0 ? (
          <p className={`text-xs py-6 text-center ${muted}`}>
            Pulsa <b>Dibujar Nueva Zona</b> y haz clic sobre el mapa para encerrar un sector y asignarle tarifa fija.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {polygons.map(p => (
              <div key={p.id} className={`border rounded-xl p-3 flex items-center justify-between gap-2 ${sub}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color || '#2F81F7' }} />
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{p.name}</p>
                    <p className={`text-[11px] font-mono ${muted}`}>
                      🏍️ ${Number(p.moto_price || 0).toFixed(2)} · 🚗 ${Number(p.car_price || 0).toFixed(2)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPolygons(prev => prev.filter(x => x.id !== p.id))}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 cursor-pointer"
                  title="Eliminar zona"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

