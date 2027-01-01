import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Truck, Search, MapPin, CheckCircle2, Clock,
  LayoutGrid, Table2, RefreshCw, Loader2, MessageCircle,
  Star, Bike, Car, CloudRain, Moon, Timer, AlertTriangle,
  Calculator, X, Eye, Radio
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchPublicDeliveryAgencies,
  subscribeToAgenciesChanges,
  convertAgencyAmountToBs,
  formatBs,
  getCurrencySymbol,
  getActiveSurchargesList,
  calculateAgencyQuote
} from '../../agency/services/agencyTariffSyncService';

function fmtRelativeDate(iso) {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return null;
  }
}

export default function LogisticsAgenciesPage() {
  const [agencies, setAgencies] = useState([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [savingId, setSavingId] = useState(null);

  // Filtros y vista
  const [searchTerm, setSearchTerm] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recommended'); // 'recommended' | 'price_asc' | 'name'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'

  // Cotizador rápido comparativo
  const [quoteVehicle, setQuoteVehicle] = useState('moto'); // 'moto' | 'car'
  const [quoteDistanceKm, setQuoteDistanceKm] = useState('3');
  const [quoteSector, setQuoteSector] = useState('');
  const [quoteSurcharges, setQuoteSurcharges] = useState({
    rain: false,
    night: false,
    wait: false,
    contingency: false
  });

  // Modal de tarifario completo por sectores
  const [rateModalAgency, setRateModalAgency] = useState(null);
  const [rateModalSearch, setRateModalSearch] = useState('');

  const workspaceId = localStorage.getItem('activeWorkspace') || '';
  const mountedRef = useRef(true);

  const loadAgencies = useCallback(async ({ silent = false } = {}) => {
    if (silent) setSyncing(true);
    else setLoading(true);
    try {
      const [{ agencies: list }, wsRes] = await Promise.all([
        fetchPublicDeliveryAgencies(),
        workspaceId && workspaceId !== 'default_workspace'
          ? supabase
              .from('workspaces')
              .select('default_agency_id, config')
              .eq('id', workspaceId)
              .maybeSingle()
          : Promise.resolve({ data: null })
      ]);

      if (!mountedRef.current) return;
      setAgencies(list);
      setLastSyncAt(new Date());

      const ws = wsRes?.data;
      if (ws?.default_agency_id) {
        setSelectedAgencyId(ws.default_agency_id);
      } else if (ws?.config?.default_agency_id) {
        setSelectedAgencyId(ws.config.default_agency_id);
      }
    } catch (err) {
      console.error('Error cargando agencias de logística:', err);
      if (!silent) toast.error('No se pudieron cargar las agencias de delivery.');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setSyncing(false);
      }
    }
  }, [workspaceId]);

  useEffect(() => {
    mountedRef.current = true;
    loadAgencies({ silent: false });

    // Suscripción en tiempo real a nuevas agencias y cambios de tarifas / tasas
    const unsubscribe = subscribeToAgenciesChanges(() => {
      if (!mountedRef.current) return;
      setRealtimeLive(true);
      loadAgencies({ silent: true });
    });
    setRealtimeLive(true);

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [loadAgencies]);

  const handleSelectAgency = async (agency) => {
    if (!workspaceId || workspaceId === 'default_workspace') {
      toast.error('Inicia sesión con tu comercio para guardar una agencia.');
      return;
    }

    const nextId = agency ? agency.id : null;
    setSavingId(nextId || '__default__');
    try {
      const { error } = await supabase
        .from('workspaces')
        .update({ default_agency_id: nextId })
        .eq('id', workspaceId);

      if (error) {
        const { data: wsRow } = await supabase
          .from('workspaces')
          .select('config')
          .eq('id', workspaceId)
          .maybeSingle();
        const nextConfig = {
          ...(wsRow?.config || {}),
          default_agency_id: nextId,
          default_agency_name: agency ? agency.name : null
        };
        const { error: cfgErr } = await supabase
          .from('workspaces')
          .update({ config: nextConfig })
          .eq('id', workspaceId);
        if (cfgErr) throw cfgErr;
      }

      setSelectedAgencyId(nextId);
      if (agency) {
        toast.success(`Ahora tus envíos se despacharán con ${agency.name}`);
      } else {
        toast.success('Volviste a la agencia principal por defecto de AxonMarket');
      }
    } catch (err) {
      console.error('Error guardando agencia preferida:', err);
      toast.error('No se pudo actualizar tu agencia de delivery.');
    } finally {
      setSavingId(null);
    }
  };

  const cities = useMemo(() => {
    const set = new Set();
    agencies.forEach(a => {
      if (a.city && String(a.city).trim()) set.add(String(a.city).trim());
    });
    return Array.from(set).sort();
  }, [agencies]);

  const allPublishedSectors = useMemo(() => {
    const set = new Set();
    agencies.forEach(a => {
      (a.rate_card || []).forEach(z => {
        if (z.zone) set.add(z.zone);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [agencies]);

  // Calcular cotización en vivo para cada agencia según el cotizador
  const quotesByAgencyId = useMemo(() => {
    const map = {};
    agencies.forEach(a => {
      map[String(a.id)] = calculateAgencyQuote(a, {
        vehicleType: quoteVehicle,
        sectorQuery: quoteSector,
        distanceKm: Number(quoteDistanceKm) || 0,
        ...quoteSurcharges
      });
    });
    return map;
  }, [agencies, quoteVehicle, quoteSector, quoteDistanceKm, quoteSurcharges]);

  const bestQuoteId = useMemo(() => {
    let minVal = Infinity;
    let bestId = null;
    agencies.forEach(a => {
      const q = quotesByAgencyId[String(a.id)];
      if (q?.available && q.total > 0 && q.total < minVal) {
        minVal = q.total;
        bestId = String(a.id);
      }
    });
    return agencies.length > 1 ? bestId : null;
  }, [agencies, quotesByAgencyId]);

  const filteredAgencies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = agencies.filter(a => {
      const matchesCity = cityFilter === 'all' || (a.city || '').toLowerCase() === cityFilter.toLowerCase();
      if (!matchesCity) return false;
      if (!q) return true;
      const inName = (a.name || '').toLowerCase().includes(q);
      const inCity = (a.city || '').toLowerCase().includes(q);
      const inCode = (a.code || '').toLowerCase().includes(q);
      const inZones = (a.coverage_zones || []).some(z => z.toLowerCase().includes(q));
      const inRates = (a.rate_card || []).some(z => z.zone.toLowerCase().includes(q));
      return inName || inCity || inCode || inZones || inRates;
    });

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => {
        const qa = quotesByAgencyId[String(a.id)];
        const qb = quotesByAgencyId[String(b.id)];
        const va = qa?.available ? qa.total : 99999;
        const vb = qb?.available ? qb.total : 99999;
        return va - vb;
      });
    } else if (sortBy === 'name') {
      list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else {
      list = [...list].sort((a, b) => {
        if (String(a.id) === String(selectedAgencyId)) return -1;
        if (String(b.id) === String(selectedAgencyId)) return 1;
        if (a.is_master && !b.is_master) return -1;
        if (!a.is_master && b.is_master) return 1;
        const qa = quotesByAgencyId[String(a.id)];
        const qb = quotesByAgencyId[String(b.id)];
        return (qa?.available ? qa.total : 99999) - (qb?.available ? qb.total : 99999);
      });
    }

    return list;
  }, [agencies, searchTerm, cityFilter, sortBy, selectedAgencyId, quotesByAgencyId]);

  const activeAgencyObj = useMemo(() => {
    if (selectedAgencyId) {
      return agencies.find(a => String(a.id) === String(selectedAgencyId)) || null;
    }
    return agencies.find(a => a.is_master) || agencies[0] || null;
  }, [agencies, selectedAgencyId]);

  const usingDefaultMaster = !selectedAgencyId && Boolean(activeAgencyObj);

  const lowestQuoteInfo = useMemo(() => {
    let best = null;
    agencies.forEach(a => {
      const q = quotesByAgencyId[String(a.id)];
      if (q?.available && q.total > 0 && (!best || q.total < best.total)) {
        best = { total: q.total, symbol: q.symbol, totalBs: q.totalBs, name: a.name };
      }
    });
    return best;
  }, [agencies, quotesByAgencyId]);

  const buildWhatsAppLink = (phone, agencyName) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const normalized = digits.startsWith('0') ? `58${digits.slice(1)}` : (digits.length === 10 ? `58${digits}` : digits);
    const msg = encodeURIComponent(`Hola, escribo desde AxonMarket sobre las tarifas de delivery de ${agencyName}.`);
    return `https://wa.me/${normalized}?text=${msg}`;
  };

  const renderRateLine = (agency, fee, km, perKm, colorCls = 'text-emerald-700 dark:text-emerald-400') => {
    const sym = getCurrencySymbol(agency);
    const bs = convertAgencyAmountToBs(fee, agency);
    return (
      <div className="space-y-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-lg font-black font-mono ${colorCls}`}>
            {sym}{Number(fee || 0).toFixed(2)} <span className="text-[10px] font-sans font-bold text-slate-500">{agency.exchange_rates.billing_currency}</span>
          </span>
          {bs > 0 && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
              {formatBs(bs)}
            </span>
          )}
        </div>
        <p className="text-[10px] text-slate-500 dark:text-zinc-400">
          Incluye hasta <b>{km} km</b> · extra <b>+{sym}{Number(perKm || 0).toFixed(2)}/km</b>
        </p>
      </div>
    );
  };

  const modalFilteredZones = useMemo(() => {
    if (!rateModalAgency) return [];
    const q = rateModalSearch.trim().toLowerCase();
    const list = rateModalAgency.rate_card || [];
    if (!q) return list;
    return list.filter(z => z.zone.toLowerCase().includes(q));
  }, [rateModalAgency, rateModalSearch]);

  const toggleSurcharge = (key) => {
    setQuoteSurcharges(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="max-w-7xl mx-auto p-3 sm:p-6 space-y-5">
      {/* Encabezado */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center shrink-0">
            <Truck size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Logística y Agencias de Delivery
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                <Radio size={10} className={realtimeLive ? 'animate-pulse' : ''} />
                Tarifas en vivo
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
              Todas las agencias aliadas y sus tarifas reales (Moto, Carro, sectores, recargos y conversión a Bolívares) sincronizadas automáticamente.
            </p>
            {lastSyncAt && (
              <p className="text-[10px] text-slate-400 dark:text-zinc-500 mt-1">
                Última sincronización: {fmtRelativeDate(lastSyncAt.toISOString())}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadAgencies({ silent: true })}
          disabled={loading || syncing}
          className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-2 border border-slate-200 dark:border-zinc-700 transition-colors cursor-pointer self-start md:self-auto"
        >
          <RefreshCw size={14} className={(loading || syncing) ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* KPIs resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Agencias Activas
          </p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {agencies.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
            Sincronizadas desde Logística
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Tu Agencia Activa
          </p>
          <p className="text-base sm:text-lg font-black text-blue-600 dark:text-blue-400 mt-1 truncate">
            {activeAgencyObj ? activeAgencyObj.name : 'Por asignar'}
          </p>
          {usingDefaultMaster && (
            <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
              Principal AxonMarket por defecto
            </p>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Mejor Cotización Actual
          </p>
          {lowestQuoteInfo ? (
            <>
              <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                {lowestQuoteInfo.symbol}{lowestQuoteInfo.total.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                {lowestQuoteInfo.totalBs > 0 ? `${formatBs(lowestQuoteInfo.totalBs)} · ` : ''}
                {lowestQuoteInfo.name}
              </p>
            </>
          ) : (
            <p className="text-lg font-bold text-slate-400 mt-1">Sin tarifas</p>
          )}
        </div>
      </div>

      {/* Cotizador rápido comparativo por pedido */}
      <div className="bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator size={17} className="text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
              Cotizador rápido comparativo por pedido
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-zinc-400">
            Calcula al instante cuánto cobra cada agencia según distancia, sector y recargos.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Vehículo */}
          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400 mb-1">
              Vehículo
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700">
              <button
                type="button"
                onClick={() => setQuoteVehicle('moto')}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  quoteVehicle === 'moto'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-300'
                }`}
              >
                <Bike size={14} /> Moto
              </button>
              <button
                type="button"
                onClick={() => setQuoteVehicle('car')}
                className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  quoteVehicle === 'car'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-300'
                }`}
              >
                <Car size={14} /> Carro
              </button>
            </div>
          </div>

          {/* Sector */}
          <div className="md:col-span-4">
            <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400 mb-1">
              Sector / Zona (opcional)
            </label>
            <select
              value={quoteSector}
              onChange={e => setQuoteSector(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="">Usar cálculo por distancia (km)</option>
              {allPublishedSectors.map(sec => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>

          {/* Distancia */}
          <div className="md:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400 mb-1">
              Distancia (km)
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={quoteDistanceKm}
              onChange={e => { setQuoteSector(''); setQuoteDistanceKm(e.target.value); }}
              disabled={Boolean(quoteSector)}
              placeholder="Ej. 5"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
            />
          </div>

          {/* Recargos */}
          <div className="md:col-span-3 flex flex-wrap gap-1.5">
            {[
              { key: 'rain', label: 'Lluvia', icon: CloudRain },
              { key: 'night', label: 'Nocturno', icon: Moon },
              { key: 'wait', label: 'Espera', icon: Timer },
              { key: 'contingency', label: 'Contingencia', icon: AlertTriangle }
            ].map(({ key, label, icon: Icon }) => {
              const active = quoteSurcharges[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleSurcharge(key)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Icon size={12} /> {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Barra de filtros + toggle vista */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar agencia, ciudad o sector de cobertura..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={cityFilter}
            onChange={e => setCityFilter(e.target.value)}
            className="px-3 py-2.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="all">Todas las ciudades</option>
            {cities.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            className="px-3 py-2.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            <option value="recommended">Recomendadas</option>
            <option value="price_asc">Menor precio estimado</option>
            <option value="name">Nombre A–Z</option>
          </select>

          <div className="hidden md:flex items-center bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${viewMode === 'cards' ? 'bg-white dark:bg-zinc-900 text-blue-600 shadow-xs' : 'text-slate-500'}`}
              title="Vista de tarjetas"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${viewMode === 'table' ? 'bg-white dark:bg-zinc-900 text-blue-600 shadow-xs' : 'text-slate-500'}`}
              title="Vista comparativa en tabla"
            >
              <Table2 size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Estado de carga / vacío */}
      {loading ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-12 text-center text-slate-500 flex flex-col items-center gap-3">
          <Loader2 size={28} className="animate-spin text-blue-600" />
          <p className="text-sm font-medium">Sincronizando agencias y tarifas...</p>
        </div>
      ) : filteredAgencies.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-12 text-center text-slate-500">
          <Truck size={36} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">No se encontraron agencias de delivery</p>
          <p className="text-xs mt-1">Intenta cambiar el filtro de ciudad o el término de búsqueda.</p>
        </div>
      ) : viewMode === 'table' ? (
        /* Vista comparativa en tabla (Desktop) */
        <div className="hidden md:block bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <th className="py-3.5 px-4">Agencia</th>
                  <th className="py-3.5 px-4">Moto (Base / km)</th>
                  <th className="py-3.5 px-4">Carro (Base / km)</th>
                  <th className="py-3.5 px-4">Recargos</th>
                  <th className="py-3.5 px-4">Cotización Pedido</th>
                  <th className="py-3.5 px-4">Sectores</th>
                  <th className="py-3.5 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredAgencies.map(agency => {
                  const isSelected = String(activeAgencyObj?.id) === String(agency.id);
                  const isSaving = savingId === agency.id;
                  const sym = getCurrencySymbol(agency);
                  const activeSur = getActiveSurchargesList(agency);
                  const quote = quotesByAgencyId[String(agency.id)];
                  const isBest = bestQuoteId && bestQuoteId === String(agency.id);
                  const rateVal = agency.exchange_rates.billing_currency === 'EUR'
                    ? agency.exchange_rates.bcv_eur
                    : agency.exchange_rates.bcv_usd;

                  return (
                    <tr
                      key={agency.id}
                      className={`border-b border-slate-100 dark:border-zinc-800/70 transition-colors ${
                        isSelected ? 'bg-blue-50/50 dark:bg-blue-500/5' : 'hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white text-sm">{agency.name}</span>
                          {agency.is_master && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                              Principal
                            </span>
                          )}
                          {isBest && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                              Más económica
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {agency.city || '—'}
                          {rateVal > 0 ? ` · Tasa ${agency.exchange_rates.billing_currency === 'EUR' ? 'EUR' : 'BCV'}: ${rateVal.toFixed(2)}` : ''}
                        </p>
                      </td>

                      <td className="py-4 px-4 text-xs">
                        {agency.moto_enabled ? (
                          <div className="font-mono">
                            <span className="font-black text-emerald-700 dark:text-emerald-400">{sym}{agency.moto_base_fee.toFixed(2)}</span>
                            <span className="block text-[10px] text-slate-500">
                              {agency.moto_base_km} km incl. · +{sym}{agency.moto_per_km.toFixed(2)}/km
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">No activo</span>
                        )}
                      </td>

                      <td className="py-4 px-4 text-xs">
                        {agency.car_enabled ? (
                          <div className="font-mono">
                            <span className="font-black text-blue-600 dark:text-blue-400">{sym}{agency.car_base_fee.toFixed(2)}</span>
                            <span className="block text-[10px] text-slate-500">
                              {agency.car_base_km} km incl. · +{sym}{agency.car_per_km.toFixed(2)}/km
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">No activo</span>
                        )}
                      </td>

                      <td className="py-4 px-4 text-[11px]">
                        {activeSur.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {activeSur.map(s => (
                              <span key={s.key} className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25 font-mono text-[10px]">
                                {s.label}: +{sym}{s.amount.toFixed(2)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Sin recargos</span>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        {quote?.available ? (
                          <div className="font-mono">
                            <span className="font-black text-slate-900 dark:text-white text-sm">
                              {quote.symbol}{quote.total.toFixed(2)}
                            </span>
                            {quote.totalBs > 0 && (
                              <span className="block text-[10px] text-slate-500">{formatBs(quote.totalBs)}</span>
                            )}
                            {quote.matchedSector && (
                              <span className="block text-[10px] text-blue-600 dark:text-blue-400">Sector: {quote.matchedSector}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">{quote?.reason || '—'}</span>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        {agency.rate_card.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => { setRateModalAgency(agency); setRateModalSearch(''); }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-zinc-700 text-[11px] font-bold cursor-pointer"
                          >
                            <Eye size={12} /> Ver ({agency.rate_card.length})
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500">Por km</span>
                        )}
                      </td>

                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectAgency(agency)}
                          disabled={String(selectedAgencyId) === String(agency.id) || isSaving}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          {isSaving ? <Loader2 size={13} className="animate-spin" /> : isSelected ? <CheckCircle2 size={13} /> : null}
                          <span>{isSelected ? 'Activa' : 'Elegir'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Vista de tarjetas comparativas (Responsive Mobile + Desktop) */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAgencies.map(agency => {
            const isExplicitlySelected = String(selectedAgencyId) === String(agency.id);
            const isEffectiveActive = String(activeAgencyObj?.id) === String(agency.id);
            const isSaving = savingId === agency.id;
            const waUrl = buildWhatsAppLink(agency.contact_phone, agency.name);
            const sym = getCurrencySymbol(agency);
            const activeSur = getActiveSurchargesList(agency);
            const quote = quotesByAgencyId[String(agency.id)];
            const isBest = bestQuoteId && bestQuoteId === String(agency.id);
            const rateLabel = agency.exchange_rates.billing_currency === 'EUR' ? 'Euro' : 'BCV';
            const rateVal = agency.exchange_rates.billing_currency === 'EUR'
              ? agency.exchange_rates.bcv_eur
              : agency.exchange_rates.bcv_usd;

            return (
              <div
                key={agency.id}
                className={`bg-white dark:bg-zinc-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all shadow-xs ${
                  isEffectiveActive
                    ? 'border-blue-500 ring-2 ring-blue-500/15'
                    : 'border-slate-200 dark:border-zinc-800 hover:border-blue-300 dark:hover:border-zinc-600'
                }`}
              >
                <div className="space-y-3">
                  {/* Cabecera */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-black text-slate-900 dark:text-white text-base leading-tight truncate">
                        {agency.name}
                      </h3>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                        {agency.code && <span className="font-mono">{agency.code}</span>}
                        {rateVal > 0 && (
                          <span className="font-mono">
                            {rateLabel}: {rateVal.toFixed(2)} Bs.
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      Activa
                    </span>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isEffectiveActive && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
                        <CheckCircle2 size={11} /> {isExplicitlySelected ? 'Tu agencia elegida' : 'Tu agencia actual (AxonMarket)'}
                      </span>
                    )}
                    {agency.is_master && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                        <Star size={10} /> Principal
                      </span>
                    )}
                    {isBest && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                        Más económica
                      </span>
                    )}
                  </div>

                  {/* Resultado del cotizador para este pedido */}
                  {quote?.available ? (
                    <div className="bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/25 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                          Pedido ({quoteVehicle === 'car' ? 'Carro' : 'Moto'}{quote.matchedSector ? ` · ${quote.matchedSector}` : ` · ${quoteDistanceKm || 0} km`})
                        </span>
                        {quote.estimatedMin && (
                          <span className="text-[10px] text-slate-500 dark:text-zinc-400 inline-flex items-center gap-1">
                            <Clock size={10} /> ~{quote.estimatedMin} min est.
                          </span>
                        )}
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <span className="text-lg font-black text-blue-700 dark:text-blue-300">
                          {quote.symbol}{quote.total.toFixed(2)}
                        </span>
                        {quote.totalBs > 0 && (
                          <span className="block text-[10px] text-slate-500 dark:text-zinc-400">
                            {formatBs(quote.totalBs)}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50 dark:bg-zinc-950 border border-dashed border-slate-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-[11px] text-slate-500">
                      {quote?.reason || 'No disponible para esta modalidad'}
                    </div>
                  )}

                  {/* Bloque de Tarifas Moto / Carro */}
                  <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                    {agency.moto_enabled && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                          <Bike size={12} className="text-emerald-600" /> Tarifa Moto
                        </span>
                        {renderRateLine(agency, agency.moto_base_fee, agency.moto_base_km, agency.moto_per_km)}
                      </div>
                    )}

                    {agency.car_enabled && (
                      <div className={`space-y-1 ${agency.moto_enabled ? 'pt-2.5 border-t border-slate-200 dark:border-zinc-800' : ''}`}>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                          <Car size={12} className="text-blue-600" /> Tarifa Carro
                        </span>
                        {renderRateLine(
                          agency,
                          agency.car_base_fee,
                          agency.car_base_km,
                          agency.car_per_km,
                          'text-blue-600 dark:text-blue-400'
                        )}
                      </div>
                    )}

                    {/* Recargos vigentes */}
                    {activeSur.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-200 dark:border-zinc-800 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                          Recargos aplicables
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeSur.map(s => (
                            <span
                              key={s.key}
                              className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-300 font-mono text-[10px]"
                            >
                              {s.label}: +{sym}{s.amount.toFixed(2)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Tarifas por sector */}
                    <div className="pt-2.5 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
                      {agency.rate_card.length > 0 ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-700 dark:text-zinc-300">
                              Sectores publicados ({agency.rate_card.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => { setRateModalAgency(agency); setRateModalSearch(''); }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              <Eye size={12} /> Ver tarifario completo
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {agency.rate_card.slice(0, 4).map((z) => (
                              <span key={z.id} className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 font-mono text-[10px] text-slate-700 dark:text-zinc-300">
                                {z.zone}: {sym}{Number(z.moto_price || 0).toFixed(2)}
                              </span>
                            ))}
                            {agency.rate_card.length > 4 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-zinc-800 text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                                +{agency.rate_card.length - 4} más
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                          <span>Modalidad de cobro</span>
                          <span className="font-semibold text-slate-700 dark:text-zinc-300">Base + km adicional</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cobertura */}
                  <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-400">
                    <MapPin size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-bold text-slate-800 dark:text-zinc-200">{agency.city || 'Cobertura general'}</span>
                      {agency.coverage_zones.length > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {agency.coverage_zones.slice(0, 6).join(' · ')}
                          {agency.coverage_zones.length > 6 ? ` (+${agency.coverage_zones.length - 6})` : ''}
                        </p>
                      )}
                      {agency.updated_at && (
                        <p className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5">
                          Tarifas actualizadas: {fmtRelativeDate(agency.updated_at)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Contacto */}
                  {(agency.contact_name || agency.contact_phone) && (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-zinc-400 pt-1">
                      <span className="truncate">
                        {agency.contact_name ? `Contacto: ${agency.contact_name}` : agency.contact_phone}
                      </span>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-bold text-[11px] shrink-0 hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle size={12} /> WhatsApp
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Botón de selección */}
                <button
                  type="button"
                  onClick={() => handleSelectAgency(agency)}
                  disabled={isExplicitlySelected || isSaving}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    isEffectiveActive
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                  }`}
                >
                  {isSaving ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : isEffectiveActive ? (
                    <CheckCircle2 size={15} />
                  ) : (
                    <Truck size={15} />
                  )}
                  <span>
                    {isExplicitlySelected
                      ? 'Agencia seleccionada para tus envíos'
                      : isEffectiveActive
                        ? 'Activa por defecto (fijar)'
                        : 'Seleccionar esta agencia'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Opción de volver a Agencia Principal */}
      {selectedAgencyId && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-zinc-400">
            ¿Prefieres usar la agencia principal configurada por defecto por AxonMarket?
          </div>
          <button
            type="button"
            onClick={() => handleSelectAgency(null)}
            disabled={savingId === '__default__'}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-zinc-700 text-xs font-bold cursor-pointer self-start sm:self-auto"
          >
            Usar agencia principal por defecto
          </button>
        </div>
      )}

      {/* Modal: Tarifario completo por sectores */}
      {rateModalAgency && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-zinc-800 flex items-start justify-between gap-3">
              <div>
                <h3 className="font-black text-base sm:text-lg text-slate-900 dark:text-white">
                  Tarifario completo · {rateModalAgency.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Precios por sector en {rateModalAgency.exchange_rates.billing_currency} y equivalente en Bolívares
                  {rateModalAgency.exchange_rates.bcv_usd > 0 && rateModalAgency.exchange_rates.billing_currency === 'USD'
                    ? ` (BCV ${rateModalAgency.exchange_rates.bcv_usd.toFixed(2)})`
                    : rateModalAgency.exchange_rates.bcv_eur > 0 && rateModalAgency.exchange_rates.billing_currency === 'EUR'
                      ? ` (EUR ${rateModalAgency.exchange_rates.bcv_eur.toFixed(2)})`
                      : ''}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRateModalAgency(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-zinc-800">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar sector o zona..."
                  value={rateModalSearch}
                  onChange={e => setRateModalSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="overflow-y-auto p-3 sm:p-4 flex-1">
              {modalFilteredZones.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-8">Sin sectores que coincidan con tu búsqueda.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-zinc-800 text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                      <th className="py-2.5 px-2">Sector / Zona</th>
                      <th className="py-2.5 px-2 text-right">Moto</th>
                      {rateModalAgency.car_enabled && <th className="py-2.5 px-2 text-right">Carro</th>}
                      <th className="py-2.5 px-2 text-right">Tiempo est.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modalFilteredZones.map(z => {
                      const sym = getCurrencySymbol(rateModalAgency);
                      const motoBs = convertAgencyAmountToBs(z.moto_price, rateModalAgency);
                      const carBs = convertAgencyAmountToBs(z.car_price, rateModalAgency);
                      return (
                        <tr key={z.id} className="border-b border-slate-100 dark:border-zinc-800/70">
                          <td className="py-2.5 px-2 font-bold text-slate-800 dark:text-zinc-200">{z.zone}</td>
                          <td className="py-2.5 px-2 text-right font-mono">
                            <span className="font-black text-emerald-700 dark:text-emerald-400">
                              {sym}{Number(z.moto_price || 0).toFixed(2)}
                            </span>
                            {motoBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(motoBs)}</span>}
                          </td>
                          {rateModalAgency.car_enabled && (
                            <td className="py-2.5 px-2 text-right font-mono">
                              <span className="font-black text-blue-600 dark:text-blue-400">
                                {sym}{Number(z.car_price || 0).toFixed(2)}
                              </span>
                              {carBs > 0 && <span className="block text-[10px] text-slate-500">{formatBs(carBs)}</span>}
                            </td>
                          )}
                          <td className="py-2.5 px-2 text-right text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                            ~{z.estimated_min} min
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
