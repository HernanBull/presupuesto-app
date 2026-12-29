import React, { useState, useEffect } from 'react';
import { supabase } from '../../../supabaseClient';
import { 
  Truck, Activity, Users, CheckCircle2, 
  Clock, Search, AlertTriangle, X, Trash2
} from 'lucide-react';

export default function DeliveryFleetDashboard({ agenciesProp = null }) {
  const [drivers, setDrivers] = useState([]);
  const [activeTrips, setActiveTrips] = useState([]);
  const [agencies, setAgencies] = useState(agenciesProp || []);
  const [selectedAgencyId, setSelectedAgencyId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (Array.isArray(agenciesProp)) {
      setAgencies(agenciesProp);
    }
  }, [agenciesProp]);

  useEffect(() => {
    fetchData();
    if (!agenciesProp) fetchAgencies();

    // Set up Realtime subscriptions
    const driversSub = supabase
      .channel('drivers-status')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_drivers' }, payload => {
        fetchData();
      })
      .subscribe();

    const tripsSub = supabase
      .channel('trips-status')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_active_trips' }, payload => {
        fetchData();
      })
      .subscribe();

    // Set an interval to update times every minute
    const interval = setInterval(() => {
      setActiveTrips(prev => [...prev]); // force re-render for timers
    }, 60000);

    return () => {
      supabase.removeChannel(driversSub);
      supabase.removeChannel(tripsSub);
      clearInterval(interval);
    };
  }, []);

  const fetchAgencies = async () => {
    try {
      const { data, error } = await supabase
        .from('delivery_agencies')
        .select('id, name, code, telegram_group_id, is_master, is_active')
        .order('is_master', { ascending: false })
        .order('created_at', { ascending: true });
      if (!error && data) setAgencies(data);
    } catch {}
  };

  const fetchData = async () => {
    try {
      const [driversRes, tripsRes] = await Promise.all([
        supabase.from('delivery_drivers').select('*'),
        supabase.from('delivery_active_trips').select('*')
      ]);
      if (driversRes.data) setDrivers(driversRes.data);
      if (tripsRes.data) setActiveTrips(tripsRes.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleChangeStatus = async (driverId, newStatus) => {
    try {
      await supabase.from('delivery_drivers').update({ status: newStatus }).eq('id', driverId);
      // realtime will update UI, or we can just call fetchData()
      fetchData();
    } catch (e) {
      alert('Error cambiando estado');
    }
  };

  const handleAbortTrip = async (orderId) => {
    if (!window.confirm('¿Estás seguro de abortar este viaje desde el panel?')) return;
    try {
      const trip = activeTrips.find(t => t.order_id === orderId);
      if (!trip) return;
      await supabase.from('delivery_active_trips').delete().eq('order_id', orderId);
      await supabase.from('delivery_pending_trips').insert([{ 
        order_id: trip.order_id, 
        customer_data: trip.customer_data, 
        delivery_pin: trip.pin 
      }]);
      fetchData();
    } catch (e) {
      alert('Error abortando viaje');
    }
  };

  const handleDeleteDriver = async (driverId, driverName) => {
    if (!window.confirm(`¿Estás seguro de eliminar al repartidor "${driverName || 'seleccionado'}" de la flota? Esta acción no se puede deshacer.`)) return;
    try {
      const { error } = await supabase.from('delivery_drivers').delete().eq('id', driverId);
      if (error) throw error;
      setDrivers(prev => prev.filter(d => d.id !== driverId));
    } catch (e) {
      console.error('Error eliminando repartidor:', e);
      alert('Error eliminando repartidor');
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'disponible': return 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20';
      case 'ocupado': return 'text-blue-700 bg-blue-50 border-blue-200';
      case 'accidentado': return 'text-amber-500 bg-amber-500/10 border-amber-500/20';
      default: return 'text-[#555555] bg-[#F3F4F6] border-[#E5E7EB]';
    }
  };

  const getStatusDot = (status) => {
    switch (status) {
      case 'disponible': return 'bg-emerald-500';
      case 'ocupado': return 'bg-blue-600';
      case 'accidentado': return 'bg-amber-500';
      default: return 'bg-zinc-500';
    }
  };

  // Metrics (filtradas por agencia seleccionada)
  const scopedDrivers = selectedAgencyId === 'all'
    ? drivers
    : drivers.filter(d => String(d.agency_id) === String(selectedAgencyId));
  const scopedTrips = selectedAgencyId === 'all'
    ? activeTrips
    : activeTrips.filter(t => String(t.agency_id) === String(selectedAgencyId));

  const disponiblesCount = scopedDrivers.filter(d => d.status === 'disponible').length;
  const ocupadosCount = scopedDrivers.filter(d => d.status === 'ocupado').length;
  const inactivosCount = scopedDrivers.filter(d => !['disponible', 'ocupado'].includes(d.status)).length;

  const filteredDrivers = scopedDrivers.filter(d => 
    (d.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
    (d.driver_code || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Filtro Global / por Agencia */}
      {agencies.length > 0 && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-black uppercase tracking-widest text-[#555555]">
            Vista de Flota por Agencia Aliada
          </div>
          <select
            value={selectedAgencyId}
            onChange={e => setSelectedAgencyId(e.target.value)}
            className="bg-[#F8F9FA] border border-[#E5E7EB] rounded-xl px-4 py-2 text-sm text-[#111111] focus:outline-none focus:border-indigo-500/50 cursor-pointer"
          >
            <option value="all">🌐 Todas las Agencias ({drivers.length} choferes)</option>
            {agencies.map(ag => (
              <option key={ag.id || ag.telegram_group_id} value={ag.id || ''}>
                {ag.name}{ag.is_master ? ' (Maestra)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-emerald-500"><Users size={64} /></div>
          <h3 className="text-[#555555] text-xs font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500"></div> Disponibles
          </h3>
          <p className="text-3xl font-black text-[#111111]">{disponiblesCount}</p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-blue-600"><Truck size={64} /></div>
          <h3 className="text-[#555555] text-xs font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-blue-600"></div> Ocupados
          </h3>
          <p className="text-3xl font-black text-[#111111]">{ocupadosCount}</p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-amber-500"><AlertTriangle size={64} /></div>
          <h3 className="text-[#555555] text-xs font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-zinc-500"></div> Inactivos / Desc.
          </h3>
          <p className="text-3xl font-black text-[#111111]">{inactivosCount}</p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-indigo-500"><Activity size={64} /></div>
          <h3 className="text-[#555555] text-xs font-bold uppercase tracking-widest mb-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></div> Viajes en Curso
          </h3>
          <p className="text-3xl font-black text-[#111111]">{scopedTrips.length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Columna Izquierda: Tabla de Repartidores */}
        <div className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-3xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-lg font-bold text-[#111111] uppercase tracking-widest flex items-center gap-2">
                <Users className="text-blue-600" /> Flota Registrada
              </h2>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" size={16} />
              <input 
                type="text" 
                placeholder="Buscar repartidor..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 bg-[#F8F9FA] border border-[#E5E7EB] rounded-xl text-sm text-[#111111] focus:outline-none focus:border-blue-500 w-full sm:w-64"
              />
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden flex flex-col gap-4 mt-4">
            {filteredDrivers.map(driver => (
              <div key={driver.id} className={`bg-[#F8F9FA] border border-[#E5E7EB] rounded-2xl p-4 flex flex-col gap-3 ${driver.banned ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-3">
                  <div className="relative group/avatar">
                    <div className="w-10 h-10 rounded-full bg-[#F3F4F6] flex items-center justify-center font-bold text-[#111111] border border-[#E5E7EB] shrink-0">
                      {(driver.name || '?').charAt(0)}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[#111111] text-sm truncate">{driver.name}</p>
                    <p className="text-xs text-[#6B7280] font-mono">{driver.driver_code}</p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => handleDeleteDriver(driver.id, driver.name)}
                    className="p-2 rounded-xl bg-blue-600/10 hover:bg-blue-600/20 text-[#E53935] hover:text-red-700 border border-red-500/20 transition-all cursor-pointer shrink-0"
                    title="Eliminar repartidor"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <div>
                    <p className="text-[10px] text-[#6B7280] uppercase tracking-widest font-bold">Agencia</p>
                    <p className="text-sm text-[#111111]">{driver.agencia || 'Independiente'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#6B7280] uppercase tracking-widest font-bold">Vehículo</p>
                    <p className="text-xs text-[#555555]">{driver.moto} {driver.placa && `- ${driver.placa}`}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-3 mt-1">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider ${getStatusColor(driver.status || 'descansando')}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${getStatusDot(driver.status || 'descansando')}`}></span>
                    {driver.status || 'DESCANSANDO'}
                  </span>
                  <select 
                    value={driver.status || 'descansando'}
                    onChange={(e) => handleChangeStatus(driver.id, e.target.value)}
                    className="bg-white border border-[#E5E7EB] text-[#111111] text-[10px] uppercase font-bold tracking-widest rounded-lg px-2 py-1.5 outline-none cursor-pointer"
                  >
                    <option value="disponible">Disponible</option>
                    <option value="ocupado">Ocupado</option>
                    <option value="accidentado">Accidentado</option>
                    <option value="descansando">Descansando</option>
                  </select>
                </div>
              </div>
            ))}
            {filteredDrivers.length === 0 && (
              <div className="py-8 text-center text-[#6B7280] text-sm border border-[#E5E7EB] rounded-xl">No se encontraron repartidores</div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto mt-4">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[#E5E7EB]">
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-widest text-[#6B7280]">Repartidor</th>
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-widest text-[#6B7280]">Agencia / Vehículo</th>
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-widest text-[#6B7280] text-center">Estado</th>
                  <th className="py-3 px-4 text-xs font-bold uppercase tracking-widest text-[#6B7280] text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredDrivers.map(driver => (
                  <tr key={driver.id} className={`border-b border-[#E5E7EB] hover:bg-[#F3F4F6] transition-colors ${driver.banned ? 'opacity-50' : ''}`}>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="relative group/avatar">
                          <div className="w-10 h-10 rounded-full bg-[#F3F4F6] flex items-center justify-center font-bold text-[#111111] border border-[#E5E7EB] shrink-0">
                            {(driver.name || '?').charAt(0)}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteDriver(driver.id, driver.name)}
                            className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-600 hover:bg-blue-600 text-white flex items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity shadow-md cursor-pointer"
                            title="Eliminar repartidor"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                        <div>
                          <p className="font-bold text-[#111111] text-sm">{driver.name}</p>
                          <p className="text-xs text-[#6B7280] font-mono">{driver.driver_code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <p className="text-sm text-[#111111]">{driver.agencia || 'Independiente'}</p>
                      <p className="text-xs text-[#6B7280]">{driver.moto} {driver.placa && `- ${driver.placa}`}</p>
                    </td>
                    <td className="py-4 px-4 text-center">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border uppercase tracking-wider ${getStatusColor(driver.status || 'descansando')}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${getStatusDot(driver.status || 'descansando')}`}></span>
                        {driver.status || 'DESCANSANDO'}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <select 
                          value={driver.status || 'descansando'}
                          onChange={(e) => handleChangeStatus(driver.id, e.target.value)}
                          className="bg-[#F8F9FA] border border-[#E5E7EB] text-[#111111] text-xs rounded-lg px-2 py-1.5 outline-none cursor-pointer hover:border-white/20"
                        >
                          <option value="disponible">Disponible</option>
                          <option value="ocupado">Ocupado</option>
                          <option value="accidentado">Accidentado</option>
                          <option value="descansando">Descansando</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteDriver(driver.id, driver.name)}
                          className="p-1.5 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-[#E53935] hover:text-red-700 border border-red-500/20 transition-all cursor-pointer"
                          title="Eliminar repartidor de la flota"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredDrivers.length === 0 && (
                  <tr>
                    <td colSpan="4" className="py-8 text-center text-[#6B7280] text-sm">No se encontraron repartidores</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Columna Derecha: Viajes Activos */}
        <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 flex flex-col h-full">
          <h2 className="text-lg font-bold text-[#111111] uppercase tracking-widest flex items-center gap-2 mb-6">
            <Activity className="text-indigo-500" /> Viajes en Curso
          </h2>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-4 max-h-[600px]">
            {scopedTrips.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-[#6B7280] py-10">
                <CheckCircle2 size={40} className="mb-3 opacity-20" />
                <p className="text-sm">Todo tranquilo en las calles.</p>
              </div>
            ) : (
              scopedTrips.map(trip => {
                const startTime = new Date(trip.start_time);
                const diffMinutes = Math.floor((new Date() - startTime) / 60000);
                const isDelayed = diffMinutes > 45;
                const driverObj = drivers.find(d => d.id === trip.driver_id);
                
                return (
                  <div key={trip.order_id} className={`p-4 rounded-2xl border relative overflow-hidden ${isDelayed ? 'bg-blue-600/10 border-red-500/30' : 'bg-[#F8F9FA] border-[#E5E7EB]'}`}>
                    {isDelayed && (
                      <div className="absolute top-0 right-0 left-0 h-1 bg-blue-600 animate-pulse"></div>
                    )}
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <span className="text-xs font-bold text-[#555555] uppercase tracking-widest">Pedido</span>
                        <p className="text-[#111111] font-mono font-bold">#{trip.order_id}</p>
                      </div>
                      <div className={`flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-lg ${isDelayed ? 'bg-blue-600/20 text-[#E53935]' : 'bg-indigo-500/20 text-indigo-700'}`}>
                        <Clock size={14} />
                        {diffMinutes} min
                      </div>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center gap-2 text-[#333333]">
                        <Truck size={14} className="text-[#6B7280]" />
                        <span className="font-medium">{driverObj ? driverObj.name : trip.driver_id}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#333333]">
                        <Users size={14} className="text-[#6B7280]" />
                        <span className="truncate">{trip.customer_name || 'Cliente'}</span>
                      </div>
                    </div>
                    <div className="mt-4 pt-4 border-t border-[#E5E7EB] flex justify-end">
                      <button 
                        onClick={() => handleAbortTrip(trip.order_id)}
                        className="text-xs font-bold text-[#E53935] hover:text-white hover:bg-blue-600/20 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-2"
                      >
                        <X size={14} /> Abortar
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
