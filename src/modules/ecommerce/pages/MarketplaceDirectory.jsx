import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Store, ChevronRight, Home, ShoppingBag, MessageSquare, User, Users,
  Utensils, ShoppingBasket, Truck, Gift, Sparkles, MapPin, LogOut, X,
  Loader2, ArrowRight, ArrowLeft, CheckCircle2, RefreshCw, Bell, LayoutGrid, Compass
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import CustomerAuthModal from '../components/CustomerAuthModal';
import ProfileWizardModal from '../components/ProfileWizardModal';
import PwaInstallBanner from '../components/PwaInstallBanner';
import {
  DeliveryRiderIllustration,
  MerchantStoreIllustration,
  MobileAppIllustration
} from '../components/LandingIllustrations';
import { searchPlacesAutocomplete, DEFAULT_VE_CENTER } from '../utils/placeSearchService';

const resolveImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  return `https://axonmarket-api.onrender.com${url}`;
};

const safeParseConfig = (cfg) => {
  if (!cfg) return {};
  if (typeof cfg === 'object') return cfg;
  try { return JSON.parse(cfg); } catch { return {}; }
};

const checkIfStoreIsOpen = (scheduleProfile) => {
  if (!scheduleProfile || scheduleProfile.scheduleActive === false) {
    return { isOpen: true, label: 'Abierto ahora' };
  }
  const now = new Date();
  const dayNames = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const currentDay = dayNames[now.getDay()];
  if (scheduleProfile.workDays && scheduleProfile.workDays[currentDay] === false) {
    return { isOpen: false, label: 'Cerrado hoy' };
  }
  const openTime = scheduleProfile.openTime || '08:00';
  const closeTime = scheduleProfile.closeTime || '18:00';
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [openH, openM] = openTime.split(':').map(Number);
  const [closeH, closeM] = closeTime.split(':').map(Number);
  const openMinutes = openH * 60 + (openM || 0);
  const closeMinutes = closeH * 60 + (closeM || 0);

  if (currentMinutes >= openMinutes && currentMinutes <= closeMinutes) {
    return { isOpen: true, label: `Abierto · Hasta ${closeTime}` };
  }
  return { isOpen: false, label: `Cerrado · Abre ${openTime}` };
};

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

