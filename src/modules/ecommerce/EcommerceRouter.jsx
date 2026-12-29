import React from 'react';
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import * as OTPAuth from 'otpauth';
import { QRCodeSVG } from 'qrcode.react';
import { AlertCircle, LogOut, RefreshCw } from 'lucide-react';
import EcommerceLayout from './EcommerceLayout';
import EcommerceDashboard from './pages/EcommerceDashboard';
import ProductsManager from './pages/ProductsManager';
import ProductStudio from './pages/ProductStudio';
import OrdersManager from './pages/OrdersManager';
import LogisticsAgenciesPage from './pages/LogisticsAgenciesPage';
import SupportManager from './pages/SupportManager';
import PromotionsManager from './pages/PromotionsManager';
import OffersManager from './pages/OffersManager';
import StoreNewsManager from './pages/StoreNewsManager';
import MerchantSocialFeedPage from './pages/MerchantSocialFeedPage';
import NotificationsManager from './pages/NotificationsManager';
import StorefrontSettings from './pages/StorefrontSettings';
import CartSettings from './pages/CartSettings';
import AnalyticsManager from './pages/AnalyticsManager';
import ReviewsManager from './pages/ReviewsManager';
import InventoryManager from './pages/InventoryManager';
import CustomersManager from './pages/CustomersManager';

import StoreProfileManager from './pages/StoreProfileManager';
import StoreLocationManager from './pages/StoreLocationManager';
import PublicStore from './pages/PublicStore';
import MarketplaceDirectory from './pages/MarketplaceDirectory';
import SocialFeedDirectory from './pages/SocialFeedDirectory';
import WelcomeLanding from './pages/WelcomeLanding';
import StoreScannerMap from './pages/StoreScannerMap';
import TuViajePage from './pages/TuViajePage';
import PricingPage from './pages/PricingPage';
import MerchantFeaturesPage from './pages/MerchantFeaturesPage';
import CustomerProfile from './pages/CustomerProfile';
import CustomerChatsPage from './pages/CustomerChatsPage';
import OrderPreparation from './pages/OrderPreparation';
import LegalPage from './pages/LegalPage';
import AuthCallback from './pages/AuthCallback';
import MerchantLandingPage from './pages/MerchantLandingPage';
import MerchantTrialPage from './pages/MerchantTrialPage';
import OnboardingChecklistPage from './pages/OnboardingChecklistPage';
import UnifiedPosPage from './pages/UnifiedPosPage';
import QuickCashRegisterPage from './pages/QuickCashRegisterPage';
import MerchantMorePage from './pages/MerchantMorePage';
import MerchantLoginPage from './pages/MerchantLoginPage';
import MerchantSubscriptionPage from './pages/MerchantSubscriptionPage';
import MerchantCashMasterView from './pages/MerchantCashMasterView';
import FiscalSalesBookPage from './pages/FiscalSalesBookPage';
import { checkMerchantPlanStatus } from './services/planSecurityService';
import MerchantPlanExpiredView from './components/MerchantPlanExpiredView';
import { isPortalUnlocked } from './utils/portalAccess';

