import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../../supabaseClient';
import { Loader2, CheckCircle2, ShoppingBag, AlertCircle } from 'lucide-react';

export default function AuthCallback() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('Verificando tu correo electrónico...');
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    let redirectTimer = null;
    let handled = false;

    const handleAuthCallback = async () => {
      if (handled) return;
      handled = true;

      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (user) {
          if (isMounted) {
            setStatus('¡Correo confirmado con éxito! Preparando tu cuenta en AxonMarket...');
            setIsDone(true);
          }

          // 1. Verificar si es un comerciante con workspace activo en Supabase
          const { data: workspace } = await supabase
            .from('workspaces')
            .select('id, store_slug')
            .eq('id', user.id)
            .maybeSingle();

          if (workspace) {
            localStorage.setItem('activeWorkspace', workspace.id);
            localStorage.setItem('storeSlug', workspace.store_slug || '');
            redirectTimer = setTimeout(() => {
              if (isMounted) navigate('/dashboard', { replace: true });
            }, 1400);
            return;
          }

          // Si no tiene workspace activo (fue eliminado o es cliente), limpiar cualquier sesión previa de comercio
          localStorage.removeItem('activeWorkspace');
          localStorage.removeItem('storeSlug');

          // 2. Verificar si es cliente en ecommerce_customers (por id o email)
          let { data: customer } = await supabase
            .from('ecommerce_customers')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

          if (!customer && user.email) {
            const { data: byEmail } = await supabase
              .from('ecommerce_customers')
              .select('*')
              .ilike('email', user.email)
              .maybeSingle();
            customer = byEmail;
          }

          const preferredStore = localStorage.getItem('axon_qr_preferred_store');
          const targetRoute = preferredStore ? `/${preferredStore}` : '/explorar';

          if (customer) {
            const mappedUser = {
              ...customer,
              docId: customer.doc_id || customer.docId || '',
              orders: []
            };
            localStorage.setItem('ecommerce_current_customer', JSON.stringify(mappedUser));
            redirectTimer = setTimeout(() => {
              if (isMounted) navigate(targetRoute, { replace: true });
            }, 1400);
          } else {
            redirectTimer = setTimeout(() => {
              if (isMounted) navigate(targetRoute, { replace: true });
            }, 1400);
          }
        } else {
          if (isMounted) {
            setError('No se pudo verificar tu cuenta. Intenta iniciar sesión nuevamente.');
            redirectTimer = setTimeout(() => navigate('/explorar', { replace: true }), 2800);
          }
        }
      } catch (err) {
        console.error('Error in auth callback:', err);
        if (isMounted) setError('Ocurrió un error al confirmar tu correo.');
      }
    };

    supabase.auth.getSession().then(({ data: { session }, error: sessionError }) => {
      if (sessionError) {
        if (isMounted) setError('El enlace es inválido o ha expirado.');
        return;
      }
      if (session) {
        handleAuthCallback();
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        handleAuthCallback();
      }
    });

    return () => {
      isMounted = false;
      if (redirectTimer) clearTimeout(redirectTimer);
      if (authListener?.subscription) {
        authListener.subscription.unsubscribe();
      }
    };
  }, [navigate]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50 via-white to-orange-50/40 flex items-center justify-center p-4 font-sans select-none">
      <div className="bg-white border border-orange-200/80 p-8 sm:p-10 rounded-3xl shadow-xl shadow-orange-500/10 max-w-sm w-full text-center space-y-5">
        {/* Marca AxonMarket */}
        <div className="inline-flex items-center gap-2.5 justify-center">
          <div className="w-10 h-10 rounded-2xl bg-orange-500 text-white flex items-center justify-center shadow-md shadow-orange-500/25">
            <ShoppingBag size={20} strokeWidth={2.4} />
          </div>
          <span className="text-xl font-black tracking-tight text-slate-950">
            Axon<span className="text-orange-500">Market</span>
          </span>
        </div>

        {error ? (
          <div className="space-y-3 pt-1">
            <div className="w-16 h-16 bg-red-50 border border-red-200 text-red-600 rounded-2xl flex items-center justify-center mx-auto">
              <AlertCircle size={32} />
            </div>
            <h2 className="text-slate-950 font-black text-xl">Error de Verificación</h2>
            <p className="text-slate-500 text-sm leading-relaxed">{error}</p>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto border ${
              isDone
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-orange-50 border-orange-200 text-orange-500'
            }`}>
              {isDone ? <CheckCircle2 size={34} /> : <Loader2 size={32} className="animate-spin" />}
            </div>
            <h2 className="text-slate-950 font-black text-xl">
              {isDone ? '¡Bienvenido a AxonMarket!' : 'Verificando tu Cuenta'}
            </h2>
            <p className="text-slate-600 text-sm leading-relaxed font-medium">{status}</p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-orange-600 bg-orange-50 border border-orange-200/70 px-3 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                Redirigiendo automáticamente...
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