export default function MarketplaceDirectory() {
  const navigate = useNavigate();
  const storesSectionRef = useRef(null);
  const [storeLogoErrors, setStoreLogoErrors] = useState({});

  const [customer, setCustomer] = useState(() => {
    try {
      const saved = localStorage.getItem('ecommerce_current_customer');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [bcvRate, setBcvRate] = useState(() => localStorage.getItem('axon_bcv_rate') || '936.35');
  const [stores, setStores] = useState([]);
  const [loadingStores, setLoadingStores] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [rideDestQuery, setRideDestQuery] = useState('');
  const [placeSuggestions, setPlaceSuggestions] = useState([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [placesSearchDone, setPlacesSearchDone] = useState(false);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('ALL');
  const [showStoresList, setShowStoresList] = useState(false);
  const [promoIndex, setPromoIndex] = useState(0);
  const [typedPromo, setTypedPromo] = useState('');
  const [isDeletingPromo, setIsDeletingPromo] = useState(false);

  const heroPromos = [
    'Ofertas reales todos los días',
    'Compra rápido y recibe en casa',
    'Comercios locales a un clic',
    'Descuentos y promos cerca de ti'
  ];

  useEffect(() => {
    const currentPhrase = heroPromos[promoIndex] || '';
    const speed = isDeletingPromo ? 28 : 48;

    const timer = setTimeout(() => {
      if (!isDeletingPromo) {
        if (typedPromo.length < currentPhrase.length) {
          setTypedPromo(currentPhrase.slice(0, typedPromo.length + 1));
        } else {
          setTimeout(() => setIsDeletingPromo(true), 1600);
        }
      } else {
        if (typedPromo.length > 0) {
          setTypedPromo(currentPhrase.slice(0, typedPromo.length - 1));
        } else {
          setIsDeletingPromo(false);
          setPromoIndex((prev) => (prev + 1) % heroPromos.length);
        }
      }
    }, speed);

    return () => clearTimeout(timer);
  }, [typedPromo, isDeletingPromo, promoIndex]);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState('register');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [customerNotifications, setCustomerNotifications] = useState([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [hasUnreadNotifs, setHasUnreadNotifs] = useState(false);
  const [wizardInitialStep, setWizardInitialStep] = useState(() => {
    if (!customer) return 0;
    if (!customer.phone || !customer.doc_id || !customer.address) return 0;
    return !isAppInstalledForCustomer(customer) ? 4 : 0;
  });
  const [showProfileWizard, setShowProfileWizard] = useState(() => {
    if (!customer) return false;
    return !customer.phone || !customer.doc_id || !customer.address || !isAppInstalledForCustomer(customer);
  });

  // Cargar Tasa Oficial BCV en vivo
  useEffect(() => {
    const fetchBcv = async () => {
      try {
        const res = await fetch('https://axonmarket-api.onrender.com/api/bcv');
        const data = await res.json();
        if (res.ok && data?.rate) {
          const formatted = Number(data.rate).toFixed(2);
          setBcvRate(formatted);
          localStorage.setItem('axon_bcv_rate', formatted);
        }
      } catch (e) {
        console.warn('BCV fallback:', e);
      }
    };
    fetchBcv();
  }, []);

  // Cargar únicamente comercios activos (consulta ligera sin multimedia pesada)
  const fetchStores = async () => {
    setLoadingStores(true);
    try {
      const { data, error } = await supabase
        .from('workspaces')
        .select('id, name, store_slug, map_address, status, config')
        .eq('status', 'Activo')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const normalized = (data || [])
        .filter((w) => w.store_slug)
        .map((w) => {
          const cfg = safeParseConfig(w.config);
          const status = checkIfStoreIsOpen(cfg.scheduleProfile);
          return {
            id: w.id,
            name: w.name || cfg.storeName || 'Comercio Aliado',
            slug: w.store_slug,
            logoUrl: resolveImageUrl(
              cfg.logoUrl ||
              cfg.logo ||
              cfg.storefront?.logoUrl ||
              cfg.storefront?.logo ||
              cfg.bannerUrl ||
              cfg.storefront?.bannerUrl ||
              ''
            ),
            category: cfg.business_type || 'Comercio',
            address: w.map_address || cfg.address || cfg.location?.address || 'Venezuela',
            slogan: cfg.slogan || cfg.storefront?.slogan || '',
            isOpen: status.isOpen,
            scheduleLabel: status.label,
          };
        });

      setStores(normalized);
    } catch (err) {
      console.error('Error cargando comercios:', err);
    } finally {
      setLoadingStores(false);
    }
  };

  useEffect(() => {
    fetchStores();
  }, []);

  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [customer?.profile_pic]);

  // Sincronizar foto de perfil y datos actualizados del cliente desde Supabase
  useEffect(() => {
    if (!customer?.id && !customer?.email) return;
    let isMounted = true;
    const syncCustomerProfile = async () => {
      try {
        const query = supabase.from('ecommerce_customers').select('id, name, email, phone, doc_id, address, profile_pic, payment_profile');
        const { data } = customer.id
          ? await query.eq('id', customer.id).maybeSingle()
          : await query.ilike('email', customer.email).maybeSingle();
        if (isMounted && data) {
          setCustomer((prev) => {
            const merged = { ...(prev || {}), ...data };
            try {
              localStorage.setItem('ecommerce_current_customer', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      } catch {}
    };
    syncCustomerProfile();
    return () => { isMounted = false; };
  }, [customer?.id, customer?.email]);

  const openStoresDirectory = (category = 'ALL') => {
    setActiveCategoryFilter(category);
    setShowStoresList(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredStores = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stores.filter((s) => {
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q);

      if (!matchesSearch) return false;
      if (activeCategoryFilter === 'ALL') return true;

      const catLower = s.category.toLowerCase();
      if (activeCategoryFilter === 'FOOD') {
        return /comida|restauran|burger|pizza|cafe|panad|helad|gastron|bodeg/.test(catLower);
      }
      if (activeCategoryFilter === 'MARKET') {
        return /super|abasto|market|bodeg|viver|charcut|frut|minimarket|farmac/.test(catLower);
      }
      if (activeCategoryFilter === 'GIFTS') {
        return /regal|flor|tienda|ropa|moda|tech|electr|varied|acces/.test(catLower);
      }
      return true;
    });
  }, [stores, searchQuery, activeCategoryFilter]);

  const handleLogoutCustomer = () => {
    localStorage.removeItem('ecommerce_current_customer');
    setCustomer(null);
    setIsProfileOpen(false);
  };

  const firstName = customer?.name
    ? customer.name.split(' ')[0]
    : (customer?.email ? customer.email.split('@')[0] : 'Cliente');

  const customerInitial = firstName.charAt(0).toUpperCase() || 'E';

  // Bloquear vista previa del panel si el cliente aún no se ha registrado
  if (!customer) {
    return (
      <div className="min-h-screen bg-[#f5f6fa] flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full bg-white rounded-3xl p-8 shadow-xl border border-slate-100 space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-orange-50 flex items-center justify-center">
            <img src="/AxonMarket-logo.png" alt="AxonMarket" className="w-11 h-11 object-contain" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-950">Acceso Exclusivo para Clientes</h1>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Regístrate primero para acceder a los comercios, hacer pedidos y descargar la app de AxonMarket en tu teléfono.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setAuthInitialMode('register');
              setIsAuthModalOpen(true);
            }}
            className="w-full py-3.5 px-5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-sm shadow-lg shadow-orange-500/25 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <span>Registrarme Ahora</span>
            <ArrowRight size={16} />
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            Volver al inicio
          </button>
        </div>

        <CustomerAuthModal
          isOpen={isAuthModalOpen}
          onClose={() => {
            setIsAuthModalOpen(false);
            navigate('/');
          }}
          initialMode={authInitialMode}
          onSuccess={(loggedCustomer) => {
            setCustomer(loggedCustomer);
            setIsAuthModalOpen(false);
            const needsProfile =
              loggedCustomer?._isNewRegistration ||
              loggedCustomer?._isNewGoogleUser ||
              !loggedCustomer?.phone ||
              !loggedCustomer?.doc_id ||
              !loggedCustomer?.address;
            if (needsProfile) {
              setWizardInitialStep(0);
              setShowProfileWizard(true);
            } else if (!isAppInstalledForCustomer(loggedCustomer)) {
              setWizardInitialStep(4);
              setShowProfileWizard(true);
            }
          }}
        />
      </div>
    );
  }

  // Ocultar el panel de clientes con fondo blanco mientras no haya completado registro + instalación PWA
  if (showProfileWizard) {
    return (
      <div className="min-h-screen bg-white">
        <ProfileWizardModal
          isOpen={showProfileWizard}
          initialStep={wizardInitialStep}
          canClose={false}
          forceInstall={true}
          customer={customer}
          onClose={() => setShowProfileWizard(false)}
          onComplete={(updatedCustomer) => {
            if (updatedCustomer) setCustomer(updatedCustomer);
            setShowProfileWizard(false);
          }}
        />
      </div>
    );
  }

  const loadCustomerNotifications = async () => {
    if (!customer) {
      setCustomerNotifications([]);
      return;
    }
    setLoadingNotifications(true);
    try {
      const items = [];
      if (customer.email) {
        const { data: orders } = await supabase
          .from('ecommerce_orders_v2')
          .select('id, status, total, date, customer')
          .ilike('customer->>email', customer.email)
          .order('date', { ascending: false })
          .limit(8);

        (orders || []).forEach((o) => {
          items.push({
            id: `ord-${o.id}`,
            kind: 'order',
            title: `Pedido #${String(o.id).slice(-5)} · ${o.status || 'Pendiente'}`,
            subtitle: o.total ? `Total: $${Number(o.total).toFixed(2)}` : 'Actualización de tu compra',
            date: o.date,
            status: o.status || 'Pendiente',
            route: '/profile',
            routeState: { tab: 'pedidos', from: '/explorar' },
          });
        });
      }

      const custId = customer.id || customer.email;
      if (custId) {
        const { data: rides } = await supabase
          .from('delivery_rides')
          .select('id, status, origin_label, destination_label, price_usd, created_at')
          .eq('customer_key', String(custId))
          .order('created_at', { ascending: false })
          .limit(5);

        (rides || []).forEach((r) => {
          items.push({
            id: `ride-${r.id}`,
            kind: 'ride',
            title: `Carrera · ${r.status || 'Solicitada'}`,
            subtitle: `${r.origin_label || 'Origen'} → ${r.destination_label || 'Destino'}`,
            date: r.created_at,
            status: r.status || 'Solicitada',
            route: '/carreras',
          });
        });
      }

      items.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
      setCustomerNotifications(items);
      if (items.some((i) => !['Entregado', 'Completado', 'Cancelado'].includes(i.status))) {
        setHasUnreadNotifs(true);
      }
    } catch (err) {
      console.error('Error cargando notificaciones:', err);
    } finally {
      setLoadingNotifications(false);
    }
  };

  useEffect(() => {
    loadCustomerNotifications();
  }, [customer?.id, customer?.email]);

  const goToCarrerasShortcut = (place = null) => {
    if (place && place.lat && place.lng) {
      navigate('/carreras', {
        state: {
          initialDestinationQuery: place.label,
          initialDestinationPoint: { lat: place.lat, lng: place.lng, label: place.label },
        },
      });
      return;
    }
    navigate('/carreras', {
      state: rideDestQuery.trim() ? { initialDestinationQuery: rideDestQuery.trim() } : undefined,
    });
  };

  useEffect(() => {
    if (showStoresList) return;
    const q = rideDestQuery.trim();
    if (q.length < 2) {
      setPlaceSuggestions([]);
      setIsSearchingPlaces(false);
      setPlacesSearchDone(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingPlaces(true);
    setPlacesSearchDone(false);

    const timer = setTimeout(async () => {
      try {
        const results = await searchPlacesAutocomplete(q, DEFAULT_VE_CENTER, controller.signal);
        if (!controller.signal.aborted) {
          setPlaceSuggestions(results);
          setPlacesSearchDone(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setPlaceSuggestions([]);
          setPlacesSearchDone(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPlaces(false);
        }
      }
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [rideDestQuery, showStoresList]);

  return (
    <div className="min-h-screen bg-white text-slate-950 font-sans pb-28">
      {/* Portada Superior (se oculta naturalmente al hacer scroll hacia abajo) */}
      {!showStoresList && (
        <header className="bg-white pt-4 pb-2 px-4 sm:px-6 overflow-hidden">
          <div className="max-w-2xl mx-auto space-y-2 relative">

              {/* Fila Usuario (Píldora Blanca + BCV debajo a la izquierda) y Campanita a la derecha */}
              <div className="flex items-start justify-between gap-3 relative z-10">
                <div className="flex flex-col items-start gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => (customer ? navigate('/profile', { state: { tab: 'menu', from: '/explorar' } }) : setIsAuthModalOpen(true))}
                    className="inline-flex items-center gap-2.5 bg-white rounded-full pl-1.5 pr-4 py-1.5 shadow-sm border border-slate-100 text-left cursor-pointer group active:scale-98 transition-all"
                  >
                    <div className="w-10 h-10 rounded-full bg-orange-500 text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0 overflow-hidden">
                      {customer?.profile_pic && !avatarLoadError ? (
                        <img
                          src={resolveImageUrl(customer.profile_pic)}
                          alt={firstName}
                          className="w-full h-full object-cover"
                          onError={() => setAvatarLoadError(true)}
                        />
                      ) : (
                        <span>{customerInitial}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-500 leading-tight">
                        {customer ? 'Hola, bienvenido' : 'Toca para ingresar'}
                      </p>
                      <p className="text-sm font-black text-slate-950 leading-tight truncate max-w-[160px] group-hover:text-orange-600 transition-colors">
                        {firstName}
                      </p>
                    </div>
                  </button>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/95 border border-slate-100 text-[10px] font-black text-slate-950 shadow-2xs">
                    BCV: Bs. {bcvRate}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsNotificationsOpen(true);
                    setHasUnreadNotifs(false);
                    loadCustomerNotifications();
                  }}
                  title="Mis Notificaciones"
                  className="w-11 h-11 rounded-full bg-white text-slate-900 flex items-center justify-center shadow-sm border border-slate-100 hover:bg-orange-50 active:scale-95 transition-all cursor-pointer relative shrink-0"
                >
                  <Bell size={20} strokeWidth={2.2} />
                  {hasUnreadNotifs && (
                    <span className="w-2.5 h-2.5 rounded-full bg-orange-500 absolute top-2 right-2.5 ring-2 ring-white" />
                  )}
                </button>
              </div>

              {/* Título Comercial + Typewriter Negro Limpio + Foto Grande Centrada */}
              <div className="relative z-10 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <h1 className="text-[22px] sm:text-[28px] font-black text-slate-950 tracking-tight leading-[1.12]">
                      Compra en tus{' '}
                      <span className="text-orange-500">tiendas favoritas</span>, directo a tu casa
                    </h1>

                    {/* Texto escribiéndose en negro limpio (sin recuadro naranja) */}
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 min-h-[22px] leading-snug">
                      {typedPromo}
                      <span className="inline-block w-[2px] h-3.5 bg-slate-900 ml-0.5 align-middle animate-pulse" />
                    </p>
                  </div>

                  {/* Foto grande y centrada sin tapar la barra de Carreras */}
                  <div className="relative shrink-0 flex items-center justify-center">
                    <img
                      src="/axonmarket-hand-bag.jpg"
                      alt="AxonMarket"
                      className="relative z-10 pointer-events-none select-none w-44 sm:w-52 max-h-44 sm:max-h-52 object-contain -rotate-3 mix-blend-multiply"
                    />
                  </div>
                </div>
              </div>
            </div>
        </header>
      )}

      {/* Barra Superior Fija al Bajar: Motor de Búsqueda de Ubicaciones para Carreras */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-100/90 px-4 sm:px-6 py-2.5">
        <div className="max-w-2xl mx-auto relative">
          <div className="flex items-center bg-white border border-slate-200/90 rounded-full p-1.5 pl-4 shadow-sm focus-within:ring-2 focus-within:ring-orange-500/25 transition-all gap-2">
            <Search size={18} className="text-orange-500 shrink-0" />
            <input
              type="text"
              value={showStoresList ? searchQuery : rideDestQuery}
              onChange={(e) => {
                if (showStoresList) {
                  setSearchQuery(e.target.value);
                } else {
                  setRideDestQuery(e.target.value);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !showStoresList) {
                  e.preventDefault();
                  if (placeSuggestions.length > 0) {
                    goToCarrerasShortcut(placeSuggestions[0]);
                  } else {
                    goToCarrerasShortcut();
                  }
                }
              }}
              placeholder={showStoresList ? 'Buscar comercio o producto...' : '¿A dónde vas? Escribe tu destino...'}
              className="w-full bg-transparent text-sm font-semibold text-slate-950 placeholder:text-slate-400 focus:outline-none min-w-0"
            />
            {(showStoresList ? searchQuery : rideDestQuery) && (
              <button
                type="button"
                onClick={() => {
                  if (showStoresList) {
                    setSearchQuery('');
                  } else {
                    setRideDestQuery('');
                    setPlaceSuggestions([]);
                    setPlacesSearchDone(false);
                  }
                }}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={() => goToCarrerasShortcut(placeSuggestions[0] || null)}
              className="inline-flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs px-3.5 py-2.5 rounded-full shadow-xs shrink-0 cursor-pointer active:scale-95 transition-all"
              title="Ir directo a pedir una carrera"
            >
              <MapPin size={14} strokeWidth={2.5} />
              <span>Carreras</span>
            </button>
          </div>

          {/* Resultados del Motor de Búsqueda de Ubicaciones (solo para Carreras) */}
          {!showStoresList && rideDestQuery.trim().length >= 2 && (isSearchingPlaces || placesSearchDone) && (
            <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200/90 shadow-xl shadow-slate-900/10 overflow-hidden z-50 max-h-72 overflow-y-auto">
              {isSearchingPlaces ? (
                <div className="px-4 py-3.5 flex items-center gap-2.5 text-xs font-bold text-slate-600">
                  <Loader2 size={15} className="animate-spin text-orange-600" />
                  <span>Buscando lugares en el mapa...</span>
                </div>
              ) : placeSuggestions.length === 0 ? (
                <div className="px-4 py-3.5 text-xs font-bold text-slate-500">
                  Lugar no encontrado. Toca &quot;Carreras&quot; para marcarlo en el mapa.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {placeSuggestions.map((place, idx) => (
                    <button
                      key={`${place.lat}-${place.lng}-${idx}`}
                      type="button"
                      onClick={() => goToCarrerasShortcut(place)}
                      className="w-full px-4 py-3 text-left hover:bg-orange-50/70 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                          <MapPin size={15} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {place.label}
                          </p>
                          {place.subtitle && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {place.subtitle}
                            </p>
                          )}
                        </div>
                      </div>
                      <ChevronRight size={15} className="text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-3 space-y-6">
        <PwaInstallBanner />

        {!showStoresList && (
          <>
            {/* Cuadros de Funciones Tipo Aplicativo con Vectores */}
            <section aria-label="Funciones principales" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                {/* 1. Pedir Carrera */}
                <button
                  type="button"
                  onClick={() => navigate('/carreras')}
                  className="rounded-3xl bg-gradient-to-b from-orange-50 to-white border border-orange-200/80 p-3.5 text-left flex flex-col justify-between shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-98 min-h-[156px]"
                >
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      Envíos y Traslados
                    </span>
                    <p className="text-sm font-black text-slate-950 leading-tight mt-0.5">
                      Pedir Carrera
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Cotiza ruta real
                    </p>
                  </div>
                  <div className="mt-2 flex justify-center">
                    <DeliveryRiderIllustration className="w-28 h-20" />
                  </div>
                </button>

                {/* 2. Escanear Mapa */}
                <button
                  type="button"
                  onClick={() => navigate('/mapa')}
                  className="rounded-3xl bg-gradient-to-b from-blue-50 to-white border border-blue-200/80 p-3.5 text-left flex flex-col justify-between shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-98 min-h-[156px]"
                >
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                      Explora tu Zona
                    </span>
                    <p className="text-sm font-black text-slate-950 leading-tight mt-0.5">
                      Escanear Mapa
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Tiendas cercanas
                    </p>
                  </div>
                  <div className="mt-2 flex justify-center items-center h-20">
                    <div className="w-16 h-16 rounded-2xl bg-blue-600/10 border border-blue-200 flex items-center justify-center relative">
                      <Compass size={32} className="text-blue-600" />
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-300 text-slate-950 flex items-center justify-center shadow-xs">
                        <MapPin size={12} strokeWidth={2.5} />
                      </span>
                    </div>
                  </div>
                </button>

                {/* 3. Compra Directa (Comercios) */}
                <button
                  type="button"
                  onClick={() => openStoresDirectory('ALL')}
                  className="rounded-3xl bg-gradient-to-b from-amber-50 to-white border border-amber-200/80 p-3.5 text-left flex flex-col justify-between shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-98 min-h-[156px]"
                >
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                      Vitrinas y Tiendas
                    </span>
                    <p className="text-sm font-black text-slate-950 leading-tight mt-0.5">
                      Compra Directa
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Entra a los comercios
                    </p>
                  </div>
                  <div className="mt-2 flex justify-center">
                    <MerchantStoreIllustration className="w-28 h-20" />
                  </div>
                </button>

                {/* 4. Redes Sociales */}
                <button
                  type="button"
                  onClick={() => navigate('/redes-sociales')}
                  className="rounded-3xl bg-gradient-to-b from-fuchsia-50 to-white border border-fuchsia-200/80 p-3.5 text-left flex flex-col justify-between shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-98 min-h-[156px]"
                >
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-fuchsia-700">
                      Comunidad y Estados
                    </span>
                    <p className="text-sm font-black text-slate-950 leading-tight mt-0.5">
                      Redes Sociales
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Anuncios y videos
                    </p>
                  </div>
                  <div className="mt-2 flex justify-center items-center h-20">
                    <div className="w-16 h-16 rounded-2xl bg-fuchsia-600/10 border border-fuchsia-200 flex items-center justify-center relative">
                      <Sparkles size={30} className="text-fuchsia-600" />
                      <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-orange-500 text-white flex items-center justify-center shadow-xs">
                        <MessageSquare size={11} strokeWidth={2.5} />
                      </span>
                    </div>
                  </div>
                </button>
              </div>
            </section>

            {/* Vallas Publicitarias */}
            <section aria-label="Vallas publicitarias" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-slate-950 tracking-tight">
                  Destacados en AxonMarket
                </h2>
                <button
                  type="button"
                  onClick={() => openStoresDirectory('ALL')}
                  className="text-xs font-extrabold text-orange-600 hover:text-orange-700 cursor-pointer"
                >
                  Ver comercios →
                </button>
              </div>

              <div className="flex items-stretch gap-3 overflow-x-auto pb-2 no-scrollbar">
                {/* Valla 1: Publicidad Principal Vitrinas */}
                <button
                  type="button"
                  onClick={() => openStoresDirectory('ALL')}
                  className="w-[82%] max-w-sm shrink-0 rounded-3xl bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 p-5 text-left text-white shadow-md hover:shadow-lg transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest bg-orange-500 text-white px-2.5 py-0.5 rounded-full">
                      Publicidad
                    </span>
                    <h3 className="text-base font-black leading-tight">
                      Compra directo en tus comercios locales
                    </h3>
                    <p className="text-xs text-slate-300 font-medium line-clamp-2">
                      Explora catálogos actualizados y recibe tus pedidos en casa.
                    </p>
                  </div>
                  <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                    <ShoppingBag size={26} className="text-orange-400" />
                  </div>
                </button>

                {/* Valla 2: Publicidad Redes Sociales */}
                <button
                  type="button"
                  onClick={() => navigate('/redes-sociales')}
                  className="w-[82%] max-w-sm shrink-0 rounded-3xl bg-gradient-to-r from-orange-500 to-amber-500 p-5 text-left text-white shadow-md hover:shadow-lg transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest bg-white/20 text-white px-2.5 py-0.5 rounded-full">
                      Novedades
                    </span>
                    <h3 className="text-base font-black leading-tight">
                      Estados, promos y videos en vivo
                    </h3>
                    <p className="text-xs text-orange-50 font-medium line-clamp-2">
                      Descubre lo nuevo que publican las tiendas cerca de ti.
                    </p>
                  </div>
                  <div className="w-14 h-14 rounded-2xl bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                    <Sparkles size={26} className="text-white" />
                  </div>
                </button>

                {/* Vallas dinámicas de comercios reales */}
                {stores.slice(0, 3).map((st) => (
                  <button
                    key={`billboard-${st.id}`}
                    type="button"
                    onClick={() => navigate(`/${st.slug}`)}
                    className="w-[82%] max-w-sm shrink-0 rounded-3xl bg-white border border-slate-200 p-4 text-left shadow-sm hover:shadow-md transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-100 overflow-hidden flex items-center justify-center shrink-0">
                        {st.logoUrl && !storeLogoErrors[st.id] ? (
                          <img src={st.logoUrl} alt={st.name} className="w-full h-full object-cover" loading="lazy" />
                        ) : (
                          <Store size={24} className="text-orange-500" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-orange-600">
                          Comercio Destacado
                        </span>
                        <h3 className="text-sm font-black text-slate-950 truncate">{st.name}</h3>
                        <p className="text-xs text-slate-500 truncate">{st.category} · {st.address}</p>
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* Listado Scrolleable de Comercios (solo visible al entrar a Comercios / Compra Directa) */}
        {showStoresList && (
        <section ref={storesSectionRef} className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              {showStoresList && (
                <button
                  type="button"
                  onClick={() => {
                    setShowStoresList(false);
                    setSearchQuery('');
                    setActiveCategoryFilter('ALL');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-sky-700 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <ArrowLeft size={14} />
                  <span>Volver</span>
                </button>
              )}
              <div>
                <h2 className="text-lg font-black text-slate-950 leading-tight">
                  Comercios disponibles
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  Desliza y toca un comercio para entrar a su vitrina.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchStores}
              title="Actualizar lista"
              className="p-2 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-sky-700 cursor-pointer shadow-2xs"
            >
              <RefreshCw size={15} className={loadingStores ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* Píldoras de Categorías dentro de Comercios Disponibles (fijas debajo del buscador al bajar) */}
          <div className="sticky top-[63px] z-20 bg-white/95 backdrop-blur-md py-2 -mx-4 px-4 sm:-mx-6 sm:px-6 border-b border-slate-100/70">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { id: 'ALL', label: 'Todos', icon: LayoutGrid },
                { id: 'FOOD', label: 'Comida', icon: Utensils },
                { id: 'MARKET', label: 'Mercado', icon: ShoppingBasket },
                { id: 'GIFTS', label: 'Tiendas', icon: Gift },
              ].map((cat) => {
                const Icon = cat.icon;
                const active = activeCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategoryFilter(cat.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
                      active
                        ? 'bg-slate-950 text-white border-slate-950 shadow-xs'
                        : 'bg-white text-slate-800 border-slate-200/80 hover:border-orange-300'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loadingStores ? (
            <div className="bg-white rounded-3xl p-10 border border-slate-200/80 flex flex-col items-center justify-center gap-3">
              <Loader2 size={28} className="animate-spin text-orange-600" />
              <p className="text-xs font-bold text-slate-500">Cargando comercios...</p>
            </div>
          ) : filteredStores.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 border border-slate-200/80 text-center space-y-3">
              <Store size={34} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                No se encontraron comercios con ese filtro
              </p>
              {activeCategoryFilter !== 'ALL' || searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategoryFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-xl bg-orange-50 text-orange-600 text-xs font-bold cursor-pointer"
                >
                  Ver todos los comercios
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredStores.map((store) => (
                <button
                  key={store.id}
                  type="button"
                  onClick={() => navigate(`/${store.slug}`)}
                  className="w-full text-left bg-white hover:bg-orange-50/30 rounded-3xl p-4 border border-slate-200/80 hover:border-orange-300 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-4 cursor-pointer active:scale-[0.99] group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200/80 overflow-hidden flex items-center justify-center shrink-0">
                      {store.logoUrl && !storeLogoErrors[store.id] ? (
                        <img
                          src={store.logoUrl}
                          alt={store.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          onError={() => setStoreLogoErrors((prev) => ({ ...prev, [store.id]: true }))}
                        />
                      ) : (
                        <Store size={24} className="text-orange-600" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-slate-950 truncate group-hover:text-orange-600 transition-colors">
                          {store.name}
                        </h3>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full ${store.isOpen
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                        >
                          {store.isOpen ? 'Abierto' : 'Cerrado'}
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-slate-500 truncate">
                        {store.category} · @{store.slug}
                      </p>

                      <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                        <MapPin size={11} className="shrink-0 text-slate-400" />
                        <span className="truncate">{store.address}</span>
                      </p>
                    </div>
                  </div>

                  <div className="w-9 h-9 rounded-full bg-slate-100 group-hover:bg-orange-500 text-slate-500 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <ChevronRight size={18} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
        )}
      </main>

      {/* Barra Inferior Flotante Moderna para Clientes */}
      <nav className="fixed bottom-3 inset-x-0 z-40 px-4 pointer-events-none">
        <div className="max-w-md mx-auto bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-xl shadow-slate-900/10 rounded-2xl p-1.5 flex items-center gap-1 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              setShowStoresList(false);
              setSearchQuery('');
              setActiveCategoryFilter('ALL');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[11px] transition-all cursor-pointer ${
              !(showStoresList || searchQuery.trim().length > 0)
                ? 'bg-orange-50 text-orange-600 font-black shadow-2xs'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-semibold'
            }`}
          >
            <Home size={19} strokeWidth={!(showStoresList || searchQuery.trim().length > 0) ? 2.4 : 2} />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => openStoresDirectory('ALL')}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[11px] transition-all cursor-pointer ${
              (showStoresList || searchQuery.trim().length > 0)
                ? 'bg-orange-50 text-orange-600 font-black shadow-2xs'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-semibold'
            }`}
          >
            <Store size={19} strokeWidth={(showStoresList || searchQuery.trim().length > 0) ? 2.4 : 2} />
            <span>Comercios</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/profile', { state: { tab: 'pedidos', from: '/explorar' } })}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[11px] font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-all cursor-pointer"
          >
            <ShoppingBag size={19} strokeWidth={2} />
            <span>Mis Compras</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (customer) {
                navigate('/profile', { state: { tab: 'menu', from: '/explorar' } });
              } else {
                setAuthInitialMode('login');
                setIsAuthModalOpen(true);
              }
            }}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[11px] font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-all cursor-pointer"
          >
            <User size={19} strokeWidth={2} />
            <span>{customer ? 'Perfil' : 'Entrar'}</span>
          </button>
        </div>
      </nav>

      {/* Panel Superior de Notificaciones del Cliente (Arriba, colores claros AxonMarket) */}
      {isNotificationsOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-xs flex items-start justify-center pt-4 px-3 sm:pt-8 sm:px-4"
          onClick={() => setIsNotificationsOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-orange-100 shadow-2xl overflow-hidden max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header claro con acento rojizo */}
            <div className="bg-gradient-to-r from-orange-50 via-white to-orange-50/60 px-5 py-4 border-b border-orange-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center shadow-sm shadow-orange-500/20">
                  <Bell size={19} />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-950 leading-tight">
                    Notificaciones
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Estado de tus pedidos y carreras
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNotificationsOpen(false)}
                className="w-9 h-9 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-orange-600 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Lista de Notificaciones */}
            <div className="p-4 overflow-y-auto space-y-2.5 flex-1 bg-[#fdfafb]">
              {loadingNotifications ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <Loader2 size={24} className="animate-spin text-orange-600" />
                  <p className="text-xs font-bold">Cargando notificaciones...</p>
                </div>
              ) : customerNotifications.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-3 bg-white rounded-3xl border border-orange-100/80">
                  <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 mx-auto flex items-center justify-center">
                    <Bell size={26} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-950">
                      Estás al día
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                      Aquí aparecerán las actualizaciones de tus pedidos en comercios y carreras de AxonMarket.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsNotificationsOpen(false)}
                    className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black shadow-xs cursor-pointer transition-colors"
                  >
                    Explorar AxonMarket
                  </button>
                </div>
              ) : (
                customerNotifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      navigate(item.route, item.routeState ? { state: item.routeState } : undefined);
                    }}
                    className="w-full text-left bg-white hover:bg-orange-50/50 border border-slate-200/80 hover:border-orange-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-2xs transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        item.kind === 'ride' ? 'bg-sky-50 text-sky-600' : 'bg-orange-50 text-orange-600'
                      }`}>
                        {item.kind === 'ride' ? <MapPin size={18} /> : <ShoppingBag size={18} />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-black text-slate-950 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 truncate">
                          {item.subtitle}
                        </p>
                        {item.date && (
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(item.date).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}
                          </p>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-slate-400 shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Login / Registro de Cliente */}
      <CustomerAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        initialMode={authInitialMode}
        onSuccess={(loggedCustomer) => {
          setCustomer(loggedCustomer);
          setIsAuthModalOpen(false);
          const needsProfile =
            loggedCustomer?._isNewRegistration ||
            loggedCustomer?._isNewGoogleUser ||
            !loggedCustomer?.phone ||
            !loggedCustomer?.doc_id ||
            !loggedCustomer?.address;
          if (needsProfile) {
            setWizardInitialStep(0);
            setShowProfileWizard(true);
          } else if (!isAppInstalledForCustomer(loggedCustomer)) {
            setWizardInitialStep(4);
            setShowProfileWizard(true);
          }
        }}
      />

      {/* Wizard de Perfil + Descarga Obligatoria de la App */}
      <ProfileWizardModal
        isOpen={showProfileWizard}
        initialStep={wizardInitialStep}
        canClose={false}
        forceInstall={true}
        customer={customer}
        onClose={() => setShowProfileWizard(false)}
        onComplete={(updatedCustomer) => {
          if (updatedCustomer) setCustomer(updatedCustomer);
          setShowProfileWizard(false);
        }}
      />
    </div>
  );
}

