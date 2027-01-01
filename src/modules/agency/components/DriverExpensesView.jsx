import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus, Trash2, CheckCircle2, TrendingUp, AlertTriangle, Wallet, DollarSign
} from 'lucide-react';
import toast from 'react-hot-toast';

const EXPENSE_CATEGORIES = [
  { id: 'gasolina', label: 'Gasolina', icon: '⛽' },
  { id: 'comida', label: 'Comida', icon: '🍜' },
  { id: 'repuesto', label: 'Repuesto', icon: '🔧' },
  { id: 'caucho', label: 'Caucho', icon: '🛞' },
  { id: 'aceite', label: 'Aceite', icon: '🛢️' },
  { id: 'datos', label: 'Saldo/Datos', icon: '📱' },
  { id: 'imprevisto', label: 'Imprevisto', icon: '⚠️' },
  { id: 'otro', label: 'Otro', icon: '💵' }
];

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

function fmtBs(n) {
  return `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function DriverExpensesView({
  isDark,
  driverId,
  bcvRate = 0,
  todayFreightUsd = 0,
  todayDelivered = 0,
  driverPct = 70
}) {
  const storageKey = driverId ? `axon_drv_expenses_v1_${driverId}` : 'axon_drv_expenses_v1_anon';
  const [period, setPeriod] = useState('today'); // 'today' | '7d' | 'month'
  const [expenses, setExpenses] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Formulario rápido de registro
  const [cat, setCat] = useState('gasolina');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD'); // 'USD' | 'BS'
  const [note, setNote] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setExpenses(Array.isArray(parsed) ? parsed : []);
    } catch {
      setExpenses([]);
    }
  }, [storageKey]);

  const persist = (next) => {
    setExpenses(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const todayKey = getVzlaDayKey();

  const filtered = useMemo(() => {
    const now = new Date();
    const min7dKey = getVzlaDayKey(new Date(now.getTime() - 6 * 86400000));
    const monthPrefix = todayKey.slice(0, 7);
    return expenses
      .filter(e => {
        const dk = e.dayKey || getVzlaDayKey(e.createdAt);
        if (period === 'today') return dk === todayKey;
        if (period === '7d') return dk >= min7dKey;
        return dk.startsWith(monthPrefix);
      })
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [expenses, period, todayKey]);

  const totalSpentUsd = useMemo(
    () => Number(filtered.reduce((acc, e) => acc + (Number(e.amountUsd) || 0), 0).toFixed(2)),
    [filtered]
  );

  const earnedTodayUsd = useMemo(
    () => Number(((Number(todayFreightUsd) || 0) * (Number(driverPct) / 100)).toFixed(2)),
    [todayFreightUsd, driverPct]
  );

  const avgPerTripUsd = useMemo(() => {
    if (todayDelivered > 0 && earnedTodayUsd > 0) {
      return Math.max(0.5, earnedTodayUsd / todayDelivered);
    }
    return 1.5;
  }, [todayDelivered, earnedTodayUsd]);

  const netTodayUsd = Number((earnedTodayUsd - totalSpentUsd).toFixed(2));
  const missingUsd = Math.max(0, Number((totalSpentUsd - earnedTodayUsd).toFixed(2)));
  const missingTripsEst = missingUsd > 0 ? Math.ceil(missingUsd / avgPerTripUsd) : 0;
  const recoveryPct = totalSpentUsd > 0 ? Math.min(100, Math.round((earnedTodayUsd / totalSpentUsd) * 100)) : 100;
  const totalSpentBs = bcvRate > 0 ? Number((totalSpentUsd * bcvRate).toFixed(2)) : 0;
  const missingBs = bcvRate > 0 ? Number((missingUsd * bcvRate).toFixed(2)) : 0;
  const netBs = bcvRate > 0 ? Number((netTodayUsd * bcvRate).toFixed(2)) : 0;

  const handleAddExpense = (e) => {
    e.preventDefault();
    const num = Number(String(amount).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) {
      toast.error('Ingresa un monto válido.');
      return;
    }
    if (currency === 'BS' && !(bcvRate > 0)) {
      toast.error('Tu agencia no tiene tasa BCV configurada. Regístralo en USD.');
      return;
    }
    const amountUsd = currency === 'BS' ? Number((num / bcvRate).toFixed(2)) : Number(num.toFixed(2));
    const amountBs = currency === 'BS' ? Number(num.toFixed(2)) : (bcvRate > 0 ? Number((num * bcvRate).toFixed(2)) : 0);
    const meta = EXPENSE_CATEGORIES.find(c => c.id === cat) || EXPENSE_CATEGORIES[0];

    const newItem = {
      id: `exp-${Date.now()}`,
      category: cat,
      label: meta.label,
      icon: meta.icon,
      amountUsd,
      amountBs,
      note: note.trim(),
      dayKey: todayKey,
      createdAt: new Date().toISOString()
    };
    persist([newItem, ...expenses]);
    setAmount('');
    setNote('');
    toast.success(`Gasto registrado: ${meta.icon} $${amountUsd.toFixed(2)} USD`);
  };

  const handleDelete = (id) => {
    persist(expenses.filter(e => e.id !== id));
    toast.success('Gasto eliminado.');
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Selector de período */}
      <div className={`border rounded-2xl p-1.5 grid grid-cols-3 gap-1 ${card}`}>
        {[
          { id: 'today', label: 'Hoy' },
          { id: '7d', label: '7 Días' },
          { id: 'month', label: 'Este Mes' }
        ].map(p => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
              period === p.id ? 'bg-[#2F81F7] text-white' : muted
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Tarjeta principal: Punto de equilibrio / cuánto falta para recuperar tu plata */}
      {period === 'today' && (
        <div className={`border rounded-2xl p-4 space-y-2.5 ${
          missingUsd > 0
            ? 'border-amber-500/40 bg-amber-500/10'
            : 'border-emerald-500/40 bg-emerald-500/10'
        }`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                missingUsd > 0 ? 'text-amber-500' : 'text-emerald-500'
              }`}>
                {missingUsd > 0 ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                {missingUsd > 0 ? 'Te falta para recuperar tu plata' : '¡Ya recuperaste tus gastos de hoy!'}
              </span>
              <p className={`text-2xl font-black font-mono mt-0.5 ${
                missingUsd > 0 ? 'text-amber-500' : 'text-emerald-500'
              }`}>
                {missingUsd > 0 ? `$${missingUsd.toFixed(2)}` : `+$${Math.max(0, netTodayUsd).toFixed(2)}`}
                <span className="text-[11px] font-sans font-bold opacity-80 ml-1">USD</span>
              </p>
              {bcvRate > 0 && (
                <p className={`text-[10px] font-mono ${muted}`}>
                  {missingUsd > 0 ? fmtBs(missingBs) : `Libre: ${fmtBs(netBs)}`}
                </p>
              )}
            </div>
            {missingUsd > 0 && (
              <div className={`px-2.5 py-1.5 rounded-xl border text-center shrink-0 ${card}`}>
                <span className={`block text-[9px] font-bold uppercase ${muted}`}>Faltan aprox.</span>
                <span className="font-mono font-black text-sm text-amber-500">~{missingTripsEst}</span>
                <span className={`block text-[9px] ${muted}`}>carrera(s)</span>
              </div>
            )}
          </div>

          {/* Barra de recuperación */}
          <div className="space-y-1">
            <div className="w-full h-2.5 rounded-full bg-slate-500/20 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  missingUsd > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${recoveryPct}%` }}
              />
            </div>
            <div className={`flex items-center justify-between text-[10px] font-mono ${muted}`}>
              <span>Ganado ({driverPct}%): <b className="text-emerald-500">${earnedTodayUsd.toFixed(2)}</b></span>
              <span>{recoveryPct}% recuperado</span>
            </div>
          </div>
        </div>
      )}

      {/* KPIs Ganado vs Gastado */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <Wallet size={12} className="text-orange-500" />
            {period === 'today' ? 'Gastado Hoy' : period === '7d' ? 'Gastado 7 Días' : 'Gastado Mes'}
          </span>
          <p className="text-xl font-black font-mono text-orange-500 mt-0.5">${totalSpentUsd.toFixed(2)}</p>
          {totalSpentBs > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(totalSpentBs)}</p>}
        </div>

        <div className={`border rounded-2xl p-3.5 ${card}`}>
          <span className={`text-[10px] font-bold uppercase flex items-center gap-1 ${muted}`}>
            <TrendingUp size={12} className="text-emerald-500" />
            {period === 'today' ? 'Ganancia Libre' : 'Registros'}
          </span>
          {period === 'today' ? (
            <>
              <p className={`text-xl font-black font-mono mt-0.5 ${netTodayUsd >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                {netTodayUsd >= 0 ? `$${netTodayUsd.toFixed(2)}` : `-$${Math.abs(netTodayUsd).toFixed(2)}`}
              </p>
              {bcvRate > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(Math.abs(netBs))}</p>}
            </>
          ) : (
            <>
              <p className="text-xl font-black mt-0.5 tabular-nums">{filtered.length}</p>
              <p className={`text-[10px] ${muted}`}>gasto(s) guardado(s)</p>
            </>
          )}
        </div>
      </div>

      {/* Formulario rápido para anotar un gasto */}
      <form onSubmit={handleAddExpense} className={`border rounded-2xl p-4 space-y-3 ${card}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
            <Plus size={14} className="text-blue-500" /> Anotar gasto
          </h3>
          {bcvRate > 0 && (
            <span className={`text-[10px] font-mono ${muted}`}>BCV: {bcvRate.toFixed(2)} Bs.</span>
          )}
        </div>

        {/* Categorías de 1 toque */}
        <div className="grid grid-cols-4 gap-1.5">
          {EXPENSE_CATEGORIES.map(c => {
            const active = cat === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`py-2 px-1 rounded-xl border flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer transition-all ${
                  active ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                }`}
              >
                <span className="text-sm">{c.icon}</span>
                <span className="truncate max-w-full">{c.label}</span>
              </button>
            );
          })}
        </div>

        {/* Monto + moneda USD / Bs. */}
        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-7 relative">
            <DollarSign size={13} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${muted}`} />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder={currency === 'BS' ? 'Monto en Bs.' : 'Monto en USD'}
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className={`w-full pl-7 pr-3 py-2.5 rounded-xl border text-xs font-mono font-bold ${input}`}
            />
          </div>
          <div className={`col-span-5 border rounded-xl p-0.5 grid grid-cols-2 gap-0.5 ${sub}`}>
            {['USD', 'BS'].map(cur => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={`rounded-lg text-[11px] font-black cursor-pointer ${
                  currency === cur ? 'bg-[#2F81F7] text-white' : muted
                }`}
              >
                {cur === 'BS' ? 'Bs.' : 'USD'}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          placeholder="Nota opcional (ej. 5 litros bomba Cagua, almuerzo...)"
          value={note}
          onChange={e => setNote(e.target.value)}
          className={`w-full px-3 py-2 rounded-xl border text-xs ${input}`}
        />

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 active:scale-98"
        >
          <Plus size={14} /> Guardar gasto
        </button>
      </form>

      {/* Historial de gastos */}
      <div className="space-y-2">
        <h3 className={`text-[10px] font-black uppercase tracking-wider px-1 ${muted}`}>
          Gastos registrados ({filtered.length})
        </h3>
        {filtered.length === 0 ? (
          <div className={`border border-dashed rounded-2xl p-6 text-center ${card} ${muted}`}>
            Sin gastos registrados en este período.
          </div>
        ) : (
          filtered.map(item => (
            <div key={item.id} className={`border rounded-xl p-3 flex items-center justify-between gap-2 ${card}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-lg shrink-0">{item.icon || '💵'}</span>
                <div className="min-w-0">
                  <p className="font-bold truncate">{item.label}{item.note ? ` · ${item.note}` : ''}</p>
                  <p className={`text-[10px] ${muted}`}>
                    {new Date(item.createdAt).toLocaleString('es-VE', {
                      timeZone: 'America/Caracas',
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right font-mono">
                  <div className="font-black text-orange-500">${Number(item.amountUsd || 0).toFixed(2)}</div>
                  {item.amountBs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(item.amountBs)}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className={`p-1.5 rounded-lg border cursor-pointer ${sub} ${muted} hover:text-orange-500`}
                  title="Eliminar gasto"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
