import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Calculator, Megaphone, Receipt, Plus, Trash2, Download,
  Loader2, TrendingUp, AlertTriangle, Shirt, Briefcase, HeartPulse,
  Wrench, FileWarning, Sparkles, DollarSign, Save
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, PieChart, Pie, Cell, Legend
} from 'recharts';
import toast from 'react-hot-toast';
import {
  fetchAgencyReportOrders,
  fetchAgencyDrivers,
  fetchLiveExchangeRates,
  getAgencyRatesConfig,
  getVzlaDateKey,
  extractDeliveryFee,
  saveAgencyWorkingHoursPatch,
  exportReportToCsv
} from '../services/agencyService';

const EXPENSE_CATEGORIES = [
  { id: 'uniformes', label: 'Uniformes / Ropa / Gorras', color: '#2563EB', icon: Shirt },
  { id: 'equipos', label: 'Bolsos Térmicos / Cajas', color: '#0EA5E9', icon: Briefcase },
  { id: 'salud', label: 'Medicina / Accidentes', color: '#EA580C', icon: HeartPulse },
  { id: 'multas', label: 'Multas / Tránsito / Permisos', color: '#D97706', icon: FileWarning },
  { id: 'mantenimiento', label: 'Combustible / Auxilio / Taller', color: '#10B981', icon: Wrench },
  { id: 'publicidad', label: 'Publicidad / Diseño / Imprenta', color: '#8B5CF6', icon: Megaphone },
  { id: 'otros', label: 'Otros Imprevistos', color: '#64748B', icon: Receipt }
];

const AD_CHANNELS = [
  'Instagram / Reels',
  'TikTok',
  'WhatsApp Status / Difusión',
  'Volantes / Calle',
  'Radio / Local',
  'Promo Envío Gratis',
  'Alianza / Influencer'
];

