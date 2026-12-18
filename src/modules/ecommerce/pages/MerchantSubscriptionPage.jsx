import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft, Check, Copy, CreditCard, 
  Building2, Hash, CheckCircle2, Upload, Image, X, FileText, Bike, Package
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import toast from 'react-hot-toast';
import MerchantMototaxiPayouts from '../components/MerchantMototaxiPayouts';

const COMMISSION_PER_ORDER_USD = 0.20;

export default function MerchantSubscriptionPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'mototaxis' ? 'mototaxis' : 'billing';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [bcvRate, setBcvRate] = useState(888.89);
  const [copiedField, setCopiedField] = useState(null);
  const [loading, setLoading] = useState(false);
  const [storeInfo, setStoreInfo] = useState({ name: 'Mi Comercio', status: 'Activo' });
  const [deliveredCount, setDeliveredCount] = useState(0);
  const [deliveredVolume, setDeliveredVolume] = useState(0);
  const [deliveredOrdersList, setDeliveredOrdersList] = useState([]);

  // Formulario de Reporte de Pago
  const [reference, setReference] = useState('');
  const [amountVes, setAmountVes] = useState('');
  const [bankOrigin, setBankOrigin] = useState('0102 - Banco de Venezuela');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Archivo adjunto (captura del Pago Móvil)
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Datos Oficiales de Pago Móvil BNC (Cuenta Jurídica)
  const PAGO_MOVIL_DATA = {
    rif: 'J-50805614',
    bancoCodigo: '0191',
    bancoNombre: '0191 - Banco Nacional de Crédito (BNC)',
    telefono: '04243592392',
    titular: 'AxonMarket C.A.'
  };

  const totalDueUsd = Number((deliveredCount * COMMISSION_PER_ORDER_USD).toFixed(2));

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'mototaxis' || tabParam === 'billing') {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    // 1. Cargar datos del comercio
    const wsId = localStorage.getItem('activeWorkspace');
    if (wsId) {
      supabase.from('workspaces').select('name, store_slug, status, config').eq('id', wsId).maybeSingle()
        .then(({ data }) => {
          if (data) {
            setStoreInfo({
              name: data.name || 'Mi Comercio',
              slug: data.store_slug || '',
              status: data.status || 'Activo'
            });
          }
        })
        .catch(console.error);

      // Cargar pedidos entregados en vitrina del mes actual ($0.20 USD por pedido)
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).toISOString();

      supabase
        .from('ecommerce_orders_v2')
        .select('id, total, status, order_type, address, date')
        .eq('workspace_id', wsId)
        .eq('status', 'Entregado')
        .gte('date', startOfMonth)
        .lte('date', endOfMonth)
        .order('date', { ascending: false })
        .then(({ data: orders, error }) => {
          if (error) {
            console.error('Error cargando pedidos entregados:', error);
            return;
          }
          if (orders) {
            const vitrinaOrders = orders.filter(order => {
              const type = (order.order_type || '').toLowerCase();
              const addr = (order.address || '').toLowerCase();
              return type !== 'pos' && !addr.includes('venta en mostrador') && !addr.includes('(pos)');
            });
            setDeliveredOrdersList(vitrinaOrders);
            setDeliveredCount(vitrinaOrders.length);
            const vol = vitrinaOrders.reduce((acc, o) => acc + Number(o.total || 0), 0);
            setDeliveredVolume(vol);
          }
        })
        .catch(console.error);
    }

    // 2. Cargar tasa BCV oficial
    fetch('https://axonmarket-api.onrender.com/api/bcv')
      .then(res => res.json())
      .then(data => {
        if (data?.rate) {
          const r = Number(data.rate);
          setBcvRate(r);
        }
      })
      .catch(() => {
        const cached = Number(localStorage.getItem('axon_bcv_rate')) || 888.89;
        setBcvRate(cached);
      });
  }, []);

  // Actualizar monto en Bolívares al cambiar pedidos entregados o tasa BCV
  useEffect(() => {
    if (bcvRate) {
      setAmountVes((totalDueUsd * bcvRate).toFixed(2));
    }
  }, [totalDueUsd, bcvRate]);

  const copyToClipboard = (text, fieldName) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedField(fieldName);
      toast.success(`¡${fieldName} copiado!`);
      setTimeout(() => setCopiedField(null), 2500);
    } catch (e) {
      toast.error('No se pudo copiar automáticamente');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      toast.error('El archivo es muy pesado (máximo 8 MB)');
      return;
    }

    setReceiptFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setReceiptPreview(reader.result);
      reader.readAsDataURL(file);
    } else {
      setReceiptPreview(null);
    }
  };

  const handleRemoveFile = () => {
    setReceiptFile(null);
    setReceiptPreview(null);
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!reference.trim() || reference.trim().length < 4) {
      toast.error('Indica un número de referencia válido (mínimo 4 dígitos)');
      return;
    }

    setLoading(true);
    try {
      const workspaceId = localStorage.getItem('activeWorkspace');
      if (!workspaceId) throw new Error('Sesión de comercio no encontrada');

      let receiptUrl = null;

      // Subir archivo adjunto si el usuario seleccionó uno
      if (receiptFile) {
        setUploadingFile(true);
        try {
          const fileExt = receiptFile.name.split('.').pop() || 'jpg';
          const filePath = `subscriptions/${workspaceId}_${Date.now()}.${fileExt}`;
          const { error: uploadError } = await supabase.storage
            .from('ecommerce')
            .upload(filePath, receiptFile, { upsert: true });

          if (!uploadError) {
            const { data: urlData } = supabase.storage.from('ecommerce').getPublicUrl(filePath);
            receiptUrl = urlData?.publicUrl || null;
          } else {
            console.warn('Fallo upload storage, usando vista previa base64:', uploadError);
            receiptUrl = receiptPreview; // fallback Base64
          }
        } catch (fileErr) {
          console.warn('Error subiendo archivo:', fileErr);
          receiptUrl = receiptPreview;
        } finally {
          setUploadingFile(false);
        }
      }

      const paymentRecord = {
        id: `sub-${Date.now()}`,
        workspace_id: workspaceId,
        merchant_name: storeInfo?.name || localStorage.getItem('merchant_store_name') || 'Mi Comercio',
        reference_number: reference.trim(),
        reference: reference.trim(),
        amount_ves: parseFloat(amountVes) || (totalDueUsd * bcvRate),
        amount_bs: parseFloat(amountVes) || (totalDueUsd * bcvRate),
        amount_usd: totalDueUsd,
        delivered_count: deliveredCount,
        plan_type: 'por_pedido_020',
        bcv_rate: bcvRate,
        exchange_rate: bcvRate,
        bank_origin: bankOrigin,
        payment_date: paymentDate,
        receipt_url: receiptUrl,
        receipt_filename: receiptFile?.name || null,
        status: 'Pendiente',
        created_at: new Date().toISOString()
      };

      // 1. Guardar en tabla merchant_subscription_payments (si existe)
      try {
        await supabase.from('merchant_subscription_payments').insert([paymentRecord]);
      } catch (dbErr) {
        console.warn('Notice inserting into merchant_subscription_payments:', dbErr);
      }

      // 2. Respaldo directo en el config del Workspace para disponibilidad 100% garantizada
      const { data: wsData } = await supabase
        .from('workspaces')
        .select('config')
        .eq('id', workspaceId)
        .maybeSingle();

      const existingConfig = wsData?.config || {};
      const updatedConfig = {
        ...existingConfig,
        paymentReported: true,
        lastSubscriptionPayment: paymentRecord
      };

      await supabase
        .from('workspaces')
        .update({ 
          config: updatedConfig,
          status: 'Pago_En_Revision'
        })
        .eq('id', workspaceId);

      // 3. Notificación local inmediata
      localStorage.setItem('subscription_payment_reported', 'true');
      toast.success('¡Comprobante enviado con éxito! SuperAdmin validará tu pago en breve.', {
        duration: 6000,
        icon: '🎉'
      });

      setStoreInfo(prev => ({ ...prev, status: 'Pago_En_Revision' }));
    } catch (err) {
      console.error('Error reportando pago:', err);
      toast.error(err.message || 'Error al enviar el comprobante');
    } finally {
      setLoading(false);
    }
  };

  const getWeeklyBillingWindow = () => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Dom, 1=Lun, ... 6=Sab
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6); // Día 7 (Domingo)
    const daysRemaining = Math.max(0, Math.round((weekEnd.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / (1000 * 60 * 60 * 24)));
    return {
      startLabel: weekStart.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }),
      endLabel: weekEnd.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
      daysRemaining,
      isCollectionDay: daysRemaining === 0
    };
  };
  const weeklyWindow = getWeeklyBillingWindow();

  const totalVesEstimado = (totalDueUsd * bcvRate).toLocaleString('es-VE', { 
    minimumFractionDigits: 2, 
    maximumFractionDigits: 2 
  });

  return (
    <div className="w-full min-h-screen bg-[#f4f7fb] dark:bg-black font-sans pb-32">
      
      {/* Barra Superior con botón Volver y Pestañas */}
      <div className="bg-white dark:bg-zinc-900 border-b border-slate-200/80 dark:border-white/10 px-4 sm:px-6 py-4 sticky top-0 z-30 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => navigate('/orders')}
          className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-600 dark:text-zinc-300 hover:text-orange-600 transition-colors cursor-pointer"
        >
          <ArrowLeft size={18} />
          <span>Volver a Órdenes</span>
        </button>

        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setActiveTab('billing');
              setSearchParams({ tab: 'billing' });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'billing'
                ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-xs'
                : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900'
            }`}
          >
            <CreditCard size={14} />
            <span>Facturación ($0.20/pedido)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('mototaxis');
              setSearchParams({ tab: 'mototaxis' });
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'mototaxis'
                ? 'bg-white dark:bg-zinc-900 text-orange-600 shadow-xs'
                : 'text-slate-600 dark:text-zinc-300 hover:text-slate-900'
            }`}
          >
            <Bike size={14} />
            <span>Liquidación Motorizados</span>
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">

        {activeTab === 'mototaxis' ? (
          <MerchantMototaxiPayouts bcvRate={bcvRate} />
        ) : (
        <>
        {/* Encabezado Principal: Facturación por Pedido Entregado (Entrada Gratis) */}
        <div className="bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-orange-500/20 relative overflow-hidden">
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-[11px] font-black uppercase tracking-wider">
                AxonMarket • Entrada Gratis
              </span>
              <span className="text-[10px] font-black px-3 py-1 rounded-full bg-emerald-500 text-white">
                $0.20 USD por Pedido Entregado
              </span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black leading-tight tracking-tight">
                Facturación Semanal por Pedidos Entregados
              </h1>
              <p className="text-sm text-white/95 max-w-2xl leading-relaxed mt-1">
                Sin mensualidades ni cobros diarios: acumula tus pedidos y paga <strong>semanalmente (día 7)</strong> a <strong>$0.20 USD</strong> por pedido entregado.
              </p>
              <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-black/20 border border-white/20 text-xs font-bold">
                <span>📅 Semana: {weeklyWindow.startLabel} al {weeklyWindow.endLabel}</span>
                <span>•</span>
                <span className="text-amber-200">
                  {weeklyWindow.isCollectionDay
                    ? '¡Hoy (Día 7) es fecha de cobro semanal!'
                    : `Fecha de cobro (Día 7): ${weeklyWindow.endLabel} (en ${weeklyWindow.daysRemaining} ${weeklyWindow.daysRemaining === 1 ? 'día' : 'días'})`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="bg-black/20 backdrop-blur-md p-4 rounded-2xl border border-white/15">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/80 block">Pedidos Entregados</span>
                <span className="text-2xl font-black font-mono mt-0.5 block">{deliveredCount}</span>
                <span className="text-[11px] font-mono text-white/80">
                  Tasa BCV: Bs. {bcvRate.toFixed(2)}
                </span>
              </div>
              <div className="bg-black/20 backdrop-blur-md p-4 rounded-2xl border border-white/15">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/80 block">Ventas Logradas en Vitrina</span>
                <span className="text-2xl font-black font-mono mt-0.5 block">${deliveredVolume.toFixed(2)} USD</span>
                <span className="text-[11px] font-mono text-white/85">
                  Bs. {(deliveredVolume * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="bg-white text-slate-900 p-4 rounded-2xl shadow-md">
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600 block">Total a Pagar ($0.20 c/u)</span>
                <span className="text-2xl font-black font-mono mt-0.5 block">${totalDueUsd.toFixed(2)} USD</span>
                <span className="text-[11px] font-mono font-bold text-slate-500">≈ Bs. {totalVesEstimado}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Desglose Diario de Ventas en Vitrina y Beneficio del Comercio */}
        {(() => {
          const dayMap = new Map();
          const now = new Date();
          const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

          deliveredOrdersList.forEach(ord => {
            const d = ord.date ? new Date(ord.date) : now;
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (!dayMap.has(key)) {
              dayMap.set(key, {
                key,
                label: key === todayKey ? `Hoy (${d.toLocaleDateString('es-VE')})` : d.toLocaleDateString('es-VE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
                isToday: key === todayKey,
                count: 0,
                salesUsd: 0,
                salesBs: 0,
                rateSum: 0,
                rateCount: 0
              });
            }
            const row = dayMap.get(key);
            const usd = Number(ord.total || 0);
            const rawVes = Number(ord.total_ves || 0);
            const ordRate = (rawVes > 0 && usd > 0) ? (rawVes / usd) : bcvRate;
            const bs = rawVes > 0 ? rawVes : (usd * ordRate);
            row.count += 1;
            row.salesUsd += usd;
            row.salesBs += bs;
            row.rateSum += ordRate;
            row.rateCount += 1;
          });

          const dailyRows = Array.from(dayMap.values()).sort((a, b) => b.key.localeCompare(a.key));
          if (dailyRows.length === 0) return null;

          return (
            <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-2">
                    <Package className="text-orange-500" size={20} />
                    <span>Resumen Diario: Ventas en Vitrina vs Comisión</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Visualiza día a día cuánto vende tu vitrina en Dólares y Bolívares con la tasa del día.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-500/20">
                  Tasa BCV Hoy: Bs. {bcvRate.toFixed(2)}
                </span>
              </div>

              <div className="space-y-2.5">
                {dailyRows.map(row => {
                  const dayFeeUsd = row.count * COMMISSION_PER_ORDER_USD;
                  const avgDayRate = row.rateCount > 0 ? (row.rateSum / row.rateCount) : bcvRate;
                  const netBenefitUsd = Math.max(0, row.salesUsd - dayFeeUsd);
                  return (
                    <div
                      key={row.key}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        row.isToday
                          ? 'bg-orange-50/50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30'
                          : 'bg-slate-50 dark:bg-zinc-800/50 border-slate-200/70 dark:border-white/10'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white capitalize">
                            {row.label}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200">
                            {row.count} {row.count === 1 ? 'pedido' : 'pedidos'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5">
                          Tasa del día: <strong>Bs. {avgDayRate.toFixed(2)}</strong>
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-3 sm:gap-5 text-left sm:text-right">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Facturado Vitrina</span>
                          <span className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white block">
                            ${row.salesUsd.toFixed(2)}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            Bs. {row.salesBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-orange-600 block">Comisión ($0.20)</span>
                          <span className="text-xs sm:text-sm font-black font-mono text-orange-600 block">
                            ${dayFeeUsd.toFixed(2)}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            Bs. {(dayFeeUsd * avgDayRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-emerald-600 block">Tu Beneficio</span>
                          <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 block">
                            ${netBenefitUsd.toFixed(2)}
                          </span>
                          <span className="text-[10px] font-mono text-emerald-600/80">
                            Bs. {(netBenefitUsd * avgDayRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 1. Datos Oficiales de Pago Móvil BNC */}
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-2">
                <Building2 className="text-orange-500" size={20} />
                <span>1. Datos de Pago Móvil BNC (Cuenta Jurídica)</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Transfiere desde cualquier banco nacional con los datos corporativos oficiales.
              </p>
            </div>
            <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 px-3 py-1 rounded-full border border-emerald-300 dark:border-emerald-800">
              Verificado
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            {/* Banco */}
            <div className="p-3.5 bg-slate-50 dark:bg-zinc-800 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">BANCO BNC</span>
                <span className="font-bold text-xs text-slate-900 dark:text-white mt-1 block">{PAGO_MOVIL_DATA.bancoNombre}</span>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(PAGO_MOVIL_DATA.bancoCodigo, 'Código 0191')}
                className="mt-3 w-full py-1.5 rounded-xl bg-white dark:bg-zinc-700 hover:bg-slate-100 text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/10 cursor-pointer shadow-2xs"
              >
                {copiedField === 'Código 0191' ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                <span>Copiar 0191</span>
              </button>
            </div>

            {/* RIF */}
            <div className="p-3.5 bg-slate-50 dark:bg-zinc-800 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">RIF JURÍDICO</span>
                <span className="font-mono font-black text-sm text-slate-900 dark:text-white mt-1 block">{PAGO_MOVIL_DATA.rif}</span>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(PAGO_MOVIL_DATA.rif, 'RIF')}
                className="mt-3 w-full py-1.5 rounded-xl bg-white dark:bg-zinc-700 hover:bg-slate-100 text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/10 cursor-pointer shadow-2xs"
              >
                {copiedField === 'RIF' ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                <span>Copiar RIF</span>
              </button>
            </div>

            {/* Teléfono */}
            <div className="p-3.5 bg-slate-50 dark:bg-zinc-800 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">TELÉFONO PAGO MÓVIL</span>
                <span className="font-mono font-black text-sm text-slate-900 dark:text-white mt-1 block">{PAGO_MOVIL_DATA.telefono}</span>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(PAGO_MOVIL_DATA.telefono, 'Teléfono')}
                className="mt-3 w-full py-1.5 rounded-xl bg-white dark:bg-zinc-700 hover:bg-slate-100 text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/10 cursor-pointer shadow-2xs"
              >
                {copiedField === 'Teléfono' ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                <span>Copiar Teléfono</span>
              </button>
            </div>
          </div>

          <div className="p-3 bg-orange-50/50 dark:bg-orange-500/10 rounded-2xl border border-orange-200 dark:border-orange-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-zinc-300">
              Tasa BCV del día de corte/cierre: <strong className="font-mono text-slate-900 dark:text-white">Bs. {bcvRate.toFixed(2)}</strong>
            </span>
            <span className="text-orange-700 dark:text-orange-300 font-bold">
              Monto a transferir: <strong className="font-mono text-base font-black">Bs. {totalVesEstimado}</strong> (${totalDueUsd.toFixed(2)} USD)
            </span>
          </div>
        </div>

        {/* 2. Formulario de Notificación con Carga de Comprobante */}
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-6 sm:p-8 shadow-xs space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-2">
              <Upload className="text-orange-500" size={20} />
              <span>2. Reportar Comprobante & Captura de Pago</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Ingresa los datos bancarios y adjunta la captura del pago para su conciliación inmediata en SuperAdmin.
            </p>
          </div>

          <form onSubmit={handleSubmitPayment} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              
              {/* Referencia */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  Número de Referencia Bancaria (4 a 8 dígitos) *
                </label>
                <div className="relative">
                  <Hash size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="Ej: 849201"
                    value={reference}
                    onChange={(e) => setReference(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-2xl text-sm font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              {/* Banco Emisor */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  Banco de Origen (Emisor) *
                </label>
                <select
                  value={bankOrigin}
                  onChange={(e) => setBankOrigin(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-800 dark:text-white outline-none"
                >
                  <option value="0102 - Banco de Venezuela">0102 - Banco de Venezuela</option>
                  <option value="0108 - Banco Provincial">0108 - Banco Provincial</option>
                  <option value="0134 - Banesco">0134 - Banesco</option>
                  <option value="0105 - Banco Mercantil">0105 - Banco Mercantil</option>
                  <option value="0191 - BNC">0191 - BNC</option>
                  <option value="0172 - Bancamiga">0172 - Bancamiga</option>
                  <option value="0114 - Bancaribe">0114 - Bancaribe</option>
                  <option value="0115 - Banco Exterior">0115 - Banco Exterior</option>
                  <option value="0163 - Banco del Tesoro">0163 - Banco del Tesoro</option>
                  <option value="Otro Banco">Otro Banco Nacional</option>
                </select>
              </div>

              {/* Monto Pagado */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  Monto Pagado en Bolívares (Bs) *
                </label>
                <input
                  type="text"
                  required
                  value={amountVes}
                  onChange={(e) => setAmountVes(e.target.value)}
                  placeholder="Ej: 53333.40"
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-mono font-bold text-slate-800 dark:text-white outline-none"
                />
              </div>

              {/* Fecha de Pago */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300">
                  Fecha de la Transferencia *
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-800 dark:text-white outline-none"
                />
              </div>
            </div>

            {/* Subida de Archivo / Captura de Pago Móvil */}
            <div className="space-y-1.5 pt-2">
              <label className="text-xs font-bold text-slate-700 dark:text-zinc-300 flex items-center justify-between">
                <span>Captura o Comprobante del Pago Móvil (Recomendado)</span>
                {receiptFile && <span className="text-[10px] text-emerald-600 font-bold">1 archivo adjunto</span>}
              </label>

              {!receiptFile ? (
                <label className="border-2 border-dashed border-slate-300 dark:border-zinc-700 hover:border-orange-500 dark:hover:border-orange-500 rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-zinc-800/40">
                  <div className="w-12 h-12 rounded-2xl bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center mb-2">
                    <Image size={24} />
                  </div>
                  <span className="text-xs font-bold text-slate-800 dark:text-white">
                    Toca para seleccionar o tomar foto de la captura
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    Formatos JPG, PNG o PDF (máx. 8 MB)
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="p-3 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-white/10 rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {receiptPreview ? (
                      <img 
                        src={receiptPreview} 
                        alt="Comprobante" 
                        className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0" 
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-orange-100 dark:bg-orange-500/20 text-orange-600 flex items-center justify-center shrink-0">
                        <FileText size={24} />
                      </div>
                    )}
                    <div className="truncate">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{receiptFile.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono">{(receiptFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    className="p-2 text-slate-400 hover:text-red-500 rounded-xl hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                    title="Quitar archivo"
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || uploadingFile}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-sm uppercase tracking-wider transition-all shadow-xl shadow-orange-500/25 active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-4"
            >
              {loading ? (
                <span>Validando y enviando comprobante...</span>
              ) : (
                <>
                  <CheckCircle2 size={18} />
                  <span>Enviar Comprobante (${totalDueUsd.toFixed(2)} USD · Bs. {totalVesEstimado})</span>
                </>
              )}
            </button>
          </form>
        </div>
        </>
        )}

      </div>
    </div>
  );
}
