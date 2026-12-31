import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  MapPin, Save, Loader2, Search, Plus, Trash2, Pentagon,
  Navigation, CheckCircle2, AlertTriangle, Undo2, Crosshair,
  Radio, CloudRain, Moon, Clock, Copy, Check, Bike, Car, Sparkles
} from 'lucide-react';
import toast from 'react-hot-toast';
import CoverageMapCanvas from '../components/CoverageMapCanvas';
import {
  DEFAULT_HUB,
  DEFAULT_DISTANCE_RINGS,
  COVERAGE_TEMPLATES,
  RING_COLORS,
  hasGoogleMapsKey,
  searchAddressSuggestions,
  resolveSuggestionCoords,
  computeRouteDistance,
  quoteDeliveryFromConfig,
  fetchLiveAgencyTracking,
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
  const [pricingMode, setPricingMode] = useState(agency?.pricing_mode || 'polygons');
  const [rings, setRings] = useState(() =>
    Array.isArray(agency?.distance_rings) ? agency.distance_rings : []
  );
  const [polygons, setPolygons] = useState(() =>
    Array.isArray(agency?.coverage_polygons) ? agency.coverage_polygons : []
  );

  // Modos: 'quote' | 'hub' | 'draw'
  const [mapMode, setMapMode] = useState('quote');
  const [quoteMode, setQuoteMode] = useState('hub'); // 'hub' | 'a2b'
  const [pickupPoint, setPickupPoint] = useState(null);
  const [quotePoint, setQuotePoint] = useState(null);
  const [routePath, setRoutePath] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [quoting, setQuoting] = useState(false);

  // Recargos rápidos en vivo
  const [activeConditions, setActiveConditions] = useState({ rain: false, night: false, wait: false });
  const [copiedQuote, setCopiedQuote] = useState(false);

  // Capa On-Time en vivo
  const [showLive, setShowLive] = useState(false);
  const [liveTrips, setLiveTrips] = useState([]);

  // Dibujo de polígonos
  const [drawingPoints, setDrawingPoints] = useState([]);
  const [zoneDraft, setZoneDraft] = useState({ name: '', moto_price: '2.50', car_price: '5.00', estimated_min: '25', color: '#2F81F7' });

  // Buscador de base
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);

  const splitKey = `agency_driver_pct_${agency?.id || 'default'}`;
  const driverPct = (() => {
    try {
      const raw = localStorage.getItem(splitKey);
      if (raw !== null && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
      }
    } catch {}
    return 75;
  })();

  useEffect(() => {
    fetchBcvRate().then(r => { if (r) setBcvRate(r); });
  }, []);

  // Poll de viajes en vivo cuando el usuario activa On-Time
  useEffect(() => {
    if (!showLive || !agency?.id) return;
    const loadLive = async () => {
      try {
        const list = await fetchLiveAgencyTracking(agency.id);
        setLiveTrips(list);
      } catch {}
    };
    loadLive();
    const t = setInterval(loadLive, 20000);
    return () => clearInterval(t);
  }, [showLive, agency?.id]);

  // Calcular cotización derivada reactivamente cuando cambian recargos, anillos o polígonos
  const quoteResult = routeInfo && quotePoint
    ? {
        ...routeInfo,
        ...quoteDeliveryFromConfig({
          point: quotePoint,
          distanceKm: routeInfo.distanceKm,
          maxRadiusKm,
          pricingMode,
          distanceRings: rings,
          coveragePolygons: polygons,
          surcharges: agency?.surcharges || {},
          activeConditions,
          driverPct
        })
      }
    : null;

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const toBs = (usd) => {
    const n = Number(usd);
    if (!bcvRate || !Number.isFinite(n) || n <= 0) return null;
    return `Bs. ${(n * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const runRouteQuote = async (origin, destination) => {
    setQuoting(true);
    try {
      const route = await computeRouteDistance(origin, destination);
      setRouteInfo(route);
      setRoutePath(route.routePath || [origin, destination]);
    } finally {
      setQuoting(false);
    }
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
    if (!coords) return toast.error('No se pudo obtener coordenadas.');
    setHub(coords);
    setSuggestions([]);
    setSearchQuery('');
    if (quotePoint && quoteMode === 'hub') runRouteQuote(coords, quotePoint);
    toast.success('Base operativa actualizada.');
  };

  const handleMapClick = async (point) => {
    if (mapMode === 'hub') {
      setHub(prev => ({ ...prev, lat: point.lat, lng: point.lng }));
      if (quotePoint && quoteMode === 'hub') runRouteQuote(point, quotePoint);
      setMapMode('quote');
      toast.success('Base operativa movida.');
      return;
    }
    if (mapMode === 'draw') {
      setDrawingPoints(prev => [...prev, point]);
      return;
    }

    if (quoteMode === 'a2b') {
      if (!pickupPoint || (pickupPoint && quotePoint)) {
        setPickupPoint(point);
        setQuotePoint(null);
        setRouteInfo(null);
        setRoutePath([]);
        toast('Ahora toca el destino (B) en el mapa.');
      } else {
        setQuotePoint(point);
        await runRouteQuote(pickupPoint, point);
      }
      return;
    }

    setQuotePoint(point);
    await runRouteQuote(hub, point);
  };

  const handleApplyTemplate = (tpl) => {
    setMaxRadiusKm(tpl.maxRadiusKm);
    setRings(tpl.rings.map(r => ({ ...r, id: `${r.id}-${Date.now()}` })));
    if (pricingMode === 'polygons') setPricingMode('hybrid');
    toast.success(`Plantilla "${tpl.label}" aplicada. Pulsa Guardar Cobertura.`);
  };

  const handleFinishPolygon = () => {
    if (drawingPoints.length < 3) return toast.error('Marca al menos 3 puntos en el mapa.');
    if (!zoneDraft.name.trim()) return toast.error('Escribe el nombre del sector.');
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
    toast.success(`Zona "${newPoly.name}" creada.`);
  };

  const handleUpdatePolygonField = (id, field, val) => {
    setPolygons(prev => prev.map(p => (p.id === id ? { ...p, [field]: field === 'name' ? val : Number(val) } : p)));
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

  const handleCopyQuote = () => {
    if (!quoteResult || !quoteResult.inCoverage) return;
    const origin = quoteMode === 'a2b' && pickupPoint ? pickupPoint : hub;
    const lines = [
      `🚚 *COTIZACIÓN DE ENVÍO — ${agency?.name || 'AXONMARKET'}*`,
      `📍 ${quoteResult.tier.label} (${quoteResult.distanceKm} km)`,
      `━━━━━━━━━━━━━━━━━━`,
      `🏍️ *Moto:* $${quoteResult.motoPrice.toFixed(2)} USD${toBs(quoteResult.motoPrice) ? ` (${toBs(quoteResult.motoPrice)})` : ''} · ~${quoteResult.motoDurationMin || quoteResult.durationMin} min`,
      `🚗 *Carro:* $${quoteResult.carPrice.toFixed(2)} USD${toBs(quoteResult.carPrice) ? ` (${toBs(quoteResult.carPrice)})` : ''} · ~${quoteResult.carDurationMin || quoteResult.durationMin} min`,
      ...(quoteResult.extrasList.length > 0 ? [`➕ Incluye: ${quoteResult.extrasList.map(e => `${e.label} (+$${e.amount.toFixed(2)})`).join(', ')}`] : []),
      `🗺️ Origen: https://maps.google.com/?q=${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}`,
      `🏁 Destino: https://maps.google.com/?q=${quotePoint.lat.toFixed(5)},${quotePoint.lng.toFixed(5)}`
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedQuote(true);
    toast.success('Cotización copiada para WhatsApp.');
    setTimeout(() => setCopiedQuote(false), 2500);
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
      toast.success('Alcance y tarifas por zona guardados.');
    } catch (err) {
      toast.error('Error guardando cobertura: ' + (err.message || 'Verifica supabase/fase_agency_coverage.sql'));
    } finally {
      setSaving(false);
    }
  };

  const onTimeCount = liveTrips.filter(t => t.slaStatus === 'on_time').length;
  const lateCount = liveTrips.filter(t => t.slaStatus === 'late').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <MapPin size={24} className="text-blue-500" />
            <span>Torre Logística: Alcance y Rutas</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Rutas reales calle por calle, precios Moto/Carro, zonas personalizadas y control <b>On-Time</b>.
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

      {/* Panel principal del mapa */}
      <div className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 ${card}`}>
        {/* Row 1: Buscador + Modos */}
        <div className="flex flex-col lg:flex-row gap-2.5">
          <div className="relative flex-1">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  placeholder="Buscar base o sector (ej. Fundacagua, Turmero)..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleSearch(); } }}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border text-sm focus:outline-none ${input}`}
                />
              </div>
              <button type="button" onClick={handleSearch} disabled={searching} className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}>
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
                    className={`w-full text-left px-3.5 py-2.5 text-xs border-b last:border-b-0 cursor-pointer ${isDark ? 'border-[#30363D] hover:bg-[#262C36]' : 'border-[#E5E9F0] hover:bg-[#EBEEF2]'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'quote', label: 'Cotizar', icon: Navigation },
              { id: 'hub', label: 'Mover Base', icon: Crosshair },
              { id: 'draw', label: 'Dibujar Zona', icon: Pentagon }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => { setMapMode(id); if (id !== 'draw') setDrawingPoints([]); }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  mapMode === id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                }`}
              >
                <Icon size={14} /> <span>{label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowLive(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                showLive ? 'bg-emerald-600 text-white border-emerald-600' : sub
              }`}
            >
              <Radio size={14} className={showLive ? 'animate-pulse' : ''} />
              <span>En Vivo</span>
            </button>
          </div>
        </div>

        {/* Row 2: Toggle Desde Base vs Tienda→Cliente + Recargos */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className={`inline-flex p-1 rounded-xl border self-start ${sub}`}>
            <button
              type="button"
              onClick={() => { setQuoteMode('hub'); setPickupPoint(null); if (quotePoint) runRouteQuote(hub, quotePoint); }}
              className={`px-3 py-1 rounded-lg font-bold cursor-pointer transition-colors ${quoteMode === 'hub' ? 'bg-[#2F81F7] text-white' : muted}`}
            >
              Desde Base (B → $)
            </button>
            <button
              type="button"
              onClick={() => { setQuoteMode('a2b'); setPickupPoint(null); setQuotePoint(null); setRouteInfo(null); setRoutePath([]); toast('Toca el mapa para fijar Recogida (A) y luego Destino ($).'); }}
              className={`px-3 py-1 rounded-lg font-bold cursor-pointer transition-colors ${quoteMode === 'a2b' ? 'bg-[#2F81F7] text-white' : muted}`}
            >
              Tienda → Cliente (A → $)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'rain', icon: CloudRain, label: 'Lluvia' },
              { key: 'night', icon: Moon, label: 'Nocturno' },
              { key: 'wait', icon: Clock, label: 'Espera' }
            ].map(({ key, icon: Icon, label }) => {
              const on = activeConditions[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveConditions(prev => ({ ...prev, [key]: !prev[key] }))}
                  className={`px-2.5 py-1.5 rounded-lg border font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    on ? 'bg-blue-500/15 text-blue-500 border-blue-500/40' : `${sub} ${muted}`
                  }`}
                >
                  <Icon size={12} /> <span>{label}</span>
                </button>
              );
            })}
            <span className={`text-[11px] font-mono px-2 py-1 rounded-lg border ${sub} ${muted}`}>
              {hasGoogleMapsKey() ? 'Google Routes' : 'OSRM Vial'}
            </span>
          </div>
        </div>

        {/* Barra de estado En Vivo On-Time */}
        {showLive && (
          <div className={`border rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
            <span className="font-bold flex items-center gap-2">
              <Radio size={14} className="text-emerald-500 animate-pulse" />
              {liveTrips.length} viaje(s) activos · <span className="text-emerald-500">{onTimeCount} a tiempo</span>
              {lateCount > 0 && <span className="text-red-500">· {lateCount} retrasado(s)</span>}
            </span>
            <span className={muted}>Los pines aparecen cuando el chofer comparte GPS por Telegram.</span>
          </div>
        )}

        {/* Barra contextual dibujo */}
        {mapMode === 'draw' && (
          <div className={`border rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center ${sub}`}>
            <input type="text" placeholder="Nombre zona (ej. Fundacagua)" value={zoneDraft.name} onChange={e => setZoneDraft({ ...zoneDraft, name: e.target.value })} className={`sm:col-span-4 px-3 py-2 rounded-lg border text-xs ${input}`} />
            <input type="number" step="0.10" min="0" placeholder="Moto $" value={zoneDraft.moto_price} onChange={e => setZoneDraft({ ...zoneDraft, moto_price: e.target.value })} className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-mono ${input}`} />
            <input type="number" step="0.10" min="0" placeholder="Carro $" value={zoneDraft.car_price} onChange={e => setZoneDraft({ ...zoneDraft, car_price: e.target.value })} className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-mono ${input}`} />
            <button type="button" onClick={() => setDrawingPoints(p => p.slice(0, -1))} disabled={drawingPoints.length === 0} className={`sm:col-span-2 px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 ${card}`}>
              <Undo2 size={13} /> Atrás ({drawingPoints.length})
            </button>
            <button type="button" onClick={handleFinishPolygon} className="sm:col-span-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              Cerrar Zona
            </button>
          </div>
        )}

        {/* Mapa Dual con Ruta Real + Leyenda Flotante + Pines Arrastrables */}
        <CoverageMapCanvas
          hub={hub}
          maxRadiusKm={maxRadiusKm}
          rings={rings}
          polygons={polygons}
          drawingPoints={drawingPoints}
          pickupPoint={pickupPoint}
          quotePoint={quotePoint}
          routePath={routePath}
          quoteMode={quoteMode}
          liveTrips={liveTrips}
          showLive={showLive}
          pricingMode={pricingMode}
          isDark={isDark}
          onMapClick={handleMapClick}
          onHubDrag={(p) => { setHub(prev => ({ ...prev, lat: p.lat, lng: p.lng })); if (quotePoint && quoteMode === 'hub') runRouteQuote(p, quotePoint); }}
          onPickupDrag={(p) => { setPickupPoint(p); if (quotePoint) runRouteQuote(p, quotePoint); }}
          onQuoteDrag={(p) => { setQuotePoint(p); runRouteQuote(quoteMode === 'a2b' && pickupPoint ? pickupPoint : hub, p); }}
        />

        {/* Tarjeta Ejecutiva Comparativa Moto vs Carro */}
        {quoting && (
          <div className={`border rounded-xl p-3 text-xs flex items-center gap-2 ${sub}`}>
            <Loader2 size={14} className="animate-spin text-blue-500" />
            Trazando ruta vial real y calculando tarifas Moto / Carro...
          </div>
        )}

        {!quoting && quoteResult && (
          <div className={`border rounded-2xl p-4 space-y-3 ${quoteResult.inCoverage ? card : 'bg-amber-500/10 border-amber-500/30'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${quoteResult.tier.badgeClass}`}>
                  {quoteResult.tier.label}
                </span>
                <span className="text-xs font-bold">{quoteResult.label}</span>
                <span className={`text-xs font-mono ${muted}`}>
                  · {quoteResult.distanceKm} km ({quoteResult.provider === 'google-routes' ? 'Google Routes' : quoteResult.provider === 'osrm' ? 'OSRM calle real' : 'estimado'})
                </span>
              </div>
              {quoteResult.inCoverage && (
                <button
                  type="button"
                  onClick={handleCopyQuote}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${sub}`}
                >
                  {copiedQuote ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  <span>{copiedQuote ? 'Copiado' : 'Copiar WhatsApp'}</span>
                </button>
              )}
            </div>

            {quoteResult.inCoverage ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Columna Moto */}
                <div className={`border rounded-xl p-3.5 space-y-1.5 ${sub}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-blue-500 flex items-center gap-1.5">
                      <Bike size={15} /> MOTO · ~{quoteResult.motoDurationMin || quoteResult.durationMin} min
                    </span>
                    <span className="text-lg font-black font-mono">${quoteResult.motoPrice.toFixed(2)}</span>
                  </div>
                  <div className={`flex items-center justify-between text-[11px] ${muted}`}>
                    <span>Base ${quoteResult.motoBase.toFixed(2)}{quoteResult.extraTotal > 0 ? ` + Extras $${quoteResult.extraTotal.toFixed(2)}` : ''}</span>
                    <span className="font-mono">{toBs(quoteResult.motoPrice) || 'USD'}</span>
                  </div>
                  <div className={`text-[10px] pt-1.5 border-t flex justify-between ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <span>Chofer ({quoteResult.driverPct}%): <b>${quoteResult.motoDriverPay.toFixed(2)}</b></span>
                    <span>Agencia: <b className="text-emerald-500">${quoteResult.motoAgencyKeep.toFixed(2)}</b></span>
                  </div>
                </div>

                {/* Columna Carro */}
                <div className={`border rounded-xl p-3.5 space-y-1.5 ${sub}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-emerald-500 flex items-center gap-1.5">
                      <Car size={15} /> CARRO · ~{quoteResult.carDurationMin || quoteResult.durationMin} min
                    </span>
                    <span className="text-lg font-black font-mono">${quoteResult.carPrice.toFixed(2)}</span>
                  </div>
                  <div className={`flex items-center justify-between text-[11px] ${muted}`}>
                    <span>Base ${quoteResult.carBase.toFixed(2)}{quoteResult.extraTotal > 0 ? ` + Extras $${quoteResult.extraTotal.toFixed(2)}` : ''}</span>
                    <span className="font-mono">{toBs(quoteResult.carPrice) || 'USD'}</span>
                  </div>
                  <div className={`text-[10px] pt-1.5 border-t flex justify-between ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <span>Chofer ({quoteResult.driverPct}%): <b>${quoteResult.carDriverPay.toFixed(2)}</b></span>
                    <span>Agencia: <b className="text-emerald-500">${quoteResult.carAgencyKeep.toFixed(2)}</b></span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs flex items-center gap-1.5 text-amber-500 font-bold">
                <AlertTriangle size={14} /> {quoteResult.tier.advice}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Plantillas rápidas + Radio Máximo + Prioridad */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
          <h2 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles size={14} className="text-blue-500" /> Plantillas Rápidas
          </h2>
          <div className="flex flex-col gap-1.5">
            {COVERAGE_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold text-left flex items-center justify-between cursor-pointer ${sub}`}
              >
                <span>{tpl.label}</span>
                <span className={`text-[10px] ${muted}`}>{tpl.rings.length} anillos</span>
              </button>
            ))}
          </div>
        </div>

        <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-black text-xs uppercase tracking-wider">Alcance Máximo</h2>
            <span className="font-mono font-black text-blue-500 text-lg">{maxRadiusKm} km</span>
          </div>
          <input type="range" min="1" max="30" step="1" value={maxRadiusKm} onChange={e => setMaxRadiusKm(Number(e.target.value))} className="w-full accent-blue-500 cursor-pointer" />
          <p className={`text-[11px] ${muted}`}>Pedidos fuera de este perímetro se marcan como fuera de cobertura.</p>
        </div>

        <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
          <h2 className="font-black text-xs uppercase tracking-wider">Prioridad de Cobro</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {[{ id: 'hybrid', label: 'Híbrido' }, { id: 'rings', label: 'Solo Km' }, { id: 'polygons', label: 'Zonas' }].map(m => (
              <button key={m.id} type="button" onClick={() => setPricingMode(m.id)} className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${pricingMode === m.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub}`}>
                {m.label}
              </button>
            ))}
          </div>
          <p className={`text-[11px] ${muted}`}><b>Híbrido:</b> zona fija primero; si no, anillo por km.</p>
        </div>
      </div>

      {/* Anillos Concéntricos */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-black text-sm uppercase tracking-wider">Anillos por Distancia (km)</h2>
          <div className="flex items-center gap-2">
            {rings.length > 0 && (
              <button type="button" onClick={() => setRings([])} className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}>
                Limpiar Anillos
              </button>
            )}
            <button type="button" onClick={handleAddRing} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
              <Plus size={14} /> Agregar Anillo
            </button>
          </div>
        </div>
        {rings.length === 0 ? (
          <p className={`text-xs py-4 text-center ${muted}`}>
            Sin anillos activos (mapa en blanco). Puedes <b>dibujar tus propias zonas</b> arriba, agregar un anillo manualmente o usar una plantilla.
          </p>
        ) : (
        <div className="space-y-2">
          {rings.map((r, idx) => (
            <div key={r.id || idx} className={`border rounded-xl p-3 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center ${sub}`}>
              <div className="col-span-2 sm:col-span-4 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.color || '#2F81F7' }} />
                <input type="text" value={r.label} onChange={e => handleUpdateRing(idx, 'label', e.target.value)} className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-bold ${input}`} />
              </div>
              <div className="sm:col-span-3 flex items-center gap-1 text-xs">
                <input type="number" min="0" step="0.5" value={r.min_km} onChange={e => handleUpdateRing(idx, 'min_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>a</span>
                <input type="number" min="0.5" step="0.5" value={r.max_km} onChange={e => handleUpdateRing(idx, 'max_km', e.target.value)} className={`w-14 px-2 py-1.5 rounded-lg border font-mono text-center ${input}`} />
                <span className={muted}>km</span>
              </div>
              <input type="number" min="0" step="0.1" value={r.moto_price} onChange={e => handleUpdateRing(idx, 'moto_price', e.target.value)} placeholder="Moto $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <input type="number" min="0" step="0.1" value={r.car_price} onChange={e => handleUpdateRing(idx, 'car_price', e.target.value)} placeholder="Carro $" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${input}`} />
              <button type="button" onClick={() => setRings(prev => prev.filter((_, i) => i !== idx))} className="sm:col-span-1 p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 justify-self-end cursor-pointer">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        )}
      </div>

      {/* Zonas Dibujadas (edición inline de precios Moto/Carro) */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-black text-sm uppercase tracking-wider">Zonas Dibujadas ({polygons.length})</h2>
          <button type="button" onClick={() => { setMapMode('draw'); setDrawingPoints([]); toast('Haz clic en el mapa para marcar vértices.'); }} className="px-3 py-1.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
            <Pentagon size={14} /> Dibujar Zona
          </button>
        </div>
        {polygons.length === 0 ? (
          <p className={`text-xs py-5 text-center ${muted}`}>Dibuja sectores específicos en el mapa para fijar precios exactos.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {polygons.map(p => (
              <div key={p.id} className={`border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 ${sub}`}>
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color || '#2F81F7' }} />
                  <input type="text" value={p.name} onChange={e => handleUpdatePolygonField(p.id, 'name', e.target.value)} className={`w-full px-2 py-1 rounded-lg border text-xs font-bold ${input}`} />
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className={muted}>🏍</span>
                  <input type="number" step="0.1" min="0" value={p.moto_price} onChange={e => handleUpdatePolygonField(p.id, 'moto_price', e.target.value)} className={`w-16 px-2 py-1 rounded-lg border font-mono ${input}`} />
                  <span className={muted}>🚗</span>
                  <input type="number" step="0.1" min="0" value={p.car_price} onChange={e => handleUpdatePolygonField(p.id, 'car_price', e.target.value)} className={`w-16 px-2 py-1 rounded-lg border font-mono ${input}`} />
                  <button type="button" onClick={() => setPolygons(prev => prev.filter(x => x.id !== p.id))} className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 cursor-pointer">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