// ErrorBoundary para rutas críticas (POS, Picking) — evita pantalla en blanco ante errores fatales
class PosErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[AxonPOS ErrorBoundary]', error, info);
  }
  handleReload() {
    // Limpiar keys de sesión problemáticas y recargar
    ['axon_cashier_mode', 'axon_picker_mode', 'axon_active_shift', 'axonpos_active_user_role'].forEach(k => localStorage.removeItem(k));
    window.location.reload();
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white p-8 text-center">
          <AlertCircle size={48} className="text-orange-500 mb-4" />
          <h2 className="text-xl font-black mb-2">Algo no salió como esperábamos</h2>
          <p className="text-sm text-slate-400 mb-2">Ocurrió un error al cargar esta sección.</p>
          <p className="text-xs text-slate-500 font-mono bg-slate-800 rounded px-3 py-2 mb-6 max-w-sm break-all">
            {this.state.error?.message || 'Error desconocido'}
          </p>
          <button
            onClick={() => this.handleReload()}
            className="inline-flex items-center gap-2 px-6 py-3 bg-orange-500 hover:bg-orange-600 text-white font-black rounded-xl transition-colors"
          >
            <RefreshCw size={16} />
            Recargar Página
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const MerchantGuard = () => {
  const isMerchantLogged = localStorage.getItem('activeWorkspace');
  const [checkingPlan, setCheckingPlan] = React.useState(true);
  const [expiredWs, setExpiredWs] = React.useState(null);

  // Regla: Exclusión Mutua Automática
  // Si entra al panel de comerciante, cerramos automáticamente cualquier sesión de cliente
  localStorage.removeItem('ecommerce_current_customer');
  localStorage.removeItem('ecommerce_user');

  // AISLAMIENTO TOTAL: Bloqueo de rutas administrativas para Cajeros y Pickers (QR)
  const isCashierKiosk = localStorage.getItem('axon_cashier_mode') === 'true' || localStorage.getItem('axonpos_active_user_role') === 'CASHIER';
  const isPickerKiosk = localStorage.getItem('axon_picker_mode') === 'true' || localStorage.getItem('axonpos_active_user_role') === 'PICKER';
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';

  React.useEffect(() => {
    if (!isMerchantLogged || isMerchantLogged === 'default_workspace') {
      setCheckingPlan(false);
      return;
    }

    supabase
      .from('workspaces')
      .select('id, name, store_slug, status, config, created_at')
      .eq('id', isMerchantLogged)
      .maybeSingle()
      .then(({ data: ws, error }) => {
        if (!error && !ws) {
          // Si el comercio fue eliminado en Supabase, limpiar sesión fantasma del dispositivo
          localStorage.removeItem('activeWorkspace');
          localStorage.removeItem('storeSlug');
          setExpiredWs('deleted');
        } else if (!error && ws) {
          // Modelo por pedido entregado ($0.20 USD c/u): acceso gratuito sin bloqueo por días
          checkMerchantPlanStatus(ws);
        }
        setCheckingPlan(false);
      })
      .catch(() => setCheckingPlan(false));
  }, [isMerchantLogged]);

  if (isCashierKiosk && currentPath !== '/pos' && !currentPath.startsWith('/pos')) {
    return <Navigate to="/pos" replace />;
  }

  if (isPickerKiosk && currentPath !== '/picking' && currentPath !== '/picker') {
    return <Navigate to="/picking" replace />;
  }

  if (!isMerchantLogged) {
    return <Navigate to="/" replace />;
  }

  if (checkingPlan) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-zinc-950 p-6 select-none">
        <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mb-3" />
        <span className="text-xs font-bold text-slate-500 animate-pulse">Cargando panel del comercio...</span>
      </div>
    );
  }

  if (expiredWs === 'deleted') {
    return <Navigate to="/merchant/login" replace />;
  }

  return <Outlet />;
};

const RootIndexResolver = () => {
  // La pantalla de bienvenida permite al usuario elegir directamente
  // si entra como Cliente ("Soy Cliente") o Comerciante ("Soy Comerciante").
  return <WelcomeLanding />;
};

const CustomerGuard = () => {
  // Ya no eliminamos activeWorkspace aquí porque rompe la previsualización de la vitrina en otra pestaña.
  // El conflicto real ya fue resuelto en MerchantGuard al eliminar el customer.
  return <Outlet />;
};

const PortalAccessGuard = () => {
  return <Outlet />;
};

