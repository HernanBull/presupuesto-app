import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, Mail, Lock, KeyRound, ArrowRight, Loader2, ShieldCheck, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import { setAgencySession } from '../services/agencyService';

export default function AgencyLoginPage({ onLoginSuccess }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState('credentials'); // 'credentials' | 'code'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agencyCode, setAgencyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCredentialsLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password
      });
      if (authErr) throw authErr;

      const { data: agencyUser, error: uErr } = await supabase
        .from('delivery_agency_users')
        .select('*, delivery_agencies(*)')
        .ilike('email', cleanEmail)
        .eq('is_active', true)
        .maybeSingle();

      if (uErr || !agencyUser || !agencyUser.delivery_agencies) {
        throw new Error('Tu cuenta no está vinculada a ninguna agencia de delivery activa.');
      }

      const session = {
        user: {
          id: agencyUser.id,
          email: agencyUser.email,
          full_name: agencyUser.full_name,
          role: agencyUser.role
        },
        agencyId: agencyUser.agency_id,
        authUserId: authData?.user?.id || null
      };
      setAgencySession(session);
      toast.success(`Bienvenido a ${agencyUser.delivery_agencies.name}`);
      if (onLoginSuccess) onLoginSuccess(session, agencyUser.delivery_agencies);
      navigate('/agencia/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Credenciales inválidas. Verifica tu correo y contraseña.');
    } finally {
      setLoading(false);
    }
  };

  const handleCodeLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanCode = agencyCode.trim().toUpperCase();
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanCode) throw new Error('Ingresa el código de tu agencia.');

      // Buscar por access_code o code (ej. AXM-CAG)
      const { data: agencies } = await supabase
        .from('delivery_agencies')
        .select('*')
        .eq('is_active', true);

      const matched = (agencies || []).find(a =>
        (a.access_code && a.access_code.trim().toUpperCase() === cleanCode) ||
        (a.code && a.code.trim().toUpperCase() === cleanCode)
      );

      if (!matched) {
        throw new Error('Código de agencia no encontrado o agencia inactiva.');
      }

      // Verificar si el usuario existe en delivery_agency_users para esa agencia
      let userInfo = {
        id: `code-${matched.id}`,
        email: cleanEmail || `${cleanCode.toLowerCase()}@agencia.axonmarket.vip`,
        full_name: matched.contact_name || `Dirección ${matched.name}`,
        role: 'owner'
      };

      if (cleanEmail) {
        try {
          const { data: dbUser } = await supabase
            .from('delivery_agency_users')
            .select('*')
            .eq('agency_id', matched.id)
            .ilike('email', cleanEmail)
            .eq('is_active', true)
            .maybeSingle();
          if (dbUser) {
            userInfo = {
              id: dbUser.id,
              email: dbUser.email,
              full_name: dbUser.full_name,
              role: dbUser.role
            };
          }
        } catch {}
      }

      const session = { user: userInfo, agencyId: matched.id };
      setAgencySession(session);
      toast.success(`Acceso concedido a ${matched.name}`);
      if (onLoginSuccess) onLoginSuccess(session, matched);
      navigate('/agencia/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'No se pudo validar el código de agencia.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-[#161B22] border border-[#30363D] rounded-3xl p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-[#2F81F7]/15 border border-[#2F81F7]/30 text-[#58A6FF] items-center justify-center mb-3">
            <Truck size={28} />
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#E6EDF3]">
            Portal de Agencia
          </h1>
          <p className="text-xs sm:text-sm text-[#9DA7B3] mt-1">
            Control de tarifas (Moto / Carro), flota y despacho en vivo
          </p>
        </div>

        {/* Tabs de acceso */}
        <div className="grid grid-cols-2 gap-1.5 bg-[#0D1117] border border-[#30363D] p-1 rounded-xl mb-5">
          <button
            type="button"
            onClick={() => { setMode('code'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'code' ? 'bg-[#2F81F7] text-white' : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
            }`}
          >
            Código de Agencia
          </button>
          <button
            type="button"
            onClick={() => { setMode('credentials'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'credentials' ? 'bg-[#2F81F7] text-white' : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
            }`}
          >
            Correo y Clave
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#F85149]/12 border border-[#F85149]/30 text-[#F85149] text-xs font-medium flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'code' ? (
          <form onSubmit={handleCodeLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1.5">
                Código de Agencia *
              </label>
              <div className="relative">
                <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                <input
                  type="text"
                  required
                  value={agencyCode}
                  onChange={e => setAgencyCode(e.target.value.toUpperCase())}
                  placeholder="Ej. AXM-CAG"
                  className="w-full pl-10 pr-4 py-3 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm font-mono uppercase text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1.5">
                Correo del Directivo (opcional)
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="director@tuagencia.com"
                  className="w-full pl-10 pr-4 py-3 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <><span>Ingresar al Portal</span><ArrowRight size={16} /></>}
            </button>
          </form>
        ) : (
          <form onSubmit={handleCredentialsLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1.5">
                Correo Electrónico
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="admin@tuagencia.com"
                  className="w-full pl-10 pr-4 py-3 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <><span>Iniciar Sesión</span><ArrowRight size={16} /></>}
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-[#30363D] flex items-center justify-between text-[11px] text-[#768390]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-[#3FB950]" />
            Red Logística AxonMarket
          </span>
          <a href="/" className="text-[#58A6FF] hover:underline font-semibold">
            Ir a AxonMarket
          </a>
        </div>
      </div>
    </div>
  );
}

