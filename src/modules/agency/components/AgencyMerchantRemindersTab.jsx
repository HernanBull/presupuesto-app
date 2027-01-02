import React, { useState, useEffect, useMemo } from 'react';
import {
  BellRing, MessageCircle, Mail, Send, CheckCircle2, Clock, AlertTriangle,
  Save, Loader2, ShieldCheck, CreditCard, FileText, Users, RotateCcw, Store
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchAgencyReportOrders,
  getAgencyRatesConfig,
  getVzlaDateKey,
  saveAgencyWorkingHoursPatch
} from '../services/agencyService';
import {
  normalizeBusinessModelConfig,
  computeCutoffWindow
} from '../services/agencyBusinessModels';
import {
  normalizeTaxConfig,
  buildTripLedgerEntries,
  buildMerchantBillingSummary,
  fmtUsd,
  fmtBs
} from '../services/agencyFinanceMath';
import {
  REMINDER_VARIABLES,
  REMINDER_STAGES,
  DEFAULT_REMINDER_TEMPLATES,
  normalizePaymentRemindersConfig,
  buildWhatsAppReminderUrl,
  formatPaymentDetailsText,
  renderReminderTemplate,
  computeReminderStage,
  makeCutoffPaidKey,
  hasReminderBeenSent,
  appendReminderLog,
  sendMerchantReminderViaEdge
} from '../services/paymentRemindersService';

