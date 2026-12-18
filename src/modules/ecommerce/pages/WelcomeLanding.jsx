import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  ShoppingBag, Store, Smartphone, ArrowRight, 
  ShieldCheck, Clock, Truck, ExternalLink, CheckCircle2, KeyRound, Lock, Unlock
} from 'lucide-react';
import { isPortalUnlocked, unlockPortalWithCode, lockPortalAccess } from '../utils/portalAccess';
import { supabase } from '../../../supabaseClient';
import { 
  DeliveryRiderIllustration, 
  MerchantStoreIllustration, 
  MobileAppIllustration 
} from '../components/LandingIllustrations';
import MerchantTrialAuthModal from '../components/MerchantTrialAuthModal';

export default function WelcomeLanding() {
  const navigate = useNavigate();
  const [accessCode, setAccessCode] = useState('');
  const [unlocked, setUnlocked] = useState(() => isPortalUnlocked());
  const [codeError, setCodeError] = useState('');
  const [bcvRate, setBcvRate] = useState(() => {
    return localStorage.getItem('axon_bcv_rate') || '887.30';
  });

  const handleUnlockSubmit = (e) => {
    e.preventDefault();
    if (unlockPortalWithCode(accessCode)) {
      setUnlocked(true);
      setCodeError('');
      setAccessCode('');
    } else {
      setCodeError('Código incorrecto. Intenta nuevamente.');
    }
  };

  const handleLock = () => {
    lockPortalAccess();
    setUnlocked(false);
    setCodeError('');
  };

  useEffect(() => {
    try {
      const preferredSlug = localStorage.getItem('axon_qr_preferred_store');
      if (preferredSlug) {
        navigate(`/tienda/${preferredSlug}?qr=1`, { replace: true });
        return;
      }
    } catch {}

    const fetchBcvRate = async () => {
      try {
        const res = await fetch('https://axonmarket-api.onrender.com/api/bcv');
        const data = await res.json();
        if (res.ok && data?.rate) {
          const formatted = Number(data.rate).toFixed(2);
          setBcvRate(formatted);
          localStorage.setItem('axon_bcv_rate', formatted);
        } else if (data?.fallbackRate) {
          const formatted = Number(data.fallbackRate).toFixed(2);
          setBcvRate(formatted);
          localStorage.setItem('axon_bcv_rate', formatted);
        }
      } catch (err) {
        console.error('Error fetching BCV rate in WelcomeLanding:', err);
      }
    };
    fetchBcvRate();
  }, []);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-zinc-950 text-white font-sans flex flex-col">
      <section
        className="relative overflow-hidden text-white flex flex-col justify-center items-center min-h-screen px-4 sm:px-6 py-12"
        style={{
          background: 'linear-gradient(rgba(0, 0, 0, 0.72), rgba(0, 0, 0, 0.88)), url(/landing-hero.jpg) center center / cover no-repeat',
        }}
      >
        <div className="max-w-xl mx-auto w-full text-center flex flex-col items-center justify-center relative z-20">
          <div className="inline-flex items-center gap-2.5 mb-6 px-4 py-2 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-black uppercase tracking-widest">
            {unlocked ? <Unlock size={16} className="text-emerald-400" /> : <ShieldCheck size={16} />}
            <span>{unlocked ? 'Acceso Desbloqueado' : 'Acceso con Código'}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight leading-[1.1] mb-4 text-white">
            {unlocked ? 'Selecciona tu Modo de Entrada' : 'Ingresa tu Código de Acceso'}
          </h1>

          <p className="text-sm sm:text-base text-zinc-300 font-medium mb-6 max-w-md leading-relaxed">
            {unlocked
              ? 'Ya puedes ingresar como Cliente para explorar tiendas o como Comerciante para gestionar tu negocio.'
              : 'Introduce el código maestro para habilitar el acceso al modo Cliente o Comerciante.'}
          </p>

          {!unlocked ? (
            <form onSubmit={handleUnlockSubmit} className="w-full max-w-sm mb-7 px-2">
              <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-1.5 shadow-xl">
                <div className="pl-3 text-amber-400 shrink-0">
                  <KeyRound size={18} />
                </div>
                <input
                  type="password"
                  value={accessCode}
                  onChange={(e) => {
                    setAccessCode(e.target.value);
                    if (codeError) setCodeError('');
                  }}
                  placeholder="Código de acceso..."
                  className="flex-1 bg-transparent text-white placeholder-zinc-400 text-sm font-bold px-2 py-2 outline-none tracking-wider"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs uppercase tracking-wider transition-colors cursor-pointer shrink-0"
                >
                  Entrar
                </button>
              </div>
              {codeError && (
                <p className="text-xs font-bold text-rose-400 mt-2">{codeError}</p>
              )}
            </form>
          ) : (
            <div className="mb-6 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-bold">
                <CheckCircle2 size={14} /> Modo habilitado
              </span>
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Lock size={12} /> Bloquear
              </button>
            </div>
          )}

          {/* Selector de Entrada: Cliente o Comerciante */}
          <div className="w-full max-w-lg grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 mb-8 px-2">
            {/* Opción 1: Soy Cliente */}
            <button
              type="button"
              disabled={!unlocked}
              aria-disabled={!unlocked}
              onClick={() => unlocked && navigate('/explorar')}
              className={`py-4 px-5 rounded-2xl sm:rounded-3xl shadow-2xl border flex items-center gap-3.5 text-left transition-all ${
                unlocked
                  ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 text-white border-white/25 hover:scale-[1.02] active:scale-[0.98] cursor-pointer'
                  : 'bg-gradient-to-r from-orange-500/50 via-orange-600/50 to-amber-500/50 text-white border-white/15 cursor-not-allowed opacity-60 select-none'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center shrink-0 border border-white/15 text-white">
                <ShoppingBag size={24} className="stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] uppercase tracking-wider font-extrabold text-amber-200 block">
                  {unlocked ? 'Explorar' : 'Requiere código'}
                </span>
                <span className="text-base sm:text-lg font-black leading-tight block text-white">Soy Cliente</span>
                <span className="text-[11px] text-white/80 font-medium truncate block">
                  {unlocked ? 'Entrar a vitrinas y catálogo' : 'Acceso bloqueado'}
                </span>
              </div>
              {unlocked && <ArrowRight size={18} className="shrink-0 text-white/90" />}
            </button>

            {/* Opción 2: Soy Comerciante */}
            <button
              type="button"
              disabled={!unlocked}
              aria-disabled={!unlocked}
              onClick={() => {
                if (!unlocked) return;
                localStorage.removeItem('axon_picker_mode');
                localStorage.removeItem('axon_cashier_mode');
                localStorage.removeItem('axonpos_active_user_role');
                localStorage.removeItem('axonpos_active_user_name');
                localStorage.removeItem('axon_active_shift');
                navigate('/merchant/login');
              }}
              className={`py-4 px-5 rounded-2xl sm:rounded-3xl shadow-2xl border flex items-center gap-3.5 text-left transition-all ${
                unlocked
                  ? 'bg-zinc-900/90 hover:bg-zinc-800 text-white border-amber-400/40 hover:scale-[1.02] active:scale-[0.98] cursor-pointer'
                  : 'bg-black/50 backdrop-blur-md text-white border-white/15 cursor-not-allowed opacity-60 select-none'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 backdrop-blur-md flex items-center justify-center shrink-0 border border-amber-400/20 text-amber-400">
                <Store size={24} className="stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] uppercase tracking-wider font-extrabold text-amber-400 block">
                  {unlocked ? 'Panel Admin' : 'Requiere código'}
                </span>
                <span className="text-base sm:text-lg font-black leading-tight block text-white">Soy Comerciante</span>
                <span className="text-[11px] text-zinc-300 font-medium truncate block">
                  {unlocked ? 'Gestionar tienda y ventas' : 'Acceso bloqueado'}
                </span>
              </div>
              {unlocked && <ArrowRight size={18} className="shrink-0 text-amber-400" />}
            </button>
          </div>

          <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/20 text-xs font-semibold text-white shadow-xl">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-zinc-300 font-medium">Tasa Oficial BCV:</span>
            <span className="font-black text-amber-300 tracking-wide text-xs sm:text-sm">
              Bs. {Number(bcvRate || 887.30).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] text-zinc-400 font-normal">/ USD</span>
          </div>
        </div>
      </section>
    </div>
  );
}
