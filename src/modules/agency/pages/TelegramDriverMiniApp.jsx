import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Bike, Calendar, User, MapPin, Phone, CheckCircle2,
  AlertTriangle, RefreshCw, Loader2, Copy, Check, Navigation,
  X, Send, ShieldAlert, Moon, Radio, Lock, Fingerprint, ShieldCheck,
  MessageSquare, ArrowLeft, Plus, Camera, BarChart3, Wrench, Package, Play, Square, Wallet, KeyRound
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import { getDisplayTicketCode } from '../services/agencyService';
import DriverPinGate, { initTelegramBiometric, requestBiometricEnroll } from '../components/DriverPinGate';
import DriverChatThread from '../components/DriverChatThread';
import DriverChatComposer, { compressChatImage, uploadBlobToSignedUrl } from '../components/DriverChatComposer';
import DriverStatsView, { fmtLiveClock } from '../components/DriverStatsView';
import DriverExpensesView from '../components/DriverExpensesView';
import DriverFinanceHubView from '../components/DriverFinanceHubView';
import DriverActiveTripCard from '../components/DriverActiveTripCard';
import {
  getCachedChatList,
  setCachedChatList,
  getCachedThread,
  setCachedThread,
  mergeThreadReplies,
  purgeTicketCache,
  hasUncachedMedia
} from '../services/chatCacheService';

const SESSION_STORAGE_KEY = 'axon_tg_driver_session';
const DESKTOP_PLATFORMS = new Set(['tdesktop', 'macos', 'web', 'weba', 'webk', 'unigram']);

const STATUS_META = {
  disponible: { label: 'Disponible', dot: 'bg-emerald-500', ring: 'border-emerald-500 bg-emerald-500/15 text-emerald-500' },
  ocupado: { label: 'Ocupado', dot: 'bg-amber-500', ring: 'border-amber-500 bg-amber-500/15 text-amber-500' },
  descansando: { label: 'Descansando', dot: 'bg-slate-400', ring: 'border-slate-400 bg-slate-100 text-slate-600' },
  accidentado: { label: 'Falla / Accidente', dot: 'bg-orange-600', ring: 'border-orange-500 bg-orange-500/15 text-orange-500' }
};

const INCIDENT_REASONS = [
  'Falla mecánica',
  'Accidente / choque',
  'Pinchazo / caucho',
  'Sin gasolina',
  'Incidente de seguridad',
  'Otro imprevisto'
];

