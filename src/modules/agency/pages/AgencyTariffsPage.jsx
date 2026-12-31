import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Bike, Car, Plus, Trash2, Save, Loader2, MapPin,
  CloudRain, Moon, Clock, Eye, CheckCircle2, AlertTriangle
} from 'lucide-react';
import toast from 'react-hot-toast';
import { saveAgencyTariffs, fetchBcvRate } from '../services/agencyService';

export default function AgencyTariffsPage({ onAgencyUpdated }) {
  const { agency, isDark } = useOutletContext();
  const [saving, setSaving] = useState(false);
  const [bcvRate, setBcvRate] = useState(null);

  const [motoEnabled, setMotoEnabled] = useState(agency?.moto_enabled !== false);
  const [motoBaseFee, setMotoBaseFee] = useState(String(agency?.moto_base_fee ?? agency?.base_fee ?? '2.00'));
  const [motoPerKm, setMotoPerKm] = useState(String(agency?.moto_per_km ?? '0.50'));
  const [motoBaseKm, setMotoBaseKm] = useState(String(agency?.moto_base_km ?? '3.0'));

  const [carEnabled, setCarEnabled] = useState(Boolean(agency?.car_enabled));
  const [carBaseFee, setCarBaseFee] = useState(String(agency?.car_base_fee ?? '4.00'));
  const [carPerKm, setCarPerKm] = useState(String(agency?.car_per_km ?? '1.00'));
  const [carBaseKm, setCarBaseKm] = useState(String(agency?.car_base_km ?? '3.0'));

  const [zones, setZones] = useState(() =>
    Array.isArray(agency?.rate_card) ? agency.rate_card : []
  );
  const [newZone, setNewZone] = useState({ zone: '', moto_price: '', car_price: '', estimated_min: '25' });

  const [surcharges, setSurcharges] = useState(() => ({
    rain_enabled: Boolean(agency?.surcharges?.rain_enabled),
    rain_usd: String(agency?.surcharges?.rain_usd ?? '0.50'),
    night_enabled: Boolean(agency?.surcharges?.night_enabled),
    night_usd: String(agency?.surcharges?.night_usd ?? '0.50'),
    night_start: agency?.surcharges?.night_start || '20:00',
    wait_enabled: Boolean(agency?.surcharges?.wait_enabled),
    wait_usd: String(agency?.surcharges?.wait_usd ?? '0.50'),
    contingency_enabled: Boolean(agency?.surcharges?.contingency_enabled),
    contingency_usd: String(agency?.surcharges?.contingency_usd ?? '1.00')
  }));

  useEffect(() => {
    fetchBcvRate().then(r => { if (r) setBcvRate(r); });
  }, []);

  const card = isDark ? 'bg-[#161B22] border-[#30363D]' : 'bg-white border-[#D0D7DE]';
  const input = isDark
    ? 'bg-[#0D1117] border-[#30363D] text-[#E6EDF3] placeholder-[#768390] focus:border-[#2F81F7]'
    : 'bg-[#F6F8FA] border-[#D0D7DE] text-[#1F2328] placeholder-[#6E7781] focus:border-[#0969DA]';
  const sub = isDark ? 'bg-[#1C2128] border-[#30363D]' : 'bg-[#F3F4F6] border-[#D0D7DE]';
  const muted = isDark ? 'text-[#9DA7B3]' : 'text-[#59636E]';

  const toBs = (usd) => {
    const n = Number(usd);
    if (!bcvRate || !Number.isFinite(n) || n <= 0) return null;
    return `≈ Bs. ${(n * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const handleAddZone = () => {
    const zName = newZone.zone.trim();
    if (!zName) {
      toast.error('Escribe el nombre del sector o zona.');
      return;
    }
    const row = {
      id: Date.now().toString(),
      zone: zName,
      moto_price: Number(newZone.moto_price) || 0,
      car_price: Number(newZone.car_price) || 0,
      estimated_min: Number(newZone.estimated_min) || 25
    };
    setZones(prev => [...prev, row]);
    setNewZone({ zone: '', moto_price: '', car_price: '', estimated_min: '25' });
  };

  const handleRemoveZone = (idOrIdx) => {
    setZones(prev => prev.filter((z, idx) => (z.id ? z.id !== idOrIdx : idx !== idOrIdx)));
  };

  const handleSave = async () => {
    if (!agency?.id) return;
    setSaving(true);
    try {
      const coverageFromZones = zones.map(z => z.zone).filter(Boolean);
      const updated = await saveAgencyTariffs(agency.id, {
        moto_enabled: motoEnabled,
        moto_base_fee: motoBaseFee,
        moto_per_km: motoPerKm,
        moto_base_km: motoBaseKm,
        car_enabled: carEnabled,
        car_base_fee: carBaseFee,
        car_per_km: carPerKm,
        car_base_km: carBaseKm,
        rate_card: zones,
        surcharges: {
          ...surcharges,
          rain_usd: Number(surcharges.rain_usd) || 0,
          night_usd: Number(surcharges.night_usd) || 0,
          wait_usd: Number(surcharges.wait_usd) || 0,
          contingency_usd: Number(surcharges.contingency_usd) || 0
        },
        coverage_zones: coverageFromZones.length > 0 ? coverageFromZones : agency.coverage_zones
      });
      if (onAgencyUpdated) onAgencyUpdated(updated);
      toast.success('Tarifas publicadas. Ya son visibles para los comercios en AxonMarket.');
    } catch (err) {
      console.error(err);
      toast.error('Error guardando tarifas: ' + (err.message || 'Verifica la migración SQL.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Save */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Tarifas y Zonas de Envío</h1>
          <p className={`text-xs sm:text-sm mt-0.5 ${muted}`}>
            Configura tus precios de <b>Moto</b> y <b>Carro</b> en USD{bcvRate ? ` (BCV: Bs. ${bcvRate.toFixed(2)})` : ''}. Los comercios verán estos precios en vivo.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#2F81F7] hover:bg-[#1F6FEB] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          <span>Guardar y Publicar</span>
        </button>
      </div>

      {/* Tarjetas Moto & Carro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* MOTO */}
        <div className={`border rounded-2xl p-5 space-y-4 ${card}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-500 border border-blue-500/30 flex items-center justify-center">
                <Bike size={20} />
              </div>
              <div>
                <h2 className="font-black text-base">Tarifa Moto</h2>
                <p className={`text-[11px] ${muted}`}>Envíos urbanos rápidos (principal)</p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={motoEnabled}
                onChange={e => setMotoEnabled(e.target.checked)}
                className="accent-blue-500 w-4 h-4"
              />
              <span>Activo</span>
            </label>
          </div>

          <div className={`grid grid-cols-3 gap-2.5 ${!motoEnabled ? 'opacity-40 pointer-events-none' : ''}`}>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Base (USD)</label>
              <input
                type="number"
                step="0.10"
                min="0"
                value={motoBaseFee}
                onChange={e => setMotoBaseFee(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
              {toBs(motoBaseFee) && <p className={`text-[10px] mt-1 ${muted}`}>{toBs(motoBaseFee)}</p>}
            </div>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Km Incl.</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={motoBaseKm}
                onChange={e => setMotoBaseKm(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
            </div>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Extra / Km ($)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={motoPerKm}
                onChange={e => setMotoPerKm(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
            </div>
          </div>
        </div>

        {/* CARRO */}
        <div className={`border rounded-2xl p-5 space-y-4 ${card}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center justify-center">
                <Car size={20} />
              </div>
              <div>
                <h2 className="font-black text-base">Tarifa Carro</h2>
                <p className={`text-[11px] ${muted}`}>Pedidos grandes, volumen o lluvia</p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={carEnabled}
                onChange={e => setCarEnabled(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
              <span>Activo</span>
            </label>
          </div>

          <div className={`grid grid-cols-3 gap-2.5 ${!carEnabled ? 'opacity-40 pointer-events-none' : ''}`}>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Base (USD)</label>
              <input
                type="number"
                step="0.10"
                min="0"
                value={carBaseFee}
                onChange={e => setCarBaseFee(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
              {toBs(carBaseFee) && <p className={`text-[10px] mt-1 ${muted}`}>{toBs(carBaseFee)}</p>}
            </div>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Km Incl.</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={carBaseKm}
                onChange={e => setCarBaseKm(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
            </div>
            <div>
              <label className={`text-[10px] font-bold uppercase block mb-1 ${muted}`}>Extra / Km ($)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                value={carPerKm}
                onChange={e => setCarPerKm(e.target.value)}
                className={`w-full px-3 py-2.5 rounded-xl border text-sm font-mono font-bold focus:outline-none ${input}`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tarifas Fijas por Zona / Sector */}
      <div className={`border rounded-2xl p-5 space-y-4 ${card}`}>
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-blue-500" />
          <h2 className="font-black text-base">Tarifas Fijas por Zona / Sector</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            placeholder="Sector / Urbanización (ej. Fundacagua)"
            value={newZone.zone}
            onChange={e => setNewZone({ ...newZone, zone: e.target.value })}
            className={`sm:col-span-5 px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${input}`}
          />
          <input
            type="number"
            step="0.10"
            min="0"
            placeholder="Moto $"
            value={newZone.moto_price}
            onChange={e => setNewZone({ ...newZone, moto_price: e.target.value })}
            className={`sm:col-span-2 px-3 py-2.5 rounded-xl border text-sm font-mono focus:outline-none ${input}`}
          />
          <input
            type="number"
            step="0.10"
            min="0"
            placeholder="Carro $"
            value={newZone.car_price}
            onChange={e => setNewZone({ ...newZone, car_price: e.target.value })}
            className={`sm:col-span-2 px-3 py-2.5 rounded-xl border text-sm font-mono focus:outline-none ${input}`}
          />
          <button
            type="button"
            onClick={handleAddZone}
            className="sm:col-span-3 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            <span>Agregar Zona</span>
          </button>
        </div>

        {zones.length === 0 ? (
          <div className={`border border-dashed rounded-xl p-6 text-center text-xs ${muted} ${isDark ? 'border-[#30363D]' : 'border-[#D0D7DE]'}`}>
            Aún no has cargado tarifas por sector. Agrega tus zonas frecuentes (ej. Casco Central, La Segundera, Turmero).
          </div>
        ) : (
          <div className="space-y-2">
            {zones.map((z, idx) => (
              <div
                key={z.id || idx}
                className={`border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${sub}`}
              >
                <span className="font-bold text-sm">{z.zone}</span>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-blue-500 font-bold">🏍️ ${Number(z.moto_price || 0).toFixed(2)}</span>
                  {carEnabled && (
                    <span className="text-emerald-500 font-bold">🚗 ${Number(z.car_price || 0).toFixed(2)}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveZone(z.id || idx)}
                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/15 cursor-pointer"
                    title="Eliminar zona"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recargos Operativos + Vista Previa */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
          <h2 className="font-black text-base">Recargos Opcionales</h2>
          {[
            { key: 'rain', icon: CloudRain, label: 'Recargo por lluvia' },
            { key: 'night', icon: Moon, label: 'Recargo nocturno' },
            { key: 'wait', icon: Clock, label: 'Espera > 10 min en tienda' },
            { key: 'contingency', icon: AlertTriangle, label: 'Contingencia (combustible, vía, feriado)' }
          ].map(({ key, icon: Icon, label }) => (
            <div key={key} className={`border rounded-xl p-3 flex items-center justify-between gap-3 ${sub}`}>
              <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(surcharges[`${key}_enabled`])}
                  onChange={e => setSurcharges(prev => ({ ...prev, [`${key}_enabled`]: e.target.checked }))}
                  className="accent-blue-500 w-4 h-4"
                />
                <Icon size={15} className="text-blue-500" />
                <span>{label}</span>
              </label>
              <div className="flex items-center gap-1">
                <span className={`text-xs font-bold ${muted}`}>+$</span>
                <input
                  type="number"
                  step="0.10"
                  min="0"
                  disabled={!surcharges[`${key}_enabled`]}
                  value={surcharges[`${key}_usd`]}
                  onChange={e => setSurcharges(prev => ({ ...prev, [`${key}_usd`]: e.target.value }))}
                  className={`w-20 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold focus:outline-none disabled:opacity-40 ${input}`}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Vista previa comercio */}
        <div className={`border rounded-2xl p-5 space-y-3 ${card}`}>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-500">
            <Eye size={15} />
            <span>Vista previa para comercios</span>
          </div>
          <div className={`border rounded-xl p-4 space-y-2.5 ${sub}`}>
            <div className="flex items-center justify-between">
              <span className="font-black text-base">{agency?.name}</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                <CheckCircle2 size={10} /> Activa
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-mono">
              {motoEnabled && (
                <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-500 font-bold">
                  🏍️ Moto desde ${Number(motoBaseFee || 0).toFixed(2)}
                </span>
              )}
              {carEnabled && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 font-bold">
                  🚗 Carro desde ${Number(carBaseFee || 0).toFixed(2)}
                </span>
              )}
            </div>
            <p className={`text-[11px] ${muted}`}>
              {zones.length > 0
                ? `${zones.length} zona(s) con tarifa fija: ${zones.slice(0, 4).map(z => z.zone).join(' · ')}`
                : 'Tarifa por distancia base configurada'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

