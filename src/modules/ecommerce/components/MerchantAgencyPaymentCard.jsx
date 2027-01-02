import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck, Building2, Copy, Check, Send, Loader2, CheckCircle2,
  Clock, AlertTriangle, CreditCard, Calendar
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchAgencyReportOrders,
  getAgencyRatesConfig,
  getVzlaDateKey
} from '../../agency/services/agencyService';
import {
  normalizeBusinessModelConfig,
  computeCutoffWindow
} from '../../agency/services/agencyBusinessModels';
import {
  normalizeTaxConfig,
  buildTripLedgerEntries,
  buildMerchantBillingSummary,
  fmtUsd,
  fmtBs
} from '../../agency/services/agencyFinanceMath';
import {
  normalizePaymentRemindersConfig,
  makeCutoffPaidKey,
  submitMerchantAgencyPayment
} from '../../agency/services/paymentRemindersService';

export default function MerchantAgencyPaymentCard({ fallbackBcvRate = 0 }) {
  const workspaceId = typeof window !== 'undefined' ? localStorage.getItem('activeWorkspace') : null;
  const todayKey = getVzlaDateKey();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const [workspaceName, setWorkspaceName] = useState('Mi Comercio');
  const [agency, setAgency] = useState(null);
  const [orders, setOrders] = useState([]);

  const [method, setMethod] = useState('Pago Móvil');
  const [bankOrigin, setBankOrigin] = useState('0102 - Banco de Venezuela');
  const [reference, setReference] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayKey);
  const [note, setNote] = useState('');

  const loadData = async () => {
    if (!workspaceId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data: ws } = await supabase
        .from('workspaces')
        .select('id, name, default_agency_id')
        .eq('id', workspaceId)
        .maybeSingle();
      if (ws?.name) setWorkspaceName(ws.name);
      if (!ws?.default_agency_id) {
        setAgency(null);
        setLoading(false);
        return;
      }
      const { data: ag } = await supabase
        .from('delivery_agencies')
        .select('id, name, code, city, moto_base_fee, working_hours')
        .eq('id', ws.default_agency_id)
        .maybeSingle();
      setAgency(ag || null);
      if (ag?.id) {
        const bm = normalizeBusinessModelConfig(ag.working_hours?.business_model);
        const win = computeCutoffWindow(bm, todayKey, 0);
        const startIso = new Date(`${win.startDate}T00:00:00-04:00`).toISOString();
        const endIso = new Date(`${win.endDate}T23:59:59.999-04:00`).toISOString();
        const rep = await fetchAgencyReportOrders(ag.id, startIso, endIso);
        setOrders((rep.orders || []).filter(o => o.workspace_id === workspaceId));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const remindersCfg = useMemo(
    () => normalizePaymentRemindersConfig(agency?.working_hours?.payment_reminders),
    [agency?.working_hours?.payment_reminders]
  );
  const pInfo = remindersCfg.payment_info || {};
  const businessModel = useMemo(
    () => normalizeBusinessModelConfig(agency?.working_hours?.business_model),
    [agency?.working_hours?.business_model]
  );
  const cutoffWindow = useMemo(
    () => computeCutoffWindow(businessModel, todayKey, 0),
    [businessModel, todayKey]
  );
  const rates = useMemo(() => getAgencyRatesConfig(agency), [agency?.working_hours?.exchange_rates]);
  const usdRate = rates.bcv_usd || fallbackBcvRate || 0;

  const billingSummary = useMemo(() => {
    if (!agency) return null;
    const delivered = orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
    const rawTax = normalizeTaxConfig(agency.working_hours?.finance?.tax_config);
    const effTax = agency.working_hours?.business_model?.fiscal_model
      ? { ...rawTax, billing_model: agency.working_hours.business_model.fiscal_model }
      : rawTax;
    const ledger = buildTripLedgerEntries({
      deliveredOrders: delivered,
      wsMap: { [workspaceId]: workspaceName },
      wsRifMap: {},
      fallbackFee: Number(agency.moto_base_fee || 2),
      agencyPct: 100 - businessModel.driver_pct,
      usdRate,
      taxConfig: effTax,
      selectedMonth: cutoffWindow.startDate.slice(0, 7)
    });
    const list = buildMerchantBillingSummary(ledger.entries);
    return list[0] || { tripsCount: 0, netCollectUsd: 0, netCollectBs: 0, grossFreightUsd: 0, grossFreightBs: 0 };
  }, [agency, orders, workspaceId, workspaceName, businessModel.driver_pct, usdRate, cutoffWindow.startDate]);

  const cutoffKey = makeCutoffPaidKey(workspaceId, cutoffWindow.startDate, cutoffWindow.endDate);
  const isCutoffPaid = Boolean(remindersCfg.paid_cutoffs?.[cutoffKey]);
  const myReportedPayments = useMemo(
    () => (remindersCfg.incoming_payments || []).filter(p => p.workspace_id === workspaceId),
    [remindersCfg.incoming_payments, workspaceId]
  );

  const hasAgencyPaymentData = Boolean(
    pInfo.pago_movil_bank || pInfo.pago_movil_phone || pInfo.transfer_account || pInfo.zelle || pInfo.binance_usdt
  );

  const copy = (value, label) => {
    if (!value) return;
    navigator.clipboard?.writeText(String(value));
    setCopiedField(label);
    toast.success(`${label} copiado`);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agency?.id) return;
    if (!reference.trim() && method !== 'Efectivo USD') {
      return toast.error('Ingresa el número de referencia del pago.');
    }
    const isBsMethod = method === 'Pago Móvil' || method === 'Transferencia Bs.';
    const rawAmt = Number(amountInput) || (isBsMethod ? (billingSummary?.netCollectBs || 0) : (billingSummary?.netCollectUsd || 0));
    if (!(rawAmt > 0)) {
      return toast.error('Ingresa un monto válido mayor a 0.');
    }
    const amountBs = isBsMethod ? rawAmt : (usdRate > 0 ? rawAmt * usdRate : 0);
    const amountUsd = isBsMethod ? (usdRate > 0 ? rawAmt / usdRate : 0) : rawAmt;

    setSubmitting(true);
    try {
      await submitMerchantAgencyPayment({
        agencyId: agency.id,
        workspaceId,
        merchantName: workspaceName,
        cutoffKey,
        cutoffLabel: cutoffWindow.label,
        method,
        bankOrigin,
        reference,
        amountUsd: Number(amountUsd.toFixed(2)),
        amountBs: Number(amountBs.toFixed(2)),
        paymentDate,
        note
      });
      setReference('');
      setAmountInput('');
      setNote('');
      toast.success(`Pago enviado directamente al panel administrativo de ${agency.name}.`);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'No se pudo reportar el pago.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center">
        <Loader2 size={24} className="animate-spin mx-auto text-blue-600" />
        <p className="text-xs text-slate-500 mt-2">Cargando datos de pago de tu agencia de delivery...</p>
      </div>
    );
  }

  if (!agency) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-dashed border-slate-300 dark:border-zinc-700 rounded-3xl p-8 text-center space-y-2">
        <Truck size={28} className="mx-auto text-slate-400" />
        <p className="font-bold text-sm text-slate-800 dark:text-white">Aún no tienes una agencia de delivery afiliada</p>
        <p className="text-xs text-slate-500">
          Ve a <b>Logística &amp; Delivery</b> y selecciona tu agencia para ver sus datos de Pago Móvil y reportar tus cortes aquí.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabecera de la agencia afiliada y saldo del corte */}
      <div className="bg-gradient-to-r from-blue-600 via-blue-600 to-teal-600 rounded-3xl p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black uppercase tracking-wider">
              Agencia de Delivery Afiliada
            </span>
            <h2 className="text-xl font-black mt-1.5">{agency.name}</h2>
            <p className="text-xs opacity-90 flex items-center gap-1.5 mt-0.5">
              <Calendar size={12} /> {cutoffWindow.label}
            </p>
          </div>
          <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-3.5 text-right min-w-[160px]">
            <span className="block text-[10px] font-bold uppercase opacity-90">
              {isCutoffPaid ? 'Corte Pagado' : 'Saldo del Corte'}
            </span>
            <span className="font-mono font-black text-2xl">
              {fmtUsd(billingSummary?.netCollectUsd || 0)}
            </span>
            <span className="block font-mono text-[11px] opacity-90">
              {usdRate > 0 ? fmtBs(billingSummary?.netCollectBs || (billingSummary?.netCollectUsd || 0) * usdRate) : 'BCV'}
              {' · '}{billingSummary?.tripsCount || 0} viaje(s)
            </span>
          </div>
        </div>
      </div>

      {/* 1. Datos de Pago Móvil / Bancarios de la Agencia */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2 text-slate-900 dark:text-white">
              <Building2 size={18} className="text-emerald-600" /> 1. Datos de Pago Móvil de {agency.name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Paga tus cortes de delivery directamente a tu agencia. Al reportar aquí, llegará automáticamente a su panel administrativo.
            </p>
          </div>
          {isCutoffPaid && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase flex items-center gap-1">
              <CheckCircle2 size={12} /> Al día
            </span>
          )}
        </div>

        {!hasAgencyPaymentData ? (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
            Esta agencia aún no ha cargado sus datos de Pago Móvil en <b>Canal de Comunicación → Recordatorios a Comercios</b>. Igual puedes reportar tu pago abajo si ya tienes sus datos.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {(pInfo.pago_movil_bank || pInfo.pago_movil_phone || pInfo.pago_movil_id) && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-emerald-600 block">Pago Móvil</span>
                {pInfo.pago_movil_bank && <p className="font-bold">{pInfo.pago_movil_bank}</p>}
                {pInfo.pago_movil_phone && (
                  <button type="button" onClick={() => copy(pInfo.pago_movil_phone, 'Teléfono PM')} className="font-mono font-black flex items-center gap-1.5 text-slate-900 dark:text-white cursor-pointer">
                    {pInfo.pago_movil_phone} {copiedField === 'Teléfono PM' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-400" />}
                  </button>
                )}
                {pInfo.pago_movil_id && (
                  <button type="button" onClick={() => copy(pInfo.pago_movil_id, 'CI/RIF PM')} className="font-mono flex items-center gap-1.5 text-slate-600 dark:text-zinc-300 cursor-pointer">
                    {pInfo.pago_movil_id} {copiedField === 'CI/RIF PM' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} className="text-slate-400" />}
                  </button>
                )}
              </div>
            )}

            {(pInfo.transfer_bank || pInfo.transfer_account) && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-blue-600 block">Transferencia Bs.</span>
                {pInfo.transfer_bank && <p className="font-bold">{pInfo.transfer_bank}</p>}
                {pInfo.transfer_account && (
                  <button type="button" onClick={() => copy(pInfo.transfer_account, 'Cuenta')} className="font-mono text-[11px] font-bold flex items-center gap-1.5 break-all cursor-pointer">
                    {pInfo.transfer_account} {copiedField === 'Cuenta' ? <Check size={12} className="text-emerald-500 shrink-0" /> : <Copy size={12} className="text-slate-400 shrink-0" />}
                  </button>
                )}
                {pInfo.transfer_holder && <p className="text-[11px] text-slate-500">{pInfo.transfer_holder}</p>}
              </div>
            )}

            {(pInfo.zelle || pInfo.binance_usdt || pInfo.cash_note) && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-violet-600 block">Divisas / Otros</span>
                {pInfo.zelle && (
                  <button type="button" onClick={() => copy(pInfo.zelle, 'Zelle')} className="font-mono text-[11px] flex items-center gap-1.5 cursor-pointer">
                    <span><b>Zelle:</b> {pInfo.zelle}</span> <Copy size={11} className="text-slate-400" />
                  </button>
                )}
                {pInfo.binance_usdt && (
                  <button type="button" onClick={() => copy(pInfo.binance_usdt, 'Binance')} className="font-mono text-[11px] flex items-center gap-1.5 cursor-pointer">
                    <span><b>USDT:</b> {pInfo.binance_usdt}</span> <Copy size={11} className="text-slate-400" />
                  </button>
                )}
                {pInfo.cash_note && <p className="text-[11px] text-slate-500"><b>Efectivo:</b> {pInfo.cash_note}</p>}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Reportar Pago hacia la Agencia */}
      <form onSubmit={handleSubmit} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 space-y-4">
        <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2 text-slate-900 dark:text-white">
          <CreditCard size={18} className="text-blue-600" /> 2. Reportar Pago a {agency.name}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Método</span>
            <select value={method} onChange={e => setMethod(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800">
              <option>Pago Móvil</option>
              <option>Transferencia Bs.</option>
              <option>Zelle</option>
              <option>Binance USDT</option>
              <option>Efectivo USD</option>
            </select>
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Banco Emisor</span>
            <input type="text" value={bankOrigin} onChange={e => setBankOrigin(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800" />
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">N° Referencia</span>
            <input type="text" placeholder="Ej. 00458921" value={reference} onChange={e => setReference(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono" />
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Monto ({method === 'Pago Móvil' || method === 'Transferencia Bs.' ? 'Bs.' : 'USD'})
            </span>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder={method === 'Pago Móvil' || method === 'Transferencia Bs.' ? String((billingSummary?.netCollectBs || 0).toFixed(2)) : String((billingSummary?.netCollectUsd || 0).toFixed(2))}
              value={amountInput}
              onChange={e => setAmountInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono"
            />
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Fecha del Pago</span>
            <input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 font-mono" />
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Nota opcional</span>
            <input type="text" placeholder="Ej. Pago corte semanal" value={note} onChange={e => setNote(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800" />
          </label>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          <span>Reportar Pago a la Agencia</span>
        </button>
      </form>

      {/* 3. Historial de pagos enviados a la agencia */}
      {myReportedPayments.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 space-y-3">
          <h3 className="font-black text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-300">
            Mis Pagos Reportados a {agency.name} ({myReportedPayments.length})
          </h3>
          <div className="space-y-2">
            {myReportedPayments.slice(0, 10).map(p => (
              <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold">{p.method} · Ref. <span className="font-mono">{p.reference || '—'}</span></p>
                  <p className="text-[11px] text-slate-500">{p.payment_date} · {p.cutoff_label}</p>
                  {p.reject_reason && <p className="text-[11px] text-amber-700">Motivo: {p.reject_reason}</p>}
                </div>
                <div className="text-right font-mono">
                  <div className="font-black">{fmtUsd(p.amount_usd)}</div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    p.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-700'
                      : p.status === 'rejected'
                        ? 'bg-orange-100 text-orange-700'
                        : 'bg-amber-100 text-amber-700'
                  }`}>
                    {p.status === 'approved' ? <CheckCircle2 size={10} /> : p.status === 'rejected' ? <AlertTriangle size={10} /> : <Clock size={10} />}
                    {p.status === 'approved' ? 'Aprobado' : p.status === 'rejected' ? 'Rechazado' : 'En revisión'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