export default function AgencyMerchantRemindersTab({ agency, onAgencyUpdated, isDark }) {
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const todayKey = getVzlaDateKey();
  const [config, setConfig] = useState(() =>
    normalizePaymentRemindersConfig(agency?.working_hours?.payment_reminders)
  );
  const [activeTemplate, setActiveTemplate] = useState('before_due');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyMerchantId, setBusyMerchantId] = useState('');
  const [merchants, setMerchants] = useState([]);
  const [orders, setOrders] = useState([]);
  const [channelStatus, setChannelStatus] = useState({ emailReady: false, whatsappCloudReady: false, telegramReady: false });

  const businessModel = useMemo(
    () => normalizeBusinessModelConfig(agency?.working_hours?.business_model),
    [agency?.working_hours?.business_model]
  );
  const taxConfig = useMemo(() => {
    const raw = normalizeTaxConfig(agency?.working_hours?.finance?.tax_config);
    return agency?.working_hours?.business_model?.fiscal_model
      ? { ...raw, billing_model: agency.working_hours.business_model.fiscal_model }
      : raw;
  }, [agency?.working_hours?.finance?.tax_config, agency?.working_hours?.business_model]);

  const cutoffWindow = useMemo(
    () => computeCutoffWindow(businessModel, todayKey, 0),
    [businessModel, todayKey]
  );
  const rates = useMemo(() => getAgencyRatesConfig(agency), [agency?.working_hours?.exchange_rates]);
  const usdRate = rates.bcv_usd || 0;
  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);
  const agencyPct = 100 - businessModel.driver_pct;

  useEffect(() => {
    if (!agency?.id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const startIso = new Date(`${cutoffWindow.startDate}T00:00:00-04:00`).toISOString();
        const endIso = new Date(`${cutoffWindow.endDate}T23:59:59.999-04:00`).toISOString();
        const [wsRes, rep, stRes] = await Promise.all([
          supabase.from('workspaces').select('id, name, config, default_agency_id').eq('default_agency_id', agency.id),
          fetchAgencyReportOrders(agency.id, startIso, endIso),
          sendMerchantReminderViaEdge({ mode: 'status' }).catch(() => null)
        ]);
        if (cancelled) return;
        setMerchants(Array.isArray(wsRes.data) ? wsRes.data : []);
        setOrders(rep.orders || []);
        if (stRes?.success) setChannelStatus(stRes);
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [agency?.id, cutoffWindow.startDate, cutoffWindow.endDate]);

  const deliveredOrders = useMemo(
    () => orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered'),
    [orders]
  );

  const wsMap = useMemo(() => {
    const m = {};
    merchants.forEach(w => { m[w.id] = w.name; });
    return m;
  }, [merchants]);

  const wsRifMap = useMemo(() => {
    const m = {};
    merchants.forEach(w => {
      const cfg = typeof w.config === 'object' && w.config ? w.config : {};
      const rif = String(cfg.rif || cfg.taxId || '').trim().toUpperCase();
      if (rif) m[w.id] = rif;
    });
    return m;
  }, [merchants]);

  const tripLedger = useMemo(
    () => buildTripLedgerEntries({
      deliveredOrders,
      wsMap,
      wsRifMap,
      fallbackFee,
      agencyPct,
      usdRate,
      taxConfig,
      selectedMonth: cutoffWindow.startDate.slice(0, 7)
    }),
    [deliveredOrders, wsMap, wsRifMap, fallbackFee, agencyPct, usdRate, taxConfig, cutoffWindow.startDate]
  );

  const billingByMerchant = useMemo(() => {
    const summary = buildMerchantBillingSummary(tripLedger.entries);
    const map = {};
    summary.forEach(s => { map[s.merchantId] = s; });
    return map;
  }, [tripLedger.entries]);

  const datosPagoText = useMemo(() => formatPaymentDetailsText(config.payment_info), [config.payment_info]);

  const queueRows = useMemo(() => {
    return merchants.map(ws => {
      const bill = billingByMerchant[ws.id] || {
        merchantId: ws.id,
        merchantName: ws.name,
        tripsCount: 0,
        netCollectUsd: 0,
        netCollectBs: 0
      };
      const contact = config.merchant_contacts[ws.id] || {
        whatsapp: '',
        email: '',
        telegram_chat_id: '',
        opt_in: true,
        paused: false
      };
      const cutoffKey = makeCutoffPaidKey(ws.id, cutoffWindow.startDate, cutoffWindow.endDate);
      const isPaid = Boolean(config.paid_cutoffs[cutoffKey]);
      const stageInfo = computeReminderStage(cutoffWindow.payDate, todayKey, config.days_before, isPaid);
      const tplStage = stageInfo.stage === 'paid' ? 'payment_received' : (stageInfo.stage === 'upcoming' ? 'before_due' : stageInfo.stage);
      const vars = {
        comercio: ws.name,
        agencia: agency?.name || 'Agencia Delivery',
        viajes: bill.tripsCount,
        corte: `${cutoffWindow.startDate} al ${cutoffWindow.endDate}`,
        fecha_pago: cutoffWindow.payDate,
        monto_usd: fmtUsd(bill.netCollectUsd),
        monto_bs: fmtBs(bill.netCollectBs || bill.netCollectUsd * usdRate),
        tasa_bcv: usdRate > 0 ? usdRate.toFixed(2) : '—',
        datos_pago: datosPagoText
      };
      const messageText = renderReminderTemplate(config.templates[tplStage], vars);
      const subjectMeta = REMINDER_STAGES.find(s => s.id === tplStage);
      const subjectText = renderReminderTemplate(subjectMeta?.subject || 'Recordatorio de pago', vars);
      const sentWa = hasReminderBeenSent(config.reminder_log, ws.id, cutoffKey, tplStage, 'whatsapp_1click');
      const sentEmail = hasReminderBeenSent(config.reminder_log, ws.id, cutoffKey, tplStage, 'email');
      const sentTg = hasReminderBeenSent(config.reminder_log, ws.id, cutoffKey, tplStage, 'telegram');
      return { ws, bill, contact, cutoffKey, isPaid, stageInfo, tplStage, messageText, subjectText, sentWa, sentEmail, sentTg };
    });
  }, [merchants, billingByMerchant, config, cutoffWindow, todayKey, agency?.name, usdRate, datosPagoText]);

  const persistConfig = async (nextCfg, successMsg = null) => {
    if (!agency?.id) return false;
    setSaving(true);
    try {
      const clean = normalizePaymentRemindersConfig(nextCfg);
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        payment_reminders: {
          ...clean,
          updated_at: new Date().toISOString()
        }
      });
      setConfig(clean);
      if (onAgencyUpdated) onAgencyUpdated(updated);
      if (successMsg) toast.success(successMsg);
      return true;
    } catch {
      toast.error('Error guardando configuración de recordatorios.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const updateContact = (wsId, patch) => {
    setConfig(prev => ({
      ...prev,
      merchant_contacts: {
        ...prev.merchant_contacts,
        [wsId]: {
          whatsapp: '',
          email: '',
          telegram_chat_id: '',
          opt_in: true,
          paused: false,
          ...(prev.merchant_contacts[wsId] || {}),
          ...patch
        }
      }
    }));
  };

  const handleOpenWhatsApp = async (row) => {
    if (!row.contact.whatsapp) {
      return toast.error(`Agrega primero el número de WhatsApp de ${row.ws.name}.`);
    }
    const url = buildWhatsAppReminderUrl(row.contact.whatsapp, row.messageText);
    if (!url) return toast.error('Número de WhatsApp inválido.');
    window.open(url, '_blank', 'noopener,noreferrer');

    const nextCfg = {
      ...config,
      reminder_log: appendReminderLog(config.reminder_log, {
        merchant_id: row.ws.id,
        merchant_name: row.ws.name,
        cutoff_key: row.cutoffKey,
        stage: row.tplStage,
        channel: 'whatsapp_1click'
      })
    };
    await persistConfig(nextCfg, `WhatsApp abierto para ${row.ws.name} (envío humano seguro, 0% baneo).`);
  };

  const handleSendEdge = async (row, channel) => {
    if (channel === 'email' && !row.contact.email) {
      return toast.error(`Agrega primero el correo de pagos de ${row.ws.name}.`);
    }
    if (channel === 'telegram' && !row.contact.telegram_chat_id) {
      return toast.error(`Agrega primero el Telegram ID de ${row.ws.name}.`);
    }
    setBusyMerchantId(`${row.ws.id}-${channel}`);
    try {
      await sendMerchantReminderViaEdge({
        mode: 'send_one',
        agencyId: agency.id,
        agencyName: agency.name,
        merchantName: row.ws.name,
        channels: [channel],
        email: row.contact.email,
        telegramChatId: row.contact.telegram_chat_id,
        whatsappPhone: row.contact.whatsapp,
        optIn: Boolean(row.contact.opt_in),
        subject: row.subjectText,
        messageText: row.messageText,
        amountUsd: fmtUsd(row.bill.netCollectUsd),
        amountBs: fmtBs(row.bill.netCollectBs || row.bill.netCollectUsd * usdRate),
        payDate: cutoffWindow.payDate,
        cutoffLabel: `${cutoffWindow.startDate} al ${cutoffWindow.endDate}`
      });
      const nextCfg = {
        ...config,
        reminder_log: appendReminderLog(config.reminder_log, {
          merchant_id: row.ws.id,
          merchant_name: row.ws.name,
          cutoff_key: row.cutoffKey,
          stage: row.tplStage,
          channel
        })
      };
      await persistConfig(nextCfg, `Recordatorio enviado por ${channel === 'email' ? 'correo' : 'Telegram'} a ${row.ws.name}.`);
    } catch (e) {
      toast.error(e.message || `No se pudo enviar por ${channel}.`);
    } finally {
      setBusyMerchantId('');
    }
  };

  const handleTogglePaid = async (row) => {
    const nextPaid = { ...config.paid_cutoffs };
    if (row.isPaid) {
      delete nextPaid[row.cutoffKey];
      await persistConfig({ ...config, paid_cutoffs: nextPaid }, `${row.ws.name} marcado como pendiente.`);
    } else {
      nextPaid[row.cutoffKey] = {
        paid_at: new Date().toISOString(),
        amount_usd: Number(row.bill.netCollectUsd || 0)
      };
      await persistConfig({ ...config, paid_cutoffs: nextPaid }, `✓ Corte de ${row.ws.name} marcado como Pagado.`);
    }
  };

  const handleApproveIncomingPayment = async (pay) => {
    const nextIncoming = (config.incoming_payments || []).map(p =>
      p.id === pay.id ? { ...p, status: 'approved', reviewed_at: new Date().toISOString() } : p
    );
    const nextPaid = { ...config.paid_cutoffs };
    if (pay.cutoff_key) {
      nextPaid[pay.cutoff_key] = {
        paid_at: new Date().toISOString(),
        amount_usd: Number(pay.amount_usd) || 0,
        reference: pay.reference || ''
      };
    }
    await persistConfig(
      { ...config, incoming_payments: nextIncoming, paid_cutoffs: nextPaid },
      `✓ Pago de ${pay.merchant_name} aprobado y corte marcado como Pagado.`
    );
  };

  const handleRejectIncomingPayment = async (pay) => {
    const reason = window.prompt('Motivo del rechazo (opcional, visible para el comercio):', '') || '';
    const nextIncoming = (config.incoming_payments || []).map(p =>
      p.id === pay.id ? { ...p, status: 'rejected', reject_reason: reason.trim(), reviewed_at: new Date().toISOString() } : p
    );
    await persistConfig(
      { ...config, incoming_payments: nextIncoming },
      `Pago de ${pay.merchant_name} marcado como rechazado.`
    );
  };

  const pendingIncomingCount = (config.incoming_payments || []).filter(p => p.status === 'pending').length;

  const previewText = useMemo(() => {
    const first = queueRows[0];
    return renderReminderTemplate(config.templates[activeTemplate], {
      comercio: first?.ws?.name || 'Bodegon',
      agencia: agency?.name || 'Repartidores Cagua',
      viajes: first?.bill?.tripsCount || 3,
      corte: `${cutoffWindow.startDate} al ${cutoffWindow.endDate}`,
      fecha_pago: cutoffWindow.payDate,
      monto_usd: fmtUsd(first?.bill?.netCollectUsd || 7.46),
      monto_bs: fmtBs((first?.bill?.netCollectUsd || 7.46) * (usdRate || 950.77)),
      tasa_bcv: usdRate > 0 ? usdRate.toFixed(2) : '950.77',
      datos_pago: datosPagoText
    });
  }, [config.templates, activeTemplate, queueRows, agency?.name, cutoffWindow, usdRate, datosPagoText]);

  const insertVariable = (token) => {
    setConfig(prev => ({
      ...prev,
      templates: {
        ...prev.templates,
        [activeTemplate]: `${prev.templates[activeTemplate] || ''}${token}`
      }
    }));
  };

  return (
    <div className="space-y-4">
      {/* Banner Anti-Baneo y Estado de Canales */}
      <div className={`border rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${card}`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={17} className="text-emerald-500" /> Recordatorios Seguros (Anti-Baneo WhatsApp)
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
              0% riesgo de baneo
            </span>
          </div>
          <p className={`text-xs ${muted}`}>
            Corte activo: <b className="font-mono">{cutoffWindow.label}</b>. Usamos <b>WhatsApp 1-Clic</b> (humano, sin bots piratas), <b>Correo automático (Resend)</b> y <b>Telegram oficial</b>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold shrink-0">
          <span className={`px-2.5 py-1 rounded-lg border ${channelStatus.emailReady ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' : `${sub} ${muted}`}`}>
            Correo Resend: {channelStatus.emailReady ? 'Listo' : 'Configurar clave'}
          </span>
          <span className={`px-2.5 py-1 rounded-lg border ${channelStatus.whatsappCloudReady ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' : `${sub} ${muted}`}`}>
            Meta Cloud API: {channelStatus.whatsappCloudReady ? 'Conectada' : 'Opcional (off)'}
          </span>
          <button
            type="button"
            onClick={() => persistConfig(config, 'Configuración de recordatorios guardada.')}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>Guardar Todo</span>
          </button>
        </div>
      </div>

      {/* 0. Bandeja de Pagos Reportados por Comercios desde su panel Facturación */}
      {(config.incoming_payments || []).length > 0 && (
        <div className={`border-2 border-blue-500/35 rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <CreditCard size={16} className="text-blue-500" />
              Pagos Reportados por Comercios ({pendingIncomingCount} pendiente{pendingIncomingCount === 1 ? '' : 's'})
            </h3>
            <span className={`text-[11px] ${muted}`}>Capturados automáticamente desde Facturación del comercio</span>
          </div>
          <div className="space-y-2">
            {(config.incoming_payments || []).slice(0, 15).map(pay => (
              <div key={pay.id} className={`border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${sub}`}>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black">{pay.merchant_name}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase ${
                      pay.status === 'approved'
                        ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                        : pay.status === 'rejected'
                          ? 'bg-orange-500/15 text-orange-600 border-orange-500/30'
                          : 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                    }`}>
                      {pay.status === 'approved' ? 'Aprobado' : pay.status === 'rejected' ? 'Rechazado' : 'Pendiente'}
                    </span>
                  </div>
                  <p className={`text-[11px] font-mono ${muted}`}>
                    {pay.method} · Ref. <b>{pay.reference || '—'}</b> · {pay.bank_origin} · {pay.payment_date}
                  </p>
                  <p className={`text-[10px] ${muted}`}>
                    {pay.cutoff_label}{pay.note ? ` · ${pay.note}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono mr-1">
                    <div className="font-black text-emerald-600">{fmtUsd(pay.amount_usd)}</div>
                    {pay.amount_bs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(pay.amount_bs)}</div>}
                  </div>
                  {pay.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleApproveIncomingPayment(pay)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        Aprobar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRejectIncomingPayment(pay)}
                        className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] text-orange-600 hover:bg-orange-500/10 cursor-pointer ${card}`}
                      >
                        Rechazar
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. Cola de Cobro del Corte Actual */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <BellRing size={16} className="text-amber-500" /> Cola de Cobro del Corte Actual ({queueRows.length})
          </h3>
          <span className={`text-xs font-mono ${muted}`}>Pago: <b>{cutoffWindow.payDate}</b></span>
        </div>

        {loading ? (
          <div className="py-6 text-center"><Loader2 size={22} className="animate-spin mx-auto text-blue-500" /></div>
        ) : queueRows.length === 0 ? (
          <p className={`text-xs py-6 text-center ${muted}`}>
            Aún no hay comercios afiliados a esta agencia (<code>default_agency_id</code>).
          </p>
        ) : (
          <div className="space-y-3">
            {queueRows.map(row => {
              const badgeCls = row.stageInfo.stage === 'paid'
                ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                : row.stageInfo.stage === 'overdue'
                  ? 'bg-orange-500/15 text-orange-600 border-orange-500/30'
                  : row.stageInfo.stage === 'due_today' || row.stageInfo.stage === 'before_due'
                    ? 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                    : 'bg-blue-500/10 text-blue-600 border-blue-500/30';

              return (
                <div key={row.ws.id} className={`border rounded-2xl p-4 space-y-3 ${sub}`}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Store size={15} className="text-blue-500" />
                        <span className="font-black text-sm">{row.ws.name}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${badgeCls}`}>
                          {row.stageInfo.stage === 'paid' ? <CheckCircle2 size={10} /> : row.stageInfo.stage === 'overdue' ? <AlertTriangle size={10} /> : <Clock size={10} />}
                          {row.stageInfo.label}
                        </span>
                        {row.sentWa && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600">WhatsApp enviado ✓</span>}
                        {row.sentEmail && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600">Correo enviado ✓</span>}
                        {row.sentTg && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-600">Telegram enviado ✓</span>}
                      </div>
                      <p className={`text-xs font-mono ${muted}`}>
                        {row.bill.tripsCount} viaje(s) entregado(s) · <b className="text-emerald-600">{fmtUsd(row.bill.netCollectUsd)}</b>
                        {usdRate > 0 ? ` (${fmtBs(row.bill.netCollectBs || row.bill.netCollectUsd * usdRate)})` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleOpenWhatsApp(row)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Abre WhatsApp real con el mensaje ya redactado (0% riesgo de baneo)"
                      >
                        <MessageCircle size={13} /> WhatsApp
                      </button>
                      <button
                        type="button"
                        disabled={busyMerchantId === `${row.ws.id}-email`}
                        onClick={() => handleSendEdge(row, 'email')}
                        className="px-3 py-1.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {busyMerchantId === `${row.ws.id}-email` ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
                        Correo
                      </button>
                      <button
                        type="button"
                        disabled={busyMerchantId === `${row.ws.id}-telegram`}
                        onClick={() => handleSendEdge(row, 'telegram')}
                        className={`px-3 py-1.5 rounded-xl border font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${card}`}
                      >
                        {busyMerchantId === `${row.ws.id}-telegram` ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                        Telegram
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePaid(row)}
                        className={`px-3 py-1.5 rounded-xl border font-bold inline-flex items-center gap-1 cursor-pointer ${
                          row.isPaid ? 'bg-amber-500/15 text-amber-600 border-amber-500/30' : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                        }`}
                      >
                        <CheckCircle2 size={13} /> {row.isPaid ? 'Desmarcar' : 'Marcar Pagado'}
                      </button>
                    </div>
                  </div>

                  {/* Contactos rápidos + Opt-in por comercio */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                    <input
                      type="text"
                      placeholder="WhatsApp (ej. 0414-1234567)"
                      value={row.contact.whatsapp || ''}
                      onChange={e => updateContact(row.ws.id, { whatsapp: e.target.value })}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                    />
                    <input
                      type="email"
                      placeholder="Correo de pagos"
                      value={row.contact.email || ''}
                      onChange={e => updateContact(row.ws.id, { email: e.target.value })}
                      className={`px-2.5 py-1.5 rounded-lg border ${input}`}
                    />
                    <input
                      type="text"
                      placeholder="Telegram ID (opcional)"
                      value={row.contact.telegram_chat_id || ''}
                      onChange={e => updateContact(row.ws.id, { telegram_chat_id: e.target.value })}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono ${input}`}
                    />
                    <div className="flex items-center gap-3 px-1">
                      <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-[11px]">
                        <input
                          type="checkbox"
                          checked={row.contact.opt_in !== false}
                          onChange={e => updateContact(row.ws.id, { opt_in: e.target.checked })}
                          className="accent-emerald-600"
                        />
                        <span>Opt-in</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(row.contact.paused)}
                          onChange={e => updateContact(row.ws.id, { paused: e.target.checked })}
                          className="accent-amber-600"
                        />
                        <span>Pausar</span>
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Reglas Automáticas + Datos de Pago */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <Users size={16} className="text-blue-500" /> Envío Automático Diario (09:00 AM VZLA)
          </h3>
          <div className="space-y-2 text-xs">
            <label className={`border rounded-xl p-3 flex items-center justify-between gap-2 cursor-pointer ${sub}`}>
              <div>
                <p className="font-bold">Correo electrónico automático (Resend)</p>
                <p className={`text-[11px] ${muted}`}>Envía aviso HTML 1 día antes, el día de pago y vencido. 0% riesgo de baneo.</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(config.auto_email_enabled)}
                onChange={e => setConfig(p => ({ ...p, auto_email_enabled: e.target.checked }))}
                className="accent-[#2F81F7] w-4 h-4"
              />
            </label>
            <label className={`border rounded-xl p-3 flex items-center justify-between gap-2 cursor-pointer ${sub}`}>
              <div>
                <p className="font-bold">Telegram automático (Bot oficial)</p>
                <p className={`text-[11px] ${muted}`}>Solo para comercios que registren su Telegram Chat ID.</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(config.auto_telegram_enabled)}
                onChange={e => setConfig(p => ({ ...p, auto_telegram_enabled: e.target.checked }))}
                className="accent-[#2F81F7] w-4 h-4"
              />
            </label>
            <label className={`border rounded-xl p-3 flex items-center justify-between gap-2 cursor-pointer ${sub}`}>
              <div>
                <p className="font-bold">WhatsApp Cloud API Oficial (Meta)</p>
                <p className={`text-[11px] ${muted}`}>
                  {channelStatus.whatsappCloudReady
                    ? 'Conectada. Solo envía a comercios con Opt-in activo.'
                    : 'Opcional: mientras no configures secretos de Meta, usa el botón WhatsApp 1-Clic (0% baneo).'}
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!channelStatus.whatsappCloudReady}
                checked={Boolean(config.auto_whatsapp_cloud_enabled && channelStatus.whatsappCloudReady)}
                onChange={e => setConfig(p => ({ ...p, auto_whatsapp_cloud_enabled: e.target.checked }))}
                className="accent-emerald-600 w-4 h-4 disabled:opacity-40"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Días de pre-aviso</span>
              <input
                type="number"
                min="1"
                max="7"
                value={config.days_before}
                onChange={e => setConfig(p => ({ ...p, days_before: Math.min(7, Math.max(1, Number(e.target.value) || 1)) }))}
                className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
              />
            </label>
            <label>
              <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Aviso vencido (+días)</span>
              <input
                type="number"
                min="1"
                max="15"
                value={config.overdue_after_days}
                onChange={e => setConfig(p => ({ ...p, overdue_after_days: Math.min(15, Math.max(1, Number(e.target.value) || 1)) }))}
                className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
              />
            </label>
          </div>
        </div>

        {/* Datos de Pago de la Agencia */}
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <CreditCard size={16} className="text-emerald-500" /> Datos de Pago ({'{datos_pago}'})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input
              type="text"
              placeholder="Banco Pago Móvil"
              value={config.payment_info.pago_movil_bank}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, pago_movil_bank: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border ${input}`}
            />
            <input
              type="text"
              placeholder="Teléfono PM"
              value={config.payment_info.pago_movil_phone}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, pago_movil_phone: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border font-mono ${input}`}
            />
            <input
              type="text"
              placeholder="CI / RIF PM"
              value={config.payment_info.pago_movil_id}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, pago_movil_id: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border font-mono ${input}`}
            />
            <input
              type="text"
              placeholder="Banco Transferencia"
              value={config.payment_info.transfer_bank}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, transfer_bank: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border ${input}`}
            />
            <input
              type="text"
              placeholder="N° Cuenta (20 dígitos)"
              value={config.payment_info.transfer_account}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, transfer_account: e.target.value } }))}
              className={`sm:col-span-2 px-2.5 py-2 rounded-xl border font-mono ${input}`}
            />
            <input
              type="text"
              placeholder="Zelle (correo/tel)"
              value={config.payment_info.zelle}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, zelle: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border ${input}`}
            />
            <input
              type="text"
              placeholder="Binance / USDT"
              value={config.payment_info.binance_usdt}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, binance_usdt: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border ${input}`}
            />
            <input
              type="text"
              placeholder="Efectivo USD (nota)"
              value={config.payment_info.cash_note}
              onChange={e => setConfig(p => ({ ...p, payment_info: { ...p.payment_info, cash_note: e.target.value } }))}
              className={`px-2.5 py-2 rounded-xl border ${input}`}
            />
          </div>
          <p className={`text-[11px] ${muted}`}>
            Se insertan automáticamente en todas tus plantillas y correos usando la variable <code>{'{datos_pago}'}</code>.
          </p>
        </div>
      </div>

      {/* 3. Editor de las 4 Plantillas Predeterminadas */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
            <FileText size={16} className="text-violet-500" /> Plantillas Predeterminadas de Cobro
          </h3>
          <button
            type="button"
            onClick={() =>
              setConfig(p => ({
                ...p,
                templates: { ...p.templates, [activeTemplate]: DEFAULT_REMINDER_TEMPLATES[activeTemplate] }
              }))
            }
            className="text-[11px] font-bold text-blue-500 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={12} /> Restaurar texto original
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {REMINDER_STAGES.map(st => (
            <button
              key={st.id}
              type="button"
              onClick={() => setActiveTemplate(st.id)}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                activeTemplate === st.id ? 'bg-violet-600 text-white border-violet-600' : `${sub} ${muted}`
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {REMINDER_VARIABLES.map(v => (
            <button
              key={v.key}
              type="button"
              onClick={() => insertVariable(v.key)}
              className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold cursor-pointer hover:border-blue-400 ${sub}`}
              title={v.label}
            >
              + {v.key}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <textarea
            rows={8}
            value={config.templates[activeTemplate] || ''}
            onChange={e =>
              setConfig(p => ({ ...p, templates: { ...p.templates, [activeTemplate]: e.target.value } }))
            }
            className={`w-full px-3 py-2.5 rounded-xl border text-xs font-mono leading-relaxed resize-y ${input}`}
          />
          <div className={`border rounded-xl p-3.5 space-y-1.5 ${sub}`}>
            <span className={`block text-[10px] font-black uppercase tracking-wider ${muted}`}>Vista previa real</span>
            <p className="text-xs whitespace-pre-wrap leading-relaxed">{previewText}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

