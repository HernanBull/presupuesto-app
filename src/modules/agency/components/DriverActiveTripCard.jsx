import React, { useState } from 'react';
import {
  MapPin, Navigation, Phone, Copy, Check, CheckCircle2, Package, Loader2
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function DriverActiveTripCard({
  trip,
  isDark,
  busy,
  liveTracking,
  lastPingAt,
  gpsError,
  nowTick,
  onToggleLiveTracking,
  onConfirmPickup,
  onCompleteTrip,
  haptic
}) {
  const [copiedKey, setCopiedKey] = useState('');
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);

  if (!trip) return null;

  const isPickedUp = trip.delivery_telegram_status === 'picked_up';
  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#0D1117] border-[#30363D]' : 'bg-[#F6F8FA] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const fmtBs = (n) =>
    `Bs. ${(Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const copyCode = (val, key, label) => {
    if (!val) return;
    try {
      navigator.clipboard.writeText(String(val));
      setCopiedKey(key);
      haptic?.('light');
      toast.success(`${label} copiado`);
      setTimeout(() => setCopiedKey(prev => (prev === key ? '' : prev)), 1800);
    } catch { }
  };

  const storeName = trip.pickup_store_name || trip.store || 'Comercio aliado';
  const storeAddress = trip.pickup_address || trip.pickupAddress || 'Por confirmar';
  const storePhone = trip.pickup_phone || '';
  const storeMapsUrl = trip.pickup_maps_url || trip.pickupGpsUrl || null;
  const pickupPin = trip.pickup_pin || '';

  const customerName = trip.customer_name || trip.customer || 'Cliente';
  const customerPhone = trip.customer_phone || '';
  const customerAddress = trip.address || trip.delivery_zone || trip.deliveryZone || 'Por confirmar';
  const customerMapsUrl = trip.customer_maps_url || trip.customerMapsUrl || null;
  const deliveryPin = trip.delivery_pin || '';

  const feeUsd = Number(trip.fee_usd ?? trip.feeUsd ?? 0);
  const feeBs = Number(trip.fee_bs ?? trip.feeBs ?? 0);
  const productList = trip.product_list || trip.productList || 'Artículos de la tienda';
  const packageType = trip.package_type || trip.packageType || 'Paquete E-commerce';

  return (
    <div className={`border border-emerald-500/40 rounded-2xl p-4 space-y-3 text-xs ${card}`}>
      {/* Encabezado: ¡VIAJE ACEPTADO CON ÉXITO! */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-inherit">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-500">
            ✅ ¡Viaje Aceptado con Éxito!
          </span>
          <p className="font-black text-sm font-mono mt-0.5">Pedido #{trip.order_id}</p>
          {trip.distanceKm > 0 && (
            <p className={`text-[11px] font-mono ${muted}`}>
              Distancia: {trip.distanceEstimated ? '~' : ''}{trip.distanceKm} km
            </p>
          )}
        </div>
        <div className="text-right font-mono shrink-0 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-2.5 py-1.5">
          <div className="text-[9px] uppercase font-bold text-emerald-500">Pago Delivery</div>
          <div className="text-base font-black text-emerald-500">${feeUsd.toFixed(2)}</div>
          {feeBs > 0 && <div className={`text-[10px] ${muted}`}>{fmtBs(feeBs)}</div>}
        </div>
      </div>

      {/* Productos y detalles del paquete */}
      <div className={`border rounded-xl p-2.5 space-y-1.5 ${sub}`}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
            <Package size={12} className="text-blue-500" /> Productos
          </span>
          <div className="flex flex-wrap gap-1 text-[10px]">
            <span className={`px-1.5 py-0.5 rounded border font-bold ${card}`}>{packageType}</span>
            {trip.weight && (
              <span className={`px-1.5 py-0.5 rounded border font-mono font-bold ${card}`}>⚖️ {trip.weight} kg</span>
            )}
            {trip.quantity && (
              <span className={`px-1.5 py-0.5 rounded border font-mono font-bold ${card}`}>🔢 {trip.quantity} uds</span>
            )}
          </div>
        </div>
        <p className={`font-mono text-[11px] whitespace-pre-wrap ${isDark ? 'text-[#E6EDF3]' : 'text-[#1F2328]'}`}>
          {productList}
        </p>
      </div>

      {/* PASO 1: RECOGIDA EN TIENDA */}
      <div className={`border rounded-xl p-3 space-y-2.5 transition-colors ${
        isPickedUp
          ? 'border-emerald-500/35 bg-emerald-500/5'
          : 'border-blue-500/45 bg-blue-500/5'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[10px] font-black uppercase tracking-wider ${isPickedUp ? 'text-emerald-500' : 'text-blue-500'}`}>
            🏪 Paso 1 · Recogida en Tienda
          </span>
          {isPickedUp && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-[10px] font-black flex items-center gap-1">
              <CheckCircle2 size={11} /> Recogido
            </span>
          )}
        </div>

        <div className="space-y-0.5">
          <p className="font-black text-sm">{storeName}</p>
          <p className={muted}>{storeAddress}</p>
        </div>

        {(storePhone || storeMapsUrl) && (
          <div className="grid grid-cols-2 gap-2">
            {storePhone ? (
              <a
                href={`tel:${storePhone}`}
                className={`py-2 px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 truncate ${card}`}
              >
                <Phone size={13} className="text-blue-500 shrink-0" />
                <span className="truncate">{storePhone}</span>
              </a>
            ) : <div />}
            {storeMapsUrl && (
              <a
                href={storeMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2 px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 ${card}`}
              >
                <MapPin size={13} className="text-blue-500 shrink-0" />
                <span>Maps Tienda</span>
              </a>
            )}
          </div>
        )}

        {/* Código de retiro en tienda */}
        {pickupPin && (
          <div className={`border border-blue-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 ${card}`}>
            <div className="min-w-0">
              <span className="block text-[9px] font-black uppercase tracking-wider text-blue-500">
                🔑 Código de Retiro en Tienda
              </span>
              <span className="font-mono font-black text-lg tracking-[0.2em]">{pickupPin}</span>
              <span className={`block text-[10px] leading-snug ${muted}`}>
                Dicta este código al personal de la tienda para retirar el paquete.
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyCode(pickupPin, 'pickup', 'Código de retiro')}
              className="px-2.5 py-2 rounded-lg bg-[#2F81F7] text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer active:scale-95"
            >
              {copiedKey === 'pickup' ? <Check size={12} /> : <Copy size={12} />}
              <span>{copiedKey === 'pickup' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
        )}

        {!isPickedUp && (
          <button
            type="button"
            disabled={busy}
            onClick={onConfirmPickup}
            className="w-full py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-98"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Package size={14} />}
            <span>Ya recibí el paquete en tienda</span>
          </button>
        )}
      </div>

      {/* PASO 2: ENTREGA AL CLIENTE */}
      <div className={`border rounded-xl p-3 space-y-2.5 transition-colors ${
        isPickedUp
          ? 'border-amber-500/50 bg-amber-500/5'
          : 'border-inherit opacity-95'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-500">
            🏠 Paso 2 · Entrega al Cliente
          </span>
          {isPickedUp && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 text-[10px] font-black">
              Siguiente paso
            </span>
          )}
        </div>

        <div className="space-y-0.5">
          <p className="font-black text-sm">{customerName}</p>
          <p className={muted}>{customerAddress}</p>
        </div>

        {(customerPhone || customerMapsUrl) && (
          <div className="grid grid-cols-2 gap-2">
            {customerPhone ? (
              <a
                href={`tel:${customerPhone}`}
                className={`py-2 px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 truncate ${card}`}
              >
                <Phone size={13} className="text-amber-500 shrink-0" />
                <span className="truncate">{customerPhone}</span>
              </a>
            ) : <div />}
            {customerMapsUrl && (
              <a
                href={customerMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2 px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 ${card}`}
              >
                <Navigation size={13} className="text-amber-500 shrink-0" />
                <span>Maps Cliente</span>
              </a>
            )}
          </div>
        )}

        {/* PIN Secreto de entrega */}
        {deliveryPin && (
          <div className={`border border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 ${card}`}>
            <div className="min-w-0">
              <span className="block text-[9px] font-black uppercase tracking-wider text-amber-500">
                🔐 PIN Secreto de Entrega
              </span>
              <span className="font-mono font-black text-lg tracking-[0.2em]">{deliveryPin}</span>
              <span className={`block text-[10px] leading-snug ${muted}`}>
                Solicítale este código de 6 dígitos al cliente en mano para validar la entrega.
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyCode(deliveryPin, 'delivery', 'PIN de entrega')}
              className="px-2.5 py-2 rounded-lg bg-amber-600 text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer active:scale-95"
            >
              {copiedKey === 'delivery' ? <Check size={12} /> : <Copy size={12} />}
              <span>{copiedKey === 'delivery' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
        )}

        {confirmingDelivery ? (
          <div className={`border border-emerald-500/40 bg-emerald-500/10 rounded-xl p-2.5 space-y-2`}>
            <p className="text-[11px] font-bold text-center">
              ¿Confirmas que entregaste el pedido <b>#{trip.order_id}</b> al cliente?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDelivery(false)}
                className={`py-2 rounded-lg border font-bold cursor-pointer ${card}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirmingDelivery(false);
                  onCompleteTrip();
                }}
                className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>Sí, entregado</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => { haptic?.('medium'); setConfirmingDelivery(true); }}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-98"
          >
            <CheckCircle2 size={14} />
            <span>Marcar como Entregado</span>
          </button>
        )}
      </div>

      {/* Barra compacta opcional de GPS en vivo */}
      <div className={`border rounded-xl px-3 py-2 flex items-center justify-between gap-2 ${sub}`}>
        <div className="min-w-0">
          <div className="font-bold text-[11px] flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${liveTracking ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            <span className="truncate">{liveTracking ? 'Ruta en vivo activa' : 'Compartir ruta en vivo'}</span>
          </div>
          <p className={`text-[10px] truncate ${muted}`}>
            {gpsError
              ? gpsError
              : liveTracking
                ? (lastPingAt ? `Señal hace ${Math.max(0, Math.floor((nowTick - lastPingAt) / 1000))} s` : 'Buscando GPS...')
                : 'Opcional · envía tu GPS cada 12 s'}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleLiveTracking}
          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer ${
            liveTracking ? 'bg-emerald-600 text-white' : 'bg-[#2F81F7] text-white'
          }`}
        >
          {liveTracking ? 'Pausar' : 'Activar'}
        </button>
      </div>
    </div>
  );
}

