import React, { useState, useEffect, useCallback } from 'react';
import {
  Gauge, Clock, Fuel, Wrench, Target, CheckCircle2, Settings,
  Loader2, TrendingUp, AlertTriangle, X, Save, RefreshCw
} from 'lucide-react';
import toast from 'react-hot-toast';

function fmtMin(m) {
  const mins = Math.max(0, Math.round(Number(m) || 0));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return r > 0 ? `${h} h ${r} min` : `${h} h`;
  }
  return `${mins} min`;
}

function fmtBs(n) {
  return `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MAINT_STYLE = {
  ok: { bar: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30', label: 'Al día' },
  soon: { bar: 'bg-amber-500', badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30', label: 'Próximo' },
  urgent: { bar: 'bg-orange-500', badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30', label: 'Urgente' }
};

export default function DriverStatsView({ isDark, driverId, invokeApi, onMaintenanceAlert }) {
  const [period, setPeriod] = useState('today'); // 'today' | '7d' | 'month' | 'total'
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cfgOpen, setCfgOpen] = useState(false);
  const [cfgForm, setCfgForm] = useState(null);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const cacheKey = driverId ? `axon_drv_stats_v1_${driverId}_${period}` : '';

  const applyStats = useCallback((data) => {
    setStats(data);
    setCfgForm(data.config || null);
    if (onMaintenanceAlert && Array.isArray(data.maintenance)) {
      const alertItem = data.maintenance.find(m => m.status === 'urgent') || data.maintenance.find(m => m.status === 'soon') || null;
      onMaintenanceAlert(alertItem);
    }
  }, [onMaintenanceAlert]);

  const load = useCallback(async (force = false) => {
    if (!driverId) return;
    let hadCache = false;
    if (!force && cacheKey) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.data) {
            applyStats(parsed.data);
            hadCache = true;
            // Cache fresco < 60 s: evitar petición innecesaria
            if (Date.now() - (parsed.ts || 0) < 60000) {
              setLoading(false);
              return;
            }
          }
        }
      } catch {}
    }
    if (!hadCache) setLoading(true);
    try {
      const res = await invokeApi('driver_stats', { period });
      applyStats(res);
      if (cacheKey) {
        try { localStorage.setItem(cacheKey, JSON.stringify({ data: res, ts: Date.now() })); } catch {}
      }
    } catch (e) {
      if (!hadCache) toast.error(e.message || 'No se pudieron cargar tus estadísticas.');
    } finally {
      setLoading(false);
    }
  }, [driverId, period, cacheKey, invokeApi, applyStats]);

  useEffect(() => {
    load(false);
  }, [load]);

  const handleLogMaintenance = async (item) => {
    if (!window.confirm(`¿Confirmar que ya realizaste "${item.label}"?\n\nSe reiniciará el contador desde ${stats?.odometerKm || 0} km.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await invokeApi('log_maintenance', { itemKey: item.key, period });
      applyStats(res);
      if (cacheKey) {
        try { localStorage.setItem(cacheKey, JSON.stringify({ data: res, ts: Date.now() })); } catch {}
      }
      toast.success(`${item.label} actualizado.`);
    } catch (e) {
      toast.error(e.message || 'No se pudo actualizar el servicio.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    if (!cfgForm) return;
    setBusy(true);
    try {
      const res = await invokeApi('update_driver_stats_config', { ...cfgForm, period });
      applyStats(res);
      if (cacheKey) {
        try { localStorage.setItem(cacheKey, JSON.stringify({ data: res, ts: Date.now() })); } catch {}
      }
      setCfgOpen(false);
      toast.success('Configuración guardada.');
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="py-12 text-center">
        <Loader2 size={24} className="animate-spin mx-auto text-blue-500" />
      </div>
    );
  }

  const s = stats?.summary || {};
  const t = stats?.todayProgress || {};
  const maint = Array.isArray(stats?.maintenance) ? stats.maintenance : [];
  const pct = (val, goal) => (goal > 0 ? Math.min(100, Math.round((Number(val || 0) / Number(goal)) * 100)) : 0);

  return (
    <div className="space-y-3.5">
      {/* Selector de período + refresh + config */}
      <div className="flex items-center gap-1.5">
        <div className={`flex-1 border rounded-2xl p-1 grid grid-cols-4 gap-1 ${card}`}>
          {[
            { id: 'today', label: 'Hoy' },
            { id: '7d', label: '7d' },
            { id: 'month', label: 'Mes' },
            { id: 'total', label: 'Total' }
          ].map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                period === p.id ? 'bg-[#2F81F7] text-white' : muted
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          className={`p-2.5 rounded-xl border cursor-pointer shrink-0 ${card}`}
          title="Actualizar"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
        <button
          type="button"
          onClick={() => setCfgOpen(v => !v)}
          className={`p-2.5 rounded-xl border cursor-pointer shrink-0 ${cfgOpen ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : card}`}
          title="Configurar odómetro y metas"
        >
          {cfgOpen ? <X size={14} /> : <Settings size={14} />}
        </button>
      </div>

      {/* Panel de configuración personal */}
      {cfgOpen && cfgForm && (
        <form onSubmit={handleSaveConfig} className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
          <h3 className="font-black text-xs uppercase tracking-wider text-blue-500">Ajustes de mi {stats?.isCar ? 'Carro' : 'Moto'} y Metas</h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Odómetro actual (km)</span>
              <input type="number" value={cfgForm.odometer_base_km} onChange={e => setCfgForm(p => ({ ...p, odometer_base_km: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Acercamiento tienda (km)</span>
              <input type="number" step="0.1" value={cfgForm.pickup_avg_km} onChange={e => setCfgForm(p => ({ ...p, pickup_avg_km: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Rendimiento (km/L)</span>
              <input type="number" step="0.5" value={cfgForm.km_per_liter} onChange={e => setCfgForm(p => ({ ...p, km_per_liter: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Gasolina ($/L)</span>
              <input type="number" step="0.05" value={cfgForm.fuel_price_usd} onChange={e => setCfgForm(p => ({ ...p, fuel_price_usd: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block col-span-2">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>% Ganancia Chofer</span>
              <input type="number" min="10" max="100" value={cfgForm.driver_share_pct} onChange={e => setCfgForm(p => ({ ...p, driver_share_pct: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Meta carreras</span>
              <input type="number" value={cfgForm.daily_goals?.trips ?? 10} onChange={e => setCfgForm(p => ({ ...p, daily_goals: { ...p.daily_goals, trips: e.target.value } }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Meta ($)</span>
              <input type="number" step="1" value={cfgForm.daily_goals?.usd ?? 25} onChange={e => setCfgForm(p => ({ ...p, daily_goals: { ...p.daily_goals, usd: e.target.value } }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Meta horas</span>
              <input type="number" step="0.5" value={cfgForm.daily_goals?.hours ?? 8} onChange={e => setCfgForm(p => ({ ...p, daily_goals: { ...p.daily_goals, hours: e.target.value } }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { k: 'oil', label: 'Aceite cada (km)' },
              { k: 'brakes', label: 'Frenos cada (km)' },
              { k: 'chain', label: stats?.isCar ? 'Filtros cada (km)' : 'Kit arrastre (km)' },
              { k: 'tires', label: 'Cauchos cada (km)' }
            ].map(it => (
              <label key={it.k} className="block">
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>{it.label}</span>
                <input
                  type="number"
                  step="100"
                  value={cfgForm.maintenance_intervals?.[it.k] ?? 2000}
                  onChange={e => setCfgForm(p => ({
                    ...p,
                    maintenance_intervals: { ...p.maintenance_intervals, [it.k]: e.target.value }
                  }))}
                  className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`}
                />
              </label>
            ))}
          </div>
          <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>Guardar configuración</span>
          </button>
        </form>
      )}

      {/* KPIs principales */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <Gauge size={12} className="text-blue-500" /> Kilómetros
          </span>
          <p className="text-xl font-black font-mono mt-0.5 tabular-nums">
            {s.hasEstimated ? '~' : ''}{Number(s.kmTotal || 0).toFixed(1)} <span className="text-xs font-bold">km</span>
          </p>
          <p className={`text-[10px] ${muted}`}>{s.trips || 0} viaje(s) · {Number(s.avgKmPerTrip || 0).toFixed(1)} km prom.</p>
        </div>

        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <Clock size={12} className="text-amber-500" /> Horas Trabajadas
          </span>
          <p className="text-xl font-black font-mono mt-0.5 tabular-nums">
            {fmtMin(s.workedMin)}
          </p>
          <p className={`text-[10px] ${stats?.shiftActive ? 'text-emerald-500 font-bold' : muted}`}>
            {stats?.shiftActive ? '● Turno activo ahora' : 'En descanso'}
          </p>
        </div>

        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <TrendingUp size={12} className="text-emerald-500" /> Tu Ganancia ({s.driverSharePct || 70}%)
          </span>
          <p className="text-xl font-black font-mono text-emerald-500 mt-0.5 tabular-nums">
            ${Number(s.driverNetUsd || 0).toFixed(2)}
          </p>
          <p className={`text-[10px] font-mono ${muted}`}>{s.driverNetBs > 0 ? fmtBs(s.driverNetBs) : `Bruto: $${Number(s.grossUsd || 0).toFixed(2)}`}</p>
        </div>

        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <Fuel size={12} className="text-orange-500" /> Gasolina Est.
          </span>
          <p className="text-xl font-black font-mono text-orange-500 mt-0.5 tabular-nums">
            ${Number(s.fuelCostUsd || 0).toFixed(2)}
          </p>
          <p className={`text-[10px] font-mono ${muted}`}>~{Number(s.litersUsed || 0).toFixed(2)} L consumidos</p>
        </div>
      </div>

      {/* Ganancia libre y eficiencia */}
      <div className={`border rounded-2xl p-3.5 flex items-center justify-between gap-2 text-xs ${card}`}>
        <div>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Ganancia Libre Aprox.</span>
          <p className="text-lg font-black font-mono text-emerald-500">${Number(s.freeUsd || 0).toFixed(2)} USD</p>
          {s.freeBs > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(s.freeBs)}</p>}
        </div>
        <div className="text-right font-mono space-y-0.5">
          <p><b>${Number(s.usdPerHour || 0).toFixed(2)}</b> <span className={muted}>/ hora</span></p>
          <p><b>${Number(s.usdPerKm || 0).toFixed(2)}</b> <span className={muted}>/ km</span></p>
        </div>
      </div>

      {/* Metas del día ("cuánto te falta") */}
      <div className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
        <div className="flex items-center justify-between">
          <span className="font-black text-xs flex items-center gap-1.5">
            <Target size={15} className="text-blue-500" /> Metas de Hoy
          </span>
          <button type="button" onClick={() => setCfgOpen(true)} className={`text-[10px] font-bold cursor-pointer ${muted} hover:underline`}>
            Editar metas
          </button>
        </div>

        {[
          { label: 'Carreras', val: `${t.trips || 0} / ${t.tripsGoal || 10}`, left: t.tripsLeft > 0 ? `Faltan ${t.tripsLeft}` : '¡Meta cumplida!', p: pct(t.trips, t.tripsGoal), color: 'bg-[#2F81F7]' },
          { label: 'Ganancia neta', val: `$${Number(t.usd || 0).toFixed(2)} / $${Number(t.usdGoal || 25).toFixed(0)}`, left: t.usdLeft > 0 ? `Faltan $${Number(t.usdLeft).toFixed(2)}` : '¡Meta cumplida!', p: pct(t.usd, t.usdGoal), color: 'bg-emerald-500' },
          { label: 'Horas de turno', val: `${fmtMin(t.workedMin)} / ${t.hoursGoal || 8} h`, left: t.hoursLeftMin > 0 ? `Faltan ${fmtMin(t.hoursLeftMin)}` : '¡Turno cumplido!', p: pct(t.hours, t.hoursGoal), color: 'bg-amber-500' }
        ].map(g => (
          <div key={g.label} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold">{g.label}: <span className="font-mono">{g.val}</span></span>
              <span className={`font-bold ${g.p >= 100 ? 'text-emerald-500' : muted}`}>{g.left}</span>
            </div>
            <div className={`h-2 rounded-full overflow-hidden ${sub}`}>
              <div className={`h-full rounded-full transition-all ${g.color}`} style={{ width: `${g.p}%` }} />
            </div>
          </div>
        ))}
      </div>

      {/* Mantenimiento de la moto / carro */}
      <div className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-xs flex items-center gap-1.5">
              <Wrench size={15} className="text-orange-500" /> Mantenimiento de mi {stats?.isCar ? 'Carro' : 'Moto'}
            </h3>
            <p className={`text-[10px] font-mono ${muted}`}>
              Odómetro virtual: <b>{Number(stats?.odometerKm || 0).toLocaleString('es-VE')} km</b>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCfgOpen(true)}
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${sub}`}
          >
            Ajustar km
          </button>
        </div>

        <div className="space-y-2.5">
          {maint.map(it => {
            const st = MAINT_STYLE[it.status] || MAINT_STYLE.ok;
            return (
              <div key={it.key} className={`border rounded-xl p-3 space-y-2 ${sub}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs">{it.label}</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${st.badge}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className={`text-[10px] font-mono ${muted}`}>
                      {it.remainingKm > 0
                        ? `Te faltan ${it.remainingKm.toLocaleString('es-VE')} km (cada ${it.intervalKm.toLocaleString('es-VE')} km)`
                        : `Vencido por ${Math.abs(it.remainingKm).toLocaleString('es-VE')} km`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogMaintenance(it)}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    <CheckCircle2 size={11} /> Ya lo hice
                  </button>
                </div>
                <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-[#0D1117]' : 'bg-[#D0D7DE]'}`}>
                  <div className={`h-full rounded-full transition-all ${st.bar}`} style={{ width: `${it.pctLeft}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        {s.hasEstimated && (
          <p className={`text-[10px] flex items-center gap-1 ${muted}`}>
            <AlertTriangle size={11} className="text-amber-500 shrink-0" />
            <span>Algunos viajes sin coordenadas usan un estimado promedio urbano (~).</span>
          </p>
        )}
      </div>
    </div>
  );
}
