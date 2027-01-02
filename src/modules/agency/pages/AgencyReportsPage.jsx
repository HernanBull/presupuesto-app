import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  BarChart3, Download, Copy, Check, RefreshCw, Loader2,
  TrendingUp, DollarSign, Users, Store, FileText, MessageCircle,
  Search, Bike, Car, CheckCircle2, Lock, Save, ShieldCheck
} from 'lucide-react';
import AgencyLegalExportModal from '../components/AgencyLegalExportModal';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, PieChart, Pie, Cell, Legend
} from 'recharts';
import toast from 'react-hot-toast';
import {
  getVenezuelaRange,
  getVzlaDateKey,
  fetchAgencyReportOrders,
  fetchLiveExchangeRates,
  getAgencyRatesConfig,
  resolveOrderRateSnapshot,
  computeOrderCurrencies,
  saveAgencyWorkingHoursPatch,
  extractDeliveryFee,
  exportReportToCsv,
  formatWhatsAppUrl
} from '../services/agencyService';

const PRESETS = [
  { id: 'today', label: 'Hoy' },
  { id: 'yesterday', label: 'Ayer' },
  { id: 'last_7d', label: '7 Días' },
  { id: 'this_month', label: 'Este Mes' },
  { id: 'last_month', label: 'Mes Ant.' },
  { id: 'custom', label: 'Fechas' }
];

const PIE_COLORS = ['#3FB950', '#2F81F7', '#D29922'];

