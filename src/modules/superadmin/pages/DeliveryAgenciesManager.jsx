import React, { useState, useEffect } from 'react';
import { supabase } from '../../../supabaseClient';
import {
  Building2, Plus, Send, Trash2, CheckCircle2, XCircle,
  Loader2, RefreshCw, Edit3, Crown, MapPin, ShieldCheck,
  Radio, PauseCircle, Save, X, Users
} from 'lucide-react';

const EMPTY_FORM = {
  id: null,
  name: '',
  code: '',
  telegram_group_id: '',
  city: '',
  coverage_zones: '',
  base_fee: '2.00',
  commission_pct: '0',
  contact_name: '',
  contact_phone: '',
  notes: '',
  is_active: true,
  is_master: false
};

export default function DeliveryAgenciesManager({ onAgenciesChange }) {
  const [agencies, setAgencies] = useState([]);
  const [driverCounts, setDriverCounts] = useState({});
  const [superuserCounts, setSuperuserCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [testResults, setTestResults] = useState({});
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [tableReady, setTableReady] = useState(true);

  useEffect(() => {
    fetchAll();
  }, []);

  async function fetchAll() {
    setLoading(true);
    try {
      let list = [];
      const { data, error } = await supabase
        .from('delivery_agencies')
        .select('*')
        .order('is_master', { ascending: false })
        .order('created_at', { ascending: true });

      if (!error && data) {
        setTableReady(true);
        list = data;
      } else {
        setTableReady(false);
        // Fallback legacy desde platform_settings
        const { data: settings } = await supabase
          .from('platform_settings')
          .select('key, value')
          .in('key', ['delivery_master_group_id', 'telegram_groups']);
        const masterVal = settings?.find(s => s.key === 'delivery_master_group_id')?.value?.trim() || '';
        const rawGroups = settings?.find(s => s.key === 'telegram_groups')?.value;
        if (rawGroups) {
          try {
            const parsed = JSON.parse(rawGroups);
            if (Array.isArray(parsed)) {
              list = parsed.map(g => ({
                id: g.id || g.chat_id,
                name: g.name || 'Agencia Delivery',
                code: g.code || '',
                telegram_group_id: String(g.chat_id || '').trim(),
                city: g.city || '',
                coverage_zones: Array.isArray(g.coverage_zones) ? g.coverage_zones : [],
                base_fee: g.base_fee ?? 2.0,
                commission_pct: g.commission_pct ?? 0,
                contact_name: g.contact_name || '',
                contact_phone: g.contact_phone || '',
                is_active: g.is_active !== false,
                is_master: masterVal ? String(g.chat_id || '').trim() === masterVal : false
              }));
            }
          } catch {}
        }
        if (masterVal && !list.some(a => a.telegram_group_id === masterVal)) {
          list.unshift({
            id: 'master-legacy',
            name: 'Repartidores Cagua (AxonMarket)',
            code: 'AXM-CAG',
            telegram_group_id: masterVal,
            city: 'Cagua',
            coverage_zones: ['Cagua'],
            base_fee: 2.0,
            commission_pct: 0,
            is_active: true,
            is_master: true
          });
        }
      }

      setAgencies(list);
      if (typeof onAgenciesChange === 'function') onAgenciesChange(list);

      // Conteos de choferes y superusuarios por agencia
      const [drvRes, suRes] = await Promise.all([
        supabase.from('delivery_drivers').select('id, agency_id, agencia'),
        supabase.from('delivery_agency_superusers').select('id, agency_id, agency_name')
      ]);

      const dCounts = {};
      (drvRes?.data || []).forEach(d => {
        if (d.agency_id) dCounts[d.agency_id] = (dCounts[d.agency_id] || 0) + 1;
      });
      setDriverCounts(dCounts);

      const sCounts = {};
      (suRes?.data || []).forEach(s => {
        if (s.agency_id) sCounts[s.agency_id] = (sCounts[s.agency_id] || 0) + 1;
      });
      setSuperuserCounts(sCounts);
    } catch (e) {
      console.error('Error cargando agencias:', e);
    } finally {
      setLoading(false);
    }
  }

  async function syncLegacySettings(updatedList) {
    try {
      const legacyGroups = updatedList.map(a => ({
        id: a.id || Date.now().toString(),
        name: a.name,
        chat_id: a.telegram_group_id,
        city: a.city || '',
        is_active: a.is_active !== false
      }));
      const masterAgency = updatedList.find(a => a.is_master && a.is_active !== false) || updatedList[0];
      const payload = [
        { key: 'telegram_groups', value: JSON.stringify(legacyGroups) }
      ];
      if (masterAgency?.telegram_group_id) {
        payload.push({ key: 'delivery_master_group_id', value: masterAgency.telegram_group_id });
      }
      await supabase.from('platform_settings').upsert(payload, { onConflict: 'key' });
    } catch (e) {
      console.warn('No se pudo sincronizar platform_settings legacy:', e);
    }
  }

  function handleOpenNew() {
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function handleEdit(agency) {
    setForm({
      id: agency.id,
      name: agency.name || '',
      code: agency.code || '',
      telegram_group_id: agency.telegram_group_id || '',
      city: agency.city || '',
      coverage_zones: Array.isArray(agency.coverage_zones) ? agency.coverage_zones.join(', ') : '',
      base_fee: String(agency.base_fee ?? '2.00'),
      commission_pct: String(agency.commission_pct ?? '0'),
      contact_name: agency.contact_name || '',
      contact_phone: agency.contact_phone || '',
      notes: agency.notes || '',
      is_active: agency.is_active !== false,
      is_master: Boolean(agency.is_master)
    });
    setShowForm(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    const cleanGroupId = form.telegram_group_id.trim();
    const cleanName = form.name.trim();

    if (!cleanName) {
      alert('Ingresa el nombre de la agencia.');
      return;
    }
    if (!cleanGroupId || !/^-?\d+$/.test(cleanGroupId)) {
      alert('Ingresa un Chat ID numérico válido de Telegram (ej. -1001234567890).');
      return;
    }

    setSaving(true);
    try {
      const zonesArr = form.coverage_zones
        .split(',')
        .map(z => z.trim())
        .filter(Boolean);

      const record = {
        name: cleanName,
        code: form.code.trim().toUpperCase() || null,
        telegram_group_id: cleanGroupId,
        city: form.city.trim() || null,
        coverage_zones: zonesArr,
        base_fee: parseFloat(form.base_fee) || 2.0,
        commission_pct: parseFloat(form.commission_pct) || 0,
        contact_name: form.contact_name.trim() || null,
        contact_phone: form.contact_phone.trim() || null,
        notes: form.notes.trim() || null,
        is_active: Boolean(form.is_active),
        is_master: Boolean(form.is_master),
        updated_at: new Date().toISOString()
      };

      if (tableReady) {
        if (record.is_master) {
          await supabase.from('delivery_agencies').update({ is_master: false }).neq('telegram_group_id', cleanGroupId);
        }

        if (form.id && /^[0-9a-f-]{36}$/i.test(String(form.id))) {
          const updateRecord = {
            ...record,
            moto_base_fee: record.base_fee
          };
          let { error } = await supabase.from('delivery_agencies').update(updateRecord).eq('id', form.id);
          if (error) {
            const retry = await supabase.from('delivery_agencies').update(record).eq('id', form.id);
            error = retry.error;
          }
          if (error) throw error;
        } else {
          // Al crear una agencia nueva, inicializar tarifario base limpio para que
          // aparezca sincronizada de inmediato en el menú de los comerciantes.
          const newRecord = {
            ...record,
            moto_enabled: true,
            moto_base_fee: record.base_fee,
            moto_base_km: 3.0,
            moto_per_km: 0.5,
            car_enabled: false,
            car_base_fee: 4.0,
            car_base_km: 3.0,
            car_per_km: 1.0,
            rate_card: [],
            surcharges: {}
          };
          let { error } = await supabase.from('delivery_agencies').upsert([newRecord], { onConflict: 'telegram_group_id' });
          if (error) {
            const retry = await supabase.from('delivery_agencies').upsert([record], { onConflict: 'telegram_group_id' });
            error = retry.error;
          }
          if (error) throw error;
        }

        const { data: fresh } = await supabase
          .from('delivery_agencies')
          .select('*')
          .order('is_master', { ascending: false })
          .order('created_at', { ascending: true });
        if (fresh) {
          await syncLegacySettings(fresh);
          setAgencies(fresh);
          if (typeof onAgenciesChange === 'function') onAgenciesChange(fresh);
        }
      } else {
        const localRec = { ...record, id: form.id || Date.now().toString() };
        const updated = agencies
          .filter(a => a.telegram_group_id !== cleanGroupId && a.id !== form.id)
          .map(a => (record.is_master ? { ...a, is_master: false } : a));
        const finalList = [localRec, ...updated];
        await syncLegacySettings(finalList);
        setAgencies(finalList);
        if (typeof onAgenciesChange === 'function') onAgenciesChange(finalList);
      }

      setShowForm(false);
      setForm(EMPTY_FORM);
      await fetchAll();
    } catch (err) {
      console.error('Error guardando agencia:', err);
      alert('Error al guardar la agencia: ' + (err.message || err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(agency) {
    const nextActive = !agency.is_active;
    try {
      if (tableReady && agency.id) {
        await supabase.from('delivery_agencies').update({ is_active: nextActive, updated_at: new Date().toISOString() }).eq('id', agency.id);
      }
      const updated = agencies.map(a => a.telegram_group_id === agency.telegram_group_id ? { ...a, is_active: nextActive } : a);
      await syncLegacySettings(updated);
      setAgencies(updated);
      if (typeof onAgenciesChange === 'function') onAgenciesChange(updated);
    } catch (err) {
      alert('Error cambiando estado de la agencia: ' + err.message);
    }
  }

  async function handleSetMaster(agency) {
    if (!window.confirm(`¿Establecer "${agency.name}" como la Agencia Maestra (fallback global)?`)) return;
    try {
      if (tableReady && agency.id) {
        await supabase.from('delivery_agencies').update({ is_master: false }).neq('id', agency.id);
        await supabase.from('delivery_agencies').update({ is_master: true, is_active: true }).eq('id', agency.id);
      }
      const updated = agencies.map(a => ({
        ...a,
        is_master: a.telegram_group_id === agency.telegram_group_id,
        is_active: a.telegram_group_id === agency.telegram_group_id ? true : a.is_active
      }));
      await syncLegacySettings(updated);
      setAgencies(updated);
      if (typeof onAgenciesChange === 'function') onAgenciesChange(updated);
    } catch (err) {
      alert('Error estableciendo agencia maestra: ' + err.message);
    }
  }

  async function handleDelete(agency) {
    if (agency.is_master) {
      alert('No puedes eliminar la Agencia Maestra actual. Marca otra agencia como maestra primero.');
      return;
    }
    if (!window.confirm(`¿Eliminar la agencia "${agency.name}" (${agency.telegram_group_id})? El bot dejará de escuchar este grupo.`)) return;
    try {
      if (tableReady && agency.id) {
        await supabase.from('delivery_agencies').delete().eq('id', agency.id);
      }
      const updated = agencies.filter(a => a.telegram_group_id !== agency.telegram_group_id);
      await syncLegacySettings(updated);
      setAgencies(updated);
      if (typeof onAgenciesChange === 'function') onAgenciesChange(updated);
    } catch (err) {
      alert('Error eliminando agencia: ' + err.message);
    }
  }

  async function handleTestGroup(agency) {
    setTestingId(agency.telegram_group_id);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const res = await fetch(`${supabaseUrl}/functions/v1/telegram-bot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${anonKey}`
        },
        body: JSON.stringify({
          type: 'test_group',
          groupId: agency.telegram_group_id,
          agencyName: agency.name
        })
      });
      const data = await res.json().catch(() => ({}));
      setTestResults(prev => ({ ...prev, [agency.telegram_group_id]: data }));
      if (data.success) {
        alert(`✅ ${data.message || 'Conexión verificada correctamente.'}${data.chatTitle ? `\nGrupo: ${data.chatTitle}` : ''}`);
      } else {
        alert(`❌ Error al conectar con el grupo:\n${data.error || 'Verifica que @DeliveryAxonbot esté agregado como Administrador.'}`);
      }
    } catch (err) {
      alert('Error de red al probar grupo: ' + err.message);
    } finally {
      setTestingId(null);
    }
  }

  const activeCount = agencies.filter(a => a.is_active !== false).length;

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-blue-50 text-blue-700 rounded-2xl border border-blue-200">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-slate-900 uppercase tracking-wider">
                Agencias Aliadas y Grupos de Telegram
              </h2>
              <span className="bg-emerald-500/15 text-emerald-700 text-[10px] font-black px-2.5 py-0.5 rounded-full border border-emerald-500/30 uppercase tracking-widest flex items-center gap-1">
                <Radio size={11} className="animate-pulse" />
                {activeCount} {activeCount === 1 ? 'Grupo Activo' : 'Grupos Simultáneos'}
              </span>
            </div>
            <p className="text-slate-600 text-xs sm:text-sm mt-0.5">
              El bot <b className="text-slate-900">@DeliveryAxonbot</b> escucha y despacha simultáneamente en todas las agencias activas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchAll}
            className="p-2.5 bg-slate-100 hover:bg-[#E5E7EB] text-[#333333] rounded-xl transition-colors flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleOpenNew}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors flex items-center gap-1.5 text-xs font-black uppercase tracking-wider cursor-pointer shadow-lg shadow-blue-600/20"
          >
            <Plus size={15} />
            <span>Nueva Agencia</span>
          </button>
        </div>
      </div>

      {/* Aviso si la tabla SQL aún no ha sido ejecutada */}
      {!tableReady && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-900">
          ⚠️ <b>Modo compatibilidad activo:</b> Ejecuta el script SQL{' '}
          <code className="bg-slate-100 px-1.5 py-0.5 rounded text-amber-700">supabase/fase_multi_agency_telegram.sql</code>{' '}
          en Supabase SQL Editor para habilitar la tabla dedicada <code className="bg-slate-100 px-1.5 py-0.5 rounded">delivery_agencies</code>.
        </div>
      )}

      {/* Guía rápida de Onboarding */}
      <div className="bg-slate-50 border border-blue-200 rounded-2xl p-4 text-xs text-[#333333] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="font-black uppercase tracking-wider text-indigo-700 text-[11px]">
            Onboarding rápido de un nuevo aliado (menos de 2 min)
          </p>
          <p>
            1. Crea el grupo en Telegram y agrega a <b className="text-slate-900">@DeliveryAxonbot</b> como <b className="text-slate-900">Administrador</b>.{' '}
            2. Escribe <code className="bg-slate-100 px-1.5 py-0.5 rounded text-amber-700 font-mono">/id_grupo</code> dentro del grupo para obtener su Chat ID (<code className="text-slate-600">-100...</code>) y el User ID del presidente.{' '}
            3. Regístralo aquí y pulsa <b className="text-slate-900">Probar Conexión</b>.
          </p>
        </div>
      </div>

      {/* Formulario Crear / Editar Agencia */}
      {showForm && (
        <form onSubmit={handleSave} className="bg-slate-50 border border-blue-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-xs font-black uppercase tracking-widest text-indigo-700 flex items-center gap-2">
              {form.id ? <Edit3 size={15} /> : <Plus size={15} />}
              <span>{form.id ? 'Editar Agencia Aliada' : 'Registrar Nueva Agencia / Grupo de Telegram'}</span>
            </h3>
            <button
              type="button"
              onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-[#E5E7EB] cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Nombre de la Agencia *</label>
              <input
                type="text"
                required
                placeholder="Ej. Express Maracay"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Telegram Group Chat ID *</label>
              <input
                type="text"
                required
                placeholder="Ej. -1001234567890"
                value={form.telegram_group_id}
                onChange={e => setForm({ ...form, telegram_group_id: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Código Corto</label>
              <input
                type="text"
                placeholder="Ej. EXP-MCY"
                value={form.code}
                onChange={e => setForm({ ...form, code: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono uppercase focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Ciudad Principal</label>
              <input
                type="text"
                placeholder="Ej. Maracay"
                value={form.city}
                onChange={e => setForm({ ...form, city: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Zonas de Cobertura (separadas por coma)</label>
              <input
                type="text"
                placeholder="Ej. Centro, Las Delicias, Base Aragua, El Limón"
                value={form.coverage_zones}
                onChange={e => setForm({ ...form, coverage_zones: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Presidente / Contacto Principal</label>
              <input
                type="text"
                placeholder="Ej. Carlos Pérez"
                value={form.contact_name}
                onChange={e => setForm({ ...form, contact_name: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Teléfono Contacto</label>
              <input
                type="text"
                placeholder="Ej. 0412-1234567"
                value={form.contact_phone}
                onChange={e => setForm({ ...form, contact_phone: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Tarifa Base ($)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.base_fee}
                  onChange={e => setForm({ ...form, base_fee: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Comisión (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={form.commission_pct}
                  onChange={e => setForm({ ...form, commission_pct: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-5 text-xs text-[#333333]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={e => setForm({ ...form, is_active: e.target.checked })}
                  className="accent-emerald-500 w-4 h-4"
                />
                <span>Grupo activo (el bot escucha este grupo)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_master}
                  onChange={e => setForm({ ...form, is_master: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>Agencia Maestra (fallback por defecto)</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }}
                className="px-4 py-2.5 bg-slate-100 hover:bg-[#E5E7EB] text-[#333333] text-xs font-bold rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider rounded-xl flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                <span>Guardar Agencia</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Lista de Agencias */}
      {loading ? (
        <div className="py-10 text-center text-[#6B7280] text-sm flex items-center justify-center gap-2">
          <Loader2 size={18} className="animate-spin" />
          <span>Cargando agencias aliadas...</span>
        </div>
      ) : agencies.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-[#6B7280] text-sm">
          No hay agencias de delivery registradas todavía. Haz clic en <b>Nueva Agencia</b> para vincular tu primer grupo de Telegram.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agencies.map(agency => {
            const isTesting = testingId === agency.telegram_group_id;
            const testRes = testResults[agency.telegram_group_id];
            const dCount = driverCounts[agency.id] || 0;
            const sCount = superuserCounts[agency.id] || 0;
            const isActive = agency.is_active !== false;

            return (
              <div
                key={agency.id || agency.telegram_group_id}
                className={`bg-slate-50 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                  agency.is_master
                    ? 'border-amber-500/40'
                    : isActive
                      ? 'border-slate-200 hover:border-blue-200'
                      : 'border-slate-200 opacity-65'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-black text-slate-900 text-sm sm:text-base truncate">{agency.name}</h3>
                        {agency.code && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-[#333333] border border-slate-200">
                            {agency.code}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        {agency.is_master && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 border border-amber-500/30 flex items-center gap-1">
                            <Crown size={10} /> Maestra
                          </span>
                        )}
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                          isActive
                            ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                          {isActive ? <Radio size={10} /> : <PauseCircle size={10} />}
                          {isActive ? 'Escuchando' : 'Pausada'}
                        </span>
                        {testRes && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            testRes.success && testRes.isAdmin
                              ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                              : testRes.success
                                ? 'bg-amber-500/10 text-amber-700 border-amber-500/20'
                                : 'bg-red-500/10 text-[#E53935] border-red-500/20'
                          }`}>
                            {testRes.success ? (testRes.isAdmin ? 'Bot Admin OK' : 'Sin rol Admin') : 'Error enlace'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-[#333333] flex items-center justify-between gap-2">
                    <span className="truncate">Chat ID: <b className="text-slate-900">{agency.telegram_group_id}</b></span>
                    <span className="text-[#6B7280] shrink-0">${Number(agency.base_fee || 2).toFixed(2)}</span>
                  </div>

                  {(agency.city || (agency.coverage_zones && agency.coverage_zones.length > 0)) && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-600">
                      <MapPin size={13} className="text-indigo-700 shrink-0 mt-0.5" />
                      <span className="truncate">
                        {agency.city ? `${agency.city} — ` : ''}
                        {Array.isArray(agency.coverage_zones) ? agency.coverage_zones.join(', ') : ''}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-4 text-[11px] text-slate-600 pt-1">
                    <span className="flex items-center gap-1">
                      <Users size={12} className="text-emerald-700" />
                      <b className="text-slate-900">{dCount}</b> choferes
                    </span>
                    <span className="flex items-center gap-1">
                      <ShieldCheck size={12} className="text-amber-700" />
                      <b className="text-slate-900">{sCount}</b> directivos
                    </span>
                    {agency.contact_name && (
                      <span className="truncate">Contacto: <b className="text-slate-900">{agency.contact_name}</b></span>
                    )}
                  </div>
                </div>

                {/* Acciones */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleTestGroup(agency)}
                    disabled={isTesting}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-[#E5E7EB] text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-200 cursor-pointer disabled:opacity-50"
                  >
                    {isTesting ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Probar Grupo</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!agency.is_master && (
                      <button
                        type="button"
                        onClick={() => handleSetMaster(agency)}
                        className="p-2 bg-slate-100 hover:bg-amber-500/15 text-slate-600 hover:text-amber-700 rounded-xl border border-slate-200 cursor-pointer"
                        title="Marcar como Agencia Maestra"
                      >
                        <Crown size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleEdit(agency)}
                      className="p-2 bg-slate-100 hover:bg-[#E5E7EB] text-[#333333] rounded-xl border border-slate-200 cursor-pointer"
                      title="Editar agencia"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(agency)}
                      className={`p-2 rounded-xl border cursor-pointer ${
                        isActive
                          ? 'bg-slate-100 text-[#333333] hover:text-amber-700 border-slate-200'
                          : 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                      }`}
                      title={isActive ? 'Pausar escucha de este grupo' : 'Activar escucha de este grupo'}
                    >
                      {isActive ? <XCircle size={14} /> : <CheckCircle2 size={14} />}
                    </button>
                    {!agency.is_master && (
                      <button
                        type="button"
                        onClick={() => handleDelete(agency)}
                        className="p-2 bg-slate-100 text-slate-600 hover:text-[#E53935] hover:bg-red-500/10 rounded-xl border border-slate-200 cursor-pointer"
                        title="Eliminar agencia"
                      >
                        <Trash2 size={14} />
                      </button>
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