export default function TelegramDriverMiniApp() {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
  const initData = tg?.initData || '';
  const isDark = false; // Modo claro fijo en la Mini App (ignora tema oscuro de Telegram/sistema)

  const [tab, setTab] = useState('home'); // 'home' | 'history' | 'profile' | 'help'
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [tgUser, setTgUser] = useState(null);
  const [driver, setDriver] = useState(null);
  const [agency, setAgency] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [todayStats, setTodayStats] = useState({ delivered: 0, freightUsd: 0, freightBs: 0 });
  const [registered, setRegistered] = useState(true);

  // Pedidos (En cola | Aceptado) y Estadísticas (Resumen & Moto | Entregas)
  const [ordersSubTab, setOrdersSubTab] = useState('queue'); // 'queue' | 'accepted'
  const [statsSubTab, setStatsSubTab] = useState('stats'); // 'stats' | 'history'
  const [pendingOrders, setPendingOrders] = useState([]);
  const [pendingBlockedReason, setPendingBlockedReason] = useState(null); // 'status' | 'banned' | null
  const [pendingLoading, setPendingLoading] = useState(false);
  const [acceptingId, setAcceptingId] = useState('');
  const [rejectingId, setRejectingId] = useState('');
  const [maintAlert, setMaintAlert] = useState(null);
  const [shiftInfo, setShiftInfo] = useState({ active: false, startedAt: null, baseMinToday: 0 });
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftNowMs, setShiftNowMs] = useState(Date.now());
  const [histPeriod, setHistPeriod] = useState('today');
  const [histItems, setHistItems] = useState([]);
  const [histTotalUsd, setHistTotalUsd] = useState(0);
  const [histLoading, setHistLoading] = useState(false);

  // Modal Falla / Accidente (+ foto opcional)
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentReason, setIncidentReason] = useState(INCIDENT_REASONS[0]);
  const [incidentNote, setIncidentNote] = useState('');
  const [includeGps, setIncludeGps] = useState(true);
  const [incidentPhoto, setIncidentPhoto] = useState(null); // { url, blob, mime }

  // Mensajes internos con Supervisión (hilos tipo WhatsApp con fotos y audios)
  const [myMessages, setMyMessages] = useState([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [msgLoading, setMsgLoading] = useState(false);
  const [activeThreadMsg, setActiveThreadMsg] = useState(null);
  const [threadReplies, setThreadReplies] = useState([]);
  const [threadBusy, setThreadBusy] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [msgTab, setMsgTab] = useState('active'); // 'active' | 'resolved'
  const [supportPresence, setSupportPresence] = useState(null);

  // Perfil & Ayuda
  const [profileForm, setProfileForm] = useState({ telefono: '', moto: '', placa: '' });
  const [copiedId, setCopiedId] = useState(false);
  const [helpNote, setHelpNote] = useState('');

  // Seguridad (PIN + Huella / Face ID + sesión firmada)
  const [sessionToken, setSessionToken] = useState(() => {
    try { return sessionStorage.getItem(SESSION_STORAGE_KEY) || ''; } catch { return ''; }
  });
  const [authInfo, setAuthInfo] = useState(null);
  const [bioState, setBioState] = useState({ supported: false, bm: null });
  const [pinPanelOpen, setPinPanelOpen] = useState(false);
  const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', confirmPin: '' });
  // Google Authenticator (TOTP) para recuperar el PIN
  const [totpSetup, setTotpSetup] = useState(null); // { secret, otpauthUrl, label }
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpDisableOpen, setTotpDisableOpen] = useState(false);
  const [totpDisableInput, setTotpDisableInput] = useState('');
  const [totpCopied, setTotpCopied] = useState(false);
  const hiddenAtRef = useRef(0);
  const isDesktop = DESKTOP_PLATFORMS.has(String(tg?.platform || '').toLowerCase());

  // Tracking GPS en vivo (con anti-ruido 12s/25m y Screen Wake Lock)
  const [liveTracking, setLiveTracking] = useState(false);
  const [lastPingAt, setLastPingAt] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());
  const watchIdRef = useRef(null);
  const wakeLockRef = useRef(null);
  const lastSentRef = useRef({ ts: 0, lat: 0, lng: 0 });

  const haptic = (style = 'light') => {
    try { tg?.HapticFeedback?.impactOccurred(style); } catch { }
  };

  const bg = isDark ? 'bg-[#0D1117] text-[#E6EDF3]' : 'bg-[#F6F8FA] text-[#1F2328]';
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781]';

  const clearSession = useCallback(() => {
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch { }
    setSessionToken('');
    setLiveTracking(false);
  }, []);

  const invokeRaw = useCallback(async (action, payload = {}, overrideToken = null) => {
    const tokenToUse = overrideToken !== null ? overrideToken : sessionToken;
    const { data, error } = await supabase.functions.invoke('telegram-bot', {
      body: {
        type: 'webapp_action',
        initData,
        platform: tg?.platform || 'unknown',
        sessionToken: tokenToUse || undefined,
        action,
        payload
      }
    });
    if (error) {
      let msg = error.message || 'Error de conexión';
      let code = '';
      try {
        const ctx = await error.context?.json?.();
        if (ctx?.error) msg = ctx.error;
        if (ctx?.code) code = ctx.code;
      } catch { }
      if (code === 'AUTH_REQUIRED') {
        clearSession();
      }
      const errObj = new Error(msg);
      errObj.code = code;
      throw errObj;
    }
    if (data?.success === false) {
      if (data?.code === 'AUTH_REQUIRED') clearSession();
      const errObj = new Error(data.error || 'No se pudo completar la acción');
      errObj.code = data.code || '';
      throw errObj;
    }
    return data;
  }, [initData, sessionToken, tg?.platform, clearSession]);

  const invokeApi = invokeRaw;

  const loadAuthStatus = useCallback(async () => {
    if (!initData) return null;
    const info = await invokeRaw('auth_status', {}, '');
    setAuthInfo(info);
    return info;
  }, [initData, invokeRaw]);

  const loadBootstrap = useCallback(async (overrideToken = null) => {
    if (!initData) {
      setLoading(false);
      setErrorMsg('Abre este panel desde el botón "Abrir App" dentro del bot de Telegram.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await invokeApi('bootstrap', {}, overrideToken);
      setTgUser(data.telegramUser);
      setRegistered(Boolean(data.registered));
      setDriver(data.driver);
      setAgency(data.agency);
      setActiveTrip(data.activeTrip);
      if (data.activeTrip) {
        setOrdersSubTab('accepted');
      }
      setTodayStats(data.todayStats || { delivered: 0, freightUsd: 0, freightBs: 0 });
      if (data.shift) setShiftInfo(data.shift);
      if (data.driver) {
        setProfileForm({
          telefono: data.driver.telefono || '',
          moto: data.driver.moto || '',
          placa: data.driver.placa || ''
        });
      }
    } catch (e) {
      if (e.code === 'AUTH_REQUIRED') {
        try { await loadAuthStatus(); } catch { }
      } else {
        setErrorMsg(e.message || 'No se pudo iniciar la sesión.');
      }
    } finally {
      setLoading(false);
    }
  }, [initData, invokeApi, loadAuthStatus]);

  useEffect(() => {
    const applyTelegramLightTheme = () => {
      try {
        document.documentElement.classList.remove('dark');
        document.documentElement.style.colorScheme = 'light';
        document.body.style.setProperty('background-color', '#F6F8FA', 'important');
        document.body.style.color = '#1F2328';
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) metaTheme.setAttribute('content', '#FFFFFF');
      } catch { }
      if (!tg) return;
      try {
        if (!tg.isVersionAtLeast || tg.isVersionAtLeast('6.9')) {
          tg.setHeaderColor?.('#FFFFFF');
        }
      } catch { }
      try {
        if (!tg.isVersionAtLeast || tg.isVersionAtLeast('6.1')) {
          tg.setBackgroundColor?.('#F6F8FA');
        }
      } catch { }
      try {
        if (!tg.isVersionAtLeast || tg.isVersionAtLeast('7.10')) {
          tg.setBottomBarColor?.('#FFFFFF');
        }
      } catch { }
    };
    applyTelegramLightTheme();
    try { tg?.onEvent?.('themeChanged', applyTelegramLightTheme); } catch { }

    let cancelled = false;
    (async () => {
      try {
        tg?.ready();
        tg?.expand();
        applyTelegramLightTheme();
      } catch { }
      if (!initData) {
        if (!cancelled) {
          setLoading(false);
          setErrorMsg('Abre este panel desde el botón "Abrir App" dentro del bot de Telegram.');
        }
        return;
      }
      try {
        const [bio, info] = await Promise.all([
          initTelegramBiometric(tg),
          invokeRaw('auth_status', {}, '')
        ]);
        if (cancelled) return;
        setBioState(bio);
        setAuthInfo(info);
        if (!info.registered || (sessionToken && info.hasPin)) {
          await loadBootstrap(info.registered ? sessionToken : '');
        } else {
          if (sessionToken && !info.hasPin) clearSession();
          setLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setErrorMsg(e.message || 'No se pudo verificar el acceso.');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      try { tg?.offEvent?.('themeChanged', applyTelegramLightTheme); } catch { }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initData]);

  // Auto-bloqueo si la App estuvo en segundo plano > 2 min (sin GPS en vivo activo)
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current > 0) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = 0;
        if (awayMs > 120000 && sessionToken && authInfo?.registered && !liveTracking) {
          clearSession();
          loadAuthStatus().catch(() => { });
          toast('Panel bloqueado por seguridad');
        }
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [sessionToken, authInfo?.registered, liveTracking, clearSession, loadAuthStatus]);

  const handleUnlocked = useCallback(async (newToken, meta = {}) => {
    try { sessionStorage.setItem(SESSION_STORAGE_KEY, newToken); } catch { }
    setSessionToken(newToken);
    setAuthInfo(prev => (prev ? {
      ...prev,
      hasPin: true,
      pinResetRequired: false,
      lockedUntil: null,
      attemptsLeft: 5,
      bioEnabled: meta.bioEnabled ?? prev.bioEnabled,
      pinLength: meta.pinLength ?? prev.pinLength
    } : prev));
    await loadBootstrap(newToken);
  }, [loadBootstrap]);

  const handleManualLock = () => {
    haptic('medium');
    clearSession();
    loadAuthStatus().catch(() => { });
    toast.success('Panel bloqueado');
  };

  const loadHistory = useCallback(async (period) => {
    if (!initData) return;
    setHistLoading(true);
    try {
      const data = await invokeApi('history', { period });
      setHistItems(data.items || []);
      setHistTotalUsd(data.totalUsd || 0);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setHistLoading(false);
    }
  }, [initData, invokeApi]);

  const loadPendingOrders = useCallback(async () => {
    if (!initData || !sessionToken || !registered) return;
    setPendingLoading(true);
    try {
      const data = await invokeApi('list_pending_orders');
      setPendingOrders(data.items || []);
      setPendingBlockedReason(data.blockedReason || null);
    } catch { }
    finally {
      setPendingLoading(false);
    }
  }, [initData, sessionToken, registered, invokeApi]);

  const handleAcceptPending = async (orderId) => {
    haptic('heavy');
    setAcceptingId(orderId);
    try {
      const res = await invokeApi('accept_pending_order', { orderId });
      toast.success(`¡Viaje #${orderId} aceptado con éxito!`);
      if (res?.activeTrip) {
        setActiveTrip(res.activeTrip);
        setDriver(prev => (prev ? { ...prev, status: 'ocupado' } : prev));
        setPendingOrders(prev => prev.filter(p => String(p.order_id) !== String(orderId)));
      } else {
        await loadBootstrap();
      }
      setTab('orders');
      setOrdersSubTab('accepted');
    } catch (e) {
      toast.error(e.message || 'No se pudo aceptar el pedido.');
      loadPendingOrders();
    } finally {
      setAcceptingId('');
    }
  };

  const handleRejectPending = async (orderId) => {
    haptic('medium');
    setRejectingId(orderId);
    setPendingOrders(prev => prev.filter(p => String(p.order_id) !== String(orderId)));
    try {
      const res = await invokeApi('reject_pending_order', { orderId });
      toast.success(
        res?.reassignedToNext
          ? `Pedido #${orderId} rechazado · enviado al siguiente repartidor cercano.`
          : `Pedido #${orderId} rechazado.`
      );
    } catch (e) {
      toast.error(e.message || 'No se pudo rechazar el pedido.');
      loadPendingOrders();
    } finally {
      setRejectingId('');
    }
  };

  const handleConfirmPickup = async () => {
    if (!activeTrip?.order_id) return;
    haptic('medium');
    setBusy(true);
    try {
      await invokeApi('confirm_pickup', { orderId: activeTrip.order_id });
      setActiveTrip(prev => (prev ? { ...prev, delivery_telegram_status: 'picked_up' } : prev));
      toast.success('Recogida confirmada. ¡Sigue al Paso 2!');
    } catch (e) {
      toast.error(e.message || 'No se pudo confirmar la recogida.');
    } finally {
      setBusy(false);
    }
  };

  const handleShiftToggle = async (mode) => {
    haptic('medium');
    setShiftBusy(true);
    try {
      const res = await invokeApi('shift_control', { mode });
      if (res.shift) setShiftInfo(res.shift);
      if (res.status) setDriver(prev => (prev ? { ...prev, status: res.status } : prev));
      toast.success(mode === 'start' ? 'Turno iniciado. ¡Buen trabajo!' : 'Turno finalizado. Tiempo guardado.');
    } catch (e) {
      toast.error(e.message || 'No se pudo actualizar el turno.');
    } finally {
      setShiftBusy(false);
    }
  };

  // Reloj en vivo HH:MM:SS cuando el turno está activo
  useEffect(() => {
    if (!shiftInfo.active) return undefined;
    const t = setInterval(() => setShiftNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [shiftInfo.active]);

  // Cargar pedidos disponibles al desbloquear (para el badge de la barra inferior) y al entrar a Pedidos
  useEffect(() => {
    if (!sessionToken || !registered) return;
    loadPendingOrders();
  }, [sessionToken, registered, loadPendingOrders]);

  useEffect(() => {
    if (tab === 'orders') loadPendingOrders();
    if (tab === 'history' && statsSubTab === 'history') loadHistory(histPeriod);
  }, [tab, statsSubTab, histPeriod, loadHistory, loadPendingOrders]);

  // Refresco automático cada 15s en Pedidos → En cola cuando está Disponible (avanza Oleadas 1 → 2 → 3)
  useEffect(() => {
    if (!sessionToken || !registered || tab !== 'orders' || ordersSubTab !== 'queue') return undefined;
    if (driver?.status !== 'disponible') return undefined;
    const t = setInterval(() => {
      if (!document.hidden) loadPendingOrders();
    }, 15000);
    return () => clearInterval(t);
  }, [sessionToken, registered, tab, ordersSubTab, driver?.status, loadPendingOrders]);

  // Refresco de contador "hace X s"
  useEffect(() => {
    if (!liveTracking) return;
    const t = setInterval(() => setNowTick(Date.now()), 2000);
    return () => clearInterval(t);
  }, [liveTracking]);

  // Gestión de WatchPosition + Wake Lock mientras comparte ruta en vivo
  useEffect(() => {
    const stopAll = () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        try { navigator.geolocation.clearWatch(watchIdRef.current); } catch { }
        watchIdRef.current = null;
      }
      if (wakeLockRef.current) {
        try { wakeLockRef.current.release(); } catch { }
        wakeLockRef.current = null;
      }
    };

    if (!liveTracking || !activeTrip?.order_id) {
      stopAll();
      return;
    }

    if (!navigator.geolocation) {
      setGpsError('Tu teléfono no soporta GPS desde el navegador.');
      setLiveTracking(false);
      return;
    }

    setGpsError('');
    // Solicitar Wake Lock para mantener pantalla encendida en soporte de moto
    try {
      if ('wakeLock' in navigator) {
        navigator.wakeLock.request('screen').then(wl => { wakeLockRef.current = wl; }).catch(() => { });
      }
    } catch { }

    const distMeters = (lat1, lng1, lat2, lng2) => {
      const R = 6371000;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLng = ((lng2 - lng1) * Math.PI) / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const speedKmh = Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
          ? Math.round(pos.coords.speed * 3.6)
          : null;
        const heading = Number.isFinite(pos.coords.heading) ? Math.round(pos.coords.heading) : null;
        const now = Date.now();
        const elapsed = now - lastSentRef.current.ts;
        const moved = lastSentRef.current.ts > 0
          ? distMeters(lastSentRef.current.lat, lastSentRef.current.lng, lat, lng)
          : 999;

        // Filtro anti-ruido: envía cada >= 12s o >= 25m recorridos
        if (elapsed < 12000 && moved < 25) return;
        lastSentRef.current = { ts: now, lat, lng };
        try {
          await invokeApi('update_location', { lat, lng, speed: speedKmh, heading, source: 'miniapp' });
          setLastPingAt(now);
          setGpsError('');
        } catch (err) {
          setGpsError(err?.message || 'Error enviando GPS');
        }
      },
      (err) => {
        setGpsError(err?.code === 1 ? 'Permiso de ubicación denegado. Actívalo en ajustes.' : 'Buscando señal GPS...');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return stopAll;
  }, [liveTracking, activeTrip?.order_id, invokeApi]);

  const handleSetStatus = async (status) => {
    haptic('medium');
    setBusy(true);
    try {
      await invokeApi('set_status', { status });
      setDriver(prev => (prev ? { ...prev, status } : prev));
      if (status !== 'disponible') {
        setPendingOrders([]);
        setPendingBlockedReason('status');
      } else {
        setPendingBlockedReason(null);
        loadPendingOrders();
      }
      toast.success(`Estado actualizado: ${STATUS_META[status]?.label || status}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const getCurrentCoords = () =>
    new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });

  const handleSendGps = async () => {
    haptic('medium');
    setBusy(true);
    try {
      const coords = await getCurrentCoords();
      if (!coords) {
        toast.error('No se pudo obtener tu GPS. Activa la ubicación en tu teléfono.');
        return;
      }
      await invokeApi('update_location', coords);
      toast.success('Ubicación GPS enviada en vivo a la agencia.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteTrip = async () => {
    if (!activeTrip?.order_id) return;
    haptic('heavy');
    setBusy(true);
    try {
      await invokeApi('complete_trip', { orderId: activeTrip.order_id });
      toast.success(`Pedido #${activeTrip.order_id} marcado como entregado.`);
      setOrdersSubTab('queue');
      await loadBootstrap();
      loadPendingOrders();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReportIncident = async (e) => {
    e.preventDefault();
    haptic('heavy');
    setBusy(true);
    try {
      const coords = includeGps ? await getCurrentCoords() : null;
      let mediaPayload = {};
      if (incidentPhoto?.blob) {
        const up = await invokeApi('create_media_upload', { messageId: 'incident', mime: incidentPhoto.mime });
        await uploadBlobToSignedUrl(up.signedUrl, incidentPhoto.blob, up.mime);
        mediaPayload = { media_type: 'image', media_path: up.path, media_mime: up.mime };
      }
      const res = await invokeApi('report_incident', {
        reason: incidentReason,
        note: incidentNote,
        lat: coords?.lat,
        lng: coords?.lng,
        ...mediaPayload
      });
      setDriver(prev => (prev ? { ...prev, status: 'accidentado' } : prev));
      setIncidentOpen(false);
      setIncidentNote('');
      if (incidentPhoto?.url) URL.revokeObjectURL(incidentPhoto.url);
      setIncidentPhoto(null);
      toast.success(res?.ticketCode ? `Reporte enviado · Ticket ${res.ticketCode}` : 'Reporte enviado a Bandeja de Flota.');
      loadMyMessages().catch(() => { });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBio = async () => {
    haptic('medium');
    setBusy(true);
    try {
      if (authInfo?.bioEnabled) {
        await invokeApi('disable_bio');
        setAuthInfo(prev => (prev ? { ...prev, bioEnabled: false } : prev));
        toast.success('Huella / Face ID desactivada.');
      } else {
        const reg = await invokeApi('register_bio');
        try {
          await requestBiometricEnroll(bioState.bm, reg.bioToken);
          setAuthInfo(prev => (prev ? { ...prev, bioEnabled: true } : prev));
          toast.success('Huella / Face ID activada en este teléfono.');
        } catch (enrollErr) {
          await invokeApi('disable_bio').catch(() => { });
          throw enrollErr;
        }
      }
    } catch (e) {
      toast.error(e.message || 'No se pudo cambiar la biometría.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}(\d{2})?$/.test(pinForm.newPin)) {
      toast.error('El nuevo PIN debe ser de 4 o 6 dígitos.');
      return;
    }
    if (pinForm.newPin !== pinForm.confirmPin) {
      toast.error('La confirmación del PIN no coincide.');
      return;
    }
    setBusy(true);
    try {
      const res = await invokeApi('change_pin', {
        currentPin: pinForm.currentPin,
        newPin: pinForm.newPin
      });
      if (res.sessionToken) {
        try { sessionStorage.setItem(SESSION_STORAGE_KEY, res.sessionToken); } catch { }
        setSessionToken(res.sessionToken);
      }
      setAuthInfo(prev => (prev ? { ...prev, pinLength: res.pinLength || pinForm.newPin.length } : prev));
      setPinForm({ currentPin: '', newPin: '', confirmPin: '' });
      setPinPanelOpen(false);
      toast.success('PIN actualizado correctamente.');
    } catch (err) {
      toast.error(err.message || 'No se pudo cambiar el PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    haptic('light');
    setBusy(true);
    try {
      const res = await invokeApi('update_profile', profileForm);
      if (res.driver) setDriver(res.driver);
      toast.success('Perfil actualizado.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStartTotpSetup = async () => {
    haptic('medium');
    setBusy(true);
    try {
      const res = await invokeApi('totp_start_setup');
      setTotpSetup({ secret: res.secret, otpauthUrl: res.otpauthUrl, label: res.label });
      setTotpVerifyCode('');
    } catch (err) {
      toast.error(err.message || 'No se pudo generar el código QR.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTotpSetup = async (e) => {
    e.preventDefault();
    const clean = totpVerifyCode.replace(/\D/g, '').trim();
    if (clean.length !== 6) {
      toast.error('Ingresa el código de 6 dígitos de Google Authenticator.');
      return;
    }
    setBusy(true);
    try {
      await invokeApi('totp_confirm_setup', { code: clean });
      setAuthInfo(prev => (prev ? { ...prev, totpEnabled: true } : prev));
      setTotpSetup(null);
      setTotpVerifyCode('');
      toast.success('Google Authenticator activado para recuperar tu PIN.');
    } catch (err) {
      toast.error(err.message || 'Código inválido o expirado.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTotp = async (e) => {
    e.preventDefault();
    const val = totpDisableInput.replace(/\D/g, '').trim();
    if (val.length !== 4 && val.length !== 6) {
      toast.error('Ingresa tu PIN actual o el código de 6 dígitos.');
      return;
    }
    setBusy(true);
    try {
      await invokeApi('totp_disable', val.length === 6 ? { code: val, currentPin: val } : { currentPin: val });
      setAuthInfo(prev => (prev ? { ...prev, totpEnabled: false } : prev));
      setTotpDisableOpen(false);
      setTotpDisableInput('');
      toast.success('Google Authenticator desactivado.');
    } catch (err) {
      toast.error(err.message || 'No se pudo desactivar.');
    } finally {
      setBusy(false);
    }
  };

  const cacheScope = driver?.id || tgUser?.id || '';

  const loadMyMessages = useCallback(async () => {
    if (!initData || !sessionToken || !registered) return;
    if (cacheScope) {
      const cached = getCachedChatList(cacheScope);
      if (cached?.items?.length) {
        setMyMessages(prev => (prev.length === 0 ? cached.items : prev));
        if (cached.supportPresence) setSupportPresence(prev => prev || cached.supportPresence);
      }
    }
    setMsgLoading(prev => (myMessages.length === 0 ? true : prev));
    try {
      const res = await invokeApi('list_my_messages');
      const items = res.items || [];
      setMyMessages(items);
      setUnreadMessagesCount(Number(res.totalUnread || 0));
      if (res.supportPresence) setSupportPresence(res.supportPresence);
      if (cacheScope) setCachedChatList(cacheScope, items, { supportPresence: res.supportPresence || null });
    } catch { }
    finally {
      setMsgLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initData, sessionToken, registered, invokeApi, cacheScope]);

  const openThread = useCallback(async (msg, forceFull = false) => {
    setActiveThreadMsg(msg);
    setNewChatOpen(false);
    const cached = !forceFull ? getCachedThread(msg.id) : null;
    if (cached?.replies?.length) {
      setThreadReplies(cached.replies);
    } else {
      setThreadReplies([]);
    }
    // Si el ticket ya está resuelto y tiene resumen en caché, no gastar petición
    if (msg.status === 'resolved' && msg.resolution_summary && !forceFull) {
      purgeTicketCache(msg.id, cached?.replies || []).catch(() => { });
      return;
    }
    setThreadBusy(!cached?.replies?.length);
    try {
      const needFull = forceFull || !cached?.replies?.length ? true : await hasUncachedMedia(cached.replies);
      const after = (!needFull && cached?.lastCreatedAt) ? cached.lastCreatedAt : null;
      const res = await invokeApi('get_thread', { messageId: msg.id, ...(after ? { after } : {}) });
      if (res.message?.status === 'resolved') {
        setThreadReplies([]);
        setActiveThreadMsg(res.message);
        purgeTicketCache(msg.id, cached?.replies || []).catch(() => { });
      } else {
        const merged = after ? mergeThreadReplies(cached?.replies || [], res.replies || []) : (res.replies || []);
        setThreadReplies(merged);
        setCachedThread(msg.id, merged);
        if (res.message) setActiveThreadMsg(res.message);
      }
      if (res.supportPresence) setSupportPresence(res.supportPresence);
      setMyMessages(prev => prev.map(m => (m.id === msg.id ? { ...m, unread_count: 0 } : m)));
      setUnreadMessagesCount(prev => Math.max(0, prev - Number(msg.unread_count || 0)));
    } catch (e) {
      if (!cached?.replies?.length) toast.error(e.message || 'No se pudo cargar la conversación.');
    } finally {
      setThreadBusy(false);
    }
  }, [invokeApi]);

  // Carga inicial única al desbloquear + smart polling cada 45s SOLO en pestaña Mensajes visible
  useEffect(() => {
    if (!sessionToken || !registered) return;
    loadMyMessages();
  }, [sessionToken, registered, loadMyMessages]);

  useEffect(() => {
    if (!sessionToken || !registered || tab !== 'help' || activeThreadMsg?.id) return;
    const t = setInterval(() => {
      if (!document.hidden) loadMyMessages();
    }, 45000);
    return () => clearInterval(t);
  }, [sessionToken, registered, tab, activeThreadMsg?.id, loadMyMessages]);

  // Refresco incremental (delta "after") cada 20s SOLO si el hilo está abierto, visible y NO resuelto
  useEffect(() => {
    if (tab !== 'help' || !activeThreadMsg?.id || !sessionToken) return;
    if (activeThreadMsg.status === 'resolved') return;
    const syncDelta = async () => {
      if (document.hidden) return;
      try {
        const cached = getCachedThread(activeThreadMsg.id);
        const after = cached?.lastCreatedAt || null;
        const res = await invokeApi('get_thread', { messageId: activeThreadMsg.id, ...(after ? { after } : {}) });
        if (res.message?.status === 'resolved') {
          setThreadReplies([]);
          setActiveThreadMsg(res.message);
          purgeTicketCache(activeThreadMsg.id, cached?.replies || []).catch(() => { });
          return;
        }
        if (Array.isArray(res.replies) && res.replies.length > 0) {
          setThreadReplies(prev => {
            const merged = mergeThreadReplies(prev, res.replies);
            setCachedThread(activeThreadMsg.id, merged);
            return merged;
          });
        }
        if (res.message) {
          setActiveThreadMsg(prev => (
            prev &&
              prev.status === res.message.status &&
              prev.assigned_to_name === res.message.assigned_to_name &&
              prev.resolution_summary === res.message.resolution_summary
              ? prev
              : res.message
          ));
        }
        if (res.supportPresence) setSupportPresence(res.supportPresence);
      } catch { }
    };
    const t = setInterval(syncDelta, 20000);
    const onVis = () => { if (!document.hidden) syncDelta(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [tab, activeThreadMsg?.id, activeThreadMsg?.status, sessionToken, invokeApi]);

  const handleSendDriverText = async (textBody) => {
    if (!activeThreadMsg?.id) return;
    setThreadBusy(true);
    try {
      const res = await invokeApi('send_thread_reply', { messageId: activeThreadMsg.id, body: textBody });
      if (res.reply) {
        setThreadReplies(prev => {
          const next = mergeThreadReplies(prev, [res.reply]);
          setCachedThread(activeThreadMsg.id, next);
          return next;
        });
      }
    } finally {
      setThreadBusy(false);
    }
  };

  const handleSendDriverMedia = async ({ blob, mime, mediaType, durationSec, caption }) => {
    if (!activeThreadMsg?.id) return;
    setThreadBusy(true);
    try {
      const up = await invokeApi('create_media_upload', { messageId: activeThreadMsg.id, mime });
      await uploadBlobToSignedUrl(up.signedUrl, blob, up.mime);
      const res = await invokeApi('send_thread_reply', {
        messageId: activeThreadMsg.id,
        body: caption || '',
        media_type: mediaType,
        media_path: up.path,
        media_mime: up.mime,
        media_duration_sec: durationSec
      });
      if (res.reply) {
        setThreadReplies(prev => {
          const next = mergeThreadReplies(prev, [res.reply]);
          setCachedThread(activeThreadMsg.id, next);
          return next;
        });
      }
    } finally {
      setThreadBusy(false);
    }
  };

  const handleStartNewConversation = async ({ text = '', media = null }) => {
    setThreadBusy(true);
    try {
      let mediaPayload = {};
      if (media?.blob) {
        const up = await invokeApi('create_media_upload', { messageId: 'new', mime: media.mime });
        await uploadBlobToSignedUrl(up.signedUrl, media.blob, up.mime);
        mediaPayload = {
          media_type: media.mediaType,
          media_path: up.path,
          media_mime: up.mime,
          media_duration_sec: media.durationSec ?? null
        };
      }
      const res = await invokeApi('contact_supervisor', { note: text || media?.caption || '', ...mediaPayload });
      if (!res?.messageId) {
        throw new Error('No se pudo crear la conversación. Intenta de nuevo.');
      }
      toast.success(res.ticketCode ? `Enviado · Ticket ${res.ticketCode}` : 'Mensaje enviado a Supervisión.');
      setNewChatOpen(false);
      await loadMyMessages();
      await openThread({
        id: res.messageId,
        ticket_code: res.ticketCode || null,
        title: 'Consulta a Supervisión',
        message: text || media?.caption || '',
        created_at: new Date().toISOString(),
        unread_count: 0
      });
    } finally {
      setThreadBusy(false);
    }
  };

  const handlePickIncidentPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const { blob, mime } = await compressChatImage(file);
      if (incidentPhoto?.url) URL.revokeObjectURL(incidentPhoto.url);
      setIncidentPhoto({ url: URL.createObjectURL(blob), blob, mime });
    } catch (err) {
      toast.error(err.message || 'No se pudo procesar la foto.');
    }
  };

  const handleContactSupervisor = async () => {
    if (!helpNote.trim()) {
      toast.error('Escribe tu mensaje.');
      return;
    }
    haptic('medium');
    setBusy(true);
    try {
      await handleStartNewConversation({ text: helpNote.trim() });
      setHelpNote('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copyId = () => {
    const id = driver?.id || tgUser?.id || '';
    if (!id) return;
    navigator.clipboard.writeText(String(id));
    setCopiedId(true);
    haptic('light');
    toast.success('Telegram ID copiado');
    setTimeout(() => setCopiedId(false), 1800);
  };

  const fmtBs = (n) => `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const currentMeta = STATUS_META[driver?.status || 'descansando'] || STATUS_META.descansando;

  if (loading) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center gap-3 p-6 ${bg}`}>
        <Loader2 size={32} className="animate-spin text-blue-500" />
        <p className={`text-xs font-bold uppercase tracking-wider ${muted}`}>Cargando tu panel...</p>
      </div>
    );
  }

  // Puerta de seguridad: si el repartidor está registrado y no tiene sesión desbloqueada
  if (!errorMsg && authInfo?.registered && (!sessionToken || !authInfo?.hasPin)) {
    return (
      <DriverPinGate
        tg={tg}
        isDark={isDark}
        authInfo={authInfo}
        bioState={bioState}
        invokeRaw={invokeRaw}
        onUnlocked={handleUnlocked}
        onRefreshAuth={() => loadAuthStatus().catch(() => { })}
      />
    );
  }

  if (errorMsg) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center ${bg}`}>
        <div className={`border rounded-2xl p-6 max-w-sm space-y-3 ${card}`}>
          <div className="w-12 h-12 rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center mx-auto">
            <Bike size={26} />
          </div>
          <h1 className="font-black text-lg">App de Repartidor</h1>
          <p className={`text-xs leading-relaxed ${muted}`}>{errorMsg}</p>
          {initData && (
            <button onClick={() => loadBootstrap()} className="w-full py-2.5 rounded-xl bg-[#2F81F7] text-white text-xs font-bold">
              Reintentar
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-24 ${bg} font-sans`}>
      {/* Header fijo */}
      <header className={`sticky top-0 z-20 border-b px-4 py-3 flex items-center justify-between gap-2 backdrop-blur-md ${card}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${currentMeta.dot}`} />
            <h1 className="font-black text-sm truncate">
              {driver?.name || tgUser?.first_name || 'Repartidor'}
            </h1>
          </div>
          <p className={`text-[11px] truncate ${muted}`}>
            {agency?.name || 'AxonMarket Delivery'} · {driver?.driver_code || `ID ${tgUser?.id}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {registered && (
            <button
              type="button"
              onClick={handleManualLock}
              className={`p-2 rounded-xl border cursor-pointer ${sub}`}
              title="Bloquear panel"
            >
              <Lock size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={() => loadBootstrap()}
            className={`p-2 rounded-xl border cursor-pointer ${sub}`}
            title="Actualizar"
          >
            <RefreshCw size={15} className={busy ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>

      <main className="p-4 space-y-4 max-w-lg mx-auto">
        {!registered && (
          <div className="border border-amber-500/40 bg-amber-500/10 rounded-2xl p-4 text-xs space-y-1.5">
            <p className="font-black text-amber-500">Aún no estás registrado en la flota</p>
            <p className={muted}>
              Copia tu ID (<b>{tgUser?.id}</b>) en la pestaña <b>Perfil</b> o escribe <b>/registrar</b> en el bot para activarte.
            </p>
          </div>
        )}

        {/* TAB 1: INICIO */}
        {tab === 'home' && (
          <>
            {/* Tarjeta de acceso rápido a Perfil (reemplaza Iniciar Turno en Inicio) */}
            {registered && (
              <div className={`border rounded-2xl p-3.5 flex items-center justify-between gap-2.5 ${card}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
                    <User size={19} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-black text-sm truncate">{driver?.name || tgUser?.first_name || 'Mi Perfil'}</p>
                    <p className={`text-[11px] font-mono truncate ${muted}`}>
                      {driver?.driver_code || `ID ${tgUser?.id}`}
                      {driver?.moto ? ` · ${driver.moto}` : ''}
                      {driver?.placa ? ` · ${driver.placa}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { haptic('light'); setTab('profile'); }}
                  className="px-3.5 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <User size={13} />
                  <span>Perfil</span>
                </button>
              </div>
            )}

            {/* Acceso directo a Mis Finanzas Personales (arriba de Tu Estado Actual) */}
            {registered && (
              <button
                type="button"
                onClick={() => { haptic('light'); setTab('finance'); }}
                className="w-full border border-emerald-500/40 bg-emerald-500/10 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 text-left cursor-pointer active:scale-98"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/35 text-emerald-500 flex items-center justify-center shrink-0">
                    <Wallet size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-black text-sm text-emerald-500 truncate">Mis Finanzas Personales</p>
                    <p className={`text-[11px] truncate ${muted}`}>
                      Gastos (gasolina, aceite), ingresos extras, alcancía y balance semanal
                    </p>
                  </div>
                </div>
                <span className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0">
                  Abrir
                </span>
              </button>
            )}

            {/* Estado táctil grande */}
            <div className={`border rounded-2xl p-4 space-y-3 ${card}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-black uppercase tracking-wider ${muted}`}>Tu Estado Actual</span>
                <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${currentMeta.ring}`}>
                  {currentMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'disponible', label: 'Disponible', icon: Radio, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                  { id: 'ocupado', label: 'Ocupado', icon: Bike, activeCls: 'bg-amber-600 text-white border-amber-600' },
                  { id: 'descansando', label: 'Descanso', icon: Moon, activeCls: 'bg-slate-700 text-white border-slate-600' }
                ].map(({ id, label, icon: Icon, activeCls }) => {
                  const active = driver?.status === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={busy || !registered}
                      onClick={() => handleSetStatus(id)}
                      className={`py-3 px-2 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-bold cursor-pointer disabled:opacity-45 transition-all active:scale-95 ${active ? activeCls : sub
                        }`}
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Acceso compacto si hay viaje aceptado (el detalle vive dentro de Pedidos → Aceptado) */}
            {activeTrip ? (
              <button
                type="button"
                onClick={() => { haptic('light'); setOrdersSubTab('accepted'); setTab('orders'); }}
                className="w-full border border-emerald-500/40 bg-emerald-500/10 rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 text-xs cursor-pointer active:scale-98"
              >
                <div className="min-w-0 text-left">
                  <p className="font-black text-emerald-500 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <span className="truncate">Viaje activo #{activeTrip.order_id}</span>
                  </p>
                  <p className={`text-[11px] truncate ${muted}`}>
                    {activeTrip.delivery_telegram_status === 'picked_up'
                      ? `Paso 2 · Entrega a ${activeTrip.customer_name || 'Cliente'}`
                      : `Paso 1 · Retiro en ${activeTrip.pickup_store_name || 'Tienda'}`}
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] shrink-0">
                  Ver pedido
                </span>
              </button>
            ) : (
              <div className={`border border-dashed rounded-2xl p-4 text-center text-xs ${card} ${muted}`}>
                Sin viaje activo ahora mismo. Ve a la pestaña <b>Pedidos</b> para tomar una carrera disponible.
              </div>
            )}

            {/* Resumen del día */}
            <div className="grid grid-cols-2 gap-3">
              <div className={`border rounded-2xl p-3.5 ${card}`}>
                <span className={`text-[10px] font-bold uppercase ${muted}`}>Carreras Hoy</span>
                <p className="text-2xl font-black mt-0.5 tabular-nums">{todayStats.delivered}</p>
              </div>
              <div className={`border rounded-2xl p-3.5 ${card}`}>
                <span className={`text-[10px] font-bold uppercase ${muted}`}>Fletes Hoy</span>
                <p className="text-2xl font-black font-mono text-emerald-500 mt-0.5">${Number(todayStats.freightUsd || 0).toFixed(2)}</p>
                {todayStats.freightBs > 0 && <p className={`text-[10px] font-mono ${muted}`}>{fmtBs(todayStats.freightBs)}</p>}
              </div>
            </div>

            {/* Alerta compacta de mantenimiento si hay servicio próximo o vencido */}
            {maintAlert && (
              <button
                type="button"
                onClick={() => { haptic('light'); setStatsSubTab('stats'); setTab('history'); }}
                className={`w-full border rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold cursor-pointer ${maintAlert.status === 'urgent'
                    ? 'border-orange-500/40 bg-orange-500/15 text-orange-500'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-500'
                  }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Wrench size={15} className="shrink-0" />
                  <span className="truncate">
                    {maintAlert.remainingKm > 0
                      ? `Faltan ${maintAlert.remainingKm} km: ${maintAlert.label}`
                      : `${maintAlert.label} vencido (${Math.abs(maintAlert.remainingKm)} km)`}
                  </span>
                </span>
                <span className="text-[10px] underline shrink-0">Ver</span>
              </button>
            )}

            {/* Botón de emergencia Falla / Accidente */}
            <button
              type="button"
              onClick={() => { haptic('heavy'); setIncidentOpen(true); }}
              className="w-full py-3.5 rounded-2xl border border-orange-500/40 bg-orange-500/15 text-orange-500 font-black text-sm flex items-center justify-center gap-2 active:scale-98 cursor-pointer"
            >
              <ShieldAlert size={18} />
              <span>Reportar Falla / Accidente</span>
            </button>
          </>
        )}

        {/* PANTALLA DEDICADA: MIS FINANZAS PERSONALES (4 sub-módulos) */}
        {tab === 'finance' && (
          <DriverFinanceHubView
            isDark={isDark}
            driverId={driver?.id || tgUser?.id || ''}
            bcvRateInitial={Number(agency?.bcv_usd || 0)}
            invokeApi={invokeApi}
            onBack={() => setTab('home')}
          />
        )}

        {/* TAB 2: ESTADÍSTICAS (Resumen & Moto | Gastos | Entregas) */}
        {tab === 'history' && (
          <div className="space-y-3">
            <div className={`border rounded-2xl p-1 grid grid-cols-3 gap-1 ${card}`}>
              <button
                type="button"
                onClick={() => setStatsSubTab('stats')}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1 ${statsSubTab === 'stats' ? 'bg-[#2F81F7] text-white' : muted
                  }`}
              >
                <BarChart3 size={13} /> Resumen
              </button>
              <button
                type="button"
                onClick={() => setStatsSubTab('expenses')}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1 ${statsSubTab === 'expenses' ? 'bg-orange-600 text-white' : muted
                  }`}
              >
                <Wallet size={13} /> Gastos
              </button>
              <button
                type="button"
                onClick={() => setStatsSubTab('history')}
                className={`py-2 px-1 rounded-xl text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1 ${statsSubTab === 'history' ? 'bg-[#2F81F7] text-white' : muted
                  }`}
              >
                <Calendar size={13} /> Entregas
              </button>
            </div>

            {statsSubTab === 'stats' ? (
              <DriverStatsView
                isDark={isDark}
                driverId={driver?.id || tgUser?.id || ''}
                invokeApi={invokeApi}
                onMaintenanceAlert={setMaintAlert}
                shiftInfo={shiftInfo}
                onShiftToggle={handleShiftToggle}
                shiftBusy={shiftBusy}
              />
            ) : statsSubTab === 'expenses' ? (
              <DriverExpensesView
                isDark={isDark}
                driverId={driver?.id || tgUser?.id || ''}
                bcvRate={Number(agency?.bcv_usd || 0)}
                todayFreightUsd={Number(todayStats?.freightUsd || 0)}
                todayDelivered={Number(todayStats?.delivered || 0)}
                driverPct={70}
              />
            ) : (
              <>
                <div className={`border rounded-2xl p-1.5 grid grid-cols-3 gap-1 ${card}`}>
                  {[
                    { id: 'today', label: 'Hoy' },
                    { id: '7d', label: '7 Días' },
                    { id: 'month', label: 'Este Mes' }
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setHistPeriod(p.id)}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${histPeriod === p.id ? 'bg-[#2F81F7] text-white' : muted}`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className={`border rounded-2xl p-3.5 flex items-center justify-between text-xs ${card}`}>
                  <span className={muted}><b>{histItems.length}</b> entregas realizadas</span>
                  <span className="font-mono font-black text-emerald-500 text-sm">${histTotalUsd.toFixed(2)} USD</span>
                </div>

                {histLoading ? (
                  <div className="py-10 text-center"><Loader2 size={24} className="animate-spin mx-auto text-blue-500" /></div>
                ) : histItems.length === 0 ? (
                  <div className={`border rounded-2xl p-8 text-center text-xs ${card} ${muted}`}>
                    Sin carreras completadas en este período.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {histItems.map(it => (
                      <div key={it.id} className={`border rounded-xl p-3 flex items-center justify-between gap-2 text-xs ${card}`}>
                        <div className="min-w-0">
                          <p className="font-bold truncate">#{it.id} · {it.store}</p>
                          <p className={`text-[11px] truncate ${muted}`}>
                            {new Date(it.date).toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                            {it.distanceKm ? ` · ${it.distanceEstimated ? '~' : ''}${it.distanceKm} km` : ''}
                            {it.address ? ` · ${it.address}` : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="font-black text-emerald-500">${it.feeUsd.toFixed(2)}</div>
                          {it.feeBs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(it.feeBs)}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 3: PEDIDOS (En cola | Aceptado — todo ordenado en la misma ventana) */}
        {tab === 'orders' && (
          <div className="space-y-3">
            {/* Selector En cola / Aceptado */}
            <div className={`border rounded-2xl p-1 grid grid-cols-2 gap-1 ${card}`}>
              <button
                type="button"
                onClick={() => { haptic('light'); setOrdersSubTab('queue'); loadPendingOrders(); }}
                className={`py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                  ordersSubTab === 'queue' ? 'bg-[#2F81F7] text-white' : muted
                }`}
              >
                <Package size={14} />
                <span>En cola ({pendingOrders.length})</span>
              </button>
              <button
                type="button"
                onClick={() => { haptic('light'); setOrdersSubTab('accepted'); }}
                className={`py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 ${
                  ordersSubTab === 'accepted' ? 'bg-emerald-600 text-white' : muted
                }`}
              >
                <CheckCircle2 size={14} />
                <span>Aceptado ({activeTrip ? 1 : 0})</span>
              </button>
            </div>

            {ordersSubTab === 'accepted' ? (
              activeTrip ? (
                <DriverActiveTripCard
                  trip={activeTrip}
                  isDark={isDark}
                  busy={busy}
                  liveTracking={liveTracking}
                  lastPingAt={lastPingAt}
                  gpsError={gpsError}
                  nowTick={nowTick}
                  onToggleLiveTracking={() => { haptic('medium'); setLiveTracking(v => !v); }}
                  onConfirmPickup={handleConfirmPickup}
                  onCompleteTrip={handleCompleteTrip}
                  haptic={haptic}
                />
              ) : (
                <div className={`border border-dashed rounded-2xl p-8 text-center space-y-2 text-xs ${card}`}>
                  <CheckCircle2 size={28} className={`mx-auto ${muted}`} />
                  <p className="font-bold">Sin viaje aceptado en curso</p>
                  <p className={muted}>Cuando aceptes un pedido aparecerá aquí con el Código de Retiro y el PIN de Entrega.</p>
                  <button
                    type="button"
                    onClick={() => { haptic('light'); setOrdersSubTab('queue'); }}
                    className="mt-1 px-4 py-2 rounded-xl bg-[#2F81F7] text-white font-bold text-xs cursor-pointer"
                  >
                    Ver viajes en cola ({pendingOrders.length})
                  </button>
                </div>
              )
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-black text-sm flex items-center gap-1.5">
                      <Package size={16} className="text-blue-500" /> Viajes en cola ({pendingOrders.length})
                    </h2>
                    <p className={`text-[11px] ${muted}`}>Toma un viaje con todos los detalles del paquete.</p>
                  </div>
                  <button
                    type="button"
                    onClick={loadPendingOrders}
                    className={`p-2 rounded-xl border cursor-pointer shrink-0 ${card}`}
                    title="Actualizar pedidos"
                  >
                    <RefreshCw size={14} className={pendingLoading ? 'animate-spin' : ''} />
                  </button>
                </div>

                {activeTrip && pendingOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { haptic('light'); setOrdersSubTab('accepted'); }}
                    className="w-full text-[11px] text-center px-3 py-2 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-500 font-bold cursor-pointer"
                  >
                    Tienes el viaje #{activeTrip.order_id} aceptado. Tócalo para abrirlo y finalizarlo.
                  </button>
                )}

                {pendingBlockedReason === 'banned' ? (
                  <div className="border border-orange-500/40 bg-orange-500/10 rounded-2xl p-6 text-center space-y-2 text-xs">
                    <ShieldAlert size={28} className="mx-auto text-orange-500" />
                    <p className="font-black text-orange-500">Cuenta suspendida temporalmente</p>
                    <p className={muted}>Comunícate con tu agencia desde la pestaña Mensajes.</p>
                  </div>
                ) : driver?.status !== 'disponible' || pendingBlockedReason === 'status' ? (
                  <div className={`border border-amber-500/40 bg-amber-500/10 rounded-2xl p-6 text-center space-y-3 text-xs`}>
                    <Moon size={28} className="mx-auto text-amber-500" />
                    <div className="space-y-1">
                      <p className="font-black text-amber-500">
                        Estás en modo {STATUS_META[driver?.status || 'descansando']?.label || 'No disponible'}
                      </p>
                      <p className={muted}>
                        No recibirás pedidos mientras estés en <b>Ocupado</b>, <b>Descansando</b> o <b>Falla/Accidente</b>.
                      </p>
                    </div>
                    {!activeTrip && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSetStatus('disponible')}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                      >
                        🟢 Ponerme Disponible
                      </button>
                    )}
                  </div>
                ) : pendingLoading && pendingOrders.length === 0 ? (
                  <div className="py-12 text-center"><Loader2 size={24} className="animate-spin mx-auto text-blue-500" /></div>
                ) : pendingOrders.length === 0 ? (
                  <div className={`border border-dashed rounded-2xl p-8 text-center space-y-1.5 text-xs ${card}`}>
                    <Package size={28} className={`mx-auto ${muted}`} />
                    <p className="font-bold">Sin viajes en cola para tu zona ahora</p>
                    <p className={muted}>Estás <b>Disponible</b>. Los pedidos cercanos a tu base o por turno equitativo aparecerán aquí al instante.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingOrders.map(po => (
                  <div key={po.order_id} className={`border border-blue-500/35 rounded-2xl p-4 space-y-3 text-xs ${card}`}>
                    {/* Badges inteligentes: Base cercana + Turno equitativo + Ola */}
                    {po.dispatch && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {po.dispatch.isYourTurn && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[10px] font-black">
                            ⚖️ Turno equitativo
                          </span>
                        )}
                        {po.dispatch.baseName && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-500 text-[10px] font-bold">
                            📍 {po.dispatch.baseName}{po.dispatch.distFromBaseKm !== null && po.dispatch.distFromBaseKm !== undefined ? ` · ${po.dispatch.distFromBaseKm} km` : ''}
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${sub} ${muted}`}>
                          Ola {po.dispatch.wave}
                        </span>
                      </div>
                    )}
                    {/* Encabezado: #Pedido + Pago */}
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-inherit">
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-blue-500">
                          🚨 Nuevo Viaje Disponible
                        </span>
                        <p className="font-black text-sm font-mono mt-0.5">Pedido #{po.order_id}</p>
                        {po.distanceKm > 0 && (
                          <p className={`text-[11px] font-mono ${muted}`}>
                            Distancia: {po.distanceEstimated ? '~' : ''}{po.distanceKm} km
                          </p>
                        )}
                      </div>
                      <div className="text-right font-mono shrink-0 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-2.5 py-1.5">
                        <div className="text-[9px] uppercase font-bold text-emerald-500">Pago Delivery</div>
                        <div className="text-base font-black text-emerald-500">${Number(po.feeUsd || 0).toFixed(2)}</div>
                        {po.feeBs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(po.feeBs)}</div>}
                      </div>
                    </div>

                    {/* Paso 1: Recogida en tienda */}
                    <div className={`border rounded-xl p-2.5 space-y-1.5 ${sub}`}>
                      <p className="text-[10px] font-black uppercase tracking-wider text-blue-500">
                        🏪 Paso 1 · Recogida en Tienda
                      </p>
                      <p className="font-black text-sm">{po.store}</p>
                      <p className={muted}>{po.pickupAddress || 'Por confirmar'}</p>
                      {po.pickupGpsUrl && (
                        <a
                          href={po.pickupGpsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`mt-1 py-1.5 px-2.5 rounded-lg border font-bold inline-flex items-center gap-1 text-[11px] ${card}`}
                        >
                          <MapPin size={12} className="text-blue-500" /> GPS Tienda
                        </a>
                      )}
                    </div>

                    {/* Paso 2: Entrega al cliente */}
                    <div className={`border rounded-xl p-2.5 space-y-1.5 ${sub}`}>
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-500">
                        🏠 Paso 2 · Entrega al Cliente
                      </p>
                      <p className="font-black text-sm">{po.customer}</p>
                      <p className={muted}>{po.deliveryZone || po.address || 'Por confirmar'}</p>
                      {po.customerMapsUrl && (
                        <a
                          href={po.customerMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`mt-1 py-1.5 px-2.5 rounded-lg border font-bold inline-flex items-center gap-1 text-[11px] ${card}`}
                        >
                          <Navigation size={12} className="text-amber-500" /> GPS Cliente
                        </a>
                      )}
                    </div>

                    {/* Detalles del paquete */}
                    <div className={`border rounded-xl p-2.5 space-y-1.5 ${sub}`}>
                      <p className="text-[10px] font-black uppercase tracking-wider">
                        📦 Detalles del Paquete
                      </p>
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className={`px-2 py-0.5 rounded-md border font-bold ${card}`}>
                          {po.packageType || 'Paquete E-commerce'}
                        </span>
                        {po.weight && (
                          <span className={`px-2 py-0.5 rounded-md border font-mono font-bold ${card}`}>
                            ⚖️ {po.weight} kg
                          </span>
                        )}
                        {po.quantity && (
                          <span className={`px-2 py-0.5 rounded-md border font-mono font-bold ${card}`}>
                            🔢 {po.quantity} uds
                          </span>
                        )}
                      </div>
                      <p className={`font-mono text-[11px] whitespace-pre-wrap ${isDark ? 'text-[#E6EDF3]' : 'text-[#1F2328]'}`}>
                        {po.productList || 'Artículos de la tienda'}
                      </p>
                    </div>

                    <p className={`text-[10px] italic text-center ${muted}`}>
                      ⚠️ Al presionar "Aceptar Viaje" recibirás el Código de Retiro en Tienda y el PIN Secreto del Cliente.
                    </p>

                    <div className="grid grid-cols-12 gap-2">
                      <button
                        type="button"
                        disabled={Boolean(acceptingId) || Boolean(rejectingId)}
                        onClick={() => handleRejectPending(po.order_id)}
                        className={`col-span-4 py-3 rounded-xl border font-bold text-xs cursor-pointer disabled:opacity-45 active:scale-98 flex items-center justify-center gap-1 ${sub} ${muted} hover:border-orange-500/50 hover:text-orange-500`}
                      >
                        <X size={14} />
                        <span>{rejectingId === po.order_id ? '...' : 'Rechazar'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(acceptingId) || Boolean(rejectingId) || Boolean(activeTrip)}
                        onClick={() => handleAcceptPending(po.order_id)}
                        className="col-span-8 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs cursor-pointer disabled:opacity-45 active:scale-98"
                      >
                        {acceptingId === po.order_id
                          ? 'Aceptando viaje...'
                          : activeTrip
                            ? 'Finaliza tu viaje activo'
                            : '🚗 Aceptar Viaje'}
                      </button>
                    </div>
                  </div>
                ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 3: PERFIL & MI ID */}
        {tab === 'profile' && (
          <div className="space-y-4">
            <div className={`border rounded-2xl p-4 space-y-2 ${card}`}>
              <span className={`text-[10px] font-bold uppercase tracking-wider ${muted}`}>🆔 Mi Telegram User ID</span>
              <div className="flex items-center justify-between gap-2">
                <code className="text-lg font-black font-mono text-blue-500">{driver?.id || tgUser?.id}</code>
                <button
                  type="button"
                  onClick={copyId}
                  className="px-3 py-1.5 rounded-xl bg-[#2F81F7] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedId ? 'Copiado' : 'Copiar ID'}</span>
                </button>
              </div>
            </div>

            {driver && (
              <form onSubmit={handleSaveProfile} className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
                <h2 className="font-black text-sm">Mis Datos</h2>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className={`block text-[10px] uppercase ${muted}`}>Código</span>
                    <p className="font-mono font-bold">{driver.driver_code || '—'}</p>
                  </div>
                  <div>
                    <span className={`block text-[10px] uppercase ${muted}`}>Cédula</span>
                    <p className="font-mono font-bold">{driver.cedula || '—'}</p>
                  </div>
                </div>
                <label className="block">
                  <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Teléfono / WhatsApp</span>
                  <input type="text" value={profileForm.telefono} onChange={e => setProfileForm(p => ({ ...p, telefono: e.target.value }))} className={`w-full px-3 py-2 rounded-xl border font-mono ${input}`} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Vehículo</span>
                    <input type="text" value={profileForm.moto} onChange={e => setProfileForm(p => ({ ...p, moto: e.target.value }))} className={`w-full px-3 py-2 rounded-xl border ${input}`} />
                  </label>
                  <label className="block">
                    <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>Placa</span>
                    <input type="text" value={profileForm.placa} onChange={e => setProfileForm(p => ({ ...p, placa: e.target.value }))} className={`w-full px-3 py-2 rounded-xl border font-mono uppercase ${input}`} />
                  </label>
                </div>
                <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50">
                  Guardar mis datos
                </button>
              </form>
            )}

            {driver && (
              <div className={`border rounded-2xl p-4 space-y-3 text-xs ${card}`}>
                <div className="flex items-center justify-between">
                  <h2 className="font-black text-sm flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-blue-500" /> Seguridad de Acceso
                  </h2>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sub}`}>
                    PIN {authInfo?.pinLength || 4} dígitos
                  </span>
                </div>

                {!isDesktop && bioState?.supported ? (
                  <div className={`border rounded-xl p-3 flex items-center justify-between gap-2 ${sub}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Fingerprint size={18} className={authInfo?.bioEnabled ? 'text-emerald-500' : muted} />
                      <div className="min-w-0">
                        <p className="font-bold">Huella / Face ID</p>
                        <p className={`text-[10px] ${muted}`}>
                          {authInfo?.bioEnabled ? 'Activo en este teléfono' : 'Desbloqueo rápido con biometría'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleToggleBio}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50 ${authInfo?.bioEnabled ? 'bg-slate-700 text-white' : 'bg-emerald-600 text-white'
                        }`}
                    >
                      {authInfo?.bioEnabled ? 'Desactivar' : 'Activar'}
                    </button>
                  </div>
                ) : (
                  <p className={`text-[11px] ${muted}`}>
                    {isDesktop
                      ? 'En computadora el acceso siempre exige tu PIN personal.'
                      : 'Este teléfono no reporta biometría disponible en Telegram. Tu cuenta sigue protegida con PIN.'}
                  </p>
                )}

                {!pinPanelOpen ? (
                  <button
                    type="button"
                    onClick={() => setPinPanelOpen(true)}
                    className={`w-full py-2.5 rounded-xl border font-bold cursor-pointer ${sub}`}
                  >
                    Cambiar mi PIN
                  </button>
                ) : (
                  <form onSubmit={handleChangePin} className={`border rounded-xl p-3 space-y-2.5 ${sub}`}>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      placeholder="PIN actual"
                      value={pinForm.currentPin}
                      onChange={e => setPinForm(p => ({ ...p, currentPin: e.target.value.replace(/\D/g, '') }))}
                      className={`w-full px-3 py-2 rounded-xl border font-mono text-center tracking-[0.35em] ${input}`}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="Nuevo (4 o 6)"
                        value={pinForm.newPin}
                        onChange={e => setPinForm(p => ({ ...p, newPin: e.target.value.replace(/\D/g, '') }))}
                        className={`w-full px-3 py-2 rounded-xl border font-mono text-center tracking-[0.2em] ${input}`}
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="Confirmar"
                        value={pinForm.confirmPin}
                        onChange={e => setPinForm(p => ({ ...p, confirmPin: e.target.value.replace(/\D/g, '') }))}
                        className={`w-full px-3 py-2 rounded-xl border font-mono text-center tracking-[0.2em] ${input}`}
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => { setPinPanelOpen(false); setPinForm({ currentPin: '', newPin: '', confirmPin: '' }); }}
                        className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer ${card}`}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 py-2 rounded-xl bg-[#2F81F7] text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        Guardar PIN
                      </button>
                    </div>
                  </form>
                )}

                {/* Recuperación de PIN con Google Authenticator */}
                <div className={`border rounded-xl p-3 space-y-2.5 ${sub}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <KeyRound size={17} className={authInfo?.totpEnabled ? 'text-emerald-500' : 'text-blue-500'} />
                      <div className="min-w-0">
                        <p className="font-bold">Google Authenticator</p>
                        <p className={`text-[10px] ${muted}`}>
                          {authInfo?.totpEnabled
                            ? 'Activo · úsalo si olvidas tu PIN'
                            : 'Recupera tu PIN sin esperar al supervisor'}
                        </p>
                      </div>
                    </div>
                    {authInfo?.totpEnabled ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[10px] font-bold shrink-0">
                        Activo
                      </span>
                    ) : null}
                  </div>

                  {authInfo?.totpEnabled ? (
                    !totpDisableOpen ? (
                      <button
                        type="button"
                        onClick={() => setTotpDisableOpen(true)}
                        className={`w-full py-2 rounded-lg border text-[11px] font-bold cursor-pointer ${card} ${muted}`}
                      >
                        Desactivar Google Authenticator
                      </button>
                    ) : (
                      <form onSubmit={handleDisableTotp} className="space-y-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          placeholder="PIN actual o código 6 dígitos"
                          value={totpDisableInput}
                          onChange={e => setTotpDisableInput(e.target.value.replace(/\D/g, ''))}
                          className={`w-full px-3 py-2 rounded-xl border font-mono text-center tracking-[0.25em] ${input}`}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => { setTotpDisableOpen(false); setTotpDisableInput(''); }} className={`py-2 rounded-lg border font-bold text-[11px] cursor-pointer ${card}`}>
                            Cancelar
                          </button>
                          <button type="submit" disabled={busy} className="py-2 rounded-lg bg-orange-600 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50">
                            Confirmar
                          </button>
                        </div>
                      </form>
                    )
                  ) : totpSetup ? (
                    <form onSubmit={handleConfirmTotpSetup} className="space-y-3">
                      <p className={`text-[11px] leading-relaxed ${muted}`}>
                        1. Escanea este QR en <b>Google Authenticator</b> (o copia la clave manual si estás en el mismo teléfono).
                      </p>
                      <div className="bg-white p-3 rounded-2xl w-fit mx-auto shadow-xs">
                        <QRCodeSVG value={totpSetup.otpauthUrl} size={158} />
                      </div>
                      <div className={`border rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 ${card}`}>
                        <code className="text-[11px] font-mono font-bold truncate tracking-wider">
                          {totpSetup.secret}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              navigator.clipboard.writeText(totpSetup.secret);
                              setTotpCopied(true);
                              toast.success('Clave copiada');
                              setTimeout(() => setTotpCopied(false), 1800);
                            } catch {}
                          }}
                          className="px-2 py-1 rounded-lg bg-[#2F81F7] text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {totpCopied ? <Check size={11} /> : <Copy size={11} />}
                          <span>{totpCopied ? 'Copiada' : 'Copiar'}</span>
                        </button>
                      </div>
                      <label className="block">
                        <span className={`block text-[10px] font-bold uppercase mb-1 ${muted}`}>
                          2. Ingresa el código de 6 dígitos
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          placeholder="000000"
                          value={totpVerifyCode}
                          onChange={e => setTotpVerifyCode(e.target.value.replace(/\D/g, ''))}
                          className={`w-full px-3 py-2.5 rounded-xl border font-mono text-center text-base font-black tracking-[0.4em] ${input}`}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => { setTotpSetup(null); setTotpVerifyCode(''); }}
                          className={`py-2 rounded-xl border font-bold cursor-pointer ${card}`}
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {busy ? 'Validando...' : 'Activar'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleStartTotpSetup}
                      className="w-full py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      Configurar Google Authenticator
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: MENSAJES (Chat interno 100% en la App con fotos, audios y presencia en vivo) */}
        {tab === 'help' && (() => {
          const pAssignedName = activeThreadMsg?.assigned_to_name || supportPresence?.assignedToName || null;
          const pAssignedOnline = Boolean(supportPresence?.assignedOnline);
          const pAnyOnline = Boolean(supportPresence?.anyOnline);
          const presenceDot = pAssignedName
            ? (pAssignedOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500')
            : (pAnyOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400');
          const presenceText = pAssignedName
            ? (pAssignedOnline ? `En línea · Te atiende ${pAssignedName}` : `Te atiende ${pAssignedName} · ausente ahora`)
            : (pAnyOnline ? `Central en línea · ${supportPresence?.onlineName || 'Supervisión'} disponible` : 'Sin supervisión en línea · deja tu mensaje');

          return (
            <div className="space-y-3">
              {/* Banner de presencia en vivo */}
              <div className={`border rounded-2xl px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold ${card}`}>
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${presenceDot}`} />
                <span className="truncate">{presenceText}</span>
              </div>

              {activeThreadMsg ? (
                <div className="space-y-3">
                  <div className={`border rounded-2xl p-3 flex items-center justify-between gap-2 ${card}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => { setActiveThreadMsg(null); setThreadReplies([]); loadMyMessages(); }}
                        className={`p-1.5 rounded-xl border cursor-pointer shrink-0 ${sub}`}
                      >
                        <ArrowLeft size={16} />
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-black text-xs truncate">{activeThreadMsg.title || 'Conversación'}</p>
                          <button
                            type="button"
                            onClick={() => {
                              const code = getDisplayTicketCode(activeThreadMsg);
                              navigator.clipboard.writeText(code);
                              toast.success(`Ticket ${code} copiado`);
                            }}
                            className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border text-blue-500 cursor-pointer ${sub}`}
                          >
                            {getDisplayTicketCode(activeThreadMsg)}
                          </button>
                        </div>
                        <p className={`text-[10px] ${muted}`}>
                          {activeThreadMsg.status === 'resolved'
                            ? 'Ticket cerrado · conversación finalizada'
                            : activeThreadMsg.assigned_to_name
                              ? `Atendido por ${activeThreadMsg.assigned_to_name}`
                              : 'Esperando que Supervisión tome tu caso'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openThread(activeThreadMsg, true)}
                      className={`p-1.5 rounded-xl border cursor-pointer shrink-0 ${sub}`}
                      title="Actualizar chat"
                    >
                      <RefreshCw size={14} className={threadBusy ? 'animate-spin' : ''} />
                    </button>
                  </div>

                  {activeThreadMsg.resolution_summary && (
                    <div className="border border-emerald-500/30 bg-emerald-500/10 rounded-2xl p-3 text-[11px] whitespace-pre-wrap leading-relaxed">
                      {activeThreadMsg.resolution_summary}
                    </div>
                  )}

                  <div className={`border rounded-2xl p-3 ${card}`}>
                    <DriverChatThread
                      replies={threadReplies}
                      viewerRole="driver"
                      isDark={isDark}
                      initialMessage={activeThreadMsg}
                      onRequestFreshUrls={async (mp) => {
                        try {
                          const res = await invokeApi('get_thread', { messageId: activeThreadMsg.id });
                          const list = Array.isArray(res.replies) ? res.replies : [];
                          setThreadReplies(list);
                          setCachedThread(activeThreadMsg.id, list);
                          return list.find(r => r.media_path === mp)?.media_url || '';
                        } catch {
                          return '';
                        }
                      }}
                    />
                  </div>

                  {activeThreadMsg.status === 'resolved' ? (
                    <div className={`border rounded-2xl p-3 text-center text-[11px] font-semibold ${sub} ${muted}`}>
                      Ticket cerrado · esta conversación ha finalizado.
                    </div>
                  ) : (
                    <DriverChatComposer
                      isDark={isDark}
                      busy={threadBusy}
                      placeholder="Escribe a tu supervisor..."
                      onSendText={handleSendDriverText}
                      onSendMedia={handleSendDriverMedia}
                    />
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-black text-sm">Mensajes con Supervisión</h2>
                      <p className={`text-[11px] ${muted}`}>Soporte directo con tu agencia.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewChatOpen(v => !v)}
                      className="px-3 py-2 rounded-xl bg-[#2F81F7] text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus size={14} /> Nuevo
                    </button>
                  </div>

                  {/* Pestañas Activos vs Tickets Resueltos */}
                  <div className={`border rounded-2xl p-1 grid grid-cols-2 gap-1 ${card}`}>
                    <button
                      type="button"
                      onClick={() => setMsgTab('active')}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${msgTab === 'active' ? 'bg-[#2F81F7] text-white' : muted
                        }`}
                    >
                      Activos ({myMessages.filter(m => m.status !== 'resolved').length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMsgTab('resolved')}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${msgTab === 'resolved' ? 'bg-emerald-600 text-white' : muted
                        }`}
                    >
                      Tickets Resueltos ({myMessages.filter(m => m.status === 'resolved').length})
                    </button>
                  </div>

                  {newChatOpen && (
                    <div className={`border rounded-2xl p-3 space-y-2 ${card}`}>
                      <p className="text-xs font-bold">Nueva consulta (texto, foto o nota de voz)</p>
                      <DriverChatComposer
                        isDark={isDark}
                        busy={threadBusy}
                        placeholder="Escribe en qué necesitas ayuda..."
                        onSendText={(txt) => handleStartNewConversation({ text: txt })}
                        onSendMedia={(m) => handleStartNewConversation({ text: m.caption || '', media: m })}
                      />
                    </div>
                  )}

                  {msgLoading ? (
                    <div className="py-10 text-center"><Loader2 size={22} className="animate-spin mx-auto text-blue-500" /></div>
                  ) : (() => {
                    const visibleList = myMessages.filter(m => (msgTab === 'resolved' ? m.status === 'resolved' : m.status !== 'resolved'));
                    if (visibleList.length === 0) {
                      return (
                        <div className={`border border-dashed rounded-2xl p-8 text-center space-y-2 text-xs ${card}`}>
                          <MessageSquare size={26} className={`mx-auto ${muted}`} />
                          <p className="font-bold">
                            {msgTab === 'resolved' ? 'Aún no tienes tickets resueltos' : 'Sin conversaciones activas'}
                          </p>
                          <p className={muted}>
                            {msgTab === 'resolved'
                              ? 'Cuando Supervisión cierre una consulta, aparecerá aquí.'
                              : <>Pulsa <b>+ Nuevo</b> para escribir, mandar una foto o grabar una nota de voz a tu supervisor.</>}
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-2">
                        {visibleList.map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => openThread(m)}
                            className={`w-full text-left border rounded-2xl p-3.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${card}`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border text-blue-500 shrink-0 ${sub}`}>
                                  {getDisplayTicketCode(m)}
                                </span>
                                <span className="font-bold text-xs truncate">{m.title || 'Consulta'}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${m.status === 'resolved' ? 'bg-emerald-500/15 text-emerald-500' : m.status === 'in_progress' ? 'bg-blue-500/15 text-blue-500' : 'bg-amber-500/15 text-amber-500'
                                  }`}>
                                  {m.status === 'resolved' ? 'Resuelto' : m.status === 'in_progress' ? 'En atención' : 'Pendiente'}
                                </span>
                              </div>
                              <p className={`text-[11px] truncate ${muted}`}>
                                {m.last_reply_preview || m.message}
                              </p>
                            </div>
                            {Number(m.unread_count) > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black shrink-0">
                                {m.unread_count}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    );
                  })()}

                  {tg && (
                    <button
                      type="button"
                      onClick={() => tg.close()}
                      className={`w-full py-2.5 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}
                    >
                      Cerrar Panel
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })()}
      </main>

      {/* Modal Falla / Accidente */}
      {incidentOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
          <form onSubmit={handleReportIncident} className={`w-full max-w-md border rounded-2xl p-5 space-y-3 ${card}`}>
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-orange-500 flex items-center gap-2">
                <AlertTriangle size={18} /> Reportar Falla / Accidente
              </h3>
              <button type="button" onClick={() => setIncidentOpen(false)} className={`p-1 rounded-lg ${muted}`}>
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {INCIDENT_REASONS.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setIncidentReason(r)}
                  className={`py-2 px-2.5 rounded-xl border font-bold text-left cursor-pointer ${incidentReason === r ? 'bg-orange-600 text-white border-orange-600' : sub}`}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              placeholder="Detalle adicional (opcional)..."
              value={incidentNote}
              onChange={e => setIncidentNote(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs ${input}`}
            />
            <div className="flex items-center justify-between gap-2">
              <label className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}>
                <Camera size={14} className="text-blue-500" />
                <span>{incidentPhoto ? 'Cambiar foto' : 'Adjuntar foto (opc.)'}</span>
                <input type="file" accept="image/*" onChange={handlePickIncidentPhoto} className="hidden" />
              </label>
              {incidentPhoto && (
                <div className="relative shrink-0">
                  <img src={incidentPhoto.url} alt="Evidencia" className="h-10 w-10 rounded-lg object-cover border border-orange-500/40" />
                  <button
                    type="button"
                    onClick={() => { URL.revokeObjectURL(incidentPhoto.url); setIncidentPhoto(null); }}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center"
                  >
                    <X size={10} />
                  </button>
                </div>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={includeGps} onChange={e => setIncludeGps(e.target.checked)} className="accent-orange-600 w-4 h-4" />
              <span>Adjuntar mi ubicación GPS actual</span>
            </label>
            <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-orange-600 text-white text-xs font-black uppercase cursor-pointer disabled:opacity-50">
              {busy ? 'Enviando alerta...' : 'Enviar Alerta Urgente'}
            </button>
          </form>
        </div>
      )}

      {/* Bottom Navigation */}
      <nav className={`fixed bottom-0 left-0 right-0 z-30 border-t px-2 py-2 grid grid-cols-4 gap-1 backdrop-blur-md ${card}`}>
        {[
          { id: 'home', label: 'Inicio', icon: Bike },
          { id: 'history', label: 'Estadísticas', icon: BarChart3 },
          { id: 'orders', label: 'Pedidos', icon: Package, badge: pendingOrders.length },
          { id: 'help', label: 'Mensajes', icon: MessageSquare, badge: unreadMessagesCount }
        ].map(({ id, label, icon: Icon, badge }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => { haptic('light'); setTab(id); if (id === 'help') loadMyMessages(); }}
              className={`relative py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer transition-colors ${active ? 'text-[#2F81F7]' : muted
                }`}
            >
              <Icon size={19} />
              <span>{label}</span>
              {badge > 0 && (
                <span className="absolute top-1 right-4 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center">
                  {badge > 9 ? '9+' : badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
