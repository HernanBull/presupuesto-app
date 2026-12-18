import React, { useState, useEffect, useMemo } from 'react';
import {
  Bike, CheckCircle2, Clock, ChevronDown, ChevronUp,
  MessageCircle, DollarSign, Calendar, RefreshCw, Check, User
} from 'lucide-react';
import { supabase } from '../../../supabaseClient';
import toast from 'react-hot-toast';
import { buildWhatsAppUrl } from '../utils/whatsappHelper';

const parseOrderShippingCost = (shippingInfo) => {
  try {
    const parsed = typeof shippingInfo === 'string' ? JSON.parse(shippingInfo) : shippingInfo;
    if (parsed && parsed.cost !== undefined && parsed.cost !== null && parsed.cost !== '') {
      const val = Number(parsed.cost);
      if (!Number.isNaN(val)) return val;
    }
  } catch {}
  return 0;
};

export default function MerchantMototaxiPayouts({ bcvRate = 888.89 }) {
  const [orders, setOrders] = useState([]);
  const [paidOrderIds, setPaidOrderIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingDriverKey, setSavingDriverKey] = useState(null);
  const [period, setPeriod] = useState('week'); // 'today' | 'week' | 'month' | 'all'
  const [expandedDriver, setExpandedDriver] = useState(null);

  const loadData = async () => {
    const wsId = localStorage.getItem('activeWorkspace');
    if (!wsId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [{ data: ordData, error: ordErr }, { data: wsData }] = await Promise.all([
        supabase
          .from('ecommerce_orders_v2')
          .select('id, date, customer, status, shipping_info, delivery_driver_id, delivery_driver_name, delivery_driver_phone, delivery_driver_moto, delivery_driver_code, order_type, address')
          .eq('workspace_id', wsId)
          .ilike('status', '%entregado%')
          .order('date', { ascending: false })
          .limit(400),
        supabase
          .from('workspaces')
          .select('config')
          .eq('id', wsId)
          .maybeSingle()
      ]);

      if (ordErr) throw ordErr;

      const deliveryOrders = (ordData || []).filter(o => {
        const type = (o.order_type || '').toLowerCase();
        const addr = (o.address || '').toLowerCase();
        const isPos = type === 'pos' || addr.includes('venta en mostrador') || addr.includes('(pos)');
        return !isPos && (o.delivery_driver_id || o.delivery_driver_name);
      });
      setOrders(deliveryOrders);

      const savedPaid = Array.isArray(wsData?.config?.mototaxiPaidOrderIds)
        ? wsData.config.mototaxiPaidOrderIds
        : (() => {
            try {
              return JSON.parse(localStorage.getItem(`mototaxi_paid_${wsId}`) || '[]');
            } catch {
              return [];
            }
          })();
      setPaidOrderIds(savedPaid);
    } catch (err) {
      console.error('Error cargando liquidación motorizados:', err);
      toast.error('No se pudieron cargar las carreras de motorizados');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredOrders = useMemo(() => {
    if (period === 'all') return orders;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    let cutoff = startOfToday;
    if (period === 'week') {
      cutoff = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
    } else if (period === 'month') {
      cutoff = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    }

    return orders.filter(o => o.date && new Date(o.date) >= cutoff);
  }, [orders, period]);

  const driverGroups = useMemo(() => {
    const paidSet = new Set(paidOrderIds);
    const map = new Map();

    filteredOrders.forEach(o => {
      const key = o.delivery_driver_id || o.delivery_driver_name || 'Sin asignar';
      if (!map.has(key)) {
        map.set(key, {
          key,
          driverId: o.delivery_driver_id || '',
          name: o.delivery_driver_name || 'Repartidor',
          phone: o.delivery_driver_phone || '',
          moto: o.delivery_driver_moto || 'Moto',
          code: o.delivery_driver_code || '',
          orders: [],
          totalUsd: 0,
          pendingUsd: 0,
          pendingOrderIds: []
        });
      }
      const grp = map.get(key);
      const fee = parseOrderShippingCost(o.shipping_info);
      const isPaid = paidSet.has(o.id);
      grp.orders.push({ ...o, fee, isPaid });
      grp.totalUsd += fee;
      if (!isPaid) {
        grp.pendingUsd += fee;
        grp.pendingOrderIds.push(o.id);
      }
    });

    return Array.from(map.values()).sort((a, b) => b.pendingUsd - a.pendingUsd || b.orders.length - a.orders.length);
  }, [filteredOrders, paidOrderIds]);

  const totals = useMemo(() => {
    return driverGroups.reduce(
      (acc, g) => ({
        rides: acc.rides + g.orders.length,
        totalUsd: acc.totalUsd + g.totalUsd,
        pendingUsd: acc.pendingUsd + g.pendingUsd
      }),
      { rides: 0, totalUsd: 0, pendingUsd: 0 }
    );
  }, [driverGroups]);

  const handleMarkDriverPaid = async (group) => {
    if (!group.pendingOrderIds.length) return;
    const wsId = localStorage.getItem('activeWorkspace');
    if (!wsId) return;

    setSavingDriverKey(group.key);
    try {
      const updatedPaidIds = Array.from(new Set([...paidOrderIds, ...group.pendingOrderIds]));
      const { data: wsData } = await supabase.from('workspaces').select('config').eq('id', wsId).maybeSingle();
      const updatedConfig = {
        ...(wsData?.config || {}),
        mototaxiPaidOrderIds: updatedPaidIds
      };

      const { error } = await supabase.from('workspaces').update({ config: updatedConfig }).eq('id', wsId);
      if (error) throw error;

      localStorage.setItem(`mototaxi_paid_${wsId}`, JSON.stringify(updatedPaidIds));
      setPaidOrderIds(updatedPaidIds);
      toast.success(`Liquidación marcada como pagada para ${group.name}`);
    } catch (err) {
      console.error('Error guardando liquidación:', err);
      toast.error('No se pudo registrar el pago');
    } finally {
      setSavingDriverKey(null);
    }
  };

  const weeklyCutDate = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
    const daysLeft = Math.max(0, Math.round((weekEnd.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / (1000 * 60 * 60 * 24)));
    return {
      startStr: weekStart.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }),
      endStr: weekEnd.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
      daysLeft
    };
  }, []);

  return (
    <div className="space-y-5">
      {/* Resumen superior */}
      <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <Bike size={22} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-wide">
                Liquidación Semanal de Motorizados
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Corte semanal cada 7 días ({weeklyCutDate.startStr} al {weeklyCutDate.endStr} • {weeklyCutDate.daysLeft === 0 ? '¡Hoy es día de pago!' : `Pago en ${weeklyCutDate.daysLeft} ${weeklyCutDate.daysLeft === 1 ? 'día' : 'días'}`}). Liquidación a la tasa BCV del día de corte/cierre (<strong className="font-mono text-slate-700 dark:text-slate-200">Bs. {bcvRate.toFixed(2)}</strong>).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-orange-500' : 'text-orange-500'} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Filtros de período */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'week', label: 'Semana (7 días)' },
            { id: 'today', label: 'Hoy' },
            { id: 'month', label: 'Este mes' },
            { id: 'all', label: 'Histórico' }
          ].map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                period === p.id
                  ? 'bg-orange-500 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Carreras Completadas</span>
            <span className="text-xl font-black font-mono text-slate-900 dark:text-white mt-0.5 block">
              {totals.rides} {totals.rides === 1 ? 'carrera' : 'carreras'}
            </span>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-white/10">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Facturado Delivery</span>
            <span className="text-xl font-black font-mono text-slate-900 dark:text-white mt-0.5 block">
              ${totals.totalUsd.toFixed(2)} USD
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              ≈ Bs. {(totals.totalUsd * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20">
            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider block">Pendiente por Liquidar</span>
            <span className="text-xl font-black font-mono text-amber-700 dark:text-amber-300 mt-0.5 block">
              ${totals.pendingUsd.toFixed(2)} USD
            </span>
            <span className="text-[11px] font-mono text-amber-600/90 dark:text-amber-400">
              ≈ Bs. {(totals.pendingUsd * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Lista de conductores */}
      {loading ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-10 text-center text-sm font-bold text-slate-400">
          Cargando carreras de motorizados...
        </div>
      ) : driverGroups.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-10 text-center space-y-2">
          <Bike size={34} className="mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">No hay carreras registradas en este período</p>
          <p className="text-xs text-slate-400">Cuando los repartidores completen pedidos entregados, aparecerán aquí automáticamente.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {driverGroups.map(group => {
            const isExpanded = expandedDriver === group.key;
            const allPaid = group.pendingOrderIds.length === 0;
            const pendingBs = (group.pendingUsd * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const totalBs = (group.totalUsd * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

            const waSummary = `Hola ${group.name}, resumen de tus ${group.orders.length} carrera(s) en nuestro comercio:\n• Total generado: $${group.totalUsd.toFixed(2)} USD (Bs. ${totalBs})\n• Pendiente por liquidar: $${group.pendingUsd.toFixed(2)} USD (Bs. ${pendingBs})`;
            const waUrl = group.phone && group.phone !== 'Sin teléfono' ? buildWhatsAppUrl(group.phone, waSummary) : null;

            return (
              <div
                key={group.key}
                className="bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 rounded-3xl p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                      allPaid
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                        : 'bg-amber-50 border-amber-200 text-amber-600'
                    }`}>
                      <User size={20} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                          {group.name}
                        </h3>
                        {group.code && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300">
                            {group.code}
                          </span>
                        )}
                        <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                          allPaid
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          {allPaid ? 'Liquidado' : `${group.pendingOrderIds.length} pendiente(s)`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        🏍️ {group.moto} {group.phone ? `• 📱 ${group.phone}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 justify-between md:justify-end">
                    <div className="text-left md:text-right mr-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        {group.orders.length} {group.orders.length === 1 ? 'carrera' : 'carreras'} • Por pagar
                      </span>
                      <span className={`text-base sm:text-lg font-black font-mono ${
                        allPaid ? 'text-emerald-600' : 'text-slate-900 dark:text-white'
                      }`}>
                        ${(allPaid ? group.totalUsd : group.pendingUsd).toFixed(2)} USD
                      </span>
                      <span className="block text-[11px] font-mono text-slate-500">
                        Bs. {allPaid ? totalBs : pendingBs}
                      </span>
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                      >
                        <MessageCircle size={14} />
                        <span>WhatsApp</span>
                      </a>
                    )}

                    {!allPaid && (
                      <button
                        type="button"
                        disabled={savingDriverKey === group.key}
                        onClick={() => handleMarkDriverPaid(group)}
                        className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
                      >
                        <Check size={14} />
                        <span>{savingDriverKey === group.key ? 'Guardando...' : 'Marcar Pagado'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedDriver(isExpanded ? null : group.key)}
                      className="p-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 text-slate-600 dark:text-zinc-300 cursor-pointer"
                      title="Ver detalle de carreras"
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-2">
                    {group.orders.map(ord => (
                      <div
                        key={ord.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-100 dark:border-white/5 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-slate-800 dark:text-white bg-white dark:bg-zinc-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-white/10">
                            #{ord.id}
                          </span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">{ord.customer || 'Cliente'}</span>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Calendar size={12} />
                            {ord.date ? new Date(ord.date).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-black text-slate-900 dark:text-white">
                            ${ord.fee.toFixed(2)} USD
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            ord.isPaid
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}>
                            {ord.isPaid ? 'Pagado' : 'Pendiente'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

