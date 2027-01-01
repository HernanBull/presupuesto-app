import React, { useState, useEffect, useCallback } from 'react';
import {
  Gauge, Clock, Fuel, Wrench, Target, CheckCircle2, Settings,
  Loader2, TrendingUp, AlertTriangle, X, Save, RefreshCw, Pencil, Play, Square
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

export function fmtLiveClock(baseMinToday, startedAtIso, nowMs) {
  const baseSec = Math.max(0, Math.round((Number(baseMinToday) || 0) * 60));
  const extraSec = startedAtIso
    ? Math.max(0, Math.floor((nowMs - new Date(startedAtIso).getTime()) / 1000))
    : 0;
  const total = baseSec + extraSec;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtBs(n) {
  return `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MAINT_STYLE = {
  ok: { bar: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30', label: 'Al día' },
  soon: { bar: 'bg-amber-500', badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30', label: 'Próximo' },
  urgent: { bar: 'bg-orange-500', badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30', label: 'Urgente' }
};

export default function DriverStatsView({
  isDark,
  driverId,
  invokeApi,
  onMaintenanceAlert,
  shiftInfo,
  onShiftToggle,
  shiftBusy
}) {
  const [period, setPeriod] = useState('today'); // 'today' | '7d' | 'month' | 'total'
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Panel general (gasolina / acercamiento / % chofer)
  const [cfgOpen, setCfgOpen] = useState(false);
  const [cfgForm, setCfgForm] = useState(null);

  // Edición inline independiente de Metas de Hoy
  const [editingGoals, setEditingGoals] = useState(false);
  const [goalsDraft, setGoalsDraft] = useState({ trips: 10, usd: 25, hours: 8 });

  // Edición inline independiente de Odómetro
  const [editingOdo, setEditingOdo] = useState(false);
  const [odoDraft, setOdoDraft] = useState('');

  // Edición inline independiente por cada ítem de mantenimiento
  const [editingMaintKey, setEditingMaintKey] = useState(null);
  const [maintDraft, setMaintDraft] = useState({ interval_km: '', last_km: '' });

  // Tick de cronómetro en vivo
  const [nowMs, setNowMs] = useState(Date.now());
  const isShiftOn = Boolean(shiftInfo?.active ?? stats?.shiftActive);
  const shiftStart = shiftInfo?.startedAt ?? stats?.shiftStartedAt ?? null;
  const shiftBaseMin = shiftInfo?.baseMinToday ?? stats?.workedBaseMinToday ?? 0;

  useEffect(() => {
    if (!isShiftOn) return undefined;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isShiftOn]);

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
    if (data.config?.daily_goals) setGoalsDraft(data.config.daily_goals);
    if (onMaintenanceAlert && Array.isArray(data.maintenance)) {
      const alertItem = data.maintenance.find(m => m.status === 'urgent') || data.maintenance.find(m => m.status === 'soon') || null;
      onMaintenanceAlert(alertItem);
    }
  }, [onMaintenanceAlert]);

  const saveCache = (data) => {
    if (!cacheKey) return;
    try { localStorage.setItem(cacheKey, JSON.stringify({ data, ts: Date.now() })); } catch {}
  };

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
      saveCache(res);
    } catch (e) {
      if (!hadCache) toast.error(e.message || 'No se pudieron cargar tus estadísticas.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverId, period, cacheKey, invokeApi, applyStats]);

  useEffect(() => {
    load(false);
  }, [load]);

  const handleSaveGoals = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await invokeApi('update_driver_stats_config', {
        daily_goals: {
          trips: Number(goalsDraft.trips) || 10,
          usd: Number(goalsDraft.usd) || 25,
          hours: Number(goalsDraft.hours) || 8
        },
        period
      });
      applyStats(res);
      saveCache(res);
      setEditingGoals(false);
      toast.success('Metas diarias actualizadas.');
    } catch (err) {
      toast.error(err.message || 'No se pudieron guardar las metas.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOdometer = async (e) => {
    e.preventDefault();
    const val = Number(odoDraft);
    if (!Number.isFinite(val) || val < 0) {
      toast.error('Ingresa un kilometraje válido.');
      return;
    }
    setBusy(true);
    try {
      const res = await invokeApi('update_driver_stats_config', { odometer_base_km: val, period });
      applyStats(res);
      saveCache(res);
      setEditingOdo(false);
      toast.success('Odómetro actualizado.');
    } catch (err) {
      toast.error(err.message || 'No se pudo actualizar el odómetro.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMaintItem = async (itemKey) => {
    const interval = Number(maintDraft.interval_km);
    const lastKm = Number(maintDraft.last_km);
    if (!Number.isFinite(interval) || interval < 100) {
      toast.error('El intervalo debe ser mayor a 100 km.');
      return;
    }
    setBusy(true);
    try {
      const res = await invokeApi('update_driver_stats_config', {
        maintenance_intervals: { [itemKey]: interval },
        maintenance_last_km: Number.isFinite(lastKm) && lastKm >= 0 ? { [itemKey]: lastKm } : undefined,
        period
      });
      applyStats(res);
      saveCache(res);
      setEditingMaintKey(null);
      toast.success('Mantenimiento actualizado.');
    } catch (err) {
      toast.error(err.message || 'No se pudo actualizar.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogMaintenance = async (item) => {
    if (!window.confirm(`¿Confirmar que ya realizaste "${item.label}"?\n\nSe reiniciará el contador desde ${stats?.odometerKm || 0} km.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await invokeApi('log_maintenance', { itemKey: item.key, period });
      applyStats(res);
      saveCache(res);
      toast.success(`${item.label} reiniciado.`);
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
      const res = await invokeApi('update_driver_stats_config', {
        pickup_avg_km: cfgForm.pickup_avg_km,
        km_per_liter: cfgForm.km_per_liter,
        fuel_price_usd: cfgForm.fuel_price_usd,
        driver_share_pct: cfgForm.driver_share_pct,
        period
      });
      applyStats(res);
      saveCache(res);
      setCfgOpen(false);
      toast.success('Ajustes guardados.');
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
      {/* Control de Turno con cronómetro en vivo HH:MM:SS */}
      <div className={`border rounded-2xl p-3.5 flex items-center justify-between gap-2 ${isShiftOn ? 'border-emerald-500/40 bg-emerald-500/10' : card}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold">
            <span className={`w-2 h-2 rounded-full ${isShiftOn ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            <span>{isShiftOn ? 'Turno activo hoy' : 'Turno detenido'}</span>
          </div>
          <p className="text-xl font-black font-mono tabular-nums mt-0.5">
            {fmtLiveClock(shiftBaseMin, isShiftOn ? shiftStart : null, nowMs)}
          </p>
        </div>
        {onShiftToggle && (
          <button
            type="button"
            disabled={shiftBusy}
            onClick={() => onShiftToggle(isShiftOn ? 'end' : 'start')}
            className={`px-3.5 py-2.5 rounded-xl text-white text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
              isShiftOn ? 'bg-slate-700 hover:bg-slate-600' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {isShiftOn ? <Square size={12} className="fill-white" /> : <Play size={12} className="fill-white" />}
            <span>{isShiftOn ? 'Finalizar Turno' : 'Iniciar Turno'}</span>
          </button>
        )}
      </div>

      {/* Selector de período + refresh + ajustes gasolina */}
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
          title="Ajustes de consumo y %"
        >
          {cfgOpen ? <X size={14} /> : <Settings size={14} />}
        </button>
      </div>

      {/* Ajustes generales compactos (gasolina y % chofer) */}
      {cfgOpen && cfgForm && (
        <form onSubmit={handleSaveConfig} className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
          <h3 className="font-black text-xs uppercase tracking-wider text-blue-500">Consumo y Ganancia</h3>
          <div className="grid grid-cols-2 gap-2">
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
            <label className="block">
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>% Ganancia Chofer</span>
              <input type="number" min="10" max="100" value={cfgForm.driver_share_pct} onChange={e => setCfgForm(p => ({ ...p, driver_share_pct: e.target.value }))} className={`w-full px-2.5 py-2 rounded-xl border font-mono ${input}`} />
            </label>
          </div>
          <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
            <Save size={14} /> Guardar ajustes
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
          <p className={`text-[10px] ${isShiftOn ? 'text-emerald-500 font-bold' : muted}`}>
            {isShiftOn ? '● Contando ahora' : 'En pausa'}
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

      {/* Metas de Hoy — edición INLINE independiente */}
      <div className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
        <div className="flex items-center justify-between">
          <span className="font-black text-xs flex items-center gap-1.5">
            <Target size={15} className="text-blue-500" /> Metas de Hoy
          </span>
          <button
            type="button"
            onClick={() => {
              if (!editingGoals && stats?.config?.daily_goals) setGoalsDraft(stats.config.daily_goals);
              setEditingGoals(v => !v);
            }}
            className="px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer border-blue-500/30 bg-blue-500/10 text-blue-500"
          >
            {editingGoals ? <X size={11} /> : <Pencil size={11} />}
            <span>{editingGoals ? 'Cerrar' : 'Editar metas'}</span>
          </button>
        </div>

        {editingGoals ? (
          <form onSubmit={handleSaveGoals} className={`border rounded-xl p-3 space-y-2.5 ${sub}`}>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Carreras</span>
                <input type="number" min="1" value={goalsDraft.trips} onChange={e => setGoalsDraft(p => ({ ...p, trips: e.target.value }))} className={`w-full px-2 py-2 rounded-xl border font-mono text-center ${input}`} />
              </label>
              <label className="block">
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Ganancia ($)</span>
                <input type="number" min="1" step="1" value={goalsDraft.usd} onChange={e => setGoalsDraft(p => ({ ...p, usd: e.target.value }))} className={`w-full px-2 py-2 rounded-xl border font-mono text-center ${input}`} />
              </label>
              <label className="block">
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Horas</span>
                <input type="number" min="1" step="0.5" value={goalsDraft.hours} onChange={e => setGoalsDraft(p => ({ ...p, hours: e.target.value }))} className={`w-full px-2 py-2 rounded-xl border font-mono text-center ${input}`} />
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditingGoals(false)} className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer ${card}`}>Cancelar</button>
              <button type="submit" disabled={busy} className="flex-1 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50">Guardar</button>
            </div>
          </form>
        ) : (
          [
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
          ))
        )}
      </div>

      {/* Mantenimiento — edición INLINE de odómetro y de cada componente */}
      <div className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-xs flex items-center gap-1.5">
              <Wrench size={15} className="text-orange-500" /> Mantenimiento de mi {stats?.isCar ? 'Carro' : 'Moto'}
            </h3>
            <p className={`text-[10px] font-mono ${muted}`}>
              Odómetro actual: <b>{Number(stats?.odometerKm || 0).toLocaleString('es-VE')} km</b>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!editingOdo) setOdoDraft(String(Math.round(stats?.odometerKm || 0)));
              setEditingOdo(v => !v);
            }}
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer flex items-center gap-1 ${sub}`}
          >
            <Pencil size={10} /> {editingOdo ? 'Cerrar' : 'Odómetro'}
          </button>
        </div>

        {editingOdo && (
          <form onSubmit={handleSaveOdometer} className={`border rounded-xl p-2.5 flex items-center gap-2 ${sub}`}>
            <input
              type="number"
              min="0"
              placeholder="Ej. 18450"
              value={odoDraft}
              onChange={e => setOdoDraft(e.target.value)}
              className={`flex-1 min-w-0 px-3 py-2 rounded-xl border font-mono ${input}`}
            />
            <button type="submit" disabled={busy} className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50 shrink-0">
              Guardar km
            </button>
          </form>
        )}

        <div className="space-y-2.5">
          {maint.map(it => {
            const st = MAINT_STYLE[it.status] || MAINT_STYLE.ok;
            const isEd = editingMaintKey === it.key;
            return (
              <div key={it.key} className={`border rounded-xl p-3 space-y-2 ${sub}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs">{it.label}</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${st.badge}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className={`text-[10px] font-mono ${muted}`}>
                      {it.remainingKm > 0
                        ? `Faltan ${it.remainingKm.toLocaleString('es-VE')} km · cada ${it.intervalKm.toLocaleString('es-VE')} km`
                        : `Vencido por ${Math.abs(it.remainingKm).toLocaleString('es-VE')} km`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEd) {
                          setEditingMaintKey(null);
                        } else {
                          setEditingMaintKey(it.key);
                          setMaintDraft({ interval_km: String(it.intervalKm), last_km: String(it.lastKm || 0) });
                        }
                      }}
                      className={`p-1.5 rounded-lg border cursor-pointer ${card}`}
                      title="Editar intervalo y último cambio"
                    >
                      <Pencil size={12} className="text-blue-500" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleLogMaintenance(it)}
                      className="px-2 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      <CheckCircle2 size={11} /> Ya lo hice
                    </button>
                  </div>
                </div>

                {isEd ? (
                  <div className={`border rounded-xl p-2.5 space-y-2 ${card}`}>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Cada cuántos km</span>
                        <input
                          type="number"
                          min="100"
                          step="100"
                          value={maintDraft.interval_km}
                          onChange={e => setMaintDraft(p => ({ ...p, interval_km: e.target.value }))}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                        />
                      </label>
                      <label className="block">
                        <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Último cambio (km)</span>
                        <input
                          type="number"
                          min="0"
                          value={maintDraft.last_km}
                          onChange={e => setMaintDraft(p => ({ ...p, last_km: e.target.value }))}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setEditingMaintKey(null)} className={`flex-1 py-1.5 rounded-lg border font-bold cursor-pointer ${sub}`}>Cancelar</button>
                      <button type="button" disabled={busy} onClick={() => handleSaveMaintItem(it.key)} className="flex-1 py-1.5 rounded-lg bg-[#2F81F7] text-white font-bold cursor-pointer disabled:opacity-50">Guardar</button>
                    </div>
                  </div>
                ) : (
                  <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-[#0D1117]' : 'bg-[#D0D7DE]'}`}>
                    <div className={`h-full rounded-full transition-all ${st.bar}`} style={{ width: `${it.pctLeft}%` }} />
                  </div>
                )}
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
