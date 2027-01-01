import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import {
  Inbox, RefreshCw, Loader2, Search, KeyRound, HelpCircle, AlertTriangle,
  ShieldAlert, MapPin, MessageCircle, CheckCircle2, RotateCcw, Clock, MessageSquare,
  UserCheck, FileText, Trash2, Copy, ClipboardList
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchDriverInboxMessages,
  updateDriverInboxStatus,
  resetDriverPinByAdmin,
  fetchAgencyThread,
  createAgencyChatMediaUpload,
  sendAgencyThreadReply,
  claimDriverInboxMessage,
  formatWhatsAppUrl,
  getVzlaDateKey,
  getDisplayTicketCode
} from '../services/agencyService';
import DriverChatThread from '../components/DriverChatThread';
import DriverChatComposer, { uploadBlobToSignedUrl } from '../components/DriverChatComposer';
import {
  getCachedThread,
  setCachedThread,
  mergeThreadReplies,
  purgeTicketCache,
  hasUncachedMedia
} from '../services/chatCacheService';

const TYPE_META = {
  help: {
    label: 'Ayuda',
    icon: HelpCircle,
    badge: 'bg-blue-500/15 text-blue-500 border-blue-500/30'
  },
  pin_reset: {
    label: 'Reset PIN',
    icon: KeyRound,
    badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30'
  },
  incident: {
    label: 'Falla / Accidente',
    icon: AlertTriangle,
    badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30'
  },
  security_alert: {
    label: 'Seguridad',
    icon: ShieldAlert,
    badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30'
  }
};

