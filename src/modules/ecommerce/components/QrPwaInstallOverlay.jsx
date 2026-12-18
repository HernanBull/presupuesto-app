import React, { useState, useEffect, useRef } from 'react';
import { Download, Smartphone, Share, PlusSquare, CheckCircle2, ShoppingBag, Loader2, ExternalLink } from 'lucide-react';

export default function QrPwaInstallOverlay({ isOpen, storeName, storeSlug, onContinueToAuth }) {
  const [deferredPrompt, setDeferredPrompt] = useState(() => (typeof window !== 'undefined' ? window.deferredPwaPrompt || null : null));
  const [isIos, setIsIos] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState(0);
  const [installStage, setInstallStage] = useState('');
  const [installedOk, setInstalledOk] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);
  const waitTimerRef = useRef(null);
  const pollInstalledRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = window.navigator.userAgent || '';
    const iosDevice = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    setIsIos(iosDevice);

    if (window.deferredPwaPrompt) {
      setDeferredPrompt(window.deferredPwaPrompt);
    }

    const onPrompt = (e) => {
      e.preventDefault();
      window.deferredPwaPrompt = e;
      setDeferredPrompt(e);
    };

    // Nota: en Android Chrome, 'appinstalled' se dispara apenas se acepta el diálogo,
    // mientras Android todavía tarda unos segundos compilando el WebAPK en segundo plano.
    // Por eso NO marcamos 'installedOk = true' instantáneamente aquí si el flujo activo está esperando.
    const onInstalled = () => {
      window.deferredPwaPrompt = null;
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    const syncTimer = setInterval(() => {
      if (window.deferredPwaPrompt) {
        setDeferredPrompt(window.deferredPwaPrompt);
      }
    }, 350);

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      clearInterval(syncTimer);
      if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
      if (pollInstalledRef.current) clearInterval(pollInstalledRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const completeRealInstallation = () => {
    if (waitTimerRef.current) clearTimeout(waitTimerRef.current);
    if (pollInstalledRef.current) clearInterval(pollInstalledRef.current);
    if (storeSlug) {
      try { localStorage.setItem('axon_qr_preferred_store', storeSlug); } catch {}
    }
    setInstallProgress(100);
    setInstallStage('¡Instalación completada!');
    setInstalling(false);
    setInstalledOk(true);
  };

  const handleInstallClick = async () => {
    const promptEvt = deferredPrompt || (typeof window !== 'undefined' ? window.deferredPwaPrompt : null);
    if (!promptEvt) {
      setShowManualGuide(true);
      return;
    }

    if (storeSlug) {
      try { localStorage.setItem('axon_qr_preferred_store', storeSlug); } catch {}
    }

    setInstalling(true);
    setInstallProgress(15);
    setInstallStage('Verificando Service Worker...');

    try {
      // 1. Verificar Service Worker real
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.installing) {
          setInstallProgress(25);
          setInstallStage('Instalando motor offline...');
          await new Promise((resolve) => {
            const worker = reg.installing;
            if (!worker) return resolve();
            const onState = () => {
              if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
                worker.removeEventListener('statechange', onState);
                resolve();
              }
            };
            worker.addEventListener('statechange', onState);
          });
        }
        await navigator.serviceWorker.ready;
      }

      // 2. Medir caché real del dispositivo
      setInstallProgress(45);
      setInstallStage('Verificando archivos listos en el dispositivo...');
      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheNames = await window.caches.keys();
        let cachedAssets = 0;
        for (const name of cacheNames) {
          const cache = await window.caches.open(name);
          const keys = await cache.keys();
          cachedAssets += keys.length;
        }
        setInstallProgress(cachedAssets > 0 ? 60 : 50);
      }

      // 3. Lanzar diálogo nativo de Chrome/Android
      setInstallStage('Confirma la instalación en el aviso del sistema...');
      promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;

      if (outcome === 'accepted') {
        window.deferredPwaPrompt = null;
        setDeferredPrompt(null);
        setInstallProgress(80);
        setInstallStage('Instalando aplicación en Android... Espera a que termine la notificación superior.');

        // Verificar getInstalledRelatedApps si está disponible; si no, esperar el ciclo real WebAPK de Android (~5.5s)
        const startTime = Date.now();
        pollInstalledRef.current = setInterval(async () => {
          const elapsed = Date.now() - startTime;
          if (typeof navigator !== 'undefined' && typeof navigator.getInstalledRelatedApps === 'function') {
            try {
              const related = await navigator.getInstalledRelatedApps();
              if (Array.isArray(related) && related.length > 0 && elapsed >= 2500) {
                completeRealInstallation();
                return;
              }
            } catch {}
          }
          if (elapsed >= 5500) {
            completeRealInstallation();
          }
        }, 700);
      } else {
        setInstalling(false);
        setInstallProgress(0);
        setInstallStage('');
      }
    } catch (err) {
      console.warn('Error en instalación PWA:', err);
      setInstalling(false);
      setInstallProgress(0);
      setInstallStage('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[160] bg-[#f97316] overflow-y-auto overscroll-contain"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      <div className="min-h-full flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl max-w-[430px] w-full space-y-5 text-center">
          {/* Marca */}
          <div className="flex items-center justify-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center shadow-sm">
              <ShoppingBag size={20} className="stroke-[2.5]" />
            </div>
            <span className="font-black text-xl tracking-tight text-slate-900">
              Axon<span className="text-orange-500">Market</span>
            </span>
          </div>

          {installedOk ? (
            <div className="py-4 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 size={36} />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-black text-slate-900">
                  ¡App de {storeName || 'la Tienda'} Instalada!
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Presiona el botón de abajo para ir a la tienda y crear tu cuenta (o toca el ícono de <strong>AxonMarket</strong> en tu pantalla de inicio).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    if (storeSlug) localStorage.setItem('axon_qr_preferred_store', storeSlug);
                  } catch {}
                  if (onContinueToAuth) onContinueToAuth();
                  if (typeof window !== 'undefined' && storeSlug) {
                    window.location.replace(`/tienda/${storeSlug}?qr=1&installed=1`);
                  }
                }}
                className="w-full py-3.5 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-black text-sm shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
              >
                <ExternalLink size={17} />
                <span>Abrir Aplicación y Registrarme</span>
              </button>
            </div>
          ) : installing ? (
            <div className="py-6 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center">
                <Loader2 size={28} className="animate-spin" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-slate-900">
                  Instalando App de {storeName || 'la Tienda'}
                </h2>
                <p className="text-xs font-semibold text-slate-500 leading-relaxed">{installStage}</p>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-orange-500 transition-all duration-300"
                  style={{ width: `${installProgress}%` }}
                />
              </div>
              <p className="text-xs font-mono font-black text-orange-600">{installProgress}%</p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center">
                  <Smartphone size={28} />
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 leading-tight">
                  Instala la App de {storeName || 'la Tienda'}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Descarga la aplicación en tu teléfono con <strong>un solo toque</strong> para comprar más rápido y recibir seguimiento de tus pedidos.
                </p>
              </div>

              {isIos ? (
                <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 text-left space-y-3">
                  <p className="text-xs font-black text-orange-800 uppercase tracking-wider">
                    En tu iPhone (2 pasos fáciles):
                  </p>
                  <div className="flex items-center gap-3 text-sm text-slate-800 font-semibold">
                    <span className="w-8 h-8 rounded-xl bg-white border border-orange-200 flex items-center justify-center text-orange-600 shrink-0">
                      <Share size={16} />
                    </span>
                    <span>1. Toca el botón <strong>Compartir</strong> abajo en Safari.</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-slate-800 font-semibold">
                    <span className="w-8 h-8 rounded-xl bg-white border border-orange-200 flex items-center justify-center text-orange-600 shrink-0">
                      <PlusSquare size={16} />
                    </span>
                    <span>2. Elige <strong>"Agregar a inicio"</strong> y toca <strong>Agregar</strong>.</span>
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className="w-full py-4 rounded-2xl bg-orange-500 hover:bg-orange-600 text-white font-black text-base shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2.5 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Download size={20} />
                    <span>Descargar e Instalar App</span>
                  </button>

                  {showManualGuide && (
                    <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 text-left space-y-2">
                      <p className="text-xs font-black text-orange-800 uppercase tracking-wider">
                        Cómo abrir o instalar manualmente:
                      </p>
                      <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                        • Si ya la instalaste antes, sal de Chrome y toca el ícono de <strong>AxonMarket</strong> en tu pantalla de inicio.<br />
                        • Si aún no está instalada, toca los <strong>3 puntos (⋮)</strong> arriba a la derecha de Chrome → <strong>"Instalar aplicación"</strong>.
                      </p>
                    </div>
                  )}
                </>
              )}

              <p className="text-[11px] font-bold text-slate-400">
                Una vez instalada, ábrela desde tu pantalla de inicio para crear tu cuenta y comprar.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
