import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Clock, MapPin, RefreshCw, Loader2, Radio, CheckCircle2, AlertTriangle } from 'lucide-react';
import { fetchAgencyOperations, extractDeliveryFee } from '../services/agencyService';

const TABS = [
  { id: 'active', label: 'En Camino', icon: Radio },
  { id: 'pending', label: 'En Subasta', icon: Clock },
  { id: 'delivered', label: 'Entregados Hoy', icon: CheckCircle2 },
  { id: 'aborted', label: 'Incidencias', icon: AlertTriangle }
];

export default function AgencyDispatchPage() {
  const { agency, isDark } = useOutletContext();
  const [tab, setTab] = useState('active');
  const [ops, setOps] = useState({ pendingTrips: [], activeTrips: [], todayOrders: [] });
  const [loading, setLoading] = useState(true);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchAgencyOperations(agency?.id);
      setOps(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [agency?.id]);

  const delivered = ops.todayOrders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
  const aborted = ops.todayOrders.filter(o => o.delivery_telegram_status === 'aborted' || o.status === 'Cancelado');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Despacho en Vivo</h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>Supervisa todos los pedidos asignados a {agency?.name}.</p>
        </div>
        <button type="button" onClick={load} className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 self-start sm:self-auto cursor-pointer ${card}`}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Tabs */}
      <div className={`grid grid-cols-2 sm:flex gap-1.5 p-1 border rounded-2xl ${sub}`}>
        {TABS.map(({ id, label, icon: Icon }) => {
          const count = id === 'active' ? ops.activeTrips.length : id === 'pending' ? ops.pendingTrips.length : id === 'delivered' ? delivered.length : aborted.length;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === id ? 'bg-[#2F81F7] text-white' : `${muted}`
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
              <span className="text-[10px] font-mono opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className={`border rounded-2xl p-10 text-center ${card}`}><Loader2 size={24} className="animate-spin mx-auto text-blue-500" /></div>
      ) : tab === 'active' ? (
        ops.activeTrips.length === 0 ? (
          <div className={`border rounded-2xl p-10 text-center text-sm ${muted} ${card}`}>No hay viajes activos en este momento.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ops.activeTrips.map(t => {
              const mins = t.start_time ? Math.floor((Date.now() - new Date(t.start_time).getTime()) / 60000) : 0;
              const delayed = mins > 40;
              return (
                <div key={t.order_id} className={`border rounded-2xl p-4 space-y-2 ${card} ${delayed ? 'border-amber-500/50' : ''}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-black text-sm">#{t.order_id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${delayed ? 'bg-amber-500/15 text-amber-500' : 'bg-blue-500/15 text-blue-500'}`}>
                      {mins} min
                    </span>
                  </div>
                  <p className="text-xs font-bold">{t.driver_name || 'Repartidor'} <span className={`font-normal ${muted}`}>· {t.driver_moto || 'Moto'}</span></p>
                  <p className={`text-xs ${muted}`}>Cliente: {t.customer_name || 'Cliente'}</p>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'pending' ? (
        ops.pendingTrips.length === 0 ? (
          <div className={`border rounded-2xl p-10 text-center text-sm ${muted} ${card}`}>No hay pedidos en espera de repartidor.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ops.pendingTrips.map(t => (
              <div key={t.order_id} className={`border rounded-2xl p-4 space-y-1.5 ${card}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono font-black text-sm">#{t.order_id}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500">En Telegram</span>
                </div>
                <p className={`text-xs ${muted}`}>Esperando que un chofer acepte el viaje en el grupo.</p>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-2">
          {(tab === 'delivered' ? delivered : aborted).length === 0 ? (
            <div className={`border rounded-2xl p-10 text-center text-sm ${muted} ${card}`}>Sin registros hoy.</div>
          ) : (
            (tab === 'delivered' ? delivered : aborted).map(o => (
              <div key={o.id} className={`border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 ${card}`}>
                <div>
                  <span className="font-mono font-black text-sm">#{o.id}</span>
                  <p className={`text-xs ${muted}`}>{o.pickup_store_name || 'Comercio'} → {o.delivery_driver_name || 'Sin asignar'}</p>
                  {o.delivery_abort_reason && <p className="text-xs text-amber-500 mt-0.5">Motivo: {o.delivery_abort_reason}</p>}
                </div>
                <span className="font-mono font-bold text-sm text-emerald-500">
                  ${extractDeliveryFee(o.shipping_info, Number(agency?.moto_base_fee || agency?.base_fee || 2)).toFixed(2)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

