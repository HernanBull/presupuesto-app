import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Radio, Users, DollarSign, LogOut,
  Sun, Moon, Truck, BarChart3, MapPin, Calculator, MessageSquare
} from 'lucide-react';
import { clearAgencySession } from './services/agencyService';
import { supabase } from '../../supabaseClient';

const NAV_ITEMS = [
  { to: '/agencia/dashboard', label: 'Inicio', fullLabel: 'Panel Operativo', icon: LayoutDashboard },
  { to: '/agencia/despacho', label: 'Despacho', fullLabel: 'Despacho en Vivo', icon: Radio },
  { to: '/agencia/flota', label: 'Flota', fullLabel: 'Flota (Moto / Carro)', icon: Users },
  { to: '/agencia/alcance', label: 'Alcance', fullLabel: 'Alcance & Mapa', icon: MapPin },
  { to: '/agencia/tarifas', label: 'Tarifas', fullLabel: 'Tarifas y Zonas', icon: DollarSign },
  { to: '/agencia/reportes', label: 'Reportes', fullLabel: 'Reportes & Caja', icon: BarChart3 },
  { to: '/agencia/finanzas', label: 'Fórmula', fullLabel: 'Fórmula & Gastos', icon: Calculator },
  { to: '/agencia/comunicacion', label: 'Canal', fullLabel: 'Canal de Comunicación', icon: MessageSquare }
];

export default function AgencyLayout({ agency, sessionUser, onLogout }) {
  const navigate = useNavigate();
  const [isDark, setIsDark] = useState(() => {
    try { return localStorage.getItem('agency_theme') === 'dark'; } catch { return false; }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ to, fullLabel, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  isActive
                    ? isDark
                      ? 'bg-[#2F81F7] text-white'
                      : 'bg-[#0969DA] text-white'
                    : `${muted} ${hoverItem}`
                }`
              }
            >
              <Icon size={18} />
              <span>{fullLabel}</span>
            </NavLink>
          ))}
        </nav>

        <div className={`p-3 border-t space-y-2 ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
          <div className={`px-3 py-2 rounded-xl text-xs ${isDark ? 'bg-[#1C2128]' : 'bg-[#F3F4F6]'}`}>
            <p className="font-bold truncate">{sessionUser?.full_name || 'Dirección'}</p>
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
        <nav className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t grid grid-cols-6 px-1 py-1.5 ${surface}`}>
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold gap-0.5 transition-colors ${
                  isActive
                    ? isDark ? 'text-[#58A6FF] bg-[#2F81F7]/15' : 'text-[#0969DA] bg-[#0969DA]/10'
                    : muted
                }`
              }
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

