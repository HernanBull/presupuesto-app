import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import {
  ClipboardList, RefreshCw, Loader2, Search, Download, Copy, Check,
  FileText, Clock, Trash2, KeyRound, HelpCircle, AlertTriangle, ShieldAlert, Inbox
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  fetchDriverInboxMessages,
  getDisplayTicketCode,
  getVzlaDateKey
} from '../services/agencyService';

const TYPE_META = {
  help: { label: 'Soporte', short: 'SOP', icon: HelpCircle, badge: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  pin_reset: { label: 'Reset PIN', short: 'PIN', icon: KeyRound, badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  incident: { label: 'Falla / Accidente', short: 'INC', icon: AlertTriangle, badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30' },
  security_alert: { label: 'Seguridad', short: 'SEG', icon: ShieldAlert, badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30' }
};

function calcDurationMin(msg) {
  const start = msg?.created_at ? new Date(msg.created_at).getTime() : 0;
  const endIso = msg?.resolved_at || msg?.media_cleaned_at || null;
  const end = endIso ? new Date(endIso).getTime() : 0;
  if (start && end && end >= start) {
    return Math.max(1, Math.round((end - start) / 60000));
  }
  // Fallback: leer duración directamente desde resolution_summary (ej. "Duración: 17 h 3 min" o "Tiempo: 14 min")
  const txt = String(msg?.resolution_summary || '');
  const m = txt.match(/(?:Duración|Tiempo):\s*(?:(\d+)\s*h\s*)?(\d+)\s*min/i);
  if (m) {
    const hrs = Number(m[1] || 0);
    const mins = Number(m[2] || 0);
    const total = hrs * 60 + mins;
    if (total > 0) return total;
  }
  return null;
}

function fmtDuration(min) {
  if (!min || min <= 0) return '—';
  if (min >= 60) {
    const h = Math.floor(min / 60);
    const r = min % 60;
    return r > 0 ? `${h} h ${r} min` : `${h} h`;
  }
  return `${min} min`;
}

function buildFallbackSummary(msg) {
  const code = getDisplayTicketCode(msg);
  const tm = TYPE_META[msg.type] || TYPE_META.help;
  const dur = calcDurationMin(msg);
  const lines = [
    `Resumen de auditoría · Ticket ${code}`,
    `• Tipo: ${tm.label} — ${msg.driver_name || 'Repartidor'}${msg.driver_code ? ` (${msg.driver_code})` : ''}`,
    msg.resolved_by || msg.assigned_to_name
      ? `• Atendido por: ${msg.resolved_by || msg.assigned_to_name}${dur ? ` · Tiempo: ${dur} min` : ''}`
      : (dur ? `• Tiempo de resolución: ${dur} min` : null),
    msg.title ? `• Título: ${msg.title}` : null,
    msg.message ? `• Inicio: "${String(msg.message).trim()}"` : null,
    msg.reply_text ? `• Cierre: "${String(msg.reply_text).trim()}"` : null
  ].filter(Boolean);
  return lines.join('\n');
}

export default function AgencyTicketAuditPage() {
  const { agency, isDark } = useOutletContext();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  const [period, setPeriod] = useState('all'); // 'today' | '7d' | 'month' | 'all'
  const [typeFilter, setTypeFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [supervisorFilter, setSupervisorFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const load = useCallback(async () => {
    if (!agency?.id) return;
    setLoading(true);
    try {
      const res = await fetchDriverInboxMessages(agency.id);
      setMessages(res.items || []);
    } catch (e) {
      console.error(e);
      toast.error('No se pudo cargar el historial de tickets.');
    } finally {
      setLoading(false);
    }
  }, [agency?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const resolvedAll = useMemo(
    () => messages.filter(m => m.status === 'resolved'),
    [messages]
  );

  const driverOptions = useMemo(() => {
    const map = new Map();
    resolvedAll.forEach(m => {
      if (m.driver_id) map.set(String(m.driver_id), m.driver_name || String(m.driver_id));
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [resolvedAll]);

  const supervisorOptions = useMemo(() => {
    const set = new Set();
    resolvedAll.forEach(m => {
      const sup = m.resolved_by || m.assigned_to_name;
      if (sup) set.add(String(sup));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [resolvedAll]);

  const filtered = useMemo(() => {
    const todayKey = getVzlaDateKey();
    const monthKey = todayKey.slice(0, 7);
    const nowMs = Date.now();
    const q = search.trim().toLowerCase();

    return resolvedAll.filter(m => {
      const refDate = m.resolved_at || m.created_at;
      if (period !== 'all' && refDate) {
        const dKey = getVzlaDateKey(new Date(refDate));
        if (period === 'today' && dKey !== todayKey) return false;
        if (period === 'month' && !dKey.startsWith(monthKey)) return false;
        if (period === '7d' && (nowMs - new Date(refDate).getTime()) > 7 * 86400000) return false;
      }
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (driverFilter !== 'all' && String(m.driver_id) !== driverFilter) return false;
      const supName = m.resolved_by || m.assigned_to_name || '';
      if (supervisorFilter !== 'all' && supName !== supervisorFilter) return false;
      if (!q) return true;
      const summaryText = m.resolution_summary || buildFallbackSummary(m);
      return (
        getDisplayTicketCode(m).toLowerCase().includes(q) ||
        String(m.driver_name || '').toLowerCase().includes(q) ||
        String(m.driver_code || '').toLowerCase().includes(q) ||
        String(m.vehicle_info || '').toLowerCase().includes(q) ||
        String(m.title || '').toLowerCase().includes(q) ||
        String(m.message || '').toLowerCase().includes(q) ||
        String(summaryText).toLowerCase().includes(q)
      );
    }).sort((a, b) => new Date(b.resolved_at || b.created_at || 0).getTime() - new Date(a.resolved_at || a.created_at || 0).getTime());
  }, [resolvedAll, period, typeFilter, driverFilter, supervisorFilter, search]);

  const kpis = useMemo(() => {
    const total = filtered.length;
    const incidents = filtered.filter(m => m.type === 'incident' || m.type === 'security_alert').length;
    const durs = filtered.map(calcDurationMin).filter(n => typeof n === 'number');
    const avgMin = durs.length > 0 ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
    const filesFreed = filtered.reduce((a, m) => a + Number(m.media_deleted_count || 0), 0);
    return { total, incidents, avgMin, filesFreed };
  }, [filtered]);

  const fmtDate = (iso) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const copyText = (txt, key, label) => {
    navigator.clipboard.writeText(txt);
    setCopiedId(key);
    toast.success(label);
    setTimeout(() => setCopiedId(cur => (cur === key ? '' : cur)), 1600);
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      toast.error('No hay tickets para exportar en este filtro.');
      return;
    }
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' | ')}"`;
    const headers = [
      'Ticket', 'Tipo', 'Apertura', 'Cierre', 'Duración (min)',
      'Repartidor', 'Código', 'Vehículo', 'Teléfono', 'Supervisor',
      'Archivos Liberados', 'Resumen Auditoría'
    ];
    const rows = filtered.map(m => {
      const code = getDisplayTicketCode(m);
      const tm = TYPE_META[m.type] || TYPE_META.help;
      const summary = m.resolution_summary || buildFallbackSummary(m);
      return [
        code,
        tm.label,
        fmtDate(m.created_at),
        fmtDate(m.resolved_at),
        calcDurationMin(m) ?? '',
        m.driver_name || '',
        m.driver_code || '',
        m.vehicle_info || '',
        m.driver_phone || '',
        m.resolved_by || m.assigned_to_name || '',
        Number(m.media_deleted_count || 0),
        summary
      ].map(esc).join(';');
    });
    const csv = '\uFEFF' + [headers.map(esc).join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_tickets_${getVzlaDateKey()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exportados ${filtered.length} tickets a Excel (CSV).`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <ClipboardList size={24} className="text-emerald-500" />
            <span>Auditoría de Tickets</span>
          </h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Resúmenes permanentes de todos los casos cerrados (fallas, soporte, PIN y seguridad) sin saturar el almacenamiento.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/agencia/mensajes"
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${card}`}
          >
            <Inbox size={14} className="text-blue-500" />
            <span>Ir a Bandeja</span>
          </Link>
          <button
            type="button"
            onClick={load}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${card}`}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Tickets Resueltos</span>
          <p className="text-2xl font-black text-emerald-500 tabular-nums mt-0.5">{kpis.total}</p>
        </div>
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Fallas / Seguridad</span>
          <p className="text-2xl font-black text-orange-500 tabular-nums mt-0.5">{kpis.incidents}</p>
        </div>
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Tiempo Promedio</span>
          <p className="text-2xl font-black text-blue-500 tabular-nums mt-0.5">
            {fmtDuration(kpis.avgMin)}
          </p>
        </div>
        <div className={`border rounded-2xl p-4 ${card}`}>
          <span className={`text-[10px] font-bold uppercase ${muted}`}>Archivos Liberados</span>
          <p className="text-2xl font-black tabular-nums mt-0.5">{kpis.filesFreed}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className={`border rounded-2xl p-3 space-y-2.5 ${card}`}>
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
            <input
              type="text"
              placeholder="Buscar por ticket (ej. INC-261231-001), repartidor, supervisor o resumen..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none ${input}`}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'today', label: 'Hoy' },
              { id: '7d', label: '7 Días' },
              { id: 'month', label: 'Este Mes' },
              { id: 'all', label: 'Todo' }
            ].map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  period === p.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}>
            <option value="all">Todos los tipos</option>
            <option value="incident">Fallas / Accidentes (INC)</option>
            <option value="help">Soporte / Consulta (SOP)</option>
            <option value="pin_reset">Reset PIN (PIN)</option>
            <option value="security_alert">Seguridad (SEG)</option>
          </select>
          <select value={driverFilter} onChange={e => setDriverFilter(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}>
            <option value="all">Todos los repartidores</option>
            {driverOptions.map(d => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select value={supervisorFilter} onChange={e => setSupervisorFilter(e.target.value)} className={`px-3 py-2 rounded-xl border text-xs font-bold ${input}`}>
            <option value="all">Todos los supervisores</option>
            {supervisorOptions.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Lista de resúmenes */}
      {loading ? (
        <div className={`border rounded-2xl p-10 text-center ${card}`}>
          <Loader2 size={24} className="animate-spin mx-auto text-blue-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className={`border border-dashed rounded-2xl p-10 text-center space-y-1.5 ${card}`}>
          <p className="font-bold text-sm">Sin tickets cerrados en este filtro</p>
          <p className={`text-xs ${muted}`}>
            Cada vez que marques un caso como <b>Resuelto</b> en <b>Bandeja Flota</b>, su resumen permanente aparecerá aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(m => {
            const tm = TYPE_META[m.type] || TYPE_META.help;
            const Icon = tm.icon;
            const code = getDisplayTicketCode(m);
            const dur = calcDurationMin(m);
            const summary = m.resolution_summary || buildFallbackSummary(m);

            return (
              <div key={m.id} className={`border rounded-2xl p-4 space-y-3 ${card}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${tm.badge}`}>
                      <Icon size={18} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(code, `c-${m.id}`, `Ticket ${code} copiado`)}
                          className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md border inline-flex items-center gap-1 cursor-pointer text-blue-500 ${sub}`}
                        >
                          <span>{code}</span>
                          {copiedId === `c-${m.id}` ? <Check size={10} /> : <Copy size={10} />}
                        </button>
                        <span className="font-black text-sm">{m.driver_name}</span>
                        {m.driver_code && (
                          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${sub}`}>
                            {m.driver_code}
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tm.badge}`}>
                          {tm.label}
                        </span>
                      </div>
                      <p className={`text-[11px] font-mono ${muted}`}>
                        {m.vehicle_info ? `${m.vehicle_info} · ` : ''}
                        {m.driver_phone ? `Tel: ${m.driver_phone} · ` : ''}
                        Cerró: <b>{m.resolved_by || m.assigned_to_name || 'Supervisión'}</b>
                        {dur ? ` · ${fmtDuration(dur)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className={`text-[11px] font-mono shrink-0 flex flex-col sm:items-end gap-0.5 ${muted}`}>
                    <span className="flex items-center gap-1"><Clock size={12} /> {fmtDate(m.resolved_at || m.media_cleaned_at || m.created_at)}</span>
                    {Number(m.media_deleted_count) > 0 && (
                      <span className="text-[10px] text-emerald-500 flex items-center gap-1">
                        <Trash2 size={10} /> {m.media_deleted_count} archivo(s) liberado(s)
                      </span>
                    )}
                  </div>
                </div>

                {/* Resumen permanente de auditoría */}
                <div className="border border-emerald-500/30 bg-emerald-500/10 rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-emerald-500 flex items-center gap-1.5">
                      <FileText size={13} /> Resumen de auditoría
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(summary, `s-${m.id}`, 'Resumen copiado')}
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${card}`}
                    >
                      {copiedId === `s-${m.id}` ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                      <span>Copiar resumen</span>
                    </button>
                  </div>
                  <p className="text-xs whitespace-pre-wrap leading-relaxed">{summary}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

