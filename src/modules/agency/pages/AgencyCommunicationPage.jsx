import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  MessageSquare, Send, Copy, Check, Loader2, Users,
  Clock, Save, Radio, DollarSign, ShieldCheck, UserPlus, Trash2, MessageCircle, BellRing
} from 'lucide-react';
import toast from 'react-hot-toast';
import AgencyMerchantRemindersTab from '../components/AgencyMerchantRemindersTab';
import {
  fetchAgencyReportOrders,
  fetchAgencyDrivers,
  getAgencyRatesConfig,
  getVzlaDateKey,
  extractDeliveryFee,
  saveAgencyWorkingHoursPatch,
  sendAgencyTelegramMessage,
  triggerAutoFinanceReport,
  formatWhatsAppUrl
} from '../services/agencyService';

const CONTACT_ROLES = [
  'Socio / Dueño',
  'Administración / Contabilidad',
  'Supervisor / Coordinador',
  'Motorizado de confianza',
  'Otro autorizado'
];

export default function AgencyCommunicationPage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const todayKey = getVzlaDateKey();
  const [commTab, setCommTab] = useState('telegram'); // 'telegram' | 'reminders'
  const [selectedMonth, setSelectedMonth] = useState(todayKey.slice(0, 7));

  const [orders, setOrders] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Estado del redactor
  const [tgTarget, setTgTarget] = useState('group'); // 'group' | 'directors' | 'driver' | 'all_drivers'
  const [tgDriverId, setTgDriverId] = useState('');
  const [tgMessage, setTgMessage] = useState('');
  const [tgSending, setTgSending] = useState(false);
  const [tgCopied, setTgCopied] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(null);

  // Estado del reporte financiero automático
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

  // Lista Selecta de personas autorizadas para información confidencial
  const [contacts, setContacts] = useState(() =>
    Array.isArray(agency?.working_hours?.communication_contacts)
      ? agency.working_hours.communication_contacts
      : []
  );
  const [contactDraft, setContactDraft] = useState({
    name: '',
    role: CONTACT_ROLES[0],
    telegram_user_id: '',
    phone: '',
    receives_finance: true,
    receives_broadcast: true
  });
  const [savingContacts, setSavingContacts] = useState(false);

  const selectedBroadcastCount = contacts.filter(c => c.active !== false && c.receives_broadcast !== false && c.telegram_user_id).length;
  const selectedFinanceCount = contacts.filter(c => c.active !== false && c.receives_finance !== false && c.telegram_user_id).length;

  const rates = useMemo(() => getAgencyRatesConfig(agency), [agency?.working_hours?.exchange_rates]);
  const usdRate = rates.bcv_usd || 0;
  const eurRate = rates.bcv_eur || 0;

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
  const agencyPct = 100 - defaultDriverPct;
  const fallbackFee = Number(agency?.moto_base_fee || agency?.base_fee || 2.0);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  useEffect(() => {
    if (!agency?.id) return;
    const load = async () => {
      setLoading(true);
      try {
        const [y, m] = selectedMonth.split('-').map(Number);
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const startIso = new Date(`${selectedMonth}-01T00:00:00-04:00`).toISOString();
        const endIso = new Date(`${selectedMonth}-${String(lastDay).padStart(2, '0')}T23:59:59.999-04:00`).toISOString();
        const [rep, drvs] = await Promise.all([
          fetchAgencyReportOrders(agency.id, startIso, endIso),
          fetchAgencyDrivers(agency.id)
        ]);
        setOrders(rep.orders || []);
        setDrivers(drvs || []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [agency?.id, selectedMonth]);

  const fmtBs = (v) => `Bs. ${(Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const summary = useMemo(() => {
    const delivered = orders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
    const grossFreight = delivered.reduce((a, o) => a + extractDeliveryFee(o.shipping_info, fallbackFee), 0);
    const agencyIncome = grossFreight * (agencyPct / 100);
    const expenses = (Array.isArray(agency?.working_hours?.finance?.expenses) ? agency.working_hours.finance.expenses : [])
      .filter(x => String(x.date || '').startsWith(selectedMonth));
    const campaigns = (Array.isArray(agency?.working_hours?.finance?.campaigns) ? agency.working_hours.finance.campaigns : [])
      .filter(c => String(c.start_date || '').startsWith(selectedMonth) || String(c.end_date || '').startsWith(selectedMonth));
    const fiscalCats = new Set(['seniat_iva', 'seniat_islr', 'seniat_igtf', 'seniat_retenciones', 'impuesto_municipal', 'parafiscales', 'honorarios_contables', 'tasas_timbres_seniat', 'impuestos', 'seniat', 'iva']);
    const fiscalSum = expenses.filter(x => fiscalCats.has(x.category)).reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const expSum = expenses.filter(x => !fiscalCats.has(x.category)).reduce((a, x) => a + (Number(x.amount_usd) || 0), 0);
    const campSum = campaigns.reduce((a, c) => a + (Number(c.budget_usd) || 0), 0);
    const totalOut = expSum + fiscalSum + campSum;
    const netUsd = agencyIncome - totalOut;
    const breakEvenTrips = totalOut > 0 ? Math.ceil(totalOut / Math.max(0.05, fallbackFee * (agencyPct / 100))) : 0;
    return { deliveredCount: delivered.length, grossFreight, agencyIncome, expSum, fiscalSum, campSum, netUsd, breakEvenTrips, latestCampaign: campaigns[0] || null };
  }, [orders, agency, selectedMonth, agencyPct, fallbackFee]);

  const applyTemplate = (tplId) => {
    const agencyName = agency?.name || 'Agencia Delivery';
    const rateLine = usdRate > 0 || eurRate > 0
      ? `💱 BCV: ${usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : '—'} · EUR: ${eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : '—'}`
      : '';
    if (tplId === 'closure') {
      setTgMessage(
        `📊 <b>CIERRE FINANCIERO — ${agencyName}</b>\n` +
        `📅 Período: <code>${selectedMonth}</code>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `✅ Carreras entregadas: <b>${summary.deliveredCount}</b>\n` +
        `💰 Ingreso agencia (${agencyPct}%): <b>$${summary.agencyIncome.toFixed(2)}</b>\n` +
        `🧾 Gastos + Imprevistos: <b>$${summary.expSum.toFixed(2)}</b>\n` +
        (summary.fiscalSum > 0 ? `🏛️ Impuestos / SENIAT: <b>$${summary.fiscalSum.toFixed(2)}</b>\n` : '') +
        `📣 Publicidad: <b>$${summary.campSum.toFixed(2)}</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📈 <b>Utilidad Neta Real: $${summary.netUsd.toFixed(2)} USD</b>${usdRate > 0 ? ` (${fmtBs(summary.netUsd * usdRate)})` : ''}\n` +
        `🎯 Punto de equilibrio: <b>${summary.breakEvenTrips}</b> carreras\n` +
        (rateLine ? `${rateLine}\n` : '')
      );
    } else if (tplId === 'goal') {
      const missing = Math.max(0, summary.breakEvenTrips - summary.deliveredCount);
      setTgMessage(
        `🎯 <b>META DE LA AGENCIA — ${agencyName}</b>\n\n` +
        `Llevamos <b>${summary.deliveredCount}</b> de <b>${summary.breakEvenTrips}</b> carreras para cubrir los gastos de <code>${selectedMonth}</code>.\n` +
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
      const latest = summary.latestCampaign;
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
        const extra = res?.failed > 0 ? ` (${res.failed} fallaron: ${res.errors?.[0]?.reason || 'revisa /start'})` : '';
        toast.success(`Mensaje enviado (${res.sent}/${res.total || res.sent})${extra}.`);
      } else {
        const firstErr = res?.errors?.[0]?.reason;
        toast.error(firstErr ? `Telegram rechazó el envío: ${firstErr}` : (res?.error || 'No se pudo enviar el mensaje.'));
      }
    } catch {
      toast.error('Error conectando con el canal de Telegram.');
    } finally {
      setTgSending(false);
    }
  };

  const handleCopyText = () => {
    if (!tgMessage.trim()) return;
    navigator.clipboard.writeText(tgMessage.replace(/<[^>]+>/g, ''));
    setTgCopied(true);
    toast.success('Mensaje copiado.');
    setTimeout(() => setTgCopied(false), 2000);
  };

  const handleCopyCommand = (cmd) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    toast.success(`Comando copiado: ${cmd}`);
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const persistContacts = async (nextList, msg = null) => {
    if (!agency?.id) return;
    setSavingContacts(true);
    try {
      const updated = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        communication_contacts: nextList
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      if (msg) toast.success(msg);
    } catch {
      toast.error('No se pudo guardar la Lista Selecta.');
    } finally {
      setSavingContacts(false);
    }
  };

  const handleAddContact = async (e) => {
    e.preventDefault();
    const cleanId = String(contactDraft.telegram_user_id || '').replace(/[^\d-]/g, '').trim();
    if (!contactDraft.name.trim()) return toast.error('Escribe el nombre de la persona.');
    if (!cleanId) return toast.error('Ingresa el Telegram User ID (pídele escribir /mi_id al bot).');
    if (contacts.some(c => String(c.telegram_user_id) === cleanId)) {
      return toast.error('Ese Telegram ID ya está en tu Lista Selecta.');
    }
    const row = {
      id: `cnt-${Date.now()}`,
      name: contactDraft.name.trim(),
      role: contactDraft.role,
      telegram_user_id: cleanId,
      phone: contactDraft.phone.trim(),
      receives_finance: contactDraft.receives_finance,
      receives_broadcast: contactDraft.receives_broadcast,
      active: true
    };
    const next = [row, ...contacts];
    setContacts(next);
    setContactDraft({
      name: '',
      role: CONTACT_ROLES[0],
      telegram_user_id: '',
      phone: '',
      receives_finance: true,
      receives_broadcast: true
    });
    await persistContacts(next, `"${row.name}" agregado a tu Lista Selecta.`);
  };

  const handleToggleContactFlag = async (id, field) => {
    const next = contacts.map(c => (c.id === id ? { ...c, [field]: c[field] === false ? true : !c[field] } : c));
    setContacts(next);
    await persistContacts(next);
  };

  const handleDeleteContact = async (id) => {
    const next = contacts.filter(c => c.id !== id);
    setContacts(next);
    await persistContacts(next, 'Contacto eliminado de la Lista Selecta.');
  };

  const handleImportDriverToDraft = (driverId) => {
    const d = drivers.find(x => String(x.id) === String(driverId));
    if (!d) return;
    setContactDraft(prev => ({
      ...prev,
      name: d.name || prev.name,
      role: 'Motorizado de confianza',
      telegram_user_id: String(d.id || ''),
      phone: d.telefono || prev.phone
    }));
    toast.success(`Datos de "${d.name}" cargados. Pulsa Agregar.`);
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
      const prevCfg = agency?.working_hours?.auto_finance_report || {};
      const saved = await saveAgencyWorkingHoursPatch(agency.id, agency?.working_hours, {
        auto_finance_report: { ...prevCfg, ...autoReport, driver_pct: defaultDriverPct }
      });
      if (onAgencyUpdated) onAgencyUpdated(saved);
      const res = await triggerAutoFinanceReport({ agencyId: agency.id, force: true });
      const info = res?.results?.[0];
      if (res?.success && info?.sent > 0) {
        setAutoReport(p => ({ ...p, last_sent_at: new Date().toISOString() }));
        const errHint = info?.errors?.length ? ` · Falló ${info.errors.length}: ${info.errors[0].reason}` : '';
        toast.success(`Reporte enviado (${info.sent}/${info.total}) a ID: ${(info.sentIds || []).join(', ')}${errHint}`, { duration: 6000 });
      } else if (info?.errors?.length > 0) {
        toast.error(`Telegram rechazó el envío (${info.errors[0].chatId}): ${info.errors[0].reason}`, { duration: 7000 });
      } else {
        toast.error('Sin destinatarios configurados para ese destino (cambia "Enviar a" a Lista Selecta o verifica Directores).', { duration: 6000 });
      }
    } catch {
      toast.error('No se pudo enviar el reporte automático.');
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
            <MessageSquare size={24} className="text-blue-500" />
            <span>Canal de Comunicación</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Comunícate con tu grupo, directores y motorizados, y programa tu reporte financiero automático.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${agency?.telegram_group_id ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' : 'bg-amber-500/15 text-amber-500 border-amber-500/30'}`}>
            <Radio size={13} className={agency?.telegram_group_id ? 'animate-pulse' : ''} />
            {agency?.telegram_group_id ? 'Grupo vinculado' : 'Sin grupo vinculado'}
          </span>
          <input
            type="month"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}
          />
        </div>
      </div>

      {/* Pestañas: Flota & Telegram | Recordatorios a Comercios */}
      <div className={`border rounded-2xl p-1.5 inline-flex flex-wrap gap-1 ${card}`}>
        <button
          type="button"
          onClick={() => setCommTab('telegram')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            commTab === 'telegram' ? 'bg-[#2F81F7] text-white' : muted
          }`}
        >
          <MessageSquare size={14} /> <span>Flota &amp; Reportes (Telegram)</span>
        </button>
        <button
          type="button"
          onClick={() => setCommTab('reminders')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            commTab === 'reminders' ? 'bg-emerald-600 text-white' : muted
          }`}
        >
          <BellRing size={14} /> <span>Recordatorios a Comercios</span>
        </button>
      </div>

      {commTab === 'reminders' ? (
        <AgencyMerchantRemindersTab
          agency={agency}
          onAgencyUpdated={onAgencyUpdated}
          isDark={isDark}
        />
      ) : (
      <>
      {/* Aviso tasas activas */}
      <div className={`border rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${sub}`}>
        <span className="flex items-center gap-1.5 font-semibold">
          <DollarSign size={14} className="text-emerald-500" />
          Datos en vivo ({selectedMonth}):
          <b>{loading ? '...' : `${summary.deliveredCount} carreras`}</b>
          <span>·</span>
          <b className="font-mono">BCV {usdRate > 0 ? `Bs. ${usdRate.toFixed(2)}` : 'Sin fijar'}</b>
          <span>·</span>
          <b className="font-mono">EUR {eurRate > 0 ? `Bs. ${eurRate.toFixed(2)}` : 'Sin fijar'}</b>
        </span>
      </div>

      {/* Tarjeta: Reporte Financiero Automático */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <Clock size={16} className="text-emerald-500" /> Reporte Financiero Automático
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Recibe automáticamente el cierre financiero (carreras, gastos, publicidad, utilidad neta y tasas BCV/EUR).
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
              <option value="selected">Solo Lista Selecta ({selectedFinanceCount}) — Privado</option>
              <option value="selected_and_directors">Lista Selecta + Directores</option>
              <option value="directors">Solo Directores (Superadmin)</option>
              <option value="group">Grupo de la Agencia</option>
              <option value="both">Directores y Grupo</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2.5 text-xs">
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

      {/* Tarjeta: Lista Selecta de Contactos Autorizados */}
      <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={17} className="text-blue-500" /> Lista Selecta / Contactos Autorizados ({contacts.length})
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Guarda solo a las personas de confianza (socios, contadora, supervisores) para no enviar datos financieros a todo el grupo.
            </p>
          </div>
          {drivers.length > 0 && (
            <select
              defaultValue=""
              onChange={e => { if (e.target.value) { handleImportDriverToDraft(e.target.value); e.target.value = ''; } }}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold ${input}`}
            >
              <option value="">+ Importar desde Flota...</option>
              {drivers.map(d => (
                <option key={d.id} value={d.id}>{d.name} (ID: {d.id})</option>
              ))}
            </select>
          )}
        </div>

        <form onSubmit={handleAddContact} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 text-xs items-end">
          <div className="lg:col-span-3">
            <label className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Nombre</label>
            <input
              type="text"
              placeholder="Ej. Socio Carlos"
              value={contactDraft.name}
              onChange={e => setContactDraft(p => ({ ...p, name: e.target.value }))}
              className={`w-full px-3 py-2 rounded-xl border ${input}`}
            />
          </div>
          <div className="lg:col-span-3">
            <label className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Cargo / Rol</label>
            <select
              value={contactDraft.role}
              onChange={e => setContactDraft(p => ({ ...p, role: e.target.value }))}
              className={`w-full px-3 py-2 rounded-xl border ${input}`}
            >
              {CONTACT_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Telegram ID</label>
            <input
              type="text"
              placeholder="Ej. 123456789"
              value={contactDraft.telegram_user_id}
              onChange={e => setContactDraft(p => ({ ...p, telegram_user_id: e.target.value }))}
              className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
            />
          </div>
          <div className="lg:col-span-2">
            <label className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>WhatsApp (opc.)</label>
            <input
              type="text"
              placeholder="0414-..."
              value={contactDraft.phone}
              onChange={e => setContactDraft(p => ({ ...p, phone: e.target.value }))}
              className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`}
            />
          </div>
          <button
            type="submit"
            disabled={savingContacts}
            className="lg:col-span-2 px-3 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {savingContacts ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={14} />}
            <span>Agregar</span>
          </button>
        </form>

        <p className={`text-[11px] ${muted}`}>
          💡 ¿No sabes el Telegram ID? Pídele a la persona que le escriba <code className="font-bold text-blue-500">/mi_id</code> al bot de AxonMarket en Telegram.
        </p>

        {contacts.length === 0 ? (
          <div className={`border border-dashed rounded-xl py-5 px-4 text-center text-xs ${sub} ${muted}`}>
            Aún no has agregado personas a la Lista Selecta. Puedes escribirlas arriba o importarlas desde tu Flota.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {contacts.map(c => {
              const waUrl = formatWhatsAppUrl(c.phone, `Hola ${c.name}, te incluí en la Lista Selecta de ${agency?.name}.`);
              const isActive = c.active !== false;
              return (
                <div key={c.id} className={`border rounded-xl p-3 flex flex-col justify-between gap-2 ${sub} ${!isActive ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs truncate">{c.name}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${card} ${muted}`}>
                          {c.role}
                        </span>
                      </div>
                      <p className={`text-[11px] font-mono mt-0.5 ${muted}`}>
                        ID: {c.telegram_user_id}{c.phone ? ` · ${c.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {waUrl && (
                        <a href={waUrl} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg text-emerald-500 hover:bg-emerald-500/15" title="WhatsApp">
                          <MessageCircle size={13} />
                        </a>
                      )}
                      <button type="button" onClick={() => handleDeleteContact(c.id)} className="p-1.5 rounded-lg text-orange-500 hover:bg-orange-500/15 cursor-pointer" title="Eliminar">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => handleToggleContactFlag(c.id, 'receives_finance')}
                      className={`px-2 py-0.5 rounded-full border cursor-pointer ${c.receives_finance !== false ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' : `${card} ${muted}`}`}
                    >
                      {c.receives_finance !== false ? '✓ Finanzas' : 'Sin finanzas'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleContactFlag(c.id, 'receives_broadcast')}
                      className={`px-2 py-0.5 rounded-full border cursor-pointer ${c.receives_broadcast !== false ? 'bg-blue-500/15 text-blue-500 border-blue-500/30' : `${card} ${muted}`}`}
                    >
                      {c.receives_broadcast !== false ? '✓ Comunicados' : 'Sin comunicados'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleContactFlag(c.id, 'active')}
                      className={`px-2 py-0.5 rounded-full border cursor-pointer ${isActive ? 'bg-slate-800 text-white border-slate-700' : `${card} ${muted}`}`}
                    >
                      {isActive ? 'Activo' : 'Pausado'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Redactor + Comandos rápidos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 lg:col-span-2 ${card}`}>
          <div>
            <h2 className="font-black text-sm uppercase tracking-wider flex items-center gap-2">
              <MessageSquare size={17} className="text-blue-500" /> Enviar Comunicado o Cierre
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Envía mensajes directos al grupo operativo, directores o motorizados.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            {[
              { id: 'selected', label: `Lista Selecta (${selectedBroadcastCount})` },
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
                  onClick={() => applyTemplate(tpl.id)}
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
              onClick={handleCopyText}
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

        {/* Comandos para Directores con copia rápida */}
        <div className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${card}`}>
          <h3 className="font-black text-xs uppercase tracking-wider flex items-center gap-2">
            <Users size={15} className="text-emerald-500" /> Comandos Rápidos (Directores)
          </h3>
          <p className={`text-xs ${muted}`}>
            Pulsa un comando para copiarlo y enviárselo al bot en Telegram:
          </p>
          <div className="space-y-2 text-[11px]">
            {[
              { cmd: '/gasto 15 usd gasolina moto 2', desc: 'Detecta la categoría (23 tipos), convierte a Bs. y lo registra en Fórmula & Gastos.', color: 'text-blue-500' },
              { cmd: '/gasto 8500 bs multa transito', desc: 'Soporta usd, eur o bs con la tasa BCV/EUR fijada.', color: 'text-blue-500' },
              { cmd: '/formula', desc: 'Devuelve ingreso agencia, gastos, publicidad, utilidad neta y punto de equilibrio.', color: 'text-emerald-500' },
              { cmd: '/cierre', desc: 'Ejecuta el cierre nocturno incluyendo gastos del día y tasas BCV/EUR.', color: 'text-amber-500' }
            ].map(item => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => handleCopyCommand(item.cmd)}
                className={`w-full text-left border rounded-xl p-2.5 space-y-1 cursor-pointer transition-colors hover:border-blue-500/40 ${sub}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <code className={`font-bold ${item.color}`}>{item.cmd}</code>
                  {copiedCmd === item.cmd ? <Check size={12} className="text-emerald-500 shrink-0" /> : <Copy size={12} className={`shrink-0 ${muted}`} />}
                </div>
                <p className={muted}>{item.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
}

