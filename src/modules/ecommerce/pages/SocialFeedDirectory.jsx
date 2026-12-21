import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { FileText, Cookie, Scale, FileBadge2, Shield, ShoppingBag, Search, Star, ArrowLeft, ArrowRight, TrendingUp, ShoppingCart, Store, ChevronRight, ChevronLeft, ChevronDown, ChevronUp, User, X, Package, Heart, Loader2, Zap, Lock, Utensils, ShoppingBasket, Apple, ShieldAlert, Shirt, Car, Settings, Wrench, Smartphone, Home, Sparkles, Coffee, Eye, EyeOff, MapPin, MessageSquare, CheckCircle, CheckCircle2, ShieldCheck, Menu, Bell, MoreHorizontal, MoreVertical, MessageCircle, Send, Bookmark, Camera, Image as ImageIcon, UploadCloud, Trash2, Flame, Gift, Tag, Play, LayoutDashboard, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import * as OTPAuth from 'otpauth';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import ProfileWizardModal from '../components/ProfileWizardModal';
import CustomerAuthModal from '../components/CustomerAuthModal';
import CustomerAnalyticsModal from '../components/CustomerAnalyticsModal';
import PwaInstallBanner from '../components/PwaInstallBanner';
import SocialFeedCard from '../components/SocialFeedCard';
import { ActiveFeedMediaProvider } from '../context/ActiveFeedMediaContext';
import PostCommentsDrawer from '../components/PostCommentsDrawer';
import MerchantStatusViewerModal from '../components/MerchantStatusViewerModal';
import { BUSINESS_TYPES } from '../../../config/businessTypes';
import { HeroShowcase } from '../components/HeroShowcase';
import { supabase } from '../../../supabaseClient';
import { registerUser, loginUser } from '../../../supabaseAuth';
import MerchantTrialAuthModal from '../components/MerchantTrialAuthModal';
import VipZoneModal from '../components/VipZoneModal';
import { preloadAdjacentPostsMedia } from '../services/mediaCacheService';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '106606679170-oheuro9l1qicfspsvsmf6c4ihuif2fq1.apps.googleusercontent.com';

const resolveImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) return url;
  return `https://axonmarket-api.onrender.com${url}`;
};

const DEFAULT_STORY_COVERS = [
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=500&q=80',
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=500&q=80',
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=500&q=80',
  'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=500&q=80',
  'https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?w=500&q=80',
  'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=500&q=80'
];

const formatStatusTime = (dateStr) => {
  if (!dateStr) return 'Hoy';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Hoy';
    const now = new Date();
    const diffMs = now - d;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMin / 60);

    if (diffMin < 1) return 'Ahora';
    if (diffMin < 60) return `Hace ${diffMin} min`;
    if (diffHours < 24) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Ayer';
    if (diffDays < 7) return `Hace ${diffDays}d`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return 'Hoy';
  }
};

const PasswordStrengthBar = ({ password = '' }) => {
  if (!password) return null;
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) || /[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || (/[A-Z]/.test(password) && /[0-9]/.test(password))) score += 1;

  let label = 'Débil';
  let color = 'bg-red-500 text-red-600';
  let width = 'w-1/4';

  if (score === 2) {
    label = 'Aceptable';
    color = 'bg-amber-500 text-amber-600';
    width = 'w-2/4';
  } else if (score === 3) {
    label = 'Buena';
    color = 'bg-emerald-500 text-emerald-600';
    width = 'w-3/4';
  } else if (score >= 4) {
    label = 'Segura y fuerte';
    color = 'bg-emerald-600 text-emerald-600';
    width = 'w-full';
  }

  return (
    <div className="mt-1.5 space-y-1">
      <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
        <div className={`h-full transition-all duration-300 ${width} ${color.split(' ')[0]}`} />
      </div>
      <div className="flex justify-between items-center text-[10px] font-bold">
        <span className="text-slate-400">Seguridad:</span>
        <span className={color.split(' ')[1]}>{label}</span>
      </div>
    </div>
  );
};

