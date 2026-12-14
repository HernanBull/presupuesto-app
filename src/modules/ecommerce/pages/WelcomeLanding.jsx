import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  ShoppingBag, Store, Smartphone, ArrowRight, 
  ShieldCheck, Clock, Truck, ExternalLink, CheckCircle2
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import { 
  DeliveryRiderIllustration, 
  MerchantStoreIllustration, 
  MobileAppIllustration 
} from '../components/LandingIllustrations';
import MerchantTrialAuthModal from '../components/MerchantTrialAuthModal';

export default function WelcomeLanding() {
  const [bcvRate, setBcvRate] = useState(() => {
    return localStorage.getItem('axon_bcv_rate') || '887.30';
  });

  useEffect(() => {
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
            <ShieldCheck size={16} />
            <span>Acceso Restringido</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight leading-[1.1] mb-4 text-white">
            Plataforma en Cambio de Dirección
          </h1>

          <p className="text-sm sm:text-base text-zinc-300 font-medium mb-8 max-w-md leading-relaxed">
            El acceso para clientes y comerciantes se encuentra temporalmente deshabilitado mientras migramos a un nuevo dominio.
          </p>

          {/* Selector de Entrada: Cliente o Comerciante (Deshabilitado para clic) */}
          <div className="w-full max-w-lg grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 mb-8 px-2">
            {/* Opción 1: Soy Cliente (Bloqueado) */}
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="py-4 px-5 rounded-2xl sm:rounded-3xl shadow-2xl bg-gradient-to-r from-orange-500/60 via-orange-600/60 to-amber-500/60 text-white border border-white/20 cursor-not-allowed opacity-70 flex items-center gap-3.5 text-left select-none"
            >
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center shrink-0 border border-white/15 text-white">
                <ShoppingBag size={24} className="stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] uppercase tracking-wider font-extrabold text-amber-200 block">No disponible</span>
                <span className="text-base sm:text-lg font-black leading-tight block text-white">Soy Cliente</span>
                <span className="text-[11px] text-white/75 font-medium truncate block">Acceso deshabilitado</span>
              </div>
            </button>

            {/* Opción 2: Soy Comerciante (Bloqueado) */}
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="py-4 px-5 rounded-2xl sm:rounded-3xl shadow-2xl bg-black/50 backdrop-blur-md text-white border border-white/15 cursor-not-allowed opacity-70 flex items-center gap-3.5 text-left select-none"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 backdrop-blur-md flex items-center justify-center shrink-0 border border-amber-400/20 text-amber-400">
                <Store size={24} className="stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] uppercase tracking-wider font-extrabold text-amber-400 block">No disponible</span>
                <span className="text-base sm:text-lg font-black leading-tight block text-white">Soy Comerciante</span>
                <span className="text-[11px] text-zinc-300 font-medium truncate block">Acceso deshabilitado</span>
              </div>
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
