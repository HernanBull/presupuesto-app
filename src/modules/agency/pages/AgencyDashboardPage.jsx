import React, { useState, useEffect } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import {
  Users, Radio, DollarSign, CheckCircle2, AlertTriangle,
  Bike, Car, RefreshCw, ArrowRight, Clock
} from 'lucide-react';
import {
  fetchAgencyDrivers,
  fetchAgencyOperations,
  fetchBcvRate,
  extractDeliveryFee
} from '../services/agencyService';

export default function AgencyDashboardPage() {
  const { agency, isDark } = useOutletContext();
  const [drivers, setDrivers] = useState([]);
  const [ops, setOps] = useState({ pendingTrips: [], activeTrips: [], todayOrders: [] });
  const [bcvRate, setBcvRate] = useState(null);
  const [loading, setLoading] = useState(true);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const load = async () => {
    setLoading(true);
    try {
      const [drv, opData, rate] = await Promise.all([
        fetchAgencyDrivers(agency?.id),
        fetchAgencyOperations(agency?.id),
        fetchBcvRate()
      ]);
      setDrivers(drv);
      setOps(opData);
      setBcvRate(rate);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [agency?.id]);

  const disponibles = drivers.filter(d => d.status === 'disponible' && !d.banned).length;
  const enRuta = ops.activeTrips.length;
  const motoCount = drivers.filter(d => d.vehicle_type !== 'car').length;
  const carCount = drivers.filter(d => d.vehicle_type === 'car').length;

  const deliveredOrders = ops.todayOrders.filter(o => o.status === 'Entregado' || o.delivery_telegram_status === 'delivered');
  const abortedOrders = ops.todayOrders.filter(o => o.delivery_telegram_status === 'aborted' || o.status === 'Cancelado');
  const totalFletesUsd = deliveredOrders.reduce((acc, o) => acc + extractDeliveryFee(o.shipping_info, Number(agency?.moto_base_fee || agency?.base_fee || 2)), 0);

  const delayedTrips = ops.activeTrips.filter(t => {
    const mins = t.start_time ? Math.floor((Date.now() - new Date(t.start_time).getTime()) / 60000) : 0;
    return mins > 40;
  });

  const incidentDrivers = drivers.filter(d => d.status === 'accidentado');

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Panel Operativo</h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Resumen en vivo de {agency?.name} · {agency?.city || 'Venezuela'}
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 self-start sm:self-auto cursor-pointer ${card}`}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Alertas prioritarias */}
      {(delayedTrips.length > 0 || incidentDrivers.length > 0 || ops.pendingTrips.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ops.pendingTrips.length > 0 && (
            <Link
              to="/agencia/despacho"
              className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                <Clock size={16} />
                <span>{ops.pendingTrips.length} pedido(s) esperando chofer</span>
              </div>
              <ArrowRight size={14} className="text-amber-600 shrink-0" />
            </Link>
          )}
          {delayedTrips.length > 0 && (
            <Link
              to="/agencia/despacho"
              className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                <AlertTriangle size={16} />
                <span>{delayedTrips.length} viaje(s) &gt; 40 min</span>
              </div>
              <ArrowRight size={14} className="text-amber-600 shrink-0" />
            </Link>
          )}
          {incidentDrivers.length > 0 && (
            <Link
              to="/agencia/flota"
              className="p-3.5 rounded-2xl border border-red-500/30 bg-red-500/10 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 text-xs font-bold text-red-500">
                <AlertTriangle size={16} />
                <span>{incidentDrivers.length} chofer(es) reportaron incidencia</span>
              </div>
              <ArrowRight size={14} className="text-red-500 shrink-0" />
            </Link>
          )}
        </div>
      )}

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className={`border rounded-2xl p-4 sm:p-5 ${card}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider ${muted}`}>Disponibles</span>
            <Users size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-emerald-500 tabular-nums">{disponibles}</p>
          <p className={`text-[11px] mt-1 ${muted}`}>de {drivers.length} registrados</p>
        </div>

        <div className={`border rounded-2xl p-4 sm:p-5 ${card}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider ${muted}`}>En Ruta</span>
            <Radio size={16} className="text-blue-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-blue-500 tabular-nums">{enRuta}</p>
          <p className={`text-[11px] mt-1 ${muted}`}>{ops.pendingTrips.length} en subasta</p>
        </div>

        <div className={`border rounded-2xl p-4 sm:p-5 ${card}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider ${muted}`}>Entregados Hoy</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black tabular-nums">{deliveredOrders.length}</p>
          <p className={`text-[11px] mt-1 ${muted}`}>{abortedOrders.length} cancelados/abortados</p>
        </div>

        <div className={`border rounded-2xl p-4 sm:p-5 ${card}`}>
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider ${muted}`}>Fletes Hoy</span>
            <DollarSign size={16} className="text-blue-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono tabular-nums">${totalFletesUsd.toFixed(2)}</p>
          <p className={`text-[11px] mt-1 ${muted}`}>
            {bcvRate ? `≈ Bs. ${(totalFletesUsd * bcvRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })}` : 'USD acumulados'}
          </p>
        </div>
      </div>

      {/* Flota Moto vs Carro + Accesos Rápidos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-2xl p-5 space-y-4 ${card}`}>
          <h2 className="text-sm font-black uppercase tracking-wider">Composición de tu Flota</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className={`border rounded-xl p-4 ${sub}`}>
              <div className="flex items-center gap-2 text-blue-500 font-bold text-xs mb-1">
                <Bike size={16} /> Motos
              </div>
              <p className="text-2xl font-black tabular-nums">{motoCount}</p>
              <p className={`text-[11px] mt-0.5 ${muted}`}>
                Base: ${Number(agency?.moto_base_fee ?? agency?.base_fee ?? 2).toFixed(2)} USD
              </p>
            </div>
            <div className={`border rounded-xl p-4 ${sub}`}>
              <div className="flex items-center gap-2 text-emerald-500 font-bold text-xs mb-1">
                <Car size={16} /> Carros
              </div>
              <p className="text-2xl font-black tabular-nums">{carCount}</p>
              <p className={`text-[11px] mt-0.5 ${muted}`}>
                {agency?.car_enabled ? `Base: $${Number(agency?.car_base_fee ?? 4).toFixed(2)} USD` : 'No activo'}
              </p>
            </div>
          </div>
        </div>

        <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
          <h2 className="text-sm font-black uppercase tracking-wider">Acciones Rápidas</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              to="/agencia/tarifas"
              className="px-4 py-3 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center justify-between transition-colors"
            >
              <span>Editar Tarifas Moto / Carro</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/agencia/flota"
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between ${sub}`}
            >
              <span>Gestionar Repartidores</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/agencia/despacho"
              className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between sm:col-span-2 ${sub}`}
            >
              <span>Abrir Tablero de Despacho en Vivo</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

