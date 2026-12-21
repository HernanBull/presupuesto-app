import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Store, ChevronRight, Home, ShoppingBag, MessageSquare, User, Users,
  Utensils, ShoppingBasket, Gift, Sparkles, MapPin, LogOut, X,
  Loader2, ArrowRight, ArrowLeft, CheckCircle2, RefreshCw, Bell, LayoutGrid, Compass,
  Menu, SlidersHorizontal, IceCream, Wine, Pill
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import CustomerAuthModal from '../components/CustomerAuthModal';
import ProfileWizardModal from '../components/ProfileWizardModal';
import PwaInstallBanner from '../components/PwaInstallBanner';
import {
  MerchantStoreIllustration
} from '../components/LandingIllustrations';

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
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [loadingStores, setLoadingStores] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('ALL');
  const [showStoresList, setShowStoresList] = useState(false);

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
    // Cargar productos publicados para buscador global de productos
    supabase
      .from('ecommerce_products')
      .select('id, workspace_id, name, price, discount_price, is_offer, image_url, category')
      .limit(150)
      .then(({ data }) => {
        if (Array.isArray(data)) setCatalogProducts(data);
      })
      .catch(() => {});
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
        return /comida|restauran|burger|pizza|cafe|panad|gastron/.test(catLower);
      }
      if (activeCategoryFilter === 'MARKET') {
        return /super|abasto|market|bodeg|viver|charcut|frut|minimarket/.test(catLower);
      }
      if (activeCategoryFilter === 'HELADOS') {
        return /helad|postre|dulce|pastel|tort/.test(catLower);
      }
      if (activeCategoryFilter === 'BEBIDAS') {
        return /bebida|licor|bodeg|market|cafe/.test(catLower);
      }
      if (activeCategoryFilter === 'FARMACIAS') {
        return /farmac|salud|medic|botica/.test(catLower);
      }
      if (activeCategoryFilter === 'GIFTS') {
        return /regal|flor|tienda|ropa|moda|tech|electr|varied|acces/.test(catLower);
      }
      return true;
    });
  }, [stores, searchQuery, activeCategoryFilter]);

  const productSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const storeMap = new Map(stores.map((s) => [String(s.id), s]));
    return catalogProducts
      .filter((p) => (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q))
      .slice(0, 6)
      .map((p) => ({
        ...p,
        store: storeMap.get(String(p.workspace_id)) || null
      }))
      .filter((p) => p.store);
  }, [searchQuery, catalogProducts, stores]);

  const handleLogoutCustomer = () => {
    localStorage.removeItem('ecommerce_current_customer');
    setCustomer(null);
    setIsProfileOpen(false);
  };

  const firstName = customer?.name
    ? customer.name.split(' ')[0]
    : (customer?.email ? customer.email.split('@')[0] : 'Cliente');

  const customerInitial = firstName.charAt(0).toUpperCase() || 'E';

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

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-950 font-sans pb-28">
      {/* HERO BLANCO LIMPIO (Menú 3 barras, Notificaciones, Saludo, Canasta y Buscador de Comercios/Productos) */}
      <header className="bg-white text-slate-950 pt-4 pb-5 px-4 sm:px-6 rounded-b-[2rem] shadow-xs border-b border-slate-100 relative z-30">
        <div className="max-w-2xl mx-auto space-y-4">
          {/* Top Bar: 3 barritas a la izquierda + Notificaciones a la derecha */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIsQuickMenuOpen(true)}
              className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200/80 text-slate-800 flex items-center justify-center cursor-pointer active:scale-95 transition-all"
              title="Menú y categorías"
            >
              <Menu size={20} />
            </button>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-extrabold text-slate-700">
              <span>BCV: Bs. {bcvRate}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsNotificationsOpen(true);
                setHasUnreadNotifs(false);
                loadCustomerNotifications();
              }}
              title="Notificaciones"
              className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200/80 text-slate-800 flex items-center justify-center cursor-pointer active:scale-95 transition-all relative"
            >
              <Bell size={19} />
              {hasUnreadNotifs && (
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 absolute top-1.5 right-1.5 ring-2 ring-white" />
              )}
            </button>
          </div>

          {!showStoresList && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs sm:text-sm font-bold text-orange-600 flex items-center gap-1.5">
                  <span>{customer ? `¡Hola, ${firstName}! 👋` : '¡Bienvenido a AxonMarket! 👋'}</span>
                </p>
                <h1 className="text-[24px] sm:text-[30px] font-black text-slate-950 tracking-tight leading-[1.08]">
                  Tus compras{' '}
                  <span className="text-orange-500">esenciales</span>, directo a tu casa
                </h1>
                <p className="text-xs text-slate-500 font-medium leading-snug max-w-[240px] sm:max-w-xs">
                  Supermercados, restaurantes y productos frescos a un toque.
                </p>
              </div>

              {/* Canasta con Ruedas integrada sin recuadro sobre halo suave */}
              <div className="relative shrink-0 flex items-center justify-center -mr-2">
                <div className="absolute inset-2 rounded-full bg-gradient-to-br from-slate-200/70 via-slate-100/60 to-orange-100/50 blur-xl pointer-events-none" />
                <img
                  src="/axonmarket-basket-hero.png"
                  alt="AxonMarket Entrega Rápida"
                  style={{
                    WebkitMaskImage: 'radial-gradient(circle at center, #000 72%, transparent 100%)',
                    maskImage: 'radial-gradient(circle at center, #000 72%, transparent 100%)'
                  }}
                  className="relative z-10 w-40 sm:w-52 h-auto object-contain mix-blend-multiply pointer-events-none select-none"
                />
              </div>
            </div>
          )}

          {/* Buscador de Comercios o Productos + Botón de Categorías/Filtros */}
          <div className="relative">
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-full p-1.5 pl-4 shadow-2xs focus-within:ring-2 focus-within:ring-orange-500/30 transition-all gap-2">
              <Search size={18} className="text-orange-500 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    e.preventDefault();
                    setIsSearchFocused(false);
                    openStoresDirectory('ALL');
                  }
                }}
                placeholder="Buscar comercios o productos..."
                className="w-full bg-transparent text-sm font-semibold text-slate-950 placeholder:text-slate-400 focus:outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
                >
                  <X size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => openStoresDirectory('ALL')}
                className="w-9 h-9 rounded-full bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center shadow-sm shrink-0 cursor-pointer active:scale-95 transition-all"
                title="Filtrar por categorías y comercios"
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>

            {/* Desplegable en vivo de Comercios y Productos */}
            {!showStoresList && isSearchFocused && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-2 bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-50 max-h-80 overflow-y-auto">
                {filteredStores.length === 0 && productSearchMatches.length === 0 ? (
                  <div className="p-4 text-center text-xs font-bold text-slate-500">
                    No encontramos comercios ni productos para &quot;{searchQuery}&quot;
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredStores.slice(0, 4).map((st) => (
                      <button
                        key={`search-st-${st.id}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          navigate(`/${st.slug}`);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-orange-50 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-100 overflow-hidden flex items-center justify-center shrink-0">
                            {st.logoUrl ? (
                              <img src={st.logoUrl} alt={st.name} className="w-full h-full object-cover" />
                            ) : (
                              <Store size={16} className="text-orange-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black text-slate-900 truncate">{st.name}</p>
                            <p className="text-[11px] text-slate-500 truncate">Comercio · {st.category}</p>
                          </div>
                        </div>
                        <ChevronRight size={15} className="text-slate-400 shrink-0" />
                      </button>
                    ))}
                    {productSearchMatches.map((prod) => {
                      const pPrice = Boolean(prod.is_offer) ? Number(prod.discount_price || prod.price) : Number(prod.price);
                      return (
                        <button
                          key={`search-pr-${prod.id}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            navigate(`/${prod.store.slug}?producto=${encodeURIComponent(prod.id)}`);
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-orange-50 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                              {prod.image_url ? (
                                <img src={resolveImageUrl(prod.image_url)} alt={prod.name} className="w-full h-full object-cover" />
                              ) : (
                                <ShoppingBag size={15} className="text-orange-500" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-slate-900 truncate">{prod.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">{prod.store.name}</p>
                            </div>
                          </div>
                          <span className="text-xs font-black text-orange-600 shrink-0">${pPrice.toFixed(2)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        <PwaInstallBanner />

        {!showStoresList && (
          <>
            {/* 2 TARJETAS PRINCIPALES ESTILO PEDIDOSYA: RESTAURANTES Y SUPERMERCADOS */}
            <section className="grid grid-cols-2 gap-3">
              {/* Restaurantes */}
              <button
                type="button"
                onClick={() => openStoresDirectory('FOOD')}
                className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs hover:shadow-md transition-all text-left flex flex-col justify-between cursor-pointer active:scale-98 min-h-[155px]"
              >
                <div className="flex justify-center py-1">
                  <svg viewBox="0 0 120 90" className="w-24 h-20" fill="none">
                    <path d="M22 44c0-18 16-30 38-30s38 12 38 30H22z" fill="#f59e0b" />
                    <ellipse cx="42" cy="28" rx="3" ry="1.8" fill="#fef3c7" />
                    <ellipse cx="60" cy="22" rx="3" ry="1.8" fill="#fef3c7" />
                    <ellipse cx="76" cy="30" rx="3" ry="1.8" fill="#fef3c7" />
                    <path d="M18 48c8-5 16 5 24 0s16 5 24 0 16 5 24 0 12 2 14 4H18v-4z" fill="#22c55e" />
                    <rect x="20" y="52" width="80" height="12" rx="6" fill="#78350f" />
                    <path d="M28 52l14 9 14-9 14 9 14-9" fill="#facc15" />
                    <rect x="22" y="64" width="76" height="13" rx="6" fill="#d97706" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-950 leading-tight">Restaurantes</h2>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">La comida que te gusta</p>
                </div>
              </button>

              {/* Supermercados (Estilo PedidosYa Market) */}
              <button
                type="button"
                onClick={() => openStoresDirectory('MARKET')}
                className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs hover:shadow-md transition-all text-left flex flex-col justify-between cursor-pointer active:scale-98 min-h-[155px] relative overflow-hidden"
              >
                <span className="inline-flex items-center gap-1 self-start bg-orange-500 text-white text-[10px] font-black px-2 py-0.5 rounded-lg shadow-2xs">
                  <span>AM</span>
                  <span className="font-bold opacity-95">Market</span>
                </span>
                <div className="flex justify-center py-0.5">
                  <svg viewBox="0 0 130 92" className="w-28 h-20" fill="none">
                    {/* Bolsa de arroz roja */}
                    <rect x="16" y="20" width="34" height="48" rx="6" fill="#ef4444" />
                    <rect x="20" y="28" width="26" height="12" rx="3" fill="#ffffff" />
                    <rect x="22" y="43" width="22" height="18" rx="3" fill="#fee2e2" />
                    {/* Botella oscura atrás */}
                    <rect x="84" y="14" width="22" height="54" rx="8" fill="#7f1d1d" />
                    <rect x="89" y="6" width="12" height="10" rx="3" fill="#dc2626" />
                    <rect x="84" y="34" width="22" height="14" fill="#ef4444" />
                    {/* Lechuga fresca */}
                    <ellipse cx="66" cy="44" rx="20" ry="22" fill="#22c55e" />
                    <ellipse cx="58" cy="40" rx="14" ry="16" fill="#4ade80" />
                    {/* Tomates y huevos adelante */}
                    <circle cx="38" cy="70" r="10" fill="#dc2626" />
                    <circle cx="52" cy="72" r="9" fill="#ef4444" />
                    <ellipse cx="70" cy="73" rx="8" ry="10" fill="#fed7aa" />
                    <ellipse cx="83" cy="73" rx="8" ry="10" fill="#fdba74" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-950 leading-tight">Supermercados</h2>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Tu súper de confianza</p>
                </div>
              </button>
            </section>

            {/* SUBCATEGORÍAS CON ILUSTRACIONES COLORIDAS ESTILO PEDIDOSYA */}
            <section className="grid grid-cols-4 gap-2 sm:gap-3">
              {/* Súper */}
              <button
                type="button"
                onClick={() => openStoresDirectory('MARKET')}
                className="bg-white rounded-2xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-between gap-1.5 cursor-pointer active:scale-95 min-h-[104px]"
              >
                <div className="flex items-center justify-center pt-1">
                  <svg viewBox="0 0 80 64" className="w-16 h-13" fill="none">
                    <rect x="26" y="10" width="22" height="40" rx="4" fill="#ef4444" />
                    <rect x="26" y="18" width="22" height="14" fill="#ffffff" />
                    <rect x="48" y="16" width="16" height="34" rx="4" fill="#84cc16" />
                    <rect x="12" y="24" width="16" height="26" rx="4" fill="#fde047" />
                    <path d="M24 46c10-12 26-10 34 2-10 5-24 5-34-2z" fill="#facc15" />
                  </svg>
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 truncate w-full text-center">
                  Súper
                </span>
              </button>

              {/* Helados */}
              <button
                type="button"
                onClick={() => openStoresDirectory('HELADOS')}
                className="bg-white rounded-2xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-between gap-1.5 cursor-pointer active:scale-95 min-h-[104px]"
              >
                <div className="flex items-center justify-center pt-1">
                  <svg viewBox="0 0 80 64" className="w-16 h-13" fill="none">
                    <circle cx="30" cy="24" r="11" fill="#78350f" />
                    <circle cx="50" cy="24" r="11" fill="#f472b6" />
                    <circle cx="40" cy="18" r="12" fill="#fef3c7" />
                    <path d="M18 32h44c-2 16-10 22-22 22s-20-6-22-22z" fill="#dc2626" />
                    <ellipse cx="40" cy="32" rx="22" ry="4" fill="#b91c1c" />
                  </svg>
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 truncate w-full text-center">
                  Helados
                </span>
              </button>

              {/* Bebidas */}
              <button
                type="button"
                onClick={() => openStoresDirectory('BEBIDAS')}
                className="bg-white rounded-2xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-between gap-1.5 cursor-pointer active:scale-95 min-h-[104px]"
              >
                <div className="flex items-center justify-center pt-1">
                  <svg viewBox="0 0 80 64" className="w-16 h-13" fill="none">
                    <rect x="24" y="14" width="14" height="38" rx="4" fill="#92400e" />
                    <rect x="27" y="8" width="8" height="8" rx="2" fill="#d97706" />
                    <rect x="42" y="10" width="15" height="42" rx="4" fill="#b45309" />
                    <rect x="45" y="5" width="9" height="7" rx="2" fill="#f59e0b" />
                    <rect x="14" y="30" width="13" height="22" rx="3" fill="#ef4444" />
                    <path d="M58 28h12l-2 13a5 5 0 0 1-5 4h0a5 5 0 0 1-5-4V28z" fill="#dc2626" opacity="0.85" />
                    <path d="M64 45v7M59 52h10" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 truncate w-full text-center">
                  Bebidas
                </span>
              </button>

              {/* Farmacias */}
              <button
                type="button"
                onClick={() => openStoresDirectory('FARMACIAS')}
                className="bg-white rounded-2xl p-2 sm:p-2.5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-between gap-1.5 cursor-pointer active:scale-95 min-h-[104px]"
              >
                <div className="flex items-center justify-center pt-1">
                  <svg viewBox="0 0 80 64" className="w-16 h-13" fill="none">
                    <rect x="20" y="18" width="22" height="34" rx="5" fill="#dc2626" />
                    <rect x="25" y="11" width="12" height="8" rx="2" fill="#991b1b" />
                    <rect x="29" y="28" width="4" height="14" rx="1" fill="#ffffff" />
                    <rect x="24" y="33" width="14" height="4" rx="1" fill="#ffffff" />
                    <rect x="46" y="24" width="18" height="28" rx="4" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
                    <rect x="49" y="18" width="12" height="7" rx="2" fill="#ef4444" />
                    <rect x="14" y="42" width="14" height="10" rx="5" fill="#fca5a5" />
                  </svg>
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 truncate w-full text-center">
                  Farmacias
                </span>
              </button>
            </section>

            {/* TIRA DE LOGOS DE COMERCIOS REALES */}
            {stores.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Tiendas Oficiales
                  </h3>
                  <button
                    type="button"
                    onClick={() => openStoresDirectory('ALL')}
                    className="text-xs font-extrabold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    Ver todas →
                  </button>
                </div>
                <div className="flex items-center gap-3 overflow-x-auto pb-1 no-scrollbar">
                  {stores.map((st) => (
                    <button
                      key={`logo-strip-${st.id}`}
                      type="button"
                      onClick={() => navigate(`/${st.slug}`)}
                      className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer group active:scale-95 transition-transform"
                      title={st.name}
                    >
                      <div className="w-15 h-15 rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex items-center justify-center group-hover:border-orange-400 transition-colors">
                        {st.logoUrl && !storeLogoErrors[st.id] ? (
                          <img
                            src={st.logoUrl}
                            alt={st.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            onError={() => setStoreLogoErrors((prev) => ({ ...prev, [st.id]: true }))}
                          />
                        ) : (
                          <Store size={22} className="text-orange-500" />
                        )}
                      </div>
                      <span className="text-[10px] font-bold text-slate-700 truncate w-full text-center">
                        {st.name}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* PROMOCIONES Y AHORRA ABAJO */}
            <section className="space-y-3">
              {/* Banner Ahorra estilo PedidosYa */}
              <button
                type="button"
                onClick={() => openStoresDirectory('ALL')}
                className="w-full rounded-3xl bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-200 p-5 text-left shadow-sm hover:shadow-md transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3 border border-amber-300/80"
              >
                <div className="space-y-1 min-w-0">
                  <span className="inline-block bg-slate-950 text-amber-300 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md">
                    Ahorra Hoy
                  </span>
                  <h3 className="text-lg sm:text-xl font-black text-slate-950 leading-tight">
                    Promociones y descuentos
                  </h3>
                  <p className="text-xs font-bold text-slate-800">
                    Anímate a probar nuevos sabores y ofertas cerca de ti.
                  </p>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-slate-950 text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
                  <Sparkles size={26} />
                </div>
              </button>

              {/* Accesos Rápidos: Redes Sociales y Mapa */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/redes-sociales')}
                  className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs hover:shadow-sm text-left flex items-center gap-3 cursor-pointer active:scale-98"
                >
                  <div className="w-10 h-10 rounded-xl bg-fuchsia-50 border border-fuchsia-100 text-fuchsia-600 flex items-center justify-center shrink-0">
                    <MessageSquare size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-950 truncate">Redes Sociales</p>
                    <p className="text-[10px] font-semibold text-slate-500 truncate">Estados y videos</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/mapa')}
                  className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs hover:shadow-sm text-left flex items-center gap-3 cursor-pointer active:scale-98"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <Compass size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-950 truncate">Mapa de Tiendas</p>
                    <p className="text-[10px] font-semibold text-slate-500 truncate">Explora tu zona</p>
                  </div>
                </button>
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
                { id: 'FOOD', label: 'Restaurantes', icon: Utensils },
                { id: 'MARKET', label: 'Súper', icon: ShoppingBasket },
                { id: 'HELADOS', label: 'Helados', icon: IceCream },
                { id: 'BEBIDAS', label: 'Bebidas', icon: Wine },
                { id: 'FARMACIAS', label: 'Farmacias', icon: Pill },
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

      {/* Menú Lateral Rápido (3 Barritas) */}
      {isQuickMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex justify-start"
          onClick={() => setIsQuickMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-orange-500 text-white font-black text-sm flex items-center justify-center overflow-hidden">
                    {customer?.profile_pic && !avatarLoadError ? (
                      <img src={resolveImageUrl(customer.profile_pic)} alt={firstName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{customerInitial}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-950 truncate">{customer ? firstName : 'Invitado'}</p>
                    <p className="text-[11px] text-slate-500">BCV: Bs. {bcvRate}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsQuickMenuOpen(false)}
                  className="p-2 rounded-full bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  { label: 'Inicio', icon: Home, onClick: () => { setShowStoresList(false); setIsQuickMenuOpen(false); } },
                  { label: 'Restaurantes', icon: Utensils, onClick: () => { openStoresDirectory('FOOD'); setIsQuickMenuOpen(false); } },
                  { label: 'AxonMarket / Súper', icon: ShoppingBasket, onClick: () => { openStoresDirectory('MARKET'); setIsQuickMenuOpen(false); } },
                  { label: 'Mapa de Tiendas', icon: Compass, onClick: () => { setIsQuickMenuOpen(false); navigate('/mapa'); } },
                  { label: 'Redes Sociales', icon: MessageSquare, onClick: () => { setIsQuickMenuOpen(false); navigate('/redes-sociales'); } },
                  { label: 'Mis Compras', icon: ShoppingBag, onClick: () => { setIsQuickMenuOpen(false); navigate('/profile', { state: { tab: 'pedidos', from: '/explorar' } }); } },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left text-sm font-bold text-slate-800 hover:bg-orange-50 hover:text-orange-600 transition-colors cursor-pointer"
                    >
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              {customer ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickMenuOpen(false);
                    navigate('/profile', { state: { tab: 'menu', from: '/explorar' } });
                  }}
                  className="w-full py-3 rounded-2xl bg-slate-950 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <User size={15} />
                  <span>Ir a Mi Perfil</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsQuickMenuOpen(false);
                    setAuthInitialMode('login');
                    setIsAuthModalOpen(true);
                  }}
                  className="w-full py-3 rounded-2xl bg-orange-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <User size={15} />
                  <span>Iniciar Sesión / Registrarse</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Panel Superior de Notificaciones del Cliente */}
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
                    Estado de tus pedidos en AxonMarket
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
                      Aquí aparecerán las actualizaciones de tus pedidos y compras en AxonMarket.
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

