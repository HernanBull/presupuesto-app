import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Calculator, Megaphone, Receipt, Plus, Trash2, Download,
  Loader2, TrendingUp, AlertTriangle, Shirt, Briefcase, HeartPulse,
  Wrench, FileWarning, Sparkles, DollarSign, Save, Search, Fuel, ShieldAlert, Building2, Gift,
  Send, Copy, Check, Bot, Users, MessageSquare, Clock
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
  exportReportToCsv,
  sendAgencyTelegramMessage,
  triggerAutoFinanceReport
} from '../services/agencyService';

const EXPENSE_GROUPS = [
  { id: 'flota', label: 'Flota y Dotación' },
  { id: 'mantenimiento', label: 'Combustible y Taller' },
  { id: 'salud_legal', label: 'Salud, Accidentes y Legal' },
  { id: 'marketing', label: 'Publicidad y Mercadeo' },
  { id: 'admin', label: 'Administración e Imprevistos' }
];

const EXPENSE_CATEGORIES = [
  // Flota y Dotación
  { id: 'uniformes', group: 'flota', label: 'Uniformes (franelas / camisas / pantalones)', color: '#2563EB', icon: Shirt },
  { id: 'gorras_impermeables', group: 'flota', label: 'Gorras, impermeables y botas', color: '#3B82F6', icon: Shirt },
  { id: 'bolsos_termicos', group: 'flota', label: 'Bolsos térmicos / mochilas', color: '#0EA5E9', icon: Briefcase },
  { id: 'cajas_canastas', group: 'flota', label: 'Cajas, parrillas y sujetadores', color: '#0284C7', icon: Briefcase },
  { id: 'cascos_seguridad', group: 'flota', label: 'Cascos, chalecos y guantes', color: '#1D4ED8', icon: ShieldAlert },
  // Combustible y Taller
  { id: 'gasolina', group: 'mantenimiento', label: 'Gasolina / combustible', color: '#10B981', icon: Fuel },
  { id: 'aceite_lubricantes', group: 'mantenimiento', label: 'Aceite, filtros y lubricantes', color: '#059669', icon: Wrench },
  { id: 'cauchos_frenos', group: 'mantenimiento', label: 'Cauchos, tripas y frenos', color: '#047857', icon: Wrench },
  { id: 'taller_repuestos', group: 'mantenimiento', label: 'Taller mecánico y repuestos', color: '#0D9488', icon: Wrench },
  { id: 'auxilio_grua', group: 'mantenimiento', label: 'Auxilio vial / remolque / grúa', color: '#0F766E', icon: AlertTriangle },
  // Salud, Accidentes y Legal
  { id: 'medicina', group: 'salud_legal', label: 'Medicina y farmacia', color: '#EA580C', icon: HeartPulse },
  { id: 'accidentes', group: 'salud_legal', label: 'Accidentes / clínicas / emergencias', color: '#C2410C', icon: HeartPulse },
  { id: 'multas', group: 'salud_legal', label: 'Multas de tránsito / sanciones', color: '#D97706', icon: FileWarning },
  { id: 'rcv_permisos', group: 'salud_legal', label: 'RCV, seguros y permisos legales', color: '#B45309', icon: FileWarning },
  { id: 'robos_perdidas', group: 'salud_legal', label: 'Robos, pérdidas o daños de paquete', color: '#9A3412', icon: ShieldAlert },
  // Publicidad y Mercadeo
  { id: 'publicidad_digital', group: 'marketing', label: 'Publicidad digital (IG / TikTok / Ads)', color: '#8B5CF6', icon: Megaphone },
  { id: 'imprenta_volantes', group: 'marketing', label: 'Volantes, flyers y pendones', color: '#7C3AED', icon: Megaphone },
  { id: 'diseno_contenido', group: 'marketing', label: 'Diseño gráfico, fotos y videos', color: '#6D28D9', icon: Sparkles },
  { id: 'promos_alianzas', group: 'marketing', label: 'Promociones, influencers y envíos gratis', color: '#9333EA', icon: Gift },
  // Administración e Imprevistos
  { id: 'sueldos_bonos', group: 'admin', label: 'Bonos, incentivos y adelantos', color: '#475569', icon: DollarSign },
  { id: 'sede_servicios', group: 'admin', label: 'Alquiler, internet, teléfono y servicios', color: '#334155', icon: Building2 },
  { id: 'comisiones_banco', group: 'admin', label: 'Comisiones bancarias / Pago Móvil', color: '#64748B', icon: Receipt },
  { id: 'otros', group: 'admin', label: 'Otros gastos imprevistos', color: '#64748B', icon: Receipt }
];

