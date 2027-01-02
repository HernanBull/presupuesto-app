import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Radio, Users, DollarSign, LogOut,
  Sun, Moon, Truck, BarChart3, MapPin, Calculator, MessageSquare, Inbox, ClipboardList, UserCog
} from 'lucide-react';
import { clearAgencySession, fetchDriverInboxMessages, sendAgencyHeartbeat } from './services/agencyService';
import { hasAgencyPermission, getRoleMeta, getRoleBadgeClass } from './services/agencyRoles';
import { supabase } from '../../supabaseClient';

const NAV_ITEMS = [
  { key: 'dashboard', to: '/agencia/dashboard', label: 'Inicio', fullLabel: 'Panel Operativo', icon: LayoutDashboard },
  { key: 'despacho', to: '/agencia/despacho', label: 'Despacho', fullLabel: 'Despacho en Vivo', icon: Radio },
  { key: 'flota', to: '/agencia/flota', label: 'Flota', fullLabel: 'Flota (Moto / Carro)', icon: Users },
  { key: 'alcance', to: '/agencia/alcance', label: 'Alcance', fullLabel: 'Alcance & Mapa', icon: MapPin },
  { key: 'tarifas', to: '/agencia/tarifas', label: 'Tarifas', fullLabel: 'Tarifas y Zonas', icon: DollarSign },
  { key: 'reportes', to: '/agencia/reportes', label: 'Reportes', fullLabel: 'Reportes & Caja', icon: BarChart3 },
  { key: 'finanzas', to: '/agencia/finanzas', label: 'Fórmula', fullLabel: 'Fórmula & Gastos', icon: Calculator },
  { key: 'comunicacion', to: '/agencia/comunicacion', label: 'Canal', fullLabel: 'Canal de Comunicación', icon: MessageSquare },
  { key: 'mensajes', to: '/agencia/mensajes', label: 'Bandeja', fullLabel: 'Bandeja Flota', icon: Inbox, hasBadge: true },
  { key: 'auditoria', to: '/agencia/auditoria', label: 'Auditoría', fullLabel: 'Auditoría Tickets', icon: ClipboardList },
  { key: 'equipo', to: '/agencia/equipo', label: 'Equipo', fullLabel: 'Equipo & Roles', icon: UserCog }
];

