import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingBag, Store, ArrowRight,
  ExternalLink, CheckCircle2
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import {
  DeliveryRiderIllustration,
  MerchantStoreIllustration,
  MobileAppIllustration
} from '../components/LandingIllustrations';
import MerchantTrialAuthModal from '../components/MerchantTrialAuthModal';
import CustomerAuthModal from '../components/CustomerAuthModal';
import ProfileWizardModal from '../components/ProfileWizardModal';
import LandingStoresMap from '../components/LandingStoresMap';

const HERO_TYPEWRITER_PHRASES = [
  'entregas rápidas y directas sin intermediarios.',
  'tus pedidos llegan directo a tus clientes.',
  'vende más y haz crecer tu negocio local.',
  'logística y vitrina en tiempo real para ti.',
];

export default function WelcomeLanding() {
  const navigate = useNavigate();
  const [showMerchantTrialModal, setShowMerchantTrialModal] = useState(false);
  const [merchantTrialInitialMode, setMerchantTrialInitialMode] = useState('register');
  const [showCustomerAuthModal, setShowCustomerAuthModal] = useState(false);
  const [showProfileWizard, setShowProfileWizard] = useState(false);
  const [wizardCustomer, setWizardCustomer] = useState(null);
  const [wizardInitialStep, setWizardInitialStep] = useState(0);
  const [activeSession, setActiveSession] = useState(null);
  const [trustedBrands, setTrustedBrands] = useState([]);
  const [brandsVisible, setBrandsVisible] = useState(true);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [typedLength, setTypedLength] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  const isAppInstalledForCustomer = (cust) => {
    if (typeof window !== 'undefined') {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true;
      if (isStandalone) return true;
      if (localStorage.getItem('AxonMarket_pwa_installed') === 'true') return true;
    }
    const rawPay = cust?.payment_profile;
    const firstPay = Array.isArray(rawPay) ? rawPay[0] : rawPay;
    return firstPay?.app_installed === true;
  };

  const handleClientEntry = () => {
    try {
      const saved = localStorage.getItem('ecommerce_current_customer');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && (parsed.id || parsed.email)) {
          if (!parsed.phone || !parsed.doc_id || !parsed.address) {
            setWizardCustomer(parsed);
            setWizardInitialStep(0);
            setShowProfileWizard(true);
            return;
          }
          if (!isAppInstalledForCustomer(parsed)) {
            setWizardCustomer(parsed);
            setWizardInitialStep(4);
            setShowProfileWizard(true);
            return;
          }
          navigate('/explorar');
          return;
        }
      }
    } catch {}
    setShowCustomerAuthModal(true);
  };

  // Animación tipo máquina de escribir rotando varias frases en el Hero
  useEffect(() => {
    const currentPhrase = HERO_TYPEWRITER_PHRASES[phraseIndex];
    let timeoutId;

    if (!isDeleting && typedLength < currentPhrase.length) {
      timeoutId = setTimeout(() => {
        setTypedLength((prev) => prev + 1);
      }, 45);
    } else if (!isDeleting && typedLength === currentPhrase.length) {
      timeoutId = setTimeout(() => {
        setIsDeleting(true);
      }, 2600);
    } else if (isDeleting && typedLength > 0) {
      timeoutId = setTimeout(() => {
        setTypedLength((prev) => prev - 1);
      }, 22);
    } else if (isDeleting && typedLength === 0) {
      setIsDeleting(false);
      setPhraseIndex((prev) => (prev + 1) % HERO_TYPEWRITER_PHRASES.length);
    }

    return () => clearTimeout(timeoutId);
  }, [typedLength, isDeleting, phraseIndex]);

  useEffect(() => {
    const fetchTrustedBrands = async () => {
      try {
        const { data } = await supabase
          .from('platform_settings')
          .select('key, value')
          .in('key', ['landing_trusted_brands', 'landing_brands_visible']);

        const brandsRow = data?.find((r) => r.key === 'landing_trusted_brands');
        const visibleRow = data?.find((r) => r.key === 'landing_brands_visible');

        if (visibleRow !== undefined) {
          setBrandsVisible(visibleRow.value !== 'false');
        }
        if (brandsRow?.value) {
          const parsed = JSON.parse(brandsRow.value);
          if (Array.isArray(parsed)) {
            setTrustedBrands(parsed.filter((b) => b && b.active !== false && b.logoUrl));
          }
        }
      } catch (e) {
        console.warn('Error cargando marcas en WelcomeLanding:', e);
      }
    };
    fetchTrustedBrands();
  }, []);

  // Detección de sesión activa previa (Cliente o Comerciante)
  useEffect(() => {
    try {
      const savedCustomer = localStorage.getItem('ecommerce_current_customer');
      const savedMerchant = localStorage.getItem('activeWorkspace');
      if (savedCustomer) {
        const parsed = JSON.parse(savedCustomer);
        setActiveSession({
          type: 'customer',
          label: parsed?.name || parsed?.email?.split('@')[0] || 'Cliente',
          path: '/explorar'
        });
      } else if (savedMerchant) {
        const storeName = localStorage.getItem('storeSlug') || 'Mi Tienda';
        setActiveSession({
          type: 'merchant',
          label: storeName,
          path: '/dashboard'
        });
      }
    } catch (e) {
      console.warn('Error reading active session in WelcomeLanding:', e);
    }
  }, []);

  // Limpieza de estados anteriores que forzaban el modo comerciante
  useEffect(() => {
    try {
      localStorage.removeItem('is_merchant_app');
    } catch (e) {}
  }, []);

  // Tasa Oficial BCV en vivo (con caché local inmediata para evitar parpadeo)
  const [bcvRate, setBcvRate] = useState(() => {
    return localStorage.getItem('axon_bcv_rate') || '947.40';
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
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-white text-zinc-900 font-sans selection:bg-orange-500 selection:text-white flex flex-col">

      {/* 0. HEADER BLANCO CON LOGO AXONMARKET */}
      <header className="w-full bg-white/95 backdrop-blur-md border-b border-slate-100 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center cursor-pointer group"
          >
            <img
              src="/axonmarket-brand-logo.png"
              alt="AxonMarket"
              className="h-9 sm:h-11 w-auto object-contain group-hover:scale-[1.03] transition-transform"
            />
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={handleClientEntry}
              className="hover:text-slate-950 transition-colors cursor-pointer"
            >
              Clientes
            </button>
            <button
              type="button"
              onClick={() => navigate('/merchant/login')}
              className="hover:text-slate-950 transition-colors cursor-pointer"
            >
              Comercios
            </button>
            <a
              href="#ecosistema"
              className="hover:text-slate-950 transition-colors"
            >
              Ecosistema
            </a>
            <button
              type="button"
              onClick={() => navigate('/legal/terminos')}
              className="hover:text-slate-950 transition-colors cursor-pointer"
            >
              Términos
            </button>
          </nav>
        </div>
      </header>

      {/* 1. HERO DIVIDIDO CON FONDO DELIVERY Y CANASTA AXONMARKET */}
      <section className="relative bg-white overflow-hidden">
        {/* Fondo derecho full-bleed (solo desktop) */}
        <div className="hidden lg:block absolute inset-y-0 right-0 w-1/2 bg-gradient-to-br from-orange-50 via-amber-50/80 to-slate-100 pointer-events-none z-0">
          <svg
            viewBox="0 0 120 600"
            preserveAspectRatio="none"
            className="absolute left-0 top-0 bottom-0 h-full w-24 text-white"
          >
            <path
              d="M0,0 L78,0 C22,180 12,410 86,600 L0,600 Z"
              fill="currentColor"
            />
          </svg>
        </div>

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[560px] lg:min-h-[620px] relative z-10">
          {/* Columna Izquierda: Titular, Subtítulo y Botones */}
          <div className="lg:col-span-6 px-4 sm:px-8 lg:px-10 py-10 sm:py-14 lg:py-16 flex flex-col justify-center relative z-20">
            <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-black text-slate-900 tracking-tight leading-[1.12] mb-5">
              Comercio local y entregas en tiempo real:{' '}
              <span className="text-orange-600 inline">
                {HERO_TYPEWRITER_PHRASES[phraseIndex].slice(0, typedLength)}
                <span
                  aria-hidden="true"
                  className="inline-block w-[3px] h-[0.92em] bg-orange-600 ml-1 align-middle rounded-full"
                  style={
                    !isDeleting && typedLength === HERO_TYPEWRITER_PHRASES[phraseIndex].length
                      ? { animation: 'axonCaretBlink 0.85s steps(2, start) infinite' }
                      : undefined
                  }
                />
              </span>
            </h1>
            <style>{`
              @keyframes axonCaretBlink {
                0%, 49% { opacity: 1; }
                50%, 100% { opacity: 0; }
              }
            `}</style>

            <p className="text-base sm:text-lg text-slate-600 font-medium leading-relaxed mb-7 max-w-xl">
              Conectamos comercios verificados, motorizados y clientes en una sola plataforma rápida, segura y sin intermediarios.
            </p>

            {/* Banner de Retorno Inmediato si hay sesión activa detectada */}
            {activeSession && (
              <div className="w-full max-w-lg mb-5">
                <button
                  type="button"
                  onClick={() => {
                    if (activeSession.type === 'customer') {
                      handleClientEntry();
                    } else {
                      navigate(activeSession.path);
                    }
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-50 text-slate-900 font-bold text-sm flex items-center justify-between shadow-md hover:shadow-lg border border-slate-200/90 active:scale-[0.99] transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100 animate-pulse shrink-0" />
                    <div className="flex flex-col text-left min-w-0">
                      <span className="text-[10px] uppercase tracking-wider text-emerald-600 font-extrabold">
                        Sesión Activa
                      </span>
                      <span className="truncate text-slate-900 font-black text-sm">
                        Continuar como {activeSession.label}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider bg-orange-600 group-hover:bg-orange-700 text-white px-3.5 py-2 rounded-xl shrink-0 ml-3 shadow-sm shadow-orange-600/20 transition-colors">
                    <span>Entrar</span>
                    <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              </div>
            )}

            {/* Botones de Acción Principales */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 mb-6 max-w-lg">
              <button
                type="button"
                onClick={handleClientEntry}
                className="flex-1 py-4 px-6 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-orange-600/25 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5 group"
              >
                <ShoppingBag size={20} className="stroke-[2.3]" />
                <span>Soy Cliente</span>
                <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
              </button>

              <button
                type="button"
                onClick={() => {
                  // Limpiar cualquier sesión residual de Picking/Cajero al entrar como Comerciante
                  localStorage.removeItem('axon_cashier_mode');
                  localStorage.removeItem('axon_picker_mode');
                  localStorage.removeItem('axon_active_shift');
                  localStorage.removeItem('axon_active_picker');
                  localStorage.removeItem('axonpos_active_user_role');
                  localStorage.removeItem('axonpos_active_user_name');
                  localStorage.removeItem('axonpos_active_user_id');
                  sessionStorage.removeItem('axon_active_picker');

                  const isMerchant = localStorage.getItem('activeWorkspace');
                  navigate(isMerchant ? '/dashboard' : '/merchant/login');
                }}
                className="flex-1 py-4 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm sm:text-base shadow-lg active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5 group"
              >
                <Store size={20} className="stroke-[2.3] text-orange-400" />
                <span>Soy Comerciante</span>
                <ArrowRight size={18} className="text-orange-400 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Tasa Oficial BCV + Nota */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-medium">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-800">
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span>Tasa Oficial BCV:</span>
                <span className="font-black text-slate-950">
                  Bs. {Number(bcvRate || 947.40).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-[10px] text-slate-500">/ USD</span>
              </div>
              <span>Tus tiendas y comercios favoritos cerca de ti</span>
            </div>
          </div>

          {/* Columna Derecha: Escena Delivery sin recuadro */}
          <div className="lg:col-span-6 relative bg-gradient-to-br from-orange-50 via-amber-50/80 to-slate-100 lg:bg-none flex items-center justify-center pt-6 pb-16 lg:py-8 lg:pl-16 lg:pr-4 overflow-hidden">
            <svg
              viewBox="0 0 500 420"
              fill="none"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-60"
            >
              <path
                d="M40,340 C130,260 190,110 340,95 C410,88 455,140 470,210"
                stroke="#EA580C"
                strokeWidth="2.5"
                strokeDasharray="8 8"
                strokeOpacity="0.28"
              />
              <circle cx="95" cy="295" r="7" fill="#EA580C" fillOpacity="0.25" />
              <circle cx="420" cy="115" r="9" fill="#EA580C" fillOpacity="0.22" />
              <circle cx="385" cy="315" r="46" fill="#FFFFFF" fillOpacity="0.55" />
              <circle cx="120" cy="105" r="28" fill="#FFFFFF" fillOpacity="0.55" />
            </svg>

            <img
              src="/axonmarket-basket-hero.png"
              alt="AxonMarket - Tu tienda directa a casa"
              className="relative z-10 w-full max-w-[400px] lg:max-w-[460px] h-auto object-contain drop-shadow-[0_22px_30px_rgba(15,23,42,0.18)] hover:scale-[1.02] transition-transform duration-500"
            />
          </div>
        </div>

        {/* Efecto de Ola multicapa naranja marca + blanco a todo lo ancho del Hero */}
        <div className="relative w-full overflow-hidden leading-none bg-transparent -mt-12 sm:-mt-16 z-20 pointer-events-none">
          <svg
            viewBox="0 0 1440 160"
            preserveAspectRatio="none"
            className="relative block w-full h-14 sm:h-20 lg:h-24"
          >
            <path
              d="M0,45 C320,135 580,5 920,80 C1180,135 1320,35 1440,65 L1440,160 L0,160 Z"
              fill="#f97316"
              fillOpacity="0.16"
            />
            <path
              d="M0,82 C340,15 640,140 980,68 C1220,18 1340,105 1440,86 L1440,160 L0,160 Z"
              fill="#f97316"
              fillOpacity="0.28"
            />
            <path
              d="M0,108 C360,152 680,48 1040,104 C1240,136 1360,86 1440,98 L1440,160 L0,160 Z"
              fill="#f8fafc"
            />
          </svg>
        </div>
      </section>

      {/* 1.5 MARCAS ALIADAS */}
      {brandsVisible && (
        <section id="marcas" className="py-14 sm:py-20 bg-white border-t border-zinc-100">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-zinc-950 tracking-tight mb-3">
                Negocios que confían sus ventas a AxonMarket
              </h2>
              <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
                Comercios aliados en Venezuela que optimizan sus ventas y despachos diarios con nuestra plataforma.
              </p>
            </div>

            {trustedBrands.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-6 sm:gap-8 items-center justify-items-center">
                {trustedBrands.map((brand) => (
                  <div
                    key={brand.id}
                    className="w-full h-20 flex items-center justify-center px-4 py-2 rounded-2xl transition-transform duration-300 hover:scale-105"
                    title={brand.name}
                  >
                    <img
                      src={brand.logoUrl}
                      alt={brand.name}
                      className="max-h-12 sm:max-h-14 w-auto max-w-[140px] object-contain"
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 sm:gap-6 items-center justify-items-center">
                {[1, 2, 3, 4, 5].map((slot) => (
                  <div
                    key={slot}
                    className="w-full h-20 rounded-2xl border border-dashed border-zinc-200 bg-slate-50/60 flex items-center justify-center px-4"
                  >
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-400">
                      Tu marca aquí
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 1.8 MAPA DE COMERCIOS EN VIVO */}
      <LandingStoresMap />

      {/* 2. TRES PILARES DE SERVICIOS (Motorizados, Comerciantes y Clientes) */}
      <section id="ecosistema" className="py-16 sm:py-24 bg-slate-50/70 border-y border-zinc-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <span className="text-xs font-black tracking-widest uppercase text-orange-600 mb-2 block">
              Ecosistema Integral
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-zinc-950 tracking-tight">
              Una plataforma diseñada para toda la comunidad
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-6 lg:gap-8">

            {/* CARD 1: Repartidores / Motorizados */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200/80 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="mb-6 flex items-center justify-start group-hover:scale-105 transition-transform origin-left">
                  <DeliveryRiderIllustration className="w-28 h-28" />
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-zinc-950 tracking-tight mb-3">
                  Conviértete en Repartidor
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed font-normal mb-6">
                  Como repartidor independiente de AxonMarket, gana dinero y trabaja según tu propio horario con tu moto o vehículo.
                </p>
              </div>

              <div>
                <button
                  onClick={() => navigate('/delivery')}
                  className="inline-flex items-center gap-2 text-sm font-black text-orange-600 hover:text-orange-700 group-hover:translate-x-1.5 transition-all mb-4 cursor-pointer"
                >
                  <span>Empieza a ganar</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>

            {/* CARD 2: Comerciantes */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200/80 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="mb-6 flex items-center justify-start group-hover:scale-105 transition-transform origin-left">
                  <MerchantStoreIllustration className="w-28 h-28" />
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-zinc-950 tracking-tight mb-3">
                  Conviértete en comerciante
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed font-normal mb-4">
                  Atrae nuevos clientes y multiplica tus ventas en línea. Publica tu catálogo digital y haz crecer tu negocio en tu comunidad.
                </p>

                <div className="flex flex-wrap items-center gap-2 mb-6">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-zinc-800 text-[11px] font-bold shadow-2xs border border-orange-200/70">
                    <CheckCircle2 size={13} className="text-orange-600 stroke-[2.5]" />
                    <span>Registro 100% gratuito</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-zinc-800 text-[11px] font-bold shadow-2xs border border-orange-200/70">
                    <CheckCircle2 size={13} className="text-orange-600 stroke-[2.5]" />
                    <span>Sin tarjeta</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-zinc-800 text-[11px] font-bold shadow-2xs border border-orange-200/70">
                    <CheckCircle2 size={13} className="text-orange-600 stroke-[2.5]" />
                    <span>Solo pagas por pedido</span>
                  </div>
                </div>
              </div>

              <div>
                <button
                  onClick={() => navigate('/probar-gratis')}
                  className="w-full py-3.5 px-6 font-black text-sm rounded-2xl bg-orange-600 hover:bg-orange-700 text-white shadow-lg shadow-orange-600/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer group"
                >
                  <span>Registrar mi Comercio Gratis</span>
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            </div>

            {/* CARD 3: Clientes / App */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-zinc-200/80 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between group">
              <div>
                <div className="mb-6 flex items-center justify-start group-hover:scale-105 transition-transform origin-left">
                  <MobileAppIllustration className="w-28 h-28" />
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-zinc-950 tracking-tight mb-3">
                  Obtén la mejor experiencia de AxonMarket
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed font-normal mb-6">
                  Descubre lo mejor que tu ciudad tiene para ofrecer: redes sociales de comercios, ofertas exclusivas y pedidos directos en tu móvil.
                </p>
              </div>

              <div>
                <button
                  onClick={handleClientEntry}
                  className="inline-flex items-center gap-2 text-sm font-black text-orange-600 hover:text-orange-700 group-hover:translate-x-1.5 transition-all cursor-pointer"
                >
                  <span>Abrir la App</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>

          </div>

        </div>
      </section>

      {/* 4. FOOTER PROFESIONAL AXONMARKET */}
      <footer className="bg-white text-zinc-600 text-xs pt-16 pb-12 mt-auto border-t border-zinc-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 pb-12 border-b border-zinc-200">

            {/* Columna Marca */}
            <div className="space-y-4">
              <div className="flex items-center">
                <img
                  src="/axonmarket-brand-logo.png"
                  alt="AxonMarket"
                  className="h-9 w-auto object-contain"
                />
              </div>
              <p className="text-xs text-zinc-500 leading-relaxed">
                La plataforma de comercio y delivery local más rápida, moderna y transparente de Venezuela.
              </p>
              <div className="text-[11px] text-orange-600 font-bold">
                ✓ Comercios locales verificados • Entregas rápidas y seguras
              </div>
            </div>

            {/* Columna Clientes */}
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-zinc-900 mb-3">
                Para Clientes
              </h4>
              <ul className="space-y-2 text-zinc-600">
                <li>
                  <button onClick={handleClientEntry} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Explorar Comercios
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate('/mapa')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Mapa de Tiendas
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate('/chats')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Mis Pedidos & Chats
                  </button>
                </li>
              </ul>
            </div>

            {/* Columna Comercios & Delivery */}
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-zinc-900 mb-3">
                Aliados & Negocios
              </h4>
              <ul className="space-y-2 text-zinc-600">
                <li>
                  <button
                    onClick={() => {
                      setMerchantTrialInitialMode('register');
                      setShowMerchantTrialModal(true);
                    }}
                    className="hover:text-orange-600 transition-colors cursor-pointer font-medium"
                  >
                    Registrar mi Comercio (Gratis)
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate('/delivery')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Ser Repartidor Delivery
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => navigate('/merchant/login')}
                    className="hover:text-orange-600 transition-colors cursor-pointer font-bold text-orange-600"
                  >
                    Portal Comerciante (Iniciar sesión)
                  </button>
                </li>
              </ul>
            </div>

            {/* Columna Legal & Ayuda */}
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-zinc-900 mb-3">
                Legal & Soporte
              </h4>
              <ul className="space-y-2 text-zinc-600">
                <li>
                  <button onClick={() => navigate('/legal/terminos')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Términos y Condiciones
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate('/legal/privacidad')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Política de Privacidad
                  </button>
                </li>
                <li>
                  <button onClick={() => navigate('/legal/aviso')} className="hover:text-orange-600 transition-colors cursor-pointer">
                    Aviso Legal
                  </button>
                </li>
                <li>
                  <a
                    href="https://wa.me/584243606289?text=Hola,%20deseo%20asistencia%20en%20AxonMarket"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-orange-600 transition-colors inline-flex items-center gap-1 text-zinc-700 font-semibold"
                  >
                    <span>Soporte WhatsApp</span>
                    <ExternalLink size={12} />
                  </a>
                </li>
              </ul>
            </div>

          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-[11px] text-zinc-500 gap-3">
            <p>© {new Date().getFullYear()} AxonMarket. Todos los derechos reservados.</p>
            <p>Hecho con pasión para el comercio venezolano 🇻🇪</p>
          </div>

        </div>
      </footer>

      {/* Modal de Registro / Prueba Gratis si se activa */}
      {showMerchantTrialModal && (
        <MerchantTrialAuthModal
          isOpen={showMerchantTrialModal}
          initialMode={merchantTrialInitialMode}
          onClose={() => setShowMerchantTrialModal(false)}
        />
      )}

      {/* Modal de Registro obligatorio para Clientes */}
      <CustomerAuthModal
        isOpen={showCustomerAuthModal}
        onClose={() => setShowCustomerAuthModal(false)}
        initialMode="register"
        onSuccess={(user) => {
          setShowCustomerAuthModal(false);
          const needsProfile =
            user?._isNewRegistration ||
            user?._isNewGoogleUser ||
            !user?.phone ||
            !user?.doc_id ||
            !user?.address;
          if (needsProfile) {
            setWizardCustomer(user);
            setWizardInitialStep(0);
            setShowProfileWizard(true);
          } else if (!isAppInstalledForCustomer(user)) {
            setWizardCustomer(user);
            setWizardInitialStep(4);
            setShowProfileWizard(true);
          } else {
            navigate('/explorar');
          }
        }}
      />

      {/* Wizard de Perfil + Descarga Obligatoria de la App */}
      <ProfileWizardModal
        isOpen={showProfileWizard}
        initialStep={wizardInitialStep}
        canClose={false}
        forceInstall={true}
        customer={wizardCustomer}
        onClose={() => setShowProfileWizard(false)}
        onComplete={() => {
          setShowProfileWizard(false);
          navigate('/explorar');
        }}
      />
    </div>
  );
}
