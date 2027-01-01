import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Copy, CreditCard,
  Loader2, MapPin, Minus, Navigation, Package, Phone, Plus, ShieldCheck,
  Smartphone, Store, Trash2, Truck, UploadCloud, User, X, Zap, AlertTriangle,
  Banknote, Calendar, Sparkles, Maximize2, Bike
} from 'lucide-react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import { supabase } from '../../../supabaseClient';
import ConfettiCelebration from './ConfettiCelebration';
import { playCashRegisterSound } from '../utils/posAudioService';
import { buildWhatsAppUrl, resolveStoreWhatsApp } from '../utils/whatsappHelper';

const createEmojiMapIcon = (emoji, bg) =>
  L.divIcon({
    className: '',
    html: `<div style="width:34px;height:34px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;font-size:17px;">${emoji}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });

const storeMapIcon = createEmojiMapIcon('🏪', '#f97316');
const motoMapIcon = createEmojiMapIcon('🛵', '#2563eb');
const destMapIcon = createEmojiMapIcon('🏠', '#10b981');

function FitRouteBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length >= 2) {
      map.fitBounds(points, { padding: [28, 28], maxZoom: 16 });
    }
  }, [map, points]);
  return null;
}

/**
 * CartCheckoutFlow.jsx
 * Flujo unificado de 5 páginas para Carrito, Envío/GPS, Pago, Confirmación Animada y Rastreo en Vivo.
 */
export default function CartCheckoutFlow({
  isOpen,
  onClose,
  flowStep, // 1: Carrito, 2: Envío/Checkout, 3: Método de Pago, 4: Éxito, 5: Tracking
  setFlowStep,
  cart,
  products,
  totalCartItems,
  cartSubtotal,
  shippingCost,
  finalCartTotal,
  bcvRate,
  appliedDiscount,
  discountAmount,
  addToCart,
  removeFromCart,
  resolveImageUrl,
  config,
  primaryColor = '#2563eb',
  primaryTextColor = '#ffffff',
  customerBudgetLimit,
  currentCustomer,
  onRequireAuth,
  onRequireWizard,
  storeClosed,
  storeSchedule,
  // Envío / GPS
  checkoutName,
  setCheckoutName,
  checkoutPhone,
  setCheckoutPhone,
  checkoutCity,
  setCheckoutCity,
  checkoutAddress,
  setCheckoutAddress,
  checkoutLocation,
  setCheckoutLocation,
  isAddingNewAddress,
  setIsAddingNewAddress,
  getLocationFromGPS,
  gpsLoading,
  gpsError,
  // Cobertura de agencia de delivery
  storeAgency = null,
  deliveryMode = 'delivery',
  setDeliveryMode,
  deliveryVehicle = 'moto',
  setDeliveryVehicle,
  deliveryCoverage = null,
  // Pago
  selectedPaymentMethod,
  setSelectedPaymentMethod,
  pmTransferType,
  setPmTransferType,
  paymentBank,
  setPaymentBank,
  customerPaymentProfiles = [],
  selectedPaymentProfileIdx,
  setSelectedPaymentProfileIdx,
  VENEZUELA_BANKS = [],
  paymentReference,
  setPaymentReference,
  checkDuplicateReference,
  duplicateRefError,
  setDuplicateRefError,
  isCheckingRef,
  ocrStatus,
  ocrMessage,
  receiptUrl,
  receiptFile,
  handleFileUpload,
  cardNumber,
  setCardNumber,
  cardExpiry,
  setCardExpiry,
  cardCvv,
  setCardCvv,
  isSubmittingOrder,
  onSubmitOrder,
  // Éxito y Tracking
  lastPlacedOrder,
  onContinueShopping,
  onConfirmCustomerDelivery
}) {
  const [liveOrder, setLiveOrder] = useState(lastPlacedOrder || null);
  const [copiedField, setCopiedField] = useState('');
  const [addressMode, setAddressMode] = useState('gps'); // 'gps' | 'manual'
  const [manualParish, setManualParish] = useState('');
  const [manualStreet, setManualStreet] = useState('');
  const [routeCoords, setRouteCoords] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null); // { distanceKm, durationMin }
  const [isFullMapOpen, setIsFullMapOpen] = useState(false);

  useEffect(() => {
    setLiveOrder(lastPlacedOrder || null);
  }, [lastPlacedOrder]);

  // Sonido de caja registradora al confirmar el pedido (Página 4)
  useEffect(() => {
    if (isOpen && flowStep === 4) {
      playCashRegisterSound();
    }
  }, [isOpen, flowStep]);

  // Suscripción Realtime + respaldo polling cada 4s (ecommerce_orders_v2 + delivery_active_trips)
  useEffect(() => {
    if (!isOpen || (flowStep !== 4 && flowStep !== 5) || !lastPlacedOrder?.id) return;

    const fetchLatest = async () => {
      try {
        const [{ data: ordData }, { data: activeTripData }] = await Promise.all([
          supabase
            .from('ecommerce_orders_v2')
            .select('*')
            .eq('id', lastPlacedOrder.id)
            .maybeSingle(),
          supabase
            .from('delivery_active_trips')
            .select('*')
            .eq('order_id', lastPlacedOrder.id)
            .maybeSingle()
        ]);

        if (ordData || activeTripData) {
          setLiveOrder(prev => {
            const merged = { ...(prev || {}), ...(ordData || {}) };
            if (activeTripData) {
              if (!merged.delivery_driver_name && activeTripData.driver_name) {
                merged.delivery_driver_name = activeTripData.driver_name;
              }
              if (!merged.delivery_driver_phone && activeTripData.driver_phone) {
                merged.delivery_driver_phone = activeTripData.driver_phone;
              }
              if (!merged.delivery_driver_moto && activeTripData.driver_moto) {
                merged.delivery_driver_moto = activeTripData.driver_moto;
              }
              if (!merged.delivery_telegram_status || merged.delivery_telegram_status === 'broadcasted' || merged.delivery_telegram_status === 'idle') {
                merged.delivery_telegram_status = 'assigned';
              }
            }
            return merged;
          });
        }
      } catch (e) {}
    };
    fetchLatest();

    const pollTimer = flowStep === 5 ? setInterval(fetchLatest, 4000) : null;

    const channel = supabase
      .channel(`track-order-${lastPlacedOrder.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'ecommerce_orders_v2',
        filter: `id=eq.${lastPlacedOrder.id}`
      }, (payload) => {
        if (payload?.new) {
          setLiveOrder(prev => ({ ...prev, ...payload.new }));
        }
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'delivery_active_trips',
        filter: `order_id=eq.${lastPlacedOrder.id}`
      }, () => {
        fetchLatest();
      })
      .subscribe();

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      supabase.removeChannel(channel);
    };
  }, [isOpen, flowStep, lastPlacedOrder?.id]);

  const storeLat = Number(config?.location?.lat || config?.expediente?.gps?.lat || 0);
  const storeLng = Number(config?.location?.lng || config?.expediente?.gps?.lng || 0);
  const destLat = Number(liveOrder?.shipping_info?.location?.lat || checkoutLocation?.lat || 0);
  const destLng = Number(liveOrder?.shipping_info?.location?.lng || checkoutLocation?.lng || 0);
  const driverLat = Number(liveOrder?.shipping_info?.driver_location?.lat || 0);
  const driverLng = Number(liveOrder?.shipping_info?.driver_location?.lng || 0);
  const hasStoreCoords = Boolean(storeLat && storeLng);
  const hasDestCoords = Boolean(destLat && destLng);
  const hasDriverCoords = Boolean(driverLat && driverLng);

  const calcKm = (lat1, lon1, lat2, lon2) => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return (R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1);
  };

  const remainingKm =
    hasDriverCoords && hasDestCoords
      ? calcKm(driverLat, driverLng, destLat, destLng)
      : routeInfo?.distanceKm || (hasStoreCoords && hasDestCoords ? calcKm(storeLat, storeLng, destLat, destLng) : null);
  const trackingMapsUrl = hasStoreCoords && hasDestCoords
    ? `https://www.google.com/maps/dir/?api=1&origin=${storeLat},${storeLng}&destination=${destLat},${destLng}`
    : hasDestCoords
      ? `https://www.google.com/maps?q=${destLat},${destLng}`
      : hasStoreCoords
        ? `https://www.google.com/maps?q=${storeLat},${storeLng}`
        : null;

  const routeStartLat = hasDriverCoords ? driverLat : storeLat;
  const routeStartLng = hasDriverCoords ? driverLng : storeLng;
  const hasRouteStart = Boolean(routeStartLat && routeStartLng);

  // Calcular ruta real por calles (OSRM gratuito) desde la moto (o tienda) hasta el cliente
  useEffect(() => {
    if (!isOpen || flowStep !== 5 || !hasRouteStart || !hasDestCoords) return;
    const cacheKey = `${routeStartLat.toFixed(4)},${routeStartLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`;
    if (routeInfo?.key === cacheKey) return;

    let cancelled = false;
    fetch(`https://router.project-osrm.org/route/v1/driving/${routeStartLng},${routeStartLat};${destLng},${destLat}?overview=full&geometries=geojson`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        const route = data?.routes?.[0];
        if (route?.geometry?.coordinates?.length) {
          const latLngs = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
          setRouteCoords(latLngs);
          setRouteInfo({
            key: cacheKey,
            distanceKm: (route.distance / 1000).toFixed(1),
            durationMin: Math.max(1, Math.round(route.duration / 60))
          });
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [isOpen, flowStep, hasRouteStart, hasDestCoords, routeStartLat, routeStartLng, destLat, destLng, routeInfo?.key]);

  // Transición automática a pantalla "¡Gracias por tu compra!" y regreso a la vitrina tras entregarse
  const liveStatusLower = String(liveOrder?.status || '').toLowerCase();
  const isOrderDeliveredNow =
    liveStatusLower.includes('entregado') ||
    (Number(liveOrder?.customer_confirmed) === 1 &&
      (Number(liveOrder?.driver_confirmed) === 1 || liveOrder?.delivery_telegram_status === 'delivered'));

  useEffect(() => {
    if (isOpen && flowStep === 5 && isOrderDeliveredNow) {
      setFlowStep(6);
    }
  }, [isOpen, flowStep, isOrderDeliveredNow, setFlowStep]);

  useEffect(() => {
    if (!isOpen || flowStep !== 6) return;
    const timer = setTimeout(() => {
      if (onContinueShopping) onContinueShopping();
      else onClose();
    }, 3800);
    return () => clearTimeout(timer);
  }, [isOpen, flowStep, onContinueShopping, onClose]);

  if (!isOpen) return null;

  const effectiveRate = Number(bcvRate || config?.bcvRate || 36.5) || 36.5;

  const copyText = (value, label) => {
    if (!value) return;
    navigator.clipboard?.writeText(String(value));
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const handleBack = () => {
    if (flowStep === 2) setFlowStep(1);
    else if (flowStep === 3) setFlowStep(2);
    else if (flowStep === 5) {
      if (onContinueShopping) onContinueShopping();
      else onClose();
    } else onClose();
  };

  const renderHeaderTitle = () => {
    if (flowStep === 1) return `Tu Carrito (${totalCartItems})`;
    if (flowStep === 2) return 'Checkout';
    if (flowStep === 3) return 'Método de Pago';
    if (flowStep === 4) return 'Confirmación';
    if (flowStep === 6) return 'Entrega Completada';
    return 'Rastrea tu Pedido';
  };

  // Mapeo de hitos para la Página 5
  const statusStr = String(liveOrder?.status || 'Pendiente').toLowerCase();
  const payStatusStr = String(liveOrder?.paymentstatus || liveOrder?.paymentStatus || 'pending').toLowerCase();
  const isPaymentReview = payStatusStr === 'review';
  const isPaymentRejected =
    isPaymentReview ||
    payStatusStr === 'rejected' ||
    payStatusStr === 'fraud' ||
    statusStr.includes('rechazad') ||
    statusStr.includes('cancelad');
  const isDelivered = !isPaymentRejected && statusStr.includes('entregado');
  const isOutForDelivery =
    !isPaymentRejected &&
    (isDelivered ||
      liveOrder?.delivery_telegram_status === 'picked_up' ||
      statusStr.includes('camino'));
  const isDriverAssigned =
    !isPaymentRejected &&
    (isOutForDelivery ||
      Boolean(liveOrder?.delivery_driver_name) ||
      liveOrder?.delivery_telegram_status === 'assigned');
  const isProcessing =
    !isPaymentRejected &&
    (isDriverAssigned ||
      statusStr.includes('preparando') ||
      statusStr.includes('empacando') ||
      statusStr.includes('listo') ||
      statusStr.includes('enviado') ||
      statusStr.includes('proceso'));
  const isPaymentApproved = !isPaymentRejected && (payStatusStr === 'approved' || isProcessing);

  const trackingSteps = [
    {
      title: 'Pedido Realizado',
      subtitle: liveOrder?.date ? new Date(liveOrder.date).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' }) : 'Recién registrado',
      done: true
    },
    {
      title: isPaymentReview
        ? 'Revisión de Pago Móvil (En Apelación)'
        : isPaymentRejected
          ? 'Revisión de Pago Móvil (Rechazado)'
          : 'Revisión de Pago Móvil',
      subtitle: isPaymentReview
        ? 'El comercio marcó el pago en revisión (tercero/sospechoso). Envía tu apelación por WhatsApp.'
        : isPaymentRejected
          ? 'El comercio marcó el comprobante como inválido o falso'
          : isPaymentApproved
            ? 'Pago móvil verificado por el comercio'
            : 'El comercio está verificando tu comprobante de pago',
      done: isPaymentApproved,
      isPaymentStep: true
    },
    {
      title: 'En Preparación',
      subtitle: isProcessing ? 'El picker está empacando tu pedido' : 'Pendiente por confirmar en tienda',
      done: isProcessing
    },
    {
      title: 'Un delivery aceptó tu pedido',
      subtitle: liveOrder?.delivery_driver_name
        ? `Motorizado: ${liveOrder.delivery_driver_name}${liveOrder.delivery_driver_moto ? ` · ${liveOrder.delivery_driver_moto}` : ''}`
        : (isDriverAssigned ? 'Repartidor asignado en camino a la tienda' : 'Esperando que un repartidor acepte el viaje'),
      done: isDriverAssigned
    },
    {
      title: 'En Camino hacia ti',
      subtitle: isOutForDelivery
        ? 'El repartidor ya retiró tu paquete en la tienda y va en ruta'
        : 'Esperando que el repartidor retire el paquete en tienda',
      done: isOutForDelivery
    },
    {
      title: 'Entregado',
      subtitle: isDelivered ? 'Entrega completada con éxito' : 'Pendiente de entrega',
      done: isDelivered
    }
  ];

  return (
    <div className="fixed inset-0 z-[120] flex flex-col justify-end md:flex-row md:justify-end">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="w-full h-[100dvh] md:h-full md:max-w-[460px] relative z-10 shadow-2xl flex flex-col overflow-hidden bg-[#f7f9fc] md:border-l border-slate-200/80">
        {/* Header limpio estilo app */}
        {flowStep !== 4 && flowStep !== 6 && (
          <div className="px-5 py-4 flex items-center justify-between bg-white border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleBack}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Volver"
              >
                {flowStep === 1 ? <X size={20} /> : <ArrowLeft size={20} />}
              </button>
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                {renderHeaderTitle()}
              </h2>
            </div>

            {flowStep <= 3 && config?.logoUrl && (
              <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 bg-white">
                <img src={resolveImageUrl(config.logoUrl)} alt="Tienda" className="w-full h-full object-cover" />
              </div>
            )}
          </div>
        )}

        {/* Stepper superior en Páginas 2 y 3 */}
        {(flowStep === 2 || flowStep === 3) && (
          <div className="px-6 py-3 bg-white border-b border-slate-100 flex items-center justify-between text-xs shrink-0">
            {[
              { num: 1, label: 'Envío', active: flowStep === 2, done: flowStep > 2 },
              { num: 2, label: 'Pago', active: flowStep === 3, done: flowStep > 3 },
              { num: 3, label: 'Confirmación', active: false, done: false }
            ].map((st, i) => (
              <div key={st.num} className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition-colors ${
                    st.active || st.done ? 'text-white' : 'bg-slate-100 text-slate-400'
                  }`}
                  style={st.active || st.done ? { backgroundColor: primaryColor || '#2563eb' } : {}}
                >
                  {st.done ? <Check size={12} /> : st.num}
                </span>
                <span className={`font-semibold ${st.active ? 'text-slate-900' : 'text-slate-400'}`}>
                  {st.label}
                </span>
                {i < 2 && <div className="w-6 h-[1px] bg-slate-200 mx-1 hidden sm:block" />}
              </div>
            ))}
          </div>
        )}

        {/* Barra de presupuesto si aplica */}
        {customerBudgetLimit > 0 && flowStep <= 2 && (
          <div className={`px-5 py-2 border-b text-xs flex flex-col gap-1 shrink-0 ${
            cartSubtotal >= customerBudgetLimit ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}>
            <div className="flex items-center justify-between font-bold">
              <span>Presupuesto límite:</span>
              <span>${cartSubtotal.toFixed(2)} / ${customerBudgetLimit.toFixed(2)} USD</span>
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${cartSubtotal >= customerBudgetLimit ? 'bg-rose-500' : 'bg-amber-500'}`}
                style={{ width: `${Math.min(100, (cartSubtotal / customerBudgetLimit) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Cuerpo scrolleable */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {/* ================= PÁGINA 1: TU CARRITO ================= */}
          {flowStep === 1 && (
            totalCartItems === 0 ? (
              <div className="text-center py-16 flex flex-col items-center">
                <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center mb-6 shadow-sm border border-slate-100">
                  <Package size={40} className="text-slate-300" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">Tu carrito está vacío</h3>
                <p className="text-slate-500 text-sm mb-8 max-w-[240px]">
                  Explora el catálogo de la tienda y agrega tus productos favoritos.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-8 py-3.5 rounded-full text-xs font-bold uppercase tracking-wider shadow-md cursor-pointer"
                  style={{ backgroundColor: primaryColor, color: primaryTextColor }}
                >
                  Descubrir Productos
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {Object.entries(cart).map(([id, qty]) => {
                  const p = products.find(prod => prod.id === id);
                  if (!p) return null;
                  const unitPrice = p.is_offer ? p.discount_price : p.price;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-3.5 bg-white p-3.5 rounded-2xl border border-slate-100 shadow-2xs"
                    >
                      <div className="w-18 h-18 rounded-xl bg-slate-50 border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                        {p.image_url ? (
                          <img src={resolveImageUrl(p.image_url)} alt={p.name} className="w-full h-full object-contain p-1" />
                        ) : (
                          <Package size={24} className="text-slate-300" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{p.name}</h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.category || 'Producto'}{p.unit ? ` · ${p.unit}` : ''}
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 mt-1">
                          ${(Number(unitPrice) * qty).toFixed(2)}
                        </p>

                        <div className="mt-2 inline-flex items-center gap-3 bg-slate-50 border border-slate-200/80 rounded-full px-2.5 py-1">
                          <button
                            type="button"
                            onClick={() => removeFromCart(p.id, p.step_size)}
                            className="w-5 h-5 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="text-xs font-bold text-slate-900 min-w-[14px] text-center">{qty}</span>
                          <button
                            type="button"
                            onClick={() => addToCart(p.id, p.step_size)}
                            className="w-5 h-5 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromCart(p.id, cart[p.id])}
                        className="p-2 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer self-center"
                        title="Eliminar producto"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* ================= PÁGINA 2: CHECKOUT / ENVÍO Y GPS ================= */}
          {flowStep === 2 && (
            <div className="space-y-4">
              {/* Selector Delivery vs Retiro en tienda */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setDeliveryMode?.('delivery')}
                  className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    deliveryMode === 'delivery' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  <Bike size={14} /> Delivery
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryMode?.('pickup')}
                  className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    deliveryMode === 'pickup' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  <Store size={14} /> Retiro en tienda
                </button>
              </div>

              {/* Selector Moto / Carro si la agencia ofrece ambos */}
              {deliveryMode === 'delivery' && storeAgency?.car_enabled && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-bold text-slate-500">Tipo de vehículo</span>
                  <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setDeliveryVehicle?.('moto')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        deliveryVehicle === 'moto' ? 'bg-blue-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Moto
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryVehicle?.('car')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        deliveryVehicle === 'car' ? 'bg-blue-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Carro
                    </button>
                  </div>
                </div>
              )}

              {/* Banner de validación de cobertura dibujada por la agencia */}
              {deliveryMode === 'delivery' && deliveryCoverage?.checked && (
                deliveryCoverage.inCoverage ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-emerald-800">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">
                        Cobertura confirmada · {deliveryCoverage.zoneName || deliveryCoverage.label}
                      </p>
                      <p className="text-[11px] text-emerald-700 mt-0.5">
                        {storeAgency?.name || 'Agencia aliada'}
                        {deliveryCoverage.distanceKm ? ` · ~${deliveryCoverage.distanceKm} km` : ''}
                        {deliveryCoverage.estimatedMin ? ` · ~${deliveryCoverage.estimatedMin} min` : ''}
                        {deliveryCoverage.price > 0 ? ` · Envío ${deliveryCoverage.symbol}${Number(deliveryCoverage.price).toFixed(2)}` : ''}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2.5 text-xs text-amber-900">
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-black">Tu ubicación está fuera de cobertura</p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          {storeAgency?.name || 'La agencia de delivery'} no cubre esta zona ({deliveryCoverage.label}). Cambia la ubicación o retira directamente en tienda.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeliveryMode?.('pickup')}
                      className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer"
                    >
                      Cambiar a Retiro en tienda (Gratis)
                    </button>
                  </div>
                )
              )}

              {deliveryMode === 'pickup' ? (
                <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-1.5 text-xs">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Store size={15} className="text-blue-600" /> Retiro directo en tienda · Gratis ($0.00)
                  </p>
                  <p className="text-slate-600">
                    {config?.location?.address || config?.expediente?.address || 'Recibirás la dirección exacta y el código al confirmar tu pedido.'}
                  </p>
                </div>
              ) : (
              <div className="space-y-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">Dirección de Envío</h3>

                {/* Direcciones guardadas si existen */}
                {currentCustomer?.addresses?.length > 0 && !isAddingNewAddress ? (
                  <div className="space-y-2">
                    {currentCustomer.addresses.map(addr => {
                      const isSelected = checkoutAddress === addr.address;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => {
                            setCheckoutAddress(addr.address);
                            setCheckoutLocation((addr.lat && addr.lng) ? { lat: addr.lat, lng: addr.lng } : null);
                          }}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            isSelected ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900">{addr.name}</span>
                            {addr.lat && addr.lng && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">GPS</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{addr.address}</p>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setIsAddingNewAddress(true)}
                      className="w-full py-2 text-xs font-bold text-blue-600 bg-blue-50/60 hover:bg-blue-50 rounded-xl border border-dashed border-blue-300 cursor-pointer"
                    >
                      + Usar otra dirección o GPS
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">Nombre completo</label>
                      <input
                        type="text"
                        value={checkoutName}
                        onChange={e => setCheckoutName(e.target.value)}
                        placeholder="Ej. María Pérez"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-500 outline-none"
                      />
                    </div>

                    {/* Selector claro de 2 modos: GPS o Manual */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-semibold text-slate-400">¿Cómo deseas indicar tu ubicación?</label>
                        {currentCustomer?.addresses?.length > 0 && (
                          <button type="button" onClick={() => setIsAddingNewAddress(false)} className="text-[11px] font-bold text-blue-600 cursor-pointer">
                            Ver guardadas
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setAddressMode('gps')}
                          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            addressMode === 'gps' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                          }`}
                        >
                          <Navigation size={13} /> Usar GPS
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddressMode('manual');
                            setCheckoutLocation(null);
                          }}
                          className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            addressMode === 'manual' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                          }`}
                        >
                          <MapPin size={13} /> Dirección Manual
                        </button>
                      </div>
                    </div>

                    {addressMode === 'gps' ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={getLocationFromGPS}
                          disabled={gpsLoading}
                          className={`w-full py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            checkoutLocation
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          {gpsLoading ? <Loader2 size={15} className="animate-spin" /> : checkoutLocation ? <CheckCircle2 size={15} /> : <Navigation size={15} />}
                          <span>
                            {gpsLoading
                              ? 'Obteniendo tu ubicación actual...'
                              : checkoutLocation
                                ? 'Ubicación actual capturada (Toca para actualizar)'
                                : 'Usar mi ubicación actual'}
                          </span>
                        </button>
                        {checkoutLocation && (
                          <p className="text-[11px] text-emerald-700 font-medium text-center">
                            Coordenadas listas para el repartidor.
                          </p>
                        )}
                        {gpsError && (
                          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                            {gpsError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Ciudad</label>
                            <input
                              type="text"
                              value={checkoutCity}
                              onChange={e => {
                                const cityVal = e.target.value;
                                setCheckoutCity(cityVal);
                                const parts = [manualStreet, manualParish, cityVal].map(s => s.trim()).filter(Boolean);
                                setCheckoutAddress(parts.join(', '));
                              }}
                              placeholder="Ej. Cagua"
                              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-500 outline-none"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Parroquia / Sector</label>
                            <input
                              type="text"
                              value={manualParish}
                              onChange={e => {
                                const parishVal = e.target.value;
                                setManualParish(parishVal);
                                const parts = [manualStreet, parishVal, checkoutCity].map(s => s.trim()).filter(Boolean);
                                setCheckoutAddress(parts.join(', '));
                              }}
                              placeholder="Ej. Ciudad Jardín"
                              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-500 outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-400 block mb-1">Dirección exacta (Calle, casa/edificio, referencia)</label>
                          <textarea
                            rows={2}
                            value={manualStreet}
                            onChange={e => {
                              const streetVal = e.target.value;
                              setManualStreet(streetVal);
                              const parts = [streetVal, manualParish, checkoutCity].map(s => s.trim()).filter(Boolean);
                              setCheckoutAddress(parts.join(', '));
                            }}
                            placeholder="Ej. Calle Bolívar, Casa #14, frente a la panadería..."
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-500 outline-none resize-none"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">Teléfono para el delivery (Opcional)</label>
                      <input
                        type="tel"
                        value={checkoutPhone}
                        onChange={e => setCheckoutPhone(e.target.value)}
                        placeholder="0414-0000000"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 font-medium focus:bg-white focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Resumen del Pedido con Editar */}
              <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-slate-900">Resumen del Pedido</h4>
                  <button
                    type="button"
                    onClick={() => setFlowStep(1)}
                    className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Editar
                  </button>
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {Object.entries(cart).map(([id, qty]) => {
                    const p = products.find(prod => prod.id === id);
                    if (!p) return null;
                    const price = p.is_offer ? p.discount_price : p.price;
                    return (
                      <div key={id} className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 truncate pr-2">{qty}x {p.name}</span>
                        <span className="font-bold text-slate-900 shrink-0">${(Number(price) * qty).toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>Flete / Delivery</span>
                    <span className="font-bold text-emerald-600">
                      {shippingCost === 0 ? 'Gratis' : `$${shippingCost.toFixed(2)}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1">
                    <span>Total</span>
                    <span>${finalCartTotal.toFixed(2)}</span>
                  </div>
                </div>
              </div>
              </div>
              )}
            </div>
          )}

          {/* ================= PÁGINA 3: MÉTODO DE PAGO ================= */}
          {flowStep === 3 && (
            <div className="space-y-3">
              {/* Tarjetas de selección estilo radio */}
              {config?.paymentProfile?.paymentMobile !== false && (
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod('pago_movil')}
                  className={`w-full p-4 rounded-2xl border bg-white flex items-center justify-between transition-all cursor-pointer ${
                    selectedPaymentMethod === 'pago_movil' ? 'border-blue-600 ring-2 ring-blue-600/10' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      selectedPaymentMethod === 'pago_movil' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'
                    }`}>
                      {selectedPaymentMethod === 'pago_movil' && <Check size={12} />}
                    </span>
                    <div className="text-left">
                      <p className="text-sm font-bold text-slate-900">Pago Móvil</p>
                      <p className="text-[11px] text-slate-400">Bs. {(finalCartTotal * effectiveRate).toFixed(2)} (Tasa {effectiveRate})</p>
                    </div>
                  </div>
                  <Smartphone size={20} className="text-blue-600" />
                </button>
              )}

              {(config?.paymentProfile?.binanceActive !== false) && (
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod('binance')}
                  className={`w-full p-4 rounded-2xl border bg-white flex items-center justify-between transition-all cursor-pointer ${
                    selectedPaymentMethod === 'binance' ? 'border-amber-500 ring-2 ring-amber-500/10' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      selectedPaymentMethod === 'binance' ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-300'
                    }`}>
                      {selectedPaymentMethod === 'binance' && <Check size={12} />}
                    </span>
                    <div className="text-left">
                      <p className="text-sm font-bold text-slate-900">Binance Pay (USDT)</p>
                      <p className="text-[11px] text-slate-400">Pago directo sin comisión</p>
                    </div>
                  </div>
                  <span className="text-xs font-black px-2 py-1 rounded-lg bg-amber-100 text-amber-800">USDT</span>
                </button>
              )}

              {config?.paymentProfile?.zelleActive && (
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod('zelle')}
                  className={`w-full p-4 rounded-2xl border bg-white flex items-center justify-between transition-all cursor-pointer ${
                    selectedPaymentMethod === 'zelle' ? 'border-purple-600 ring-2 ring-purple-600/10' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      selectedPaymentMethod === 'zelle' ? 'border-purple-600 bg-purple-600 text-white' : 'border-slate-300'
                    }`}>
                      {selectedPaymentMethod === 'zelle' && <Check size={12} />}
                    </span>
                    <div className="text-left">
                      <p className="text-sm font-bold text-slate-900">Zelle</p>
                      <p className="text-[11px] text-slate-400">${finalCartTotal.toFixed(2)} USD</p>
                    </div>
                  </div>
                  <Zap size={20} className="text-purple-600" />
                </button>
              )}

              {/* Panel de detalles según el método seleccionado */}
              {(selectedPaymentMethod === 'pago_movil' || selectedPaymentMethod === 'binance' || selectedPaymentMethod === 'zelle') && (
                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-3 mt-2">
                  {selectedPaymentMethod === 'pago_movil' && (
                    <>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Banco:</span>
                          <span className="font-bold text-slate-900">{config?.paymentProfile?.pmBank || 'Consultar'}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Teléfono:</span>
                          <button
                            type="button"
                            onClick={() => copyText(config?.paymentProfile?.pmPhone || config?.expediente?.whatsapp, 'phone')}
                            className="font-bold text-blue-600 flex items-center gap-1 cursor-pointer"
                          >
                            {config?.paymentProfile?.pmPhone || config?.expediente?.whatsapp || 'Consultar'}
                            <Copy size={11} />
                          </button>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Cédula / RIF:</span>
                          <button
                            type="button"
                            onClick={() => copyText(config?.paymentProfile?.pmId, 'id')}
                            className="font-bold text-blue-600 flex items-center gap-1 cursor-pointer"
                          >
                            {config?.paymentProfile?.pmId || 'Consultar'}
                            <Copy size={11} />
                          </button>
                        </div>
                        {copiedField && <p className="text-[10px] text-emerald-600 font-bold text-right">¡Copiado!</p>}
                      </div>

                      {VENEZUELA_BANKS.length > 0 && (
                        <div>
                          <label className="text-[11px] font-semibold text-slate-500 block mb-1">Banco Emisor</label>
                          <select
                            value={paymentBank}
                            onChange={e => { setPaymentBank(e.target.value); setSelectedPaymentProfileIdx(''); }}
                            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none"
                          >
                            <option value="">Selecciona tu banco...</option>
                            {VENEZUELA_BANKS.map((b, i) => <option key={i} value={b}>{b}</option>)}
                          </select>
                        </div>
                      )}
                    </>
                  )}

                  {selectedPaymentMethod === 'binance' && (
                    <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 text-xs space-y-1.5">
                      <p className="font-bold text-slate-900">Datos Binance Pay (USDT)</p>
                      {config?.paymentProfile?.binanceId && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">Binance Pay ID:</span>
                          <button
                            type="button"
                            onClick={() => copyText(config.paymentProfile.binanceId, 'binanceId')}
                            className="font-bold text-amber-800 flex items-center gap-1 cursor-pointer"
                          >
                            {config.paymentProfile.binanceId}
                            <Copy size={11} />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Correo Binance:</span>
                        <button
                          type="button"
                          onClick={() => copyText(config?.paymentProfile?.binanceEmail || config?.expediente?.email, 'binanceEmail')}
                          className="font-bold text-slate-900 flex items-center gap-1 cursor-pointer"
                        >
                          {config?.paymentProfile?.binanceEmail || config?.expediente?.email || 'Solicitar al comercio'}
                          {(config?.paymentProfile?.binanceEmail || config?.expediente?.email) && <Copy size={11} />}
                        </button>
                      </div>
                      <p className="font-bold text-amber-800 pt-0.5">Monto exacto: ${finalCartTotal.toFixed(2)} USDT</p>
                    </div>
                  )}

                  {selectedPaymentMethod === 'zelle' && (
                    <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-200 text-xs space-y-1">
                      <p className="font-bold text-slate-900">Correo Zelle: {config?.paymentProfile?.zelleEmail}</p>
                      <p className="text-slate-600">Titular: {config?.paymentProfile?.zelleName}</p>
                      <p className="font-bold text-purple-800">Monto: ${finalCartTotal.toFixed(2)} USD</p>
                    </div>
                  )}

                  {/* Referencia + OCR + Capture */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-500">Número de Referencia</label>
                      {ocrStatus === 'analyzing' && <span className="text-[10px] text-amber-600 font-bold animate-pulse">Leyendo capture...</span>}
                      {ocrStatus === 'success' && <span className="text-[10px] text-emerald-600 font-bold">Detectada</span>}
                    </div>
                    <input
                      type="text"
                      value={paymentReference}
                      onChange={e => {
                        const val = e.target.value;
                        setPaymentReference(val);
                        if (val.trim().length >= 4) checkDuplicateReference(val);
                        else setDuplicateRefError(null);
                      }}
                      placeholder="Ej. 123456"
                      className={`w-full px-3.5 py-2.5 border rounded-xl text-sm font-mono font-bold outline-none ${
                        duplicateRefError ? 'border-red-500 bg-red-50 text-red-900' : 'border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    />
                    {duplicateRefError && (
                      <p className="text-[11px] text-red-600 font-bold mt-1 flex items-center gap-1">
                        <AlertTriangle size={12} /> {duplicateRefError}
                      </p>
                    )}
                    {isCheckingRef && <p className="text-[11px] text-slate-400 mt-1">Verificando referencia...</p>}
                    {ocrMessage && ocrStatus !== 'analyzing' && (
                      <p className={`text-[11px] mt-1 font-medium ${ocrStatus === 'invalid' ? 'text-red-600 bg-red-50 border border-red-200 rounded-lg p-2' : 'text-slate-500'}`}>
                        {ocrMessage}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Capture / Comprobante</label>
                    <div className={`relative p-4 border-2 border-dashed rounded-xl text-center cursor-pointer ${
                      ocrStatus === 'invalid' ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/40'
                    }`}>
                      <input type="file" accept="image/*" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                      {receiptUrl ? (
                        <div className="flex items-center justify-center gap-3">
                          <img src={receiptUrl} alt="Capture" className="w-12 h-12 rounded-lg object-cover border border-emerald-400" />
                          <div className="text-left">
                            <p className="text-xs font-bold text-emerald-700">Comprobante verificado</p>
                            <p className="text-[10px] text-slate-400">Toca para cambiar</p>
                          </div>
                        </div>
                      ) : receiptFile ? (
                        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                          <Loader2 size={16} className="animate-spin" /> Validando comprobante...
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1">
                          <UploadCloud size={22} className="text-blue-600" />
                          <span className="text-xs font-bold text-slate-700">Subir captura del comprobante</span>
                          <span className="text-[10px] text-slate-400">Solo capturas de Pago Móvil, Binance Pay o Zelle</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
                <ShieldCheck size={14} className="text-blue-600" />
                <span>Tu información de pago está segura y encriptada</span>
              </div>
            </div>
          )}

          {/* ================= PÁGINA 4: PEDIDO REALIZADO CON ÉXITO ================= */}
          {flowStep === 4 && (
            <div className="min-h-full flex flex-col items-center justify-center text-center py-8 px-2 relative">
              <ConfettiCelebration duration={4000} />

              <div
                className="w-20 h-20 rounded-full flex items-center justify-center text-white shadow-xl mb-6 animate-bounce"
                style={{ backgroundColor: primaryColor || '#2563eb' }}
              >
                <Check size={38} strokeWidth={3} />
              </div>

              <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
                ¡Pedido Realizado con Éxito!
              </h2>
              <p className="text-sm text-slate-500 mb-1 max-w-xs">
                Gracias por tu compra
              </p>
              <p className="text-sm font-bold text-slate-800 mb-8">
                Tu número de orden es <span className="font-mono text-blue-600">#{lastPlacedOrder?.id}</span>
              </p>

              <div className="w-full max-w-xs space-y-3">
                <button
                  type="button"
                  onClick={() => setFlowStep(5)}
                  className="w-full py-3.5 rounded-full text-sm font-bold shadow-lg transition-transform active:scale-95 cursor-pointer"
                  style={{ backgroundColor: primaryColor || '#2563eb', color: primaryTextColor }}
                >
                  Ver Detalles y Rastrear Pedido
                </button>
                <button
                  type="button"
                  onClick={onContinueShopping}
                  className="w-full py-3.5 rounded-full text-sm font-bold bg-white border border-slate-200 text-blue-600 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Seguir Comprando
                </button>
              </div>
            </div>
          )}

          {/* ================= PÁGINA 5: RASTREA TU PEDIDO ================= */}
          {flowStep === 5 && (() => {
            const storeWaPhone = resolveStoreWhatsApp(config);
            const orderCode = liveOrder?.id || lastPlacedOrder?.id;
            const disputeMsg = `Hola, tengo una disputa con la verificación del pago de mi pedido #${orderCode}.`;
            const storeWaUrl = storeWaPhone ? buildWhatsAppUrl(storeWaPhone, disputeMsg) : null;
            const platformWaUrl = buildWhatsAppUrl('04243592392', disputeMsg);

            return (
            <div className="space-y-4">
              {isPaymentRejected && (
                <div className="bg-red-50 border-2 border-red-400 rounded-2xl p-4 space-y-3 shadow-sm animate-in fade-in duration-200">
                  <div className="flex items-start gap-2.5 text-red-800">
                    <AlertTriangle size={20} className="text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-extrabold text-red-900">
                        {isPaymentReview
                          ? 'Apelación de Pago — Comprobante en Revisión'
                          : 'Disputa de Pago — Comprobante no verificado'}
                      </p>
                      <p className="text-xs text-red-700 mt-0.5 leading-relaxed">
                        {isPaymentReview
                          ? 'El comercio marcó tu Pago Móvil en revisión (pago de tercero o sospechoso). Contáctate por WhatsApp con el comercio o soporte para enviar tu apelación y verificar el pago.'
                          : 'El comercio indicó que el pago móvil enviado es incorrecto o falso. Comunícate directamente por nuestros canales de WhatsApp para apelar o resolver esta disputa.'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {storeWaUrl && (
                      <a
                        href={storeWaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Phone size={14} /> WhatsApp del Comercio (Apelar)
                      </a>
                    )}
                    <a
                      href={platformWaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 rounded-xl bg-white hover:bg-red-100 text-red-700 border border-red-300 text-xs font-bold flex items-center justify-center gap-2 shadow-2xs"
                    >
                      <Phone size={14} /> Soporte AxonMarket (WhatsApp)
                    </a>
                  </div>
                </div>
              )}

              <div className={`bg-white rounded-2xl p-4 border shadow-2xs ${isPaymentRejected ? 'border-red-300' : 'border-slate-100'}`}>
                <p className="text-xs font-bold text-slate-400 mb-4">
                  Orden <span className={`font-mono ${isPaymentRejected ? 'text-red-600' : 'text-slate-700'}`}>#{orderCode}</span>
                </p>

                <div className="space-y-4">
                  {trackingSteps.map((st, idx) => {
                    const isRejectedStep = isPaymentRejected && st.isPaymentStep;
                    return (
                    <div key={st.title} className="flex gap-3.5 relative">
                      {idx < trackingSteps.length - 1 && (
                        <div
                          className={`absolute left-[11px] top-6 bottom-[-18px] w-[2px] ${
                            isRejectedStep
                              ? 'bg-red-500'
                              : st.done
                                ? 'bg-blue-600'
                                : 'bg-slate-200'
                          }`}
                        />
                      )}
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 ${
                          isRejectedStep
                            ? 'bg-red-600 text-white'
                            : st.done
                              ? 'bg-blue-600 text-white'
                              : st.isPaymentStep
                                ? 'bg-amber-100 border-2 border-amber-400 text-amber-600'
                                : 'bg-white border-2 border-slate-200'
                        }`}
                      >
                        {isRejectedStep ? <X size={12} strokeWidth={3} /> : st.done ? <Check size={12} strokeWidth={3} /> : st.isPaymentStep ? <Clock size={12} /> : null}
                      </div>
                      <div className="pb-1">
                        <p className={`text-sm font-bold ${isRejectedStep ? 'text-red-700' : st.done ? 'text-slate-900' : st.isPaymentStep ? 'text-amber-700' : 'text-slate-400'}`}>
                          {st.title}
                        </p>
                        <p className={`text-xs ${isRejectedStep ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>{st.subtitle}</p>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* PIN de Entrega */}
              {(liveOrder?.delivery_pin || liveOrder?.deliveryPin) && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-blue-700">PIN Secreto de Entrega</p>
                    <p className="text-xs text-blue-900">Entrégalo al repartidor al recibir</p>
                  </div>
                  <span className="text-xl font-black font-mono tracking-widest text-blue-700">
                    {liveOrder.delivery_pin || liveOrder.deliveryPin}
                  </span>
                </div>
              )}

              {/* Dirección de Envío */}
              <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <MapPin size={18} />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-400">Dirección de Entrega</p>
                  <p className="text-sm font-semibold text-slate-800 mt-0.5">
                    {liveOrder?.address || checkoutAddress || 'Retiro en tienda'}
                  </p>
                </div>
              </div>

              {/* Tarjeta visual / interactiva de Mapa de Ruta */}
              <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                    <Truck size={15} className="text-blue-600" /> Mapa de Ruta
                  </span>
                  {trackingMapsUrl && (
                    <a
                      href={trackingMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-blue-600 hover:underline"
                    >
                      Abrir en Google Maps
                    </a>
                  )}
                </div>

                {isOutForDelivery && (hasStoreCoords || hasDestCoords) ? (
                  <div className="space-y-2">
                    {remainingKm && (
                      <div className="flex items-center justify-between text-[11px] bg-blue-50 text-blue-800 px-3 py-1.5 rounded-xl font-bold">
                        <span>{hasDriverCoords ? 'Faltan por recorrer:' : 'Distancia total de ruta:'}</span>
                        <span>{remainingKm} km</span>
                      </div>
                    )}
                    <div className="h-52 w-full rounded-xl overflow-hidden border border-slate-200 relative z-0">
                      <MapContainer
                        center={
                          hasStoreCoords && hasDestCoords
                            ? [(storeLat + destLat) / 2, (storeLng + destLng) / 2]
                            : hasDestCoords
                              ? [destLat, destLng]
                              : [storeLat, storeLng]
                        }
                        zoom={14}
                        scrollWheelZoom={false}
                        style={{ height: '100%', width: '100%' }}
                      >
                        <TileLayer
                          attribution="&copy; OpenStreetMap"
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        {hasRouteStart && hasDestCoords && (
                          <FitRouteBounds points={routeCoords || [[routeStartLat, routeStartLng], [destLat, destLng]]} />
                        )}
                        {hasStoreCoords && (
                          <Marker position={[storeLat, storeLng]} icon={storeMapIcon}>
                            <Popup>Tienda: {config?.storeName || config?.name || 'Comercio'}</Popup>
                          </Marker>
                        )}
                        {(hasDriverCoords || hasStoreCoords) && (
                          <Marker
                            position={
                              hasDriverCoords
                                ? [driverLat, driverLng]
                                : [storeLat, storeLng]
                            }
                            icon={motoMapIcon}
                          >
                            <Popup>
                              {hasDriverCoords
                                ? `${liveOrder?.delivery_driver_name || 'Repartidor'} (Ubicación real)`
                                : `${liveOrder?.delivery_driver_name || 'Repartidor'} en tienda`}
                            </Popup>
                          </Marker>
                        )}
                        {hasDestCoords && (
                          <Marker position={[destLat, destLng]} icon={destMapIcon}>
                            <Popup>Tu dirección de entrega</Popup>
                          </Marker>
                        )}
                        {hasRouteStart && hasDestCoords && (
                          <Polyline
                            positions={routeCoords || [[routeStartLat, routeStartLng], [destLat, destLng]]}
                            pathOptions={{ color: '#2563eb', weight: 4 }}
                          />
                        )}
                      </MapContainer>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsFullMapOpen(true)}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Maximize2 size={14} /> Ver Mapa Completo
                    </button>
                  </div>
                ) : (
                  <div className="h-28 rounded-xl bg-gradient-to-br from-slate-100 via-blue-50 to-slate-100 border border-slate-200/70 flex flex-col items-center justify-center px-6 relative overflow-hidden gap-1.5">
                    <div className="w-full flex items-center justify-between">
                      <div className="flex flex-col items-center z-10">
                        <Store size={20} className="text-slate-700" />
                        <span className="text-[10px] font-bold text-slate-500 mt-1">Tienda</span>
                      </div>
                      <div className="flex-1 border-t-2 border-dashed border-blue-400 mx-3 relative">
                        <Truck size={18} className="text-blue-600 absolute -top-2.5 left-1/2 -translate-x-1/2 bg-blue-50 px-0.5" />
                      </div>
                      <div className="flex flex-col items-center z-10">
                        <MapPin size={22} className="text-blue-600" />
                        <span className="text-[10px] font-bold text-slate-500 mt-1">Destino</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium">
                      El mapa de ruta se activará cuando el motorizado salga de la tienda.
                    </span>
                  </div>
                )}
              </div>

            </div>
            );
          })()}

          {/* ================= PÁGINA 6: ENTREGA COMPLETADA (AUTO-RETORNO) ================= */}
          {flowStep === 6 && (
            <div className="min-h-full flex flex-col items-center justify-center text-center py-8 px-4 relative">
              <ConfettiCelebration duration={3800} />

              <div className="w-24 h-24 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xl shadow-emerald-600/25 mb-6 animate-bounce">
                <Check size={46} strokeWidth={3.2} />
              </div>

              <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
                ¡Gracias por tu compra!
              </h2>
              <p className="text-sm text-slate-500 mb-6 max-w-xs">
                Tu pedido fue entregado con éxito. Regresando a la vitrina de la tienda...
              </p>

              <button
                type="button"
                onClick={onContinueShopping}
                className="w-full max-w-xs py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-lg cursor-pointer"
              >
                Volver a la Tienda
              </button>
            </div>
          )}
        </div>

        {/* Footer fijo para Página 5 (Confirmar entrega siempre visible en pantalla) */}
        {flowStep === 5 && !isPaymentRejected && onConfirmCustomerDelivery && (
          <div className="px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-slate-100 shrink-0 space-y-1.5">
            {isDelivered || liveOrder?.customer_confirmed === 1 ? (
              <div className="w-full py-3.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-sm font-bold flex items-center justify-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600" />
                <span>{isDelivered ? '¡Gracias por tu compra! · Pedido Entregado' : 'Entrega Confirmada por ti'}</span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!isOutForDelivery}
                  onClick={async () => {
                    if (!isOutForDelivery) return;
                    setLiveOrder(prev => prev ? { ...prev, customer_confirmed: 1 } : prev);
                    await onConfirmCustomerDelivery(liveOrder.id);
                  }}
                  className={`w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                    isOutForDelivery
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg cursor-pointer'
                      : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <CheckCircle2 size={18} />
                  <span>Confirmar que Recibí mi Pedido</span>
                </button>
                {!isOutForDelivery && (
                  <p className="text-[11px] text-center text-slate-400 font-medium">
                    Se habilitará cuando tu pedido esté en camino hacia ti.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Footer fijo para Páginas 1, 2 y 3 */}
        {(flowStep === 1 || flowStep === 2 || flowStep === 3) && totalCartItems > 0 && (
          <div className="px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white border-t border-slate-100 shrink-0 space-y-3">
            {flowStep === 1 && (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-800">${cartSubtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Envío</span>
                  <span className="font-semibold text-slate-800">${shippingCost.toFixed(2)}</span>
                </div>
                {appliedDiscount && (
                  <div className="flex justify-between text-emerald-600 text-xs font-bold">
                    <span>Descuento</span>
                    <span>-${discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold text-slate-900 pt-1 border-t border-slate-100">
                  <span>Total</span>
                  <span>${finalCartTotal.toFixed(2)}</span>
                </div>
              </div>
            )}

            {storeClosed ? (
              <div className="w-full py-3.5 px-4 rounded-full text-center text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                {storeSchedule?.status === 'closing'
                  ? `No se aceptan pedidos. ${storeSchedule.message}`
                  : `Tienda Cerrada. Horario: ${config?.scheduleProfile?.openTime} - ${config?.scheduleProfile?.closeTime}`}
              </div>
            ) : flowStep === 1 ? (
              !currentCustomer ? (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  style={{ backgroundColor: primaryColor || '#2563eb', color: primaryTextColor }}
                >
                  <User size={17} /> Ingresar para Comprar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentCustomer.phone || !currentCustomer.docId || !currentCustomer.address || !currentCustomer.name) {
                      onRequireWizard();
                    } else {
                      setFlowStep(2);
                    }
                  }}
                  className="w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  style={{ backgroundColor: primaryColor || '#2563eb', color: primaryTextColor }}
                >
                  <span>Continuar al Checkout</span>
                  <ArrowRight size={17} />
                </button>
              )
            ) : flowStep === 2 ? (() => {
              const outOfCoverage = deliveryMode === 'delivery' && deliveryCoverage?.checked && deliveryCoverage.inCoverage === false;
              const canContinue = deliveryMode === 'pickup' || (Boolean(checkoutAddress) && !outOfCoverage);
              return (
                <button
                  type="button"
                  disabled={!canContinue}
                  onClick={() => setFlowStep(3)}
                  className={`w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                    canContinue ? 'shadow-lg cursor-pointer' : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                  style={canContinue ? { backgroundColor: primaryColor || '#2563eb', color: primaryTextColor } : {}}
                >
                  <span>{outOfCoverage ? 'Fuera de zona de delivery' : 'Continuar al Pago'}</span>
                  {!outOfCoverage && <ArrowRight size={17} />}
                </button>
              );
            })() : (
              <button
                type="button"
                disabled={isSubmittingOrder || Boolean(duplicateRefError)}
                onClick={onSubmitOrder}
                className="w-full py-3.5 rounded-full text-sm font-bold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: duplicateRefError ? '#dc2626' : (primaryColor || '#2563eb'), color: primaryTextColor }}
              >
                {isSubmittingOrder ? <Loader2 size={18} className="animate-spin" /> : null}
                <span>{isSubmittingOrder ? 'Procesando...' : duplicateRefError ? 'Referencia Duplicada' : 'Confirmar Pago'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Modal de Mapa Completo en Pantalla Completa */}
      {isFullMapOpen && isOutForDelivery && (hasStoreCoords || hasDestCoords) && (
        <div className="fixed inset-0 z-[200] bg-white flex flex-col">
          <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
            <div>
              <p className="text-sm font-extrabold text-slate-900">Ruta de Entrega en Vivo</p>
              {remainingKm && (
                <p className="text-xs font-semibold text-blue-600">
                  {hasDriverCoords ? `Faltan ${remainingKm} km` : `Distancia: ${remainingKm} km`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {trackingMapsUrl && (
                <a
                  href={trackingMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold"
                >
                  Google Maps
                </a>
              )}
              <button
                type="button"
                onClick={() => setIsFullMapOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 w-full relative">
            <MapContainer
              center={
                hasStoreCoords && hasDestCoords
                  ? [(storeLat + destLat) / 2, (storeLng + destLng) / 2]
                  : hasDestCoords
                    ? [destLat, destLng]
                    : [storeLat, storeLng]
              }
              zoom={14}
              scrollWheelZoom={true}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer
                attribution="&copy; OpenStreetMap"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {hasRouteStart && hasDestCoords && (
                <FitRouteBounds points={routeCoords || [[routeStartLat, routeStartLng], [destLat, destLng]]} />
              )}
              {hasStoreCoords && (
                <Marker position={[storeLat, storeLng]} icon={storeMapIcon}>
                  <Popup>Tienda: {config?.storeName || config?.name || 'Comercio'}</Popup>
                </Marker>
              )}
              {(hasDriverCoords || hasStoreCoords) && (
                <Marker
                  position={
                    hasDriverCoords
                      ? [driverLat, driverLng]
                      : [storeLat, storeLng]
                  }
                  icon={motoMapIcon}
                >
                  <Popup>
                    {hasDriverCoords
                      ? `${liveOrder?.delivery_driver_name || 'Repartidor'} (Ubicación real)`
                      : `${liveOrder?.delivery_driver_name || 'Repartidor'} en tienda`}
                  </Popup>
                </Marker>
              )}
              {hasDestCoords && (
                <Marker position={[destLat, destLng]} icon={destMapIcon}>
                  <Popup>Tu dirección de entrega</Popup>
                </Marker>
              )}
              {hasRouteStart && hasDestCoords && (
                <Polyline
                  positions={routeCoords || [[routeStartLat, routeStartLng], [destLat, destLng]]}
                  pathOptions={{ color: '#2563eb', weight: 5 }}
                />
              )}
            </MapContainer>
          </div>
        </div>
      )}
    </div>
  );
}