export default function AgencyFinancePage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [tab, setTab] = useState('formula'); // 'formula' | 'marketing' | 'expenses'
  const [saving, setSaving] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);

  const initialRates = useMemo(() => getAgencyRatesConfig(agency), [agency?.working_hours?.exchange_rates]);
  const [usdRate, setUsdRate] = useState(initialRates.bcv_usd || 0);
  const [eurRate, setEurRate] = useState(initialRates.bcv_eur || 0);

  const todayKey = getVzlaDateKey();
  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM
  const [selectedMonth, setSelectedMonth] = useState(monthPrefix);

  const [expenses, setExpenses] = useState(() =>
    Array.isArray(agency?.working_hours?.finance?.expenses) ? agency.working_hours.finance.expenses : []
  );
  const [campaigns, setCampaigns] = useState(() =>
    Array.isArray(agency?.working_hours?.finance?.campaigns) ? agency.working_hours.finance.campaigns : []
  );

  // Filtro y formularios
  const [catFilter, setCatFilter] = useState('all');
  const [expDraft, setExpDraft] = useState({
    date: todayKey,
    category: 'uniformes',
    description: '',
    driver_name: '',
    amount: '',
    currency: 'USD',
    status: 'pagado',
    notes: ''
  });
  const [campDraft, setCampDraft] = useState({
    name: '',
    channel: AD_CHANNELS[0],
    start_date: todayKey,
    end_date: todayKey,
    budget: '',
    currency: 'USD',
    notes: ''
  });

  // Simulador rápido de punto de equilibrio
  const splitStorageKey = `agency_driver_pct_${agency?.id || 'default'}`;
  const defaultDriverPct = (() => {
    try {
      const raw = localStorage.getItem(splitStorageKey);
      if (raw !== null && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
      }
    } catch {}
    return 75;
  })();
  const [simAvgFee, setSimAvgFee] = useState(String(agency?.moto_base_fee || 2.5));
  const [simDriverPct, setSimDriverPct] = useState(defaultDriverPct);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const chartText = isDark ? '#9DA7B3' : '#59636E';
  const chartGrid = isDark ? '#262C36' : '#E5E9F0';

  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);
  const agencyPct = 100 - defaultDriverPct;

  useEffect(() => {
    if (!agency?.id) return;
    const loadData = async () => {
      setLoadingOrders(true);
      try {
        const startIso = new Date(`${selectedMonth}-01T00:00:00-04:00`).toISOString();
        const [y, m] = selectedMonth.split('-').map(Number);
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const endIso = new Date(`${selectedMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();
        const [rep, drvs, live] = await Promise.all([
          fetchAgencyReportOrders(agency.id, startIso, endIso),
          fetchAgencyDrivers(agency.id),
          (!usdRate || !eurRate) ? fetchLiveExchangeRates() : Promise.resolve({ usd: null, eur: null })
        ]);
        setOrders(rep.orders || []);
        setDrivers(drvs || []);
        if (!usdRate && live?.usd) setUsdRate(Number(live.usd.toFixed(2)));
        if (!eurRate && live?.eur) setEurRate(Number(live.eur.toFixed(2)));
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingOrders(false);
      }
    };
    loadData();
  }, [agency?.id, selectedMonth]);

  const toUsdAndBs = (amount, currency) => {
    const val = Number(amount) || 0;
    const u = Number(usdRate) || 0;
    const e = Number(eurRate) || 0;
    if (currency === 'BS') {
      return { amountUsd: u > 0 ? val / u : 0, amountBs: val, rateUsed: u };
    }
    if (currency === 'EUR') {
      const bs = e > 0 ? val * e : 0;
      return { amountUsd: u > 0 && bs > 0 ? bs / u : val, amountBs: bs, rateUsed: e };
    }
    return { amountUsd: val, amountBs: u > 0 ? val * u : 0, rateUsed: u };
  };

  const fmtBs = (v) => `Bs. ${(Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const toEur = (usd) => (usdRate > 0 && eurRate > 0 ? ((Number(usd) || 0) * usdRate) / eurRate : 0);

  const persistFinance = async (nextExpenses, nextCampaigns, successMsg = null) => {
    if (!agency?.id) return;
    setSaving(true);
    try {
      const prevFin = agency?.working_hours?.finance || {};
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        finance: {
          ...prevFin,
          expenses: nextExpenses,
          campaigns: nextCampaigns,
          updated_at: new Date().toISOString()
        }
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      if (successMsg) toast.success(successMsg);
    } catch (e) {
      toast.error('Error guardando datos financieros.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expDraft.description.trim() || !(Number(expDraft.amount) > 0)) {
      return toast.error('Escribe una descripción y un monto mayor a 0.');
    }
    const conv = toUsdAndBs(expDraft.amount, expDraft.currency);
    const row = {
      id: `exp-${Date.now()}`,
      date: expDraft.date || todayKey,
      category: expDraft.category,
      description: expDraft.description.trim(),
      driver_name: expDraft.driver_name || '',
      amount_original: Number(expDraft.amount),
      currency: expDraft.currency,
      amount_usd: Number(conv.amountUsd.toFixed(2)),
      amount_bs: Number(conv.amountBs.toFixed(2)),
      rate_used: conv.rateUsed,
      status: expDraft.status,
      notes: expDraft.notes.trim()
    };
    const next = [row, ...expenses];
    setExpenses(next);
    setExpDraft(prev => ({ ...prev, description: '', amount: '', notes: '', driver_name: '' }));
    await persistFinance(next, campaigns, 'Gasto registrado y guardado.');
  };

  const handleDeleteExpense = async (id) => {
    const next = expenses.filter(x => x.id !== id);
    setExpenses(next);
    await persistFinance(next, campaigns, 'Gasto eliminado.');
  };

  const handleAddCampaign = async (e) => {
    e.preventDefault();
    if (!campDraft.name.trim() || !(Number(campDraft.budget) > 0)) {
      return toast.error('Escribe el nombre de la campaña y la inversión.');
    }
    const conv = toUsdAndBs(campDraft.budget, campDraft.currency);
    const row = {
      id: `cmp-${Date.now()}`,
      name: campDraft.name.trim(),
      channel: campDraft.channel,
      start_date: campDraft.start_date || todayKey,
      end_date: campDraft.end_date || campDraft.start_date || todayKey,
      budget_original: Number(campDraft.budget),
      currency: campDraft.currency,
      budget_usd: Number(conv.amountUsd.toFixed(2)),
      budget_bs: Number(conv.amountBs.toFixed(2)),
      rate_used: conv.rateUsed,
      notes: campDraft.notes.trim()
    };
    const next = [row, ...campaigns];
    setCampaigns(next);
    setCampDraft(prev => ({ ...prev, name: '', budget: '', notes: '' }));
    await persistFinance(expenses, next, 'Campaña de publicidad registrada.');
  };

  const handleDeleteCampaign = async (id) => {
    const next = campaigns.filter(x => x.id !== id);
    setCampaigns(next);
    await persistFinance(expenses, next, 'Campaña eliminada.');
  };

  // Pedidos entregados del mes seleccionado
  const deliveredOrders = useMemo(
    () => orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered'),
    [orders]
  );

  // Gastos y campañas del mes seleccionado
  const monthExpenses = useMemo(
    () => expenses.filter(x => String(x.date || '').startsWith(selectedMonth)),
    [expenses, selectedMonth]
  );
  const filteredExpenses = useMemo(
    () => monthExpenses.filter(x => catFilter === 'all' || x.category === catFilter),
    [monthExpenses, catFilter]
  );
  const monthCampaigns = useMemo(
    () => campaigns.filter(c =>
      String(c.start_date || '').startsWith(selectedMonth) ||
      String(c.end_date || '').startsWith(selectedMonth)
    ),
    [campaigns, selectedMonth]
  );

  // Cálculos de la Fórmula de Negocio
  const financeTotals = useMemo(() => {
    const grossFreightUsd = deliveredOrders.reduce((acc, o) => acc + extractDeliveryFee(o.shipping_info, fallbackFee), 0);
    const agencyFreightIncomeUsd = grossFreightUsd * (agencyPct / 100);
    const fleetOpsExpensesUsd = monthExpenses
      .filter(x => ['uniformes', 'equipos', 'mantenimiento'].includes(x.category))
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const incidentExpensesUsd = monthExpenses
      .filter(x => ['salud', 'multas', 'otros'].includes(x.category))
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const adExpenseFromListUsd = monthExpenses
      .filter(x => x.category === 'publicidad')
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const campaignsBudgetUsd = monthCampaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
    const marketingTotalUsd = adExpenseFromListUsd + campaignsBudgetUsd;
    const totalExpensesUsd = fleetOpsExpensesUsd + incidentExpensesUsd + marketingTotalUsd;
    const netProfitUsd = agencyFreightIncomeUsd - totalExpensesUsd;

    const avgKeepPerTrip = Math.max(0.05, (Number(simAvgFee) || fallbackFee) * ((100 - simDriverPct) / 100));
    const breakEvenTrips = totalExpensesUsd > 0 ? Math.ceil(totalExpensesUsd / avgKeepPerTrip) : 0;

    return {
      grossFreightUsd,
      agencyFreightIncomeUsd,
      fleetOpsExpensesUsd,
      incidentExpensesUsd,
      marketingTotalUsd,
      totalExpensesUsd,
      netProfitUsd,
      avgKeepPerTrip,
      breakEvenTrips
    };
  }, [deliveredOrders, monthExpenses, monthCampaigns, fallbackFee, agencyPct, simAvgFee, simDriverPct]);

  // Promedio diario de pedidos del mes (línea base para medir efecto de la publicidad)
  const baselineOrdersPerDay = useMemo(() => {
    const daysWithData = new Set(deliveredOrders.map(o => getVzlaDateKey(o.date))).size;
    return daysWithData > 0 ? deliveredOrders.length / daysWithData : 0;
  }, [deliveredOrders]);

  // Cruce automático de cada campaña con los pedidos reales de sus fechas
  const campaignsWithRoi = useMemo(() => {
    return monthCampaigns.map(c => {
      const start = String(c.start_date || '');
      const end = String(c.end_date || start);
      const matched = deliveredOrders.filter(o => {
        const dk = getVzlaDateKey(o.date);
        return dk >= start && dk <= end;
      });
      const daySpan = Math.max(1, Math.round((new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86400000) + 1);
      const ordersCount = matched.length;
      const perDay = ordersCount / daySpan;
      const freightUsd = matched.reduce((a, o) => a + extractDeliveryFee(o.shipping_info, fallbackFee), 0);
      const agencyGainUsd = freightUsd * (agencyPct / 100);
      const budgetUsd = Number(c.budget_usd) || 0;
      const cacUsd = ordersCount > 0 ? budgetUsd / ordersCount : null;
      const roiPct = budgetUsd > 0 ? Math.round(((agencyGainUsd - budgetUsd) / budgetUsd) * 100) : null;
      const liftPct = baselineOrdersPerDay > 0 ? Math.round(((perDay - baselineOrdersPerDay) / baselineOrdersPerDay) * 100) : null;
      return { ...c, daySpan, ordersCount, perDay, freightUsd, agencyGainUsd, cacUsd, roiPct, liftPct };
    });
  }, [monthCampaigns, deliveredOrders, fallbackFee, agencyPct, baselineOrdersPerDay]);

  // Datos para gráficos
  const expensesByCatChart = useMemo(() => {
    const totals = {};
    monthExpenses.forEach(x => {
      totals[x.category] = (totals[x.category] || 0) + (Number(x.amount_usd) || 0);
    });
    const campSum = monthCampaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
    if (campSum > 0) totals.publicidad = (totals.publicidad || 0) + campSum;
    return EXPENSE_CATEGORIES
      .map(cat => ({ name: cat.label.split('/')[0].trim(), value: Number((totals[cat.id] || 0).toFixed(2)), color: cat.color }))
      .filter(i => i.value > 0);
  }, [monthExpenses, monthCampaigns]);

  const compareChart = [
    { name: 'Ingreso Agencia', monto: Number(financeTotals.agencyFreightIncomeUsd.toFixed(2)) },
    { name: 'Gastos Totales', monto: Number(financeTotals.totalExpensesUsd.toFixed(2)) },
    { name: 'Utilidad Neta', monto: Number(financeTotals.netProfitUsd.toFixed(2)) }
  ];

  const handleExportFinanceCsv = () => {
    const rows = [
      ...monthExpenses.map(x => ({
        Tipo: 'GASTO',
        Fecha: x.date,
        Categoria: EXPENSE_CATEGORIES.find(c => c.id === x.category)?.label || x.category,
        Detalle: x.description,
        Chofer_o_Canal: x.driver_name || '',
        Moneda_Orig: x.currency,
        Monto_Orig: x.amount_original,
        Monto_USD: x.amount_usd,
        Monto_Bs: x.amount_bs,
        Estado: x.status
      })),
      ...monthCampaigns.map(c => ({
        Tipo: 'PUBLICIDAD',
        Fecha: `${c.start_date} a ${c.end_date}`,
        Categoria: 'Campaña Marketing',
        Detalle: c.name,
        Chofer_o_Canal: c.channel,
        Moneda_Orig: c.currency,
        Monto_Orig: c.budget_original,
        Monto_USD: c.budget_usd,
        Monto_Bs: c.budget_bs,
        Estado: 'invertido'
      }))
    ];
    const ok = exportReportToCsv(rows, `finanzas_agencia_${selectedMonth}.csv`);
    if (ok) toast.success('Reporte financiero exportado para Excel.');
    else toast.error('No hay gastos ni campañas este mes para exportar.');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <Calculator size={24} className="text-blue-500" />
            <span>Fórmula de Negocio &amp; Gastos</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Controla publicidad, uniformes, bolsos térmicos, medicina, accidentes, multas y tu utilidad neta real.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}
          />
          <button
            type="button"
            onClick={handleExportFinanceCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} /> <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* Pestañas maestras */}
      <div className={`border rounded-2xl p-1.5 inline-flex flex-wrap gap-1 ${card}`}>
        {[
          { id: 'formula', label: 'Fórmula & Equilibrio', icon: Calculator },
          { id: 'marketing', label: 'Publicidad & ROI', icon: Megaphone },
          { id: 'expenses', label: 'Gastos e Imprevistos', icon: Receipt }
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === id ? 'bg-[#2F81F7] text-white' : `${muted}`
            }`}
          >
            <Icon size={14} /> <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Mini aviso de tasa activa */}
      <div className={`border rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
        <span className="flex items-center gap-1.5 font-semibold">
          <DollarSign size={14} className="text-emerald-500" />
          Tasas activas para conversión:
          <b className="font-mono">BCV {usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : 'Sin fijar'}</b>
          <span>·</span>
          <b className="font-mono">EUR {eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : 'Sin fijar'}</b>
        </span>
        {saving && <span className="text-blue-500 font-bold flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Guardando...</span>}
      </div>

      {/* TAB 1: FÓRMULA DE NEGOCIO & PUNTO DE EQUILIBRIO */}
      {tab === 'formula' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Ingreso Agencia ({agencyPct}%)</p>
              <p className="text-2xl font-black font-mono text-blue-500 mt-1">${financeTotals.agencyFreightIncomeUsd.toFixed(2)}</p>
              <p className={`text-[11px] font-mono ${muted}`}>
                {deliveredOrders.length} carreras · {usdRate > 0 ? fmtBs(financeTotals.agencyFreightIncomeUsd * usdRate) : 'USD'}
              </p>
            </div>
            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Gastos + Imprevistos</p>
              <p className="text-2xl font-black font-mono text-amber-500 mt-1">
                ${(financeTotals.fleetOpsExpensesUsd + financeTotals.incidentExpensesUsd).toFixed(2)}
              </p>
              <p className={`text-[11px] ${muted}`}>
                Equipos: ${financeTotals.fleetOpsExpensesUsd.toFixed(2)} · Salud/Multas: ${financeTotals.incidentExpensesUsd.toFixed(2)}
              </p>
            </div>
            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Inversión Publicidad</p>
              <p className="text-2xl font-black font-mono text-violet-500 mt-1">${financeTotals.marketingTotalUsd.toFixed(2)}</p>
              <p className={`text-[11px] ${muted}`}>{monthCampaigns.length} campaña(s) en {selectedMonth}</p>
            </div>
            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Utilidad Neta Real</p>
              <p className={`text-2xl font-black font-mono mt-1 ${financeTotals.netProfitUsd >= 0 ? 'text-emerald-500' : 'text-orange-500'}`}>
                ${financeTotals.netProfitUsd.toFixed(2)}
              </p>
              <p className={`text-[11px] font-mono ${muted}`}>
                {eurRate > 0 ? `€${toEur(financeTotals.netProfitUsd).toFixed(2)} · ` : ''}
                {usdRate > 0 ? fmtBs(financeTotals.netProfitUsd * usdRate) : ''}
              </p>
            </div>
          </div>

          {/* Punto de equilibrio + simulador */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <Sparkles size={16} className="text-blue-500" /> Punto de Equilibrio del Mes
              </h2>
              <p className={`text-xs ${muted}`}>
                Con tus gastos registrados (<b>${financeTotals.totalExpensesUsd.toFixed(2)}</b>) y ganando <b>${financeTotals.avgKeepPerTrip.toFixed(2)}</b> por carrera para la agencia:
              </p>
              <div className={`border rounded-xl p-4 flex items-center justify-between gap-3 ${sub}`}>
                <div>
                  <div className={`text-[10px] font-bold uppercase ${muted}`}>Carreras necesarias</div>
                  <div className="text-3xl font-black font-mono text-blue-500">{financeTotals.breakEvenTrips}</div>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold">Llevas: {deliveredOrders.length} carreras</div>
                  <div className={deliveredOrders.length >= financeTotals.breakEvenTrips ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                    {deliveredOrders.length >= financeTotals.breakEvenTrips
                      ? '✓ Ya cubriste tus gastos del mes'
                      : `Faltan ${financeTotals.breakEvenTrips - deliveredOrders.length} carreras para cubrir gastos`}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Tarifa promedio ($)</span>
                  <input type="number" step="0.1" min="0.5" value={simAvgFee} onChange={e => setSimAvgFee(e.target.value)} className={`w-full px-3 py-2 rounded-lg border font-mono ${input}`} />
                </label>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>% Pago chofer ({simDriverPct}%)</span>
                  <input type="range" min="30" max="90" value={simDriverPct} onChange={e => setSimDriverPct(Number(e.target.value))} className="w-full accent-blue-500 mt-2.5" />
                </label>
              </div>
            </div>

            <div className={`border rounded-2xl p-5 space-y-2 ${card}`}>
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <TrendingUp size={16} className="text-emerald-500" /> Balance Visual (USD)
              </h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGrid} />
                    <XAxis dataKey="name" tick={{ fill: chartText, fontSize: 11 }} />
                    <YAxis tick={{ fill: chartText, fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: isDark ? '#161B22' : '#FFFFFF', borderColor: isDark ? '#30363D' : '#D0D7DE', borderRadius: '10px', fontSize: '12px' }} />
                    <Bar dataKey="monto" name="USD" fill="#2F81F7" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {expensesByCatChart.length > 0 && (
            <div className={`border rounded-2xl p-5 ${card}`}>
              <h2 className="font-black text-sm uppercase tracking-wider mb-3">Distribución de Gastos por Categoría</h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={expensesByCatChart} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3}>
                      {expensesByCatChart.map((entry, idx) => <Cell key={idx} fill={entry.color} />)}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PUBLICIDAD & ROI */}
      {tab === 'marketing' && (
        <div className="space-y-4">
          <form onSubmit={handleAddCampaign} className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <Megaphone size={16} className="text-violet-500" /> Registrar Campaña / Publicidad
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <input type="text" placeholder="Ej. Reels Promo Cagua" value={campDraft.name} onChange={e => setCampDraft(p => ({ ...p, name: e.target.value }))} className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`} />
              <select value={campDraft.channel} onChange={e => setCampDraft(p => ({ ...p, channel: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`}>
                {AD_CHANNELS.map(ch => <option key={ch} value={ch}>{ch}</option>)}
              </select>
              <input type="date" value={campDraft.start_date} onChange={e => setCampDraft(p => ({ ...p, start_date: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`} />
              <input type="date" value={campDraft.end_date} onChange={e => setCampDraft(p => ({ ...p, end_date: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`} />
              <div className="flex gap-1.5">
                <input type="number" step="0.01" min="0" placeholder="Inversión" value={campDraft.budget} onChange={e => setCampDraft(p => ({ ...p, budget: e.target.value }))} className={`flex-1 min-w-0 px-2.5 py-2 rounded-xl border font-mono ${input}`} />
                <select value={campDraft.currency} onChange={e => setCampDraft(p => ({ ...p, currency: e.target.value }))} className={`px-2 py-2 rounded-xl border font-bold ${input}`}>
                  <option value="USD">$</option>
                  <option value="EUR">€</option>
                  <option value="BS">Bs</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input type="text" placeholder="Nota u objetivo opcional (ej. Enfoque restaurantes nocturnos)" value={campDraft.notes} onChange={e => setCampDraft(p => ({ ...p, notes: e.target.value }))} className={`flex-1 px-3 py-2 rounded-xl border text-xs ${input}`} />
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Plus size={14} /> Guardar Campaña
              </button>
            </div>
          </form>

          <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-black text-sm uppercase tracking-wider">Efecto Real de tu Publicidad ({campaignsWithRoi.length})</h2>
              <span className={`text-xs ${muted}`}>
                Promedio base del mes: <b>{baselineOrdersPerDay.toFixed(1)}</b> pedidos/día
              </span>
            </div>
            {loadingOrders ? (
              <div className="py-8 text-center"><Loader2 size={22} className="animate-spin mx-auto text-blue-500" /></div>
            ) : campaignsWithRoi.length === 0 ? (
              <p className={`text-xs py-6 text-center ${muted}`}>Registra una publicidad arriba para medir automáticamente cuántos pedidos entraron esos días.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {campaignsWithRoi.map(c => (
                  <div key={c.id} className={`border rounded-xl p-4 space-y-2 ${sub}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-black text-sm">{c.name}</p>
                        <p className={`text-[11px] ${muted}`}>{c.channel} · {c.start_date} al {c.end_date} ({c.daySpan} día/s)</p>
                      </div>
                      <button type="button" onClick={() => handleDeleteCampaign(c.id)} className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-500/15 cursor-pointer">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                      <div className={`border rounded-lg p-2 ${card}`}>
                        <span className={`block text-[9px] uppercase font-bold ${muted}`}>Inversión</span>
                        <span className="font-mono font-black">${Number(c.budget_usd).toFixed(2)}</span>
                      </div>
                      <div className={`border rounded-lg p-2 ${card}`}>
                        <span className={`block text-[9px] uppercase font-bold ${muted}`}>Pedidos</span>
                        <span className="font-mono font-black text-blue-500">{c.ordersCount}</span>
                      </div>
                      <div className={`border rounded-lg p-2 ${card}`}>
                        <span className={`block text-[9px] uppercase font-bold ${muted}`}>Costo/ped.</span>
                        <span className="font-mono font-black">{c.cacUsd !== null ? `$${c.cacUsd.toFixed(2)}` : '—'}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                      {c.liftPct !== null && (
                        <span className={`font-bold ${c.liftPct >= 0 ? 'text-emerald-500' : muted}`}>
                          {c.liftPct >= 0 ? `▲ +${c.liftPct}% vs. día normal` : `▼ ${c.liftPct}% vs. día normal`}
                        </span>
                      )}
                      {c.roiPct !== null && (
                        <span className={`font-mono font-bold ${c.roiPct >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                          ROI agencia: {c.roiPct >= 0 ? `+${c.roiPct}%` : `${c.roiPct}%`}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: GASTOS E IMPREVISTOS */}
      {tab === 'expenses' && (
        <div className="space-y-4">
          <form onSubmit={handleAddExpense} className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <Receipt size={16} className="text-amber-500" /> Registrar Gasto o Imprevisto
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <input type="date" value={expDraft.date} onChange={e => setExpDraft(p => ({ ...p, date: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`} />
              <select value={expDraft.category} onChange={e => setExpDraft(p => ({ ...p, category: e.target.value }))} className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`}>
                {EXPENSE_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <input type="text" placeholder="Detalle (ej. 3 bolsos térmicos)" value={expDraft.description} onChange={e => setExpDraft(p => ({ ...p, description: e.target.value }))} className={`lg:col-span-2 px-3 py-2 rounded-xl border ${input}`} />
              <div className="flex gap-1.5">
                <input type="number" step="0.01" min="0" placeholder="Monto" value={expDraft.amount} onChange={e => setExpDraft(p => ({ ...p, amount: e.target.value }))} className={`flex-1 min-w-0 px-2.5 py-2 rounded-xl border font-mono ${input}`} />
                <select value={expDraft.currency} onChange={e => setExpDraft(p => ({ ...p, currency: e.target.value }))} className={`px-2 py-2 rounded-xl border font-bold ${input}`}>
                  <option value="USD">$</option>
                  <option value="EUR">€</option>
                  <option value="BS">Bs</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select value={expDraft.driver_name} onChange={e => setExpDraft(p => ({ ...p, driver_name: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`}>
                <option value="">Motorizado (opcional)</option>
                {drivers.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
              <select value={expDraft.status} onChange={e => setExpDraft(p => ({ ...p, status: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`}>
                <option value="pagado">Pagado</option>
                <option value="pendiente">Pendiente</option>
                <option value="reembolsable">Reembolsable</option>
              </select>
              <input type="text" placeholder="Nota o referencia de comprobante" value={expDraft.notes} onChange={e => setExpDraft(p => ({ ...p, notes: e.target.value }))} className={`px-3 py-2 rounded-xl border ${input}`} />
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Save size={14} /> Guardar Gasto
              </button>
            </div>
          </form>

          <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-black text-sm uppercase tracking-wider">Historial de Gastos ({filteredExpenses.length})</h2>
              <div className="flex flex-wrap gap-1 text-[11px]">
                <button type="button" onClick={() => setCatFilter('all')} className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${catFilter === 'all' ? 'bg-slate-800 text-white border-slate-700' : `${sub} ${muted}`}`}>
                  Todos
                </button>
                {EXPENSE_CATEGORIES.map(c => (
                  <button key={c.id} type="button" onClick={() => setCatFilter(c.id)} className={`px-2 py-1 rounded-lg border font-bold cursor-pointer ${catFilter === c.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : `${sub} ${muted}`}`}>
                    {c.label.split('/')[0].trim()}
                  </button>
                ))}
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <p className={`text-xs py-6 text-center ${muted}`}>No hay gastos registrados en este mes/categoría.</p>
            ) : (
              <div className="space-y-2">
                {filteredExpenses.map(x => {
                  const meta = EXPENSE_CATEGORIES.find(c => c.id === x.category) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
                  const Icon = meta.icon;
                  return (
                    <div key={x.id} className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${sub}`}>
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white" style={{ backgroundColor: meta.color }}>
                          <Icon size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-xs">{x.description}</span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase ${x.status === 'pagado' ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' : 'bg-amber-500/15 text-amber-500 border-amber-500/30'}`}>
                              {x.status}
                            </span>
                          </div>
                          <p className={`text-[11px] ${muted}`}>
                            {x.date} · {meta.label}{x.driver_name ? ` · ${x.driver_name}` : ''}{x.notes ? ` · ${x.notes}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono">
                          <div className="text-xs font-black">${Number(x.amount_usd).toFixed(2)}</div>
                          {x.amount_bs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(x.amount_bs)}</div>}
                        </div>
                        <button type="button" onClick={() => handleDeleteExpense(x.id)} className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-500/15 cursor-pointer">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

