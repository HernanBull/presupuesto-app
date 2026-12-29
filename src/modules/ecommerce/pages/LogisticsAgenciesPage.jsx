import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck, Search, MapPin, CheckCircle2, Clock, Phone,
  LayoutGrid, Table2, ArrowUpDown, RefreshCw, ShieldCheck,
  Loader2, MessageCircle, Info, Sparkles, Star
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';

export default function LogisticsAgenciesPage() {
  const [agencies, setAgencies] = useState([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recommended'); // 'recommended' | 'price_asc' | 'name'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const [tableReady, setTableReady] = useState(true);

  const workspaceId = localStorage.getItem('activeWorkspace') || '';

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Cargar agencias activas desde delivery_agencies
      const { data: agData, error: agErr } = await supabase
        .from('delivery_agencies')
        .select('*')
        .eq('is_active', true)
        .order('is_master', { ascending: false })
        .order('name', { ascending: true });

      if (!agErr && agData) {
        setTableReady(true);
        setAgencies(agData);
      } else {
        setTableReady(false);
        // Fallback de lectura si la migración aún no se aplicó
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
              list = parsed.map(g => ({
                id: g.id || g.chat_id,
                name: g.name || 'Agencia de Delivery',
                code: g.code || '',
                city: g.city || 'Cagua',
                coverage_zones: Array.isArray(g.coverage_zones) ? g.coverage_zones : [],
                base_fee: g.base_fee ?? baseFeeVal,
                is_active: g.is_active !== false,
                is_master: masterVal ? String(g.chat_id || '').trim() === masterVal : false,
                telegram_group_id: String(g.chat_id || '').trim()
              }));
            }
          } catch {}
        }
        setAgencies(list);
      }

      // 2. Cargar agencia preferida actual del comercio
      if (workspaceId && workspaceId !== 'default_workspace') {
        const { data: ws } = await supabase
          .from('workspaces')
          .select('default_agency_id, config')
          .eq('id', workspaceId)
          .maybeSingle();
        if (ws?.default_agency_id) {
          setSelectedAgencyId(ws.default_agency_id);
        } else if (ws?.config?.default_agency_id) {
          setSelectedAgencyId(ws.config.default_agency_id);
        }
      }
    } catch (err) {
      console.error('Error cargando agencias de logística:', err);
      toast.error('No se pudieron cargar las agencias de delivery.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectAgency = async (agency) => {
    if (!workspaceId || workspaceId === 'default_workspace') {
      toast.error('Inicia sesión con tu comercio para guardar una agencia.');
      return;
    }

    const nextId = agency ? agency.id : null;
    setSavingId(nextId || '__default__');
    try {
      // Guardar en columna workspaces.default_agency_id (con fallback en config JSON)
      const { error } = await supabase
        .from('workspaces')
        .update({ default_agency_id: nextId })
        .eq('id', workspaceId);

      if (error) {
        // Fallback si la columna aún no existe en Supabase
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

  const filteredAgencies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = agencies.filter(a => {
      const matchesCity = cityFilter === 'all' || (a.city || '').toLowerCase() === cityFilter.toLowerCase();
      if (!matchesCity) return false;
      if (!q) return true;
      const inName = (a.name || '').toLowerCase().includes(q);
      const inCity = (a.city || '').toLowerCase().includes(q);
      const inCode = (a.code || '').toLowerCase().includes(q);
      const inZones = Array.isArray(a.coverage_zones)
        ? a.coverage_zones.some(z => String(z).toLowerCase().includes(q))
        : false;
      return inName || inCity || inCode || inZones;
    });

    if (sortBy === 'price_asc') {
      list = [...list].sort((a, b) => (Number(a.base_fee) || 9999) - (Number(b.base_fee) || 9999));
    } else if (sortBy === 'name') {
      list = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else {
      list = [...list].sort((a, b) => {
        if (String(a.id) === String(selectedAgencyId)) return -1;
        if (String(b.id) === String(selectedAgencyId)) return 1;
        if (a.is_master && !b.is_master) return -1;
        if (!a.is_master && b.is_master) return 1;
        return (Number(a.base_fee) || 9999) - (Number(b.base_fee) || 9999);
      });
    }

    return list;
  }, [agencies, searchTerm, cityFilter, sortBy, selectedAgencyId]);

  const activeAgencyObj = useMemo(() => {
    if (selectedAgencyId) {
      return agencies.find(a => String(a.id) === String(selectedAgencyId)) || null;
    }
    return agencies.find(a => a.is_master) || agencies[0] || null;
  }, [agencies, selectedAgencyId]);

  const lowestFee = useMemo(() => {
    const fees = agencies.map(a => Number(a.base_fee)).filter(n => Number.isFinite(n) && n > 0);
    return fees.length > 0 ? Math.min(...fees) : null;
  }, [agencies]);

  const buildWhatsAppLink = (phone, agencyName) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const normalized = digits.startsWith('0') ? `58${digits.slice(1)}` : (digits.length === 10 ? `58${digits}` : digits);
    const msg = encodeURIComponent(`Hola, escribo desde AxonMarket sobre las tarifas de delivery de ${agencyName}.`);
    return `https://wa.me/${normalized}?text=${msg}`;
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
            <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Logística y Agencias de Delivery
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
              Compara las agencias aliadas disponibles, revisa sus tarifas de envío y elige con cuál despachar tus pedidos.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchData}
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-2 border border-slate-200 dark:border-zinc-700 transition-colors cursor-pointer self-start md:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* KPIs resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Agencias Disponibles
          </p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {agencies.length}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Tu Agencia Activa
          </p>
          <p className="text-base sm:text-lg font-black text-blue-600 dark:text-blue-400 mt-1 truncate">
            {activeAgencyObj ? activeAgencyObj.name : 'Por asignar'}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Tarifa Base Más Baja
          </p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {lowestFee !== null ? `$${lowestFee.toFixed(2)}` : 'Por definir'}
          </p>
        </div>
      </div>

      {/* Aviso informativo sobre tarifas por zona/km */}
      <div className="bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/25 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-blue-800 dark:text-blue-200">
        <Info size={16} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
        <span>
          <b>Tarifas referenciales:</b> las agencias de logística irán publicando y actualizando próximamente su tarifario detallado por zona y kilómetro directamente aquí para que puedas comparar con total transparencia.
        </span>
      </div>

      {/* Barra de filtros + toggle vista */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar agencia, ciudad o zona de cobertura..."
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
            <option value="price_asc">Menor tarifa base</option>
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
          <p className="text-sm font-medium">Cargando agencias aliadas...</p>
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
                  <th className="py-3.5 px-4">Ciudad</th>
                  <th className="py-3.5 px-4">Zonas de Cobertura</th>
                  <th className="py-3.5 px-4">Tarifa Base</th>
                  <th className="py-3.5 px-4">Tarifa por Zona/km</th>
                  <th className="py-3.5 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredAgencies.map(agency => {
                  const isSelected = String(selectedAgencyId) === String(agency.id);
                  const fee = Number(agency.base_fee);
                  const hasFee = Number.isFinite(fee) && fee > 0;
                  const isSaving = savingId === agency.id;
                  return (
                    <tr
                      key={agency.id || agency.telegram_group_id}
                      className={`border-b border-slate-100 dark:border-zinc-800/70 transition-colors ${
                        isSelected ? 'bg-blue-50/50 dark:bg-blue-500/5' : 'hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white text-sm">{agency.name}</span>
                          {agency.is_master && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                              Principal
                            </span>
                          )}
                        </div>
                        {agency.code && <p className="text-[11px] font-mono text-slate-400 mt-0.5">{agency.code}</p>}
                      </td>
                      <td className="py-4 px-4 text-sm text-slate-700 dark:text-zinc-300">{agency.city || '—'}</td>
                      <td className="py-4 px-4 text-xs text-slate-600 dark:text-zinc-400 max-w-xs truncate">
                        {Array.isArray(agency.coverage_zones) && agency.coverage_zones.length > 0
                          ? agency.coverage_zones.join(', ')
                          : 'Por confirmar'}
                      </td>
                      <td className="py-4 px-4">
                        {hasFee ? (
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-sm">
                            ${fee.toFixed(2)} USD
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Por definir</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700">
                          <Clock size={11} /> Próximamente
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectAgency(agency)}
                          disabled={isSelected || isSaving}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 cursor-default'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          {isSaving ? <Loader2 size={13} className="animate-spin" /> : isSelected ? <CheckCircle2 size={13} /> : null}
                          <span>{isSelected ? 'Seleccionada' : 'Elegir'}</span>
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
            const isSelected = String(selectedAgencyId) === String(agency.id);
            const fee = Number(agency.base_fee);
            const hasFee = Number.isFinite(fee) && fee > 0;
            const isSaving = savingId === agency.id;
            const waUrl = buildWhatsAppLink(agency.contact_phone, agency.name);

            return (
              <div
                key={agency.id || agency.telegram_group_id}
                className={`bg-white dark:bg-zinc-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all shadow-xs ${
                  isSelected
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
                      {agency.code && (
                        <span className="text-[11px] font-mono text-slate-400">{agency.code}</span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                      Activa
                    </span>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
                        <CheckCircle2 size={11} /> Tu agencia actual
                      </span>
                    )}
                    {agency.is_master && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                        <Star size={10} /> Recomendada
                      </span>
                    )}
                  </div>

                  {/* Bloque de Tarifa por Viaje (Moto y Carro) */}
                  <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        🏍️ Moto (Base)
                      </span>
                      {(Number(agency.moto_base_fee) || Number(agency.base_fee)) > 0 ? (
                        <span className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400">
                          ${Number(agency.moto_base_fee || agency.base_fee).toFixed(2)} <span className="text-[10px] font-sans font-bold text-slate-500">USD</span>
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-500">Por definir</span>
                      )}
                    </div>
                    {agency.car_enabled && (
                      <div className="flex items-baseline justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-zinc-800">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                          🚗 Carro (Base)
                        </span>
                        <span className="text-base font-black font-mono text-blue-600 dark:text-blue-400">
                          ${Number(agency.car_base_fee || 4).toFixed(2)} <span className="text-[10px] font-sans font-bold text-slate-500">USD</span>
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-zinc-400">
                      {Array.isArray(agency.rate_card) && agency.rate_card.length > 0 ? (
                        <div className="space-y-1">
                          <span className="font-bold text-slate-700 dark:text-zinc-300 block">
                            Tarifas por sector ({agency.rate_card.length}):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {agency.rate_card.slice(0, 4).map((z, idx) => (
                              <span key={idx} className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 font-mono text-[10px]">
                                {z.zone}: ${Number(z.moto_price || 0).toFixed(2)}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <span>Tarifas por zona / km</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                            <Clock size={11} /> Próximamente
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cobertura */}
                  <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-400">
                    <MapPin size={14} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-800 dark:text-zinc-200">{agency.city || 'Cobertura general'}</span>
                      {Array.isArray(agency.coverage_zones) && agency.coverage_zones.length > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {agency.coverage_zones.join(' · ')}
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
                  disabled={isSelected || isSaving}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 cursor-default'
                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                  }`}
                >
                  {isSaving ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : isSelected ? (
                    <CheckCircle2 size={15} />
                  ) : (
                    <Truck size={15} />
                  )}
                  <span>{isSelected ? 'Agencia seleccionada para tus envíos' : 'Seleccionar esta agencia'}</span>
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
    </div>
  );
}

