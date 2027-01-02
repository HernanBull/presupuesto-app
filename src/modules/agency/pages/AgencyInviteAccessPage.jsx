import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Truck, ShieldCheck, Lock, Eye, EyeOff, Loader2,
  AlertCircle, ArrowRight, Sparkles, CheckCircle2
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import { setAgencySession } from '../services/agencyService';
import { getRoleMeta, getDefaultRouteForRole } from '../services/agencyRoles';
import { verifyAgencyInviteToken, acceptAgencyInviteToken } from '../services/agencyTeamService';

export default function AgencyInviteAccessPage({ onLoginSuccess }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = (params.get('t') || '').trim();

  const [verifying, setVerifying] = useState(true);
  const [invite, setInvite] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!token) {
        if (active) {
          setErrorMsg('No se encontró ningún token de acceso en el enlace.');
          setVerifying(false);
        }
        return;
      }
      setVerifying(true);
      setErrorMsg('');
      try {
        const res = await verifyAgencyInviteToken(token);
        if (!active) return;
        setInvite(res.invite || null);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err.message || 'El enlace o código QR no es válido.');
      } finally {
        if (active) setVerifying(false);
      }
    };
    run();
    return () => { active = false; };
  }, [token]);

  const finishSession = async (email) => {
    const { data: agencyUser, error } = await supabase
      .from('delivery_agency_users')
      .select('*, delivery_agencies(*)')
      .ilike('email', email)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !agencyUser || !agencyUser.delivery_agencies) {
      throw new Error('No se pudo cargar el perfil de tu agencia.');
    }

    const { data: authData } = await supabase.auth.getUser();
    const session = {
      user: {
        id: agencyUser.id,
        email: agencyUser.email,
        full_name: agencyUser.full_name,
        role: agencyUser.role,
        permissions: agencyUser.permissions || null
      },
      agencyId: agencyUser.agency_id,
      authUserId: authData?.user?.id || agencyUser.auth_user_id || null
    };

    setAgencySession(session);
    toast.success(`Bienvenido a ${agencyUser.delivery_agencies.name}`);
    if (onLoginSuccess) onLoginSuccess(session, agencyUser.delivery_agencies);
    navigate(getDefaultRouteForRole(agencyUser.role, agencyUser.permissions), { replace: true });
  };

  const handleSetPassword = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await acceptAgencyInviteToken({ token, password });
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: res.email,
        password
      });
      if (signInErr) throw signInErr;
      await finishSession(res.email);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo completar la activación.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickQrLogin = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await acceptAgencyInviteToken({ token });
      if (!res.tokenHash) {
        throw new Error('No se pudo emitir la sesión temporal QR.');
      }
      const { error: otpErr } = await supabase.auth.verifyOtp({
        token_hash: res.tokenHash,
        type: 'magiclink'
      });
      if (otpErr) throw otpErr;
      await finishSession(res.email);
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo iniciar sesión con este QR.');
    } finally {
      setSubmitting(false);
    }
  };

  const roleMeta = invite ? getRoleMeta(invite.role) : null;

  return (
    <div className="min-h-screen bg-[#0D1117] text-[#E6EDF3] flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-[#161B22] border border-[#30363D] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="text-center">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-[#2F81F7]/15 border border-[#2F81F7]/30 text-[#58A6FF] items-center justify-center mb-3">
            <Truck size={28} />
          </div>
          <h1 className="text-xl font-black tracking-tight">Acceso de Equipo</h1>
          <p className="text-xs text-[#9DA7B3] mt-1">
            Portal seguro de agencias aliadas AxonMarket
          </p>
        </div>

        {verifying ? (
          <div className="py-10 text-center space-y-3">
            <Loader2 size={28} className="animate-spin mx-auto text-[#2F81F7]" />
            <p className="text-xs text-[#9DA7B3]">Verificando tu código QR...</p>
          </div>
        ) : !invite ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">Código QR no disponible</p>
                <p className="text-amber-200/90">{errorMsg}</p>
              </div>
            </div>
            <Link
              to="/agencia/login"
              className="w-full py-3 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <span>Ir al inicio de sesión normal</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Tarjeta de identidad */}
            <div className="p-4 rounded-2xl bg-[#0D1117] border border-[#30363D] space-y-2 text-center">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3]">
                {invite.agency?.name || 'Agencia'}
              </p>
              <p className="text-lg font-black">{invite.memberName}</p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${roleMeta.badgeClassDark}`}>
                  {roleMeta.label}
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#768390]">{invite.email}</p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {invite.inviteMode === 'quick_qr' ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs flex items-start gap-2">
                  <Sparkles size={15} className="shrink-0 mt-0.5 text-emerald-400" />
                  <span>Este es un acceso rápido autorizado por tu administrador. Pulsa el botón para ingresar sin contraseña.</span>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleQuickQrLogin}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : (
                    <>
                      <CheckCircle2 size={18} />
                      <span>Ingresar al Panel Ahora</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSetPassword} className="space-y-3.5">
                <p className="text-xs text-[#9DA7B3] text-center">
                  Crea tu contraseña personal para activar tu acceso y entrar de inmediato.
                </p>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1">
                    Nueva contraseña
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full pl-10 pr-10 py-2.5 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#768390] cursor-pointer"
                    >
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9DA7B3] mb-1">
                    Confirmar contraseña
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#768390]" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="Repite la contraseña"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#0D1117] border border-[#30363D] rounded-xl text-sm text-[#E6EDF3] placeholder-[#768390] focus:outline-none focus:border-[#2F81F7]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : (
                    <>
                      <span>Activar y Entrar</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>
            )}

            <div className="pt-3 border-t border-[#30363D] flex items-center justify-between text-[11px] text-[#768390]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald-400" />
                <span>Enlace verificado</span>
              </span>
              <Link to="/agencia/login" className="text-[#58A6FF] hover:underline font-semibold">
                Usar clave
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