export default function AgencyReportsPage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [preset, setPreset] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [subTab, setSubTab] = useState('drivers'); // 'drivers' | 'merchants' | 'ledger'
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [savingRates, setSavingRates] = useState(false);

  const initialRates = useMemo(() => getAgencyRatesConfig(agency), [agency?.working_hours?.exchange_rates]);
  const [bcvRate, setBcvRate] = useState(initialRates.bcv_usd || null);
  const [eurRate, setEurRate] = useState(initialRates.bcv_eur || null);
  const [billingCurrency, setBillingCurrency] = useState(initialRates.billing_currency || 'USD');
  const [merchantPaidMap, setMerchantPaidMap] = useState(() =>
    agency?.working_hours?.finance?.merchant_paid || {}
  );
  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [wsMap, setWsMap] = useState({});
  const [copiedKey, setCopiedKey] = useState(null);

  const splitStorageKey = `agency_driver_pct_${agency?.id || 'default'}`;
  const [driverPct, setDriverPct] = useState(() => {
    try {
      const raw = localStorage.getItem(splitStorageKey);
      if (raw !== null && raw !== '') {
        const saved = Number(raw);
        if (Number.isFinite(saved) && saved >= 0 && saved <= 100) return saved;
      }
    } catch {}
    return 75; // Por defecto: 75% chofer / 25% agencia
  });

  const handleChangeDriverPct = (val) => {
    const clamped = Math.max(0, Math.min(100, Number(val) || 0));
    setDriverPct(clamped);
    try { localStorage.setItem(splitStorageKey, String(clamped)); } catch {}
  };

  const agencyPct = 100 - driverPct;
  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);
  const range = useMemo(() => getVenezuelaRange(preset, customStart, customEnd), [preset, customStart, customEnd]);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const chartText = isDark ? '#9DA7B3' : '#59636E';
  const chartGrid = isDark ? '#262C36' : '#E5E9F0';

  const load = async () => {
    if (preset === 'custom' && !customStart) return;
    setLoading(true);
    try {
      const [rep, liveRates] = await Promise.all([
        fetchAgencyReportOrders(agency?.id, range.startIso, range.endIso),
        (!bcvRate || !eurRate) ? fetchLiveExchangeRates() : Promise.resolve({ usd: null, eur: null })
      ]);
      setOrders(rep.orders);
      setDrivers(rep.drivers);
      setWsMap(rep.wsMap);
      if (!bcvRate && liveRates?.usd) setBcvRate(Number(liveRates.usd));
      if (!eurRate && liveRates?.eur) setEurRate(Number(liveRates.eur));
    } catch (e) {
      console.error('Error cargando reportes:', e);
      toast.error('No se pudieron cargar los datos del período.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agency?.id, range.startIso, range.endIso]);

  const activeRatesConfig = useMemo(() => ({
    ...initialRates,
    bcv_usd: Number(bcvRate) || initialRates.bcv_usd || 0,
    bcv_eur: Number(eurRate) || initialRates.bcv_eur || 0,
    billing_currency: billingCurrency
  }), [initialRates, bcvRate, eurRate, billingCurrency]);

  const handleRefreshLiveRates = async () => {
    try {
      const { usd, eur } = await fetchLiveExchangeRates();
      if (usd) setBcvRate(Number(usd.toFixed(2)));
      if (eur) setEurRate(Number(eur.toFixed(2)));
      toast.success('Tasas BCV y Euro actualizadas en vivo.');
    } catch {
      toast.error('No se pudieron consultar las tasas en vivo.');
    }
  };

  const handleSaveTodayRates = async () => {
    if (!agency?.id) return;
    setSavingRates(true);
    try {
      const todayKey = getVzlaDateKey();
      const usdVal = Number(bcvRate) || 0;
      const eurVal = Number(eurRate) || 0;
      const prevER = agency?.working_hours?.exchange_rates || {};
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        exchange_rates: {
          bcv_usd: usdVal,
          bcv_eur: eurVal,
          billing_currency: billingCurrency,
          rate_history: {
            ...(prevER.rate_history || {}),
            ...(usdVal > 0 || eurVal > 0 ? { [todayKey]: { usd: usdVal, eur: eurVal } } : {})
          },
          updated_at: new Date().toISOString()
        }
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      toast.success(`Tasas fijadas para hoy (${todayKey}).`);
    } catch (e) {
      toast.error('No se pudieron guardar las tasas.');
    } finally {
      setSavingRates(false);
    }
  };

  const handleToggleMerchantPaid = async (merchantName) => {
    const key = `${range.startDateStr}_${range.endDateStr}::${merchantName}`;
    const nextMap = { ...merchantPaidMap, [key]: !merchantPaidMap[key] };
    setMerchantPaidMap(nextMap);
    if (!agency?.id) return;
    try {
      const prevFin = agency?.working_hours?.finance || {};
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        finance: { ...prevFin, merchant_paid: nextMap }
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
    } catch {}
  };

  const fmtBs = (bs) => `Bs. ${(Number(bs) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const toBs = (usd) => {
    if (!bcvRate) return null;
    return fmtBs(usd * bcvRate);
  };

  const computeOrderMoney = (o) => {
    const fee = extractDeliveryFee(o.shipping_info, fallbackFee);
    const snap = resolveOrderRateSnapshot(o, activeRatesConfig);
    return { fee, snap, ...computeOrderCurrencies(fee, snap, billingCurrency) };
  };

  // Agregaciones principales (con conversión exacta por carrera)
  const metrics = useMemo(() => {
    const delivered = orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
    const inRoute = orders.filter(o => (o.status === 'Enviado' || o.status === 'En Camino' || o.delivery_telegram_status === 'assigned' || o.delivery_telegram_status === 'picked_up') && o.status !== 'Entregado');
    const aborted = orders.filter(o => o.delivery_telegram_status === 'aborted' || o.status === 'Cancelado');

    let totalRevenue = 0;
    let totalEur = 0;
    let totalBs = 0;
    delivered.forEach(o => {
      const m = computeOrderMoney(o);
      totalRevenue += m.feeUsd;
      totalEur += m.feeEur;
      totalBs += m.feeBs;
    });
    const driverPayout = totalRevenue * (driverPct / 100);
    const agencyProfit = totalRevenue * (agencyPct / 100);
    const driverPayoutBs = totalBs * (driverPct / 100);
    const agencyProfitBs = totalBs * (agencyPct / 100);
    const avgTicket = delivered.length > 0 ? totalRevenue / delivered.length : 0;
    const successRate = (delivered.length + aborted.length) > 0
      ? Math.round((delivered.length / (delivered.length + aborted.length)) * 100)
      : 100;

    return {
      totalOrders: orders.length,
      deliveredCount: delivered.length,
      inRouteCount: inRoute.length,
      abortedCount: aborted.length,
      totalRevenue,
      totalEur,
      totalBs,
      driverPayout,
      agencyProfit,
      driverPayoutBs,
      agencyProfitBs,
      avgTicket,
      successRate,
      delivered
    };
  }, [orders, driverPct, agencyPct, fallbackFee, activeRatesConfig, billingCurrency]);

  // Datos para gráfico diario
  const dailyChartData = useMemo(() => {
    const map = {};
    metrics.delivered.forEach(o => {
      const dayKey = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas',
        day: '2-digit',
        month: '2-digit'
      }).format(new Date(o.date));
      if (!map[dayKey]) map[dayKey] = { day: dayKey, carreras: 0, fletes: 0 };
      map[dayKey].carreras += 1;
      map[dayKey].fletes = Number((map[dayKey].fletes + extractDeliveryFee(o.shipping_info, fallbackFee)).toFixed(2));
    });
    return Object.values(map).reverse();
  }, [metrics.delivered, fallbackFee]);

  const statusPieData = useMemo(() => [
    { name: 'Entregados', value: metrics.deliveredCount },
    { name: 'En Ruta', value: metrics.inRouteCount },
    { name: 'Cancelados / Abort.', value: metrics.abortedCount }
  ].filter(i => i.value > 0), [metrics]);

  // Liquidación por repartidor
  const driverSettlements = useMemo(() => {
    const dLookup = {};
    drivers.forEach(d => { dLookup[String(d.id)] = d; });

    const map = {};
    metrics.delivered.forEach(o => {
      const dId = o.delivery_driver_id ? String(o.delivery_driver_id) : 'sin-id';
      const dInfo = dLookup[dId];
      const name = o.delivery_driver_name || dInfo?.name || 'Repartidor';
      const key = `${dId}::${name}`;
      if (!map[key]) {
        map[key] = {
          key,
          id: dId,
          name,
          vehicleType: dInfo?.vehicle_type === 'car' ? 'car' : 'moto',
          phone: o.delivery_driver_phone || dInfo?.telefono || '',
          trips: 0,
          totalFee: 0
        };
      }
      map[key].trips += 1;
      map[key].totalFee += extractDeliveryFee(o.shipping_info, fallbackFee);
    });

    return Object.values(map)
      .map(item => ({
        ...item,
        driverPay: item.totalFee * (driverPct / 100),
        agencyKeep: item.totalFee * (agencyPct / 100)
      }))
      .sort((a, b) => b.totalFee - a.totalFee);
  }, [metrics.delivered, drivers, driverPct, agencyPct, fallbackFee]);

  // Resumen por comercio aliado (Cuentas por Cobrar con tasa exacta congelada por carrera)
  const merchantSummary = useMemo(() => {
    const map = {};
    metrics.delivered.forEach(o => {
      const name = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio';
      const m = computeOrderMoney(o);
      if (!map[name]) map[name] = { name, trips: 0, totalUsd: 0, totalEur: 0, totalBs: 0 };
      map[name].trips += 1;
      map[name].totalUsd += m.feeUsd;
      map[name].totalEur += m.feeEur;
      map[name].totalBs += m.feeBs;
    });
    return Object.values(map).sort((a, b) => b.totalUsd - a.totalUsd || b.trips - a.trips);
  }, [metrics.delivered, wsMap, fallbackFee, activeRatesConfig, billingCurrency]);

  const filteredLedger = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(o =>
      String(o.id || '').toLowerCase().includes(q) ||
      String(o.pickup_store_name || wsMap[o.workspace_id] || '').toLowerCase().includes(q) ||
      String(o.delivery_driver_name || '').toLowerCase().includes(q) ||
      String(o.address || '').toLowerCase().includes(q)
    );
  }, [orders, searchTerm, wsMap]);

  const handleExportCsv = () => {
    const rows = orders.map(o => {
      const m = computeOrderMoney(o);
      const isDel = o.status === 'Entregado' || o.delivery_telegram_status === 'delivered';
      const storeName = o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio';
      const paidKey = `${range.startDateStr}_${range.endDateStr}::${storeName}`;
      return {
        Pedido: o.id,
        Fecha: new Date(o.date).toLocaleString('es-VE', { timeZone: 'America/Caracas' }),
        Comercio: storeName,
        Repartidor: o.delivery_driver_name || 'Sin asignar',
        Direccion: o.address || '',
        Estado: o.status || 'Pendiente',
        Flete_USD: m.feeUsd.toFixed(2),
        Flete_EUR: m.feeEur ? m.feeEur.toFixed(2) : '',
        Tasa_USD_Dia: m.usdRate ? m.usdRate.toFixed(2) : '',
        Tasa_EUR_Dia: m.eurRate ? m.eurRate.toFixed(2) : '',
        Flete_Bs: m.feeBs ? m.feeBs.toFixed(2) : '',
        Tasa_Congelada: m.isFrozen ? 'SI' : 'ACTUAL',
        Estado_Cobro: merchantPaidMap[paidKey] ? 'COBRADO' : 'PENDIENTE',
        Pago_Chofer_USD: isDel ? (m.feeUsd * driverPct / 100).toFixed(2) : '0.00',
        Ganancia_Agencia_USD: isDel ? (m.feeUsd * agencyPct / 100).toFixed(2) : '0.00'
      };
    });
    const ok = exportReportToCsv(rows, `reporte_${(agency?.code || 'agencia').toLowerCase()}_${range.startDateStr}.csv`);
    if (ok) toast.success('Reporte descargado con USD, EUR y Bs. por carrera.');
    else toast.error('No hay carreras en este período para exportar.');
  };

  const handleCopyClosure = () => {
    const text = [
      `📊 CIERRE CONTABLE — ${agency?.name || 'AGENCIA'}`,
      `📅 Período: ${range.label}`,
      `━━━━━━━━━━━━━━━━━━`,
      `✅ Carreras entregadas: ${metrics.deliveredCount}`,
      `🛵 En ruta: ${metrics.inRouteCount} | ⚠️ Abort./Canc.: ${metrics.abortedCount}`,
      `💰 Ingresos brutos en fletes: $${metrics.totalRevenue.toFixed(2)} USD${bcvRate ? ` (${toBs(metrics.totalRevenue)})` : ''}`,
      `👤 Total a pagar a choferes (${driverPct}%): $${metrics.driverPayout.toFixed(2)} USD${bcvRate ? ` (${toBs(metrics.driverPayout)})` : ''}`,
      `🏢 Ganancia neta agencia (${agencyPct}%): $${metrics.agencyProfit.toFixed(2)} USD${bcvRate ? ` (${toBs(metrics.agencyProfit)})` : ''}`,
      `━━━━━━━━━━━━━━━━━━`,
      `Top choferes:`,
      ...driverSettlements.slice(0, 5).map(d => `• ${d.name}: ${d.trips} carreras — Pago $${d.driverPay.toFixed(2)}`)
    ].join('\n');
    navigator.clipboard.writeText(text);
    setCopiedKey('closure');
    toast.success('Cierre del día copiado para WhatsApp / Telegram');
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const buildDriverSettlementText = (d) =>
    `Hola ${d.name}, tu liquidación en *${agency?.name}* (${range.label}):\n` +
    `• Carreras completadas: *${d.trips}*\n` +
    `• Total fletes generados: $${d.totalFee.toFixed(2)} USD\n` +
    `• Tu pago (${driverPct}%): *$${d.driverPay.toFixed(2)} USD*${bcvRate ? ` (${toBs(d.driverPay)})` : ''}\n` +
    `¡Gracias por tu trabajo!`;

  return (
    <div className="space-y-5">
      {/* Encabezado + Acciones */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <BarChart3 size={24} className="text-blue-500" />
            <span>Reportes y Contabilidad</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Carreras realizadas, ganancias totales, liquidación por chofer y cierre diario · {range.label}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyClosure}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${card}`}
          >
            {copiedKey === 'closure' ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
            <span>Copiar Cierre</span>
          </button>
          <button
            type="button"
            onClick={() => setLegalModalOpen(true)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:border-teal-500 ${card}`}
          >
            <ShieldCheck size={14} className="text-teal-600" />
            <span>Expediente Legal</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            <span>Exportar Excel</span>
          </button>
          <button
            type="button"
            onClick={load}
            className={`p-2 rounded-xl border cursor-pointer ${card}`}
            title="Refrescar datos"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Banner de Tasas BCV (USD) y Euro (EUR) para conversiones congeladas */}
      <div className={`border rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${card}`}>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
            <DollarSign size={14} className="text-emerald-500" />
            <span>Tasas de Cambio — BCV &amp; Euro</span>
          </div>
          <p className={`text-[11px] ${muted}`}>
            Cada carrera se convierte con la tasa fijada ese día para que los cobros no cambien mañana.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className={`font-bold ${muted}`}>BCV $</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={bcvRate ?? ''}
              onChange={e => setBcvRate(e.target.value ? Number(e.target.value) : null)}
              className={`w-24 px-2 py-1.5 rounded-lg border font-mono font-bold ${input}`}
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className={`font-bold ${muted}`}>EUR €</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={eurRate ?? ''}
              onChange={e => setEurRate(e.target.value ? Number(e.target.value) : null)}
              className={`w-24 px-2 py-1.5 rounded-lg border font-mono font-bold ${input}`}
            />
          </label>
          <div className={`inline-flex p-0.5 rounded-lg border ${sub}`}>
            {['USD', 'EUR'].map(cur => (
              <button
                key={cur}
                type="button"
                onClick={() => setBillingCurrency(cur)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${billingCurrency === cur ? 'bg-[#2F81F7] text-white' : muted}`}
              >
                {cur}
              </button>
            ))}
          </div>
          <button type="button" onClick={handleRefreshLiveRates} className={`px-2.5 py-1.5 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer ${sub}`} title="Consultar tasas en vivo">
            <RefreshCw size={12} /> <span>En vivo</span>
          </button>
          <button type="button" onClick={handleSaveTodayRates} disabled={savingRates} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
            {savingRates ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            <span>Fijar hoy</span>
          </button>
        </div>
      </div>

      {/* Filtros de período + reparto % */}
      <div className={`border rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${card}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                preset === p.id
                  ? 'bg-[#2F81F7] text-white'
                  : `${sub} ${muted}`
              }`}
            >
              {p.label}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto mt-1 sm:mt-0">
              <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${input}`} />
              <span className={`text-xs ${muted}`}>a</span>
              <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className={`px-2.5 py-1.5 rounded-lg border text-xs ${input}`} />
            </div>
          )}
        </div>

        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${sub}`}>
          <span className={`font-semibold ${muted}`}>Reparto:</span>
          <label className="flex items-center gap-1 font-bold">
            Chofer
            <input
              type="number"
              min="0"
              max="100"
              value={driverPct}
              onChange={e => handleChangeDriverPct(e.target.value)}
              className={`w-14 px-2 py-1 rounded-lg border text-xs font-mono text-center ${input}`}
            />
            %
          </label>
          <span className={muted}>/ Agencia <b>{agencyPct}%</b></span>
        </div>
      </div>

      {/* 5 KPIs Financieros */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Carreras Entregadas</p>
          <p className="text-2xl font-black tabular-nums mt-1">{metrics.deliveredCount}</p>
          <p className={`text-[11px] mt-0.5 ${muted}`}>{metrics.successRate}% efectividad</p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Fletes Brutos</p>
          <p className="text-2xl font-black font-mono text-blue-500 tabular-nums mt-1">${metrics.totalRevenue.toFixed(2)}</p>
          <p className={`text-[11px] font-mono mt-0.5 ${muted}`}>
            {metrics.totalBs > 0 ? fmtBs(metrics.totalBs) : (toBs(metrics.totalRevenue) || 'USD totales')}
            {metrics.totalEur > 0 ? ` · €${metrics.totalEur.toFixed(2)}` : ''}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Pago Choferes ({driverPct}%)</p>
          <p className="text-2xl font-black font-mono text-amber-500 tabular-nums mt-1">${metrics.driverPayout.toFixed(2)}</p>
          <p className={`text-[11px] font-mono mt-0.5 ${muted}`}>
            {metrics.driverPayoutBs > 0 ? fmtBs(metrics.driverPayoutBs) : (toBs(metrics.driverPayout) || 'A liquidar')}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 ${card}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Ganancia Agencia ({agencyPct}%)</p>
          <p className="text-2xl font-black font-mono text-emerald-500 tabular-nums mt-1">${metrics.agencyProfit.toFixed(2)}</p>
          <p className={`text-[11px] font-mono mt-0.5 ${muted}`}>
            {metrics.agencyProfitBs > 0 ? fmtBs(metrics.agencyProfitBs) : (toBs(metrics.agencyProfit) || 'Neto agencia')}
          </p>
        </div>

        <div className={`border rounded-2xl p-4 col-span-2 lg:col-span-1 ${card}`}>
          <p className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>Ticket Promedio</p>
          <p className="text-2xl font-black font-mono tabular-nums mt-1">${metrics.avgTicket.toFixed(2)}</p>
          <p className={`text-[11px] mt-0.5 ${muted}`}>por carrera</p>
        </div>
      </div>

      {/* Gráficos Recharts */}
      {!loading && metrics.totalOrders > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className={`border rounded-2xl p-4 lg:col-span-2 ${card}`}>
            <h2 className="text-xs font-black uppercase tracking-wider mb-3 flex items-center gap-2">
              <TrendingUp size={15} className="text-blue-500" />
              <span>Fletes y Carreras por Día</span>
            </h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGrid} />
                  <XAxis dataKey="day" tick={{ fill: chartText, fontSize: 11 }} />
                  <YAxis tick={{ fill: chartText, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#161B22' : '#FFFFFF',
                      borderColor: isDark ? '#30363D' : '#D0D7DE',
                      borderRadius: '12px',
                      fontSize: '12px'
                    }}
                  />
                  <Bar dataKey="carreras" name="Carreras" fill="#2F81F7" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="fletes" name="Fletes ($)" fill="#3FB950" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`border rounded-2xl p-4 ${card}`}>
            <h2 className="text-xs font-black uppercase tracking-wider mb-3">Distribución por Estado</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusPieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
                    {statusPieData.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Sub-pestañas contables */}
      <div className={`border rounded-2xl overflow-hidden ${card}`}>
        <div className={`p-2 border-b flex flex-wrap items-center justify-between gap-2 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div className="flex flex-wrap gap-1">
            {[
              { id: 'drivers', label: 'Por Repartidor', icon: Users },
              { id: 'merchants', label: 'Por Comercio', icon: Store },
              { id: 'ledger', label: 'Libro Detallado', icon: FileText }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  subTab === id ? 'bg-[#2F81F7] text-white' : `${muted}`
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {subTab === 'ledger' && (
            <div className="relative w-full sm:w-64">
              <Search size={14} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
              <input
                type="text"
                placeholder="Buscar #ID, chofer o tienda..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs ${input}`}
              />
            </div>
          )}
        </div>

        <div className="p-4">
          {loading ? (
            <div className="py-12 text-center"><Loader2 size={26} className="animate-spin mx-auto text-blue-500" /></div>
          ) : subTab === 'drivers' ? (
            driverSettlements.length === 0 ? (
              <p className={`py-10 text-center text-sm ${muted}`}>No hay carreras entregadas en este período para liquidar.</p>
            ) : (
              <div className="space-y-2.5">
                {driverSettlements.map(d => {
                  const waText = buildDriverSettlementText(d);
                  const waUrl = formatWhatsAppUrl(d.phone, waText);
                  return (
                    <div key={d.key} className={`border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${sub}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          d.vehicleType === 'car' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-blue-500/15 text-blue-500'
                        }`}>
                          {d.vehicleType === 'car' ? <Car size={18} /> : <Bike size={18} />}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{d.name}</p>
                          <p className={`text-xs ${muted}`}>
                            {d.trips} {d.trips === 1 ? 'carrera' : 'carreras'} · Generado: <span className="font-mono">${d.totalFee.toFixed(2)}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-left sm:text-right">
                          <p className="text-xs font-mono font-black text-amber-500">Pago: ${d.driverPay.toFixed(2)}</p>
                          <p className={`text-[11px] font-mono ${muted}`}>Agencia: ${d.agencyKeep.toFixed(2)}</p>
                        </div>
                        {waUrl ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle size={13} /> WhatsApp
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(waText);
                              setCopiedKey(d.key);
                              toast.success('Resumen de liquidación copiado');
                              setTimeout(() => setCopiedKey(null), 2000);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${card}`}
                          >
                            {copiedKey === d.key ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                            <span>Copiar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : subTab === 'merchants' ? (
            merchantSummary.length === 0 ? (
              <p className={`py-10 text-center text-sm ${muted}`}>Sin despachos completados por comercios en este período.</p>
            ) : (
              <div className="space-y-2.5">
                {merchantSummary.map((m, idx) => {
                  const paidKey = `${range.startDateStr}_${range.endDateStr}::${m.name}`;
                  const isPaid = Boolean(merchantPaidMap[paidKey]);
                  const msg = [
                    `Hola *${m.name}*, resumen de envíos con *${agency?.name}* (${range.label}):`,
                    `• Carreras entregadas: *${m.trips}*`,
                    `• Total USD: *$${m.totalUsd.toFixed(2)}*`,
                    ...(m.totalEur > 0 ? [`• Total EUR: *€${m.totalEur.toFixed(2)}*`] : []),
                    ...(m.totalBs > 0 ? [`• Total en Bolívares (tasa del día): *${fmtBs(m.totalBs)}*`] : []),
                    `Estado: ${isPaid ? '✅ COBRADO' : '⏳ PENDIENTE'}`
                  ].join('\n');
                  return (
                    <div key={m.name} className={`border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${sub}`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`text-xs font-mono font-bold w-6 shrink-0 ${muted}`}>#{idx + 1}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm truncate">{m.name}</span>
                            <button
                              type="button"
                              onClick={() => handleToggleMerchantPaid(m.name)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                                isPaid
                                  ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                              }`}
                            >
                              {isPaid ? 'Cobrado ✓' : 'Pendiente'}
                            </button>
                          </div>
                          <p className={`text-[11px] ${muted}`}><b>{m.trips}</b> carreras entregadas</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-left sm:text-right font-mono">
                          <div className="text-xs font-black text-emerald-500">
                            ${m.totalUsd.toFixed(2)} {m.totalEur > 0 ? <span className={muted}>· €{m.totalEur.toFixed(2)}</span> : null}
                          </div>
                          {m.totalBs > 0 && (
                            <div className="text-[11px] font-bold text-blue-500">{fmtBs(m.totalBs)}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(msg);
                            setCopiedKey(paidKey);
                            toast.success('Estado de cuenta copiado para WhatsApp.');
                            setTimeout(() => setCopiedKey(null), 2000);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${card}`}
                        >
                          {copiedKey === paidKey ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                          <span>Cobrar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredLedger.length === 0 ? (
            <p className={`py-10 text-center text-sm ${muted}`}>No se encontraron carreras en este período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className={`border-b text-[11px] font-bold uppercase tracking-wider ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
                    <th className="py-2.5 px-3">Pedido</th>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Comercio</th>
                    <th className="py-2.5 px-3">Repartidor</th>
                    <th className="py-2.5 px-3">Estado</th>
                    <th className="py-2.5 px-3 text-right">USD / EUR</th>
                    <th className="py-2.5 px-3 text-right">Bolívares (Bs.)</th>
                    <th className="py-2.5 px-3 text-right">Tasa día</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.map(o => {
                    const m = computeOrderMoney(o);
                    const isDel = o.status === 'Entregado' || o.delivery_telegram_status === 'delivered';
                    return (
                      <tr key={o.id} className={`border-b text-xs ${isDark ? 'border-[#262C36]' : 'border-[#E5E9F0]'}`}>
                        <td className="py-3 px-3 font-mono font-bold">#{o.id}</td>
                        <td className={`py-3 px-3 ${muted}`}>{new Date(o.date).toLocaleString('es-VE', { timeZone: 'America/Caracas' })}</td>
                        <td className="py-3 px-3 font-medium">{o.pickup_store_name || wsMap[o.workspace_id] || 'Comercio'}</td>
                        <td className="py-3 px-3">{o.delivery_driver_name || 'Sin asignar'}</td>
                        <td className="py-3 px-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isDel ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'
                          }`}>
                            {isDel && <CheckCircle2 size={10} />}
                            {o.status || 'Pendiente'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          ${m.feeUsd.toFixed(2)}
                          {m.feeEur > 0 && <div className={`text-[10px] ${muted}`}>€{m.feeEur.toFixed(2)}</div>}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-blue-500">
                          {m.feeBs > 0 ? fmtBs(m.feeBs) : '—'}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono text-[10px] ${muted}`}>
                          <span className="inline-flex items-center gap-1 justify-end" title={m.isFrozen ? `Tasa fijada (${m.dateKey})` : 'Tasa actual'}>
                            {m.isFrozen && <Lock size={10} className="text-emerald-500" />}
                            {m.usdRate > 0 ? `${m.usdRate.toFixed(2)}` : '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <AgencyLegalExportModal
        open={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
        agency={agency}
        selectedMonth={getVzlaDateKey().slice(0, 7)}
        isDark={isDark}
      />
    </div>
  );
}

