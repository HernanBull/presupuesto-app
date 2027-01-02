import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Calculator, Megaphone, Receipt, Plus, Trash2, Download,
  Loader2, Sparkles, DollarSign, Save, Search, Bot, Landmark,
  ChevronDown, FileSpreadsheet, RotateCcw, CheckCircle2, Clock, AlertTriangle, BookOpen
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchAgencyReportOrders,
  fetchAgencyDrivers,
  fetchLiveExchangeRates,
  getAgencyRatesConfig,
  getVzlaDateKey,
  saveAgencyWorkingHoursPatch,
  exportReportToCsv
} from '../services/agencyService';
import {
  EXPENSE_GROUPS,
  EXPENSE_CATEGORIES,
  AD_CHANNELS,
  getCategoryMeta,
  normalizeTaxConfig,
  computeFiscalBreakdown,
  computeMonthlyFinanceMetrics,
  computeCampaignsWithRoi,
  buildBreakEvenCurve,
  buildDailyTrendSeries,
  buildExpensesByGroupSeries,
  buildTripLedgerEntries,
  buildMerchantBillingSummary,
  buildDoubleEntrySummary,
  fmtUsd,
  fmtBs,
  fmtEur
} from '../services/agencyFinanceMath';
import {
  ProfitLossBalanceChart,
  BreakEvenCurveChart,
  DailyTrendChart,
  ExpensesDonutPanel,
  MarketingRoiCharts
} from '../components/AgencyFinanceCharts';
import AgencyFiscalSeniatTab from '../components/AgencyFiscalSeniatTab';
import AgencyAccountingFolioTab from '../components/AgencyAccountingFolioTab';
import {
  normalizeBusinessModelConfig,
  computeCutoffWindow
} from '../services/agencyBusinessModels';