export default function MarketplaceDirectory() {
  const [stores, setStores] = useState([]);
  const [storeNews, setStoreNews] = useState([]);
  const [activeCommentsPost, setActiveCommentsPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('Todas');
  const [discoveryFilter, setDiscoveryFilter] = useState('all');
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false);
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const [bannerSlide, setBannerSlide] = useState(0);
  const categoriesScrollRef = useRef(null);
  const mainContainerRef = useRef(null);

  // Control de Barra de Navegación y Cabecera (Ocultamiento automático al pasar del primer comercio)
  const [isBottomNavOpen, setIsBottomNavOpen] = useState(true);
  const [isStatusViewerOpen, setIsStatusViewerOpen] = useState(false);
  const [activeStatusIndex, setActiveStatusIndex] = useState(0);
  const isNavOpenRef = useRef(true);
  isNavOpenRef.current = isBottomNavOpen;
  const lastScrollTopRef = useRef(0);
  const isWheelThrottledRef = useRef(false);

  const scrollCategories = (direction) => {
    if (categoriesScrollRef.current) {
      categoriesScrollRef.current.scrollBy({ left: direction * 280, behavior: 'smooth' });
    }
  };

  const navigate = useNavigate();
  const location = useLocation();

  // Auth State
  const [currentCustomer, setCurrentCustomer] = useState(null);

  const uniqueFollowedStores = useMemo(() => {
    const map = new Map();
    if (Array.isArray(currentCustomer?.following)) {
      currentCustomer.following.forEach((f) => {
        if (!f) return;
        const key = f.workspace_id || f.id || f.slug || f.store_slug;
        if (key && !map.has(String(key))) {
          map.set(String(key), {
            id: f.id || f.workspace_id,
            slug: f.slug || f.store_slug || f.id,
            name: f.name || f.store_name || 'Tienda',
            logo: f.logo || f.store_logo || null,
          });
        }
      });
    }
    const rawFavs = Array.isArray(currentCustomer?.favorites) ? currentCustomer.favorites : [];
    rawFavs.forEach((item) => {
      if (!item || typeof item === 'string') return;
      const isPost = item.type === 'post' || Boolean(item.postId) || item.isPost === true;
      if (!isPost) {
        const key = item.slug || item.store_slug || item.id;
        if (key && !map.has(String(key))) {
          map.set(String(key), {
            id: item.id,
            slug: item.slug || item.store_slug || item.id,
            name: item.name || item.store_name || 'Tienda',
            logo: item.logo || item.store_logo || null,
          });
        }
      }
    });
    return Array.from(map.values());
  }, [currentCustomer?.following, currentCustomer?.favorites]);

  const handleUnfollowStore = async (storeKey) => {
    if (!currentCustomer || !storeKey) return;
    const nextFollowing = (Array.isArray(currentCustomer.following) ? currentCustomer.following : []).filter(
      (f) => String(f?.workspace_id || f?.id || f?.slug || f?.store_slug) !== String(storeKey)
    );
    const nextFavs = (Array.isArray(currentCustomer.favorites) ? currentCustomer.favorites : []).filter(
      (f) => String(f?.slug || f?.store_slug || f?.id) !== String(storeKey)
    );
    const updatedCustomer = { ...currentCustomer, following: nextFollowing, favorites: nextFavs };
    setCurrentCustomer(updatedCustomer);
    try {
      localStorage.setItem('ecommerce_current_customer', JSON.stringify(updatedCustomer));
      if (currentCustomer.id) {
        await supabase
          .from('ecommerce_customers')
          .update({ following: nextFollowing, favorites: nextFavs })
          .eq('id', currentCustomer.id);
      }
      toast.success('Comercio quitado de tus seguidos');
    } catch {}
  };
  const [currentMerchant, setCurrentMerchant] = useState(() => {
    if (typeof window === 'undefined') return null;
    const wsId = localStorage.getItem('activeWorkspace') || localStorage.getItem('workspace_id');
    const storeSlug = localStorage.getItem('storeSlug');
    const storeName = localStorage.getItem('merchant_store_name') || localStorage.getItem('storeName');
    if (wsId && wsId !== 'default_workspace' && wsId !== 'null' && wsId !== 'undefined' && wsId.trim() !== '') {
      return { id: wsId.trim(), slug: storeSlug || '', name: storeName || 'Tienda Oficial' };
    }
    return null;
  });
  const hasMerchantAccess = useMemo(() => {
    try {
      // Bloqueo estricto: Roles operativos por QR (Cajero o Picker) nunca ven el botón de Panel Admin
      const isCashierKiosk = localStorage.getItem('axon_cashier_mode') === 'true' || localStorage.getItem('axonpos_active_user_role') === 'CASHIER';
      const isPickerKiosk = localStorage.getItem('axon_picker_mode') === 'true' || localStorage.getItem('axonpos_active_user_role') === 'PICKER';
      if (isCashierKiosk || isPickerKiosk) return false;

      const ws = localStorage.getItem('activeWorkspace');
      return Boolean((ws && ws !== 'default_workspace') || currentMerchant);
    } catch {
      return Boolean(currentMerchant);
    }
  }, [currentMerchant]);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('register');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', docId: '', phone: '', address: '' });
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isVipModalOpen, setIsVipModalOpen] = useState(false);
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirmPassword, setShowAuthConfirmPassword] = useState(false);

  // Merchant Auth State
  const [isMerchantModalOpen, setIsMerchantModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [logoutConfirmType, setLogoutConfirmType] = useState(null); // 'customer' | 'merchant' | 'exit_home' | null
  const [merchantAuthMode, setMerchantAuthMode] = useState('register');
  const [merchantRegStep, setMerchantRegStep] = useState(1); // 1: Email, 2: Name, 3: 2FA
  const [merchantMfaSecret, setMerchantMfaSecret] = useState('');
  const [merchantMfaUrl, setMerchantMfaUrl] = useState('');
  const [merchantMfaCode, setMerchantMfaCode] = useState('');
  const [tempWorkspace, setTempWorkspace] = useState(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [merchantTermsAccepted, setMerchantTermsAccepted] = useState(false);
  const [merchantForm, setMerchantForm] = useState({
    ownerName: '',
    contactPhone: '',
    contactEmail: '',
    businessName: '',
    description: '',
    logoFile: null,
    logoPreview: '',
    coverFile: null,
    coverPreview: '',
    email: '',
    password: '',
    category: 'Víveres',
    scheduleActive: true,
    scheduleOpen: '08:00',
    scheduleClose: '18:00',
    closeWarningMinutes: 30,
    workingDays: {
      lunes: true, martes: true, miercoles: true, jueves: true, viernes: true, sabado: false, domingo: false
    },
    rifPrefix: 'V',
    rifNumber: '',
    pagoMovilPhone: '',
    pagoMovilBank: '',
    pagoMovilId: '',
    addressState: '',
    addressCity: '',
    addressLine: '',
    gpsCoords: null
  });

  const merchantLogoInputRef = useRef(null);
  const merchantCoverInputRef = useRef(null);

  const handleMerchantLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('El logotipo no debe superar los 5 MB.');
      return;
    }
    setMerchantForm(prev => ({
      ...prev,
      logoFile: file,
      logoPreview: URL.createObjectURL(file)
    }));
  };

  const handleMerchantCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      alert('La foto de portada no debe superar los 10 MB.');
      return;
    }
    setMerchantForm(prev => ({
      ...prev,
      coverFile: file,
      coverPreview: URL.createObjectURL(file)
    }));
  };

  const handleRemoveMerchantLogo = (e) => {
    e.stopPropagation();
    setMerchantForm(prev => ({ ...prev, logoFile: null, logoPreview: '' }));
    if (merchantLogoInputRef.current) merchantLogoInputRef.current.value = '';
  };

  const handleRemoveMerchantCover = (e) => {
    e.stopPropagation();
    setMerchantForm(prev => ({ ...prev, coverFile: null, coverPreview: '' }));
    if (merchantCoverInputRef.current) merchantCoverInputRef.current.value = '';
  };
  const [merchantLoading, setMerchantLoading] = useState(false);
  const [showMerchantPassword, setShowMerchantPassword] = useState(false);
  const [showMerchantConfirmPassword, setShowMerchantConfirmPassword] = useState(false);
  const [merchantConfirmPassword, setMerchantConfirmPassword] = useState('');
  const isMobile = /Mobi|Android/i.test(navigator.userAgent);
  const [loadingTextIndex, setLoadingTextIndex] = useState(0);
  const loadingTexts = ["Configurando tu base de datos...", "Asociando métodos de pago...", "Desplegando tu vitrina..."];

  useEffect(() => {
    if (merchantRegStep === 7) {
      const interval = setInterval(() => {
        setLoadingTextIndex(prev => (prev < loadingTexts.length - 1 ? prev + 1 : prev));
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [merchantRegStep]);

  // Pending store to visit after login
  const [pendingStoreSlug, setPendingStoreSlug] = useState(null);

  // Cart State
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [globalCart, setGlobalCart] = useState({});
  const [isFeedCleanMode, setIsFeedCleanMode] = useState(false);

  // Typewriter State
  const [typedCount, setTypedCount] = useState(0);
  const fullText = "Descubre comercios locales sin intermediarios.";

  // BCV Rate State
  const [bcvRate, setBcvRate] = useState('...');

  useEffect(() => {
    const fetchBcvRate = async () => {
      try {
        const res = await fetch('https://axonmarket-api.onrender.com/api/bcv');
        const data = await res.json();
        if (res.ok && data.rate) {
          setBcvRate(Number(data.rate).toFixed(2));
        } else if (data.fallbackRate) {
          setBcvRate(Number(data.fallbackRate).toFixed(2));
        }
      } catch (err) {
        console.error('Error fetching BCV rate:', err);
      }
    };
    fetchBcvRate();
  }, []);

  useEffect(() => {
    if (location.state?.openMerchantRegister || location.state?.openMerchantModal) {
      setIsMerchantModalOpen(true);
      setMerchantAuthMode(location.state?.mode || 'register');
    }
    if (location.state?.openAuthModal) {
      setIsAuthModalOpen(true);
    }
    if (location.state?.searchQuery) {
      setSearchTerm(location.state.searchQuery);
    }
    if (location.state?.category) {
      setActiveCategory(location.state.category);
    }
  }, [location.state]);

  useEffect(() => {
    let interval;
    if (!currentCustomer && !currentMerchant) {
      interval = setInterval(() => {
        setBannerSlide(prev => (prev + 1) % 2);
      }, 5000);
    }
    return () => clearInterval(interval);
  }, [currentCustomer, currentMerchant]);

  useEffect(() => {
    if (typedCount < fullText.length) {
      const timeout = setTimeout(() => {
        setTypedCount(c => c + 1);
      }, Math.random() * 50 + 80); // Lento y aleatorio (human-like)
      return () => clearTimeout(timeout);
    }
  }, [typedCount]);

  const loadGlobalCart = () => {
    try {
      setGlobalCart(JSON.parse(localStorage.getItem('ecommerce_global_cart') || '{}'));
    } catch (e) { }
  };

  useEffect(() => {
    isNavOpenRef.current = isBottomNavOpen;
  }, [isBottomNavOpen]);

  useEffect(() => {
    const fetchStores = async () => {
      const cached = localStorage.getItem('ecommerce_marketplace_stores');
      if (cached) {
        try {
          setStores(JSON.parse(cached));
          setLoading(false);
        } catch (e) { }
      }


      // Also fetch if there is a logged-in merchant
      const wsId = localStorage.getItem('activeWorkspace');
      const storeSlug = localStorage.getItem('storeSlug');
      if (wsId) {
        supabase.from('workspaces').select('name').eq('id', wsId).single().then(({ data }) => {
          if (data) setCurrentMerchant({ id: wsId, slug: storeSlug, name: data.name });
        });
      }

      // Caché inteligente TTL (2 minutos) para evitar descargas repetitivas desde Supabase/Cloudflare
      const lastSyncAt = Number(localStorage.getItem('ecommerce_feed_last_sync_at') || 0);
      const isCacheFresh = cached && (Date.now() - lastSyncAt < 120000);

      try {
        const cachedNews = localStorage.getItem('ecommerce_cached_store_news_v1');
        if (cachedNews) {
          const parsedNews = JSON.parse(cachedNews);
          if (Array.isArray(parsedNews) && parsedNews.length > 0) {
            setStoreNews(parsedNews);
          }
        }
      } catch {}

      if (isCacheFresh) {
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from('workspaces')
        .select('id, name, store_slug, map_address, status, config')
        .eq('status', 'Activo');
      if (!error && data) {
        const newCache = JSON.stringify(data);
        if (cached !== newCache) {
          setStores(data);
          localStorage.setItem('ecommerce_marketplace_stores', newCache);
        }
      } else if (error) {
        console.error("Error fetching stores:", error);
      }

      try {
        const { data: newsData } = await supabase
          .from('ecommerce_store_news')
          .select('*')
          .eq('status', 'Publicado')
          .order('created_at', { ascending: false })
          .limit(40);
        if (newsData && newsData.length > 0) {
          setStoreNews(newsData);
          try {
            localStorage.setItem('ecommerce_cached_store_news_v1', JSON.stringify(newsData));
          } catch {}
        }
        localStorage.setItem('ecommerce_feed_last_sync_at', String(Date.now()));
      } catch (newsErr) {
        console.warn("Error fetching store news:", newsErr);
      }

      setLoading(false);
    };
    fetchStores();

    const savedCustomer = localStorage.getItem('ecommerce_current_customer');
    if (savedCustomer) {
      const parsed = JSON.parse(savedCustomer);
      if (parsed.profilePic && !parsed.profile_pic) {
        parsed.profile_pic = parsed.profilePic;
        delete parsed.profilePic;
        localStorage.setItem('ecommerce_current_customer', JSON.stringify(parsed));
      }
      setCurrentCustomer(parsed);
      if (!parsed.phone || (!parsed.docId && !parsed.doc_id) || !parsed.address || !parsed.name || parsed.name === parsed.email.split('@')[0] || parsed.name === parsed.email) {
        setIsWizardOpen(true);
      }
    }

    loadGlobalCart();
    window.addEventListener('cart_updated', loadGlobalCart);

    const handleCustomerUpdated = (e) => {
      if (e?.detail) {
        setCurrentCustomer(e.detail);
      } else {
        const saved = localStorage.getItem('ecommerce_current_customer');
        if (saved) {
          try { setCurrentCustomer(JSON.parse(saved)); } catch (err) { }
        }
      }
    };
    window.addEventListener('customer_updated', handleCustomerUpdated);

    // Auto-open merchant register if navigated from Pricing
    if (location.state && location.state.openMerchantRegister) {
      setMerchantAuthMode('register');
      setIsMerchantModalOpen(true);
      // Opcional: const selectedPlan = location.state.selectedPlan;
      window.history.replaceState({}, document.title); // clear state to avoid reopening on refresh
    }

    // Detect password recovery magic link
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset');
        setIsAuthModalOpen(true);
      }
    });

    return () => {
      if (authListener?.subscription) authListener.subscription.unsubscribe();
      window.removeEventListener('cart_updated', loadGlobalCart);
      window.removeEventListener('customer_updated', handleCustomerUpdated);
    };
  }, [location.state]);

  const totalCartItems = Object.values(globalCart).reduce((acc, store) => {
    return acc + Object.values(store.items).reduce((sum, item) => sum + item.quantity, 0);
  }, 0);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (authForm.password !== authConfirmPassword) {
      alert("Las contraseñas no coinciden.");
      return;
    }
    const passReqs = [
      authForm.password.length >= 8,
      /[A-Z]/.test(authForm.password),
      /[a-z]/.test(authForm.password),
      /[0-9]/.test(authForm.password),
      /[^A-Za-z0-9]/.test(authForm.password)
    ];
    if (passReqs.some(r => !r)) {
      alert("La contraseña no cumple con los requisitos mínimos de seguridad.");
      return;
    }
    try {
      // Limpiar cualquier sesión expirada (JWT) que haya quedado en caché antes de registrar
      await supabase.auth.signOut();

      const authData = await registerUser(authForm.email, authForm.password, { name: authForm.name });

      if (authData?.user?.identities && authData.user.identities.length === 0) {
        alert("Este correo ya está registrado en nuestra plataforma. Por favor, inicia sesión.");
        setAuthMode('login');
        return;
      }

      const finalName = authForm.name ? authForm.name.trim() : authForm.email.split('@')[0];
      const { data: existingName } = await supabase
        .from('ecommerce_customers')
        .select('id')
        .ilike('name', finalName)
        .maybeSingle();

      if (existingName) {
        alert('Este nombre de usuario ya está registrado por otra persona. Por favor, elige uno distinto para evitar cuentas duplicadas.');
        return;
      }

      const newCustomer = {
        id: authData.user.id,
        name: authForm.name,
        email: authForm.email,
        password: 'SUPABASE_AUTH',
        doc_id: authForm.docId,
        phone: authForm.phone,
        address: authForm.address,
        status: 'Activo',
        join_date: new Date().toISOString()
      };

      const { error } = await supabase.from('ecommerce_customers').insert([newCustomer]);
      if (error && error.code !== '23505') throw error;

      if (!authData?.session) {
        alert("¡Registro exitoso! Por favor revisa tu bandeja de entrada o spam para confirmar tu correo electrónico. No podrás continuar hasta que lo verifiques.");
        setIsAuthModalOpen(false);
        setAuthMode('login');
        return;
      }

      const user = {
        ...newCustomer,
        docId: newCustomer.doc_id,
        addresses: [],
        payment_profile: [],
        favorites: [],
        wishlist: [],
        orders: []
      };
      localStorage.setItem('ecommerce_current_customer', JSON.stringify(user));
      localStorage.removeItem('activeWorkspace');
      setCurrentCustomer(user);
      setIsAuthModalOpen(false);

      if (!user.phone || !user.doc_id || !user.address || !user.name || user.name === user.email.split('@')[0] || user.name === user.email) {
        setIsWizardOpen(true);
      } else if (pendingStoreSlug) {
        navigate(`/${pendingStoreSlug}`);
        setPendingStoreSlug(null);
      }
    } catch (err) {
      console.error(err);
      let errorMsg = err.message || 'Error al registrarse';
      if (errorMsg.includes('For security purposes, you can only request this after')) {
        errorMsg = 'Por seguridad anti-spam, debes esperar 1 minuto antes de volver a intentarlo.';
      }
      alert(errorMsg);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const rawIdentifier = (authForm.email || '').trim();
      let targetEmail = rawIdentifier;
      let matchedCustomer = null;

      // Si el usuario ingresó cédula o RIF en lugar de correo (ej. 36430689 o V-36430689)
      if (!rawIdentifier.includes('@')) {
        const cleanDocInput = rawIdentifier.replace(/[^0-9]/g, '');
        const { data: byDoc } = await supabase
          .from('ecommerce_customers')
          .select('*')
          .or(`doc_id.eq.${cleanDocInput},doc_id.ilike.%${cleanDocInput}%`)
          .maybeSingle();

        if (byDoc) {
          matchedCustomer = byDoc;
          if (byDoc.email) {
            targetEmail = byDoc.email;
          }
        } else {
          alert('No encontramos ninguna cuenta registrada con esa cédula.');
          return;
        }
      }

      let authData = null;
      try {
        authData = await loginUser(targetEmail, authForm.password);
      } catch (authErr) {
        // Fallback: si el cliente tiene contraseña directa en ecommerce_customers
        if (!matchedCustomer) {
          const { data: byEmail } = await supabase
            .from('ecommerce_customers')
            .select('*')
            .ilike('email', targetEmail)
            .maybeSingle();
          matchedCustomer = byEmail;
        }

        if (matchedCustomer && matchedCustomer.password === authForm.password) {
          authData = { user: { id: matchedCustomer.id, email: matchedCustomer.email || targetEmail } };
        } else {
          throw authErr;
        }
      }

      let { data: customerData } = await supabase
        .from('ecommerce_customers')
        .select('*')
        .eq('id', authData.user.id)
        .maybeSingle();

      if (!customerData) {
        if (matchedCustomer) {
          customerData = matchedCustomer;
        } else {
          const { data: byEmail } = await supabase
            .from('ecommerce_customers')
            .select('*')
            .ilike('email', targetEmail)
            .maybeSingle();
          if (byEmail) {
            customerData = byEmail;
            await supabase.from('ecommerce_customers').update({ id: authData.user.id }).eq('email', targetEmail);
          }
        }
      }

      let safePaymentProfiles = [];
      if (customerData?.payment_profile) {
        if (Array.isArray(customerData.payment_profile)) {
          safePaymentProfiles = customerData.payment_profile;
        } else if (typeof customerData.payment_profile === 'object' && Object.keys(customerData.payment_profile).length > 0) {
          safePaymentProfiles = [customerData.payment_profile];
        } else if (typeof customerData.payment_profile === 'string') {
          try {
            const p = JSON.parse(customerData.payment_profile);
            safePaymentProfiles = Array.isArray(p) ? p : [p];
          } catch (e) { }
        }
      }

      let safeAddresses = [];
      if (customerData?.addresses) {
        if (Array.isArray(customerData.addresses)) {
          safeAddresses = customerData.addresses;
        } else if (typeof customerData.addresses === 'string') {
          try { safeAddresses = JSON.parse(customerData.addresses); } catch (e) { }
        }
      }

      let safeFavorites = [];
      if (customerData?.favorites) {
        if (Array.isArray(customerData.favorites)) {
          safeFavorites = customerData.favorites;
        } else if (typeof customerData.favorites === 'string') {
          try { safeFavorites = JSON.parse(customerData.favorites); } catch (e) { }
        }
      }

      const user = customerData ? {
        ...customerData,
        docId: customerData.doc_id || customerData.docId || '',
        addresses: safeAddresses,
        payment_profile: safePaymentProfiles,
        favorites: safeFavorites,
        wishlist: Array.isArray(customerData.wishlist) ? customerData.wishlist : [],
        orders: []
      } : {
        id: authData.user.id,
        email: authData.user.email,
        name: authData.user.user_metadata?.name || authData.user.email?.split('@')[0] || 'Usuario',
        doc_id: '',
        docId: '',
        phone: '',
        address: '',
        addresses: [],
        payment_profile: [],
        favorites: [],
        wishlist: [],
        orders: []
      };

      localStorage.setItem('ecommerce_current_customer', JSON.stringify(user));
      localStorage.removeItem('activeWorkspace');
      setCurrentCustomer(user);
      setIsAuthModalOpen(false);

      const cleanPhone = (user.phone || '').replace(/\D/g, '');
      const cleanDoc = (user.docId || user.doc_id || '').replace(/\D/g, '');
      if (!user.name || user.name === user.email?.split('@')[0] || cleanPhone.length < 11 || cleanDoc.length < 6 || !user.address) {
        setIsWizardOpen(true);
      } else if (pendingStoreSlug) {
        navigate(`/${pendingStoreSlug}`);
        setPendingStoreSlug(null);
      }
    } catch (err) {
      console.error(err);
      alert('Credenciales incorrectas o error de conexión');
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    try {
      const base64Url = credentialResponse.credential.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map(function (c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      const payload = JSON.parse(jsonPayload);
      const { email, name, picture } = payload;

      if (!email) {
        alert('No se pudo obtener el email de Google');
        return;
      }

      const cleanEmail = email.trim().toLowerCase();

      // Sincronizar sesión con Supabase Auth si está configurado
      try {
        if (supabase.auth?.signInWithIdToken) {
          await supabase.auth.signInWithIdToken({
            provider: 'google',
            token: credentialResponse.credential,
          });
        }
      } catch (authErr) {
        console.warn('Supabase signInWithIdToken omitido o no configurado:', authErr);
      }

      // Buscar cliente existente por email (insensible a mayúsculas/minúsculas)
      let { data: user } = await supabase
        .from('ecommerce_customers')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();

      let isNewUser = false;
      if (!user) {
        // Auto-creación de cuenta sin bloqueos ni errores
        isNewUser = true;
        const id = 'CUS-' + Math.floor(Math.random() * 1000000);
        const randomPassNum = Math.floor(1000 + Math.random() * 9000);
        const generatedPassword = `Axon${randomPassNum}`;
        const newUser = {
          id,
          email: cleanEmail,
          password: generatedPassword,
          name: name || cleanEmail.split('@')[0],
          profile_pic: picture || '',
          phone: '',
          doc_id: '',
          address: '',
          wishlist: [],
          join_date: new Date().toISOString()
        };
        const { error: insertErr } = await supabase.from('ecommerce_customers').insert([newUser]);
        if (insertErr) {
          console.error('Error insertando cliente en ecommerce_customers:', insertErr);
          const { data: retryUser } = await supabase
            .from('ecommerce_customers')
            .select('*')
            .ilike('email', cleanEmail)
            .maybeSingle();
          user = retryUser || newUser;
        } else {
          user = newUser;
        }

        // Enviar correo de bienvenida en segundo plano
        supabase.functions.invoke('send-welcome-email', {
          body: { email: user.email, name: user.name }
        }).catch(e => console.error('Error sending welcome email:', e));
      }

      let safePaymentProfiles = [];
      if (user?.payment_profile) {
        if (Array.isArray(user.payment_profile)) {
          safePaymentProfiles = user.payment_profile;
        } else if (typeof user.payment_profile === 'object' && Object.keys(user.payment_profile).length > 0) {
          safePaymentProfiles = [user.payment_profile];
        } else if (typeof user.payment_profile === 'string') {
          try {
            const p = JSON.parse(user.payment_profile);
            safePaymentProfiles = Array.isArray(p) ? p : [p];
          } catch (e) { }
        }
      }

      let safeAddresses = [];
      if (user?.addresses) {
        if (Array.isArray(user.addresses)) {
          safeAddresses = user.addresses;
        } else if (typeof user.addresses === 'string') {
          try { safeAddresses = JSON.parse(user.addresses); } catch (e) { }
        }
      }

      const mappedUser = {
        ...user,
        auth_provider: 'google',
        is_verified: true,
        status: 'Activo',
        docId: user.doc_id || user.docId || '',
        addresses: safeAddresses,
        payment_profile: safePaymentProfiles,
        favorites: Array.isArray(user.favorites) ? user.favorites : [],
        wishlist: Array.isArray(user.wishlist) ? user.wishlist : [],
        orders: []
      };
      localStorage.setItem('ecommerce_current_customer', JSON.stringify(mappedUser));
      localStorage.removeItem('activeWorkspace');
      setCurrentCustomer(mappedUser);
      setIsAuthModalOpen(false);

      // Verificar si requiere completar perfil (teléfono 11 dígitos, cédula 6 dígitos)
      const cleanPhone = (mappedUser.phone || '').replace(/\D/g, '');
      const cleanDoc = (mappedUser.doc_id || mappedUser.docId || '').replace(/\D/g, '');
      const isProfileIncomplete = isNewUser || !mappedUser.address || cleanPhone.length < 11 || cleanDoc.length < 6;

      if (isProfileIncomplete) {
        setIsWizardOpen(true);
      } else if (pendingStoreSlug) {
        navigate(`/${pendingStoreSlug}`);
        setPendingStoreSlug(null);
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al iniciar con Google');
    }
  };

  const handleMerchantLogin = async (e) => {
    e.preventDefault();
    setMerchantLoading(true);
    try {
      const authData = await loginUser(merchantForm.email, merchantForm.password);

      const { data: wsData, error } = await supabase
        .from('workspaces')
        .select('*')
        .eq('id', authData.user.id)
        .single();

      if (error) throw new Error('No se encontró una tienda asociada a esta cuenta');

      localStorage.setItem('activeWorkspace', wsData.id);
      localStorage.setItem('storeSlug', wsData.store_slug || '');

      setTimeout(() => {
        navigate('/dashboard');
      }, 500);
    } catch (err) {
      console.error(err);
      alert(err.message || 'Credenciales incorrectas');
      setMerchantLoading(false);
    }
  };

  const handleGoogleMerchantSuccess = async (credentialResponse) => {
    try {
      const base64Url = credentialResponse.credential.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map(function (c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      const payload = JSON.parse(jsonPayload);
      if (payload.email) {
        const cleanEmail = payload.email.trim().toLowerCase();

        // Sincronizar Supabase Auth si está soportado
        try {
          if (supabase.auth?.signInWithIdToken) {
            await supabase.auth.signInWithIdToken({
              provider: 'google',
              token: credentialResponse.credential,
            });
          }
        } catch (authErr) {
          console.warn('Supabase signInWithIdToken omitido:', authErr);
        }

        // Verificar si la tienda ya existe (por adminEmail)
        let { data: wsData } = await supabase
          .from('workspaces')
          .select('*')
          .ilike('config->>adminEmail', cleanEmail)
          .maybeSingle();

        if (wsData) {
          // Si ya tiene tienda, iniciar sesión directamente en el ERP
          localStorage.setItem('activeWorkspace', wsData.id);
          localStorage.setItem('storeSlug', wsData.store_slug || '');
          setIsMerchantModalOpen(false);
          setTimeout(() => {
            navigate('/dashboard');
          }, 400);
        } else {
          // Si no tiene tienda, avanzar fluidamente al paso 2 de registro de tienda
          const randomPassword = Math.random().toString(36).slice(-10) + "Aa1!";
          setMerchantForm(prev => ({
            ...prev,
            email: cleanEmail,
            contactEmail: cleanEmail,
            ownerName: payload.name || prev.ownerName,
            password: randomPassword
          }));
          setMerchantAuthMode('register');
          setMerchantRegStep(2);
        }
      }
    } catch (err) {
      console.error('Error decoding google credential', err);
      alert('Hubo un problema al procesar la cuenta de Google.');
    }
  };

  const handleMerchantRegisterStep1 = (e) => {
    e.preventDefault();
    if (merchantForm.password !== merchantConfirmPassword) {
      alert("Las contraseñas no coinciden.");
      return;
    }
    const passReqs = [
      merchantForm.password.length >= 8,
      /[A-Z]/.test(merchantForm.password),
      /[a-z]/.test(merchantForm.password),
      /[0-9]/.test(merchantForm.password),
      /[^A-Za-z0-9]/.test(merchantForm.password)
    ];
    if (passReqs.some(r => !r)) {
      alert("La contraseña no cumple con los requisitos mínimos de seguridad.");
      return;
    }
    if (merchantForm.email && merchantForm.password) setMerchantRegStep(2);
  };

  const handleMerchantRegisterStep2 = async (e) => {
    e.preventDefault();
    const contactPhoneClean = (merchantForm.contactPhone || '').replace(/\D/g, '');
    if (contactPhoneClean.length < 11) {
      alert('El teléfono de contacto debe tener al menos 11 números (Ej. 0414-1234567).');
      return;
    }
    if (merchantForm.businessName && merchantForm.ownerName && merchantForm.contactEmail) {
      setMerchantLoading(true);
      try {
        const { data, error } = await supabase
          .from('workspaces')
          .select('name')
          .ilike('name', merchantForm.businessName.trim());

        if (error) throw error;

        if (data && data.length > 0) {
          alert('Este nombre de negocio ya está registrado por otro comerciante. Por favor, elige uno diferente.');
          setMerchantLoading(false);
          return;
        }

        setMerchantRegStep(3);
      } catch (err) {
        console.error('Error verificando nombre del negocio:', err);
        alert('Hubo un error verificando la disponibilidad del nombre. Por favor intenta de nuevo.');
      }
      setMerchantLoading(false);
    }
  };

  const handleMerchantRegisterStep3 = (e) => {
    e.preventDefault();
    if (!merchantForm.scheduleActive || (merchantForm.scheduleOpen && merchantForm.scheduleClose)) setMerchantRegStep(4);
  };

  const handleMerchantRegisterStep4 = async (e) => {
    e.preventDefault();
    const rifClean = (merchantForm.rifNumber || '').replace(/\D/g, '');
    if (rifClean.length < 6) {
      alert('El número de RIF debe tener al menos 6 números.');
      return;
    }
    const pmPhoneClean = (merchantForm.pagoMovilPhone || '').replace(/\D/g, '');
    if (pmPhoneClean.length < 11) {
      alert('El teléfono de Pago Móvil debe tener al menos 11 números (Ej. 0414-1234567).');
      return;
    }
    const pmIdClean = (merchantForm.pagoMovilId || '').replace(/\D/g, '');
    if (pmIdClean.length < 6) {
      alert('La cédula o RIF de Pago Móvil debe tener al menos 6 números.');
      return;
    }
    if (merchantForm.rifNumber && merchantForm.pagoMovilPhone && merchantForm.pagoMovilBank) {
      setMerchantLoading(true);
      const fullRif = merchantForm.rifPrefix + merchantForm.rifNumber;
      try {
        const { data, error } = await supabase.from('workspaces').select('id').eq('config->>rif', fullRif);
        if (data && data.length > 0) {
          alert('Este RIF ya está registrado en otra tienda.');
          setMerchantLoading(false);
          return;
        }
      } catch (err) {
        console.error("Error verificando RIF:", err);
      }
      setMerchantLoading(false);
      setMerchantRegStep(5);
    }
  };

  const handleMerchantRegisterStep5 = async (e) => {
    e.preventDefault();
    setMerchantLoading(true);
    try {
      // Limpiar cualquier sesión expirada (JWT) que haya quedado en caché antes de registrar
      await supabase.auth.signOut();

      const authData = await registerUser(merchantForm.email, merchantForm.password, { name: merchantForm.businessName });

      if (authData?.user?.identities && authData.user.identities.length === 0) {
        alert("Este correo ya está registrado. Por favor, inicia sesión en lugar de crear una nueva cuenta.");
        setMerchantAuthMode('login');
        setMerchantLoading(false);
        return;
      }

      const generatedSlug = merchantForm.businessName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');

      // Generar 2FA
      const secret = new OTPAuth.Secret({ size: 20 });
      const totp = new OTPAuth.TOTP({
        issuer: 'Axon Market',
        label: merchantForm.businessName,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: secret
      });
      setMerchantMfaSecret(secret.base32);
      setMerchantMfaUrl(totp.toString());

      const resolvedAddress = merchantForm.addressLine || [merchantForm.addressCity, merchantForm.addressState].filter(v => v && v !== 'Por definir').join(', ') || 'Venezuela';
      const resolvedDescription = merchantForm.description?.trim() || `Bienvenido a ${merchantForm.businessName}. Especialistas en ${merchantForm.category}. Calidad y atención garantizada.`;

      // Subida de Logo y Portada HD a Supabase Storage (bucket ecommerce)
      let uploadedLogoUrl = null;
      let uploadedCoverUrl = null;

      if (merchantForm.logoFile) {
        try {
          const logoExt = merchantForm.logoFile.name.split('.').pop() || 'png';
          const logoPath = `store_assets/${authData.user.id}/logo_${Date.now()}.${logoExt}`;
          const { error: logoErr } = await supabase.storage.from('ecommerce').upload(logoPath, merchantForm.logoFile, { upsert: true });
          if (!logoErr) {
            const { data: logoData } = supabase.storage.from('ecommerce').getPublicUrl(logoPath);
            if (logoData?.publicUrl) uploadedLogoUrl = logoData.publicUrl;
          } else {
            console.warn("Error subiendo logo a storage:", logoErr);
          }
        } catch (e) {
          console.warn("Error procesando logo:", e);
        }
      }

      if (merchantForm.coverFile) {
        try {
          const coverExt = merchantForm.coverFile.name.split('.').pop() || 'jpg';
          const coverPath = `store_assets/${authData.user.id}/cover_${Date.now()}.${coverExt}`;
          const { error: coverErr } = await supabase.storage.from('ecommerce').upload(coverPath, merchantForm.coverFile, { upsert: true });
          if (!coverErr) {
            const { data: coverData } = supabase.storage.from('ecommerce').getPublicUrl(coverPath);
            if (coverData?.publicUrl) uploadedCoverUrl = coverData.publicUrl;
          } else {
            console.warn("Error subiendo portada a storage:", coverErr);
          }
        } catch (e) {
          console.warn("Error procesando portada:", e);
        }
      }

      const initialConfig = {
        adminEmail: merchantForm.email,
        description: resolvedDescription,
        business_type: merchantForm.category,
        categories: [merchantForm.category],
        modules: ['orders', 'inventory', 'analytics', 'product_studio'],
        logoUrl: uploadedLogoUrl,
        coverUrl: uploadedCoverUrl,
        heroUrl: uploadedCoverUrl,
        storefront: {
          logoUrl: uploadedLogoUrl,
          coverUrl: uploadedCoverUrl,
          heroUrl: uploadedCoverUrl
        },
        paymentProfile: {
          paymentMobile: true,
          pmBank: merchantForm.pagoMovilBank,
          pmPhone: merchantForm.pagoMovilPhone,
          pmId: merchantForm.pagoMovilId || `${merchantForm.rifPrefix}-${merchantForm.rifNumber}`,
          zelleActive: false,
          zelleEmail: '',
          zelleName: '',
          cashActive: false
        },
        shippingProfile: {
          flatRate: 0,
          freeShipping: false
        },
        scheduleProfile: {
          scheduleActive: merchantForm.scheduleActive,
          workDays: merchantForm.workingDays,
          openTime: merchantForm.scheduleOpen,
          closeTime: merchantForm.scheduleClose,
          closeWarningMinutes: merchantForm.closeWarningMinutes || 30
        },
        address: resolvedAddress,
        location: merchantForm.gpsCoords ? {
          lat: merchantForm.gpsCoords.lat,
          lng: merchantForm.gpsCoords.lng,
          address: resolvedAddress
        } : null,
        expediente: {
          ownerName: merchantForm.ownerName || '',
          legalType: merchantForm.rifPrefix || 'V',
          rif: merchantForm.rifNumber ? `${merchantForm.rifPrefix}-${merchantForm.rifNumber}` : 'V-00000000-0',
          state: merchantForm.addressState || 'Por definir',
          city: merchantForm.addressCity || 'Por definir',
          address: merchantForm.addressLine || '',
          gps: merchantForm.gpsCoords,
          whatsapp: merchantForm.contactPhone || merchantForm.pagoMovilPhone || '',
          instagram: ''
        },
        contact: {
          phone: merchantForm.contactPhone,
          email: merchantForm.contactEmail
        },
        is_verified: false
      };

      const newWorkspace = {
        id: authData.user.id,
        name: merchantForm.businessName,
        store_slug: generatedSlug,
        status: 'Pendiente',
        latitude: merchantForm.gpsCoords?.lat || null,
        longitude: merchantForm.gpsCoords?.lng || null,
        map_address: resolvedAddress,
        config: initialConfig
      };

      const { error } = await supabase.from('workspaces').insert([newWorkspace]);
      if (error && error.code !== '23505') throw error;

      const { error: contactError } = await supabase.from('merchant_contacts').insert([{
        id: authData.user.id,
        full_name: merchantForm.ownerName,
        phone: merchantForm.contactPhone,
        email: merchantForm.contactEmail
      }]);
      if (contactError && contactError.code !== '23505') console.error("Error guardando contacto:", contactError);

      if (!authData?.session) {
        alert("¡Cuenta creada! Por favor revisa tu correo electrónico (bandeja de entrada o spam) para verificar tu cuenta antes de continuar.");
        setMerchantLoading(false);
        setIsMerchantModalOpen(false);
        setMerchantAuthMode('login');
        return;
      }

      setTempWorkspace({
        id: newWorkspace.id,
        slug: generatedSlug,
        logoUrl: uploadedLogoUrl,
        coverUrl: uploadedCoverUrl
      });
      setMerchantRegStep(6);
      setMerchantLoading(false);
    } catch (err) {
      console.error(err);
      if (err.message && err.message.includes('Error sending confirmation email')) {
        alert('Se creó el usuario pero falló el envío del email de confirmación. Revisa tu dominio verificado en Resend o desactiva "Confirm Email" en Supabase.');
      } else if (err.message && err.message.includes('For security purposes, you can only request this after')) {
        alert('Por seguridad anti-spam, debes esperar 1 minuto antes de volver a intentarlo.');
      } else {
        alert(err.message || 'Error de conexión');
      }
      setMerchantLoading(false);
    }
  };

  const handleDetectGPS = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setMerchantForm(prev => ({
            ...prev,
            gpsCoords: { lat: position.coords.latitude, lng: position.coords.longitude }
          }));
          alert("¡Ubicación detectada exitosamente!");
        },
        (error) => {
          alert("No se pudo detectar la ubicación. Por favor, ingrésala manualmente.");
        }
      );
    } else {
      alert("Tu navegador no soporta geolocalización.");
    }
  };

  const handleMerchantVerify2FA = async (e) => {
    e.preventDefault();
    setMerchantLoading(true);
    try {
      const totp = new OTPAuth.TOTP({
        issuer: 'Axon Market',
        label: merchantForm.businessName,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(merchantMfaSecret)
      });

      const delta = totp.validate({ token: merchantMfaCode, window: 10 });
      if (delta === null) throw new Error('Código 2FA inválido');

      const resolvedAddress = merchantForm.addressLine || [merchantForm.addressCity, merchantForm.addressState].filter(v => v && v !== 'Por definir').join(', ') || 'Venezuela';
      const resolvedDescription = merchantForm.description?.trim() || `Bienvenido a ${merchantForm.businessName}. Especialistas en ${merchantForm.category}. Calidad y atención garantizada.`;

      const configPayload = {
        adminEmail: merchantForm.email,
        description: resolvedDescription,
        generatedPassword: merchantForm.password,
        business_type: merchantForm.category,
        logoUrl: tempWorkspace?.logoUrl || null,
        coverUrl: tempWorkspace?.coverUrl || null,
        heroUrl: tempWorkspace?.coverUrl || null,
        storefront: {
          logoUrl: tempWorkspace?.logoUrl || null,
          coverUrl: tempWorkspace?.coverUrl || null,
          heroUrl: tempWorkspace?.coverUrl || null
        },
        modules: ['orders', 'inventory', 'analytics', 'product_studio'],
        categories: [merchantForm.category],
        paymentProfile: {
          paymentMobile: true,
          pmBank: merchantForm.pagoMovilBank,
          pmPhone: merchantForm.pagoMovilPhone,
          pmId: merchantForm.pagoMovilId || `${merchantForm.rifPrefix}-${merchantForm.rifNumber}`,
          zelleActive: false,
          zelleEmail: '',
          zelleName: '',
          cashActive: false
        },
        shippingProfile: {
          flatRate: 0,
          freeShipping: false
        },
        scheduleProfile: {
          scheduleActive: merchantForm.scheduleActive,
          workDays: merchantForm.workingDays,
          openTime: merchantForm.scheduleOpen,
          closeTime: merchantForm.scheduleClose,
          closeWarningMinutes: merchantForm.closeWarningMinutes
        },
        address: resolvedAddress,
        location: merchantForm.gpsCoords ? {
          lat: merchantForm.gpsCoords.lat,
          lng: merchantForm.gpsCoords.lng,
          address: resolvedAddress
        } : null,
        expediente: {
          ownerName: merchantForm.ownerName || '',
          legalType: merchantForm.rifPrefix || 'V',
          rif: merchantForm.rifNumber ? `${merchantForm.rifPrefix}-${merchantForm.rifNumber}` : 'V-00000000-0',
          state: merchantForm.addressState || 'Por definir',
          city: merchantForm.addressCity || 'Por definir',
          address: merchantForm.addressLine || '',
          gps: merchantForm.gpsCoords,
          whatsapp: merchantForm.pagoMovilPhone || '',
          instagram: ''
        },
        mfaSecret: merchantMfaSecret,
        mfaEnabled: true
      };

      const { error } = await supabase
        .from('workspaces')
        .update({
          config: configPayload,
          latitude: merchantForm.gpsCoords?.lat || null,
          longitude: merchantForm.gpsCoords?.lng || null,
          map_address: resolvedAddress
        })
        .eq('id', tempWorkspace.id);

      if (error) throw new Error('Error al configurar los módulos en Supabase');

      localStorage.setItem('activeWorkspace', tempWorkspace.id);
      localStorage.setItem('storeSlug', tempWorkspace.slug);

      setMerchantRegStep(7);
      setMerchantLoading(false);

      setTimeout(() => {
        navigate('/dashboard');
      }, 3500);
    } catch (err) {
      console.error(err);
      alert(err.message || 'Error de verificación');
      setMerchantLoading(false);
    }
  };

  const handleRecoverPassword = async (e, type) => {
    e.preventDefault();
    const email = type === 'customer' ? authForm.email : merchantForm.email;
    if (!email) return alert('Por favor ingresa tu correo electrónico');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;

      alert('Se ha enviado un código de recuperación a tu correo electrónico para restablecer tu contraseña.');
      if (type === 'customer') setAuthMode('reset');
      else setMerchantAuthMode('reset');
    } catch (err) {
      alert(err.message || 'Error al solicitar recuperación');
    }
  };

  const handleResetPassword = async (e, type) => {
    e.preventDefault();
    const email = type === 'customer' ? authForm.email : merchantForm.email;

    if (!newPassword) {
      return alert('Por favor ingresa la nueva contraseña.');
    }

    const cleanToken = (recoveryCode || '').trim().replace(/\s+/g, '');

    try {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        if (!cleanToken) return alert('Por favor ingresa el código de recuperación que enviamos a tu correo.');

        // Paso 1: Verificar el código OTP (acepta 6 u 8 dígitos según lo enviado por Supabase)
        const { error: verifyError } = await supabase.auth.verifyOtp({
          email,
          token: cleanToken,
          type: 'recovery'
        });
        if (verifyError) throw verifyError;
      }

      // Paso 2: Actualizar la contraseña ahora que estamos autenticados por la recuperación
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      // Paso 3: Sincronizar en ecommerce_customers si es tipo customer
      if (type === 'customer' && email) {
        try {
          await supabase.from('ecommerce_customers').update({ password: newPassword }).ilike('email', email.trim());
        } catch (e) {
          console.error("Error sincronizando contraseña en ecommerce_customers:", e);
        }
      }

      alert('Contraseña actualizada con éxito. Por favor inicia sesión con tu nueva clave.');
      setRecoveryCode('');
      setNewPassword('');
      // Desloguearse para forzar el inicio de sesión limpio con la nueva clave
      await supabase.auth.signOut();

      if (type === 'customer') setAuthMode('login');
      else setMerchantAuthMode('login');
    } catch (err) {
      alert(err.message || 'Error al restablecer la contraseña. Verifica que el código sea correcto y no haya expirado.');
    }
  };

  const isFavorite = (storeSlug) => {
    if (!currentCustomer || !currentCustomer.favorites) return false;
    try {
      const favorites = Array.isArray(currentCustomer.favorites) ? currentCustomer.favorites : (typeof currentCustomer.favorites === 'string' ? JSON.parse(currentCustomer.favorites || '[]') : []);
      return Array.isArray(favorites) && favorites.some(f => f.slug === storeSlug);
    } catch {
      return false;
    }
  };

  const toggleFavorite = async (e, store) => {
    e.stopPropagation();
    if (!currentCustomer) {
      setAuthMode('login');
      setIsAuthModalOpen(true);
      return;
    }

    let favorites = Array.isArray(currentCustomer.favorites) ? currentCustomer.favorites : (typeof currentCustomer.favorites === 'string' ? JSON.parse(currentCustomer.favorites || '[]') : []);

    const targetSlug = store.store_slug || store.slug;

    if (favorites.some(f => f.slug === targetSlug)) {
      favorites = favorites.filter(f => f.slug !== targetSlug);
    } else {
      favorites.push({ slug: targetSlug, name: store.name });
    }

    const updatedUser = { ...currentCustomer, favorites };
    setCurrentCustomer(updatedUser);
    localStorage.setItem('ecommerce_current_customer', JSON.stringify(updatedUser));

    try {
      await supabase.from('ecommerce_customers').update({ favorites }).eq('id', currentCustomer.id);
    } catch (err) {
      console.error(err);
    }
  };

  const categories = [
    { id: 'Todas', name: 'Todas', icon: Store },
    { id: 'Víveres', name: 'Víveres', icon: ShoppingBasket },
    { id: 'Proteínas', name: 'Proteínas', icon: Package },
    { id: 'Charcutería y Lácteos', name: 'Charcutería', icon: ShoppingBag },
    { id: 'Frutas y Verduras', name: 'Frutas', icon: Apple },
    { id: 'Panadería y Dulces', name: 'Panadería', icon: Coffee },
    { id: 'Bebidas y Licores', name: 'Bebidas', icon: Coffee },
    { id: 'Snacks y Golosinas', name: 'Snacks', icon: Package },
    { id: 'Cuidado Personal', name: 'C. Personal', icon: Heart },
    { id: 'Limpieza del Hogar', name: 'Limpieza', icon: Sparkles },
    { id: 'Ropa y Calzado', name: 'Ropa', icon: Shirt },
    { id: 'Repuestos para Carros', name: 'Autos', icon: Car },
    { id: 'Repuestos para Motos', name: 'Motos', icon: Settings },
    { id: 'Herramientas y Ferretería', name: 'Ferretería', icon: Wrench },
    { id: 'Tecnología y Celulares', name: 'Tecnología', icon: Smartphone },
    { id: 'Hogar y Electrodomésticos', name: 'Hogar', icon: Home }
  ];

  const filteredStores = stores.filter(store => {
    let cfg = store.config;
    if (typeof cfg === 'string') {
      try { cfg = JSON.parse(cfg); } catch (_) { cfg = {}; }
    } else if (!cfg) {
      cfg = {};
    }

    const rawMarketCats = Array.isArray(cfg.marketplaceCategories) && cfg.marketplaceCategories.length > 0
      ? cfg.marketplaceCategories
      : (Array.isArray(cfg.categories) ? cfg.categories : (cfg.categories ? [cfg.categories] : []));
    const storeCats = [...rawMarketCats];

    if (cfg.category) storeCats.push(cfg.category);
    if (cfg.rubro) storeCats.push(cfg.rubro);
    if (cfg.business_type) storeCats.push(cfg.business_type);
    if (cfg.businessType) storeCats.push(cfg.businessType);
    if (cfg.storefront?.category) storeCats.push(cfg.storefront.category);
    if (cfg.expediente?.category) storeCats.push(cfg.expediente.category);
    if (store.business_type) storeCats.push(store.business_type);
    if (store.category) storeCats.push(store.category);
    if (store.rubro) storeCats.push(store.rubro);

    let matchesCategory = (activeCategory === 'Todas');
    if (!matchesCategory) {
      const activeCatObj = categories.find(c => c.id === activeCategory);
      const normalize = (str) => String(str || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

      const searchTerms = [
        normalize(activeCategory),
        normalize(activeCatObj?.name),
        normalize(activeCatObj?.id)
      ].filter(Boolean);

      matchesCategory = storeCats.some(cat => {
        const cNorm = normalize(cat);
        return searchTerms.some(term =>
          cNorm === term ||
          cNorm.includes(term) ||
          term.includes(cNorm)
        );
      });
    }

    const storeDesc = (cfg.description || '').toLowerCase();
    const storeName = (store.name || '').toLowerCase();
    const searchLower = searchTerm.toLowerCase().trim();

    const matchesSearch = !searchLower ||
      storeName.includes(searchLower) ||
      storeDesc.includes(searchLower);

    return matchesCategory && matchesSearch;
  });

  const merchantStatuses = useMemo(() => {
    const list = [];
    const newsByWorkspace = {};
    (storeNews || []).forEach(news => {
      if (news?.workspace_id) {
        if (!newsByWorkspace[news.workspace_id]) {
          newsByWorkspace[news.workspace_id] = [];
        }
        newsByWorkspace[news.workspace_id].push(news);
      }
    });

    (stores || []).forEach((store, idx) => {
      const storeNewsList = newsByWorkspace[store.id] || [];
      const primaryNews = storeNewsList[0];
      const fallbackCover = DEFAULT_STORY_COVERS[idx % DEFAULT_STORY_COVERS.length];
      const media = primaryNews?.image_url || store.config?.coverUrl || store.config?.storefront?.heroUrl || store.config?.bannerUrl;
      const logo = store.config?.logoUrl || store.config?.storefront?.logoUrl;

      if (media || logo || store.name) {
        list.push({
          id: store.id || store.store_slug,
          name: store.name || 'Comercio Axon',
          slug: store.store_slug || store.id,
          avatar: logo,
          mediaUrl: media || fallbackCover,
          caption: primaryNews ? `${primaryNews.title ? primaryNews.title + ': ' : ''}${primaryNews.content}` : (store.config?.description || '¡Conoce nuestras promociones y productos disponibles hoy!'),
          time: formatStatusTime(primaryNews?.created_at || store.created_at),
          isVerified: !!store.config?.is_verified,
          hasNews: storeNewsList.length > 0
        });
      }
    });

    if (list.length === 0) {
      return [
        {
          id: 'demo-1',
          name: 'Burger King Express',
          slug: '',
          avatar: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=150&q=80',
          mediaUrl: 'https://images.unsplash.com/photo-1550547660-d9450f859349?w=800&q=80',
          caption: '🔥 ¡2x1 en combos especiales este fin de semana!',
          time: '10:15 AM',
          isVerified: true
        },
        {
          id: 'demo-2',
          name: 'Moda Urbana',
          slug: '',
          avatar: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=150&q=80',
          mediaUrl: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80',
          caption: '✨ Nueva colección de calzado y accesorios ya en vitrina.',
          time: '09:30 AM',
          isVerified: true
        },
        {
          id: 'demo-3',
          name: 'TechStore',
          slug: '',
          avatar: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=150&q=80',
          mediaUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=80',
          caption: '📱 Descuentos del 20% en cargadores rápidos y protectores.',
          time: '08:45 AM',
          isVerified: true
        }
      ];
    }

    return list;
  }, [stores, storeNews]);

  const feedPosts = useMemo(() => {
    // 1. Vitrinas de tiendas
    const storeCards = filteredStores.map(store => {
      let cfg = store.config;
      if (typeof cfg === 'string') {
        try { cfg = JSON.parse(cfg); } catch (_) { cfg = {}; }
      } else if (!cfg) {
        cfg = {};
      }
      const storeCats = Array.isArray(cfg.categories) && cfg.categories.length > 0
        ? cfg.categories
        : (cfg.category ? [cfg.category] : (store.business_type ? [store.business_type] : []));

      return {
        id: `store_${store.id || store.store_slug}`,
        workspace_id: store.id,
        store_slug: store.store_slug,
        store_name: store.name,
        store_logo: cfg.logoUrl || cfg.storefront?.logoUrl,
        image_url: cfg.coverUrl || cfg.storefront?.heroUrl,
        content: cfg.description || '¡Visita nuestra tienda para ver el catálogo completo!',
        map_address: store.map_address || cfg.address || cfg.location?.address || cfg.expediente?.city || 'Venezuela',
        is_verified: cfg.is_verified,
        categories: storeCats,
        created_at: store.created_at || new Date().toISOString(),
        type: 'store'
      };
    });

    const matchingStoreIds = new Set(filteredStores.map(s => String(s.id)));

    // 2. Noticias y publicaciones de los comercios (filtradas por la categoría activa)
    const newsCards = storeNews
      .filter(news => {
        if (activeCategory === 'Todas') return true;
        return matchingStoreIds.has(String(news.workspace_id));
      })
      .map(news => {
        const parentStore = stores.find(s => String(s.id) === String(news.workspace_id)) || {};
        let parentCfg = parentStore.config;
        if (typeof parentCfg === 'string') {
          try { parentCfg = JSON.parse(parentCfg); } catch (_) { parentCfg = {}; }
        } else if (!parentCfg) {
          parentCfg = {};
        }
        const parentCats = Array.isArray(parentCfg.categories) && parentCfg.categories.length > 0
          ? parentCfg.categories
          : (parentCfg.category ? [parentCfg.category] : (parentStore.business_type ? [parentStore.business_type] : []));

        const rawMedia = news.image_url;
        const safeImage = (typeof rawMedia === 'string' && /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(rawMedia))
          ? (parentCfg.coverUrl || parentCfg.storefront?.heroUrl || parentCfg.logoUrl)
          : (rawMedia || parentCfg.coverUrl || parentCfg.storefront?.heroUrl);

        return {
          id: news.id,
          workspace_id: news.workspace_id,
          store_slug: parentStore.store_slug || news.workspace_id,
          store_name: parentStore.name || 'Comercio Axon',
          store_logo: parentCfg.logoUrl || parentCfg.storefront?.logoUrl,
          image_url: safeImage,
          image_urls: news.image_urls || news.images || null,
          media_type: 'image',
          content: `${news.title ? `📢 ${news.title}: ` : ''}${news.content}`,
          map_address: parentStore.map_address || parentCfg.address || 'Venezuela',
          is_verified: parentCfg.is_verified,
          categories: parentCats,
          created_at: news.created_at,
          type: 'news'
        };
      });

    let combined = [...newsCards, ...storeCards];

    // Filtros de descubrimiento dinámicos
    if (discoveryFilter === 'ofertas') {
      combined = combined.filter(p =>
        (p.content && /oferta|descuento|rebaja|remate|%/i.test(p.content)) ||
        p.type === 'news'
      );
    } else if (discoveryFilter === 'promociones') {
      combined = combined.filter(p =>
        (p.content && /promo|promoción|combo|2x1|gratis/i.test(p.content)) ||
        p.type === 'news'
      );
    } else if (discoveryFilter === 'verificadas') {
      combined = combined.filter(p => p.is_verified);
    } else if (discoveryFilter === 'eventos') {
      combined = combined.filter(p => p.type === 'news');
    } else if (discoveryFilter === 'top_likes') {
      // Priorizar posts de tiendas con favoritos y verified
      combined = [...combined].sort((a, b) => (b.is_verified ? 1 : 0) - (a.is_verified ? 1 : 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0));
      return combined;
    } else if (discoveryFilter === 'tendencias') {
      // Tendencias: noticias y publicaciones más recientes
      combined = [...combined].sort((a, b) => (a.type === 'news' ? -1 : 1));
      return combined;
    }

    return combined.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [filteredStores, storeNews, stores, discoveryFilter, activeCategory]);

  // Carga progresiva anticipada (Buffer de 4 a 6 publicaciones para evitar rebote de scroll)
  const [visibleFeedCount, setVisibleFeedCount] = useState(() => {
    const savedCount = sessionStorage.getItem('axon_directory_visible_count');
    const savedIdx = sessionStorage.getItem('axon_feed_target_index');
    const parsedCount = parseInt(savedCount, 10);
    const parsedIdx = parseInt(savedIdx, 10);
    return Math.max(
      5,
      !isNaN(parsedCount) ? parsedCount : 0,
      !isNaN(parsedIdx) ? parsedIdx + 4 : 0
    );
  });
  const feedSentinelRef = useRef(null);

  // Reiniciar visibleFeedCount cuando cambie categoría, filtro o búsqueda
  useEffect(() => {
    const hasPendingReturn = Boolean(
      sessionStorage.getItem('axon_feed_target_post_id') ||
      sessionStorage.getItem('axon_directory_scroll_top')
    );
    if (!hasPendingReturn) {
      setVisibleFeedCount(5);
    }
  }, [activeCategory, discoveryFilter, searchTerm]);

  // Cargar más publicaciones progresivamente con margen amplio (precarga anticipada)
  useEffect(() => {
    const el = feedSentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleFeedCount(prev => (prev < feedPosts.length ? Math.min(feedPosts.length, prev + 3) : prev));
        }
      },
      { root: mainContainerRef.current || null, rootMargin: '600px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [feedPosts.length, visibleFeedCount]);

  const visibleFeedPosts = useMemo(() => {
    return feedPosts.slice(0, visibleFeedCount);
  }, [feedPosts, visibleFeedCount]);

  // Soporte para enlaces compartidos directos (WhatsApp o Copiar Enlace)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const targetPost = params.get('post') || window.location.hash.replace('#post-', '');
    if (targetPost && feedPosts.length > 0) {
      const targetIndex = feedPosts.findIndex(p => String(p.id) === String(targetPost));
      if (targetIndex >= 0 && targetIndex >= visibleFeedCount) {
        setVisibleFeedCount(targetIndex + 2);
      }
      setTimeout(() => {
        const el = document.getElementById(`post-${targetPost}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 350);
    }
  }, [feedPosts.length, visibleFeedCount]);

  // Navegación a tienda reteniendo la posición exacta de scroll y tarjeta en el feed
  const handleNavigateToStore = (targetSlug, targetPostId, targetIndex) => {
    if (!targetSlug) return;
    const c = mainContainerRef.current;
    const currentTop = c ? c.scrollTop : (window.scrollY || 0);
    sessionStorage.setItem('axon_directory_scroll_top', String(currentTop));
    sessionStorage.setItem('axon_directory_visible_count', String(Math.max(visibleFeedCount, (targetIndex || 0) + 3)));
    if (targetPostId) {
      sessionStorage.setItem('axon_feed_target_post_id', String(targetPostId));
    }
    if (typeof targetIndex === 'number') {
      sessionStorage.setItem('axon_feed_target_index', String(targetIndex));
    }
    navigate(`/${targetSlug}`);
  };

  // Cierre de sesión de comerciante limpio y sin complicaciones
  const handleMerchantLogout = () => {
    localStorage.removeItem('activeWorkspace');
    localStorage.removeItem('storeSlug');
    localStorage.removeItem('workspace_id');
    localStorage.removeItem('currentWorkspaceId');
    localStorage.removeItem('merchant_token');
    sessionStorage.removeItem('axon_directory_visible_count');
    sessionStorage.removeItem('axon_feed_target_post_id');
    sessionStorage.removeItem('axon_feed_target_index');
    setCurrentMerchant(null);
    setIsMobileMenuOpen(false);
    toast.success('Sesión de comerciante cerrada');
    setTimeout(() => {
      window.location.reload();
    }, 250);
  };

  // Cierre de sesión de cliente (Limpia sesión y vacía el carrito acumulado)
  const handleCustomerLogout = () => {
    localStorage.removeItem('ecommerce_current_customer');
    localStorage.removeItem('ecommerce_global_cart');
    setGlobalCart({});
    setCurrentCustomer(null);
    setIsMobileMenuOpen(false);
    toast.success('Sesión de cliente cerrada');
    window.dispatchEvent(new CustomEvent('customer_updated', { detail: null }));
    window.dispatchEvent(new Event('cart_updated'));
  };

  // Estado para prevenir el flasheo de la primera publicación al restaurar scroll
  const [isRestoringScroll, setIsRestoringScroll] = useState(() => {
    return Boolean(
      sessionStorage.getItem('axon_feed_target_post_id') ||
      sessionStorage.getItem('axon_directory_scroll_top')
    );
  });

  // Restaurar posición de scroll y tarjeta exacta al volver de una vitrina de comerciante (Cero Flasheo)
  useLayoutEffect(() => {
    const savedTargetPostId = sessionStorage.getItem('axon_feed_target_post_id');
    const savedTargetIndex = sessionStorage.getItem('axon_feed_target_index');
    const savedScroll = sessionStorage.getItem('axon_directory_scroll_top');

    if (!savedTargetPostId && !savedScroll) {
      if (isRestoringScroll) setIsRestoringScroll(false);
      return;
    }
    if (feedPosts.length === 0) return;

    if (savedTargetIndex) {
      const idx = parseInt(savedTargetIndex, 10);
      if (!isNaN(idx) && visibleFeedCount < idx + 3) {
        setVisibleFeedCount(idx + 3);
        return;
      }
    }

    const c = mainContainerRef.current;
    const performScroll = () => {
      const targetCard = savedTargetPostId ? document.getElementById(`post-${savedTargetPostId}`) : null;
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: 'instant', block: 'start' });
        if (savedTargetIndex && parseInt(savedTargetIndex, 10) > 0) {
          isNavOpenRef.current = false;
          setIsBottomNavOpen(false);
        }
        setIsRestoringScroll(false);
        // Limpiar inmediatamente el almacenamiento para NUNCA volver a disparar el scroll hacia arriba
        sessionStorage.removeItem('axon_feed_target_post_id');
        sessionStorage.removeItem('axon_feed_target_index');
        sessionStorage.removeItem('axon_directory_scroll_top');
        return true;
      } else if (c && savedScroll) {
        const top = parseInt(savedScroll, 10);
        if (!isNaN(top) && (c.scrollHeight > top || c.scrollHeight > 400)) {
          c.scrollTop = top;
          if (top > 30) {
            isNavOpenRef.current = false;
            setIsBottomNavOpen(false);
          }
          setIsRestoringScroll(false);
          // Limpiar inmediatamente el almacenamiento
          sessionStorage.removeItem('axon_feed_target_post_id');
          sessionStorage.removeItem('axon_feed_target_index');
          sessionStorage.removeItem('axon_directory_scroll_top');
          return true;
        }
      }
      return false;
    };

    // Intento inmediato antes de renderizar la primera pintura
    if (performScroll()) return;

    // Sincronizar en animation frame
    let rafId;
    let attempts = 0;
    const attemptScroll = () => {
      attempts++;
      if (performScroll() || attempts >= 10) {
        setIsRestoringScroll(false);
        sessionStorage.removeItem('axon_feed_target_post_id');
        sessionStorage.removeItem('axon_feed_target_index');
        sessionStorage.removeItem('axon_directory_scroll_top');
      } else {
        rafId = requestAnimationFrame(attemptScroll);
      }
    };
    rafId = requestAnimationFrame(attemptScroll);

    // Timeout de seguridad máximo para asegurar visibilidad bajo cualquier circunstancia
    const safetyTimer = setTimeout(() => {
      setIsRestoringScroll(false);
      sessionStorage.removeItem('axon_feed_target_post_id');
      sessionStorage.removeItem('axon_feed_target_index');
      sessionStorage.removeItem('axon_directory_scroll_top');
    }, 350);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearTimeout(safetyTimer);
    };
  }, [feedPosts.length, isRestoringScroll]);

  // Manejo de scroll para ocultamiento de barras y carga progresiva
  const handleScroll = () => {
    const c = mainContainerRef.current;
    const scrollPos = c ? c.scrollTop : (window.scrollY || 0);

    // Al deslizar hacia abajo (segundo post en adelante): ocultar barras de inmediato
    if (scrollPos > 40) {
      if (isNavOpenRef.current) {
        isNavOpenRef.current = false;
        setIsBottomNavOpen(false);
      }
    } else if (scrollPos <= 15) {
      // Al volver arriba del todo en el primer post, volver a mostrar las barras
      if (!isNavOpenRef.current) {
        isNavOpenRef.current = true;
        setIsBottomNavOpen(true);
      }
    }
    lastScrollTopRef.current = scrollPos;

    // Carga progresiva anticipada (800px antes de llegar al límite)
    if (c) {
      const pageH = c.clientHeight || window.innerHeight;
      if (c.scrollHeight - (scrollPos + pageH) < 800) {
        setVisibleFeedCount(prev => (prev < feedPosts.length ? Math.min(feedPosts.length, prev + 2) : prev));
      }
    }
  };

  // Detección de publicación visible (IntersectionObserver de cada tarjeta)
  const handleCardVisible = useCallback((cardIndex) => {
    if (cardIndex >= 1) {
      // Viendo la publicación de otro comerciante (2da en adelante) -> ocultar barras inmediatamente
      isNavOpenRef.current = false;
      setIsBottomNavOpen(false);
    }
    // Precarga automática en memoria y CacheStorage estilo TikTok para los siguientes medios
    preloadAdjacentPostsMedia(feedPosts, cardIndex, 3);
  }, [feedPosts]);

  // Escuchador nativo pasivo de scroll para dispositivos móviles (sin interferencia con touchmove)
  useEffect(() => {
    const c = mainContainerRef.current;
    const onScrollEvent = () => handleScroll();

    if (c) {
      c.addEventListener('scroll', onScrollEvent, { passive: true });
    }
    window.addEventListener('scroll', onScrollEvent, { passive: true });

    return () => {
      if (c) {
        c.removeEventListener('scroll', onScrollEvent);
      }
      window.removeEventListener('scroll', onScrollEvent);
    };
  }, []);

  // Desactivar pull-to-refresh nativo del navegador en la vitrina
  useEffect(() => {
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehaviorY;
    const prevBodyOverscroll = document.body.style.overscrollBehaviorY;
    document.documentElement.style.overscrollBehaviorY = 'none';
    document.body.style.overscrollBehaviorY = 'none';
    return () => {
      document.documentElement.style.overscrollBehaviorY = prevHtmlOverscroll;
      document.body.style.overscrollBehaviorY = prevBodyOverscroll;
    };
  }, []);

  // Control Global de Rueda de Ratón y Teclado para cambio de video suave
  useEffect(() => {
    const handleGlobalWheel = (e) => {
      // Si hay algún modal, drawer o menú abierto, permitir scroll libre dentro del modal
      if (
        activeCommentsPost ||
        isAuthModalOpen ||
        isMerchantModalOpen ||
        isStatusViewerOpen ||
        isWizardOpen ||
        isAnalyticsOpen ||
        isVipModalOpen ||
        isMobileMenuOpen ||
        isCartOpen
      ) {
        return;
      }

      const c = mainContainerRef.current;
      if (!c) return;

      const pageH = c.clientHeight || window.innerHeight;
      const currentScroll = c.scrollTop;

      // Desplazamiento hacia abajo con rueda de ratón (hacia el segundo comerciante en adelante)
      if (e.deltaY > 15) {
        if (!isWheelThrottledRef.current) {
          isWheelThrottledRef.current = true;
          const maxScroll = Math.max(0, c.scrollHeight - pageH);
          const nextScroll = Math.min(currentScroll + pageH, maxScroll);
          c.scrollTo({ top: nextScroll, behavior: 'smooth' });
          if (nextScroll > 30) {
            setIsBottomNavOpen(false);
          }
          setTimeout(() => {
            isWheelThrottledRef.current = false;
          }, 300);
        }
      } else if (e.deltaY < -15) {
        // Desplazamiento hacia arriba con rueda de ratón (mantiene el estado actual de las barras)
        if (!isWheelThrottledRef.current) {
          isWheelThrottledRef.current = true;
          const prevScroll = Math.max(0, currentScroll - pageH);
          c.scrollTo({ top: prevScroll, behavior: 'smooth' });
          setTimeout(() => {
            isWheelThrottledRef.current = false;
          }, 300);
        }
      }
    };

    const handleKeyDown = (e) => {
      if (
        activeCommentsPost ||
        isAuthModalOpen ||
        isMerchantModalOpen ||
        isStatusViewerOpen ||
        isWizardOpen ||
        isAnalyticsOpen ||
        isVipModalOpen ||
        isMobileMenuOpen ||
        isCartOpen
      ) {
        return;
      }

      const c = mainContainerRef.current;
      if (!c) return;
      const pageH = c.clientHeight || window.innerHeight;
      const currentScroll = c.scrollTop;

      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        const maxScroll = Math.max(0, c.scrollHeight - pageH);
        const nextScroll = Math.min(currentScroll + pageH, maxScroll);
        c.scrollTo({ top: nextScroll, behavior: 'smooth' });
        if (nextScroll > 30) {
          setIsBottomNavOpen(false);
          isNavOpenRef.current = false;
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        const prevScroll = Math.max(0, currentScroll - pageH);
        c.scrollTo({ top: prevScroll, behavior: 'smooth' });
      }
    };

    window.addEventListener('wheel', handleGlobalWheel, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    activeCommentsPost,
    isAuthModalOpen,
    isMerchantModalOpen,
    isStatusViewerOpen,
    isWizardOpen,
    isAnalyticsOpen,
    isVipModalOpen,
    isMobileMenuOpen,
    isCartOpen,
    feedPosts.length
  ]);

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <div
        className="marketplace-screen-container min-h-screen bg-black text-white font-sans selection:bg-amber-500/30 relative overflow-hidden flex flex-col items-center w-full"
        style={{ border: 'none', outline: 'none', boxShadow: 'none' }}
      >
        {/* PWA Install Banner */}
        <PwaInstallBanner />

        {/* Background ambient light for Desktop view */}
        <div className="hidden md:block fixed inset-0 pointer-events-none z-0">
          <div className="absolute top-0 right-1/4 w-[600px] h-[600px] bg-amber-500/10 blur-[140px] rounded-full"></div>
          <div className="absolute bottom-0 left-1/4 w-[600px] h-[600px] bg-indigo-500/10 blur-[140px] rounded-full"></div>
        </div>

        {/* Lateral Izquierdo: Branding Decorativo Profesional AxonMarket */}
        <div className="hidden lg:flex fixed left-6 xl:left-14 top-1/2 -translate-y-1/2 flex-col items-center gap-6 pointer-events-none select-none z-0">
          <div className="w-[1.5px] h-28 bg-gradient-to-b from-transparent via-amber-500/50 to-amber-500"></div>
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600 shadow-sm backdrop-blur-md">
              <ShoppingBag size={18} className="stroke-[2.5]" />
            </div>
            <span className="[writing-mode:vertical-rl] rotate-180 text-xs font-black tracking-[0.4em] text-zinc-600 uppercase">
              AXON<span className="text-amber-600">MARKET</span>
            </span>
            <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div>
            <span className="[writing-mode:vertical-rl] rotate-180 text-[10px] font-bold tracking-[0.3em] text-zinc-400 uppercase">
              MARKETPLACE LOCAL
            </span>
          </div>
          <div className="w-[1.5px] h-28 bg-gradient-to-t from-transparent via-amber-500/50 to-amber-500"></div>
        </div>

        {/* Lateral Derecho: Branding Decorativo Profesional AxonMarket */}
        <div className="hidden lg:flex fixed right-6 xl:right-14 top-1/2 -translate-y-1/2 flex-col items-center gap-6 pointer-events-none select-none z-0">
          <div className="w-[1.5px] h-28 bg-gradient-to-b from-transparent via-amber-500/50 to-amber-500"></div>
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600 shadow-sm backdrop-blur-md">
              <ShoppingBag size={18} className="stroke-[2.5]" />
            </div>
            <span className="[writing-mode:vertical-rl] rotate-180 text-xs font-black tracking-[0.4em] text-zinc-600 uppercase">
              AXON<span className="text-amber-600">MARKET</span>
            </span>
            <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div>
            <span className="[writing-mode:vertical-rl] rotate-180 text-[10px] font-bold tracking-[0.3em] text-zinc-400 uppercase">
              VENEZUELA
            </span>
          </div>
          <div className="w-[1.5px] h-28 bg-gradient-to-t from-transparent via-amber-500/50 to-amber-500"></div>
        </div>

        {/* Cabecera Superior Original AxonMarket Flotante Auto-Ocultable (Estilo TikTok Transparente de Borde a Borde) */}
        <div
          className={`fixed top-0 left-0 right-0 max-w-md md:max-w-2xl lg:max-w-[720px] mx-auto z-40 transition-all duration-300 ease-out ${
            !isBottomNavOpen || isFeedCleanMode ? '-translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100 pointer-events-auto'
          }`}
        >
          <header className="bg-gradient-to-b from-black/85 via-black/45 to-transparent pt-3 pb-6 px-4 md:px-6">
            <div className="w-full flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem('axon_directory_scroll_top');
                  sessionStorage.removeItem('axon_directory_visible_count');
                  sessionStorage.removeItem('axon_feed_target_post_id');
                  sessionStorage.removeItem('axon_feed_target_index');
                  setActiveCategory('Todas');
                  setSearchTerm('');
                  setDiscoveryFilter('all');
                  navigate('/explorar');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 text-white text-xs font-extrabold backdrop-blur-md transition-all cursor-pointer active:scale-95"
                title="Volver a Inicio"
              >
                <ArrowLeft size={15} />
                <span>Inicio</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCategoriesOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 text-white text-xs font-extrabold backdrop-blur-md transition-all cursor-pointer active:scale-95"
                  title="Categorías"
                >
                  <Menu size={14} />
                  <span>Categorías</span>
                </button>

                {hasMerchantAccess ? (
                  <button
                    type="button"
                    onClick={() => navigate('/dashboard')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 hover:bg-black/75 border border-orange-400/50 text-orange-400 text-xs font-extrabold backdrop-blur-md transition-all cursor-pointer active:scale-95"
                    title="Panel Administrador"
                  >
                    <LayoutDashboard size={14} />
                    <span>Panel</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentCustomer) {
                        setAuthMode('login');
                        setIsAuthModalOpen(true);
                      } else {
                        setIsFavoritesOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 text-white text-xs font-extrabold backdrop-blur-md transition-all cursor-pointer active:scale-95"
                    title="Comercios seguidos"
                  >
                    <Heart size={14} />
                    <span>Favoritos</span>
                  </button>
                )}

                {(!hasMerchantAccess || Boolean(currentCustomer)) && Object.keys(globalCart).length > 0 && (
                  <button
                    onClick={() => setIsCartOpen(true)}
                    className="relative p-1.5 text-white/85 hover:text-white transition-colors rounded-lg hover:bg-white/10"
                    title="Ver mis carritos de compra"
                  >
                    <ShoppingCart size={20} />
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center border border-black shadow">
                      {Object.values(globalCart).reduce((sum, s) => sum + Object.values(s.items || {}).reduce((iSum, it) => iSum + (it.quantity || 1), 0), 0)}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Indicador de Categoría Activa */}
          {activeCategory !== 'Todas' && (
            <div className="mx-4 mt-1 px-4 py-2 bg-zinc-950/95 border border-amber-500/30 rounded-xl flex items-center justify-between shadow-md">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                <span className="text-xs font-bold text-white">
                  Categoría: <span className="text-amber-400 font-black">{activeCategory}</span>
                </span>
              </div>
              <button
                onClick={() => setActiveCategory('Todas')}
                className="text-xs font-bold text-amber-400 hover:text-amber-300 underline"
              >
                Mostrar todas
              </button>
            </div>
          )}
        </div>

        {/* Centered Mobile-First App Shell (Wider for Desktop - Snap Nativo Ultra Fluido) */}
        <div
          ref={mainContainerRef}
          onScroll={handleScroll}
          className={`marketplace-app-shell w-full max-w-md md:max-w-2xl lg:max-w-[720px] h-[100dvh] bg-black flex flex-col relative z-10 overflow-y-scroll overflow-x-hidden snap-y snap-mandatory touch-pan-y overscroll-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden border-none shadow-none transition-opacity duration-150 ${isRestoringScroll ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
          style={{ border: 'none', borderColor: '#000000', outline: 'none', boxShadow: 'none', overscrollBehaviorY: 'none' }}
        >
          {/* Feed Principal de Publicaciones (Carga Progresiva Uno a Uno sin Saturación) */}
          <ActiveFeedMediaProvider>
            <div className="flex flex-col space-y-0 px-0 py-0 m-0 w-full bg-black overflow-x-hidden">
              {visibleFeedPosts.length === 0 ? (
                <div className="w-full min-h-[calc(100dvh-140px)] flex flex-col items-center justify-center px-6 py-12 text-center select-none animate-fadeIn">
                  {/* Glow & Circular Badge */}
                  <div className="relative mb-5">
                    <div className="absolute inset-0 bg-amber-500/20 blur-2xl rounded-full" />
                    <div className="relative w-20 h-20 rounded-3xl bg-gradient-to-b from-zinc-800 to-zinc-900 border border-white/10 shadow-2xl flex items-center justify-center text-amber-400">
                      <ShoppingBag size={36} className="stroke-[1.8] text-amber-400" />
                    </div>
                  </div>

                  {/* Titular */}
                  <h3 className="text-lg sm:text-xl font-black text-white tracking-tight mb-2">
                    {activeCategory !== 'Todas'
                      ? `Sin publicaciones en "${activeCategory}"`
                      : 'No hay publicaciones disponibles'}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 max-w-xs leading-relaxed mb-6">
                    {activeCategory !== 'Todas'
                      ? 'Los comercios de esta categoría aún no han publicado en el feed. Puedes ver todos los comercios o cambiar de categoría.'
                      : 'Pronto verás novedades, estados y promociones de tus tiendas favoritas aquí.'}
                  </p>

                  {/* Botones de Acción */}
                  <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-xs">
                    {activeCategory !== 'Todas' && (
                      <button
                        type="button"
                        onClick={() => setActiveCategory('Todas')}
                        className="w-full py-3 px-5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-slate-950 font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-orange-500/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Store size={16} />
                        <span>Ver todas las publicaciones</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsCategoriesOpen(true)}
                      className="w-full py-2.5 px-4 bg-zinc-900/90 hover:bg-zinc-800 border border-white/15 text-white font-bold text-xs rounded-2xl active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Menu size={15} />
                      <span>Explorar otras categorías</span>
                    </button>
                  </div>
                </div>
              ) : (
                visibleFeedPosts.map((post, postIndex) => (
                  <SocialFeedCard
                    key={post.id}
                    feedIndex={postIndex}
                    post={post}
                    currentCustomer={currentCustomer}
                    currentMerchant={currentMerchant}
                    onOpenComments={(target) => setActiveCommentsPost(target)}
                    onRequireAuth={() => setIsAuthModalOpen(true)}
                    onNavigateStore={(slug, pId, fIdx) => handleNavigateToStore(slug, pId || post.id, fIdx ?? postIndex)}
                    onCardVisible={handleCardVisible}
                    onToggleCleanMode={setIsFeedCleanMode}
                  />
                ))
              )}

              {/* Indicador de carga hacia abajo sin saltar para arriba */}
              {visibleFeedCount < feedPosts.length && (
                <div
                  ref={feedSentinelRef}
                  className="w-full py-10 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs select-none"
                >
                  <div className="w-6 h-6 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
                  <span className="font-semibold text-[11px] tracking-wide text-zinc-400">Cargando más publicaciones...</span>
                </div>
              )}

              {/* Tarjeta de Fin de Feed: '¡Estás al día!' (Evita rebotes y da cierre profesional al feed) */}
              {visibleFeedPosts.length > 0 && visibleFeedCount >= feedPosts.length && (
                <div
                  className="tiktok-feed-item relative w-full h-[100dvh] snap-start shrink-0 bg-gradient-to-b from-black via-zinc-950 to-black flex flex-col items-center justify-center p-6 text-center select-none"
                  style={{ contain: 'content' }}
                >
                  <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 mb-5 shadow-lg shadow-amber-500/10">
                    <CheckCircle2 size={40} className="stroke-[2]" />
                  </div>

                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight mb-2">
                    ¡Estás al día!
                  </h3>

                  <p className="text-xs sm:text-sm text-zinc-400 max-w-xs leading-relaxed mb-8">
                    Has visto todas las novedades y vitrinas disponibles en este momento. Vuelve pronto para descubrir nuevos estados y promociones.
                  </p>

                  <div className="flex flex-col gap-3 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => {
                        const c = mainContainerRef.current;
                        if (c) {
                          c.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                      className="w-full py-3.5 px-5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-slate-950 font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-orange-500/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span>Volver al inicio</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsCategoriesOpen(true)}
                      className="w-full py-3 px-4 bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-white font-bold text-xs rounded-2xl active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Menu size={15} />
                      <span>Explorar otras categorías</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </ActiveFeedMediaProvider>
        </div>

        {/* Modal Visor de Estados / Historias de Comerciantes estilo WhatsApp */}
        <MerchantStatusViewerModal
          isOpen={isStatusViewerOpen}
          onClose={() => setIsStatusViewerOpen(false)}
          statuses={merchantStatuses}
          initialIndex={activeStatusIndex}
          onNavigateStore={(slug) => handleNavigateToStore(slug)}
        />

        {/* Cart Slide-over */}
        <AnimatePresence>
          {isCartOpen && (
            <div className="fixed inset-0 z-[100] flex justify-end">
              <motion.div
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }} 
                exit={{ opacity: 0 }} 
                transition={{ duration: 0.18 }}
                className="absolute inset-0 bg-black/80" 
                onClick={() => setIsCartOpen(false)}
              />
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="bg-zinc-50 border-l border-zinc-200 w-full max-w-md h-full relative z-10 shadow-2xl flex flex-col will-change-transform"
              >
                <div className="p-5 border-b border-black/5 flex items-center justify-between bg-white">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center border border-amber-100 shadow-2xs">
                      <ShoppingCart className="text-amber-500" size={20} />
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-slate-900 tracking-tight">Mis Carritos</h2>
                      <p className="text-[11px] text-slate-500">Pedidos guardados por comercio</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setIsCartOpen(false)} 
                    className="text-zinc-500 hover:text-black hover:bg-zinc-100 rounded-full p-2 transition-all cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 scrollbar-hide bg-zinc-50">
                  {Object.keys(globalCart).length === 0 ? (
                    <div className="text-center py-20 flex flex-col items-center animate-in fade-in duration-200">
                      <div className="w-24 h-24 bg-white rounded-3xl flex items-center justify-center mb-6 shadow-sm border border-black/5">
                        <ShoppingBag size={40} className="text-zinc-400 stroke-[1.5]" />
                      </div>
                      <h3 className="text-xl font-black text-slate-800 mb-2 tracking-tight">Carrito Vacío</h3>
                      <p className="text-zinc-500 text-xs mb-8 max-w-[240px] leading-relaxed">Aún no tienes productos agregados. Explora las tiendas del directorio.</p>
                      <button 
                        onClick={() => setIsCartOpen(false)} 
                        className="px-8 py-3 text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-2xl text-xs font-black tracking-wider uppercase transition-all shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer"
                      >
                        Explorar Comercios
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {Object.entries(globalCart).map(([storeSlug, storeData]) => {
                        const foundStore = stores.find(s => s.store_slug === storeSlug || s.slug === storeSlug);
                        const resolvedLogo = storeData.storeLogo || foundStore?.config?.logoUrl || foundStore?.config?.storefront?.logoUrl;
                        const resolvedName = storeData.storeName && storeData.storeName !== storeSlug 
                          ? storeData.storeName 
                          : (foundStore?.name || foundStore?.config?.business_name || storeSlug);

                        return (
                          <div key={storeSlug} className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-xs hover:shadow-md transition-all">
                            <div className="flex items-center justify-between mb-4 border-b border-zinc-100 pb-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/80 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
                                  {resolvedLogo ? (
                                    <img src={resolveImageUrl(resolvedLogo)} alt={resolvedName} className="w-full h-full object-cover" />
                                  ) : (
                                    <Store size={18} className="text-amber-600" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <h4 className="font-black text-slate-900 text-sm truncate leading-tight">
                                    {resolvedName}
                                  </h4>
                                  <span className="text-[11px] text-zinc-400 font-mono">@{storeSlug}</span>
                                </div>
                              </div>
                              <button 
                                onClick={() => {
                                  const gc = { ...globalCart };
                                  delete gc[storeSlug];
                                  setGlobalCart(gc);
                                  localStorage.setItem('ecommerce_global_cart', JSON.stringify(gc));
                                  window.dispatchEvent(new Event('cart_updated'));
                                }} 
                                className="text-[10px] text-red-600 hover:text-red-700 font-bold uppercase transition-colors bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-lg cursor-pointer"
                              >
                                Vaciar
                              </button>
                            </div>

                            <div className="space-y-3">
                              {Object.values(storeData.items || {}).map(item => (
                                <div key={item.id} className="flex items-center gap-3 bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                                  <div className="w-14 h-14 bg-white rounded-xl border border-zinc-200/80 overflow-hidden shrink-0 flex items-center justify-center shadow-2xs">
                                    {item.imageUrl ? (
                                      <img src={resolveImageUrl(item.imageUrl)} alt={item.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <Package size={22} className="text-zinc-400 stroke-[1.5]" />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <h5 className="text-xs font-bold text-slate-800 line-clamp-1 mb-0.5">{item.name}</h5>
                                    <div className="text-slate-900 font-black text-sm flex items-center gap-1.5">
                                      <span>${Number(item.price || 0).toFixed(2)}</span>
                                      <span className="text-slate-500 font-semibold text-xs">× {item.quantity}</span>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-xs font-black text-amber-600 font-mono">
                                      ${((Number(item.price) || 0) * (Number(item.quantity) || 1)).toFixed(2)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <button 
                              onClick={() => handleNavigateToStore(storeSlug)} 
                              className="w-full mt-4 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs uppercase tracking-wider shadow-md shadow-amber-500/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <span>Completar Pedido</span>
                              <ArrowRight size={14} className="stroke-[2.5]" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Modal de Categorías (Apertura instantánea sin animaciones lentas ni lag) */}
        {isCategoriesOpen && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <div
              className="absolute inset-0 bg-black/65"
              onClick={() => setIsCategoriesOpen(false)}
            />
            <div className="bg-white border border-zinc-200 w-full sm:max-w-2xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl relative z-10 shadow-2xl flex flex-col overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/70">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 bg-orange-500/10 rounded-xl flex items-center justify-center border border-orange-500/20 text-orange-600">
                    <Menu size={18} />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-zinc-900 tracking-tight">Departamentos y Categorías</h2>
                    <p className="text-[11px] text-zinc-500 hidden sm:block">Selecciona un departamento para filtrar</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeCategory !== 'Todas' && (
                    <button
                      type="button"
                      onClick={() => { setActiveCategory('Todas'); setIsCategoriesOpen(false); }}
                      className="text-xs font-bold text-orange-600 hover:text-orange-700 bg-orange-50 px-3 py-1.5 rounded-xl cursor-pointer"
                    >
                      Limpiar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsCategoriesOpen(false)}
                    className="text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-full p-2 cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 scrollbar-hide">
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  {categories.map((cat) => {
                    const isActive = activeCategory === cat.id;
                    const IconComponent = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setActiveCategory(cat.id);
                          setIsCategoriesOpen(false);
                          window.scrollTo({ top: 0, behavior: 'auto' });
                        }}
                        className={`flex flex-col items-center gap-2 p-3 rounded-2xl border cursor-pointer text-center ${
                          isActive
                            ? 'bg-orange-50 border-orange-500 text-orange-600 shadow-2xs'
                            : 'bg-zinc-50 border-zinc-200/80 hover:bg-orange-50/40 text-zinc-700'
                        }`}
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          isActive ? 'bg-orange-500 text-white' : 'bg-white border border-zinc-200 text-zinc-600'
                        }`}>
                          <IconComponent size={20} strokeWidth={isActive ? 2.5 : 1.8} />
                        </div>
                        <span className="text-[11px] font-bold leading-tight line-clamp-1">{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Comercios Seguidos / Favoritos dentro de Redes Sociales */}
        {isFavoritesOpen && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <div
              className="absolute inset-0 bg-black/65"
              onClick={() => setIsFavoritesOpen(false)}
            />
            <div className="bg-white border border-zinc-200 w-full sm:max-w-xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl relative z-10 shadow-2xl flex flex-col overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/70">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 bg-orange-500/10 rounded-xl flex items-center justify-center border border-orange-500/20 text-orange-600">
                    <Heart size={18} />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-zinc-900 tracking-tight">Comercios Seguidos</h2>
                    <p className="text-[11px] text-zinc-500">Tiendas a las que sigues desde redes sociales</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFavoritesOpen(false)}
                  className="text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 rounded-full p-2 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 scrollbar-hide">
                {uniqueFollowedStores.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto border border-orange-100">
                      <Store size={26} />
                    </div>
                    <h3 className="text-base font-bold text-zinc-900">Aún no sigues comercios</h3>
                    <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                      Pulsa el botón (+ Seguir) en las publicaciones para guardar tus tiendas favoritas aquí.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {uniqueFollowedStores.map((st, idx) => (
                      <div
                        key={st.slug || st.id || idx}
                        className="bg-zinc-50/70 rounded-2xl p-3.5 border border-zinc-200/80 flex items-center justify-between gap-3 hover:border-orange-300 transition-colors"
                      >
                        <div
                          onClick={() => {
                            setIsFavoritesOpen(false);
                            navigate(`/${st.slug || st.id}`);
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                        >
                          {st.logo ? (
                            <img src={resolveImageUrl(st.logo)} alt={st.name} className="w-12 h-12 rounded-xl object-cover border border-zinc-200 shrink-0 bg-white" />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 border border-orange-200/80 flex items-center justify-center shrink-0">
                              <Store size={22} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <h4 className="font-black text-sm text-zinc-900 truncate">{st.name}</h4>
                            <span className="text-[11px] font-bold text-orange-600 flex items-center gap-0.5 mt-0.5">
                              <span>Vitrina oficial</span>
                              <ChevronRight size={12} />
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIsFavoritesOpen(false);
                              navigate(`/${st.slug || st.id}`);
                            }}
                            className="px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl cursor-pointer active:scale-95 transition-all"
                          >
                            Visitar
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUnfollowStore(st.slug || st.id);
                            }}
                            className="p-2 rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-50 cursor-pointer transition-colors"
                            title="Dejar de seguir"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <CustomerAuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          initialMode={authMode || 'login'}
          onSuccess={(user) => {
            setCurrentCustomer(user);
            setIsAuthModalOpen(false);
            const cleanPhone = (user.phone || '').replace(/\D/g, '');
            const cleanDoc = (user.docId || user.doc_id || '').replace(/\D/g, '');
            if (!user.name || user.name === user.email?.split('@')[0] || cleanPhone.length < 11 || cleanDoc.length < 6 || !user.address) {
              setIsWizardOpen(true);
            } else if (pendingStoreSlug) {
              navigate(`/${pendingStoreSlug}`);
              setPendingStoreSlug(null);
            }
          }}
        />

        <VipZoneModal
          isOpen={isVipModalOpen}
          onClose={() => setIsVipModalOpen(false)}
          currentCustomer={currentCustomer}
        />

        {isMerchantModalOpen && (merchantAuthMode === 'register' || merchantAuthMode === 'login') && merchantRegStep === 1 ? (
          <MerchantTrialAuthModal
            isOpen={true}
            onClose={() => setIsMerchantModalOpen(false)}
            initialMode={merchantAuthMode}
          />
        ) : isMerchantModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-150">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !merchantLoading && setIsMerchantModalOpen(false)} />
            <div className="bg-white rounded-[3rem] shadow-2xl w-full max-w-lg relative z-10 overflow-y-auto max-h-[95vh] scrollbar-hide border border-slate-200 animate-in zoom-in-95 duration-150">
              <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-amber-400 to-amber-600"></div>

              <div className="p-8 pb-6 flex items-center justify-between border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-4 mb-2">
                    <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center border border-amber-200/60 shadow-sm text-amber-500">
                      <Store size={24} />
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                      {merchantAuthMode === 'register' ? 'Inicia tu Tienda' : merchantAuthMode === 'login' ? 'Panel Central' : 'Recuperar Acceso'}
                    </h2>
                  </div>
                  <p className="text-slate-500 font-normal text-sm mt-1">
                    {merchantAuthMode === 'register' ? 'Crea tu tienda y únete a la red comercial de AxonMarket.' : 'Accede a tu infraestructura de ventas.'}
                  </p>
                </div>
                <button onClick={() => !merchantLoading && setIsMerchantModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full p-2 transition-colors self-start">
                  <X size={20} />
                </button>
              </div>

              {(merchantAuthMode !== 'register' || merchantRegStep === 1) && (
                <div className="px-8 pt-4 pb-2">
                  <div className="flex bg-slate-100 rounded-full p-1 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setMerchantAuthMode('register')}
                      className={`flex-1 py-3 rounded-full text-xs font-bold tracking-widest uppercase transition-all ${merchantAuthMode === 'register'
                          ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      Crear Tienda
                    </button>
                    <button
                      type="button"
                      onClick={() => setMerchantAuthMode('login')}
                      className={`flex-1 py-3 rounded-full text-xs font-bold tracking-widest uppercase transition-all ${(merchantAuthMode === 'login' || merchantAuthMode === 'recover' || merchantAuthMode === 'reset')
                          ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      Iniciar Sesión
                    </button>
                  </div>
                </div>
              )}

              {merchantAuthMode === 'recover' || merchantAuthMode === 'reset' ? (
                <form onSubmit={(e) => merchantAuthMode === 'recover' ? handleRecoverPassword(e, 'merchant') : handleResetPassword(e, 'merchant')} className="p-8 pt-4 space-y-5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Correo Electrónico Administrador</label>
                    <input type="email" required value={merchantForm.email} onChange={e => setMerchantForm({ ...merchantForm, email: e.target.value })} disabled={merchantAuthMode === 'reset'} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="admin@empresa.com" />
                  </div>
                  {merchantAuthMode === 'reset' && (
                    <>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Código de Recuperación <span className="lowercase text-slate-400 font-normal">(Opcional si usaste un enlace mágico)</span></label>
                        <input type="text" value={recoveryCode} onChange={e => setRecoveryCode(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm font-mono tracking-wider" placeholder="Ej. 10669615" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Nueva Contraseña</label>
                        <div className="relative">
                          <input
                            type={showNewPassword ? "text" : "password"}
                            required
                            value={newPassword}
                            onChange={e => setNewPassword(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 pr-12 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm"
                            placeholder="••••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500 transition-colors p-1"
                            title={showNewPassword ? "Ocultar contraseña" : "Ver contraseña"}
                          >
                            {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                  <button type="submit" disabled={merchantLoading || !merchantForm.email} className="w-full bg-amber-500 text-slate-950 rounded-full py-4 mt-4 font-bold text-xs tracking-[0.2em] uppercase transition-all shadow-lg shadow-amber-500/20 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3">
                    {merchantAuthMode === 'recover' ? 'Enviar Código' : 'Restablecer Contraseña'}
                  </button>
                  <div className="flex justify-center mt-4">
                    <button type="button" onClick={() => setMerchantAuthMode('login')} className="text-xs text-slate-500 hover:text-amber-600 transition-colors font-medium">
                      Volver al inicio de sesión
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={merchantAuthMode === 'register' ? (
                  merchantRegStep === 1 ? handleMerchantRegisterStep1 :
                    merchantRegStep === 2 ? handleMerchantRegisterStep2 :
                      merchantRegStep === 3 ? handleMerchantRegisterStep3 :
                        merchantRegStep === 4 ? handleMerchantRegisterStep4 :
                          merchantRegStep === 5 ? handleMerchantRegisterStep5 :
                            handleMerchantVerify2FA
                ) : handleMerchantLogin} className="p-8 pt-4 space-y-5">
                  {merchantAuthMode === 'register' ? (
                    merchantRegStep === 7 ? (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center space-y-6 py-12">
                        <Loader2 className="animate-spin text-amber-500" size={64} />
                        <motion.h3
                          key={loadingTextIndex}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="text-lg font-bold text-slate-900 text-center"
                        >
                          {loadingTexts[loadingTextIndex]}
                        </motion.h3>
                      </motion.div>
                    ) : (
                      <>
                        {merchantRegStep === 1 && (
                          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Correo Electrónico</label>
                              <input type="email" required value={merchantForm.email} onChange={e => setMerchantForm({ ...merchantForm, email: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="admin@empresa.com" autoFocus />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Contraseña Administrativa</label>
                              <div className="relative">
                                <input type={showMerchantPassword ? "text" : "password"} required value={merchantForm.password} onChange={e => setMerchantForm({ ...merchantForm, password: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 pr-12 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="••••••••" />
                                <button type="button" onClick={() => setShowMerchantPassword(!showMerchantPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500 transition-colors">
                                  {showMerchantPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                              </div>
                            </div>

                            <PasswordStrengthBar password={merchantForm.password} />

                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Confirmar Contraseña</label>
                              <div className="relative">
                                <input type={showMerchantConfirmPassword ? "text" : "password"} required value={merchantConfirmPassword} onChange={e => setMerchantConfirmPassword(e.target.value)} className={`w-full bg-slate-50 border ${merchantConfirmPassword && merchantConfirmPassword !== merchantForm.password ? 'border-red-500' : 'border-slate-200'} rounded-2xl px-5 py-4 pr-12 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm`} placeholder="••••••••" />
                                <button type="button" onClick={() => setShowMerchantConfirmPassword(!showMerchantConfirmPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500 transition-colors">
                                  {showMerchantConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                              </div>
                              {merchantConfirmPassword && merchantConfirmPassword !== merchantForm.password && (
                                <p className="text-red-500 text-xs mt-2">Las contraseñas no coinciden.</p>
                              )}
                            </div>

                            <div className="relative py-2">
                              <div className="absolute inset-0 flex items-center">
                                <div className="w-full border-t border-slate-200"></div>
                              </div>
                              <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
                                <span className="bg-white px-2 text-slate-400">o continúa con</span>
                              </div>
                            </div>

                            <div className="flex items-start gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                              <input
                                type="checkbox"
                                id="merchant-terms-checkbox"
                                checked={merchantTermsAccepted}
                                onChange={e => setMerchantTermsAccepted(e.target.checked)}
                                className="mt-0.5 w-4 h-4 accent-amber-500 shrink-0 cursor-pointer"
                              />
                              <label htmlFor="merchant-terms-checkbox" className="text-xs text-slate-600 leading-relaxed cursor-pointer">
                                He leído y acepto los{' '}
                                <button type="button" onClick={() => { setIsMerchantModalOpen(false); navigate('/legal/terminos'); }} className="text-amber-600 hover:underline font-bold">Términos de Uso</button>
                                {' '}y los{' '}
                                <button type="button" onClick={() => { setIsMerchantModalOpen(false); navigate('/legal/comerciantes'); }} className="text-amber-600 hover:underline font-bold">Términos para Comerciantes</button>.
                              </label>
                            </div>
                            <GoogleLogin
                              onSuccess={handleGoogleMerchantSuccess}
                              onError={() => { console.log('Login Failed'); }}
                              theme="outline"
                              shape="pill"
                              size="large"
                              width="100%"
                            />
                          </motion.div>
                        )}

                        {merchantRegStep === 2 && (
                          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Nombre Completo del Contacto</label>
                              <input type="text" required value={merchantForm.ownerName} onChange={e => setMerchantForm({ ...merchantForm, ownerName: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="Ej. Juan Pérez" autoFocus />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Teléfono de Contacto (11 dígitos)</label>
                              <input
                                type="tel"
                                required
                                value={merchantForm.contactPhone}
                                onChange={e => {
                                  const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                                  let formatted = digits;
                                  if (digits.length > 4) {
                                    formatted = `${digits.slice(0, 4)}-${digits.slice(4)}`;
                                  }
                                  setMerchantForm({ ...merchantForm, contactPhone: formatted });
                                }}
                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-mono placeholder-slate-400 shadow-sm"
                                placeholder="Ej. 0414-1234567"
                              />
                              <div className="flex justify-between items-center text-[11px] px-1 mt-1">
                                <span className="text-slate-400">11 dígitos requeridos</span>
                                <span className={(merchantForm.contactPhone || '').replace(/\D/g, '').length >= 11 ? "text-emerald-600 font-bold" : "text-amber-600 font-medium"}>
                                  {(merchantForm.contactPhone || '').replace(/\D/g, '').length}/11 {(merchantForm.contactPhone || '').replace(/\D/g, '').length >= 11 ? "✓ Completo" : ""}
                                </span>
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Correo de Contacto</label>
                              <input type="email" required value={merchantForm.contactEmail} onChange={e => setMerchantForm({ ...merchantForm, contactEmail: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="contacto@empresa.com" />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Nombre del Negocio</label>
                              <input type="text" required value={merchantForm.businessName} onChange={e => setMerchantForm({ ...merchantForm, businessName: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="Ej. Inversiones San José" />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Categoría Principal</label>
                              <select required value={merchantForm.category} onChange={e => setMerchantForm({ ...merchantForm, category: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium appearance-none shadow-sm">
                                {categories.slice(1).map(cat => (
                                  <option key={cat.id} value={cat.id} className="bg-white text-slate-900">{cat.name}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Descripción / Acerca de tu Negocio (Opcional)</label>
                              <textarea
                                rows="3"
                                value={merchantForm.description}
                                onChange={e => setMerchantForm({ ...merchantForm, description: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-3.5 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm text-sm resize-none leading-relaxed min-h-[80px]"
                                placeholder={`Ej. Especialistas en ${merchantForm.category || 'productos'}, ofrecemos la mejor calidad y atención directa a nuestros clientes.`}
                              />
                            </div>

                            {/* IDENTIDAD VISUAL: LOGOTIPO Y PORTADA */}
                            <div className="bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
                              <div className="border-b border-slate-200/70 pb-3">
                                <h4 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider">Identidad Visual de tu Vitrina</h4>
                                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Sube el logotipo y la foto de portada para personalizar tu tienda pública</p>
                              </div>

                              <div className="space-y-3.5">
                                {/* 1. LOGOTIPO CUADRADO (1:1) */}
                                <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs flex items-center justify-between gap-3 transition-colors hover:border-slate-300">
                                  <div className="flex items-center gap-3.5 min-w-0">
                                    <div
                                      onClick={() => merchantLogoInputRef.current?.click()}
                                      className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer overflow-hidden group/logo shrink-0 shadow-inner hover:border-amber-400 transition-all"
                                      title="Haz clic para subir o cambiar el logotipo"
                                    >
                                      {merchantForm.logoPreview ? (
                                        <>
                                          <img
                                            src={merchantForm.logoPreview}
                                            alt="Logotipo"
                                            className="w-full h-full object-cover"
                                          />
                                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/logo:opacity-100 transition-opacity flex items-center justify-center text-white">
                                            <Camera size={16} />
                                          </div>
                                        </>
                                      ) : (
                                        <div className="flex flex-col items-center justify-center text-slate-400 group-hover/logo:text-amber-500 transition-colors">
                                          <Camera size={20} />
                                        </div>
                                      )}
                                    </div>

                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs sm:text-sm font-bold text-slate-900">Logotipo Cuadrado</span>
                                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/60">
                                          1:1
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                        Mínimo 400×400 px, óptimo 512×512 px (PNG, JPG o WebP)
                                      </p>
                                      {merchantForm.logoPreview ? (
                                        <p className="text-[10px] text-emerald-600 font-bold mt-1 flex items-center gap-1">
                                          <CheckCircle size={12} /> Logotipo cargado correctamente
                                        </p>
                                      ) : (
                                        <p className="text-[10px] text-slate-400 mt-1">
                                          Se mostrará en la cabecera y listados de tu tienda
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => merchantLogoInputRef.current?.click()}
                                      className="px-3.5 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition-colors shadow-xs"
                                    >
                                      {merchantForm.logoPreview ? 'Cambiar' : 'Subir Logo'}
                                    </button>
                                    {merchantForm.logoPreview && (
                                      <button
                                        type="button"
                                        onClick={handleRemoveMerchantLogo}
                                        className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors"
                                        title="Quitar logotipo"
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    )}
                                  </div>

                                  <input
                                    ref={merchantLogoInputRef}
                                    type="file"
                                    accept="image/png, image/jpeg, image/webp"
                                    className="hidden"
                                    onChange={handleMerchantLogoChange}
                                  />
                                </div>

                                {/* 2. FOTO DE PORTADA PANORÁMICA (16:9) */}
                                <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-xs space-y-2.5 transition-colors hover:border-slate-300">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs sm:text-sm font-bold text-slate-900">Foto de Portada</span>
                                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/60">
                                        16:9
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-slate-500 font-medium">
                                      Óptimo 1920 × 600 px (Máx. 10 MB)
                                    </span>
                                  </div>

                                  {merchantForm.coverPreview ? (
                                    <div className="relative w-full h-28 sm:h-32 rounded-xl overflow-hidden border border-slate-200 group/cover">
                                      <img
                                        src={merchantForm.coverPreview}
                                        alt="Foto de Portada"
                                        className="w-full h-full object-cover"
                                      />
                                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center gap-2 backdrop-blur-xs">
                                        <button
                                          type="button"
                                          onClick={() => merchantCoverInputRef.current?.click()}
                                          className="px-3.5 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-bold shadow hover:bg-slate-100 transition-colors flex items-center gap-1.5"
                                        >
                                          <Camera size={13} /> Cambiar Portada
                                        </button>
                                        <button
                                          type="button"
                                          onClick={handleRemoveMerchantCover}
                                          className="px-3.5 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-bold shadow hover:bg-rose-700 transition-colors flex items-center gap-1.5"
                                        >
                                          <Trash2 size={13} /> Quitar
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      onClick={() => merchantCoverInputRef.current?.click()}
                                      className="w-full py-5 px-4 border-2 border-dashed border-slate-200 hover:border-amber-400 rounded-xl bg-slate-50/50 hover:bg-amber-50/20 transition-all flex flex-col items-center justify-center cursor-pointer group/drop text-center"
                                    >
                                      <div className="w-9 h-9 rounded-full bg-slate-100 group-hover/drop:bg-amber-100 flex items-center justify-center text-slate-400 group-hover/drop:text-amber-600 mb-2 transition-colors">
                                        <UploadCloud size={18} />
                                      </div>
                                      <p className="text-xs font-bold text-slate-700 group-hover/drop:text-amber-600 transition-colors">
                                        Haz clic para subir la foto de portada
                                      </p>
                                      <p className="text-[11px] text-slate-400 mt-0.5">
                                        Formato horizontal panorámico para computadoras y móviles (JPG, PNG o WebP)
                                      </p>
                                    </div>
                                  )}

                                  <input
                                    ref={merchantCoverInputRef}
                                    type="file"
                                    accept="image/png, image/jpeg, image/webp"
                                    className="hidden"
                                    onChange={handleMerchantCoverChange}
                                  />
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {merchantRegStep === 3 && (
                          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                            <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-200">
                              <div>
                                <p className="text-[11px] font-bold text-slate-900 uppercase tracking-wider">Activar Restricción de Horario</p>
                                <p className="text-[10px] text-slate-500 mt-1">Bloquea el carrito cuando estés cerrado.</p>
                              </div>
                              <label className="relative inline-flex items-center cursor-pointer">
                                <input type="checkbox" className="sr-only peer" checked={merchantForm.scheduleActive} onChange={e => setMerchantForm({ ...merchantForm, scheduleActive: e.target.checked })} />
                                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                              </label>
                            </div>

                            {merchantForm.scheduleActive && (
                              <div className="space-y-4 pt-2">
                                <div className="flex gap-4">
                                  <div className="flex-1">
                                    <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-widest">Hora Apertura</label>
                                    <input type="time" required value={merchantForm.scheduleOpen} onChange={e => setMerchantForm({ ...merchantForm, scheduleOpen: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white" />
                                  </div>
                                  <div className="flex-1">
                                    <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-widest">Hora Cierre</label>
                                    <input type="time" required value={merchantForm.scheduleClose} onChange={e => setMerchantForm({ ...merchantForm, scheduleClose: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white" />
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-widest">Margen de Cierre (Amarillo)</label>
                                  <div className="flex items-center gap-3">
                                    <input type="number" min="0" max="120" required value={merchantForm.closeWarningMinutes} onChange={e => setMerchantForm({ ...merchantForm, closeWarningMinutes: Number(e.target.value) })} className="w-24 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white" />
                                    <span className="text-[10px] text-slate-500">minutos antes del cierre se bloquearán las compras.</span>
                                  </div>
                                </div>

                                <div className="p-4 rounded-xl border border-slate-200 flex flex-col gap-3 bg-slate-50">
                                  <div>
                                    <p className="text-xs font-bold text-slate-900">Vista previa del semáforo actual:</p>
                                    <p className="text-[10px] text-slate-500 mt-0.5">Así ve el estado el cliente en este momento exacto.</p>
                                  </div>
                                  <div className="self-start px-3 py-1.5 rounded-full flex items-center gap-2 font-bold text-xs bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    <div className="w-2 h-2 rounded-full animate-pulse bg-emerald-600"></div>
                                    Abierto (Cierra a las {merchantForm.scheduleClose})
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Días Laborables</label>
                                  <div className="flex flex-wrap gap-2">
                                    {['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'].map(dia => (
                                      <button
                                        key={dia}
                                        type="button"
                                        onClick={(e) => {
                                          e.preventDefault();
                                          setMerchantForm(prev => ({
                                            ...prev,
                                            workingDays: { ...prev.workingDays, [dia]: !prev.workingDays[dia] }
                                          }));
                                        }}
                                        className={`px-3 py-1.5 text-[10px] font-bold rounded-lg border transition-colors uppercase tracking-wider ${merchantForm.workingDays[dia]
                                            ? 'bg-amber-500/20 border-amber-500/60 text-amber-800'
                                            : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                                          }`}
                                      >
                                        {dia}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </motion.div>
                        )}

                        {merchantRegStep === 4 && (
                          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">RIF (Jurídico o Personal, Mínimo 6 dígitos)</label>
                              <div className="flex gap-2">
                                <select
                                  value={merchantForm.rifPrefix}
                                  onChange={e => setMerchantForm({ ...merchantForm, rifPrefix: e.target.value })}
                                  className="w-[80px] bg-slate-50 border border-slate-200 rounded-2xl px-4 py-4 text-slate-900 focus:outline-none focus:border-amber-500 font-bold appearance-none text-center shadow-sm"
                                >
                                  <option value="V">V</option>
                                  <option value="J">J</option>
                                  <option value="E">E</option>
                                  <option value="G">G</option>
                                  <option value="P">P</option>
                                </select>
                                <input
                                  type="text"
                                  required
                                  value={merchantForm.rifNumber}
                                  onChange={e => setMerchantForm({ ...merchantForm, rifNumber: e.target.value.replace(/[^0-9-]/g, '').slice(0, 11) })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-mono placeholder-slate-400 shadow-sm"
                                  placeholder="12345678 o 12345678-9"
                                />
                              </div>
                              <div className="flex justify-between items-center text-[11px] px-1 mt-1">
                                <span className="text-slate-400">Mínimo 6 dígitos</span>
                                <span className={(merchantForm.rifNumber || '').replace(/\D/g, '').length >= 6 ? "text-emerald-600 font-bold" : "text-amber-600 font-medium"}>
                                  {(merchantForm.rifNumber || '').replace(/\D/g, '').length}/6 {(merchantForm.rifNumber || '').replace(/\D/g, '').length >= 6 ? "✓ Completo" : ""}
                                </span>
                              </div>
                            </div>
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3 shadow-sm">
                              <p className="text-xs text-amber-600 font-bold tracking-wider">DATOS PARA RECIBIR PAGO MÓVIL</p>
                              <div>
                                <input
                                  type="tel"
                                  required
                                  value={merchantForm.pagoMovilPhone}
                                  onChange={e => {
                                    const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                                    let formatted = digits;
                                    if (digits.length > 4) {
                                      formatted = `${digits.slice(0, 4)}-${digits.slice(4)}`;
                                    }
                                    setMerchantForm({ ...merchantForm, pagoMovilPhone: formatted });
                                  }}
                                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-sm placeholder-slate-400 font-mono shadow-sm"
                                  placeholder="Teléfono Pago Móvil (Ej. 0414-1234567)"
                                />
                                <div className="flex justify-between items-center text-[11px] px-1 mt-1">
                                  <span className="text-slate-400">11 dígitos requeridos</span>
                                  <span className={(merchantForm.pagoMovilPhone || '').replace(/\D/g, '').length >= 11 ? "text-emerald-600 font-bold" : "text-amber-600 font-medium"}>
                                    {(merchantForm.pagoMovilPhone || '').replace(/\D/g, '').length}/11 {(merchantForm.pagoMovilPhone || '').replace(/\D/g, '').length >= 11 ? "✓ Completo" : ""}
                                  </span>
                                </div>
                              </div>
                              <select
                                required
                                value={merchantForm.pagoMovilBank}
                                onChange={e => setMerchantForm({ ...merchantForm, pagoMovilBank: e.target.value })}
                                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-sm appearance-none shadow-sm"
                              >
                                <option value="" className="text-slate-900 bg-white">Selecciona tu Banco</option>
                                <option value="0156 - 100% Banco">0156 - 100% Banco</option>
                                <option value="0172 - Bancamiga">0172 - Bancamiga</option>
                                <option value="0171 - Banco Activo">0171 - Banco Activo</option>
                                <option value="0166 - Banco Agrícola">0166 - Banco Agrícola</option>
                                <option value="0175 - Banco Bicentenario">0175 - Banco Bicentenario</option>
                                <option value="0128 - Banco Caroní">0128 - Banco Caroní</option>
                                <option value="0164 - Banco de Desarrollo del Microempresario">0164 - Banco de Desarrollo del Microempresario</option>
                                <option value="0102 - Banco de Venezuela">0102 - Banco de Venezuela</option>
                                <option value="0114 - Bancaribe">0114 - Bancaribe</option>
                                <option value="0149 - Banco del Pueblo Soberano">0149 - Banco del Pueblo Soberano</option>
                                <option value="0163 - Banco del Tesoro">0163 - Banco del Tesoro</option>
                                <option value="0115 - Banco Exterior">0115 - Banco Exterior</option>
                                <option value="0003 - Banco Industrial de Venezuela">0003 - Banco Industrial de Venezuela</option>
                                <option value="0173 - Banco Internacional de Desarrollo">0173 - Banco Internacional de Desarrollo</option>
                                <option value="0105 - Banco Mercantil">0105 - Banco Mercantil</option>
                                <option value="0191 - Banco Nacional de Crédito (BNC)">0191 - Banco Nacional de Crédito (BNC)</option>
                                <option value="0116 - Banco Occidental de Descuento (BOD)">0116 - Banco Occidental de Descuento (BOD)</option>
                                <option value="0138 - Banco Plaza">0138 - Banco Plaza</option>
                                <option value="0108 - Banco Provincial">0108 - Banco Provincial</option>
                                <option value="0134 - Banesco">0134 - Banesco</option>
                                <option value="0177 - Banfanb">0177 - Banfanb</option>
                                <option value="0146 - Bangente">0146 - Bangente</option>
                                <option value="0174 - Banplus">0174 - Banplus</option>
                                <option value="0190 - Citibank">0190 - Citibank</option>
                                <option value="0121 - Corp Banca">0121 - Corp Banca</option>
                                <option value="0151 - Fondo Común">0151 - Fondo Común</option>
                                <option value="0169 - Mi Banco">0169 - Mi Banco</option>
                                <option value="0137 - Sofitasa">0137 - Sofitasa</option>
                              </select>
                              <div>
                                <input
                                  type="text"
                                  required
                                  value={merchantForm.pagoMovilId}
                                  onChange={e => setMerchantForm({ ...merchantForm, pagoMovilId: e.target.value.toUpperCase().replace(/[^0-9VEJG-]/g, '').slice(0, 12) })}
                                  className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-sm placeholder-slate-400 font-mono shadow-sm"
                                  placeholder="Cédula / RIF asociado (Mínimo 6 dígitos)"
                                />
                                <div className="flex justify-between items-center text-[11px] px-1 mt-1">
                                  <span className="text-slate-400">Mínimo 6 dígitos</span>
                                  <span className={(merchantForm.pagoMovilId || '').replace(/\D/g, '').length >= 6 ? "text-emerald-600 font-bold" : "text-amber-600 font-medium"}>
                                    {(merchantForm.pagoMovilId || '').replace(/\D/g, '').length}/6 {(merchantForm.pagoMovilId || '').replace(/\D/g, '').length >= 6 ? "✓ Completo" : ""}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {merchantRegStep === 5 && (
                          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                            <div className="bg-slate-50 p-5 rounded-2xl text-center space-y-3 mb-2 border border-slate-200">
                              <div className="w-12 h-12 bg-amber-50 rounded-full flex items-center justify-center mx-auto border border-amber-200 text-amber-500">
                                <MapPin size={22} />
                              </div>
                              <h3 className="text-slate-900 font-bold text-base tracking-tight">Ubicación y Dirección de tu Negocio</h3>
                              <p className="text-xs text-slate-500 leading-relaxed">
                                Permite que tus clientes te ubiquen en el mapa interactivo y visiten tu tienda física.
                              </p>

                              <button
                                type="button"
                                onClick={handleDetectGPS}
                                className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 transition-colors shadow-md shadow-amber-500/10 text-xs uppercase tracking-wider"
                              >
                                <MapPin size={16} /> {merchantForm.gpsCoords ? 'Actualizar Coordenadas GPS' : 'Detectar mi ubicación por GPS'}
                              </button>

                              {merchantForm.gpsCoords ? (
                                <div className="bg-emerald-50 text-emerald-700 py-2.5 px-3 rounded-xl border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5">
                                  <CheckCircle size={15} className="text-emerald-600 shrink-0" />
                                  <span>Punto GPS Fijado ({merchantForm.gpsCoords.lat.toFixed(4)}, {merchantForm.gpsCoords.lng.toFixed(4)})</span>
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-400 italic">Puedes fijar el GPS ahora o escribir tu dirección física abajo.</p>
                              )}
                            </div>

                            <div className="space-y-2 pt-1">
                              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                                Dirección Escrita / Punto de Referencia {merchantForm.gpsCoords ? '(Opcional)' : '(Obligatoria sin GPS)'}
                              </label>
                              <div className="flex gap-2">
                                <input
                                  required={!merchantForm.gpsCoords}
                                  type="text"
                                  value={merchantForm.addressState}
                                  onChange={e => setMerchantForm({ ...merchantForm, addressState: e.target.value })}
                                  className="w-1/2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-xs placeholder-slate-400 shadow-sm"
                                  placeholder="Estado (Ej. Aragua)"
                                />
                                <input
                                  required={!merchantForm.gpsCoords}
                                  type="text"
                                  value={merchantForm.addressCity}
                                  onChange={e => setMerchantForm({ ...merchantForm, addressCity: e.target.value })}
                                  className="w-1/2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-xs placeholder-slate-400 shadow-sm"
                                  placeholder="Ciudad (Ej. Cagua)"
                                />
                              </div>
                              <textarea
                                required={!merchantForm.gpsCoords}
                                value={merchantForm.addressLine}
                                onChange={e => setMerchantForm({ ...merchantForm, addressLine: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:border-amber-500 text-xs min-h-[70px] placeholder-slate-400 shadow-sm resize-none"
                                placeholder="Calle, Centro Comercial, Local o Punto de referencia..."
                              />
                            </div>
                          </motion.div>
                        )}

                        {merchantRegStep === 6 && (
                          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center space-y-4">
                            <p className="text-center text-sm text-slate-500">Escanea este código QR en tu app de Google Authenticator para asegurar tu cuenta de comercio.</p>
                            <div className="bg-white p-4 rounded-xl shadow-lg border border-slate-200">
                              <QRCodeSVG value={merchantMfaUrl} size={180} />
                            </div>
                            <p className="text-xs text-slate-500">Clave manual: <span className="font-mono text-amber-600 font-bold">{merchantMfaSecret}</span></p>

                            <div className="w-full mt-4">
                              <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest text-center">Código de 6 dígitos</label>
                              <input type="text" required maxLength={6} value={merchantMfaCode} onChange={e => setMerchantMfaCode(e.target.value.replace(/\D/g, ''))} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 transition-colors font-mono text-center tracking-[0.5em] text-lg shadow-sm" placeholder="123456" autoFocus />
                            </div>
                          </motion.div>
                        )}

                        <div className="flex gap-3 items-center mt-6">
                          {merchantRegStep > 1 && (
                            <button
                              type="button"
                              onClick={() => setMerchantRegStep(prev => prev - 1)}
                              className="py-4 px-6 text-slate-500 hover:text-slate-800 text-xs font-bold tracking-widest uppercase transition-colors"
                            >
                              Atrás
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={
                              merchantLoading ||
                              (merchantRegStep === 1 && (!merchantForm.email || !merchantForm.password || !merchantTermsAccepted)) ||
                              (merchantRegStep === 2 && (!merchantForm.businessName || !merchantForm.ownerName || !merchantForm.contactEmail || !merchantForm.category || (merchantForm.contactPhone || '').replace(/\D/g, '').length < 11)) ||
                              (merchantRegStep === 3 && merchantForm.scheduleActive && (!merchantForm.scheduleOpen || !merchantForm.scheduleClose)) ||
                              (merchantRegStep === 4 && (!merchantForm.pagoMovilBank || (merchantForm.rifNumber || '').replace(/\D/g, '').length < 6 || (merchantForm.pagoMovilPhone || '').replace(/\D/g, '').length < 11 || (merchantForm.pagoMovilId || '').replace(/\D/g, '').length < 6)) ||
                              (merchantRegStep === 5 && !merchantForm.gpsCoords && (!merchantForm.addressState || !merchantForm.addressCity || !merchantForm.addressLine)) ||
                              (merchantRegStep === 6 && merchantMfaCode.length < 6)
                            }
                            className="flex-1 bg-amber-500 text-slate-950 rounded-full py-4 font-bold text-xs tracking-[0.2em] uppercase transition-all shadow-lg shadow-amber-500/20 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                          >
                            {merchantLoading ? (
                              <><Loader2 className="animate-spin" size={18} /> Procesando...</>
                            ) : (
                              <>{merchantRegStep < 6 ? 'Continuar' : 'Verificar y Acceder'} <ArrowRight size={16} /></>
                            )}
                          </button>
                        </div>
                      </>
                    )
                  ) : (
                    <>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Correo Electrónico</label>
                        <input type="email" required value={merchantForm.email} onChange={e => setMerchantForm({ ...merchantForm, email: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="admin@empresa.com" />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-widest">Contraseña Administrativa</label>
                        <div className="relative">
                          <input type={showMerchantPassword ? "text" : "password"} required value={merchantForm.password} onChange={e => setMerchantForm({ ...merchantForm, password: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 pr-12 text-slate-900 focus:outline-none focus:border-amber-500 focus:bg-white transition-colors font-medium placeholder-slate-400 shadow-sm" placeholder="••••••••" />
                          <button type="button" onClick={() => setShowMerchantPassword(!showMerchantPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500 transition-colors">
                            {showMerchantPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>

                      <div className="flex justify-end mt-2">
                        <button type="button" onClick={() => setMerchantAuthMode('recover')} className="text-[10px] text-amber-600 hover:text-amber-700 font-bold uppercase tracking-wider transition-colors">
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={merchantLoading || !merchantForm.email}
                        className="w-full bg-amber-500 text-slate-950 rounded-full py-4 mt-4 font-bold text-xs tracking-[0.2em] uppercase transition-all shadow-lg shadow-amber-500/20 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                      >
                        {merchantLoading ? (
                          <><Loader2 className="animate-spin" size={18} /> Procesando...</>
                        ) : (
                          <>Acceder al ERP <ArrowRight size={16} /></>
                        )}
                      </button>

                      <div className="relative py-2 mt-4">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200"></div>
                        </div>
                        <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
                          <span className="bg-white px-2 text-slate-400">o continúa con</span>
                        </div>
                      </div>

                      <GoogleLogin
                        onSuccess={handleGoogleMerchantSuccess}
                        onError={() => { alert('Fallo al conectar con Google'); }}
                        theme="outline"
                        shape="pill"
                        size="large"
                        width="100%"
                      />
                    </>
                  )}
                </form>
              )}
            </div>
          </div>
        )}

        <ProfileWizardModal
          isOpen={isWizardOpen}
          onClose={() => setIsWizardOpen(false)}
          customer={currentCustomer}
          canClose={true}
          onComplete={(updatedCustomer) => {
            const rawPay = updatedCustomer?.payment_profile;
            let safePay = [];
            if (Array.isArray(rawPay)) safePay = rawPay;
            else if (rawPay && typeof rawPay === 'object' && Object.keys(rawPay).length > 0) safePay = [rawPay];

            const safeCust = {
              ...updatedCustomer,
              payment_profile: safePay,
              addresses: Array.isArray(updatedCustomer?.addresses) ? updatedCustomer.addresses : []
            };
            localStorage.setItem('ecommerce_current_customer', JSON.stringify(safeCust));
            setCurrentCustomer(safeCust);
            setIsWizardOpen(false);
            if (pendingStoreSlug) {
              navigate(`/${pendingStoreSlug}`);
              setPendingStoreSlug(null);
            }
          }}
        />
        <CustomerAnalyticsModal
          isOpen={isAnalyticsOpen}
          onClose={() => setIsAnalyticsOpen(false)}
          currentCustomer={currentCustomer}
        />
      </div>

      {/* Mobile Menu Drawer (100% Nativo Instantáneo sin Framer Motion ni animaciones JS: 0ms lag) */}
      {isMobileMenuOpen && (
        <>
          <div
            onClick={() => setIsMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/60 z-[200] cursor-pointer"
          />
          <div
            className="fixed inset-y-0 left-0 w-[85%] max-w-sm bg-zinc-50 shadow-2xl z-[201] flex flex-col overflow-y-auto"
          >
              <div className="p-5 flex items-center justify-between border-b border-zinc-200 bg-white">
                <div className="flex items-center gap-2 select-none">
                  <div className="w-8 h-8 bg-amber-500 rounded-lg flex items-center justify-center text-zinc-900 shadow-[0_0_15px_rgba(245,158,11,0.3)]">
                    <ShoppingBag size={16} className="stroke-[2.5]" />
                  </div>
                  <span className="font-black text-lg tracking-[0.2em] text-zinc-900">AXON<span className="text-amber-600 font-bold">MARKET</span></span>
                </div>
                <button onClick={() => setIsMobileMenuOpen(false)} className="text-zinc-400 hover:text-amber-500 transition-colors p-2 -mr-2">
                  <X size={24} />
                </button>
              </div>

              <div className="flex-1 py-4 px-4 flex flex-col gap-6">
                {/* Acceso para Comerciante Activo */}
                {hasMerchantAccess && (
                  <div className="p-3.5 bg-gradient-to-r from-orange-500/10 to-amber-500/10 border border-orange-500/25 rounded-2xl flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-orange-600">Mi Negocio / Tienda</span>
                      <span className="text-[9px] bg-orange-500 text-white font-bold px-2 py-0.5 rounded-full">Activo</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setIsMobileMenuOpen(false); navigate('/dashboard'); }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 text-white font-black text-xs shadow-md shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <LayoutDashboard size={16} />
                        <span>Ir al Panel Administrador</span>
                      </div>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}

                {/* Opciones de Acceso Neutral (Únicamente cuando NO hay sesión de comerciante NI de cliente activa) */}
                {(!hasMerchantAccess && !currentCustomer) && (
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setAuthMode('login');
                        setIsAuthModalOpen(true);
                      }}
                      className="w-full flex items-center justify-between p-3.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-2xl cursor-pointer active:scale-95 transition-all shadow-xs"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shadow-sm shrink-0">
                          <User size={18} />
                        </div>
                        <div className="flex flex-col text-left">
                          <span className="font-bold text-sm text-slate-900 leading-tight">Soy Cliente</span>
                          <span className="text-[11px] text-amber-800 font-medium leading-tight mt-0.5">Para compras, favoritos y pedidos</span>
                        </div>
                      </div>
                      <ChevronRight size={18} className="text-amber-600 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        navigate('/merchant/login?redirect=/explorar');
                      }}
                      className="w-full flex items-center justify-between p-3.5 bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-orange-500/10 hover:from-orange-500/20 hover:to-amber-500/15 border border-orange-500/30 rounded-2xl cursor-pointer active:scale-95 transition-all shadow-xs"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white font-black flex items-center justify-center shadow-sm shrink-0">
                          <Store size={18} />
                        </div>
                        <div className="flex flex-col text-left">
                          <span className="font-bold text-sm text-slate-900 leading-tight">Soy Comerciante</span>
                          <span className="text-[11px] text-orange-800 font-medium leading-tight mt-0.5">Iniciar sesión con mi tienda</span>
                        </div>
                      </div>
                      <ChevronRight size={18} className="text-orange-500 shrink-0" />
                    </button>
                  </div>
                )}

                {currentCustomer && (
                  <div
                    onClick={() => { setIsMobileMenuOpen(false); navigate('/profile'); }}
                    className="p-3 bg-amber-50 border border-amber-200/80 rounded-2xl flex items-center gap-3 cursor-pointer hover:bg-amber-100/50 transition-colors"
                  >
                    {currentCustomer.profile_pic ? (
                      <img src={resolveImageUrl(currentCustomer.profile_pic)} alt="Perfil" className="w-10 h-10 rounded-full object-cover border-2 border-amber-500" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-amber-500 text-slate-950 font-black text-sm flex items-center justify-center border-2 border-amber-300">
                        {(currentCustomer.name || currentCustomer.email || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{currentCustomer.name || 'Mi Perfil'}</p>
                      <p className="text-xs text-amber-700 truncate">@{currentCustomer.email?.split('@')[0] || 'cliente'}</p>
                    </div>
                    <ChevronRight size={16} className="text-amber-600 shrink-0" />
                  </div>
                )}

                <div className="space-y-1">
                  <h3 className="text-[10px] font-black tracking-[0.2em] text-zinc-400 uppercase mb-3 ml-2">Legal y Políticas</h3>

                  <button onClick={() => { setIsMobileMenuOpen(false); navigate('/legal/terminos'); }} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-100 group-hover:bg-amber-100 flex items-center justify-center text-zinc-500 group-hover:text-amber-600 transition-colors">
                        <FileText size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Términos de Uso</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Condiciones del servicio</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                  <button 
                    type="button"
                    onClick={() => {
                      if (currentCustomer || hasMerchantAccess) {
                        setLogoutConfirmType('exit_home');
                      } else {
                        setIsMobileMenuOpen(false);
                        navigate('/');
                      }
                    }} 
                    className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-amber-500/10 group-hover:bg-amber-500/20 flex items-center justify-center text-amber-600 transition-colors">
                        <Home size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Página Principal</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Bienvenida y servicios</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                  <button onClick={() => { setIsMobileMenuOpen(false); navigate('/legal/privacidad'); }} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-100 group-hover:bg-amber-100 flex items-center justify-center text-zinc-500 group-hover:text-amber-600 transition-colors">
                        <Shield size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Política de Privacidad</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Uso de tus datos</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                  <button onClick={() => { setIsMobileMenuOpen(false); navigate('/legal/cookies'); }} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-100 group-hover:bg-amber-100 flex items-center justify-center text-zinc-500 group-hover:text-amber-600 transition-colors">
                        <Cookie size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Política de Cookies</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Rastreo y navegación</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                  <button onClick={() => { setIsMobileMenuOpen(false); navigate('/legal/comerciantes'); }} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-100 group-hover:bg-amber-100 flex items-center justify-center text-zinc-500 group-hover:text-amber-600 transition-colors">
                        <FileBadge2 size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Términos Comerciales</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Para dueños de tiendas</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                  <button onClick={() => { setIsMobileMenuOpen(false); navigate('/legal/aviso'); }} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white text-zinc-700 hover:text-amber-600 transition-all group">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-zinc-100 group-hover:bg-amber-100 flex items-center justify-center text-zinc-500 group-hover:text-amber-600 transition-colors">
                        <Scale size={16} />
                      </div>
                      <div className="flex flex-col items-start">
                        <span className="font-bold text-sm">Aviso Legal</span>
                        <span className="text-[10px] text-zinc-400 group-hover:text-amber-500/70 font-medium">Información corporativa</span>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-zinc-300 group-hover:text-amber-400" />
                  </button>

                </div>
              </div>
              {/* Botón de cierre de sesión al final del menú con confirmación segura */}
              {(hasMerchantAccess || currentCustomer) && (
                <div className="p-4 border-t border-zinc-200 bg-zinc-50 flex flex-col gap-2">
                  {hasMerchantAccess && (
                    <button
                      type="button"
                      onClick={() => setLogoutConfirmType('merchant')}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white hover:bg-red-50 border border-red-200 text-red-600 font-bold text-xs shadow-sm active:scale-95 transition-all cursor-pointer"
                    >
                      <LogOut size={15} />
                      <span>Cerrar Sesión de Tienda</span>
                    </button>
                  )}
                  {currentCustomer && (
                    <button
                      type="button"
                      onClick={() => setLogoutConfirmType('customer')}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-600 font-bold text-xs shadow-sm active:scale-95 transition-all cursor-pointer"
                    >
                      <LogOut size={14} />
                      <span>Cerrar Sesión de Cliente</span>
                    </button>
                  )}
                </div>
              )}
              <div className="p-4 border-t border-zinc-200 bg-white">
                <p className="text-[10px] text-zinc-400 text-center font-medium">
                  © 2026 AxonMarket. Todos los derechos reservados.
                </p>
              </div>
            </div>
          </>
        )}

      {/* Modal de Confirmación de Salida / Cierre de Sesión Seguro */}
      <AnimatePresence>
        {logoutConfirmType && (
          <div className="fixed inset-0 z-[350] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setLogoutConfirmType(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="relative w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-2xl z-10 text-center flex flex-col items-center"
            >
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 shadow-sm ${
                logoutConfirmType === 'merchant'
                  ? 'bg-red-500/10 text-red-600 border border-red-500/20'
                  : logoutConfirmType === 'customer'
                  ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                  : 'bg-orange-500/10 text-orange-600 border border-orange-500/20'
              }`}>
                {logoutConfirmType === 'exit_home' ? <Home size={28} /> : <LogOut size={28} />}
              </div>

              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-2">
                {logoutConfirmType === 'exit_home' && '¿Ir a la Pantalla Principal?'}
                {logoutConfirmType === 'customer' && '¿Cerrar Sesión de Cliente?'}
                {logoutConfirmType === 'merchant' && '¿Cerrar Sesión de Tienda?'}
              </h3>

              <p className="text-xs text-slate-600 dark:text-zinc-400 mb-6 leading-relaxed">
                {logoutConfirmType === 'exit_home' &&
                  'Tienes una sesión activa en Axon Market. Tu sesión seguirá abierta y podrás volver al mercado en cualquier momento.'}
                {logoutConfirmType === 'customer' &&
                  '¿Estás seguro de que deseas salir? Tus favoritos y órdenes guardadas seguirán en tu cuenta para cuando vuelvas a ingresar.'}
                {logoutConfirmType === 'merchant' &&
                  '¿Estás seguro de que deseas salir de tu panel comercial? Deberás ingresar tus credenciales para administrar tus ventas.'}
              </p>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={() => setLogoutConfirmType(null)}
                  className="flex-1 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (logoutConfirmType === 'exit_home') {
                      setIsMobileMenuOpen(false);
                      setLogoutConfirmType(null);
                      navigate('/');
                    } else if (logoutConfirmType === 'customer') {
                      setLogoutConfirmType(null);
                      handleCustomerLogout();
                    } else if (logoutConfirmType === 'merchant') {
                      setLogoutConfirmType(null);
                      handleMerchantLogout();
                    }
                  }}
                  className={`flex-1 py-3 px-4 rounded-xl font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer ${
                    logoutConfirmType === 'merchant'
                      ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/20'
                      : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-amber-500/20'
                  }`}
                >
                  {logoutConfirmType === 'exit_home' ? 'Confirmar Salida' : 'Cerrar Sesión'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Comments Drawer (Instagram Style) */}
      <PostCommentsDrawer
        isOpen={Boolean(activeCommentsPost)}
        onClose={() => setActiveCommentsPost(null)}
        postId={activeCommentsPost?.postId}
        postTitle={activeCommentsPost?.postTitle}
        workspaceId={activeCommentsPost?.workspaceId}
        currentCustomer={currentCustomer}
        currentMerchant={currentMerchant}
        onRequireAuth={() => setIsAuthModalOpen(true)}
      />

    </GoogleOAuthProvider>
  );
}