const STATUS_META = {
  pending: { label: 'Pendiente', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  in_progress: { label: 'En atención', cls: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  resolved: { label: 'Resuelto', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' }
};

export default function AgencyDriverInboxPage() {
  const { agency, isDark } = useOutletContext();
  const [messages, setMessages] = useState([]);
  const [source, setSource] = useState('table');
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all'); // all | help | pin_reset | incident | security_alert
  const [statusFilter, setStatusFilter] = useState('active'); // active | pending | in_progress | resolved | all
  const [search, setSearch] = useState('');

  const [openChatId, setOpenChatId] = useState(null);
  const [threadMap, setThreadMap] = useState({}); // { [messageId]: replies[] }
  const [threadLoadingId, setThreadLoadingId] = useState('');
  const [busyId, setBusyId] = useState('');

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const emitPendingCount = (list) => {
    const count = (list || []).filter(m => m.status !== 'resolved').length;
    try {
      window.dispatchEvent(new CustomEvent('axon:driver-inbox-count', { detail: count }));
    } catch {}
  };

  const load = useCallback(async () => {
    if (!agency?.id) return;
    setLoading(true);
    try {
      const res = await fetchDriverInboxMessages(agency.id);
      setMessages(res.items || []);
      setSource(res.source || 'table');
      emitPendingCount(res.items || []);
    } catch (e) {
      console.error(e);
      toast.error('No se pudieron cargar los mensajes.');
    } finally {
      setLoading(false);
    }
  }, [agency?.id]);

  useEffect(() => {
    load();
  }, [load]);

  // Escucha en vivo de nuevos avisos y respuestas del repartidor
  useEffect(() => {
    if (!agency?.id || source !== 'table') return;
    const ch = supabase
      .channel(`agency-driver-inbox-${agency.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'delivery_driver_messages', filter: `agency_id=eq.${agency.id}` },
        () => { load(); }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'delivery_driver_message_replies', filter: `agency_id=eq.${agency.id}` },
        async (payload) => {
          const mid = payload?.new?.message_id;
          if (mid && openChatId === mid) {
            try {
              const cached = getCachedThread(mid);
              const t = await fetchAgencyThread(agency.id, mid, cached?.lastCreatedAt || null);
              if (Array.isArray(t.replies) && t.replies.length > 0) {
                setThreadMap(prev => {
                  const merged = mergeThreadReplies(prev[mid] || cached?.replies || [], t.replies);
                  setCachedThread(mid, merged);
                  return { ...prev, [mid]: merged };
                });
              }
            } catch {}
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [agency?.id, source, load, openChatId]);

  const todayKey = getVzlaDateKey();
  const stats = useMemo(() => {
    const active = messages.filter(m => m.status !== 'resolved').length;
    const pinResets = messages.filter(m => m.status !== 'resolved' && m.type === 'pin_reset').length;
    const incidents = messages.filter(m => m.status !== 'resolved' && (m.type === 'incident' || m.type === 'security_alert')).length;
    const resolvedToday = messages.filter(m => m.status === 'resolved' && m.resolved_at && getVzlaDateKey(new Date(m.resolved_at)) === todayKey).length;
    return { active, pinResets, incidents, resolvedToday };
  }, [messages, todayKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter(m => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (statusFilter === 'active' && m.status === 'resolved') return false;
      if (statusFilter !== 'all' && statusFilter !== 'active' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        getDisplayTicketCode(m).toLowerCase().includes(q) ||
        String(m.driver_name || '').toLowerCase().includes(q) ||
        String(m.driver_code || '').toLowerCase().includes(q) ||
        String(m.driver_id || '').toLowerCase().includes(q) ||
        String(m.vehicle_info || '').toLowerCase().includes(q) ||
        String(m.message || '').toLowerCase().includes(q) ||
        String(m.title || '').toLowerCase().includes(q)
      );
    });
  }, [messages, typeFilter, statusFilter, search]);

  const handleStatusChange = async (msg, nextStatus) => {
    if (nextStatus === 'resolved') {
      const confirmText = '¿Cerrar este ticket como resuelto?\n\nSe guardará únicamente el resumen de auditoría y se borrarán TODOS los mensajes, fotos y audios de este chat para ahorrar espacio en Supabase.';
      if (!window.confirm(confirmText)) return;
    }
    setBusyId(msg.id);
    try {
      const res = await updateDriverInboxStatus({ agencyId: agency.id, messageId: msg.id, status: nextStatus });
      const patch = res?.patch || {};
      setMessages(prev => {
        const next = prev.map(x => (x.id === msg.id ? {
          ...x,
          status: nextStatus,
          resolved_at: nextStatus === 'resolved' ? (patch.resolved_at || new Date().toISOString()) : null,
          resolved_by: patch.resolved_by ?? x.resolved_by,
          resolution_summary: nextStatus === 'resolved' ? (patch.resolution_summary || x.resolution_summary) : x.resolution_summary,
          media_deleted_count: nextStatus === 'resolved' ? (patch.media_deleted_count ?? x.media_deleted_count) : x.media_deleted_count,
          media_cleaned_at: nextStatus === 'resolved' ? (patch.media_cleaned_at || x.media_cleaned_at) : x.media_cleaned_at
        } : x));
        emitPendingCount(next);
        return next;
      });
      if (nextStatus === 'resolved') {
        purgeTicketCache(msg.id, threadMap[msg.id] || []).catch(() => {});
        setThreadMap(prev => ({ ...prev, [msg.id]: [] }));
        setOpenChatId(cur => (cur === msg.id ? null : cur));
      }
      toast.success(
        nextStatus === 'resolved'
          ? 'Ticket cerrado · chat y archivos borrados (resumen de auditoría guardado).'
          : 'Ticket reabierto.'
      );
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId('');
    }
  };

  const handleClaimCase = async (msg) => {
    setBusyId(msg.id);
    try {
      const res = await claimDriverInboxMessage(agency.id, msg.id);
      setMessages(prev => {
        const next = prev.map(x => (x.id === msg.id ? {
          ...x,
          status: 'in_progress',
          assigned_to_id: res.assigned_to_id,
          assigned_to_name: res.assigned_to_name,
          assigned_at: res.assigned_at
        } : x));
        emitPendingCount(next);
        return next;
      });
      toast.success(`Tomaste el caso de ${msg.driver_name}.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId('');
    }
  };

  const handleToggleChat = async (msg) => {
    if (openChatId === msg.id) {
      setOpenChatId(null);
      return;
    }
    setOpenChatId(msg.id);
    if (msg.status === 'resolved') {
      setThreadMap(prev => ({ ...prev, [msg.id]: [] }));
      return;
    }
    const cached = getCachedThread(msg.id);
    if (cached?.replies?.length) {
      setThreadMap(prev => ({ ...prev, [msg.id]: cached.replies }));
    } else {
      setThreadLoadingId(msg.id);
    }
    try {
      const needFull = cached?.replies?.length ? await hasUncachedMedia(cached.replies) : true;
      const after = (!needFull && cached?.lastCreatedAt) ? cached.lastCreatedAt : null;
      const res = await fetchAgencyThread(agency.id, msg.id, after);
      const merged = after ? mergeThreadReplies(cached?.replies || [], res.replies || []) : (res.replies || []);
      setThreadMap(prev => ({ ...prev, [msg.id]: merged }));
      setCachedThread(msg.id, merged);
    } catch (e) {
      if (!cached?.replies?.length) toast.error(e.message || 'No se pudo abrir el chat.');
    } finally {
      setThreadLoadingId('');
    }
  };

  const refreshSignedMediaUrl = async (msgId, mediaPath) => {
    try {
      const res = await fetchAgencyThread(agency.id, msgId, null);
      const list = Array.isArray(res.replies) ? res.replies : [];
      setThreadMap(prev => ({ ...prev, [msgId]: list }));
      setCachedThread(msgId, list);
      const hit = list.find(r => r.media_path === mediaPath);
      return hit?.media_url || '';
    } catch {
      return '';
    }
  };

  const applyReplyToState = (msg, res, previewText, nextStatus) => {
    if (nextStatus === 'resolved') {
      purgeTicketCache(msg.id, threadMap[msg.id] || []).catch(() => {});
      setThreadMap(prev => ({ ...prev, [msg.id]: [] }));
      setOpenChatId(cur => (cur === msg.id ? null : cur));
    } else if (res.reply) {
      setThreadMap(prev => {
        const merged = mergeThreadReplies(prev[msg.id] || [], [res.reply]);
        setCachedThread(msg.id, merged);
        return { ...prev, [msg.id]: merged };
      });
    }
    setMessages(prev => {
      const next = prev.map(x => (x.id === msg.id ? {
        ...x,
        reply_text: previewText,
        replied_at: res.repliedAt || new Date().toISOString(),
        status: nextStatus,
        assigned_to_name: res.assignedToName || x.assigned_to_name,
        resolved_at: nextStatus === 'resolved' ? new Date().toISOString() : x.resolved_at,
        resolved_by: res.resolvedBy || x.resolved_by,
        resolution_summary: res.resolutionSummary || x.resolution_summary,
        media_deleted_count: res.mediaDeletedCount ?? x.media_deleted_count
      } : x));
      emitPendingCount(next);
      return next;
    });
  };

  const handleSendTextReply = async (msg, textBody, markResolved = false) => {
    setBusyId(msg.id);
    try {
      const nextStatus = markResolved ? 'resolved' : 'in_progress';
      const res = await sendAgencyThreadReply({
        agencyId: agency.id,
        messageId: msg.id,
        body: textBody,
        status: nextStatus
      });
      applyReplyToState(msg, res, textBody, nextStatus);
      toast.success(markResolved ? 'Respuesta enviada y caso resuelto.' : 'Respuesta guardada en la App del repartidor.');
    } finally {
      setBusyId('');
    }
  };

  const handleSendMediaReply = async (msg, { blob, mime, mediaType, durationSec, caption, resolveToo }) => {
    setBusyId(msg.id);
    try {
      const up = await createAgencyChatMediaUpload(agency.id, msg.id, mime);
      await uploadBlobToSignedUrl(up.signedUrl, blob, up.mime);
      const nextStatus = resolveToo ? 'resolved' : 'in_progress';
      const res = await sendAgencyThreadReply({
        agencyId: agency.id,
        messageId: msg.id,
        body: caption || '',
        media_type: mediaType,
        media_path: up.path,
        media_mime: up.mime,
        media_duration_sec: durationSec,
        status: nextStatus
      });
      const preview = caption || (mediaType === 'audio' ? '🎤 Nota de voz' : '📷 Foto');
      applyReplyToState(msg, res, preview, nextStatus);
      toast.success(mediaType === 'audio' ? 'Nota de voz enviada a la App.' : 'Foto enviada a la App.');
    } finally {
      setBusyId('');
    }
  };

  const handleResetPinFromInbox = async (msg) => {
    if (!window.confirm(`¿Restablecer el PIN y la huella de ${msg.driver_name}?\n\nSe le notificará por Telegram y este aviso quedará marcado como resuelto.`)) {
      return;
    }
    setBusyId(msg.id);
    try {
      await resetDriverPinByAdmin(msg.driver_id);
      await updateDriverInboxStatus({ agencyId: agency.id, messageId: msg.id, status: 'resolved' }).catch(() => {});
      setMessages(prev => {
        const next = prev.map(x => (x.id === msg.id ? { ...x, status: 'resolved', resolved_at: new Date().toISOString() } : x));
        emitPendingCount(next);
        return next;
      });
      toast.success(`PIN de ${msg.driver_name} restablecido.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId('');
    }
  };

  const fmtDate = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <Inbox size={24} className="text-blue-500" />
            <span>Bandeja de Flota</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Mensajes de ayuda, solicitudes de reseteo de PIN, fallas y alertas enviados desde la App de Repartidor.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link
            to="/agencia/auditoria"
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${card}`}
          >
            <ClipboardList size={14} className="text-emerald-500" />
            <span>Ver Auditoría</span>
          </Link>
          <button
            type="button"
            onClick={load}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${card}`}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Activos (Sin resolver)</span>
          <p className="text-2xl font-black text-amber-500 tabular-nums mt-0.5">{stats.active}</p>
        </div>
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Reset PIN Activos</span>
          <p className="text-2xl font-black text-blue-500 tabular-nums mt-0.5">{stats.pinResets}</p>
        </div>
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Fallas / Seguridad</span>
          <p className="text-2xl font-black text-orange-500 tabular-nums mt-0.5">{stats.incidents}</p>
        </div>
        <Link to="/agencia/auditoria" className={`border rounded-2xl p-4 block hover:border-emerald-500/50 transition-colors ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Resueltos Hoy →</span>
          <p className="text-2xl font-black text-emerald-500 tabular-nums mt-0.5">{stats.resolvedToday}</p>
        </Link>
      </div>

      {/* Filtros */}
      <div className={`border rounded-2xl p-3 space-y-2.5 ${card}`}>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
            <input
              type="text"
              placeholder="Buscar por ticket (ej. INC-261231-001), nombre, placa o mensaje..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none ${input}`}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'active', label: 'Activos' },
              { id: 'pending', label: 'Pendientes' },
              { id: 'in_progress', label: 'En atención' },
              { id: 'resolved', label: 'Resueltos' },
              { id: 'all', label: 'Todos' }
            ].map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  statusFilter === s.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'Todos los tipos' },
            { id: 'help', label: 'Ayuda' },
            { id: 'pin_reset', label: 'Reset PIN' },
            { id: 'incident', label: 'Fallas / Accidentes' },
            { id: 'security_alert', label: 'Seguridad' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                typeFilter === t.id ? 'bg-slate-800 text-white border-slate-700' : `${sub} ${muted}`
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de avisos */}
      {loading ? (
        <div className={`border rounded-2xl p-10 text-center ${card}`}>
          <Loader2 size={24} className="animate-spin mx-auto text-blue-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className={`border border-dashed rounded-2xl p-10 text-center space-y-1.5 ${card}`}>
          <p className="font-bold text-sm">Sin avisos en esta vista</p>
          <p className={`text-xs ${muted}`}>
            Cuando un repartidor pulse <b>Ayuda</b>, <b>¿Olvidaste tu PIN?</b> o reporte una <b>Falla / Accidente</b> en la App, aparecerá aquí con sus datos completos.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(msg => {
            const tm = TYPE_META[msg.type] || TYPE_META.help;
            const sm = STATUS_META[msg.status] || STATUS_META.pending;
            const Icon = tm.icon;
            const hasGps = Number.isFinite(Number(msg.lat)) && Number.isFinite(Number(msg.lng)) && msg.lat !== null && msg.lng !== null;
            const waUrl = formatWhatsAppUrl(msg.driver_phone, `Hola ${msg.driver_name}, te escribo desde la central de ${agency?.name} sobre tu solicitud: ${msg.title || tm.label}.`);
            const isBusy = busyId === msg.id;
            const isChatOpen = openChatId === msg.id;
            const ticketCode = getDisplayTicketCode(msg);

            return (
              <div key={msg.id} className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${tm.badge}`}>
                      <Icon size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(ticketCode);
                            toast.success(`Ticket ${ticketCode} copiado`);
                          }}
                          className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md border inline-flex items-center gap-1 cursor-pointer hover:border-blue-500/60 ${sub} text-blue-500`}
                          title="Copiar número de ticket"
                        >
                          <span>{ticketCode}</span>
                          <Copy size={10} />
                        </button>
                        <span className="font-black text-sm">{msg.driver_name}</span>
                        {msg.driver_code && (
                          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${sub}`}>
                            {msg.driver_code}
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tm.badge}`}>
                          {tm.label}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sm.cls}`}>
                          {sm.label}
                        </span>
                        {msg.assigned_to_name && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Atiende: {msg.assigned_to_name}
                          </span>
                        )}
                      </div>
                      <p className={`text-[11px] font-mono mt-0.5 ${muted}`}>
                        TG: {msg.driver_id}
                        {msg.driver_phone ? ` · Tel: ${msg.driver_phone}` : ''}
                        {msg.vehicle_info ? ` · ${msg.vehicle_info}` : ''}
                        {msg.platform ? ` · ${msg.platform}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className={`text-[11px] font-mono shrink-0 flex items-center gap-1 ${muted}`}>
                    <Clock size={12} /> {fmtDate(msg.created_at)}
                  </span>
                </div>

                <div className={`border rounded-xl p-3 text-xs space-y-1 ${sub}`}>
                  {msg.title && <p className="font-bold">{msg.title}</p>}
                  <p className={muted}>{msg.message}</p>
                </div>

                {msg.resolution_summary && (
                  <div className={`border border-emerald-500/30 bg-emerald-500/10 rounded-xl p-3 text-xs space-y-1`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-[11px] text-emerald-500 flex items-center gap-1">
                        <FileText size={13} /> Resumen de auditoría · {ticketCode}
                      </span>
                      {Number(msg.media_deleted_count) > 0 && (
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${card} flex items-center gap-1`}>
                          <Trash2 size={10} className="text-emerald-500" /> {msg.media_deleted_count} archivo(s) liberado(s)
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-[11px] leading-relaxed">{msg.resolution_summary}</p>
                  </div>
                )}

                {msg.reply_text && !isChatOpen && !msg.resolution_summary && (
                  <div className="border border-emerald-500/30 bg-emerald-500/10 rounded-xl p-2.5 text-xs space-y-0.5">
                    <p className="font-bold text-emerald-500 text-[11px]">
                      Última respuesta en la App {msg.replied_at ? `· ${fmtDate(msg.replied_at)}` : ''}
                    </p>
                    <p className="truncate">{msg.reply_text}</p>
                  </div>
                )}

                {isChatOpen && (
                  <div className={`border rounded-2xl p-3 space-y-2.5 ${sub}`}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-blue-500">Chat interno (solo dentro de la App)</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setThreadLoadingId(msg.id);
                          try {
                            const res = await fetchAgencyThread(agency.id, msg.id);
                            setThreadMap(prev => ({ ...prev, [msg.id]: res.replies || [] }));
                          } catch {} finally { setThreadLoadingId(''); }
                        }}
                        className={`font-semibold cursor-pointer hover:underline ${muted}`}
                      >
                        Refrescar
                      </button>
                    </div>
                    {threadLoadingId === msg.id ? (
                      <div className="py-6 text-center"><Loader2 size={20} className="animate-spin mx-auto text-blue-500" /></div>
                    ) : (
                      <DriverChatThread
                        replies={threadMap[msg.id] || []}
                        viewerRole="supervisor"
                        isDark={isDark}
                        initialMessage={msg}
                        onRequestFreshUrls={(mp) => refreshSignedMediaUrl(msg.id, mp)}
                      />
                    )}
                    {msg.status === 'resolved' ? (
                      <p className={`text-[11px] text-center py-2 ${muted}`}>
                        Ticket cerrado · se conservaron únicamente los datos del resumen de auditoría.
                      </p>
                    ) : (
                      <DriverChatComposer
                        isDark={isDark}
                        busy={isBusy}
                        placeholder={`Responder a ${msg.driver_name} dentro de la App...`}
                        allowResolveButton
                        onSendText={(txt) => handleSendTextReply(msg, txt, false)}
                        onSendTextAndResolve={(txt) => handleSendTextReply(msg, txt, true)}
                        onSendMedia={(m) => handleSendMediaReply(msg, m)}
                      />
                    )}
                  </div>
                )}

                {/* Botones de acción en 1 clic */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(msg.type === 'pin_reset' || msg.type === 'security_alert') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleResetPinFromInbox(msg)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound size={13} /> Resetear PIN
                    </button>
                  )}

                  {hasGps && (
                    <a
                      href={`https://maps.google.com/?q=${Number(msg.lat).toFixed(6)},${Number(msg.lng).toFixed(6)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <MapPin size={13} /> Ver GPS
                    </a>
                  )}

                  {msg.status !== 'resolved' && !msg.assigned_to_name && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleClaimCase(msg)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <UserCheck size={13} /> Tomar caso
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleChat(msg)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isChatOpen ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                    }`}
                  >
                    <MessageSquare size={13} />
                    <span>{isChatOpen ? 'Cerrar Chat' : 'Abrir Chat (Texto/Foto/Audio)'}</span>
                  </button>

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5"
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </a>
                  )}

                  {msg.status !== 'resolved' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(msg, 'resolved')}
                      className="px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 text-xs font-bold flex items-center gap-1.5 cursor-pointer ml-auto disabled:opacity-50"
                    >
                      <CheckCircle2 size={13} /> Marcar Resuelto
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(msg, 'pending')}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ml-auto disabled:opacity-50 ${sub}`}
                    >
                      <RotateCcw size={13} /> Reabrir
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
