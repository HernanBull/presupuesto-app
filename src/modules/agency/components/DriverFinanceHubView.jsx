import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft, Wallet, TrendingUp, TrendingDown, Plus, Trash2, Pencil,
  Copy, Download, CheckCircle2, AlertTriangle, Loader2, RefreshCw,
  PiggyBank, Target, Search, Calendar, BarChart3, List, FileText,
  DollarSign, X
} from 'lucide-react';
import toast from 'react-hot-toast';

const EXPENSE_CATEGORIES = [
  { id: 'gasolina', label: 'Gasolina', icon: '⛽' },
  { id: 'aceite', label: 'Aceite', icon: '🛢️' },
  { id: 'caucho', label: 'Caucho', icon: '🛞' },
  { id: 'repuesto', label: 'Repuesto', icon: '🔧' },
  { id: 'cadena', label: 'Cadena/Frenos', icon: '🔗' },
  { id: 'comida', label: 'Comida', icon: '🍜' },
  { id: 'datos', label: 'Saldo/Datos', icon: '📱' },
  { id: 'multa', label: 'Multa/Imprev.', icon: '⚠️' },
  { id: 'personal', label: 'Personal', icon: '🏠' },
  { id: 'otro', label: 'Otro', icon: '💵' }
];

const INCOME_CATEGORIES = [
  { id: 'propina', label: 'Propina', icon: '🪙' },
  { id: 'privado', label: 'Carrera priv.', icon: '🛵' },
  { id: 'bono', label: 'Bono', icon: '🎁' },
  { id: 'otro_ing', label: 'Otro ingreso', icon: '💵' }
];

const DEFAULT_SETTINGS = {
  driverPct: 70,
  weeklyGoalUsd: 100,
  piggyMode: 'pct', // 'pct' | 'fixed'
  piggyPct: 10,
  piggyFixedUsd: 0.25
};

