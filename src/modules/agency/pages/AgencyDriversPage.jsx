import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Plus, Bike, Car, MessageCircle, Search, Loader2, X, Save, RefreshCw, KeyRound
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../../supabaseClient';
import {
  fetchAgencyDrivers,
  upsertAgencyDriver,
  formatWhatsAppUrl
} from '../services/agencyService';

const EMPTY_DRIVER = {
  id: '',
  name: '',
  driver_code: '',
  telefono: '',
  cedula: '',
  vehicle_type: 'moto',
  moto: '',
  placa: '',
  status: 'disponible'
};

export default function AgencyDriversPage() {
  const { agency, isDark } = useOutletContext();
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'moto' | 'car'
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_DRIVER);
  const [saving, setSaving] = useState(false);
  const [resettingId, setResettingId] = useState('');

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAgencyDrivers(agency?.id);
      setDrivers(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [agency?.id]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.id.trim() || !form.name.trim()) {
      toast.error('Ingresa el Telegram User ID y el nombre del repartidor.');
      return;
    }
    setSaving(true);
    try {
      await upsertAgencyDriver(agency.id, agency.name, form);
      toast.success('Repartidor guardado en tu flota.');
      setShowForm(false);
      setForm(EMPTY_DRIVER);
      await load();
    } catch (err) {
      toast.error('Error guardando repartidor: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (driverId, status) => {
    try {
      await supabase.from('delivery_drivers').update({ status }).eq('id', driverId);
      setDrivers(prev => prev.map(d => (d.id === driverId ? { ...d, status } : d)));
    } catch {
      toast.error('Error cambiando estatus.');
    }
  };

  const handleResetPin = async (driver) => {
    if (!window.confirm(`¿Restablecer el PIN y la huella de ${driver.name}?\n\nDeberá crear un nuevo PIN la próxima vez que abra la App de Repartidor.`)) {
      return;
    }
    setResettingId(driver.id);
    try {
      const { data, error } = await supabase.functions.invoke('telegram-bot', {
        body: { type: 'reset_driver_pin', driverId: driver.id }
      });
      if (error) {
        let msg = error.message;
        try {
          const ctx = await error.context?.json?.();
          if (ctx?.error) msg = ctx.error;
        } catch {}
        throw new Error(msg || 'No se pudo restablecer el PIN.');
      }
      if (data?.success === false) throw new Error(data.error || 'No se pudo restablecer el PIN.');
      toast.success(`PIN de ${driver.name} restablecido. Ya se le notificó por Telegram.`);
    } catch (e) {
      toast.error(e.message || 'Error al restablecer PIN.');
    } finally {
      setResettingId('');
    }
  };

  const filtered = drivers.filter(d => {
    const typeMatch = filterType === 'all' || (filterType === 'car' ? d.vehicle_type === 'car' : d.vehicle_type !== 'car');
    if (!typeMatch) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (d.name || '').toLowerCase().includes(q) || (d.placa || '').toLowerCase().includes(q) || (d.driver_code || '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Flota de Repartidores</h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>Administra tus choferes de Moto y Carro vinculados a Telegram.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className={`p-2.5 rounded-xl border cursor-pointer ${card}`}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => { setForm(EMPTY_DRIVER); setShowForm(true); }}
            className="px-4 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            <span>Agregar Chofer</span>
          </button>
        </div>
      </div>

      {/* Formulario */}
      {showForm && (
        <form onSubmit={handleSave} className={`border rounded-2xl p-5 space-y-4 ${card}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-black text-sm uppercase tracking-wider">Nuevo / Editar Repartidor</h2>
            <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer"><X size={16} /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input required placeholder="Telegram User ID *" value={form.id} onChange={e => setForm({ ...form, id: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm font-mono ${input}`} />
            <input required placeholder="Nombre Completo *" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm ${input}`} />
            <input placeholder="Teléfono (0424-...)" value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm ${input}`} />
            <select value={form.vehicle_type} onChange={e => setForm({ ...form, vehicle_type: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm ${input}`}>
              <option value="moto">🏍️ Moto</option>
              <option value="car">🚗 Carro</option>
            </select>
            <input placeholder="Modelo (ej. Bera SBR / Aveo)" value={form.moto} onChange={e => setForm({ ...form, moto: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm ${input}`} />
            <input placeholder="Placa" value={form.placa} onChange={e => setForm({ ...form, placa: e.target.value.toUpperCase() })} className={`px-3 py-2.5 rounded-xl border text-sm font-mono uppercase ${input}`} />
            <input placeholder="Cédula" value={form.cedula} onChange={e => setForm({ ...form, cedula: e.target.value })} className={`px-3 py-2.5 rounded-xl border text-sm ${input}`} />
            <input placeholder="Código (ej. REP-01)" value={form.driver_code} onChange={e => setForm({ ...form, driver_code: e.target.value.toUpperCase() })} className={`px-3 py-2.5 rounded-xl border text-sm font-mono uppercase ${input}`} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${sub}`}>Cancelar</button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>Guardar</span>
            </button>
          </div>
        </form>
      )}

      {/* Filtros */}
      <div className={`border rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5 ${card}`}>
        <div className="relative flex-1">
          <Search size={15} className={`absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
          <input
            type="text"
            placeholder="Buscar por nombre, placa o código..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={`w-full pl-9 pr-3 py-2 rounded-xl border text-sm focus:outline-none ${input}`}
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'moto', label: '🏍️ Motos' },
            { id: 'car', label: '🚗 Carros' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer border ${
                filterType === t.id ? 'bg-[#2F81F7] text-white border-[#2F81F7]' : sub
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista */}
      {loading ? (
        <div className={`border rounded-2xl p-10 text-center ${card}`}><Loader2 size={24} className="animate-spin mx-auto text-blue-500" /></div>
      ) : filtered.length === 0 ? (
        <div className={`border rounded-2xl p-10 text-center text-sm ${muted} ${card}`}>
          No hay repartidores registrados en esta agencia todavía.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map(d => {
            const isCar = d.vehicle_type === 'car';
            const waUrl = formatWhatsAppUrl(d.telefono, `Hola ${d.name}, te escribo desde la central de ${agency?.name}.`);
            return (
              <div key={d.id} className={`border rounded-2xl p-4 flex flex-col justify-between gap-3 ${card}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isCar ? 'bg-emerald-500/15 text-emerald-500' : 'bg-blue-500/15 text-blue-500'
                    }`}>
                      {isCar ? <Car size={19} /> : <Bike size={19} />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm truncate">{d.name}</p>
                      <p className={`text-[11px] font-mono ${muted}`}>{d.moto || (isCar ? 'Carro' : 'Moto')} {d.placa ? `· ${d.placa}` : ''}</p>
                    </div>
                  </div>
                  <select
                    value={d.status || 'descansando'}
                    onChange={e => handleStatusChange(d.id, e.target.value)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${input}`}
                  >
                    <option value="disponible">🟢 Disponible</option>
                    <option value="ocupado">🔵 Ocupado</option>
                    <option value="descansando">💤 Descanso</option>
                    <option value="accidentado">⚠️ Incidencia</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-inherit text-xs flex-wrap">
                  <span className={`font-mono ${muted}`}>TG: {d.id} · {d.total_trips || 0} viajes</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={resettingId === d.id}
                      onClick={() => handleResetPin(d)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer disabled:opacity-50 ${sub}`}
                      title="Restablecer PIN y huella de la App"
                    >
                      {resettingId === d.id ? <Loader2 size={12} className="animate-spin" /> : <KeyRound size={12} className="text-amber-500" />}
                      <span>Reset PIN</span>
                    </button>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-bold text-[11px]"
                      >
                        <MessageCircle size={12} /> WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