const AdminGuard = () => {
  const [pin, setPin] = React.useState('');
  const [error, setError] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const location = useLocation();
  const [adminPin, setAdminPin] = React.useState(null);
  const [mfaSecret, setMfaSecret] = React.useState(null);
  const [isUnlocked, setIsUnlocked] = React.useState(false);
  
  const [show2FA, setShow2FA] = React.useState(false);
  const [mfaCode, setMfaCode] = React.useState('');
  const [mfaError, setMfaError] = React.useState('');
  
  const [isSettingUp2FA, setIsSettingUp2FA] = React.useState(false);
  const [setup2FASecret, setSetup2FASecret] = React.useState('');
  const [setup2FAUrl, setSetup2FAUrl] = React.useState('');
  
  const [recoverySuccess, setRecoverySuccess] = React.useState(false);
  const [newPin, setNewPin] = React.useState('');
  const [updatingPin, setUpdatingPin] = React.useState(false);
  const [updateMsg, setUpdateMsg] = React.useState('');

  React.useEffect(() => {
    if (isUnlocked) {
      setLoading(false);
      return;
    }
    const wsId = localStorage.getItem('activeWorkspace');
    if (!wsId) {
      setLoading(false);
      return;
    }
    supabase.from('workspaces').select('config').eq('id', wsId).single()
      .then(({ data: ws, error }) => {
        if (!error && ws && ws.config) {
          if (ws.config.adminPin) setAdminPin(ws.config.adminPin);
          if (ws.config.mfaSecret) setMfaSecret(ws.config.mfaSecret);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    // Si cambia de ruta dentro del área protegida, vuelve a pedir el PIN
    setIsUnlocked(false);
    setShow2FA(false);
    setIsSettingUp2FA(false);
    setRecoverySuccess(false);
    setMfaCode('');
    setMfaError('');
    setNewPin('');
    setUpdateMsg('');
  }, [location.pathname]);

  if (loading) return <div className="p-8 flex-1 flex items-center justify-center text-slate-500 text-sm font-bold animate-pulse">Verificando acceso...</div>;

  if (!adminPin || isUnlocked) {
    return <Outlet />;
  }

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pin === adminPin) {
      setIsUnlocked(true);
      
      const wsId = localStorage.getItem('activeWorkspace');
      if (wsId) {
        fetch(`https://axonmarket-api.onrender.com/api/workspaces/notify-pin-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspaceId: wsId })
        }).catch(console.error);
      }
    } else {
      setError(true);
      setPin('');
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    const activeSecret = isSettingUp2FA ? setup2FASecret : mfaSecret;

    if (!activeSecret) {
      setMfaError('Error inesperado con la clave 2FA.');
      return;
    }

    try {
      const totp = new OTPAuth.TOTP({
        issuer: 'Axon Market',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(activeSecret)
      });
      
      const delta = totp.validate({ token: mfaCode, window: 10 });
      if (delta === null) {
        setMfaError('Código 2FA incorrecto');
        setMfaCode('');
      } else {
        if (isSettingUp2FA) {
          const wsId = localStorage.getItem('activeWorkspace');
          const { data: ws, error: fetchErr } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
          if (!fetchErr) {
            const updatedConfig = { ...(ws?.config || {}), mfaSecret: activeSecret };
            await supabase.from('workspaces').update({ config: updatedConfig }).eq('id', wsId);
            setMfaSecret(activeSecret);
          }
          setIsSettingUp2FA(false);
        }
        setRecoverySuccess(true);
      }
    } catch (err) {
      console.error(err);
      setMfaError('Error verificando 2FA');
    }
  };

  const handleUpdatePin = async (e) => {
    e.preventDefault();
    if (newPin.length < 4) {
      setUpdateMsg('El PIN debe tener al menos 4 dígitos.');
      return;
    }
    setUpdatingPin(true);
    setUpdateMsg('');
    try {
      const wsId = localStorage.getItem('activeWorkspace');
      
      const { data: ws, error: fetchErr } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      if (fetchErr) throw fetchErr;
      
      const updatedConfig = { ...(ws?.config || {}), adminPin: newPin };

      const { error: updateErr } = await supabase.from('workspaces').update({ config: updatedConfig }).eq('id', wsId);

      if (!updateErr) {
        setAdminPin(newPin);
        setUpdateMsg('¡PIN actualizado correctamente!');
        setTimeout(() => {
          setIsUnlocked(true);
        }, 1500);
      } else {
        setUpdateMsg('Error al actualizar el PIN.');
      }
    } catch (err) {
      console.error(err);
      setUpdateMsg('Error de conexión.');
    } finally {
      setUpdatingPin(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 p-8 rounded-3xl shadow-2xl max-w-sm w-full text-center">
        <div className="bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-500 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
        </div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-2">
          {recoverySuccess ? 'Verificación Exitosa' : (show2FA ? 'Recuperación por 2FA' : 'Acceso Restringido')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-8">
          {recoverySuccess ? 'Puedes ver tu PIN actual o establecer uno nuevo a continuación.' : (show2FA ? (isSettingUp2FA ? 'Aún no configurabas el 2FA. Asegura tu cuenta ahora para recuperar tu PIN.' : 'Ingresa el código de 6 dígitos de tu aplicación autenticadora.') : 'Ingresa el PIN de administrador para ver este módulo.')}
        </p>
        
        {recoverySuccess ? (
          <div>
            <div className="bg-zinc-100 dark:bg-zinc-950 p-4 rounded-xl mb-6 border border-slate-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 mb-1">Tu PIN actual es:</p>
              <p className="font-mono text-2xl tracking-[0.5em] text-amber-500 font-bold">{adminPin}</p>
            </div>
            
            <form onSubmit={handleUpdatePin} className="mb-4">
              <label className="block text-xs font-bold text-zinc-500 mb-2 uppercase tracking-widest text-left">Crear un Nuevo PIN (Opcional)</label>
              <input 
                type="password" 
                maxLength={4}
                value={newPin}
                onChange={e => {setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setUpdateMsg('');}}
                className="w-full text-center tracking-[1em] font-mono text-xl py-3 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl text-slate-900 dark:text-white mb-4 focus:outline-none focus:border-amber-500/50"
                placeholder="Nuevo"
              />
              <button type="submit" disabled={!newPin || updatingPin || newPin.length !== 4} className="w-full bg-zinc-800 hover:bg-zinc-700 text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50 text-sm">
                {updatingPin ? 'Guardando...' : 'Cambiar PIN'}
              </button>
              {updateMsg && <p className={`text-xs mt-2 font-medium ${updateMsg.includes('Error') ? 'text-red-500' : 'text-emerald-500'}`}>{updateMsg}</p>}
            </form>
            
            <button onClick={() => setIsUnlocked(true)} className="w-full bg-amber-500 hover:bg-amber-600 text-black font-bold py-3 rounded-xl transition-colors mt-2">
              Continuar al Panel
            </button>
          </div>
        ) : !show2FA ? (
          <form onSubmit={handleUnlock}>
            <input 
              type="password" 
              maxLength={4}
              value={pin}
              onChange={e => {setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(false);}}
              className={`w-full text-center tracking-[1em] font-mono text-2xl py-3 bg-slate-100 dark:bg-zinc-950 border ${error ? 'border-red-500' : 'border-slate-200 dark:border-zinc-800'} rounded-xl text-slate-900 dark:text-white mb-4 focus:outline-none`}
              placeholder="****"
              autoFocus
            />
            {error && <p className="text-red-500 text-xs font-bold mb-4">PIN incorrecto</p>}
            <button type="submit" className="w-full bg-amber-500 hover:bg-amber-600 text-black font-bold py-3 rounded-xl transition-colors mb-4">Desbloquear</button>
            
            <div className="text-center mt-2">
              <button 
                type="button" 
                onClick={() => {
                  if (!mfaSecret) {
                    const secret = new OTPAuth.Secret({ size: 20 });
                    const totp = new OTPAuth.TOTP({
                      issuer: 'Axon Market',
                      label: 'Panel Seguro',
                      algorithm: 'SHA1',
                      digits: 6,
                      period: 30,
                      secret: secret
                    });
                    setSetup2FASecret(secret.base32);
                    setSetup2FAUrl(totp.toString());
                    setIsSettingUp2FA(true);
                  }
                  setShow2FA(true);
                }}
                className="text-xs font-bold text-slate-500 hover:text-amber-500 transition-colors"
              >
                ¿Olvidaste tu PIN?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerify2FA}>
            {isSettingUp2FA && (
              <div className="mb-6 flex flex-col items-center">
                <div className="bg-white p-3 rounded-xl shadow-sm border border-slate-200 mb-3">
                  <QRCodeSVG value={setup2FAUrl} size={140} />
                </div>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium">Clave manual: <span className="font-mono text-amber-500 tracking-widest font-bold">{setup2FASecret}</span></p>
              </div>
            )}
            <input 
              type="text" 
              maxLength={6}
              value={mfaCode}
              onChange={e => {setMfaCode(e.target.value.replace(/\D/g, '')); setMfaError('');}}
              className={`w-full text-center tracking-[1em] font-mono text-2xl py-3 bg-slate-100 dark:bg-zinc-950 border ${mfaError ? 'border-red-500' : 'border-slate-200 dark:border-zinc-800'} rounded-xl text-slate-900 dark:text-white mb-4 focus:outline-none`}
              placeholder="123456"
              autoFocus
            />
            {mfaError && <p className="text-red-500 text-xs font-bold mb-4">{mfaError}</p>}
            <button type="submit" className="w-full bg-amber-500 hover:bg-amber-600 text-black font-bold py-3 rounded-xl transition-colors mb-4">
              {isSettingUp2FA ? 'Verificar y Guardar 2FA' : 'Verificar 2FA'}
            </button>
            
            <div className="text-center mt-2">
              <button 
                type="button" 
                onClick={() => { setShow2FA(false); setIsSettingUp2FA(false); }}
                className="text-xs font-bold text-slate-500 hover:text-amber-500 transition-colors"
              >
                Volver al PIN normal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default function EcommerceRouter({ theme, toggleTheme }) {
  return (
    <Routes>
      <Route path="auth/callback" element={<AuthCallback />} />
      
      {/* Acceso Rápido por Código QR o Enlace a Caja Registradora */}
      <Route path="caja/:registerId" element={<QuickCashRegisterPage />} />
      <Route path="caja" element={<QuickCashRegisterPage />} />
      <Route path="pos/caja/:registerId" element={<QuickCashRegisterPage />} />
      <Route path=":storeSlug/caja/:registerId" element={<QuickCashRegisterPage />} />
      <Route path=":storeSlug/caja" element={<QuickCashRegisterPage />} />

      {/* Acceso de Comerciantes protegido por código maestro */}
      <Route element={<PortalAccessGuard />}>
        <Route path="merchant/login" element={<MerchantLoginPage />} />
        <Route path="comerciante/login" element={<MerchantLoginPage />} />
        <Route path="login-comerciante" element={<MerchantLoginPage />} />
        <Route path="portal" element={<MarketplaceDirectory />} />
        <Route path="explorar" element={<MarketplaceDirectory />} />
        <Route path="redes-sociales" element={<SocialFeedDirectory />} />
        <Route path="feed" element={<SocialFeedDirectory />} />
        <Route path="app" element={<MarketplaceDirectory />} />
        <Route path="directorio" element={<MarketplaceDirectory />} />
        <Route path="profile" element={<CustomerProfile />} />
        <Route path="chats" element={<CustomerChatsPage />} />
        <Route path="comerciantes" element={<MerchantLandingPage />} />
        <Route path="registro-comerciante" element={<MerchantTrialPage />} />
        <Route path="probar-gratis" element={<MerchantTrialPage />} />
        <Route path="merchants" element={<MerchantLandingPage />} />
        <Route path="negocios" element={<MerchantLandingPage />} />
        <Route path="funciones-comercios" element={<MerchantFeaturesPage />} />
        <Route path="pricing" element={<PricingPage />} />
        <Route path="mapa" element={<StoreScannerMap />} />
        <Route path="carreras" element={<TuViajePage />} />
        <Route path="tu-viaje" element={<TuViajePage />} />
      </Route>

      {/* Rutas públicas de vitrina y bienvenida */}
      <Route element={<CustomerGuard />}>
        <Route index element={<RootIndexResolver />} />
        <Route path="legal/:tipo" element={<LegalPage />} />
        <Route path="tienda/:slug" element={<PublicStore />} />
        <Route path="vitrina/:slug" element={<PublicStore />} />
        <Route path="store/:slug" element={<PublicStore />} />
        <Route path=":slug" element={<PublicStore />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
      
      <Route path="picking" element={<PosErrorBoundary><OrderPreparation /></PosErrorBoundary>} />
      <Route path="picker" element={<PosErrorBoundary><OrderPreparation /></PosErrorBoundary>} />
      
      {/* Rutas protegidas exclusivamente para comerciantes */}
      <Route element={<MerchantGuard />}>
        <Route element={<EcommerceLayout theme={theme} toggleTheme={toggleTheme} />}>
          {/* Rutas Principales de Operación (Acceso directo sin bloqueo por PIN) */}
          <Route path="dashboard" element={<EcommerceDashboard />} />
          <Route path="pos" element={<PosErrorBoundary><UnifiedPosPage /></PosErrorBoundary>} />
          <Route path="shifts" element={<Navigate to="/pos?view=shifts" replace />} />
          <Route path="credits" element={<UnifiedPosPage />} />
          <Route path="setup" element={<OnboardingChecklistPage />} />
          <Route path="puesta-en-marcha" element={<OnboardingChecklistPage />} />
          {/* Rutas Protegidas por PIN Administrativo (Seguridad y Acceso) */}
          <Route element={<AdminGuard />}>
            <Route path="cash-master" element={<MerchantCashMasterView />} />
            <Route path="caja-maestra" element={<MerchantCashMasterView />} />
            <Route path="store-profile" element={<StoreProfileManager />} />
            <Route path="analytics" element={<AnalyticsManager />} />
          </Route>
          <Route path="inventory" element={<InventoryManager />} />
          <Route path="stock" element={<InventoryManager />} />
          <Route path="prices" element={<InventoryManager />} />
          <Route path="goods-receipt" element={<InventoryManager />} />
          <Route path="products" element={<ProductsManager />} />
          <Route path="combos" element={<ProductsManager />} />
          <Route path="categories" element={<ProductsManager />} />
          <Route path="suggestions" element={<Navigate to="/inventory" replace />} />
          <Route path="migrations" element={<UnifiedPosPage />} />
          <Route path="product-studio" element={<Navigate to="/inventory" replace />} />
          <Route path="product-studio/:id" element={<Navigate to="/inventory" replace />} />
          <Route path="orders" element={<OrdersManager />} />
          <Route path="logistics" element={<LogisticsAgenciesPage />} />
          <Route path="logistica" element={<LogisticsAgenciesPage />} />
          <Route path="agencias-delivery" element={<LogisticsAgenciesPage />} />
          <Route path="invoicing" element={<FiscalSalesBookPage />} />
          <Route path="seniat" element={<FiscalSalesBookPage />} />
          <Route path="fiscal-book" element={<FiscalSalesBookPage />} />
          <Route path="returns" element={<OrdersManager />} />
          <Route path="coupons" element={<Navigate to="/more" replace />} />
          <Route path="customers" element={<CustomersManager />} />
          <Route path="leads" element={<CustomersManager />} />
          <Route path="abandoned-carts" element={<AnalyticsManager />} />
          <Route path="campaigns" element={<Navigate to="/more" replace />} />
          <Route path="audiences" element={<CustomersManager />} />
          <Route path="support" element={<SupportManager />} />
          <Route path="preparation" element={<Navigate to="/invoicing" replace />} />
          <Route path="reviews" element={<ReviewsManager />} />
          <Route path="promotions" element={<Navigate to="/more" replace />} />
          <Route path="offers" element={<OffersManager />} />
          <Route path="social-feed" element={<MerchantSocialFeedPage />} />
          <Route path="news" element={<MerchantSocialFeedPage />} />
          <Route path="notifications" element={<NotificationsManager />} />
          <Route path="storefront" element={<StorefrontSettings />} />
          <Route path="cart-settings" element={<CartSettings />} />
          <Route path="location" element={<StoreLocationManager />} />
          <Route path="more" element={<MerchantMorePage />} />
          <Route path="subscription" element={<MerchantSubscriptionPage />} />
          <Route path="plan-vip" element={<MerchantSubscriptionPage />} />

        </Route>
      </Route>
    </Routes>
  );
}