// Compatibilidad con registros anteriores
const LEGACY_CATEGORY_MAP = {
  equipos: EXPENSE_CATEGORIES.find(c => c.id === 'bolsos_termicos'),
  salud: EXPENSE_CATEGORIES.find(c => c.id === 'medicina'),
  mantenimiento: EXPENSE_CATEGORIES.find(c => c.id === 'taller_repuestos'),
  publicidad: EXPENSE_CATEGORIES.find(c => c.id === 'publicidad_digital')
};

const getCategoryMeta = (catId) =>
  EXPENSE_CATEGORIES.find(c => c.id === catId) ||
  LEGACY_CATEGORY_MAP[catId] ||
  EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];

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

  // Filtros avanzados del historial de gastos
  const [groupFilter, setGroupFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expSearch, setExpSearch] = useState('');

  // Estado del Canal de Comunicación (mensajes + reporte financiero automático)
  const [tgTarget, setTgTarget] = useState('group'); // 'group' | 'directors' | 'driver' | 'all_drivers'
  const [tgDriverId, setTgDriverId] = useState('');
  const [tgMessage, setTgMessage] = useState('');
  const [tgSending, setTgSending] = useState(false);
  const [tgCopied, setTgCopied] = useState(false);

  const [autoReport, setAutoReport] = useState(() => {
    const saved = agency?.working_hours?.auto_finance_report || {};
    return {
      enabled: Boolean(saved.enabled),
      frequency: saved.frequency || 'daily',
      time: saved.time || '21:00',
      target: saved.target || 'directors',
      include_expenses: saved.include_expenses !== false,
      include_marketing: saved.include_marketing !== false,
      include_breakeven: saved.include_breakeven !== false,
      include_rates: saved.include_rates !== false,
      last_sent_at: saved.last_sent_at || null
    };
  });
  const [savingAutoReport, setSavingAutoReport] = useState(false);
  const [sendingTestReport, setSendingTestReport] = useState(false);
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
  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return monthExpenses.filter(x => {
      const meta = getCategoryMeta(x.category);
      if (groupFilter !== 'all' && meta.group !== groupFilter) return false;
      if (catFilter !== 'all' && x.category !== catFilter && meta.id !== catFilter) return false;
      if (driverFilter !== 'all' && (x.driver_name || '') !== driverFilter) return false;
      if (statusFilter !== 'all' && x.status !== statusFilter) return false;
      if (q) {
        const hay = `${x.description || ''} ${meta.label} ${x.driver_name || ''} ${x.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthExpenses, groupFilter, catFilter, driverFilter, statusFilter, expSearch]);

  const filteredExpensesTotals = useMemo(() => ({
    usd: filteredExpenses.reduce((a, x) => a + (Number(x.amount_usd) || 0), 0),
    bs: filteredExpenses.reduce((a, x) => a + (Number(x.amount_bs) || 0), 0)
  }), [filteredExpenses]);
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
      .filter(x => ['flota', 'mantenimiento'].includes(getCategoryMeta(x.category).group))
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const incidentExpensesUsd = monthExpenses
      .filter(x => ['salud_legal', 'admin'].includes(getCategoryMeta(x.category).group))
      .reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const adExpenseFromListUsd = monthExpenses
      .filter(x => getCategoryMeta(x.category).group === 'marketing')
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

  // Datos para gráficos (agrupados por las 5 áreas para que el pastel siempre sea legible)
  const expensesByCatChart = useMemo(() => {
    const groupColors = {
      flota: '#2563EB',
      mantenimiento: '#10B981',
      salud_legal: '#EA580C',
      marketing: '#8B5CF6',
      admin: '#64748B'
    };
    const totals = {};
    monthExpenses.forEach(x => {
      const g = getCategoryMeta(x.category).group;
      totals[g] = (totals[g] || 0) + (Number(x.amount_usd) || 0);
    });
    const campSum = monthCampaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
    if (campSum > 0) totals.marketing = (totals.marketing || 0) + campSum;
    return EXPENSE_GROUPS
      .map(g => ({ name: g.label, value: Number((totals[g.id] || 0).toFixed(2)), color: groupColors[g.id] }))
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
        Categoria: getCategoryMeta(x.category).label,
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

  const applyTelegramTemplate = (tplId) => {
    const agencyName = agency?.name || 'Agencia Delivery';
    const rateLine = usdRate > 0 || eurRate > 0
      ? `💱 BCV: ${usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : '—'} · EUR: ${eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : '—'}`
      : '';
    if (tplId === 'closure') {
      setTgMessage(
        `📊 <b>CIERRE FINANCIERO — ${agencyName}</b>\n` +
        `📅 Período: <code>${selectedMonth}</code>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `✅ Carreras entregadas: <b>${deliveredOrders.length}</b>\n` +
        `💰 Ingreso agencia (${agencyPct}%): <b>$${financeTotals.agencyFreightIncomeUsd.toFixed(2)}</b>\n` +
        `🧾 Gastos + Imprevistos: <b>$${(financeTotals.fleetOpsExpensesUsd + financeTotals.incidentExpensesUsd).toFixed(2)}</b>\n` +
        `📣 Publicidad: <b>$${financeTotals.marketingTotalUsd.toFixed(2)}</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📈 <b>Utilidad Neta Real: $${financeTotals.netProfitUsd.toFixed(2)} USD</b>${usdRate > 0 ? ` (${fmtBs(financeTotals.netProfitUsd * usdRate)})` : ''}\n` +
        `🎯 Punto de equilibrio: <b>${financeTotals.breakEvenTrips}</b> carreras\n` +
        (rateLine ? `${rateLine}\n` : '')
      );
    } else if (tplId === 'goal') {
      const missing = Math.max(0, financeTotals.breakEvenTrips - deliveredOrders.length);
      setTgMessage(
        `🎯 <b>META DE LA AGENCIA — ${agencyName}</b>\n\n` +
        `Llevamos <b>${deliveredOrders.length}</b> de <b>${financeTotals.breakEvenTrips}</b> carreras para cubrir los gastos de <code>${selectedMonth}</code>.\n` +
        (missing > 0
          ? `💪 ¡Nos faltan solo <b>${missing} carreras</b> para alcanzar el punto de equilibrio! Todo el equipo atento en las horas pico.`
          : `🏆 ¡Meta alcanzada! Ya cubrimos todos los gastos del mes. ¡A seguir sumando ganancias!`)
      );
    } else if (tplId === 'rates') {
      setTgMessage(
        `💵 <b>TASAS OFICIALES DEL DÍA — ${agencyName}</b>\n` +
        `📅 Fecha: <code>${todayKey}</code>\n\n` +
        `• Dólar BCV: <b>${usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : 'Sin fijar'}</b>\n` +
        `• Euro BCV: <b>${eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : 'Sin fijar'}</b>\n\n` +
        `Por favor cobrar exactamente a esta tasa de referencia.`
      );
    } else if (tplId === 'promo') {
      const latest = monthCampaigns[0];
      setTgMessage(
        `📣 <b>¡CAMPAÑA ACTIVA EN ${agencyName}!</b>\n\n` +
        (latest
          ? `Hoy tenemos activa la promoción <b>"${latest.name}"</b> (${latest.channel}, del ${latest.start_date} al ${latest.end_date}).\n`
          : `Hoy estamos impulsando publicidad para generar más carreras.\n`) +
        `🛵 Mantengan disponibilidad y respuesta rápida en el grupo.`
      );
    } else {
      setTgMessage('');
    }
  };

  const handleSendTelegram = async () => {
    if (!tgMessage.trim()) return toast.error('Escribe o elige un mensaje antes de enviar.');
    if (tgTarget === 'driver' && !tgDriverId) return toast.error('Selecciona un motorizado.');
    setTgSending(true);
    try {
      const res = await sendAgencyTelegramMessage({
        agencyId: agency.id,
        target: tgTarget,
        driverId: tgTarget === 'driver' ? tgDriverId : null,
        message: tgMessage
      });
      if (res?.success) {
        toast.success(`Mensaje enviado por Telegram (${res.sent}/${res.total || res.sent}).`);
      } else {
        toast.error(res?.error || 'No se pudo enviar. Verifica que desplegaste telegram-bot.');
      }
    } catch (e) {
      toast.error('Error conectando con telegram-bot. ¿Ya ejecutaste el deploy de la función?');
    } finally {
      setTgSending(false);
    }
  };

  const handleCopyTgMsg = () => {
    if (!tgMessage.trim()) return;
    const plain = tgMessage.replace(/<[^>]+>/g, '');
    navigator.clipboard.writeText(plain);
    setTgCopied(true);
    toast.success('Mensaje copiado sin etiquetas HTML.');
    setTimeout(() => setTgCopied(false), 2000);
  };

  const handleSaveAutoReport = async () => {
    if (!agency?.id) return;
    setSavingAutoReport(true);
    try {
      const prevCfg = agency?.working_hours?.auto_finance_report || {};
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        auto_finance_report: {
          ...prevCfg,
          ...autoReport,
          driver_pct: defaultDriverPct
        }
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      toast.success(
        autoReport.enabled
          ? `Reporte automático programado (${autoReport.frequency === 'daily' ? 'diario' : autoReport.frequency === 'weekly' ? 'semanal' : 'mensual'} · ${autoReport.time}).`
          : 'Reporte automático desactivado.'
      );
    } catch {
      toast.error('No se pudo guardar la programación.');
    } finally {
      setSavingAutoReport(false);
    }
  };

  const handleSendTestAutoReport = async () => {
    if (!agency?.id) return;
    setSendingTestReport(true);
    try {
      // Asegurar que la última configuración quede guardada antes de disparar
      const prevCfg = agency?.working_hours?.auto_finance_report || {};
      await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        auto_finance_report: { ...prevCfg, ...autoReport, driver_pct: defaultDriverPct }
      });
      const res = await triggerAutoFinanceReport({ agencyId: agency.id, force: true });
      const info = res?.results?.[0];
      if (res?.success && info?.sent > 0) {
        setAutoReport(p => ({ ...p, last_sent_at: new Date().toISOString() }));
        toast.success(`Reporte financiero enviado (${info.sent}/${info.total}).`);
      } else {
        toast.error('Sin destinatarios configurados (verifica directores o grupo de la agencia).');
      }
    } catch {
      toast.error('No se pudo enviar el reporte. Asegúrate de desplegar telegram-bot.');
    } finally {
      setSendingTestReport(false);
    }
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
          { id: 'expenses', label: 'Gastos e Imprevistos', icon: Receipt },
          { id: 'telegram', label: 'Canal de Comunicación', icon: MessageSquare }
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
                {EXPENSE_GROUPS.map(g => (
                  <optgroup key={g.id} label={`— ${g.label} —`}>
                    {EXPENSE_CATEGORIES.filter(c => c.group === g.id).map(c => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </optgroup>
                ))}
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
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-black text-sm uppercase tracking-wider">Historial de Gastos ({filteredExpenses.length})</h2>
                {filteredExpenses.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-500/15 text-blue-500 border border-blue-500/30">
                    Total filtrado: ${filteredExpensesTotals.usd.toFixed(2)}{filteredExpensesTotals.bs > 0 ? ` · ${fmtBs(filteredExpensesTotals.bs)}` : ''}
                  </span>
                )}
              </div>
              {(groupFilter !== 'all' || catFilter !== 'all' || driverFilter !== 'all' || statusFilter !== 'all' || expSearch) && (
                <button
                  type="button"
                  onClick={() => { setGroupFilter('all'); setCatFilter('all'); setDriverFilter('all'); setStatusFilter('all'); setExpSearch(''); }}
                  className="text-[11px] font-bold text-blue-500 hover:underline cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>

            {/* Filtros por grupo (pills limpios) */}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => { setGroupFilter('all'); setCatFilter('all'); }}
                className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${groupFilter === 'all' ? 'bg-slate-800 text-white border-slate-700' : `${sub} ${muted}`}`}
              >
                Todos los grupos
              </button>
              {EXPENSE_GROUPS.map(g => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => { setGroupFilter(g.id); setCatFilter('all'); }}
                  className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${groupFilter === g.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : `${sub} ${muted}`}`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Filtros específicos: Categoría + Motorizado + Estado + Buscador */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <select
                value={catFilter}
                onChange={e => setCatFilter(e.target.value)}
                className={`px-3 py-2 rounded-xl border ${input}`}
              >
                <option value="all">Todas las categorías ({EXPENSE_CATEGORIES.filter(c => groupFilter === 'all' || c.group === groupFilter).length})</option>
                {EXPENSE_GROUPS
                  .filter(g => groupFilter === 'all' || g.id === groupFilter)
                  .map(g => (
                    <optgroup key={g.id} label={`— ${g.label} —`}>
                      {EXPENSE_CATEGORIES.filter(c => c.group === g.id).map(c => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </optgroup>
                  ))}
              </select>
              <select
                value={driverFilter}
                onChange={e => setDriverFilter(e.target.value)}
                className={`px-3 py-2 rounded-xl border ${input}`}
              >
                <option value="all">Todos los motorizados</option>
                {drivers.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className={`px-3 py-2 rounded-xl border ${input}`}
              >
                <option value="all">Todos los estados</option>
                <option value="pagado">Pagado</option>
                <option value="pendiente">Pendiente</option>
                <option value="reembolsable">Reembolsable</option>
              </select>
              <div className="relative">
                <Search size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  placeholder="Buscar detalle o nota..."
                  value={expSearch}
                  onChange={e => setExpSearch(e.target.value)}
                  className={`w-full pl-8 pr-3 py-2 rounded-xl border ${input}`}
                />
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <p className={`text-xs py-6 text-center ${muted}`}>No hay gastos registrados con estos filtros.</p>
            ) : (
              <div className="space-y-2">
                {filteredExpenses.map(x => {
                  const meta = getCategoryMeta(x.category);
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
                            {x.source === 'telegram' && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-blue-500/15 text-blue-500 border-blue-500/30 inline-flex items-center gap-1">
                                <Bot size={10} /> Telegram
                              </span>
                            )}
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

      {/* TAB 4: CANAL DE COMUNICACIÓN Y REPORTE FINANCIERO AUTOMÁTICO */}
      {tab === 'telegram' && (
        <div className="space-y-4">
          {/* Tarjeta: Reporte Financiero Automático */}
          <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                  <Clock size={16} className="text-emerald-500" /> Reporte Financiero Automático
                </h2>
                <p className={`text-xs mt-0.5 ${muted}`}>
                  Recibe automáticamente el cierre financiero (carreras, gastos, publicidad, utilidad neta y tasas BCV/EUR) en Telegram.
                </p>
              </div>
              <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer self-start sm:self-auto ${autoReport.enabled ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400' : sub}`}>
                <input
                  type="checkbox"
                  checked={autoReport.enabled}
                  onChange={e => setAutoReport(p => ({ ...p, enabled: e.target.checked }))}
                  className="accent-emerald-600 w-4 h-4"
                />
                <span>{autoReport.enabled ? 'Automático Activo' : 'Activación apagada'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Frecuencia</span>
                <select
                  value={autoReport.frequency}
                  onChange={e => setAutoReport(p => ({ ...p, frequency: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border ${input}`}
                >
                  <option value="daily">Diario (cada noche)</option>
                  <option value="weekly">Semanal (cada lunes)</option>
                  <option value="monthly">Mensual (día 1)</option>
                </select>
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Hora Venezuela (UTC-4)</span>
                <input
                  type="time"
                  value={autoReport.time}
                  onChange={e => setAutoReport(p => ({ ...p, time: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
                />
              </label>
              <label>
                <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Enviar a</span>
                <select
                  value={autoReport.target}
                  onChange={e => setAutoReport(p => ({ ...p, target: e.target.value }))}
                  className={`w-full px-3 py-2 rounded-xl border ${input}`}
                >
                  <option value="directors">Solo Directores (privado)</option>
                  <option value="group">Grupo de la Agencia</option>
                  <option value="both">Directores y Grupo</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              {[
                { key: 'include_expenses', label: 'Gastos e imprevistos' },
                { key: 'include_marketing', label: 'Publicidad' },
                { key: 'include_breakeven', label: 'Punto de equilibrio' },
                { key: 'include_rates', label: 'Tasas BCV / Euro' }
              ].map(opt => (
                <label key={opt.key} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer ${sub}`}>
                  <input
                    type="checkbox"
                    checked={autoReport[opt.key]}
                    onChange={e => setAutoReport(p => ({ ...p, [opt.key]: e.target.checked }))}
                    className="accent-blue-500 w-3.5 h-3.5"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className={`text-[11px] ${muted}`}>
                {autoReport.last_sent_at
                  ? `Último envío: ${new Date(autoReport.last_sent_at).toLocaleString('es-VE', { timeZone: 'America/Caracas' })}`
                  : 'Aún no se ha enviado ningún reporte automático.'}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendTestAutoReport}
                  disabled={sendingTestReport}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${sub}`}
                >
                  {sendingTestReport ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  <span>Enviar reporte ahora</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAutoReport}
                  disabled={savingAutoReport}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingAutoReport ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>Guardar programación</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Redactor y envío */}
          <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 lg:col-span-2 ${card}`}>
            <div>
              <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                <MessageSquare size={17} className="text-blue-500" /> Canal de Comunicación (Grupo / Empleados)
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Envía comunicados, metas o cierres puntuales al grupo, directores o motorizados en segundos.
              </p>
            </div>

            {/* Selector de destino */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                { id: 'group', label: 'Grupo Agencia' },
                { id: 'directors', label: 'Directores' },
                { id: 'driver', label: 'Un Motorizado' },
                { id: 'all_drivers', label: 'Toda la Flota' }
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTgTarget(t.id)}
                  className={`px-3 py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
                    tgTarget === t.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tgTarget === 'driver' && (
              <select
                value={tgDriverId}
                onChange={e => setTgDriverId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs ${input}`}
              >
                <option value="">Selecciona el empleado / motorizado...</option>
                {drivers.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.driver_code || d.id})
                  </option>
                ))}
              </select>
            )}

            {/* Plantillas inteligentes de 1 clic */}
            <div className="space-y-1.5">
              <span className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Plantillas rápidas con datos reales</span>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: 'closure', label: '📊 Cierre Financiero' },
                  { id: 'goal', label: '🎯 Meta Equilibrio' },
                  { id: 'rates', label: '💵 Tasa BCV / Euro' },
                  { id: 'promo', label: '📣 Campaña Activa' },
                  { id: 'blank', label: '✉️ Limpiar / Libre' }
                ].map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTelegramTemplate(tpl.id)}
                    className={`px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer ${sub}`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={7}
              placeholder="Escribe tu mensaje aquí o pulsa una plantilla rápida arriba... (admite <b>negritas</b> y <code>código</code>)"
              value={tgMessage}
              onChange={e => setTgMessage(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl border text-xs font-mono leading-relaxed ${input}`}
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyTgMsg}
                disabled={!tgMessage.trim()}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${sub}`}
              >
                {tgCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{tgCopied ? 'Copiado' : 'Copiar texto'}</span>
              </button>
              <button
                type="button"
                onClick={handleSendTelegram}
                disabled={tgSending || !tgMessage.trim()}
                className="px-5 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {tgSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>Enviar por Telegram</span>
              </button>
            </div>
          </div>

          {/* Guía de comandos bidireccionales */}
          <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-2">
              <Users size={15} className="text-emerald-500" /> Comandos para Directores
            </h3>
            <p className={`text-xs ${muted}`}>
              Los superusuarios vinculados pueden escribirle directo al bot y se sincroniza con este panel:
            </p>
            <div className="space-y-2 text-[11px]">
              <div className={`border rounded-xl p-2.5 space-y-1 ${sub}`}>
                <code className="font-bold text-blue-500">/gasto 15 usd gasolina moto 2</code>
                <p className={muted}>Detecta automáticamente la categoría (23 tipos), convierte a Bs. y lo guarda aquí.</p>
              </div>
              <div className={`border rounded-xl p-2.5 space-y-1 ${sub}`}>
                <code className="font-bold text-blue-500">/gasto 8500 bs multa transito</code>
                <p className={muted}>Soporta <b>usd</b>, <b>eur</b> o <b>bs</b> con la tasa BCV/EUR fijada.</p>
              </div>
              <div className={`border rounded-xl p-2.5 space-y-1 ${sub}`}>
                <code className="font-bold text-emerald-500">/formula</code>
                <p className={muted}>Devuelve ingreso agencia, gastos, publicidad, utilidad neta y punto de equilibrio.</p>
              </div>
              <div className={`border rounded-xl p-2.5 space-y-1 ${sub}`}>
                <code className="font-bold text-amber-500">/cierre</code>
                <p className={muted}>Ahora incluye los gastos registrados hoy y las tasas BCV/EUR en el cierre nocturno.</p>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}

