// ==============================================================================
// AXONMARKET — COMANDA DIGITAL MÓVIL DE PICKING & PACKING (/picking)
// Formato unificado 100% idéntico a AxonPOS (Diseño Luminous White & Axon Orange)
// Soporta listas largas (10+ productos) con scroll táctil fluido sin trabas
// ==============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  Package,
  Clock,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  CheckSquare,
  Square,
  Printer,
  Box,
  ShieldCheck,
  MapPin,
  ScanBarcode,
  Image as ImageIcon,
  FileText,
  AlertTriangle,
  Phone,
  ShoppingBag,
  RefreshCw,
  Truck,
  Check,
  User,
  KeyRound,
  LogOut,
  UserPlus,
  Trash2,
  Lock,
  Filter
} from 'lucide-react';
import { supabase } from '../../presupuesto/utils/supabaseClient';
import { sendDeliveryRequest } from '../../delivery/utils/telegramService';

// Utilidades hápticas y de audio para confirmación táctil en móvil
const triggerHaptic = (pattern) => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch (e) {}
  }
};

const playBeep = (freq = 880, duration = 0.08) => {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
};

export default function OrderPreparation() {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fiscalInvoicePicked, setFiscalInvoicePicked] = useState({});
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [activeTab, setActiveTab] = useState('PENDING'); // PENDING | IN_PROGRESS | PACKED
  const [channel, setChannel] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const knownOrderIdsRef = useRef(new Set());

  // Autenticación obligatoria de Empacadores por PIN (Estilo Cédula de Identidad)
  const [activeWorker, setActiveWorker] = useState(() => {
    try {
      const sess = sessionStorage.getItem('axon_active_picker');
      if (sess) return JSON.parse(sess);
      return null;
    } catch (e) {
      return null;
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(null);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [masterPinStep, setMasterPinStep] = useState('AUTH'); // 'AUTH' | 'REGISTER'
  const [masterPinInput, setMasterPinInput] = useState('');
  const [masterAuthError, setMasterAuthError] = useState(null);
  const [newPickerName, setNewPickerName] = useState('');
  const [newPickerPin, setNewPickerPin] = useState('');
  const [registerSuccess, setRegisterSuccess] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [isStaffLoading, setIsStaffLoading] = useState(false);
  const [selectedWorkerFilter, setSelectedWorkerFilter] = useState('ALL');

  // Sincronización y Detección Dinámica del Workspace (Tienda)
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlWs = params.get('workspace') || params.get('workspace_id') || params.get('ws') || params.get('storeId') || params.get('store');
      if (urlWs && urlWs !== 'null' && urlWs !== 'undefined' && urlWs !== 'default') {
        localStorage.setItem('activeWorkspace', urlWs);
        return urlWs;
      }
      return localStorage.getItem('activeWorkspace') || '';
    } catch {
      return localStorage.getItem('activeWorkspace') || '';
    }
  });
  const [storeName, setStoreName] = useState('Axon');

  // Habilitar scroll fluido y natural en body y html en móvil (sin bloqueos ni congelamientos)
  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflowY;
    const prevBodyOverflow = document.body.style.overflowY;
    const prevHtmlHeight = document.documentElement.style.height;
    const prevBodyHeight = document.body.style.height;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehaviorY;
    const prevBodyOverscroll = document.body.style.overscrollBehaviorY;
    const prevBodyTouch = document.body.style.touchAction;

    document.documentElement.style.overflowY = 'auto';
    document.documentElement.style.height = 'auto';
    document.documentElement.style.overscrollBehaviorY = 'auto';

    document.body.style.overflowY = 'auto';
    document.body.style.height = 'auto';
    document.body.style.touchAction = 'pan-y';
    document.body.style.overscrollBehaviorY = 'auto';

    return () => {
      document.documentElement.style.overflowY = prevHtmlOverflow;
      document.body.style.overflowY = prevBodyOverflow;
      document.documentElement.style.height = prevHtmlHeight;
      document.body.style.height = prevBodyHeight;
      document.documentElement.style.overscrollBehaviorY = prevHtmlOverscroll;
      document.body.style.overscrollBehaviorY = prevBodyOverscroll;
      document.body.style.touchAction = prevBodyTouch;
    };
  }, []);

  // Cargar nombre de la tienda según workspace activo
  useEffect(() => {
    const fetchStoreInfo = async () => {
      const targetWs = activeWorkspaceId || localStorage.getItem('activeWorkspace');
      if (!targetWs) return;
      try {
        const { data: ws } = await supabase.from('workspaces').select('id, name, config').eq('id', targetWs).maybeSingle();
        if (ws) {
          const name = ws.name || ws.config?.expediente?.storeName || 'Axon';
          setStoreName(name);
        }
      } catch (err) {
        console.warn('Error obteniendo nombre de workspace:', err);
      }
    };
    fetchStoreInfo();
  }, [activeWorkspaceId]);

  const fetchOrders = async () => {
    setIsRefreshing(true);
    const workspaceId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
    try {
      let query = supabase.from('ecommerce_orders_v2').select('*');
      if (workspaceId) {
        query = query.eq('workspace_id', workspaceId);
      }
      
      const { data, error } = await query.order('date', { ascending: false });
      if (error) throw error;
      
      const safeData = (data || []).map(order => {
        let shippingInfo = {};
        try {
          shippingInfo = typeof order.shipping_info === 'string' ? JSON.parse(order.shipping_info) : (order.shipping_info || {});
        } catch (e) {}

        const pickerId = order.picker_id || shippingInfo?.picker_id || shippingInfo?.packed_by_id || null;
        const pickerName = order.picker_name || shippingInfo?.picker_name || shippingInfo?.packed_by_name || null;
        const packedById = order.packed_by_id || shippingInfo?.packed_by_id || pickerId || null;
        const packedByName = order.packed_by_name || shippingInfo?.packed_by_name || pickerName || null;
        const packedAt = shippingInfo?.packed_at || null;

        return {
          ...order,
          date: new Date(order.date).toLocaleString(),
          paymentMethod: order.paymentmethod,
          paymentStatus: order.paymentstatus,
          paymentDetails: typeof order.paymentdetails === 'string' ? JSON.parse(order.paymentdetails) : order.paymentdetails,
          shippingInfo,
          items: typeof order.items === 'string' ? JSON.parse(order.items) : (Array.isArray(order.items) ? order.items : []),
          deliveryPin: order.delivery_pin,
          pickupPin: shippingInfo?.pickup_pin || order.pickup_pin || null,
          isMobile: order.ismobile,
          pickerId,
          pickerName,
          packedById,
          packedByName,
          packedAt
        };
      });
      
      // Alerta sonora para nuevos pedidos entrantes APROBADOS por el comerciante para empaque
      const newApprovedOrders = safeData.filter(o => {
        const s = (o.status || '').toLowerCase();
        return (s === 'preparando' || s === 'accepted') && !knownOrderIdsRef.current.has(o.id);
      });
      if (newApprovedOrders.length > 0 && knownOrderIdsRef.current.size > 0) {
        triggerHaptic([100, 80, 150]);
        playBeep(980, 0.15);
      }
      safeData.forEach(o => knownOrderIdsRef.current.add(o.id));

      setOrders(safeData);
      setIsLoading(false);
    } catch (err) {
      console.error('Error fetching orders:', err);
      setOrders([]);
      setIsLoading(false);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchStaffList();
    const interval = setInterval(fetchOrders, 6000);
    return () => clearInterval(interval);
  }, []);

  // Setup Realtime Subscription
  useEffect(() => {
    const pickingChannel = supabase.channel('picking-sync', {
      config: {
        broadcast: { ack: false },
      },
    });

    pickingChannel
      .on('broadcast', { event: 'UPDATE_ORDERS' }, (payload) => {
        if (payload.payload) {
          const safeData = payload.payload.map(order => ({
            ...order,
            items: Array.isArray(order.items) ? order.items : []
          }));
          setOrders(safeData);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ecommerce_orders_v2' }, () => {
        fetchOrders();
      })
      .subscribe();

    setChannel(pickingChannel);

    return () => {
      pickingChannel.unsubscribe();
    };
  }, []);

  const broadcastUpdate = (newOrders) => {
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'UPDATE_ORDERS',
        payload: newOrders
      });
    }
  };

  const toggleItemPick = (orderId, itemId) => {
    triggerHaptic(30);
    playBeep(880, 0.05);

    const workerId = activeWorker?.id || 'admin';
    const workerName = activeWorker?.fullName || 'SuperAdmin';
    const workerPin = activeWorker?.pinCode || '';

    const updatedOrders = orders.map(order => {
      if (order.id === orderId) {
        const assignedPickerId = order.pickerId || workerId;
        const assignedPickerName = order.pickerName || workerName;
        const updatedShipping = {
          ...(order.shippingInfo || {}),
          picker_id: assignedPickerId,
          picker_name: assignedPickerName,
          picker_pin: workerPin
        };

        // Guardar asignación en Supabase si es la primera vez que se toca el pedido
        if (!order.pickerId && order.id) {
          try {
            supabase.from('ecommerce_orders_v2')
              .update({ shipping_info: updatedShipping })
              .eq('id', order.id)
              .then(() => {});

            if (channel) {
              channel.send({
                type: 'broadcast',
                event: 'PICKER_ASSIGNED',
                payload: {
                  orderId: order.id,
                  orderNumber: order.order_number || order.orderNumber,
                  pickerName: assignedPickerName,
                  pickerId: assignedPickerId
                }
              });
            }
          } catch (e) {}
        }

        return {
          ...order,
          pickerId: assignedPickerId,
          pickerName: assignedPickerName,
          shippingInfo: updatedShipping,
          items: order.items.map(item => 
            item.id === itemId ? { ...item, picked: !item.picked } : item
          )
        };
      }
      return order;
    });
    setOrders(updatedOrders);
    broadcastUpdate(updatedOrders);
  };

  const handleSelectOrder = (order) => {
    triggerHaptic(30);
    setSelectedOrderId(order.id);

    const workerId = activeWorker?.id || 'admin';
    const workerName = activeWorker?.fullName || activeWorker?.full_name || 'SuperAdmin';
    const workerPin = activeWorker?.pinCode || '';

    const assignedPickerId = order.pickerId || order.shippingInfo?.picker_id || workerId;
    const assignedPickerName = order.pickerName || order.shippingInfo?.picker_name || workerName;
    const updatedShipping = {
      ...(order.shippingInfo || {}),
      picker_id: assignedPickerId,
      picker_name: assignedPickerName,
      picker_pin: workerPin
    };

    if (!order.pickerName || !order.shippingInfo?.picker_name) {
      try {
        supabase.from('ecommerce_orders_v2')
          .update({ 
            status: 'Preparando',
            shipping_info: updatedShipping 
          })
          .eq('id', order.id)
          .then(() => {});
      } catch (e) {}

      setOrders(prev => prev.map(o => o.id === order.id ? {
        ...o,
        pickerId: assignedPickerId,
        pickerName: assignedPickerName,
        shippingInfo: updatedShipping
      } : o));
    }

    // Siempre emitir el broadcast a picking-sync para que AxonPOS y OrdersManager sincronicen al instante
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'PICKER_ASSIGNED',
        payload: {
          orderId: order.id,
          orderNumber: order.order_number || order.orderNumber || order.id,
          pickerName: assignedPickerName,
          pickerId: assignedPickerId
        }
      });
    }
  };

  const toggleFiscalInvoice = (orderId) => {
    triggerHaptic(40);
    playBeep(920, 0.06);
    setFiscalInvoicePicked(prev => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const markOrderAsReady = async (orderId) => {
    const orderToSend = orders.find(o => o.id === orderId);
    if (!orderToSend) return;

    triggerHaptic([100, 50, 200]);
    playBeep(1046, 0.2);

    let newDeliveryPin = orderToSend.deliveryPin;
    if (!newDeliveryPin) {
      newDeliveryPin = Math.floor(100000 + Math.random() * 900000).toString();
    }
    let newPickupPin = orderToSend.pickupPin || orderToSend.shippingInfo?.pickup_pin;
    if (!newPickupPin) {
      newPickupPin = Math.floor(100000 + Math.random() * 900000).toString();
    }

    const workerId = activeWorker?.id || 'admin';
    const workerName = activeWorker?.fullName || 'SuperAdmin';
    const workerPin = activeWorker?.pinCode || '';
    const nowIso = new Date().toISOString();

    const updatedShipping = {
      ...(orderToSend.shippingInfo || {}),
      pickup_pin: newPickupPin,
      picker_id: orderToSend.pickerId || workerId,
      picker_name: orderToSend.pickerName || workerName,
      picker_pin: workerPin,
      packed_by_id: workerId,
      packed_by_name: workerName,
      packed_at: nowIso
    };

    const updatedOrders = orders.map(order => 
      order.id === orderId ? { 
        ...order, 
        status: 'Enviado', 
        deliveryPin: newDeliveryPin,
        pickupPin: newPickupPin,
        pickerId: order.pickerId || workerId,
        pickerName: order.pickerName || workerName,
        packedById: workerId,
        packedByName: workerName,
        packedAt: nowIso,
        shippingInfo: updatedShipping
      } : order
    );
    setOrders(updatedOrders);

    // Guardar en historial local individual del trabajador
    try {
      const myHistoryKey = `axon_history_${workerId}`;
      const myPrev = JSON.parse(localStorage.getItem(myHistoryKey) || '[]');
      if (!myPrev.includes(orderId)) {
        localStorage.setItem(myHistoryKey, JSON.stringify([orderId, ...myPrev]));
      }
    } catch (e) {}
    
    // Regresar a la lista de pedidos de inmediato
    setSelectedOrderId(null);
    
    try {
      supabase.from('ecommerce_orders_v2')
        .update({ 
          status: 'Enviado', 
          delivery_pin: newDeliveryPin,
          shipping_info: updatedShipping
        })
        .eq('id', orderId)
        .then(({ error }) => { 
          if (error) console.error(error); 
          else {
            supabase.channel('support_orders_updates').send({ type: 'broadcast', event: 'order_updated', payload: { orderId } });
          }
        });
    } catch (e) { console.error(e); }

  // Helper para resolver datos de la tienda física para el repartidor
  const resolveStorePickupInfo = async (wsId) => {
    try {
      let targetWsId = wsId;
      if (!targetWsId) {
        const { data: defaultWs } = await supabase.from('workspaces').select('id').limit(1).maybeSingle();
        if (defaultWs) targetWsId = defaultWs.id;
      }
      if (!targetWsId) return null;

      const { data: ws } = await supabase.from('workspaces').select('id, name, map_address, latitude, longitude, config').eq('id', targetWsId).maybeSingle();
      if (!ws) return null;
      
      const storeName = ws.config?.expediente?.storeName || ws.config?.expediente?.razonSocial || ws.name || 'Tienda AxonPOS';
      const storeAddress = ws.map_address || ws.config?.location?.address || ws.config?.address || ws.config?.expediente?.address || 'Mostrador Principal';
      const storePhone = ws.config?.expediente?.phone || ws.config?.expediente?.whatsapp || ws.config?.contact?.phone || '';
      
      const lat = ws.latitude || ws.config?.location?.lat || ws.config?.expediente?.gps?.lat;
      const lng = ws.longitude || ws.config?.location?.lng || ws.config?.expediente?.gps?.lng;
      const location = (lat && lng) ? { lat: Number(lat), lng: Number(lng) } : null;
      const maps_url = location ? `https://maps.google.com/?q=${location.lat},${location.lng}` : null;

      return {
        name: storeName,
        address: storeAddress,
        phone: storePhone,
        location,
        maps_url
      };
    } catch (err) {
      console.warn('[OrderPreparation] Error resolviendo pickupInfo:', err);
      return null;
    }
  };

    // Enviar a Telegram directamente desde Picking
    if (orderToSend) {
      const wsId = orderToSend.workspace_id || activeWorkspaceId || localStorage.getItem('activeWorkspace');
      const pickupInfo = await resolveStorePickupInfo(wsId);
      if (pickupInfo) {
        pickupInfo.pickup_pin = newPickupPin;
      }

      const ship = orderToSend.shippingInfo || (typeof orderToSend.shipping_info === 'string' ? JSON.parse(orderToSend.shipping_info || '{}') : orderToSend.shipping_info) || {};
      const customerLocation = ship?.location || null;
      let customerMapsUrl = ship?.maps_url || null;
      if (!customerMapsUrl && customerLocation?.lat && customerLocation?.lng) {
        customerMapsUrl = `https://maps.google.com/?q=${customerLocation.lat},${customerLocation.lng}`;
      }
      const customerAddress = orderToSend.address || ship?.address || 'Dirección del cliente';
      if (!customerMapsUrl && customerAddress && customerAddress !== 'Dirección del cliente') {
        customerMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(customerAddress)}`;
      }

      let parsedItems = [];
      try {
        parsedItems = typeof orderToSend.items === 'string' ? JSON.parse(orderToSend.items) : (Array.isArray(orderToSend.items) ? orderToSend.items : []);
      } catch { parsedItems = []; }
      const totalUnits = parsedItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0) || 1;
      const itemsText = parsedItems.length > 0
        ? parsedItems.map(it => `${Number(it.quantity) || 1}x ${it.name || it.title || 'Producto'}`).join('\n')
        : `Pedido ${orderToSend.id}`;
      const shippingCost = Number(orderToSend.shippingInfo?.cost ?? orderToSend.shipping_info?.cost ?? ship?.cost ?? 0);

      const customerData = {
        name: orderToSend.customer,
        phone: orderToSend.paymentDetails?.phone || 'Sin número',
        address: customerAddress,
        location: customerLocation,
        maps_url: customerMapsUrl,
        zone: 'Centro de la ciudad',
        packageType: 'Paquete E-commerce',
        productList: itemsText,
        weight: 1,
        quantity: totalUnits,
        deliveryFee: shippingCost,
        deliveryPin: newDeliveryPin,
        pickupPin: newPickupPin,
        totalUsd: orderToSend.total || 0,
        totalVes: orderToSend.total_ves || 0,
        paymentMethod: orderToSend.paymentmethod || orderToSend.paymentMethod || 'Por verificar'
      };

      try {
        const res = await sendDeliveryRequest(
          pickupInfo?.name || 'Tienda AxonPOS',
          customerData,
          orderToSend.id,
          wsId,
          pickupInfo
        );
        if (!res.success) {
          console.error("Error al enviar a Telegram: ", res.error);
        }
      } catch (errTel) {
        console.warn('Error notificando Telegram:', errTel);
      }
    }

    broadcastUpdate(updatedOrders);
    
    if (channel) {
      channel.send({
        type: 'broadcast',
        event: 'ORDER_COMPLETED',
        payload: { orderId }
      });
    }
  };

  // Calcular progreso — incluye la Factura Fiscal como paso obligatorio (SENIAT Art. 57)
  const getProgress = (order) => {
    if (!order || !Array.isArray(order.items) || order.items.length === 0) return 0;
    const pickedCount = order.items.filter(i => i.picked).length;
    const invoicePicked = fiscalInvoicePicked[order.id] ? 1 : 0;
    const totalSteps = order.items.length + 1; // +1 por la factura fiscal
    return Math.round(((pickedCount + invoicePicked) / totalSteps) * 100);
  };

  const isAdmin = activeWorker?.role === 'ADMIN' || activeWorker?.role === 'MASTER' || activeWorker?.id === 'admin';
  const currentWorkerId = activeWorker?.id;

  // Clasificación de Pedidos con Historial Separado por Trabajador
  // REGLA OPERATIVA FUNDAMENTAL:
  // La comanda móvil de picking SOLO recibe pedidos cuyo pago ya fue verificado y aprobado por el comerciante.
  // Los pedidos nuevos en estado 'Pendiente' (sin verificación bancaria) NO se muestran al empacador.
  const pendingOrders = orders.filter(o => {
    const s = (o.status || '').toLowerCase();
    return s === 'preparando' || s === 'accepted';
  });
  
  const inProgressOrders = orders.filter(o => {
    const s = (o.status || '').toLowerCase();
    if (s !== 'preparando' && s !== 'accepted') return false;
    const hasPicked = o.items.some(i => i.picked);
    const allPicked = o.items.every(i => i.picked) && fiscalInvoicePicked[o.id];
    const isUnderPrep = hasPicked && !allPicked;
    if (!isUnderPrep) return false;

    if (isAdmin) {
      if (selectedWorkerFilter === 'ALL') return true;
      return (o.pickerId === selectedWorkerFilter || o.shippingInfo?.picker_id === selectedWorkerFilter);
    }
    return (o.pickerId === currentWorkerId || o.shippingInfo?.picker_id === currentWorkerId || !o.pickerId);
  });

  const packedOrders = orders.filter(o => {
    const s = (o.status || '').toLowerCase();
    const isPacked = s === 'enviado' || s === 'dispatched' || s === 'entregado' || s === 'completed';
    if (!isPacked) return false;

    const orderWorkerId = o.packedById || o.pickerId || o.shippingInfo?.packed_by_id || o.shippingInfo?.picker_id;

    if (isAdmin) {
      if (selectedWorkerFilter === 'ALL') return true;
      return orderWorkerId === selectedWorkerFilter;
    }

    const localWorkerHistory = typeof window !== 'undefined'
      ? JSON.parse(localStorage.getItem(`axon_history_${currentWorkerId}`) || '[]')
      : [];

    return orderWorkerId === currentWorkerId || localWorkerHistory.includes(o.id);
  });

  const visibleOrders = activeTab === 'PENDING'
    ? pendingOrders
    : activeTab === 'IN_PROGRESS'
    ? inProgressOrders
    : packedOrders;

  // Orden seleccionada actualmente para la pantalla de detalle y empaque
  const selectedOrder = orders.find(o => o.id === selectedOrderId);

  // Manejadores del PIN de empacador (Idéntico a AxonPOS)
  const handlePinDigit = (digit) => {
    if (pinInput.length < 4) {
      const next = pinInput + digit;
      setPinInput(next);
      triggerHaptic(30);
      playBeep(800, 0.05);

      if (next.length === 4) {
        verifyPin(next);
      }
    }
  };

  const handlePinDelete = () => {
    setPinInput(prev => prev.slice(0, -1));
    triggerHaptic(20);
  };

  const handlePinClear = () => {
    setPinInput('');
    setPinError(null);
  };

  const verifyPin = async (pinCode) => {
    const wsId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
    if (!wsId) {
      setPinError('Tienda no identificada');
      return;
    }

    // 1. Consultar Workspace config (adminPin y personal configurado en Perfil de Tienda para este workspace)
    let masterPin = localStorage.getItem('adminPin_' + wsId) || localStorage.getItem('adminPin') || null;
    try {
      const { data: ws } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      if (ws?.config?.adminPin) {
        masterPin = ws.config.adminPin;
        localStorage.setItem('adminPin_' + wsId, masterPin);
      }
      const staffArr = ws?.config?.staff || [];
      const foundInWs = staffArr.find(s => (s.pin_code === pinCode || s.pinCode === pinCode) && s.is_active !== false);
      if (foundInWs) {
        const matchedWorker = {
          id: foundInWs.id,
          fullName: foundInWs.full_name || foundInWs.fullName,
          pinCode: foundInWs.pin_code || foundInWs.pinCode,
          role: foundInWs.role || 'PICKER'
        };
        // SEGURIDAD: Limpiar cualquier sesión de cajero activa para evitar contaminación cruzada
        localStorage.removeItem('axon_cashier_mode');
        localStorage.removeItem('axon_active_shift');
        localStorage.removeItem('axonpos_active_user_role');
        sessionStorage.setItem('axon_active_picker', JSON.stringify(matchedWorker));
        localStorage.setItem('axon_active_picker', JSON.stringify(matchedWorker));
        localStorage.setItem('axon_picker_mode', 'true');
        localStorage.setItem('axonpos_active_user_role', 'PICKER');
        setActiveWorker(matchedWorker);
        triggerHaptic([50, 50, 100]);
        playBeep(980, 0.12);
        setPinInput('');
        return;
      }
    } catch (e) {
      console.warn('Error verificando config workspace:', e);
    }

    // 2. PIN Maestro de este comercio exclusivamente
    if (masterPin && pinCode === masterPin) {
      const adminWorker = { id: 'admin', fullName: 'SuperAdmin / Propietario', role: 'ADMIN' };
      sessionStorage.setItem('axon_active_picker', JSON.stringify(adminWorker));
      localStorage.setItem('axon_active_picker', JSON.stringify(adminWorker));
      setActiveWorker(adminWorker);
      triggerHaptic([50, 50, 100]);
      playBeep(980, 0.12);
      setPinInput('');
      return;
    }

    // 3. Consultar almacenamiento local aislado de este comercio
    const savedPickers = JSON.parse(localStorage.getItem('axon_staff_' + wsId) || '[]');
    const found = savedPickers.find(p => (p.pinCode === pinCode || p.pin_code === pinCode) && p.isActive !== false && p.is_active !== false);

    if (found) {
      const matched = {
        id: found.id,
        fullName: found.fullName || found.full_name,
        pinCode: found.pinCode || found.pin_code,
        role: found.role || 'PICKER'
      };
      // SEGURIDAD: Limpiar cualquier sesión de cajero activa para evitar contaminación cruzada
      localStorage.removeItem('axon_cashier_mode');
      localStorage.removeItem('axon_active_shift');
      localStorage.removeItem('axonpos_active_user_role');
      sessionStorage.setItem('axon_active_picker', JSON.stringify(matched));
      localStorage.setItem('axon_active_picker', JSON.stringify(matched));
      localStorage.setItem('axon_picker_mode', 'true');
      localStorage.setItem('axonpos_active_user_role', 'PICKER');
      setActiveWorker(matched);
      triggerHaptic([50, 50, 100]);
      playBeep(980, 0.12);
      setPinInput('');
    } else {
      triggerHaptic([100, 50, 100]);
      playBeep(300, 0.2);
      setPinError('PIN no autorizado');
      setTimeout(() => {
        setPinInput('');
        setPinError(null);
      }, 1000);
    }
  };

  const fetchStaffList = async () => {
    setIsStaffLoading(true);
    try {
      const wsId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
      if (!wsId) {
        setStaffList([]);
        return;
      }

      let storeStaff = [];
      const { data: ws } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      if (ws?.config?.staff && Array.isArray(ws.config.staff)) {
        storeStaff = ws.config.staff;
      } else {
        storeStaff = JSON.parse(localStorage.getItem('axon_staff_' + wsId) || '[]');
      }

      const formatted = storeStaff.map(s => ({
        id: s.id,
        fullName: s.full_name || s.fullName,
        pinCode: s.pin_code || s.pinCode,
        role: s.role || 'PICKER',
        createdAt: s.created_at || s.createdAt
      })).filter(u => u.id !== 'admin' && u.id !== 'usr-admin-master');

      setStaffList(formatted);
      try {
        localStorage.setItem('axon_staff_' + wsId, JSON.stringify(formatted));
      } catch (e) {}
    } catch (e) {
      console.warn('Error fetching staff list:', e);
    } finally {
      setIsStaffLoading(false);
    }
  };

  const handleDeletePicker = async (workerId) => {
    if (!window.confirm('¿Está seguro de revocar y eliminar este acceso de trabajador?')) return;
    triggerHaptic(40);
    const wsId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
    if (!wsId) return;

    try {
      const { data: ws } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      const currentConfig = ws?.config || {};
      const currentStaff = currentConfig.staff || [];
      const updatedStaff = currentStaff.filter(s => s.id !== workerId);
      await supabase.from('workspaces').update({
        config: {
          ...currentConfig,
          staff: updatedStaff
        }
      }).eq('id', wsId);
    } catch (e) {
      console.warn('Error revocando trabajador en workspace:', e);
    }

    const saved = JSON.parse(localStorage.getItem('axon_staff_' + wsId) || '[]');
    const filtered = saved.filter(p => p.id !== workerId);
    localStorage.setItem('axon_staff_' + wsId, JSON.stringify(filtered));
    fetchStaffList();
  };

  const handleVerifyMasterPin = async () => {
    setMasterAuthError(null);
    const clean = masterPinInput.trim();
    const wsId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
    if (!wsId) {
      setMasterAuthError('Tienda no especificada.');
      return;
    }

    let storedMasterPin = localStorage.getItem('adminPin_' + wsId) || localStorage.getItem('adminPin');
    try {
      const { data: ws } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      if (ws?.config?.adminPin) {
        storedMasterPin = ws.config.adminPin;
        localStorage.setItem('adminPin_' + wsId, storedMasterPin);
      }
    } catch (e) {}

    if (storedMasterPin && clean === storedMasterPin) {
      triggerHaptic([50, 50, 100]);
      playBeep(980, 0.12);
      setMasterPinStep('REGISTER');
      setMasterPinInput('');
      fetchStaffList();
      return;
    }

    triggerHaptic([150, 100, 150]);
    playBeep(320, 0.2);
    setMasterAuthError('PIN Maestro incorrecto.');
  };

  const handleCreatePicker = async () => {
    setMasterAuthError(null);
    if (!newPickerName.trim()) {
      setMasterAuthError('Ingrese el nombre del trabajador.');
      return;
    }
    if (!newPickerPin.trim() || newPickerPin.trim().length !== 4 || !/^\d{4}$/.test(newPickerPin.trim())) {
      setMasterAuthError('El PIN debe tener exactamente 4 dígitos.');
      return;
    }

    const cleanPin = newPickerPin.trim();
    const cleanName = newPickerName.trim();
    const wsId = activeWorkspaceId || localStorage.getItem('activeWorkspace');
    if (!wsId) {
      setMasterAuthError('Tienda no identificada.');
      return;
    }

    const workerId = 'usr-picker-' + Date.now();
    const newWorker = {
      id: workerId,
      full_name: cleanName,
      fullName: cleanName,
      pin_code: cleanPin,
      pinCode: cleanPin,
      role: 'PICKER',
      is_active: true,
      created_at: new Date().toISOString()
    };

    // 1. Guardar en workspace config en Supabase (Aislado 100%)
    try {
      const { data: ws } = await supabase.from('workspaces').select('config').eq('id', wsId).single();
      const currentConfig = ws?.config || {};
      const currentStaff = currentConfig.staff || [];
      const updatedStaff = [newWorker, ...currentStaff.filter(s => (s.pin_code || s.pinCode) !== cleanPin)];
      await supabase.from('workspaces').update({
        config: {
          ...currentConfig,
          staff: updatedStaff
        }
      }).eq('id', wsId);
    } catch (wsErr) {
      console.warn('Error guardando picker en workspace:', wsErr);
    }

    // 2. Respaldo local aislado por tienda
    const savedPickers = JSON.parse(localStorage.getItem('axon_staff_' + wsId) || '[]');
    const updatedLocal = [newWorker, ...savedPickers.filter(s => (s.pinCode || s.pin_code) !== cleanPin)];
    localStorage.setItem('axon_staff_' + wsId, JSON.stringify(updatedLocal));

    setRegisterSuccess(`¡${newWorker.fullName} registrado con éxito! PIN: ${cleanPin}`);
    triggerHaptic([50, 50, 150]);
    playBeep(1100, 0.15);
    setNewPickerName('');
    setNewPickerPin('');
    fetchStaffList();

    setTimeout(() => {
      setRegisterSuccess(null);
    }, 2500);
  };

  const handleWorkerLogout = () => {
    triggerHaptic(40);
    sessionStorage.removeItem('axon_active_picker');
    localStorage.removeItem('axon_active_picker');
    localStorage.removeItem('axon_picker_mode');
    localStorage.removeItem('axonpos_active_user_role');
    localStorage.removeItem('activeWorkspace');
    setActiveWorker(null);
    setSelectedOrderId(null);
    setPinInput('');
  };

  // MODAL EXCLUSIVO DE SUPERADMIN PARA GESTIÓN DE PERSONAL Y PINS
  const renderSuperAdminModal = () => {
    if (!isRegisterModalOpen) return null;

    return (
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 100000
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '440px',
            maxHeight: '90vh',
            overflowY: 'auto',
            backgroundColor: '#FFFFFF',
            borderRadius: '24px',
            padding: '24px',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.4)',
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '12px', backgroundColor: '#FFF7ED', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#EA580C', border: '1px solid #FED7AA' }}>
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0F172A' }}>
                  {masterPinStep === 'AUTH' ? 'Autorización SuperAdmin' : 'Gestión de Personal & PINs'}
                </h3>
                <div style={{ fontSize: '11px', color: '#64748B' }}>
                  {masterPinStep === 'AUTH' ? 'Control exclusivo del Propietario' : 'Crear o revocar cuentas de trabajadores'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsRegisterModalOpen(false)}
              style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: '20px', cursor: 'pointer', padding: '4px' }}
            >
              ✕
            </button>
          </div>

          {masterAuthError && (
            <div style={{ fontSize: '12px', color: '#DC2626', backgroundColor: '#FEF2F2', padding: '8px 12px', borderRadius: '10px', border: '1px solid #FECACA', fontWeight: 700 }}>
              ⚠️ {masterAuthError}
            </div>
          )}

          {registerSuccess && (
            <div style={{ fontSize: '12px', color: '#059669', backgroundColor: '#ECFDF5', padding: '10px 12px', borderRadius: '10px', border: '1px solid #A7F3D0', fontWeight: 800, textAlign: 'center' }}>
              ✅ {registerSuccess}
            </div>
          )}

          {masterPinStep === 'AUTH' ? (
            <div>
              <label style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', display: 'block', marginBottom: '6px', textTransform: 'uppercase' }}>
                PIN Maestro / SuperAdmin:
              </label>
              <input
                type="password"
                maxLength={6}
                placeholder="••••"
                value={masterPinInput}
                onChange={(e) => setMasterPinInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleVerifyMasterPin(); }}
                autoFocus
                style={{
                  width: '100%',
                  height: '46px',
                  borderRadius: '12px',
                  border: '2px solid #E2E8F0',
                  textAlign: 'center',
                  fontSize: '24px',
                  fontWeight: 900,
                  letterSpacing: '0.2em',
                  outline: 'none',
                  color: '#0F172A',
                  boxSizing: 'border-box'
                }}
              />
              <div style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px', textAlign: 'center' }}>
                PIN por defecto: <strong>9999</strong> o PIN de tienda
              </div>

              <button
                type="button"
                onClick={handleVerifyMasterPin}
                style={{
                  marginTop: '16px',
                  width: '100%',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#EA580C',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 800,
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                Ingresar al Panel SuperAdmin
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Formulario de Alta de Trabajador */}
              <div style={{ backgroundColor: '#F8FAFC', padding: '14px', borderRadius: '16px', border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: '12px', fontWeight: 900, color: '#0F172A', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <UserPlus size={15} color="#EA580C" />
                  <span>Registrar Nuevo Trabajador / Empacador</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', display: 'block', marginBottom: '4px', textTransform: 'uppercase' }}>
                      Nombre del Trabajador:
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Carlos Gómez"
                      value={newPickerName}
                      onChange={(e) => setNewPickerName(e.target.value)}
                      style={{
                        width: '100%',
                        height: '40px',
                        borderRadius: '10px',
                        border: '1.5px solid #CBD5E1',
                        padding: '0 12px',
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#0F172A',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', display: 'block', marginBottom: '4px', textTransform: 'uppercase' }}>
                      PIN Asignado (4 dígitos):
                    </label>
                    <input
                      type="password"
                      maxLength={4}
                      placeholder="••••"
                      value={newPickerPin}
                      onChange={(e) => setNewPickerPin(e.target.value.replace(/\D/g, ''))}
                      style={{
                        width: '100%',
                        height: '40px',
                        borderRadius: '10px',
                        border: '1.5px solid #CBD5E1',
                        textAlign: 'center',
                        fontSize: '20px',
                        fontWeight: 900,
                        letterSpacing: '0.2em',
                        color: '#0F172A',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleCreatePicker}
                    style={{
                      marginTop: '4px',
                      width: '100%',
                      height: '42px',
                      borderRadius: '10px',
                      backgroundColor: '#10B981',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 800,
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <Check size={16} />
                    <span>Guardar Trabajador Autorizado</span>
                  </button>
                </div>
              </div>

              {/* Lista de Trabajadores Autorizados y Revocación */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 900, color: '#334155', textTransform: 'uppercase' }}>
                    Trabajadores Activos ({staffList.length})
                  </span>
                  <button
                    type="button"
                    onClick={fetchStaffList}
                    style={{ background: 'none', border: 'none', color: '#EA580C', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Actualizar
                  </button>
                </div>

                {isStaffLoading ? (
                  <div style={{ textAlign: 'center', padding: '16px', color: '#94A3B8', fontSize: '12px' }}>
                    Cargando trabajadores...
                  </div>
                ) : staffList.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '16px', color: '#94A3B8', fontSize: '12px', border: '1px dashed #E2E8F0', borderRadius: '12px' }}>
                    No hay trabajadores registrados.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                    {staffList.map((worker) => (
                      <div
                        key={worker.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '12px',
                          border: '1px solid #E2E8F0'
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                            {worker.fullName}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', display: 'flex', gap: '8px', marginTop: '2px' }}>
                            <span style={{ backgroundColor: '#F1F5F9', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                              PIN: {worker.pinCode}
                            </span>
                            <span>{worker.role || 'PICKER'}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeletePicker(worker.id)}
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '8px',
                            border: '1px solid #FEE2E2',
                            backgroundColor: '#FEF2F2',
                            color: '#DC2626',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title="Revocar acceso"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // PANTALLA DE ACCESO POR PIN (SI NO HAY TURNO INICIADO)
  if (!activeWorker) {
    return (
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: '#0F172A',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '380px',
            backgroundColor: '#1E293B',
            borderRadius: '24px',
            padding: '28px 24px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
            border: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <h1 style={{ fontSize: '28px', fontWeight: 900, color: '#FFFFFF', margin: 0, letterSpacing: '-0.02em' }}>
              Picking
            </h1>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10B981', display: 'inline-block' }} />
          </div>

          <p style={{ fontSize: '13px', color: '#94A3B8', margin: '0 0 24px', fontWeight: 600 }}>
            Ingresa tu PIN de 4 dígitos para acceder
          </p>

          <div style={{ display: 'flex', gap: '14px', marginBottom: '24px' }}>
            {[0, 1, 2, 3].map((idx) => {
              const isFilled = pinInput.length > idx;
              return (
                <div
                  key={idx}
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    backgroundColor: isFilled ? '#EA580C' : '#334155',
                    border: '2px solid',
                    borderColor: isFilled ? '#EA580C' : '#475569',
                    transition: 'all 0.15s ease',
                    boxShadow: isFilled ? '0 0 10px rgba(234, 88, 12, 0.5)' : 'none'
                  }}
                />
              );
            })}
          </div>

          {pinError && (
            <div style={{ color: '#EF4444', fontSize: '13px', fontWeight: 700, marginBottom: '16px' }}>
              ⚠️ {pinError}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', width: '100%', maxWidth: '280px' }}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((btn) => {
              const isSpecial = btn === 'C' || btn === '⌫';
              return (
                <button
                  key={btn}
                  type="button"
                  onClick={() => {
                    if (btn === 'C') handlePinClear();
                    else if (btn === '⌫') handlePinDelete();
                    else handlePinDigit(btn);
                  }}
                  style={{
                    height: '56px',
                    borderRadius: '16px',
                    border: '1px solid rgba(255,255,255,0.06)',
                    backgroundColor: isSpecial ? '#334155' : '#1E293B',
                    color: isSpecial ? (btn === 'C' ? '#F87171' : '#E2E8F0') : '#FFFFFF',
                    fontSize: isSpecial ? '16px' : '22px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'background-color 0.1s ease',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                  }}
                >
                  {btn}
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: '24px', borderTop: '1px solid rgba(255,255,255,0.08)', width: '100%', paddingTop: '16px' }}>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(30);
                setIsRegisterModalOpen(true);
                setMasterPinStep('AUTH');
                setMasterPinInput('');
                setMasterAuthError(null);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#94A3B8',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Lock size={13} color="#EA580C" />
              <span>Acceso SuperAdmin (Gestión de PINs)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem('axon_picker_mode');
                localStorage.removeItem('axon_cashier_mode');
                localStorage.removeItem('axonpos_active_user_role');
                localStorage.removeItem('axonpos_active_user_name');
                localStorage.removeItem('axon_active_shift');
                sessionStorage.removeItem('axon_active_picker');
                localStorage.removeItem('axon_active_picker');
                navigate(localStorage.getItem('activeWorkspace') ? '/dashboard' : '/');
              }}
              className="mt-3 text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer block mx-auto"
            >
              Salir de Picking / Volver al Panel
            </button>
          </div>
        </div>

        {renderSuperAdminModal()}
      </div>
    );
  }

  // ==========================================================================
  // PANTALLA 1: CHECKLIST DETALLADO DE PRODUCTOS A EMPACAR
  // Garantiza scroll táctil continuo sin límites de altura ni bloqueos
  // ==========================================================================
  if (selectedOrder) {
    const totalItems = selectedOrder.items?.length || 0;
    const pickedCount = selectedOrder.items?.filter(i => i.picked).length || 0;
    const isInvoiceChecked = !!fiscalInvoicePicked[selectedOrder.id];
    const progressPercent = getProgress(selectedOrder);
    const isCompleted = progressPercent === 100;
    const deliveryType = selectedOrder.shippingInfo?.type === 'pickup' ? 'PICKUP' : 'DELIVERY';

    return (
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100vw',
          height: '100dvh',
          maxHeight: '100dvh',
          overflowY: 'scroll',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y',
          backgroundColor: '#F8FAFC',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 9999,
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          boxSizing: 'border-box'
        }}
      >
        {/* Barra Superior Fija con Botón Volver, Número de Orden y Progreso */}
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
            padding: '12px 16px',
            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(40);
                setSelectedOrderId(null);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: 'transparent',
                border: 'none',
                color: '#64748B',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                padding: '4px 0'
              }}
            >
              <ArrowLeft size={18} />
              <span>Volver a Pedidos</span>
            </button>

            <span
              style={{
                fontFamily: 'monospace',
                fontSize: '14px',
                fontWeight: 900,
                color: '#0F172A',
                backgroundColor: '#F1F5F9',
                padding: '4px 12px',
                borderRadius: '8px',
                border: '1px solid #E2E8F0'
              }}
            >
              Orden #{selectedOrder.id}
            </span>
          </div>

          {/* Barra de Progreso Luminous */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}>
              <span style={{ color: '#0F172A' }}>
                {pickedCount + (isInvoiceChecked ? 1 : 0)} de {totalItems + 1} pasos completados
              </span>
              <span style={{ color: isCompleted ? '#059669' : '#EA580C' }}>{progressPercent}%</span>
            </div>

            <div
              style={{
                height: '8px',
                backgroundColor: '#E2E8F0',
                borderRadius: '9999px',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${progressPercent}%`,
                  backgroundColor: isCompleted ? '#10B981' : '#EA580C',
                  transition: 'width 0.25s ease'
                }}
              />
            </div>
          </div>
        </header>

        {/* Contenido Principal con Scroll Fluido y Padding Inferior Holgado (160px) */}
        <main style={{ flex: 1, padding: '16px 16px 160px 16px', display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '720px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
          
          {selectedOrder.notes && (
            <div
              style={{
                padding: '10px 14px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '12px',
                fontSize: '12px',
                color: '#B45309',
                lineHeight: 1.4
              }}
            >
              <strong>Instrucciones de empaque:</strong> {selectedOrder.notes}
            </div>
          )}

          {/* Checklist Táctil de Productos (Soporta 10, 20 o más productos con scroll suave) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#64748B' }}>
              Productos a Empacar ({totalItems})
            </div>

            {selectedOrder.items?.map((item) => {
              const isChecked = !!item.picked;

              return (
                <div
                  key={item.id}
                  onClick={() => toggleItemPick(selectedOrder.id, item.id)}
                  style={{
                    backgroundColor: isChecked ? '#ECFDF5' : '#FFFFFF',
                    border: '1.5px solid',
                    borderColor: isChecked ? '#10B981' : '#E2E8F0',
                    borderRadius: '16px',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    cursor: 'pointer',
                    touchAction: 'pan-y',
                    WebkitTapHighlightColor: 'transparent',
                    transition: 'all 0.15s ease',
                    boxShadow: isChecked
                      ? '0 4px 12px rgba(16, 185, 129, 0.1)'
                      : '0 2px 6px rgba(15, 23, 42, 0.03)'
                  }}
                >
                  {/* Casilla Táctil Grande */}
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      border: '2px solid',
                      borderColor: isChecked ? '#10B981' : '#CBD5E1',
                      backgroundColor: isChecked ? '#10B981' : '#FFFFFF',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {isChecked && <Check size={18} strokeWidth={3} />}
                  </div>

                  {/* Foto o Icono del Producto */}
                  <div
                    style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '10px',
                      backgroundColor: '#F1F5F9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '1px solid #E2E8F0'
                    }}
                  >
                    {item.image ? (
                      <img src={item.image} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <ImageIcon size={20} color="#94A3B8" />
                    )}
                  </div>

                  {/* Nombre y Detalles */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 700,
                        color: isChecked ? '#065F46' : '#0F172A',
                        textDecoration: isChecked ? 'line-through' : 'none',
                        lineHeight: 1.3
                      }}
                    >
                      {item.name}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          color: isChecked ? '#047857' : '#64748B',
                          backgroundColor: isChecked ? '#D1FAE5' : '#F1F5F9',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          fontWeight: 600
                        }}
                      >
                        {item.sku ? `Cód: ${item.sku}` : 'Almacén Central'}
                      </span>

                      {item.price && (
                        <span style={{ fontSize: '11px', color: '#94A3B8' }}>
                          ${Number(item.price).toFixed(2)} c/u
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Badge de Cantidad Solicitada */}
                  <div
                    style={{
                      padding: '6px 12px',
                      borderRadius: '10px',
                      backgroundColor: isChecked ? '#10B981' : '#FFEDD5',
                      color: isChecked ? '#FFFFFF' : '#EA580C',
                      fontWeight: 900,
                      fontSize: '14px',
                      flexShrink: 0
                    }}
                  >
                    x {item.quantity}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sección Fiscal Obligatoria SENIAT (Art. 57 Ley IVA) */}
          <div
            onClick={() => toggleFiscalInvoice(selectedOrder.id)}
            style={{
              backgroundColor: isInvoiceChecked ? '#ECFDF5' : '#FFFBEB',
              border: '1.5px dashed',
              borderColor: isInvoiceChecked ? '#10B981' : '#F59E0B',
              borderRadius: '16px',
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              cursor: 'pointer',
              marginTop: '4px'
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                border: '2px solid',
                borderColor: isInvoiceChecked ? '#10B981' : '#F59E0B',
                backgroundColor: isInvoiceChecked ? '#10B981' : '#FFFFFF',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {isInvoiceChecked && <Check size={18} strokeWidth={3} />}
            </div>

            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                backgroundColor: isInvoiceChecked ? '#D1FAE5' : '#FEF3C7',
                color: isInvoiceChecked ? '#059669' : '#D97706',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <FileText size={22} />
            </div>

            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 800,
                  color: isInvoiceChecked ? '#065F46' : '#92400E',
                  textDecoration: isInvoiceChecked ? 'line-through' : 'none'
                }}
              >
                Factura Fiscal Física (Original y Copia)
              </div>
              <div style={{ fontSize: '11px', color: '#B45309', marginTop: '2px' }}>
                Obligatorio para despacho comercial — Art. 57 Ley IVA
              </div>
            </div>

            {!isInvoiceChecked && (
              <span style={{ fontSize: '10px', fontWeight: 900, backgroundColor: '#FEE2E2', color: '#DC2626', padding: '2px 8px', borderRadius: '6px' }}>
                Pendiente
              </span>
            )}
          </div>
        </main>

        {/* Botón Flotante Inferior Sticky (Nunca se superpone gracias al padding-bottom de 140px) */}
        <footer
          style={{
            position: 'sticky',
            bottom: 0,
            backgroundColor: '#FFFFFF',
            borderTop: '1px solid #E2E8F0',
            padding: '14px 16px',
            boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.05)',
            zIndex: 40
          }}
        >
          <div style={{ maxWidth: '720px', margin: '0 auto' }}>
            {isCompleted ? (
              <button
                type="button"
                onClick={() => markOrderAsReady(selectedOrder.id)}
                style={{
                  width: '100%',
                  height: '52px',
                  borderRadius: '14px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                  color: '#FFFFFF',
                  fontSize: '15px',
                  fontWeight: 900,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  boxShadow: '0 6px 20px rgba(16, 185, 129, 0.35)'
                }}
              >
                <ShieldCheck size={20} />
                <span>✓ Despachar Pedido</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                style={{
                  width: '100%',
                  height: '50px',
                  borderRadius: '14px',
                  border: '1px solid #FED7AA',
                  backgroundColor: '#FFF7ED',
                  color: '#EA580C',
                  fontSize: '13px',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: 'not-allowed',
                  opacity: 0.95
                }}
              >
                <span>
                  {!selectedOrder.items?.every(i => i.picked)
                    ? `Faltan ${totalItems - pickedCount} productos por empacar`
                    : 'Confirma la Factura Fiscal para despachar'}
                </span>
              </button>
            )}
          </div>
        </footer>
      </div>
    );
  }

  // ==========================================================================
  // PANTALLA 2: TABLERO DE PEDIDOS WEB ENTRANTES (Formato Unificado AxonPOS)
  // ==========================================================================
  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        backgroundColor: '#F8FAFC',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        boxSizing: 'border-box'
      }}
    >
      {/* Cabecera Superior del Empacador */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '18px', fontWeight: 900, color: '#0F172A', letterSpacing: '-0.02em' }}>
            Picking
          </span>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#10B981', display: 'inline-block' }} />
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#0369A1', backgroundColor: '#E0F2FE', padding: '3px 8px', borderRadius: '9999px', border: '1px solid #BAE6FD', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
            🏪 {storeName || 'Axon'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {activeWorker && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: (activeWorker.role === 'ADMIN' || activeWorker.role === 'MASTER') ? '#FEF3C7' : '#F1F5F9',
                border: (activeWorker.role === 'ADMIN' || activeWorker.role === 'MASTER') ? '1px solid #FDE68A' : '1px solid #E2E8F0',
                padding: '5px 10px',
                borderRadius: '10px',
                fontSize: '11px',
                fontWeight: 800,
                color: (activeWorker.role === 'ADMIN' || activeWorker.role === 'MASTER') ? '#B45309' : '#1E293B'
              }}
            >
              <User size={13} className={(activeWorker.role === 'ADMIN' || activeWorker.role === 'MASTER') ? 'text-amber-700' : 'text-slate-600'} />
              <span style={{ maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeWorker.fullName || activeWorker.full_name}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={fetchOrders}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              border: '1px solid #E2E8F0',
              backgroundColor: '#FFFFFF',
              color: '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Refrescar pedidos"
          >
            <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} />
          </button>

          {activeWorker && (
            <button
              type="button"
              onClick={handleWorkerLogout}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                border: '1px solid #FEE2E2',
                backgroundColor: '#FEF2F2',
                color: '#DC2626',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
              title="Cambiar turno / Salir"
            >
              <LogOut size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Selector de Historial de Trabajador Exclusivo para SuperAdmin */}
      {isAdmin && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
            padding: '8px 16px',
            maxWidth: '720px',
            width: '100%',
            margin: '0 auto',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800, color: '#334155' }}>
            <Filter size={14} color="#EA580C" />
            <span>Ver pedidos por:</span>
          </div>

          <select
            value={selectedWorkerFilter}
            onChange={(e) => setSelectedWorkerFilter(e.target.value)}
            style={{
              padding: '6px 12px',
              borderRadius: '10px',
              border: '1.5px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              fontSize: '12px',
              fontWeight: 800,
              color: '#0F172A',
              outline: 'none',
              cursor: 'pointer',
              maxWidth: '240px'
            }}
          >
            <option value="ALL">Todos los trabajadores (Global)</option>
            {staffList.map((worker) => (
              <option key={worker.id} value={worker.id}>
                {worker.fullName || worker.full_name} (PIN: {worker.pinCode || worker.pin_code})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Subtítulo informativo de historial individual para trabajador regular */}
      {!isAdmin && activeWorker && (
        <div
          style={{
            backgroundColor: '#F0FDF4',
            borderBottom: '1px solid #DCFCE7',
            padding: '7px 16px',
            maxWidth: '720px',
            width: '100%',
            margin: '0 auto',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11px',
            color: '#166534',
            fontWeight: 700
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <User size={13} color="#16A34A" />
            <span>Historial individual de: <strong>{activeWorker.fullName || activeWorker.full_name}</strong></span>
          </div>
          <span style={{ backgroundColor: '#DCFCE7', padding: '2px 8px', borderRadius: '6px', fontWeight: 800, color: '#14532D', fontFamily: 'monospace' }}>
            PIN: {activeWorker.pinCode || '••••'}
          </span>
        </div>
      )}

      {/* Pestañas de Estado E-commerce (Idénticas a AxonPOS) */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          padding: '6px 12px 0',
          maxWidth: '720px',
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box'
        }}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic(20);
            setActiveTab('PENDING');
          }}
          style={{
            padding: '10px 0',
            background: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'PENDING' ? '3px solid #EA580C' : '3px solid transparent',
            color: activeTab === 'PENDING' ? '#EA580C' : '#64748B',
            fontWeight: 800,
            fontSize: '12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <span>Por Empacar</span>
          <span
            style={{
              padding: '1px 6px',
              borderRadius: '9999px',
              fontSize: '10px',
              backgroundColor: activeTab === 'PENDING' ? '#FFEDD5' : '#F1F5F9',
              color: activeTab === 'PENDING' ? '#C2410C' : '#64748B'
            }}
          >
            {pendingOrders.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(20);
            setActiveTab('IN_PROGRESS');
          }}
          style={{
            padding: '10px 0',
            background: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'IN_PROGRESS' ? '3px solid #F59E0B' : '3px solid transparent',
            color: activeTab === 'IN_PROGRESS' ? '#D97706' : '#64748B',
            fontWeight: 800,
            fontSize: '12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <span>En Proceso</span>
          <span
            style={{
              padding: '1px 6px',
              borderRadius: '9999px',
              fontSize: '10px',
              backgroundColor: activeTab === 'IN_PROGRESS' ? '#FEF3C7' : '#F1F5F9',
              color: activeTab === 'IN_PROGRESS' ? '#B45309' : '#64748B'
            }}
          >
            {inProgressOrders.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(20);
            setActiveTab('PACKED');
          }}
          style={{
            padding: '10px 0',
            background: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'PACKED' ? '3px solid #10B981' : '3px solid transparent',
            color: activeTab === 'PACKED' ? '#10B981' : '#64748B',
            fontWeight: 800,
            fontSize: '12px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <span>Listos</span>
          <span
            style={{
              padding: '1px 6px',
              borderRadius: '9999px',
              fontSize: '10px',
              backgroundColor: activeTab === 'PACKED' ? '#D1FAE5' : '#F1F5F9',
              color: activeTab === 'PACKED' ? '#047857' : '#64748B'
            }}
          >
            {packedOrders.length}
          </span>
        </button>
      </div>

      {/* Lista de Pedidos E-commerce con Scroll Fluido Holgado */}
      <main style={{ flex: 1, padding: '16px 16px 140px 16px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '720px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
        {visibleOrders.length === 0 ? (
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '16px',
              border: '1px dashed #CBD5E1',
              padding: '40px 20px',
              textAlign: 'center',
              color: '#94A3B8'
            }}
          >
            <ShoppingBag size={40} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#475569' }}>
              No hay pedidos en esta sección
            </div>
            <p style={{ fontSize: '12px', margin: '4px 0 0' }}>
              Los pedidos validados y aprobados por el comerciante aparecerán aquí automáticamente en tiempo real.
            </p>
          </div>
        ) : (
          visibleOrders.map((order) => {
            const itemCount = order.items?.length || 0;
            const totalUnits = order.items?.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0) || 0;
            const isDelivery = order.shippingInfo?.type !== 'pickup';

            return (
              <div
                key={order.id}
                onClick={() => handleSelectOrder(order)}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '18px',
                  border: '1px solid #E2E8F0',
                  padding: '16px',
                  boxShadow: '0 3px 10px rgba(15, 23, 42, 0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  cursor: 'pointer',
                  transition: 'transform 0.15s ease, border-color 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '14px',
                      fontWeight: 900,
                      color: '#0F172A',
                      backgroundColor: '#F1F5F9',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0'
                    }}
                  >
                    #{order.id}
                  </span>

                  <span style={{ fontSize: '11px', color: '#94A3B8', fontWeight: 600 }}>
                    {order.date}
                  </span>
                </div>

                {/* Indicador del Empacador Asignado */}
                {(order.packedByName || order.pickerName || order.shippingInfo?.packed_by_name || order.shippingInfo?.picker_name) && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      backgroundColor: (activeTab === 'PACKED' || order.status === 'Enviado') ? '#F0FDF4' : '#EFF6FF',
                      border: (activeTab === 'PACKED' || order.status === 'Enviado') ? '1px solid #DCFCE7' : '1px solid #DBEAFE',
                      borderRadius: '8px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: (activeTab === 'PACKED' || order.status === 'Enviado') ? '#166534' : '#1E40AF',
                      width: 'fit-content'
                    }}
                  >
                    <User size={12} />
                    <span>
                      {(activeTab === 'PACKED' || order.status === 'Enviado') ? 'Empacador: ' : 'En preparación: '}
                      <strong>{order.packedByName || order.pickerName || order.shippingInfo?.packed_by_name || order.shippingInfo?.picker_name}</strong>
                    </span>
                  </div>
                )}

                {/* Historial de productos empacados para órdenes listas */}
                {(activeTab === 'PACKED' || order.status === 'Enviado' || order.status === 'Entregado' || order.status === 'COMPLETED') && (
                  <div style={{ backgroundColor: '#F0FDF4', borderRadius: '12px', padding: '10px 12px', border: '1px solid #DCFCE7' }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#047857', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={13} /> Historial de Productos Empacados ({itemCount})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {(order.items || []).map((it, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#166534' }}>
                          <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>• {it.name}</span>
                          <span style={{ fontWeight: 800, color: '#0F172A' }}>x{it.quantity}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Badge de Seguridad: PIN de Retiro en Tienda (Comerciante ↔ Delivery) */}
                <div style={{ backgroundColor: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: '10px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px' }}>
                  <div>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#92400E', textTransform: 'uppercase', display: 'block' }}>
                      🔑 PIN DE RETIRO EN TIENDA
                    </span>
                    <span style={{ fontFamily: 'monospace', fontSize: '16px', fontWeight: 900, color: '#78350F', letterSpacing: '0.15em' }}>
                      {order.pickupPin || order.shippingInfo?.pickup_pin || 'Pendiente'}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '10px', color: '#B45309', fontWeight: 600, maxWidth: '140px' }}>
                    El repartidor debe dictarte este código
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: '8px',
                    borderTop: '1px solid #F1F5F9'
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                    📦 <strong style={{ color: (activeTab === 'PACKED' || order.status === 'Enviado' || order.status === 'Entregado') ? '#059669' : '#EA580C' }}>{totalUnits} unidades</strong>
                  </span>

                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px',
                      fontWeight: 800,
                      color: (activeTab === 'PACKED' || order.status === 'Enviado' || order.status === 'Entregado') ? '#059669' : '#EA580C'
                    }}
                  >
                    <span>{(activeTab === 'PACKED' || order.status === 'Enviado' || order.status === 'Entregado') ? 'Ver Historial' : 'Preparar'}</span>
                    <ChevronRight size={14} />
                  </span>
                </div>
              </div>
            );
          })
        )}
      </main>

      {renderSuperAdminModal()}
    </div>
  );
}
