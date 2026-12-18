import React, { useState, useEffect, useRef } from 'react';
import { Download, Smartphone, Share, PlusSquare, CheckCircle2, ShoppingBag, Loader2 } from 'lucide-react';

export default function QrPwaInstallOverlay({ isOpen, storeName, onContinueToAuth }) {
  const [deferredPrompt, setDeferredPrompt] = useState(() => (typeof window !== 'undefined' ? window.deferredPwaPrompt || null : null));
  const [isIos, setIsIos] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState(0);
  const [installStage, setInstallStage] = useState('');
  const [installedOk, setInstalledOk] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);
  const progressTimerRef = useRef(null);

  const finishInstallFlow = () => {
    if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    setInstallProgress(100);
    setInstallStage('¡Instalación completada!');
    setInstalling(false);
    setInstalledOk(true);
    setTimeout(() => {
      if (onContinueToAuth) onContinueToAuth();
    }, 1200);
  };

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
    const onInstalled = () => {
      finishInstallFlow();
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
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [onContinueToAuth]);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    const promptEvt = deferredPrompt || (typeof window !== 'undefined' ? window.deferredPwaPrompt : null);
    if (!promptEvt) {
      setShowManualGuide(true);
      return;
    }

    setInstalling(true);
    setInstallProgress(20);
    setInstallStage('Verificando motor offline...');

    try {
      // 1. Esperar a que el Service Worker esté listo realmente
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.ready) {
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise(res => setTimeout(res, 1500))
        ]);
      }

      setInstallProgress(45);
      setInstallStage('Solicitando instalación al sistema...');

      promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;

      if (outcome === 'accepted') {
        window.deferredPwaPrompt = null;
        setDeferredPrompt(null);
        setInstallProgress(60);
        setInstallStage('Descargando e instalando en tu teléfono...');

        // Progreso real mientras Android/Chrome empaqueta la App y dispara appinstalled
        let current = 60;
        progressTimerRef.current = setInterval(() => {
          current = Math.min(95, current + 5);
          setInstallProgress(current);
        }, 450);

        // Respaldo por si el navegador no emite appinstalled tras completar WebAPK
        setTimeout(() => {
          setInstalledOk(prev => {
            if (!prev) finishInstallFlow();
            return true;
          });
        }, 6500);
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
    <div className="fixed inset-0 z-[160] bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 overflow-y-auto overscroll-contain">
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
            <div className="py-6 space-y-3">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 size={36} />
              </div>
              <h2 className="text-xl font-black text-slate-900">¡App Instalada!</h2>
              <p className="text-sm text-slate-500">
                Abriendo el registro de cliente para <strong>{storeName}</strong>...
              </p>
            </div>
          ) : installing ? (
            <div className="py-6 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center">
                <Loader2 size={28} className="animate-spin" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-slate-900">
                  Instalando App de {storeName || 'la Tienda'}
                </h2>
                <p className="text-xs font-semibold text-slate-500">{installStage}</p>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-500 transition-all duration-300"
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
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-base shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2.5 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Download size={20} />
                    <span>Descargar e Instalar App</span>
                  </button>

                  {showManualGuide && (
                    <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 text-left space-y-2">
                      <p className="text-xs font-black text-orange-800 uppercase tracking-wider">
                        Si ya la tienes instalada o no abre automático:
                      </p>
                      <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                        1. Si ya instalaste AxonMarket, ábrela desde tu pantalla de inicio.<br />
                        2. Si no, toca los <strong>3 puntos (⋮)</strong> arriba a la derecha de Chrome → <strong>"Instalar aplicación"</strong>.
                      </p>
                    </div>
                  )}
                </>
              )}

              <p className="text-[11px] font-bold text-slate-400">
                Una vez instalada la aplicación, ábrela desde tu pantalla de inicio para crear tu cuenta y comprar.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
