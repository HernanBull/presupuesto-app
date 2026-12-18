import React, { useState, useEffect } from 'react';
import { Download, Smartphone, Share, PlusSquare, CheckCircle2, ArrowRight, ShoppingBag } from 'lucide-react';

export default function QrPwaInstallOverlay({ isOpen, storeName, onContinueToAuth }) {
  const [deferredPrompt, setDeferredPrompt] = useState(() => (typeof window !== 'undefined' ? window.deferredPwaPrompt || null : null));
  const [isIos, setIsIos] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installedOk, setInstalledOk] = useState(false);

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
      setInstalledOk(true);
      setTimeout(() => {
        if (onContinueToAuth) onContinueToAuth();
      }, 1200);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [onContinueToAuth]);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    const promptEvt = deferredPrompt || (typeof window !== 'undefined' ? window.deferredPwaPrompt : null);
    if (!promptEvt) return;

    setInstalling(true);
    try {
      promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;
      if (outcome === 'accepted') {
        window.deferredPwaPrompt = null;
        setDeferredPrompt(null);
        setInstalledOk(true);
        setTimeout(() => {
          if (onContinueToAuth) onContinueToAuth();
        }, 1200);
      }
    } catch (err) {
      console.warn('Error en instalación PWA:', err);
    } finally {
      setInstalling(false);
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
              ) : deferredPrompt ? (
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleInstallClick}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-base shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
                >
                  <Download size={20} />
                  <span>{installing ? 'Instalando...' : 'Descargar e Instalar App'}</span>
                </button>
              ) : (
                <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 text-left space-y-2">
                  <p className="text-xs font-black text-orange-800 uppercase tracking-wider">
                    Instalar en tu teléfono (2 pasos):
                  </p>
                  <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                    1. Toca los <strong>3 puntos (⋮)</strong> arriba a la derecha de Chrome.<br />
                    2. Presiona <strong>"Instalar aplicación"</strong> o <strong>"Agregar a la pantalla principal"</strong>.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={onContinueToAuth}
                className="w-full py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Continuar al Registro de Cliente</span>
                <ArrowRight size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