function getVzlaDayKey(dateInput = new Date()) {
  try {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return getVzlaDayKey(new Date());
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

export default function DriverFinanceHubView({
  isDark,
  driverId,
  bcvRateInitial = 0,
  invokeApi,
  onBack
}) {
  const [subTab, setSubTab] = useState('summary'); // 'summary' | 'entries' | 'goals' | 'report'
  const [period, setPeriod] = useState('7d'); // 'today' | '7d' | 'month' | 'all'
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [bcvRate, setBcvRate] = useState(Number(bcvRateInitial) || 0);
  const [trips, setTrips] = useState([]);
  const [entries, setEntries] = useState([]);
  const [fixedExpenses, setFixedExpenses] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  // Formulario Movimientos
  const [entryType, setEntryType] = useState('expense'); // 'expense' | 'income'
  const [entryCat, setEntryCat] = useState('gasolina');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryCurrency, setEntryCurrency] = useState('USD'); // 'USD' | 'BS'
  const [entryDate, setEntryDate] = useState(getVzlaDayKey());
  const [entryNote, setEntryNote] = useState('');
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [entryFilter, setEntryFilter] = useState('all'); // 'all' | 'expense' | 'income'
  const [entrySearch, setEntrySearch] = useState('');

  // Formulario Gastos Fijos
  const [fixedLabel, setFixedLabel] = useState('');
  const [fixedAmount, setFixedAmount] = useState('');
  const [fixedFreq, setFixedFreq] = useState('weekly'); // 'weekly' | 'monthly'

  const cacheKey = driverId ? `axon_drv_finance_hub_v1_${driverId}` : '';
  const legacyKey = driverId ? `axon_drv_expenses_v1_${driverId}` : '';

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const saveLocalCache = useCallback((nextData) => {
    if (!cacheKey) return;
    try { localStorage.setItem(cacheKey, JSON.stringify({ ...nextData, ts: Date.now() })); } catch {}
  }, [cacheKey]);

  const syncToCloud = useCallback(async (nextEntries, nextFixed, nextSettings) => {
    saveLocalCache({ entries: nextEntries, fixedExpenses: nextFixed, settings: nextSettings, trips, bcvRate });
    // Mantener también legacy mirror para Estadísticas -> Gastos
    try {
      const legacyExpenses = nextEntries
        .filter(e => e.type === 'expense')
        .map(e => ({
          id: e.id,
          category: e.category,
          label: e.label,
          icon: e.icon,
          amountUsd: e.amountUsd,
          amountBs: e.amountBs,
          note: e.note,
          dayKey: e.dayKey,
          createdAt: e.createdAt
        }));
      if (legacyKey) localStorage.setItem(legacyKey, JSON.stringify(legacyExpenses));
    } catch {}

    setSyncing(true);
    try {
      await invokeApi('driver_finance_save', {
        entries: nextEntries,
        fixedExpenses: nextFixed,
        settings: nextSettings
      });
    } catch {
      toast.error('Guardado local. Se sincronizará cuando vuelva la conexión.');
    } finally {
      setSyncing(false);
    }
  }, [invokeApi, saveLocalCache, trips, bcvRate, legacyKey]);

  const loadFinance = useCallback(async ({ silent = false } = {}) => {
    if (!driverId) return;
    let hadCache = false;
    if (!silent && cacheKey) {
      try {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          const c = JSON.parse(raw);
          if (Array.isArray(c.entries)) {
            setEntries(c.entries);
            setFixedExpenses(Array.isArray(c.fixedExpenses) ? c.fixedExpenses : []);
            setSettings({ ...DEFAULT_SETTINGS, ...(c.settings || {}) });
            if (Array.isArray(c.trips)) setTrips(c.trips);
            if (c.bcvRate > 0) setBcvRate(Number(c.bcvRate));
            hadCache = true;
            setLoading(false);
          }
        }
      } catch {}
    }
    if (!hadCache && !silent) setLoading(true);
    setSyncing(true);
    try {
      const res = await invokeApi('driver_finance_load');
      if (Number(res?.bcvUsd) > 0) setBcvRate(Number(res.bcvUsd));
      const cloudTrips = Array.isArray(res?.trips) ? res.trips : [];
      setTrips(cloudTrips);

      let cloudEntries = Array.isArray(res?.finance?.entries) ? res.finance.entries : [];
      const cloudFixed = Array.isArray(res?.finance?.fixedExpenses) ? res.finance.fixedExpenses : [];
      const cloudSettings = { ...DEFAULT_SETTINGS, ...(res?.finance?.settings || {}) };

      // Migración automática única desde gastos locales anteriores si la nube está vacía
      if (cloudEntries.length === 0 && legacyKey) {
        try {
          const legacyRaw = localStorage.getItem(legacyKey);
          const legacyList = legacyRaw ? JSON.parse(legacyRaw) : [];
          if (Array.isArray(legacyList) && legacyList.length > 0) {
            cloudEntries = legacyList.map(le => ({
              id: le.id || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: 'expense',
              category: le.category || 'otro',
              label: le.label || 'Gasto',
              icon: le.icon || '💵',
              amountUsd: Number(le.amountUsd) || 0,
              amountBs: Number(le.amountBs) || 0,
              rateUsed: Number(res?.bcvUsd) || bcvRateInitial || 0,
              note: le.note || '',
              dayKey: le.dayKey || getVzlaDayKey(le.createdAt),
              createdAt: le.createdAt || new Date().toISOString()
            }));
            invokeApi('driver_finance_save', {
              entries: cloudEntries,
              fixedExpenses: cloudFixed,
              settings: cloudSettings
            }).catch(() => {});
          }
        } catch {}
      }

      setEntries(cloudEntries);
      setFixedExpenses(cloudFixed);
      setSettings(cloudSettings);
      saveLocalCache({
        entries: cloudEntries,
        fixedExpenses: cloudFixed,
        settings: cloudSettings,
        trips: cloudTrips,
        bcvRate: Number(res?.bcvUsd) || bcvRate
      });
    } catch {}
    finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [driverId, cacheKey, legacyKey, invokeApi, saveLocalCache, bcvRateInitial, bcvRate]);

  useEffect(() => {
    loadFinance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverId]);

  const todayKey = getVzlaDayKey();
  const minDayKey = useMemo(() => {
    if (period === 'today') return todayKey;
    if (period === '7d') return getVzlaDayKey(new Date(Date.now() - 6 * 86400000));
    if (period === 'month') return `${todayKey.slice(0, 7)}-01`;
    return '0000-01-01';
  }, [period, todayKey]);

  const periodTrips = useMemo(
    () => trips.filter(t => (t.dayKey || getVzlaDayKey(t.date)) >= minDayKey),
    [trips, minDayKey]
  );

  const periodEntries = useMemo(
    () => entries.filter(e => (e.dayKey || getVzlaDayKey(e.createdAt)) >= minDayKey),
    [entries, minDayKey]
  );

  const deliveryEarnedUsd = useMemo(() => {
    const gross = periodTrips.reduce((a, t) => a + (Number(t.feeUsd) || 0), 0);
    return Number(((gross * (Number(settings.driverPct) || 70)) / 100).toFixed(2));
  }, [periodTrips, settings.driverPct]);

  const extraIncomeUsd = useMemo(
    () => Number(periodEntries.filter(e => e.type === 'income').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0).toFixed(2)),
    [periodEntries]
  );

  const totalIncomeUsd = Number((deliveryEarnedUsd + extraIncomeUsd).toFixed(2));
  const totalExpensesUsd = useMemo(
    () => Number(periodEntries.filter(e => e.type === 'expense').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0).toFixed(2)),
    [periodEntries]
  );

  // Costo fijo equivalente según el período
  const fixedWeeklyUsd = useMemo(() => fixedExpenses.reduce((acc, f) => {
    const amt = Number(f.amountUsd) || 0;
    return acc + (f.freq === 'monthly' ? amt / 4.33 : amt);
  }, 0), [fixedExpenses]);

  const fixedPeriodUsd = useMemo(() => {
    if (period === 'today') return Number((fixedWeeklyUsd / 7).toFixed(2));
    if (period === '7d') return Number(fixedWeeklyUsd.toFixed(2));
    if (period === 'month') return Number((fixedWeeklyUsd * 4.33).toFixed(2));
    return 0;
  }, [period, fixedWeeklyUsd]);

  const netUsd = Number((totalIncomeUsd - totalExpensesUsd).toFixed(2));
  const netAfterFixedUsd = Number((netUsd - fixedPeriodUsd).toFixed(2));
  const missingBreakEvenUsd = Math.max(0, Number((totalExpensesUsd - totalIncomeUsd).toFixed(2)));
  const avgNetPerTrip = periodTrips.length > 0 ? netUsd / periodTrips.length : 0;
  const avgEarnPerTrip = periodTrips.length > 0 ? Math.max(0.5, deliveryEarnedUsd / periodTrips.length) : 1.5;
  const missingTripsEst = missingBreakEvenUsd > 0 ? Math.ceil(missingBreakEvenUsd / avgEarnPerTrip) : 0;
  const recoveryPct = totalExpensesUsd > 0 ? Math.min(100, Math.round((totalIncomeUsd / totalExpensesUsd) * 100)) : 100;

  // Proyecciones basadas en los últimos 7 días
  const last7Stats = useMemo(() => {
    const min7 = getVzlaDayKey(new Date(Date.now() - 6 * 86400000));
    const t7 = trips.filter(t => (t.dayKey || getVzlaDayKey(t.date)) >= min7);
    const e7 = entries.filter(e => (e.dayKey || getVzlaDayKey(e.createdAt)) >= min7);
    const gross7 = t7.reduce((a, t) => a + (Number(t.feeUsd) || 0), 0);
    const earn7 = (gross7 * (Number(settings.driverPct) || 70)) / 100;
    const ext7 = e7.filter(e => e.type === 'income').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0);
    const exp7 = e7.filter(e => e.type === 'expense').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0);
    const net7 = earn7 + ext7 - exp7;
    const daysActive = new Set([
      ...t7.map(t => t.dayKey || getVzlaDayKey(t.date)),
      ...e7.map(e => e.dayKey || getVzlaDayKey(e.createdAt))
    ]).size || 1;
    const avgDailyNet = net7 / Math.max(1, Math.min(7, daysActive));
    return {
      net7: Number(net7.toFixed(2)),
      earn7: Number((earn7 + ext7).toFixed(2)),
      exp7: Number(exp7.toFixed(2)),
      trips7: t7.length,
      avgDailyNet: Number(avgDailyNet.toFixed(2)),
      projWeekly: Number((avgDailyNet * 6).toFixed(2)),
      projMonthly: Number((avgDailyNet * 26).toFixed(2))
    };
  }, [trips, entries, settings.driverPct]);

  // Alcancía de mantenimiento acumulada del período
  const piggySavedUsd = useMemo(() => {
    if (settings.piggyMode === 'fixed') {
      return Number((periodTrips.length * (Number(settings.piggyFixedUsd) || 0)).toFixed(2));
    }
    return Number(((deliveryEarnedUsd * (Number(settings.piggyPct) || 0)) / 100).toFixed(2));
  }, [settings.piggyMode, settings.piggyFixedUsd, settings.piggyPct, periodTrips.length, deliveryEarnedUsd]);

  // Gráfico de barras últimos 7 días
  const last7DaysChart = useMemo(() => {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const dk = getVzlaDayKey(new Date(Date.now() - i * 86400000));
      const dTrips = trips.filter(t => (t.dayKey || getVzlaDayKey(t.date)) === dk);
      const dEntries = entries.filter(e => (e.dayKey || getVzlaDayKey(e.createdAt)) === dk);
      const inc = ((dTrips.reduce((a, t) => a + (Number(t.feeUsd) || 0), 0) * (Number(settings.driverPct) || 70)) / 100)
        + dEntries.filter(e => e.type === 'income').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0);
      const exp = dEntries.filter(e => e.type === 'expense').reduce((a, e) => a + (Number(e.amountUsd) || 0), 0);
      const label = new Date(`${dk}T12:00:00-04:00`).toLocaleDateString('es-VE', { weekday: 'narrow' }).toUpperCase();
      days.push({ dayKey: dk, label, inc: Number(inc.toFixed(2)), exp: Number(exp.toFixed(2)) });
    }
    return days;
  }, [trips, entries, settings.driverPct]);

  const maxChartVal = useMemo(
    () => Math.max(5, ...last7DaysChart.flatMap(d => [d.inc, d.exp])),
    [last7DaysChart]
  );

  // Desglose por categoría (gastos)
  const expensesByCategory = useMemo(() => {
    const map = {};
    periodEntries.filter(e => e.type === 'expense').forEach(e => {
      const k = e.category || 'otro';
      if (!map[k]) map[k] = { key: k, label: e.label || k, icon: e.icon || '💵', total: 0, count: 0 };
      map[k].total += Number(e.amountUsd) || 0;
      map[k].count += 1;
    });
    return Object.values(map)
      .map(x => ({
        ...x,
        total: Number(x.total.toFixed(2)),
        pct: totalExpensesUsd > 0 ? Math.round((x.total / totalExpensesUsd) * 100) : 0
      }))
      .sort((a, b) => b.total - a.total);
  }, [periodEntries, totalExpensesUsd]);

  // Resumen día por día
  const dailyRows = useMemo(() => {
    const map = {};
    periodTrips.forEach(t => {
      const dk = t.dayKey || getVzlaDayKey(t.date);
      if (!map[dk]) map[dk] = { dayKey: dk, trips: 0, inc: 0, exp: 0 };
      map[dk].trips += 1;
      map[dk].inc += ((Number(t.feeUsd) || 0) * (Number(settings.driverPct) || 70)) / 100;
    });
    periodEntries.forEach(e => {
      const dk = e.dayKey || getVzlaDayKey(e.createdAt);
      if (!map[dk]) map[dk] = { dayKey: dk, trips: 0, inc: 0, exp: 0 };
      if (e.type === 'income') map[dk].inc += Number(e.amountUsd) || 0;
      else map[dk].exp += Number(e.amountUsd) || 0;
    });
    return Object.values(map)
      .map(r => ({
        ...r,
        inc: Number(r.inc.toFixed(2)),
        exp: Number(r.exp.toFixed(2)),
        net: Number((r.inc - r.exp).toFixed(2))
      }))
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey));
  }, [periodTrips, periodEntries, settings.driverPct]);

  // Lista filtrada de movimientos
  const visibleEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return [...entries]
      .filter(e => {
        if (entryFilter !== 'all' && e.type !== entryFilter) return false;
        if (!q) return true;
        return (e.label || '').toLowerCase().includes(q) || (e.note || '').toLowerCase().includes(q);
      })
      .sort((a, b) => (b.dayKey || '').localeCompare(a.dayKey || '') || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [entries, entryFilter, entrySearch]);

  const handleSaveEntry = async (ev) => {
    ev.preventDefault();
    const num = Number(String(entryAmount).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) {
      toast.error('Ingresa un monto válido.');
      return;
    }
    if (entryCurrency === 'BS' && !(bcvRate > 0)) {
      toast.error('No hay tasa BCV disponible. Regístralo en USD.');
      return;
    }
    const catList = entryType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const catMeta = catList.find(c => c.id === entryCat) || catList[0];
    const amountUsd = entryCurrency === 'BS' ? Number((num / bcvRate).toFixed(2)) : Number(num.toFixed(2));
    const amountBs = entryCurrency === 'BS' ? Number(num.toFixed(2)) : (bcvRate > 0 ? Number((num * bcvRate).toFixed(2)) : 0);

    const record = {
      id: editingEntryId || `mov-${Date.now()}`,
      type: entryType,
      category: catMeta.id,
      label: catMeta.label,
      icon: catMeta.icon,
      amountUsd,
      amountBs,
      rateUsed: bcvRate || 0,
      note: entryNote.trim(),
      dayKey: entryDate || todayKey,
      createdAt: editingEntryId
        ? (entries.find(x => x.id === editingEntryId)?.createdAt || new Date().toISOString())
        : new Date().toISOString()
    };

    const nextEntries = editingEntryId
      ? entries.map(x => (x.id === editingEntryId ? record : x))
      : [record, ...entries];

    setEntries(nextEntries);
    setEntryAmount('');
    setEntryNote('');
    setEditingEntryId(null);
    toast.success(editingEntryId ? 'Movimiento actualizado.' : `${catMeta.icon} Guardado: $${amountUsd.toFixed(2)} USD`);
    await syncToCloud(nextEntries, fixedExpenses, settings);
  };

  const handleEditEntry = (e) => {
    setEditingEntryId(e.id);
    setEntryType(e.type || 'expense');
    setEntryCat(e.category || 'otro');
    setEntryAmount(String(e.amountUsd || ''));
    setEntryCurrency('USD');
    setEntryDate(e.dayKey || todayKey);
    setEntryNote(e.note || '');
    setSubTab('entries');
  };

  const handleDeleteEntry = async (id) => {
    const nextEntries = entries.filter(e => e.id !== id);
    setEntries(nextEntries);
    toast.success('Movimiento eliminado.');
    await syncToCloud(nextEntries, fixedExpenses, settings);
  };

  const handleAddFixed = async (ev) => {
    ev.preventDefault();
    const num = Number(String(fixedAmount).replace(',', '.'));
    if (!fixedLabel.trim() || !Number.isFinite(num) || num <= 0) {
      toast.error('Completa nombre y monto.');
      return;
    }
    const nextFixed = [
      ...fixedExpenses,
      { id: `fix-${Date.now()}`, label: fixedLabel.trim(), amountUsd: Number(num.toFixed(2)), freq: fixedFreq }
    ];
    setFixedExpenses(nextFixed);
    setFixedLabel('');
    setFixedAmount('');
    toast.success('Gasto fijo guardado.');
    await syncToCloud(entries, nextFixed, settings);
  };

  const handleRemoveFixed = async (id) => {
    const nextFixed = fixedExpenses.filter(f => f.id !== id);
    setFixedExpenses(nextFixed);
    await syncToCloud(entries, nextFixed, settings);
  };

  const handleSaveSettings = async () => {
    toast.success('Metas y alcancía guardadas.');
    await syncToCloud(entries, fixedExpenses, settings);
  };

  const handleCopySummary = () => {
    const labelMap = { today: 'Hoy', '7d': 'Últimos 7 días', month: 'Este Mes', all: 'Histórico' };
    const text =
      `💰 MIS FINANZAS — ${labelMap[period]}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `🛵 Carreras: ${periodTrips.length}\n` +
      `✅ Ingresos delivery (${settings.driverPct}%): $${deliveryEarnedUsd.toFixed(2)}\n` +
      (extraIncomeUsd > 0 ? `🪙 Ingresos extras: $${extraIncomeUsd.toFixed(2)}\n` : '') +
      `💸 Gastos registrados: $${totalExpensesUsd.toFixed(2)}\n` +
      `📊 Balance neto: ${netUsd >= 0 ? '+' : '-'}$${Math.abs(netUsd).toFixed(2)} USD` +
      (bcvRate > 0 ? ` (${fmtBs(Math.abs(netUsd) * bcvRate)})` : '') + `\n` +
      `🏦 Alcancía moto sugerida: $${piggySavedUsd.toFixed(2)} USD\n` +
      (expensesByCategory.length > 0
        ? `\nPrincipales gastos:\n` + expensesByCategory.slice(0, 5).map(c => `• ${c.icon} ${c.label}: $${c.total.toFixed(2)} (${c.pct}%)`).join('\n')
        : '');
    try {
      navigator.clipboard.writeText(text);
      toast.success('Resumen copiado para WhatsApp.');
    } catch {}
  };

  const handleExportCsv = () => {
    const header = 'Fecha,Tipo,Categoria,Monto USD,Monto Bs,Nota\n';
    const rows = periodEntries.map(e =>
      `${e.dayKey || ''},${e.type === 'income' ? 'Ingreso extra' : 'Gasto'},"${(e.label || '').replace(/"/g, '""')}",${Number(e.amountUsd || 0).toFixed(2)},${Number(e.amountBs || 0).toFixed(2)},"${(e.note || '').replace(/"/g, '""')}"`
    ).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mis_finanzas_${period}_${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const weeklyGoalPct = Number(settings.weeklyGoalUsd) > 0
    ? Math.min(100, Math.round((Math.max(0, last7Stats.net7) / Number(settings.weeklyGoalUsd)) * 100))
    : 0;
  const weeklyGoalMissing = Math.max(0, Number((Number(settings.weeklyGoalUsd || 0) - last7Stats.net7).toFixed(2)));
  const isPositive = netUsd >= 0;

  return (
    <div className="space-y-3 text-xs">
      {/* Header interno */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className={`px-3 py-2 rounded-xl border font-bold flex items-center gap-1.5 cursor-pointer ${card}`}
        >
          <ArrowLeft size={14} /> Inicio
        </button>
        <div className="text-center min-w-0">
          <h2 className="font-black text-sm flex items-center justify-center gap-1.5">
            <Wallet size={16} className="text-emerald-500" /> Mis Finanzas
          </h2>
          <p className={`text-[10px] ${muted}`}>
            {syncing ? 'Guardando en la nube...' : 'Control personal guardado en la nube'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadFinance({ silent: true })}
          className={`p-2 rounded-xl border cursor-pointer ${card}`}
          title="Sincronizar"
        >
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* 4 Sub-pestañas */}
      <div className={`border rounded-2xl p-1 grid grid-cols-4 gap-1 ${card}`}>
        {[
          { id: 'summary', label: 'Resumen', icon: BarChart3 },
          { id: 'entries', label: 'Movim.', icon: List },
          { id: 'goals', label: 'Alcancía', icon: PiggyBank },
          { id: 'report', label: 'Reporte', icon: FileText }
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`py-2 px-1 rounded-xl text-[10px] font-bold cursor-pointer flex flex-col items-center gap-0.5 ${
              subTab === id ? 'bg-[#2F81F7] text-white' : muted
            }`}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center"><Loader2 size={24} className="animate-spin mx-auto text-blue-500" /></div>
      ) : (
        <>
          {/* VISTA 1: RESUMEN */}
          {subTab === 'summary' && (
            <div className="space-y-3">
              {/* Período */}
              <div className={`border rounded-2xl p-1 grid grid-cols-4 gap-1 ${card}`}>
                {[
                  { id: 'today', label: 'Hoy' },
                  { id: '7d', label: 'Semana' },
                  { id: 'month', label: 'Mes' },
                  { id: 'all', label: 'Todo' }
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

              {/* Balance Neto Real */}
              <div className={`border rounded-2xl p-4 space-y-2.5 ${
                isPositive ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/40 bg-amber-500/10'
              }`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                      isPositive ? 'text-emerald-500' : 'text-amber-500'
                    }`}>
                      {isPositive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                      {isPositive ? 'Balance positivo (ganando)' : 'Te falta para recuperar tu plata'}
                    </span>
                    <p className={`text-3xl font-black font-mono mt-0.5 ${isPositive ? 'text-emerald-500' : 'text-amber-500'}`}>
                      {isPositive ? `+$${netUsd.toFixed(2)}` : `-$${Math.abs(netUsd).toFixed(2)}`}
                      <span className="text-xs font-sans font-bold opacity-75 ml-1">USD</span>
                    </p>
                    {bcvRate > 0 && (
                      <p className={`text-[11px] font-mono ${muted}`}>{fmtBs(Math.abs(netUsd) * bcvRate)}</p>
                    )}
                  </div>
                  {missingBreakEvenUsd > 0 && (
                    <div className={`px-2.5 py-1.5 rounded-xl border text-center shrink-0 ${card}`}>
                      <span className={`block text-[9px] font-bold uppercase ${muted}`}>Faltan aprox.</span>
                      <span className="font-mono font-black text-sm text-amber-500">~{missingTripsEst}</span>
                      <span className={`block text-[9px] ${muted}`}>carrera(s)</span>
                    </div>
                  )}
                </div>

                {/* Barra de recuperación */}
                {totalExpensesUsd > 0 && (
                  <div className="space-y-1">
                    <div className="w-full h-2 rounded-full bg-slate-500/20 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${missingBreakEvenUsd > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                        style={{ width: `${recoveryPct}%` }}
                      />
                    </div>
                    <div className={`flex justify-between text-[10px] font-mono ${muted}`}>
                      <span>{recoveryPct}% recuperado</span>
                      <span>{periodTrips.length} carrera(s)</span>
                    </div>
                  </div>
                )}

                {fixedPeriodUsd > 0 && (
                  <p className={`text-[10px] pt-1 border-t border-inherit ${muted}`}>
                    Después de gastos fijos (${fixedPeriodUsd.toFixed(2)}):{' '}
                    <b className={netAfterFixedUsd >= 0 ? 'text-emerald-500' : 'text-amber-500'}>
                      {netAfterFixedUsd >= 0 ? `+$${netAfterFixedUsd.toFixed(2)}` : `-$${Math.abs(netAfterFixedUsd).toFixed(2)}`} USD
                    </b>
                  </p>
                )}
              </div>

              {/* KPIs rápidos */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className={`border rounded-2xl p-3.5 ${card}`}>
                  <span className={`text-[10px] font-bold uppercase ${muted}`}>Ingresos Totales</span>
                  <p className="text-xl font-black font-mono text-emerald-500 mt-0.5">${totalIncomeUsd.toFixed(2)}</p>
                  <p className={`text-[10px] ${muted}`}>
                    Fletes: ${deliveryEarnedUsd.toFixed(2)}
                    {extraIncomeUsd > 0 ? ` · Extra: $${extraIncomeUsd.toFixed(2)}` : ''}
                  </p>
                </div>
                <div className={`border rounded-2xl p-3.5 ${card}`}>
                  <span className={`text-[10px] font-bold uppercase ${muted}`}>Gastos Totales</span>
                  <p className="text-xl font-black font-mono text-orange-500 mt-0.5">${totalExpensesUsd.toFixed(2)}</p>
                  <p className={`text-[10px] ${muted}`}>
                    Alcancía moto: <b className="text-blue-500">${piggySavedUsd.toFixed(2)}</b>
                  </p>
                </div>
              </div>

              {/* Acciones rápidas de 1 toque */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { setEntryType('expense'); setEntryCat('gasolina'); setEditingEntryId(null); setSubTab('entries'); }}
                  className="py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} /> Anotar Gasto
                </button>
                <button
                  type="button"
                  onClick={() => { setEntryType('income'); setEntryCat('propina'); setEditingEntryId(null); setSubTab('entries'); }}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} /> Ingreso Extra
                </button>
              </div>

              {/* Gráfico de barras últimos 7 días */}
              <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-black uppercase tracking-wider">Últimos 7 días</span>
                  <span className={`flex items-center gap-2 text-[10px] ${muted}`}>
                    <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-emerald-500" /> Ing.</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-orange-500" /> Gas.</span>
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5 items-end h-28 pt-2">
                  {last7DaysChart.map(d => {
                    const incH = Math.max(d.inc > 0 ? 6 : 2, Math.round((d.inc / maxChartVal) * 90));
                    const expH = Math.max(d.exp > 0 ? 6 : 2, Math.round((d.exp / maxChartVal) * 90));
                    return (
                      <div key={d.dayKey} className="flex flex-col items-center justify-end h-full gap-1">
                        <div className="flex items-end gap-0.5 h-20">
                          <div className="w-2.5 rounded-t bg-emerald-500 transition-all" style={{ height: `${incH}%` }} title={`Ingresos: $${d.inc}`} />
                          <div className="w-2.5 rounded-t bg-orange-500 transition-all" style={{ height: `${expH}%` }} title={`Gastos: $${d.exp}`} />
                        </div>
                        <span className={`text-[9px] font-bold ${d.dayKey === todayKey ? 'text-blue-500' : muted}`}>{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Proyecciones automáticas */}
              <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
                <h3 className="font-black text-xs uppercase tracking-wider">Proyecciones automáticas</h3>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className={`border rounded-xl p-2 ${sub}`}>
                    <span className={`block text-[9px] uppercase ${muted}`}>Prom. día</span>
                    <span className="font-mono font-black text-sm">${last7Stats.avgDailyNet.toFixed(2)}</span>
                  </div>
                  <div className={`border rounded-xl p-2 ${sub}`}>
                    <span className={`block text-[9px] uppercase ${muted}`}>Semana (6d)</span>
                    <span className="font-mono font-black text-sm text-emerald-500">${last7Stats.projWeekly.toFixed(0)}</span>
                  </div>
                  <div className={`border rounded-xl p-2 ${sub}`}>
                    <span className={`block text-[9px] uppercase ${muted}`}>Mes (26d)</span>
                    <span className="font-mono font-black text-sm text-blue-500">${last7Stats.projMonthly.toFixed(0)}</span>
                  </div>
                </div>
                {periodTrips.length > 0 && (
                  <p className={`text-[10px] text-center ${muted}`}>
                    Ganancia libre promedio por carrera: <b className="text-emerald-500">${avgNetPerTrip.toFixed(2)} USD</b>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* VISTA 2: MOVIMIENTOS */}
          {subTab === 'entries' && (
            <div className="space-y-3">
              <form onSubmit={handleSaveEntry} className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-xs uppercase tracking-wider">
                    {editingEntryId ? 'Editar movimiento' : 'Registrar movimiento'}
                  </span>
                  {editingEntryId && (
                    <button
                      type="button"
                      onClick={() => { setEditingEntryId(null); setEntryAmount(''); setEntryNote(''); }}
                      className={`text-[10px] font-bold flex items-center gap-0.5 cursor-pointer ${muted}`}
                    >
                      <X size={12} /> Cancelar
                    </button>
                  )}
                </div>

                {/* Gasto vs Ingreso Extra */}
                <div className={`border rounded-xl p-1 grid grid-cols-2 gap-1 ${sub}`}>
                  <button
                    type="button"
                    onClick={() => { setEntryType('expense'); setEntryCat('gasolina'); }}
                    className={`py-2 rounded-lg text-[11px] font-black cursor-pointer ${
                      entryType === 'expense' ? 'bg-orange-600 text-white' : muted
                    }`}
                  >
                    − Gasto
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEntryType('income'); setEntryCat('propina'); }}
                    className={`py-2 rounded-lg text-[11px] font-black cursor-pointer ${
                      entryType === 'income' ? 'bg-emerald-600 text-white' : muted
                    }`}
                  >
                    + Ingreso Extra
                  </button>
                </div>

                {/* Categorías */}
                <div className={`grid gap-1.5 ${entryType === 'expense' ? 'grid-cols-5' : 'grid-cols-4'}`}>
                  {(entryType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setEntryCat(c.id)}
                      className={`py-1.5 px-0.5 rounded-xl border flex flex-col items-center gap-0.5 text-[9px] font-bold cursor-pointer ${
                        entryCat === c.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                      }`}
                    >
                      <span className="text-sm">{c.icon}</span>
                      <span className="truncate max-w-full">{c.label}</span>
                    </button>
                  ))}
                </div>

                {/* Monto + USD/Bs */}
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-7 relative">
                    <DollarSign size={13} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${muted}`} />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={entryCurrency === 'BS' ? 'Monto en Bs.' : 'Monto en USD'}
                      value={entryAmount}
                      onChange={e => setEntryAmount(e.target.value)}
                      className={`w-full pl-7 pr-2.5 py-2.5 rounded-xl border text-xs font-mono font-bold ${input}`}
                    />
                  </div>
                  <div className={`col-span-5 border rounded-xl p-0.5 grid grid-cols-2 gap-0.5 ${sub}`}>
                    {['USD', 'BS'].map(cur => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setEntryCurrency(cur)}
                        className={`rounded-lg text-[11px] font-black cursor-pointer ${
                          entryCurrency === cur ? 'bg-[#2F81F7] text-white' : muted
                        }`}
                      >
                        {cur === 'BS' ? 'Bs.' : 'USD'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="date"
                    value={entryDate}
                    onChange={e => setEntryDate(e.target.value)}
                    className={`col-span-5 px-2.5 py-2 rounded-xl border text-[11px] font-mono ${input}`}
                  />
                  <input
                    type="text"
                    placeholder="Nota (opcional)..."
                    value={entryNote}
                    onChange={e => setEntryNote(e.target.value)}
                    className={`col-span-7 px-3 py-2 rounded-xl border text-xs ${input}`}
                  />
                </div>

                <button
                  type="submit"
                  className={`w-full py-2.5 rounded-xl text-white font-black text-xs cursor-pointer ${
                    entryType === 'expense' ? 'bg-orange-600 hover:bg-orange-500' : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {editingEntryId ? 'Guardar cambios' : (entryType === 'expense' ? 'Guardar gasto' : 'Guardar ingreso extra')}
                </button>
              </form>

              {/* Filtros y buscador */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search size={13} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${muted}`} />
                  <input
                    type="text"
                    placeholder="Buscar gasto o nota..."
                    value={entrySearch}
                    onChange={e => setEntrySearch(e.target.value)}
                    className={`w-full pl-8 pr-2.5 py-2 rounded-xl border text-xs ${input}`}
                  />
                </div>
                <select
                  value={entryFilter}
                  onChange={e => setEntryFilter(e.target.value)}
                  className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold cursor-pointer ${card}`}
                >
                  <option value="all">Todos</option>
                  <option value="expense">Gastos</option>
                  <option value="income">Ingresos</option>
                </select>
              </div>

              {/* Lista */}
              <div className="space-y-2">
                {visibleEntries.length === 0 ? (
                  <div className={`border border-dashed rounded-2xl p-6 text-center ${card} ${muted}`}>
                    Aún no hay movimientos registrados.
                  </div>
                ) : (
                  visibleEntries.map(item => (
                    <div key={item.id} className={`border rounded-xl p-3 flex items-center justify-between gap-2 ${card}`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg shrink-0">{item.icon || '💵'}</span>
                        <div className="min-w-0">
                          <p className="font-bold truncate">{item.label}{item.note ? ` · ${item.note}` : ''}</p>
                          <p className={`text-[10px] ${muted}`}>{fmtShortDay(item.dayKey)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right font-mono mr-1">
                          <div className={`font-black ${item.type === 'income' ? 'text-emerald-500' : 'text-orange-500'}`}>
                            {item.type === 'income' ? '+' : '-'}${Number(item.amountUsd || 0).toFixed(2)}
                          </div>
                          {item.amountBs > 0 && <div className={`text-[9px] ${muted}`}>{fmtBs(item.amountBs)}</div>}
                        </div>
                        <button type="button" onClick={() => handleEditEntry(item)} className={`p-1.5 rounded-lg border cursor-pointer ${sub} text-blue-500`}>
                          <Pencil size={12} />
                        </button>
                        <button type="button" onClick={() => handleDeleteEntry(item.id)} className={`p-1.5 rounded-lg border cursor-pointer ${sub} text-orange-500`}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* VISTA 3: AHORRO, ALCANÍA & METAS */}
          {subTab === 'goals' && (
            <div className="space-y-3">
              {/* Meta semanal */}
              <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <Target size={14} className="text-blue-500" /> Meta Semanal Libre
                  </h3>
                  <span className="font-mono font-black text-emerald-500">{weeklyGoalPct}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-500/20 overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${weeklyGoalPct}%` }} />
                </div>
                <p className={`text-[11px] ${muted}`}>
                  {weeklyGoalMissing > 0
                    ? <>Te faltan <b className="text-amber-500">${weeklyGoalMissing.toFixed(2)} USD</b> esta semana para cumplir tu meta.</>
                    : <b className="text-emerald-500">🎉 ¡Meta semanal cumplida!</b>}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className={`block text-[10px] uppercase mb-1 ${muted}`}>Meta semanal (USD)</span>
                    <input
                      type="number"
                      min="1"
                      step="5"
                      value={settings.weeklyGoalUsd}
                      onChange={e => setSettings(s => ({ ...s, weeklyGoalUsd: Number(e.target.value) || 0 }))}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${input}`}
                    />
                  </label>
                  <label className="block">
                    <span className={`block text-[10px] uppercase mb-1 ${muted}`}>Tu % por carrera</span>
                    <input
                      type="number"
                      min="10"
                      max="100"
                      value={settings.driverPct}
                      onChange={e => setSettings(s => ({ ...s, driverPct: Math.min(100, Math.max(10, Number(e.target.value) || 70)) }))}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${input}`}
                    />
                  </label>
                </div>
              </div>

              {/* Alcancía de mantenimiento */}
              <div className={`border border-blue-500/35 bg-blue-500/5 rounded-2xl p-4 space-y-3`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5 text-blue-500">
                      <PiggyBank size={15} /> Alcancía de tu Moto
                    </h3>
                    <p className={`text-[10px] ${muted}`}>Separa plata para aceite, frenos, cadena y cauchos.</p>
                  </div>
                  <span className="font-mono font-black text-lg text-blue-500">${piggySavedUsd.toFixed(2)}</span>
                </div>

                <div className={`border rounded-xl p-1 grid grid-cols-2 gap-1 ${card}`}>
                  <button
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, piggyMode: 'pct' }))}
                    className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${settings.piggyMode === 'pct' ? 'bg-[#2F81F7] text-white' : muted}`}
                  >
                    % por carrera
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings(s => ({ ...s, piggyMode: 'fixed' }))}
                    className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${settings.piggyMode === 'fixed' ? 'bg-[#2F81F7] text-white' : muted}`}
                  >
                    Monto fijo / viaje
                  </button>
                </div>

                {settings.piggyMode === 'pct' ? (
                  <label className="block">
                    <span className={`block text-[10px] uppercase mb-1 ${muted}`}>Porcentaje a apartar (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="50"
                      value={settings.piggyPct}
                      onChange={e => setSettings(s => ({ ...s, piggyPct: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${input}`}
                    />
                  </label>
                ) : (
                  <label className="block">
                    <span className={`block text-[10px] uppercase mb-1 ${muted}`}>USD fijos por carrera</span>
                    <input
                      type="number"
                      min="0"
                      step="0.05"
                      value={settings.piggyFixedUsd}
                      onChange={e => setSettings(s => ({ ...s, piggyFixedUsd: Math.max(0, Number(e.target.value) || 0) }))}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${input}`}
                    />
                  </label>
                )}

                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="w-full py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-black text-xs cursor-pointer"
                >
                  Guardar metas y alcancía
                </button>
              </div>

              {/* Gastos fijos */}
              <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div>
                  <h3 className="font-black text-xs uppercase tracking-wider">Gastos Fijos / Recurrentes</h3>
                  <p className={`text-[10px] ${muted}`}>Alquiler de moto, cuota, plan de datos (~${fixedWeeklyUsd.toFixed(2)}/sem).</p>
                </div>

                <form onSubmit={handleAddFixed} className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    placeholder="Ej. Plan datos, alquiler..."
                    value={fixedLabel}
                    onChange={e => setFixedLabel(e.target.value)}
                    className={`col-span-5 px-2.5 py-2 rounded-xl border text-xs ${input}`}
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="$"
                    value={fixedAmount}
                    onChange={e => setFixedAmount(e.target.value)}
                    className={`col-span-3 px-2 py-2 rounded-xl border text-xs font-mono font-bold ${input}`}
                  />
                  <select
                    value={fixedFreq}
                    onChange={e => setFixedFreq(e.target.value)}
                    className={`col-span-4 px-2 py-2 rounded-xl border text-[11px] font-bold ${sub}`}
                  >
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensual</option>
                  </select>
                  <button type="submit" className="col-span-12 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs cursor-pointer">
                    + Agregar gasto fijo
                  </button>
                </form>

                {fixedExpenses.length > 0 && (
                  <div className="space-y-1.5">
                    {fixedExpenses.map(f => (
                      <div key={f.id} className={`border rounded-xl px-3 py-2 flex items-center justify-between gap-2 ${sub}`}>
                        <span className="font-bold truncate">{f.label} <span className={`font-normal text-[10px] ${muted}`}>({f.freq === 'monthly' ? 'Mensual' : 'Semanal'})</span></span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-black text-orange-500">${Number(f.amountUsd || 0).toFixed(2)}</span>
                          <button type="button" onClick={() => handleRemoveFixed(f.id)} className={`${muted} hover:text-orange-500 cursor-pointer`}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VISTA 4: REPORTE */}
          {subTab === 'report' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy size={14} /> Copiar WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={`py-2.5 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${card}`}
                >
                  <Download size={14} /> Descargar CSV
                </button>
              </div>

              {/* Desglose por categoría */}
              <div className={`border rounded-2xl p-4 space-y-2.5 ${card}`}>
                <h3 className="font-black text-xs uppercase tracking-wider">Desglose de gastos</h3>
                {expensesByCategory.length === 0 ? (
                  <p className={`text-[11px] text-center py-3 ${muted}`}>Sin gastos en este período.</p>
                ) : (
                  expensesByCategory.map(c => (
                    <div key={c.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">{c.icon} {c.label} ({c.count})</span>
                        <span className="font-mono font-bold text-orange-500">
                          ${c.total.toFixed(2)} <span className={muted}>({c.pct}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
                        <div className="h-full rounded-full bg-orange-500" style={{ width: `${c.pct}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tabla día por día */}
              <div className={`border rounded-2xl p-4 space-y-2 ${card}`}>
                <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar size={13} className="text-blue-500" /> Balance día por día
                </h3>
                {dailyRows.length === 0 ? (
                  <p className={`text-[11px] text-center py-3 ${muted}`}>Sin movimientos registrados en este período.</p>
                ) : (
                  <div className="space-y-1.5">
                    {dailyRows.map(r => (
                      <div key={r.dayKey} className={`border rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] ${sub}`}>
                        <div>
                          <span className="font-bold capitalize">{fmtShortDay(r.dayKey)}</span>
                          <span className={`text-[10px] ml-1.5 ${muted}`}>{r.trips} v.</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[10px]">
                          <span className="text-emerald-500">+${r.inc.toFixed(2)}</span>
                          <span className="text-orange-500">-${r.exp.toFixed(2)}</span>
                          <span className={`font-black ${r.net >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                            {r.net >= 0 ? `+$${r.net.toFixed(2)}` : `-$${Math.abs(r.net).toFixed(2)}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