export default function AgencyLayout({ agency, sessionUser, onLogout }) {
  const navigate = useNavigate();
  const [isDark, setIsDark] = useState(() => {
    try { return localStorage.getItem('agency_theme') === 'dark'; } catch { return false; }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingInboxCount, setPendingInboxCount] = useState(0);

  useEffect(() => {
    let active = true;
    if (!agency?.id) return undefined;
    const refreshCount = async () => {
      try {
        const res = await fetchDriverInboxMessages(agency.id, agency.working_hours);
        if (!active) return;
        const c = (res.items || []).filter(m => m.status !== 'resolved').length;
        setPendingInboxCount(c);
      } catch {}
    };
    refreshCount();
    const onCustomCount = (e) => {
      if (typeof e?.detail === 'number') setPendingInboxCount(e.detail);
    };
    window.addEventListener('axon:driver-inbox-count', onCustomCount);
    const ch = supabase
      .channel(`agency-layout-inbox-${agency.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'delivery_driver_messages', filter: `agency_id=eq.${agency.id}` },
        refreshCount
      )
      .subscribe();
    return () => {
      active = false;
      window.removeEventListener('axon:driver-inbox-count', onCustomCount);
      supabase.removeChannel(ch);
    };
  }, [agency?.id]);

  // Heartbeat silencioso cada 60s para que los repartidores vean "En línea" sin saturar el servidor
  useEffect(() => {
    if (!agency?.id) return undefined;
    sendAgencyHeartbeat(agency.id);
    const t = setInterval(() => {
      if (!document.hidden) sendAgencyHeartbeat(agency.id);
    }, 60000);
    return () => clearInterval(t);
  }, [agency?.id]);

  const toggleDark = () => {
    setIsDark(prev => {
      const next = !prev;
      try { localStorage.setItem('agency_theme', next ? 'dark' : 'light'); } catch {}
      return next;
    });
  };

  const handleLogout = async () => {
    try { await supabase.auth.signOut(); } catch {}
    clearAgencySession();
    if (onLogout) onLogout();
    navigate('/agencia/login', { replace: true });
  };

  const visibleNavItems = NAV_ITEMS.filter(item => hasAgencyPermission(sessionUser, item.key));
  const roleMeta = getRoleMeta(sessionUser?.role || 'owner');

  // Tokens ergonómicos (GitHub Dark Dimmed / Stripe Light)
  const bg = isDark ? 'bg-[#0D1117] text-[#E6EDF3]' : 'bg-[#F6F8FA] text-[#1F2328]';
  const surface = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const hoverItem = isDark ? 'hover:bg-[#262C36] hover:text-[#E6EDF3]' : 'hover:bg-[#EBEEF2] hover:text-[#1F2328]';

  return (
    <div className={`min-h-screen flex ${bg} transition-colors duration-200 font-sans`}>
      {/* Sidebar Desktop */}
      <aside className={`hidden lg:flex lg:flex-col lg:w-64 shrink-0 border-r sticky top-0 h-screen ${surface}`}>
        <div className={`p-5 border-b ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
              <Truck size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-sm leading-tight truncate">
                {agency?.name || 'Agencia Delivery'}
              </h1>
              <p className={`text-[11px] font-semibold flex items-center gap-1.5 mt-0.5 ${muted}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${agency?.is_active !== false ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {agency?.is_active !== false ? 'Telegram activo' : 'En pausa'}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map(({ to, fullLabel, icon: Icon, hasBadge }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  isActive
                    ? isDark
                      ? 'bg-[#2F81F7] text-white'
                      : 'bg-[#0969DA] text-white'
                    : `${muted} ${hoverItem}`
                }`
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon size={18} className="shrink-0" />
                <span className="truncate">{fullLabel}</span>
              </span>
              {hasBadge && pendingInboxCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black tabular-nums shrink-0">
                  {pendingInboxCount > 99 ? '99+' : pendingInboxCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className={`p-3 border-t space-y-2 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div className={`px-3 py-2 rounded-xl text-xs space-y-1 ${isDark ? 'bg-[#1C2128]' : 'bg-[#F3F4F6]'}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold truncate">{sessionUser?.full_name || 'Dirección'}</p>
              <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full border shrink-0 ${getRoleBadgeClass(sessionUser?.role || 'owner', isDark)}`}>
                {roleMeta.shortLabel}
              </span>
            </div>
            <p className={`text-[11px] truncate ${muted}`}>{sessionUser?.email || 'Portal de Agencia'}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDark}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${surface} ${hoverItem}`}
            >
              {isDark ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} />}
              <span>{isDark ? 'Claro' : 'Oscuro'}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${surface} ${hoverItem}`}
              title="Cerrar sesión"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header className={`lg:hidden sticky top-0 z-30 border-b px-3.5 py-3 flex items-center justify-between gap-2 ${surface}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600/15 text-blue-500 flex items-center justify-center shrink-0">
              <Truck size={17} />
            </div>
            <div className="min-w-0">
              <p className="font-black text-sm leading-tight truncate">{agency?.name || 'Portal Agencia'}</p>
              <p className={`text-[10px] font-semibold flex items-center gap-1 ${muted}`}>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {agency?.city || 'Logística'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleDark}
              className={`p-2 rounded-xl border cursor-pointer ${surface}`}
              title={isDark ? 'Modo claro' : 'Modo oscuro'}
            >
              {isDark ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={`p-2 rounded-xl border cursor-pointer ${surface}`}
              title="Salir"
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-6xl w-full mx-auto">
          <Outlet context={{ agency, sessionUser, isDark }} />
        </main>

        {/* Mobile Fixed Bottom Nav (compact scrollable bar) */}
        <nav className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t flex overflow-x-auto gap-0.5 px-1.5 py-1.5 ${surface}`}>
          {visibleNavItems.map(({ to, label, icon: Icon, hasBadge }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center shrink-0 min-w-[60px] flex-1 px-1 py-1.5 rounded-xl text-[10px] font-bold gap-0.5 transition-colors ${
                  isActive
                    ? isDark ? 'text-[#58A6FF] bg-[#2F81F7]/15' : 'text-[#0969DA] bg-[#0969DA]/10'
                    : muted
                }`
              }
            >
              <Icon size={18} />
              <span>{label}</span>
              {hasBadge && pendingInboxCount > 0 && (
                <span className="absolute top-1 right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                  {pendingInboxCount > 9 ? '9+' : pendingInboxCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