export default function AgencyFinancePage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [tab, setTab] = useState('formula'); // 'formula' | 'marketing' | 'expenses' | 'fiscal'
  const [saving, setSaving] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [wsMap, setWsMap] = useState({});
  const [wsRifMap, setWsRifMap] = useState({});
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef(null);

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
  const [taxConfig, setTaxConfig] = useState(() =>
    normalizeTaxConfig(agency?.working_hours?.finance?.tax_config)
  );
  const businessModelConfig = useMemo(
    () => normalizeBusinessModelConfig(agency?.working_hours?.business_model),
    [agency?.working_hours?.business_model]
  );
  const effectiveTaxConfig = useMemo(() => {
    const bmRaw = agency?.working_hours?.business_model;
    if (bmRaw?.fiscal_model) {
      return { ...taxConfig, billing_model: bmRaw.fiscal_model };
    }
    return taxConfig;
  }, [taxConfig, agency?.working_hours?.business_model]);
  const [periodMode, setPeriodMode] = useState('month'); // 'month' | 'cutoff' | 'custom'
  const [cutoffOffset, setCutoffOffset] = useState(0); // 0 = actual, -1 = anterior, +1 = siguiente
  const cutoffWindow = useMemo(
    () => computeCutoffWindow(businessModelConfig, todayKey, cutoffOffset),
    [businessModelConfig, todayKey, cutoffOffset]
  );
  const [customRange, setCustomRange] = useState(() => ({
    startDate: cutoffWindow.startDate,
    endDate: cutoffWindow.endDate
  }));
  const activePeriodWindow = useMemo(() => {
    if (periodMode === 'cutoff') {
      return { startDate: cutoffWindow.startDate, endDate: cutoffWindow.endDate, label: cutoffWindow.label, shortLabel: cutoffWindow.shortLabel };
    }
    if (periodMode === 'custom') {
      const s = customRange.startDate <= customRange.endDate ? customRange.startDate : customRange.endDate;
      const e = customRange.startDate <= customRange.endDate ? customRange.endDate : customRange.startDate;
      return { startDate: s, endDate: e, label: `Rango libre (${s} → ${e})`, shortLabel: `${s.slice(5)} → ${e.slice(5)}` };
    }
    return { startDate: `${selectedMonth}-01`, endDate: null, label: `Mes ${selectedMonth}`, shortLabel: selectedMonth };
  }, [periodMode, cutoffWindow, customRange, selectedMonth]);

  // Filtros avanzados del historial de gastos
  const [groupFilter, setGroupFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expSearch, setExpSearch] = useState('');

  const [expDraft, setExpDraft] = useState({
    date: todayKey,
    category: 'uniformes',
    description: '',
    driver_name: '',
    amount: '',
    currency: 'USD',
    status: 'pagado',
    notes: '',
    has_fiscal_invoice: false,
    rif: '',
    invoice_number: '',
    control_number: '',
    iva_rate: 16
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

  // Simulador de punto de equilibrio y vista previa de margen agencia
  const splitStorageKey = `agency_driver_pct_${agency?.id || 'default'}`;
  const defaultDriverPct = useMemo(() => {
    const bmRaw = agency?.working_hours?.business_model;
    if (bmRaw && Number.isFinite(Number(bmRaw.driver_pct))) {
      return Math.min(95, Math.max(10, Math.round(Number(bmRaw.driver_pct))));
    }
    try {
      const raw = localStorage.getItem(splitStorageKey);
      if (raw !== null && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
      }
    } catch {}
    return 75;
  }, [splitStorageKey, agency?.working_hours?.business_model]);

  const [simAvgFee, setSimAvgFee] = useState(String(agency?.moto_base_fee || 2.5));
  const [simDriverPct, setSimDriverPct] = useState(defaultDriverPct);
  const isSimulatingSplit = simDriverPct !== defaultDriverPct;
  const activeAgencyPct = 100 - simDriverPct;

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);

  // Cerrar menú de exportación al hacer clic fuera
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [exportMenuOpen]);

  const refreshOrdersMonth = useCallback(async (silent = false) => {
    if (!agency?.id) return;
    if (!silent) setLoadingOrders(true);
    try {
      let startIso;
      let endIso;
      if (periodMode === 'cutoff' || periodMode === 'custom') {
        startIso = new Date(`${activePeriodWindow.startDate}T00:00:00-04:00`).toISOString();
        endIso = new Date(`${activePeriodWindow.endDate}T23:59:59.999-04:00`).toISOString();
      } else {
        startIso = new Date(`${selectedMonth}-01T00:00:00-04:00`).toISOString();
        const [y, m] = selectedMonth.split('-').map(Number);
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        endIso = new Date(`${selectedMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();
      }
      const [rep, drvs, live] = await Promise.all([
        fetchAgencyReportOrders(agency.id, startIso, endIso),
        fetchAgencyDrivers(agency.id),
        (!usdRate || !eurRate) ? fetchLiveExchangeRates() : Promise.resolve({ usd: null, eur: null })
      ]);
      setOrders(rep.orders || []);
      setDrivers(drvs || []);
      setWsMap(rep.wsMap || {});
      setWsRifMap(rep.wsRifMap || {});
      if (!usdRate && live?.usd) setUsdRate(Number(live.usd.toFixed(2)));
      if (!eurRate && live?.eur) setEurRate(Number(live.eur.toFixed(2)));
    } catch (e) {
      console.error(e);
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  }, [agency?.id, selectedMonth, periodMode, activePeriodWindow.startDate, activePeriodWindow.endDate, usdRate, eurRate]);

  useEffect(() => {
    refreshOrdersMonth(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agency?.id, selectedMonth, periodMode, activePeriodWindow.startDate, activePeriodWindow.endDate]);

  // Suscripción en vivo: cada pedido entregado en comercios aliados actualiza el Folio automáticamente
  useEffect(() => {
    if (!agency?.id) return;
    let debounceTimer = null;
    const channel = supabase
      .channel(`agency-finance-orders-${agency.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ecommerce_orders_v2', filter: `agency_id=eq.${agency.id}` },
        () => {
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            refreshOrdersMonth(true);
          }, 900);
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });

    return () => {
      clearTimeout(debounceTimer);
      setRealtimeLive(false);
      supabase.removeChannel(channel);
    };
  }, [agency?.id, refreshOrdersMonth]);

  const toUsdAndBs = useCallback((amount, currency) => {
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
  }, [usdRate, eurRate]);

  const toEur = (usd) => (usdRate > 0 && eurRate > 0 ? ((Number(usd) || 0) * usdRate) / eurRate : 0);

  const persistFinance = async (
    nextExpenses,
    nextCampaigns,
    nextTaxConfig = effectiveTaxConfig,
    successMsg = null,
    syncBusinessFiscalModel = false
  ) => {
    if (!agency?.id) return false;
    setSaving(true);
    try {
      const normalizedTax = normalizeTaxConfig(nextTaxConfig);
      const prevFin = agency?.working_hours?.finance || {};
      const prevBm = agency?.working_hours?.business_model;
      const patch = {
        finance: {
          ...prevFin,
          expenses: nextExpenses,
          campaigns: nextCampaigns,
          tax_config: normalizedTax,
          updated_at: new Date().toISOString()
        }
      };
      if (syncBusinessFiscalModel || prevBm?.fiscal_model) {
        patch.business_model = {
          ...normalizeBusinessModelConfig(prevBm),
          fiscal_model: normalizedTax.billing_model,
          updated_at: new Date().toISOString()
        };
      }
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, patch);
      if (onAgencyUpdated) onAgencyUpdated(updated);
      if (successMsg) toast.success(successMsg);
      return true;
    } catch {
      toast.error('Error guardando datos financieros.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTaxConfig = async (nextCfg) => {
    const normalized = normalizeTaxConfig(nextCfg);
    setTaxConfig(normalized);
    await persistFinance(
      expenses,
      campaigns,
      normalized,
      `Perfil fiscal actualizado (${normalized.billing_model === 'gross_freight' ? 'Modelo B · Flete 100%' : 'Modelo A · Comisión'}).`,
      true
    );
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expDraft.description.trim() || !(Number(expDraft.amount) > 0)) {
      return toast.error('Escribe una descripción y un monto mayor a 0.');
    }
    const conv = toUsdAndBs(expDraft.amount, expDraft.currency);
    let fiscalInvoiceObj = null;

    if (expDraft.has_fiscal_invoice) {
      const bd = computeFiscalBreakdown({
        totalOrBase: expDraft.amount,
        ivaRate: Number(expDraft.iva_rate) || 0,
        amountIncludesIva: true
      });
      const baseConv = toUsdAndBs(bd.base, expDraft.currency);
      const ivaConv = toUsdAndBs(bd.iva, expDraft.currency);
      fiscalInvoiceObj = {
        fiscal_period: String(expDraft.date || todayKey).slice(0, 7),
        rif: expDraft.rif.trim().toUpperCase(),
        invoice_number: expDraft.invoice_number.trim(),
        control_number: expDraft.control_number.trim(),
        iva_rate: Number(expDraft.iva_rate) || 0,
        base_usd: Number(baseConv.amountUsd.toFixed(2)),
        base_bs: Number(baseConv.amountBs.toFixed(2)),
        iva_usd: Number(ivaConv.amountUsd.toFixed(2)),
        iva_bs: Number(ivaConv.amountBs.toFixed(2))
      };
    }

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
      notes: expDraft.notes.trim(),
      ...(expDraft.has_fiscal_invoice ? { has_fiscal_invoice: true, fiscal_invoice: fiscalInvoiceObj } : {})
    };
    const next = [row, ...expenses];
    setExpenses(next);
    setExpDraft(prev => ({
      ...prev,
      description: '',
      amount: '',
      notes: '',
      driver_name: '',
      has_fiscal_invoice: false,
      rif: '',
      invoice_number: '',
      control_number: ''
    }));
    await persistFinance(next, campaigns, taxConfig, 'Gasto registrado y guardado.');
  };

  const handleAddFiscalRecord = async (record) => {
    const row = {
      id: `tax-${Date.now()}`,
      ...record
    };
    const next = [row, ...expenses];
    setExpenses(next);
    return await persistFinance(next, campaigns, taxConfig, 'Registro fiscal / SENIAT guardado.');
  };

  const handleToggleExpenseStatus = async (id, nextStatus) => {
    const next = expenses.map(x => (x.id === id ? { ...x, status: nextStatus } : x));
    setExpenses(next);
    await persistFinance(next, campaigns, taxConfig, `Estado actualizado a ${nextStatus}.`);
  };

  const handleDeleteExpense = async (id) => {
    const next = expenses.filter(x => x.id !== id);
    setExpenses(next);
    await persistFinance(next, campaigns, taxConfig, 'Registro eliminado.');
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
    await persistFinance(expenses, next, taxConfig, 'Campaña de publicidad registrada.');
  };

  const handleDeleteCampaign = async (id) => {
    const next = campaigns.filter(x => x.id !== id);
    setCampaigns(next);
    await persistFinance(expenses, next, taxConfig, 'Campaña eliminada.');
  };

  // Pedidos entregados, gastos y campañas del mes seleccionado
  const deliveredOrders = useMemo(
    () => orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered'),
    [orders]
  );

  const monthExpenses = useMemo(() => {
    if (periodMode === 'cutoff' || periodMode === 'custom') {
      const s = activePeriodWindow.startDate;
      const e = activePeriodWindow.endDate;
      return expenses.filter(x => {
        const dk = String(x.date || '').slice(0, 10);
        return dk >= s && dk <= e;
      });
    }
    return expenses.filter(x => String(x.date || '').startsWith(selectedMonth));
  }, [expenses, selectedMonth, periodMode, activePeriodWindow.startDate, activePeriodWindow.endDate]);

  const monthCampaigns = useMemo(() => {
    if (periodMode === 'cutoff' || periodMode === 'custom') {
      const s = activePeriodWindow.startDate;
      const e = activePeriodWindow.endDate;
      return campaigns.filter(c => {
        const cs = String(c.start_date || '').slice(0, 10);
        const ce = String(c.end_date || c.start_date || '').slice(0, 10);
        return cs <= e && ce >= s;
      });
    }
    return campaigns.filter(c =>
      String(c.start_date || '').startsWith(selectedMonth) ||
      String(c.end_date || '').startsWith(selectedMonth)
    );
  }, [campaigns, selectedMonth, periodMode, activePeriodWindow.startDate, activePeriodWindow.endDate]);

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return monthExpenses.filter(x => {
      const meta = getCategoryMeta(x.category);
      if (groupFilter !== 'all' && meta.group !== groupFilter) return false;
      if (catFilter !== 'all' && x.category !== catFilter && meta.id !== catFilter) return false;
      if (driverFilter !== 'all' && (x.driver_name || '') !== driverFilter) return false;
      if (statusFilter !== 'all' && x.status !== statusFilter) return false;
      if (q) {
        const hay = `${x.description || ''} ${meta.label} ${x.driver_name || ''} ${x.notes || ''} ${x.fiscal_invoice?.rif || ''} ${x.fiscal_invoice?.invoice_number || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthExpenses, groupFilter, catFilter, driverFilter, statusFilter, expSearch]);

  const filteredExpensesTotals = useMemo(() => ({
    usd: filteredExpenses.reduce((a, x) => a + (Number(x.amount_usd) || 0), 0),
    bs: filteredExpenses.reduce((a, x) => a + (Number(x.amount_bs) || 0), 0)
  }), [filteredExpenses]);

  // Fuente única de verdad: primero el libro por viaje entregado (respeta Modelo A/B, BCV sellada, IGTF FX e ISLR)
  const tripLedger = useMemo(
    () => buildTripLedgerEntries({
      deliveredOrders,
      wsMap,
      wsRifMap,
      fallbackFee,
      agencyPct: activeAgencyPct,
      usdRate,
      taxConfig: effectiveTaxConfig,
      selectedMonth
    }),
    [deliveredOrders, wsMap, wsRifMap, fallbackFee, activeAgencyPct, usdRate, effectiveTaxConfig, selectedMonth]
  );

  // Motor consolidado de métricas (alimentado directamente desde tripLedger.totals — cero desfase entre pestañas)
  const financeTotals = useMemo(() => computeMonthlyFinanceMetrics({
    deliveredOrders,
    monthExpenses,
    monthCampaigns,
    fallbackFee,
    agencyPct: activeAgencyPct,
    simAvgFee,
    simDriverPct,
    taxConfig: effectiveTaxConfig,
    tripTotals: tripLedger.totals,
    selectedMonth,
    todayKey
  }), [deliveredOrders, monthExpenses, monthCampaigns, fallbackFee, activeAgencyPct, simAvgFee, simDriverPct, effectiveTaxConfig, tripLedger.totals, selectedMonth, todayKey]);

  // Campañas con ROI, CAC, Lift %
  const { campaignsWithRoi, baselineOrdersPerDay, overallRoiPct, overallCacUsd } = useMemo(
    () => computeCampaignsWithRoi({
      monthCampaigns,
      deliveredOrders,
      fallbackFee,
      agencyPct: activeAgencyPct
    }),
    [monthCampaigns, deliveredOrders, fallbackFee, activeAgencyPct]
  );

  // Series para las gráficas ejecutivas
  const breakEvenCurve = useMemo(
    () => buildBreakEvenCurve({
      totalExpensesUsd: financeTotals.totalExpensesUsd,
      avgKeepPerTrip: financeTotals.avgKeepPerTrip,
      currentTrips: deliveredOrders.length,
      breakEvenTrips: financeTotals.breakEvenTrips
    }),
    [financeTotals.totalExpensesUsd, financeTotals.avgKeepPerTrip, deliveredOrders.length, financeTotals.breakEvenTrips]
  );

  const dailyTrend = useMemo(
    () => buildDailyTrendSeries({
      selectedMonth,
      deliveredOrders,
      monthExpenses,
      monthCampaigns,
      fallbackFee,
      agencyPct: activeAgencyPct
    }),
    [selectedMonth, deliveredOrders, monthExpenses, monthCampaigns, fallbackFee, activeAgencyPct]
  );

  const expensesDistribution = useMemo(
    () => buildExpensesByGroupSeries({
      monthExpenses,
      monthCampaigns,
      fiscalProvisionsRemainingUsd: financeTotals.fiscalProvisionsRemainingUsd
    }),
    [monthExpenses, monthCampaigns, financeTotals.fiscalProvisionsRemainingUsd]
  );

  const merchantSummary = useMemo(
    () => buildMerchantBillingSummary(tripLedger.entries),
    [tripLedger.entries]
  );

  const doubleEntry = useMemo(
    () => buildDoubleEntrySummary({
      tripTotals: tripLedger.totals,
      monthExpenses,
      monthCampaigns,
      usdRate,
      billingModel: effectiveTaxConfig.billing_model
    }),
    [tripLedger.totals, monthExpenses, monthCampaigns, usdRate, effectiveTaxConfig.billing_model]
  );

  // Vista previa del IVA cuando el usuario marca factura fiscal en Gastos
  const expInvoicePreview = useMemo(() => {
    if (!expDraft.has_fiscal_invoice || !(Number(expDraft.amount) > 0)) return null;
    const bd = computeFiscalBreakdown({
      totalOrBase: expDraft.amount,
      ivaRate: Number(expDraft.iva_rate) || 0,
      amountIncludesIva: true
    });
    const baseConv = toUsdAndBs(bd.base, expDraft.currency);
    const ivaConv = toUsdAndBs(bd.iva, expDraft.currency);
    return { baseUsd: baseConv.amountUsd, ivaUsd: ivaConv.amountUsd, ivaBs: ivaConv.amountBs };
  }, [expDraft.has_fiscal_invoice, expDraft.amount, expDraft.iva_rate, expDraft.currency, toUsdAndBs]);

  // 3 Exportadores Excel/CSV especializados
  const handleExportSummaryCsv = () => {
    setExportMenuOpen(false);
    const rows = [
      { Concepto: `Período`, Valor_USD: selectedMonth, Valor_Bs: '', Nota: `BCV ${usdRate.toFixed(2)} | EUR ${eurRate.toFixed(2)}` },
      { Concepto: `Carreras Entregadas`, Valor_USD: deliveredOrders.length, Valor_Bs: '', Nota: `Retención agencia ${activeAgencyPct}%` },
      { Concepto: `Flete Bruto Total`, Valor_USD: financeTotals.grossFreightUsd.toFixed(2), Valor_Bs: (financeTotals.grossFreightUsd * usdRate).toFixed(2), Nota: '' },
      { Concepto: `Ingreso Agencia (${activeAgencyPct}%)`, Valor_USD: financeTotals.agencyFreightIncomeUsd.toFixed(2), Valor_Bs: (financeTotals.agencyFreightIncomeUsd * usdRate).toFixed(2), Nota: '' },
      { Concepto: `Gastos Flota y Mantenimiento`, Valor_USD: financeTotals.fleetOpsExpensesUsd.toFixed(2), Valor_Bs: (financeTotals.fleetOpsExpensesUsd * usdRate).toFixed(2), Nota: '' },
      { Concepto: `Salud, Accidentes y Admin`, Valor_USD: financeTotals.incidentExpensesUsd.toFixed(2), Valor_Bs: (financeTotals.incidentExpensesUsd * usdRate).toFixed(2), Nota: '' },
      { Concepto: `Publicidad y Mercadeo`, Valor_USD: financeTotals.marketingTotalUsd.toFixed(2), Valor_Bs: (financeTotals.marketingTotalUsd * usdRate).toFixed(2), Nota: `${monthCampaigns.length} campaña(s)` },
      { Concepto: `IVA Débito Fiscal`, Valor_USD: financeTotals.ivaDebitUsd.toFixed(2), Valor_Bs: (financeTotals.ivaDebitUsd * usdRate).toFixed(2), Nota: taxConfig.auto_iva_enabled ? `${taxConfig.iva_rate}%` : 'Apagado' },
      { Concepto: `IVA Crédito Fiscal (facturas)`, Valor_USD: financeTotals.ivaCreditUsd.toFixed(2), Valor_Bs: (financeTotals.ivaCreditUsd * usdRate).toFixed(2), Nota: `${financeTotals.creditInvoiceRows.length} factura(s)` },
      { Concepto: `Impuestos y SENIAT Total`, Valor_USD: financeTotals.fiscalTotalUsd.toFixed(2), Valor_Bs: (financeTotals.fiscalTotalUsd * usdRate).toFixed(2), Nota: `Pagado ${financeTotals.fiscalPaidDirectUsd.toFixed(2)} | Pend./Est. ${(financeTotals.fiscalPendingDirectUsd + financeTotals.fiscalProvisionsRemainingUsd).toFixed(2)}` },
      { Concepto: `Punto de Equilibrio (carreras)`, Valor_USD: financeTotals.breakEvenTrips, Valor_Bs: '', Nota: `Proyección mes: ${financeTotals.projectedTripsMonth} carreras` },
      { Concepto: `Utilidad Neta Real`, Valor_USD: financeTotals.netProfitUsd.toFixed(2), Valor_Bs: (financeTotals.netProfitUsd * usdRate).toFixed(2), Nota: `Margen Neto ${financeTotals.netMarginPct.toFixed(1)}% | EUR ${toEur(financeTotals.netProfitUsd).toFixed(2)}` }
    ];
    exportReportToCsv(rows, `resumen_ejecutivo_agencia_${selectedMonth}.csv`);
    toast.success('Resumen Ejecutivo P&L exportado para Excel.');
  };

  const handleExportSeniatCsv = () => {
    setExportMenuOpen(false);
    const fiscalAndInvoiced = monthExpenses.filter(
      x => getCategoryMeta(x.category).group === 'fiscal_seniat' || x.has_fiscal_invoice
    );
    const rows = fiscalAndInvoiced.map(x => {
      const fi = x.fiscal_invoice || {};
      const isFiscalCat = getCategoryMeta(x.category).group === 'fiscal_seniat';
      return {
        Tipo: isFiscalCat ? 'PAGO_SENIAT_TRIBUTO' : 'FACTURA_CREDITO_FISCAL',
        Fecha: x.date,
        Periodo: fi.fiscal_period || selectedMonth,
        Categoria: getCategoryMeta(x.category).label,
        Descripcion: x.description,
        RIF: fi.rif || taxConfig.rif || '',
        Nro_Factura: fi.invoice_number || '',
        Nro_Control: fi.control_number || '',
        Nro_Planilla_SENIAT: fi.planilla_ref || '',
        Base_Imponible_USD: fi.base_usd !== undefined ? fi.base_usd : x.amount_usd,
        Base_Imponible_Bs: fi.base_bs !== undefined ? fi.base_bs : x.amount_bs,
        Alicuota_IVA_Pct: fi.iva_rate ?? 0,
        IVA_USD: fi.iva_usd ?? 0,
        IVA_Bs: fi.iva_bs ?? 0,
        IGTF_USD: fi.igtf_usd ?? 0,
        Retencion_IVA_USD: fi.retencion_iva_usd ?? 0,
        Retencion_ISLR_USD: fi.retencion_islr_usd ?? 0,
        Total_USD: x.amount_usd,
        Total_Bs: x.amount_bs,
        Tasa_BCV: x.rate_used || usdRate || 0,
        Estado: x.status
      };
    });
    const ok = exportReportToCsv(rows, `reporte_fiscal_seniat_${selectedMonth}.csv`);
    if (ok) toast.success('Reporte Fiscal SENIAT exportado para tu contador.');
    else toast.error('No hay registros fiscales ni facturas con IVA este mes.');
  };

  const handleExportFullCsv = () => {
    setExportMenuOpen(false);
    const rows = [
      ...monthExpenses.map(x => {
        const meta = getCategoryMeta(x.category);
        const fi = x.fiscal_invoice || {};
        return {
          Tipo: meta.group === 'fiscal_seniat' ? 'IMPUESTO_SENIAT' : 'GASTO',
          Fecha: x.date,
          Grupo: EXPENSE_GROUPS.find(g => g.id === meta.group)?.label || meta.group,
          Categoria: meta.label,
          Detalle: x.description,
          Chofer_o_Canal: x.driver_name || '',
          RIF: fi.rif || '',
          Factura_o_Planilla: fi.planilla_ref || fi.invoice_number || '',
          IVA_USD: fi.iva_usd ?? 0,
          Moneda_Orig: x.currency,
          Monto_Orig: x.amount_original,
          Monto_USD: x.amount_usd,
          Monto_Bs: x.amount_bs,
          Tasa_Usada: x.rate_used || usdRate || 0,
          Estado: x.status
        };
      }),
      ...campaignsWithRoi.map(c => ({
        Tipo: 'PUBLICIDAD_ROI',
        Fecha: `${c.start_date} a ${c.end_date}`,
        Grupo: 'Publicidad y Mercadeo',
        Categoria: 'Campaña Marketing',
        Detalle: `${c.name} (${c.ordersCount} pedidos | ROI ${c.roiPct ?? 0}%)`,
        Chofer_o_Canal: c.channel,
        RIF: '',
        Factura_o_Planilla: '',
        IVA_USD: 0,
        Moneda_Orig: c.currency,
        Monto_Orig: c.budget_original,
        Monto_USD: c.budget_usd,
        Monto_Bs: c.budget_bs,
        Tasa_Usada: c.rate_used || usdRate || 0,
        Estado: 'invertido'
      }))
    ];
    const ok = exportReportToCsv(rows, `finanzas_completo_agencia_${selectedMonth}.csv`);
    if (ok) toast.success('Reporte completo exportado para Excel.');
    else toast.error('No hay movimientos registrados este mes para exportar.');
  };

  const due = financeTotals.dueStatus;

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
            Controla publicidad, ROI, punto de equilibrio, flota, imprevistos, IVA y reportes SENIAT en un solo panel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}
          />
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen(o => !o)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={14} />
              <span>Exportar Excel</span>
              <ChevronDown size={13} />
            </button>
            {exportMenuOpen && (
              <div className={`absolute right-0 mt-2 w-64 border rounded-xl shadow-xl py-1.5 z-30 text-xs ${card}`}>
                <button
                  type="button"
                  onClick={handleExportSummaryCsv}
                  className={`w-full text-left px-3.5 py-2 flex items-center gap-2 cursor-pointer ${isDark ? 'hover:bg-[#1C2128]' : 'hover:bg-[#F3F4F6]'}`}
                >
                  <Calculator size={14} className="text-blue-500 shrink-0" />
                  <div>
                    <p className="font-bold">Resumen Ejecutivo (P&amp;L)</p>
                    <p className={`text-[10px] ${muted}`}>Ingresos, equilibrio, fiscal y utilidad</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleExportSeniatCsv}
                  className={`w-full text-left px-3.5 py-2 flex items-center gap-2 cursor-pointer ${isDark ? 'hover:bg-[#1C2128]' : 'hover:bg-[#F3F4F6]'}`}
                >
                  <Landmark size={14} className="text-teal-600 shrink-0" />
                  <div>
                    <p className="font-bold">Reporte Fiscal SENIAT</p>
                    <p className={`text-[10px] ${muted}`}>Para tu contador (RIF, IVA, planillas)</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleExportFullCsv}
                  className={`w-full text-left px-3.5 py-2 flex items-center gap-2 cursor-pointer ${isDark ? 'hover:bg-[#1C2128]' : 'hover:bg-[#F3F4F6]'}`}
                >
                  <FileSpreadsheet size={14} className="text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-bold">Reporte Completo</p>
                    <p className={`text-[10px] ${muted}`}>Gastos + Publicidad ROI + Fiscal</p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pestañas maestras (4 pestañas) */}
      <div className={`border rounded-2xl p-1.5 inline-flex flex-wrap gap-1 ${card}`}>
        {[
          { id: 'formula', label: 'Fórmula & Equilibrio', icon: Calculator, activeCls: 'bg-[#2F81F7] text-white' },
          { id: 'marketing', label: 'Publicidad & ROI', icon: Megaphone, activeCls: 'bg-violet-600 text-white' },
          { id: 'expenses', label: 'Gastos e Imprevistos', icon: Receipt, activeCls: 'bg-[#2F81F7] text-white' },
          { id: 'fiscal', label: 'Impuestos & SENIAT', icon: Landmark, activeCls: 'bg-teal-600 text-white' },
          { id: 'folio', label: `Folio Contable (${tripLedger.totals.tripsCount})`, icon: BookOpen, activeCls: 'bg-slate-800 text-white' }
        ].map(({ id, label, icon: Icon, activeCls }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === id ? activeCls : muted
            }`}
          >
            <Icon size={14} /> <span>{label}</span>
            {id === 'fiscal' && due.state === 'overdue' && (
              <span className="w-2 h-2 rounded-full bg-orange-500" title={due.label} />
            )}
          </button>
        ))}
      </div>

      {/* Barra de tasas activas + vencimiento fiscal rápido */}
      <div className={`border rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
        <span className="flex items-center gap-1.5 font-semibold flex-wrap">
          <DollarSign size={14} className="text-emerald-500" />
          Tasas activas:
          <b className="font-mono">BCV {usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : 'Sin fijar'}</b>
          <span>·</span>
          <b className="font-mono">EUR {eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : 'Sin fijar'}</b>
          {isSimulatingSplit && (
            <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 border border-amber-500/30">
              Simulando reparto {simDriverPct}% chofer / {activeAgencyPct}% agencia (Real: {defaultDriverPct}%)
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {isSimulatingSplit && (
            <button
              type="button"
              onClick={() => setSimDriverPct(defaultDriverPct)}
              className="text-[11px] font-bold text-blue-500 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={11} /> Restablecer
            </button>
          )}
          {saving && (
            <span className="text-blue-500 font-bold flex items-center gap-1">
              <Loader2 size={12} className="animate-spin" /> Guardando...
            </span>
          )}
        </div>
      </div>

      {/* TAB 1: FÓRMULA DE NEGOCIO & PUNTO DE EQUILIBRIO */}
      {tab === 'formula' && (
        <div className="space-y-4">
          {/* 5 KPIs Ejecutivos */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>
                Ingreso Agencia ({activeAgencyPct}%){isSimulatingSplit ? ' *' : ''}
              </p>
              <p className="text-2xl font-black font-mono text-blue-500 mt-1">{fmtUsd(financeTotals.agencyFreightIncomeUsd)}</p>
              <p className={`text-[11px] font-mono ${muted}`}>
                {deliveredOrders.length} carreras · {usdRate > 0 ? fmtBs(financeTotals.agencyFreightIncomeUsd * usdRate) : 'USD'}
              </p>
            </div>

            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Gastos Operativos</p>
              <p className="text-2xl font-black font-mono text-amber-500 mt-1">{fmtUsd(financeTotals.operatingExpensesUsd)}</p>
              <p className={`text-[11px] ${muted}`}>
                Flota: {fmtUsd(financeTotals.fleetOpsExpensesUsd)} · Otros: {fmtUsd(financeTotals.incidentExpensesUsd)}
              </p>
            </div>

            <div className={`border rounded-2xl p-4 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Publicidad &amp; ROI</p>
              <p className="text-2xl font-black font-mono text-violet-500 mt-1">{fmtUsd(financeTotals.marketingTotalUsd)}</p>
              <p className={`text-[11px] ${muted}`}>
                {monthCampaigns.length} camp.
                {overallRoiPct !== null ? ` · ROI ${overallRoiPct >= 0 ? `+${overallRoiPct}%` : `${overallRoiPct}%`}` : ''}
                {overallCacUsd !== null ? ` · ${fmtUsd(overallCacUsd)}/ped.` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTab('fiscal')}
              className={`text-left border rounded-2xl p-4 cursor-pointer transition-colors hover:border-teal-500/50 ${card}`}
            >
              <div className="flex items-center justify-between gap-1">
                <p className={`text-[10px] font-bold uppercase ${muted}`}>Impuestos &amp; SENIAT</p>
                {due.state === 'paid' ? (
                  <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                ) : due.state === 'overdue' ? (
                  <AlertTriangle size={13} className="text-orange-500 shrink-0" />
                ) : (
                  <Clock size={13} className="text-teal-500 shrink-0" />
                )}
              </div>
              <p className="text-2xl font-black font-mono text-teal-600 mt-1">{fmtUsd(financeTotals.fiscalTotalUsd)}</p>
              <p className={`text-[11px] ${muted}`}>
                IVA net: {fmtUsd(financeTotals.ivaNetPayableUsd)} · Crédito: {fmtUsd(financeTotals.ivaCreditUsd)}
              </p>
            </button>

            <div className={`border rounded-2xl p-4 col-span-2 md:col-span-1 ${card}`}>
              <p className={`text-[10px] font-bold uppercase ${muted}`}>Utilidad Neta Real</p>
              <p className={`text-2xl font-black font-mono mt-1 ${financeTotals.netProfitUsd >= 0 ? 'text-emerald-500' : 'text-orange-500'}`}>
                {fmtUsd(financeTotals.netProfitUsd)}
              </p>
              <p className={`text-[11px] font-mono ${muted}`}>
                {financeTotals.agencyFreightIncomeUsd > 0 ? `${financeTotals.netMarginPct.toFixed(1)}% · ` : ''}
                {eurRate > 0 ? `${fmtEur(toEur(financeTotals.netProfitUsd))} · ` : ''}
                {usdRate > 0 ? fmtBs(financeTotals.netProfitUsd * usdRate) : ''}
              </p>
            </div>
          </div>

          {/* Simulador de Punto de Equilibrio + Balance P&L Ejecutivo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
                  <Sparkles size={16} className="text-blue-500" /> Punto de Equilibrio del Mes
                </h2>
                {isSimulatingSplit && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                    Simulación activa
                  </span>
                )}
              </div>
              <p className={`text-xs ${muted}`}>
                Con salidas totales de <b>{fmtUsd(financeTotals.totalExpensesUsd)}</b> (incluye publicidad e impuestos SENIAT) y ganando <b>{fmtUsd(financeTotals.avgKeepPerTrip)}</b> por carrera para la agencia:
              </p>
              <div className={`border rounded-xl p-4 flex items-center justify-between gap-3 ${sub}`}>
                <div>
                  <div className={`text-[10px] font-bold uppercase ${muted}`}>Carreras necesarias</div>
                  <div className="text-3xl font-black font-mono text-blue-500">{financeTotals.breakEvenTrips}</div>
                </div>
                <div className="text-right text-xs space-y-0.5">
                  <div className="font-bold">Llevas: {deliveredOrders.length} carreras</div>
                  <div className={deliveredOrders.length >= financeTotals.breakEvenTrips ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
                    {deliveredOrders.length >= financeTotals.breakEvenTrips
                      ? '✓ Ya cubriste gastos e impuestos del mes'
                      : `Faltan ${financeTotals.breakEvenTrips - deliveredOrders.length} carreras para cubrir gastos`}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Tarifa promedio ($)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={simAvgFee}
                    onChange={e => setSimAvgFee(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border font-mono ${input}`}
                  />
                </label>
                <label>
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>% Pago chofer ({simDriverPct}%)</span>
                  <input
                    type="range"
                    min="30"
                    max="90"
                    value={simDriverPct}
                    onChange={e => setSimDriverPct(Number(e.target.value))}
                    className="w-full accent-blue-500 mt-2.5"
                  />
                </label>
              </div>
            </div>

            <ProfitLossBalanceChart
              financeTotals={financeTotals}
              usdRate={usdRate}
              eurRate={eurRate}
              isDark={isDark}
            />
          </div>

          {/* Curva Ejecutiva de Punto de Equilibrio */}
          <BreakEvenCurveChart
            curveData={breakEvenCurve}
            breakEvenTrips={financeTotals.breakEvenTrips}
            currentTrips={deliveredOrders.length}
            totalExpensesUsd={financeTotals.totalExpensesUsd}
            projectedTripsMonth={financeTotals.projectedTripsMonth}
            projectedIncomeUsd={financeTotals.projectedIncomeUsd}
            breakEvenProgressPct={financeTotals.breakEvenProgressPct}
            daysInMonth={financeTotals.daysInMonth}
            elapsedDays={financeTotals.elapsedDays}
            usdRate={usdRate}
            eurRate={eurRate}
            isDark={isDark}
          />

          {/* Tendencia Diaria del Mes + Donut con Tabla Lateral */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <DailyTrendChart
              trend={dailyTrend}
              usdRate={usdRate}
              eurRate={eurRate}
              isDark={isDark}
            />
            <ExpensesDonutPanel
              distribution={expensesDistribution}
              usdRate={usdRate}
              isDark={isDark}
            />
          </div>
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

          {/* Gráficas comparativas de Publicidad & ROI */}
          <MarketingRoiCharts
            campaignsWithRoi={campaignsWithRoi}
            baselineOrdersPerDay={baselineOrdersPerDay}
            usdRate={usdRate}
            eurRate={eurRate}
            isDark={isDark}
          />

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
                        <span className="font-mono font-black">{fmtUsd(c.budget_usd)}</span>
                      </div>
                      <div className={`border rounded-lg p-2 ${card}`}>
                        <span className={`block text-[9px] uppercase font-bold ${muted}`}>Pedidos</span>
                        <span className="font-mono font-black text-blue-500">{c.ordersCount}</span>
                      </div>
                      <div className={`border rounded-lg p-2 ${card}`}>
                        <span className={`block text-[9px] uppercase font-bold ${muted}`}>Costo/ped.</span>
                        <span className="font-mono font-black">{c.cacUsd !== null ? fmtUsd(c.cacUsd) : '—'}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                      {c.liftPct !== null && (
                        <span className={`font-bold ${c.liftPct >= 0 ? 'text-emerald-600' : muted}`}>
                          {c.liftPct >= 0 ? `▲ +${c.liftPct}% vs. día normal` : `▼ ${c.liftPct}% vs. día normal`}
                        </span>
                      )}
                      {c.roiPct !== null && (
                        <span className={`font-mono font-bold ${c.roiPct >= 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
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

            {/* Factura fiscal opcional (alimenta IVA Crédito Fiscal en Impuestos & SENIAT sin duplicar gasto) */}
            <div className={`border rounded-xl p-3 space-y-2.5 text-xs ${sub}`}>
              <label className="flex items-center justify-between gap-2 cursor-pointer font-bold">
                <span className="flex items-center gap-1.5">
                  <Landmark size={14} className="text-teal-600" />
                  ¿Incluye factura fiscal (IVA)? <span className={`font-normal ${muted}`}>(suma automáticamente a Crédito Fiscal SENIAT)</span>
                </span>
                <input
                  type="checkbox"
                  checked={expDraft.has_fiscal_invoice}
                  onChange={e => setExpDraft(p => ({ ...p, has_fiscal_invoice: e.target.checked }))}
                  className="accent-teal-600"
                />
              </label>
              {expDraft.has_fiscal_invoice && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    placeholder="RIF Proveedor"
                    value={expDraft.rif}
                    onChange={e => setExpDraft(p => ({ ...p, rif: e.target.value.toUpperCase() }))}
                    className={`px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                  />
                  <input
                    type="text"
                    placeholder="N° Factura"
                    value={expDraft.invoice_number}
                    onChange={e => setExpDraft(p => ({ ...p, invoice_number: e.target.value }))}
                    className={`px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                  />
                  <input
                    type="text"
                    placeholder="N° Control"
                    value={expDraft.control_number}
                    onChange={e => setExpDraft(p => ({ ...p, control_number: e.target.value }))}
                    className={`px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                  />
                  <select
                    value={expDraft.iva_rate}
                    onChange={e => setExpDraft(p => ({ ...p, iva_rate: Number(e.target.value) }))}
                    className={`px-2.5 py-1.5 rounded-lg border ${input}`}
                  >
                    <option value={16}>IVA 16% (General)</option>
                    <option value={8}>IVA 8% (Reducida)</option>
                    <option value={0}>0% Exento</option>
                  </select>
                  {expInvoicePreview && (
                    <div className={`col-span-2 sm:col-span-4 text-[11px] font-mono ${muted}`}>
                      Base imponible: <b>{fmtUsd(expInvoicePreview.baseUsd)}</b> · IVA Crédito Fiscal:{' '}
                      <b className="text-blue-500">{fmtUsd(expInvoicePreview.ivaUsd)}</b>
                      {usdRate > 0 ? ` (${fmtBs(expInvoicePreview.ivaBs)})` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>
          </form>

          <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-black text-sm uppercase tracking-wider">Historial de Gastos ({filteredExpenses.length})</h2>
                {filteredExpenses.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-500/15 text-blue-500 border border-blue-500/30">
                    Total filtrado: {fmtUsd(filteredExpensesTotals.usd)}{filteredExpensesTotals.bs > 0 ? ` · ${fmtBs(filteredExpensesTotals.bs)}` : ''}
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

            {/* Filtros por grupo (incluye Impuestos, IVA y SENIAT) */}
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
                <option value="por_declarar">Por declarar</option>
                <option value="reembolsable">Reembolsable</option>
              </select>
              <div className="relative">
                <Search size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  placeholder="Buscar detalle, RIF o factura..."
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
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase ${x.status === 'pagado' ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30' : 'bg-amber-500/15 text-amber-600 border-amber-500/30'}`}>
                              {x.status === 'por_declarar' ? 'Por declarar' : x.status}
                            </span>
                            {x.has_fiscal_invoice && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-teal-500/10 text-teal-600 border-teal-500/30">
                                IVA {x.fiscal_invoice?.iva_rate ?? 0}%
                              </span>
                            )}
                            {x.source === 'telegram' && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-blue-500/15 text-blue-500 border-blue-500/30 inline-flex items-center gap-1">
                                <Bot size={10} /> Telegram
                              </span>
                            )}
                          </div>
                          <p className={`text-[11px] ${muted}`}>
                            {x.date} · {meta.label}{x.driver_name ? ` · ${x.driver_name}` : ''}{x.fiscal_invoice?.invoice_number ? ` · Fact. ${x.fiscal_invoice.invoice_number}` : ''}{x.notes ? ` · ${x.notes}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono">
                          <div className="text-xs font-black">{fmtUsd(x.amount_usd)}</div>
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

      {/* TAB 4: IMPUESTOS & SENIAT */}
      {tab === 'fiscal' && (
        <AgencyFiscalSeniatTab
          taxConfig={effectiveTaxConfig}
          onSaveTaxConfig={handleSaveTaxConfig}
          selectedMonth={selectedMonth}
          todayKey={todayKey}
          usdRate={usdRate}
          financeTotals={financeTotals}
          toUsdAndBs={toUsdAndBs}
          onAddFiscalRecord={handleAddFiscalRecord}
          onDeleteExpense={handleDeleteExpense}
          onToggleExpenseStatus={handleToggleExpenseStatus}
          onExportSeniatCsv={handleExportSeniatCsv}
          saving={saving}
          isDark={isDark}
        />
      )}

      {/* TAB 5: FOLIO CONTABLE AUTOMÁTICO (VIAJES, COMPRAS, COMERCIOS, DEBE/HABER) */}
      {tab === 'folio' && (
        <AgencyAccountingFolioTab
          agency={agency}
          taxConfig={effectiveTaxConfig}
          businessModelConfig={businessModelConfig}
          periodMode={periodMode}
          onChangePeriodMode={setPeriodMode}
          cutoffWindow={cutoffWindow}
          cutoffOffset={cutoffOffset}
          onChangeCutoffOffset={setCutoffOffset}
          customRange={customRange}
          onChangeCustomRange={setCustomRange}
          activePeriodWindow={activePeriodWindow}
          selectedMonth={selectedMonth}
          usdRate={usdRate}
          eurRate={eurRate}
          activeAgencyPct={activeAgencyPct}
          isSimulatingSplit={isSimulatingSplit}
          tripLedger={tripLedger}
          merchantSummary={merchantSummary}
          doubleEntry={doubleEntry}
          financeTotals={financeTotals}
          realtimeLive={realtimeLive}
          isDark={isDark}
        />
      )}
    </div>
  );
}
