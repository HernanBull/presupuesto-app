import React, { useState, useMemo, useEffect } from 'react';
import {
  X, MapPin, Bike, Car, CheckCircle2, AlertTriangle, Clock,
  MessageCircle, Search, Layers, DollarSign, ShieldCheck, Truck,
  Loader2, Navigation, Star, Briefcase
} from 'lucide-react';
import {
  FISCAL_MODELS,
  COMMERCIAL_MODELS,
  PAYMENT_METHODS_OPTIONS,
  RATE_POLICIES,
  WEEKDAYS,
  getCutoffFrequencyLabel,
  computeCutoffWindow
} from '../../agency/services/agencyBusinessModels';
import CoverageMapCanvas from '../../agency/components/CoverageMapCanvas';
import {
  searchAddressSuggestions,
  resolveSuggestionCoords,
  computePolygonMetrics
} from '../../agency/services/mapsService';
import {
  checkCustomerCoverageForAgency,
  convertAgencyAmountToBs,
  formatBs,
  getCurrencySymbol,
  getActiveSurchargesList
} from '../../agency/services/agencyTariffSyncService';

function fmtDate(iso) {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return null;
  }
}

export default function AgencyDetailModal({
  agency,
  isSelected,
  isEffectiveActive,
  saving,
  onClose,
  onSelect
}) {
  const [activeTab, setActiveTab] = useState('map'); // 'map' | 'tariffs' | 'info'
  const [selectedPolygonId, setSelectedPolygonId] = useState(null);
  const [focusCenter, setFocusCenter] = useState(null);
  const [testPoint, setTestPoint] = useState(null);
  const [testLabel, setTestLabel] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [zoneFilter, setZoneFilter] = useState('');

  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  useEffect(() => {
    setActiveTab('map');
    setSelectedPolygonId(null);
    setTestPoint(null);
    setTestLabel('');
    setSearchQuery('');
    setSuggestions([]);
    setZoneFilter('');
    if (agency?.hub) {
      setFocusCenter({ lat: agency.hub.lat, lng: agency.hub.lng });
    }
  }, [agency?.id]);

  // Escuchar tecla Escape
  useEffect(() => {
    if (!agency) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agency, onClose]);

  const activePolygons = useMemo(() => {
    if (!agency) return [];
    return (agency.coverage_polygons || []).filter(p => p && p.active !== false && Array.isArray(p.points) && p.points.length >= 3);
  }, [agency]);

  const visiblePublicCoverage = useMemo(() => {
    if (!agency) return [];
    return (agency.public_coverage || []).filter(p => p && p.visible !== false && Array.isArray(p.points) && p.points.length >= 3);
  }, [agency]);

  const testResult = useMemo(() => {
    if (!agency || !testPoint) return null;
    return checkCustomerCoverageForAgency(agency, testPoint, { vehicleType: 'moto' });
  }, [agency, testPoint]);

  const filteredRateCard = useMemo(() => {
    if (!agency) return [];
    const q = zoneFilter.trim().toLowerCase();
    const list = agency.rate_card || [];
    if (!q) return list;
    return list.filter(z => z.zone.toLowerCase().includes(q));
  }, [agency, zoneFilter]);

  if (!agency) return null;

  const sym = getCurrencySymbol(agency);
  const activeSur = getActiveSurchargesList(agency);
  const rateLabel = agency.exchange_rates.billing_currency === 'EUR' ? 'Euro' : 'BCV';
  const rateVal = agency.exchange_rates.billing_currency === 'EUR'
    ? agency.exchange_rates.bcv_eur
    : agency.exchange_rates.bcv_usd;

  const waUrl = (() => {
    const digits = String(agency.contact_phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const normalized = digits.startsWith('0') ? `58${digits.slice(1)}` : (digits.length === 10 ? `58${digits}` : digits);
    return `https://wa.me/${normalized}?text=${encodeURIComponent(`Hola, escribo desde AxonMarket sobre la cobertura y tarifas de ${agency.name}.`)}`;
  })();

  const handleSearch = async (e) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (clean.length < 3) return;
    setSearching(true);
    try {
      const res = await searchAddressSuggestions(clean);
      setSuggestions(res || []);
    } finally {
      setSearching(false);
    }
  };

  const handlePickSuggestion = async (s) => {
    const coords = await resolveSuggestionCoords(s);
    if (coords) {
      setTestPoint({ lat: coords.lat, lng: coords.lng });
      setTestLabel(coords.address || s.label);
      setFocusCenter({ lat: coords.lat, lng: coords.lng });
      setSuggestions([]);
    }
  };

  const handleFocusPolygon = (poly) => {
    setSelectedPolygonId(poly.id);
    const metrics = computePolygonMetrics(poly.points);
    if (metrics?.center) {
      setFocusCenter({ lat: metrics.center.lat, lng: metrics.center.lng });
    }
  };

  const handleMapClick = (latLng) => {
    setTestPoint(latLng);
    setTestLabel(`${latLng.lat.toFixed(5)}, ${latLng.lng.toFixed(5)}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-2xl w-full max-w-5xl max-h-[94vh] sm:max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-black text-lg sm:text-xl text-slate-900 dark:text-white truncate">
                {agency.name}
              </h2>
              {agency.is_master && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                  <Star size={10} /> Principal
                </span>
              )}
              {isEffectiveActive && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                  <CheckCircle2 size={10} /> {isSelected ? 'Elegida' : 'Activa por defecto'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{agency.city || 'Cobertura general'}</span>
              {agency.code && <span className="font-mono">· {agency.code}</span>}
              <span>· {visiblePublicCoverage.length + activePolygons.length} área(s) sombreada(s)</span>
              <span>· alcance máx. {agency.max_radius_km} km</span>
              {rateVal > 0 && <span className="font-mono">· {rateLabel}: {rateVal.toFixed(2)} Bs.</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>

        {/* Pestañas */}
        <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'map', label: 'Mapa de Cobertura', icon: MapPin, count: activePolygons.length || null },
            { id: 'tariffs', label: 'Tarifas y Zonas', icon: Layers, count: activePolygons.length + (agency.rate_card?.length || 0) || null },
            { id: 'info', label: 'Condiciones y Contacto', icon: ShieldCheck, count: null }
          ].map(({ id, label, icon: Icon, count }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
                {count > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    active ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'map' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Mapa real de la agencia */}
              <div className="lg:col-span-8 space-y-3">
                {/* Probador rápido de dirección */}
                <form onSubmit={handleSearch} className="relative">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Probar dirección (o haz clic en el mapa para ver si hay cobertura)..."
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {searching ? <Loader2 size={13} className="animate-spin" /> : <Navigation size={13} />}
                      <span>Probar</span>
                    </button>
                  </div>

                  {suggestions.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1 z-[500] bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                      {suggestions.map(s => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handlePickSuggestion(s)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 dark:hover:bg-blue-500/10 border-b last:border-b-0 border-slate-100 dark:border-zinc-800 cursor-pointer"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </form>

                {/* Resultado de prueba en el mapa */}
                {testResult && (
                  <div className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    testResult.inCoverage
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200'
                  }`}>
                    <div className="flex items-start gap-2 min-w-0">
                      {testResult.inCoverage
                        ? <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                        : <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />}
                      <div className="min-w-0">
                        <p className="font-black">
                          {testResult.inCoverage
                            ? `✅ Sí hay cobertura · ${testResult.label}`
                            : `⚠️ Fuera de cobertura · ${testResult.label}`}
                        </p>
                        <p className="text-[11px] opacity-85 truncate">
                          {testLabel ? `${testLabel} · ` : ''}~{testResult.distanceKm} km desde base
                          {testResult.estimatedMin ? ` · ~${testResult.estimatedMin} min` : ''}
                        </p>
                      </div>
                    </div>
                    {testResult.inCoverage && testResult.price !== null && (
                      <div className="text-right font-mono shrink-0">
                        <span className="font-black text-sm">
                          {testResult.symbol}{Number(testResult.price).toFixed(2)} {testResult.currency}
                        </span>
                        {testResult.priceBs > 0 && (
                          <span className="block text-[10px] opacity-80">{formatBs(testResult.priceBs)}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Lienzo de mapa real sombreado (solo lectura) */}
                <div className="h-[340px] sm:h-[410px] rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 relative">
                  <CoverageMapCanvas
                    containerClassName="w-full h-full relative"
                    hub={agency.hub}
                    bases={agency.bases || []}
                    maxRadiusKm={agency.max_radius_km}
                    rings={agency.distance_rings || []}
                    polygons={activePolygons}
                    publicCoverage={visiblePublicCoverage}
                    autoFitCoverage={true}
                    quotePoint={testPoint}
                    pricingMode={agency.pricing_mode || 'polygons'}
                    mapMode="explore"
                    showMeasures={Boolean(selectedPolygonId)}
                    selectedPolygonId={selectedPolygonId}
                    focusCenter={focusCenter}
                    isDark={isDark}
                    onMapClick={handleMapClick}
                    onPolygonSelect={(polyId) => {
                      const found = activePolygons.find(p => String(p.id) === String(polyId));
                      if (found) handleFocusPolygon(found);
                    }}
                  />
                </div>

                {/* Leyenda clara de sombreado real */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] px-1">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-zinc-200">
                    <span className="w-3.5 h-3.5 rounded-sm bg-emerald-500/30 border-2 border-emerald-500 inline-block" />
                    Área sombreada = Cobertura real confirmada
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
                    <span className="w-3.5 h-3.5 rounded-sm bg-slate-200/40 border border-slate-400 inline-block" />
                    Fuera del sombreado = Sin cobertura
                  </span>
                </div>

                {visiblePublicCoverage.length === 0 && activePolygons.length === 0 && (
                  <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                    ⚠️ <b>{agency.name}</b> aún no ha trazado sus zonas de cobertura con pines en el mapa. Cuando las marque en su Torre Logística aparecerán sombreadas exactamente aquí.
                  </div>
                )}
              </div>

              {/* Leyenda interactiva de zonas */}
              <div className="lg:col-span-4 space-y-3">
                <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3.5 space-y-2.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    Cobertura sombreada ({visiblePublicCoverage.length + activePolygons.length})
                  </h3>

                  {visiblePublicCoverage.length > 0 && (
                    <div className="space-y-1.5 pb-2 border-b border-slate-200 dark:border-zinc-800">
                      <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block">
                        🛡️ Áreas de cobertura pública
                      </span>
                      {visiblePublicCoverage.map(area => (
                        <button
                          key={area.id}
                          type="button"
                          onClick={() => {
                            const m = computePolygonMetrics(area.points);
                            if (m?.center) setFocusCenter({ lat: m.center.lat, lng: m.center.lng });
                          }}
                          className="w-full text-left border border-emerald-500/30 bg-emerald-500/5 rounded-xl p-2 flex items-center gap-2 text-xs font-bold cursor-pointer hover:border-emerald-500"
                        >
                          <span className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs" style={{ backgroundColor: area.color || '#10B981' }} />
                          <span className="truncate text-slate-900 dark:text-white">{area.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {activePolygons.length === 0 ? (
                    visiblePublicCoverage.length === 0 && (
                      <div className="text-xs text-slate-500 dark:text-zinc-400 py-4 text-center space-y-1">
                        <MapPin size={22} className="mx-auto opacity-40" />
                        <p className="font-semibold">Sin polígonos dibujados todavía</p>
                        <p className="text-[11px]">
                          Esta agencia aún no ha trazado sus zonas de cobertura con pines en el mapa.
                        </p>
                      </div>
                    )
                  ) : (
                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      {activePolygons.map(poly => {
                        const sel = selectedPolygonId === poly.id;
                        const motoBs = convertAgencyAmountToBs(poly.moto_price, agency);
                        return (
                          <button
                            key={poly.id}
                            type="button"
                            onClick={() => handleFocusPolygon(poly)}
                            className={`w-full text-left border rounded-xl p-2.5 transition-all cursor-pointer ${
                              sel
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10'
                                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white truncate">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0 border border-white shadow-xs"
                                  style={{ backgroundColor: poly.color || '#2F81F7' }}
                                />
                                <span className="truncate">{poly.name}</span>
                              </span>
                              <span className="font-mono font-black text-xs text-emerald-700 dark:text-emerald-400 shrink-0">
                                {sym}{Number(poly.moto_price || 0).toFixed(2)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-400 mt-1">
                              <span>
                                {poly.moto_km_incl ? `Hasta ${poly.moto_km_incl} km` : 'Tarifa fija'}
                                {poly.estimated_min ? ` · ~${poly.estimated_min} min` : ''}
                              </span>
                              {motoBs > 0 && <span className="font-mono">{formatBs(motoBs)}</span>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Bases operativas */}
                {agency.bases?.length > 0 && (
                  <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3.5 space-y-2">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                      Bases operativas ({agency.bases.length})
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {agency.bases.map(b => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setFocusCenter({ lat: b.lat, lng: b.lng })}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-[11px] font-bold text-slate-700 dark:text-zinc-200 cursor-pointer hover:border-blue-400"
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: b.color || '#2563EB' }} />
                          <span>{b.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'tariffs' && (
            <div className="space-y-5">
              {/* Polígonos trazados en mapa */}
              {activePolygons.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    Zonas trazadas en el mapa ({activePolygons.length})
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                          <th className="py-2.5 px-3">Zona</th>
                          <th className="py-2.5 px-3 text-right">Moto</th>
                          {agency.car_enabled && <th className="py-2.5 px-3 text-right">Carro</th>}
                          <th className="py-2.5 px-3">Km incl. / Extra</th>
                          <th className="py-2.5 px-3">Recargos zona</th>
                          <th className="py-2.5 px-3 text-right">Tiempo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activePolygons.map(p => {
                          const motoBs = convertAgencyAmountToBs(p.moto_price, agency);
                          const carBs = convertAgencyAmountToBs(p.car_price, agency);
                          return (
                            <tr key={p.id} className="border-b last:border-b-0 border-slate-100 dark:border-zinc-800/70">
                              <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                                <span className="inline-flex items-center gap-2">
                                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#2F81F7' }} />
                                  {p.name}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                <span className="font-black text-emerald-700 dark:text-emerald-400">{sym}{Number(p.moto_price || 0).toFixed(2)}</span>
                                {motoBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(motoBs)}</span>}
                              </td>
                              {agency.car_enabled && (
                                <td className="py-2.5 px-3 text-right font-mono">
                                  <span className="font-black text-blue-600 dark:text-blue-400">{sym}{Number(p.car_price || 0).toFixed(2)}</span>
                                  {carBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(carBs)}</span>}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-zinc-400 font-mono">
                                {Number(p.moto_km_incl || 0) > 0
                                  ? `${p.moto_km_incl} km · +${sym}${Number(p.moto_extra_per_km || 0).toFixed(2)}/km`
                                  : 'Tarifa fija'}
                              </td>
                              <td className="py-2.5 px-3 text-[10px] text-slate-500 dark:text-zinc-400">
                                {[
                                  Number(p.rain_usd) > 0 ? `Lluvia +${sym}${Number(p.rain_usd).toFixed(2)}` : null,
                                  Number(p.night_usd) > 0 ? `Noche +${sym}${Number(p.night_usd).toFixed(2)}` : null,
                                  Number(p.contingency_usd) > 0 ? `Cont. +${sym}${Number(p.contingency_usd).toFixed(2)}` : null
                                ].filter(Boolean).join(' · ') || 'Según global'}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-500 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1"><Clock size={11} /> ~{p.estimated_min || 25} min</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Anillos concéntricos por distancia */}
              {agency.distance_rings?.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    Anillos por distancia ({agency.distance_rings.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {agency.distance_rings.map((r, i) => {
                      const motoBs = convertAgencyAmountToBs(r.moto_price, agency);
                      return (
                        <div key={r.id || i} className="border border-slate-200 dark:border-zinc-800 rounded-xl p-3 bg-slate-50 dark:bg-zinc-950 space-y-1 text-xs">
                          <div className="flex items-center gap-2 font-bold">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color || '#2F81F7' }} />
                            <span>{r.label || `Anillo ${i + 1}`}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono">{r.min_km}–{r.max_km} km</p>
                          <div className="flex items-baseline justify-between font-mono pt-1">
                            <span className="font-black text-emerald-700 dark:text-emerald-400">
                              Moto {sym}{Number(r.moto_price || 0).toFixed(2)}
                            </span>
                            {agency.car_enabled && (
                              <span className="font-bold text-blue-600 dark:text-blue-400">
                                Carro {sym}{Number(r.car_price || 0).toFixed(2)}
                              </span>
                            )}
                          </div>
                          {motoBs > 0 && <p className="text-[10px] font-mono text-slate-500">{formatBs(motoBs)}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sectores manuales rate_card */}
              {agency.rate_card?.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                      Sectores tarifados ({agency.rate_card.length})
                    </h3>
                    <div className="relative w-full sm:w-64">
                      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Filtrar sector..."
                        value={zoneFilter}
                        onChange={e => setZoneFilter(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                          <th className="py-2.5 px-3">Sector / Zona</th>
                          <th className="py-2.5 px-3 text-right">Moto</th>
                          {agency.car_enabled && <th className="py-2.5 px-3 text-right">Carro</th>}
                          <th className="py-2.5 px-3 text-right">Tiempo est.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRateCard.map(z => {
                          const motoBs = convertAgencyAmountToBs(z.moto_price, agency);
                          const carBs = convertAgencyAmountToBs(z.car_price, agency);
                          return (
                            <tr key={z.id} className="border-b last:border-b-0 border-slate-100 dark:border-zinc-800/70">
                              <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-zinc-200">{z.zone}</td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                <span className="font-black text-emerald-700 dark:text-emerald-400">{sym}{Number(z.moto_price || 0).toFixed(2)}</span>
                                {motoBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(motoBs)}</span>}
                              </td>
                              {agency.car_enabled && (
                                <td className="py-2.5 px-3 text-right font-mono">
                                  <span className="font-black text-blue-600 dark:text-blue-400">{sym}{Number(z.car_price || 0).toFixed(2)}</span>
                                  {carBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(carBs)}</span>}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right text-slate-500">~{z.estimated_min} min</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activePolygons.length === 0 && !agency.distance_rings?.length && !agency.rate_card?.length && (
                <div className="border border-dashed border-slate-200 dark:border-zinc-800 rounded-2xl p-8 text-center text-xs text-slate-500">
                  Esta agencia opera con su tarifa base ({sym}{agency.moto_base_fee.toFixed(2)} hasta {agency.moto_base_km} km, extra +{sym}{agency.moto_per_km.toFixed(2)}/km). Cuando agregue zonas en el mapa aparecerán aquí.
                </div>
              )}
            </div>
          )}

          {activeTab === 'info' && (
            <div className="space-y-4 text-xs">
              {agency.business_model && (
                <div className="border border-blue-200 dark:border-blue-500/25 rounded-2xl p-4 space-y-3 bg-blue-50/50 dark:bg-blue-500/5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-black text-xs uppercase tracking-wider text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                      <Briefcase size={14} className="text-blue-600" /> Modelos de Negocio, Cortes y Pagos
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300">
                      {FISCAL_MODELS.find(f => f.id === agency.business_model.fiscal_model)?.shortLabel || 'Modelo A · Comisión'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(agency.business_model.enabled_commercial_models || []).map(mid => {
                      const cm = COMMERCIAL_MODELS.find(m => m.id === mid);
                      if (!cm) return null;
                      const isDef = agency.business_model.default_commercial_model === mid;
                      return (
                        <span
                          key={mid}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDef
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200'
                          }`}
                        >
                          {cm.code}: {cm.shortLabel}{isDef ? ' ★' : ''}
                        </span>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-[11px]">
                    <div className="rounded-xl p-2.5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                      <span className="block text-[9px] font-bold uppercase text-slate-500">Ciclo de Corte</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {getCutoffFrequencyLabel(agency.business_model.cutoff_frequency, agency.business_model.cutoff_interval_days)}
                        {agency.business_model.cutoff_frequency === 'weekly' && (
                          <span className="font-normal text-slate-500">
                            {' '}({WEEKDAYS.find(w => w.id === agency.business_model.weekly_cutoff_day)?.short} → pago {WEEKDAYS.find(w => w.id === agency.business_model.weekly_pay_day)?.short})
                          </span>
                        )}
                        {agency.business_model.cutoff_frequency === 'monthly' && Number(agency.business_model.monthly_cutoff_day) > 1 && (
                          <span className="font-normal text-slate-500">
                            {' '}(desde día {agency.business_model.monthly_cutoff_day})
                          </span>
                        )}
                      </span>
                      {['every_n_days', 'biweekly', 'custom'].includes(agency.business_model.cutoff_frequency) && (() => {
                        const w = computeCutoffWindow(agency.business_model);
                        return (
                          <span className="block text-[10px] font-mono text-slate-500 mt-0.5">
                            {w.startDate.slice(5)} → {w.endDate.slice(5)}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="rounded-xl p-2.5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                      <span className="block text-[9px] font-bold uppercase text-slate-500">Tasa BCV Aplicada</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {RATE_POLICIES.find(r => r.id === agency.business_model.rate_policy)?.shortLabel || 'BCV día del viaje'}
                      </span>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                      <span className="block text-[9px] font-bold uppercase text-slate-500">Crédito / Espera</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {agency.business_model.credit_limit_usd > 0 ? `Lím. $${agency.business_model.credit_limit_usd}` : 'Sin límite'}
                        {agency.business_model.cancel_wait_fee_usd > 0 ? ` · Ret. $${Number(agency.business_model.cancel_wait_fee_usd).toFixed(2)}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 dark:text-zinc-300 space-y-1">
                    <p>
                      <span className="text-slate-500">Formas de pago aceptadas:</span>{' '}
                      <b>
                        {(agency.business_model.accepted_payments || [])
                          .map(pid => PAYMENT_METHODS_OPTIONS.find(p => p.id === pid)?.label)
                          .filter(Boolean)
                          .join(', ')}
                      </b>
                    </p>
                    {agency.business_model.enabled_commercial_models?.includes('cod') && (
                      <p>
                        <span className="text-slate-500">Contra Entrega (COD):</span>{' '}
                        <b>Disponible</b> (comisión recaudo {agency.business_model.cod_fee_pct}%).
                      </p>
                    )}
                    {agency.business_model.custom_terms_note && (
                      <p className="italic text-slate-600 dark:text-zinc-400 pt-0.5">
                        “{agency.business_model.custom_terms_note}”
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3 bg-slate-50 dark:bg-zinc-950">
                <h3 className="font-black text-xs uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                  <DollarSign size={14} className="text-emerald-600" /> Tarifas Base y Tasa Oficial
                </h3>
                {agency.moto_enabled && (
                  <div className="flex items-center justify-between py-2 border-b border-slate-200 dark:border-zinc-800">
                    <span className="flex items-center gap-1.5 font-bold"><Bike size={14} className="text-emerald-600" /> Moto</span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                      {sym}{agency.moto_base_fee.toFixed(2)} ({agency.moto_base_km} km) · +{sym}{agency.moto_per_km.toFixed(2)}/km
                    </span>
                  </div>
                )}
                {agency.car_enabled && (
                  <div className="flex items-center justify-between py-2 border-b border-slate-200 dark:border-zinc-800">
                    <span className="flex items-center gap-1.5 font-bold"><Car size={14} className="text-blue-600" /> Carro</span>
                    <span className="font-mono font-black text-blue-600 dark:text-blue-400">
                      {sym}{agency.car_base_fee.toFixed(2)} ({agency.car_base_km} km) · +{sym}{agency.car_per_km.toFixed(2)}/km
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">Tasa {rateLabel} publicada</span>
                  <span className="font-mono font-bold">{rateVal > 0 ? `${rateVal.toFixed(2)} Bs.` : 'No publicada'}</span>
                </div>
                {agency.updated_at && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Última actualización</span>
                    <span className="font-mono">{fmtDate(agency.updated_at)}</span>
                  </div>
                )}
              </div>

              <div className="border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3 bg-slate-50 dark:bg-zinc-950">
                <h3 className="font-black text-xs uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                  Recargos y Contacto
                </h3>
                {activeSur.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {activeSur.map(s => (
                      <span key={s.key} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-300 font-mono font-bold text-[11px]">
                        {s.label}: +{sym}{s.amount.toFixed(2)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500">Sin recargos globales activos.</p>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-1.5">
                  <p><span className="text-slate-500">Ciudad:</span> <b>{agency.city || 'General'}</b></p>
                  {agency.contact_name && <p><span className="text-slate-500">Responsable:</span> <b>{agency.contact_name}</b></p>}
                  {agency.contact_phone && <p><span className="text-slate-500">Teléfono:</span> <b className="font-mono">{agency.contact_phone}</b></p>}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                    >
                      <MessageCircle size={14} /> Contactar por WhatsApp
                    </a>
                  )}
                </div>
              </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer fijo */}
        <div className="p-4 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Al elegir esta agencia, sus zonas dibujadas filtrarán automáticamente la disponibilidad de delivery en tu tienda.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => onSelect?.(agency)}
              disabled={isSelected || saving}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
                isEffectiveActive
                  ? 'bg-emerald-600 text-white opacity-90'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              } disabled:opacity-60`}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : isEffectiveActive ? <CheckCircle2 size={14} /> : <Truck size={14} />}
              <span>
                {isSelected
                  ? 'Agencia seleccionada'
                  : isEffectiveActive
                    ? 'Fijar como mi agencia'
                    : 'Seleccionar esta agencia'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

