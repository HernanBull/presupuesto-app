import React, { useState, useEffect, useMemo } from 'react';
import {
  Wallet, TrendingUp, TrendingDown, Loader2, RefreshCw, Calendar
} from 'lucide-react';

function getVzlaDayKey(dateInput = new Date()) {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Caracas',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function fmtShortDay(dayKey) {
  try {
    const d = new Date(`${dayKey}T12:00:00-04:00`);
    return d.toLocaleDateString('es-VE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  } catch {
    return dayKey;
  }
}

function fmtBs(n) {
  return `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function DriverProfileFinanceCard({
  isDark,
  driverId,
  bcvRate = 0,
  driverPct = 70,
  invokeApi
}) {
  const [period, setPeriod] = useState('7d'); // '7d' | 'month'
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expensesVersion, setExpensesVersion] = useState(0);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const loadEarnings = async (p = period) => {
    if (!invokeApi || !driverId) return;
    setLoading(true);
    try {
      const res = await invokeApi('history', { period: p });
      setTrips(Array.isArray(res?.items) ? res.items : []);
    } catch {
      setTrips([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEarnings(period);
    setExpensesVersion(v => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, driverId]);

  const expenses = useMemo(() => {
    if (!driverId) return [];
    try {
      const raw = localStorage.getItem(`axon_drv_expenses_v1_${driverId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverId, expensesVersion, period]);

  const todayKey = getVzlaDayKey();
  const minDayKey = useMemo(() => {
    if (period === '7d') {
      return getVzlaDayKey(new Date(Date.now() - 6 * 86400000));
    }
    return `${todayKey.slice(0, 7)}-01`;
  }, [period, todayKey]);

  const filteredExpenses = useMemo(
    () => expenses.filter(e => (e.dayKey || getVzlaDayKey(e.createdAt)) >= minDayKey),
    [expenses, minDayKey]
  );

  const totalGrossUsd = useMemo(
    () => Number(trips.reduce((acc, t) => acc + (Number(t.feeUsd) || 0), 0).toFixed(2)),
    [trips]
  );
  const totalEarnedUsd = Number(((totalGrossUsd * Number(driverPct)) / 100).toFixed(2));
  const totalSpentUsd = useMemo(
    () => Number(filteredExpenses.reduce((acc, e) => acc + (Number(e.amountUsd) || 0), 0).toFixed(2)),
    [filteredExpenses]
  );
  const netUsd = Number((totalEarnedUsd - totalSpentUsd).toFixed(2));
  const avgPerTrip = trips.length > 0 ? Number((totalEarnedUsd / trips.length).toFixed(2)) : 0;

  // Desglose de gastos por categoría
  const byCategory = useMemo(() => {
    const map = {};
    filteredExpenses.forEach(e => {
      const k = e.category || 'otro';
      if (!map[k]) {
        map[k] = { key: k, label: e.label || k, icon: e.icon || '💵', total: 0 };
      }
      map[k].total += Number(e.amountUsd) || 0;
    });
    return Object.values(map)
      .map(x => ({
        ...x,
        total: Number(x.total.toFixed(2)),
        pct: totalSpentUsd > 0 ? Math.round((x.total / totalSpentUsd) * 100) : 0
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses, totalSpentUsd]);

  // Resumen diario (ganado vs gastado vs balance por día)
  const dailyRows = useMemo(() => {
    const map = {};
    trips.forEach(t => {
      const dk = getVzlaDayKey(t.date);
      if (!map[dk]) map[dk] = { dayKey: dk, trips: 0, earned: 0, spent: 0 };
      map[dk].trips += 1;
      map[dk].earned += ((Number(t.feeUsd) || 0) * Number(driverPct)) / 100;
    });
    filteredExpenses.forEach(e => {
      const dk = e.dayKey || getVzlaDayKey(e.createdAt);
      if (!map[dk]) map[dk] = { dayKey: dk, trips: 0, earned: 0, spent: 0 };
      map[dk].spent += Number(e.amountUsd) || 0;
    });
    return Object.values(map)
      .map(r => ({
        ...r,
        earned: Number(r.earned.toFixed(2)),
        spent: Number(r.spent.toFixed(2)),
        net: Number((r.earned - r.spent).toFixed(2))
      }))
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
      .slice(0, period === '7d' ? 7 : 15);
  }, [trips, filteredExpenses, driverPct, period]);

  const isPositive = netUsd >= 0;

  return (
    <div className={`border rounded-2xl p-4 space-y-3.5 text-xs ${card}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-sm flex items-center gap-1.5">
            <Wallet size={16} className="text-emerald-500" /> Mis Finanzas Personales
          </h2>
          <p className={`text-[10px] ${muted}`}>
            Tus ganancias, gastos y balance real ({driverPct}% por carrera).
          </p>
        </div>
        <button
          type="button"
          onClick={() => { loadEarnings(period); setExpensesVersion(v => v + 1); }}
          className={`p-1.5 rounded-lg border cursor-pointer ${sub}`}
          title="Actualizar finanzas"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Selector Esta Semana / Este Mes */}
      <div className={`border rounded-xl p-1 grid grid-cols-2 gap-1 ${sub}`}>
        {[
          { id: '7d', label: 'Esta Semana (7d)' },
          { id: 'month', label: 'Este Mes' }
        ].map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
              period === p.id ? 'bg-[#2F81F7] text-white' : muted
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-6 text-center"><Loader2 size={20} className="animate-spin mx-auto text-blue-500" /></div>
      ) : (
        <>
          {/* Balance Neto Principal */}
          <div className={`border rounded-xl p-3.5 flex items-center justify-between gap-2 ${
            isPositive
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-amber-500/40 bg-amber-500/10'
          }`}>
            <div>
              <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                isPositive ? 'text-emerald-500' : 'text-amber-500'
              }`}>
                {isPositive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                {isPositive ? 'Balance positivo (ganando)' : 'Por recuperar (en pérdida)'}
              </span>
              <p className={`text-2xl font-black font-mono mt-0.5 ${
                isPositive ? 'text-emerald-500' : 'text-amber-500'
              }`}>
                {isPositive ? `+$${netUsd.toFixed(2)}` : `-$${Math.abs(netUsd).toFixed(2)}`}
                <span className="text-[11px] font-sans font-bold opacity-80 ml-1">USD</span>
              </p>
              {bcvRate > 0 && (
                <p className={`text-[10px] font-mono ${muted}`}>
                  {fmtBs(Math.abs(netUsd) * bcvRate)}
                </p>
              )}
            </div>
            <div className="text-right font-mono text-[10px]">
              <div className={muted}>{trips.length} carrera(s)</div>
              <div className="font-bold text-blue-500">~${avgPerTrip.toFixed(2)}/viaje</div>
            </div>
          </div>

          {/* Ingresos vs Gastos */}
          <div className="grid grid-cols-2 gap-2">
            <div className={`border rounded-xl p-2.5 ${sub}`}>
              <span className={`block text-[9px] font-bold uppercase ${muted}`}>Ganado</span>
              <p className="font-mono font-black text-base text-emerald-500">${totalEarnedUsd.toFixed(2)}</p>
              {bcvRate > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(totalEarnedUsd * bcvRate)}</p>}
            </div>
            <div className={`border rounded-xl p-2.5 ${sub}`}>
              <span className={`block text-[9px] font-bold uppercase ${muted}`}>Gastado</span>
              <p className="font-mono font-black text-base text-orange-500">${totalSpentUsd.toFixed(2)}</p>
              {bcvRate > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(totalSpentUsd * bcvRate)}</p>}
            </div>
          </div>

          {/* Desglose por categoría */}
          {byCategory.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <span className={`block text-[10px] font-black uppercase tracking-wider ${muted}`}>
                En qué se fue tu dinero
              </span>
              {byCategory.map(c => (
                <div key={c.key} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold">{c.icon} {c.label}</span>
                    <span className="font-mono font-bold text-orange-500">
                      ${c.total.toFixed(2)} <span className={`text-[10px] ${muted}`}>({c.pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
                    <div className="h-full rounded-full bg-orange-500" style={{ width: `${c.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Resumen día por día */}
          {dailyRows.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${muted}`}>
                <Calendar size={11} /> Balance día por día
              </span>
              <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                {dailyRows.map(r => (
                  <div key={r.dayKey} className={`border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] ${sub}`}>
                    <div className="min-w-0">
                      <span className="font-bold capitalize">{fmtShortDay(r.dayKey)}</span>
                      <span className={`text-[10px] ml-1.5 ${muted}`}>{r.trips} v.</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono shrink-0 text-[10px]">
                      <span className="text-emerald-500">+${r.earned.toFixed(2)}</span>
                      <span className="text-orange-500">-${r.spent.toFixed(2)}</span>
                      <span className={`font-black ${r.net >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                        {r.net >= 0 ? `+$${r.net.toFixed(2)}` : `-$${Math.abs(r.net).toFixed(2)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className={`text-center text-[11px] py-2 ${muted}`}>
              Registra tus gastos diarios en <b>Estadísticas → Gastos</b> y aquí verás tu balance semanal completo.
            </p>
          )}
        </>
      )}
    </div>
  );
}
